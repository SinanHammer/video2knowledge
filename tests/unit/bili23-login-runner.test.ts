import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bili23LoginCommand,
  createBili23LoginRunner,
  probeBili23ConfigPath,
  type Bili23LoginWorkerHandle,
} from '../../src/main/bili23-login-runner.js';

class FakeWorker implements Bili23LoginWorkerHandle {
  posted: unknown[] = [];
  killed = false;
  private readonly events = new EventEmitter();

  on(event: 'message', listener: (message: unknown) => void): this;
  on(event: 'exit', listener: (code: number) => void): this;
  on(
    event: 'message' | 'exit',
    listener: ((message: unknown) => void) | ((code: number) => void),
  ): this {
    this.events.on(event, listener as (...args: unknown[]) => void);
    return this;
  }

  postMessage(message: unknown): void {
    this.posted.push(message);
  }

  kill(): void {
    this.killed = true;
  }

  emitMessage(message: unknown): void {
    this.events.emit('message', message);
  }

  emitExit(code: number): void {
    this.events.emit('exit', code);
  }
}

function createRunner(
  options: {
    worker?: FakeWorker;
    startError?: Error;
    fileExists?: (target: string) => Promise<boolean>;
    configPath?: () => Promise<string>;
    platform?: NodeJS.Platform;
  } = {},
) {
  const worker = options.worker ?? new FakeWorker();
  const startWorker = vi.fn((_onEvent: (event: { kind: string }) => void) => {
    if (options.startError) {
      throw options.startError;
    }
    return worker;
  });
  const runner = createBili23LoginRunner({
    startWorker,
    ...(options.fileExists ? { fileExists: options.fileExists } : {}),
    ...(options.configPath ? { configPath: options.configPath } : {}),
  });
  return { runner, startWorker, worker };
}

describe('bili23 login runner', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('builds the documented login command string', () => {
    expect(bili23LoginCommand()).toBe('bili23 --no-color login qr');
  });

  it('starts a login worker and enters running state', () => {
    const { runner, startWorker } = createRunner();
    const outcome = runner.start();
    expect(outcome.ok).toBe(true);
    expect(startWorker).toHaveBeenCalledTimes(1);
    expect(runner.getState()).toMatchObject({
      running: true,
      code: null,
      phase: 'starting',
      qrUrl: null,
      expiresAt: null,
    });
  });

  it('posts the resolved cookie directory to the worker and records QR state', async () => {
    const { runner, worker } = createRunner({
      configPath: async () => 'C:/bili23/config.json',
    });
    const outcome = runner.start();
    expect(outcome.ok).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(worker.posted).toContainEqual({
      kind: 'start',
      cookieDir: 'C:/bili23',
    });
    worker.emitMessage({
      kind: 'qr',
      url: 'https://account.bilibili.com/qr',
      expiresAt: 2_000,
    });
    expect(runner.getState()).toMatchObject({
      phase: 'waiting',
      qrUrl: 'https://account.bilibili.com/qr',
      expiresAt: 2_000,
    });
    worker.emitMessage({ kind: 'status', status: 'scanned' });
    expect(runner.getState().phase).toBe('scanned');
    worker.emitMessage({ kind: 'status', status: 'expired' });
    expect(runner.getState().phase).toBe('expired');
  });

  it('posts refresh to the worker and resets the QR state when asked', () => {
    const { runner, worker } = createRunner();
    runner.start();
    worker.emitMessage({
      kind: 'qr',
      url: 'https://account.bilibili.com/qr',
      expiresAt: 2_000,
    });
    runner.refresh();
    expect(worker.posted).toContainEqual({ kind: 'refresh' });
    expect(runner.getState().qrUrl).toBeNull();
  });

  it('streams worker output and finishes on done', () => {
    const { runner, worker } = createRunner();
    runner.start();
    worker.emitMessage({ kind: 'output', chunk: '二维码\n' });
    expect(runner.getState().output).toBe('二维码\n');
    worker.emitMessage({ kind: 'done', ok: true, code: 0 });
    expect(runner.getState()).toMatchObject({ running: false, code: 0 });
    expect(runner.getState().message).toContain('正在检查登录凭据');
  });

  it('reports non-zero done codes and worker failure messages', () => {
    const { runner, worker } = createRunner();
    runner.start();
    worker.emitMessage({ kind: 'output', chunk: 'traceback' });
    worker.emitMessage({ kind: 'done', ok: false, code: 4 });
    expect(runner.getState()).toMatchObject({ running: false, code: 4 });
    expect(runner.getState().message).toContain('4');
    expect(runner.getState().output).toContain('traceback');

    const second = createRunner();
    second.runner.start();
    second.worker.emitMessage({
      kind: 'done',
      ok: false,
      code: -1,
      message: '启动 bili23 失败：spawn ENOENT',
      output: '启动失败详情',
    });
    expect(second.runner.getState().message).toContain('ENOENT');
    expect(second.runner.getState().output).toContain('启动失败详情');
  });

  it('reports a thrown worker launch without staying running', () => {
    const { runner } = createRunner({ startError: new Error('boom') });
    const outcome = runner.start();
    expect(outcome.ok).toBe(true);
    expect(runner.getState()).toMatchObject({ running: false, code: -1 });
    expect(runner.getState().message).toContain('boom');
  });

  it('is idempotent while a login worker is already running', () => {
    const { runner, startWorker } = createRunner();
    runner.start();
    const second = runner.start();
    expect(startWorker).toHaveBeenCalledTimes(1);
    expect(second).toMatchObject({ ok: true, alreadyRunning: true });
  });

  it('cancels through the worker stop message and reports cancellation', () => {
    const { runner, worker } = createRunner();
    runner.start();
    worker.emitMessage({ kind: 'output', chunk: '等待扫码' });
    const stopped = runner.stop();
    expect(worker.posted).toContainEqual({ kind: 'stop' });
    expect(stopped.state).toMatchObject({ running: false, code: null });
    expect(stopped.state.message).toContain('取消');
  });

  it('handles an explicit cancelled done event from the worker', () => {
    const { runner, worker } = createRunner();
    runner.start();
    worker.emitMessage({
      kind: 'done',
      ok: false,
      code: null,
      cancelled: true,
    });
    expect(runner.getState()).toMatchObject({ running: false, code: null });
    expect(runner.getState().message).toContain('取消');
  });

  it('stops the worker and ends the flow after the timeout', () => {
    vi.useFakeTimers();
    const { runner, worker } = createRunner();
    runner.start();
    vi.advanceTimersByTime(180_000);
    expect(worker.posted).toContainEqual({ kind: 'stop' });
    expect(runner.getState()).toMatchObject({ running: false, code: -2 });
    expect(runner.getState().output).toContain('超时');
  });

  it('waits for a pending done message after the worker exits, then reports the exit code', () => {
    vi.useFakeTimers();
    const { runner, worker } = createRunner();
    runner.start();
    worker.emitExit(4);
    expect(runner.getState().running).toBe(true);
    vi.advanceTimersByTime(50);
    expect(runner.getState()).toMatchObject({ running: false, code: 4 });
    expect(runner.getState().message).toContain('4');
  });

  it('ignores messages and exits from a superseded worker', () => {
    const first = new FakeWorker();
    const second = new FakeWorker();
    let worker = first;
    const runner = createBili23LoginRunner({
      startWorker: () => worker,
    });
    runner.start();
    runner.stop();
    worker = second;
    runner.start();
    first.emitMessage({ kind: 'output', chunk: 'stale' });
    first.emitExit(1);
    expect(runner.getState().output).toBe('');
    expect(runner.getState().running).toBe(true);
  });

  it('checks cookie.json existence next to config.json without reading content', async () => {
    const accessed: string[] = [];
    const { runner } = createRunner({
      fileExists: async (target) => {
        accessed.push(target);
        return true;
      },
      configPath: async () => 'C:/bili23/config.json',
    });
    const result = await runner.checkCredentials();
    expect(result).toEqual({ configured: true });
    expect(accessed).toEqual([
      expect.stringMatching(/[\\/]bili23[\\/]cookie\.json$/),
    ]);
  });

  it('reports missing credentials when cookie.json does not exist', async () => {
    const { runner } = createRunner({
      fileExists: async () => false,
      configPath: async () => 'C:/bili23/config.json',
    });
    expect(await runner.checkCredentials()).toEqual({ configured: false });
  });

  it('does not check credentials when no fileExists probe is provided', async () => {
    const { runner } = createRunner();
    expect(await runner.checkCredentials()).toEqual({ configured: false });
  });

  it('resolves the config path printed by a config-path worker', async () => {
    let listener: ((message: unknown) => void) | null = null;
    const worker = new FakeWorker();
    worker.on('message', (message) => listener?.(message));
    const pending = probeBili23ConfigPath((onEvent) => {
      listener = onEvent as (message: unknown) => void;
      return worker;
    });
    worker.emitMessage({
      kind: 'output',
      chunk: 'C:/Users/test/Bili23/config.json\n',
    });
    worker.emitMessage({ kind: 'done', ok: true, code: 0 });
    expect(await pending).toBe('C:/Users/test/Bili23/config.json');
  });

  it('rejects the config-path probe when the worker reports a failure', async () => {
    let listener: ((message: unknown) => void) | null = null;
    const worker = new FakeWorker();
    worker.on('message', (message) => listener?.(message));
    const pending = probeBili23ConfigPath((onEvent) => {
      listener = onEvent as (message: unknown) => void;
      return worker;
    });
    worker.emitMessage({
      kind: 'done',
      ok: false,
      code: -1,
      message: 'spawn bili23 ENOENT',
    });
    await expect(pending).rejects.toThrow('ENOENT');
  });

  it('rejects the config-path probe when the worker launch throws', async () => {
    await expect(
      probeBili23ConfigPath(() => {
        throw new Error('fork failed');
      }),
    ).rejects.toThrow('fork failed');
  });
});
