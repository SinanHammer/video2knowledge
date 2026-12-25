import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';
import {
  loginWorkerModeFromArgv,
  startLoginWorker,
} from '../../src/worker/bili23-login-worker.js';
import type { LoginWorkerPort } from '../../src/shared/login-contracts.js';

class FakePort implements LoginWorkerPort {
  listeners: Array<(message: unknown) => void> = [];
  posted: Array<Record<string, unknown>> = [];

  on(_event: 'message', listener: (message: unknown) => void): this {
    this.listeners.push(listener);
    return this;
  }

  postMessage(message: unknown): void {
    this.posted.push(message as Record<string, unknown>);
  }

  emit(message: unknown): void {
    for (const listener of this.listeners) {
      listener(message);
    }
  }
}

class FakeChild {
  stdout = new EventEmitter();
  stderr = new EventEmitter();
  killed = false;
  private readonly events = new EventEmitter();

  on(event: 'error', listener: (error: Error) => void): this;
  on(event: 'close', listener: (code: number | null) => void): this;
  on(
    event: 'error' | 'close',
    listener: ((error: Error) => void) | ((code: number | null) => void),
  ): this {
    this.events.on(event, listener as (...args: unknown[]) => void);
    return this;
  }

  emitData(chunk: string): void {
    this.stdout.emit('data', Buffer.from(chunk, 'utf8'));
  }

  emitError(error: Error): void {
    this.events.emit('error', error);
  }

  emitClose(code: number | null): void {
    this.events.emit('close', code);
  }

  kill(): void {
    this.killed = true;
  }
}

function setup(
  options: {
    platform?: NodeJS.Platform;
    child?: FakeChild;
    spawnError?: Error;
  } = {},
) {
  const port = new FakePort();
  const child = options.child ?? new FakeChild();
  const spawn = vi.fn(() => {
    if (options.spawnError) {
      throw options.spawnError;
    }
    return child as unknown as ChildProcess;
  });
  const exit = vi.fn();
  startLoginWorker(port, {
    spawn,
    exit,
    platform: options.platform ?? 'win32',
  });
  return { port, child, spawn, exit };
}

describe('bili23 login worker', () => {
  it('spawns bili23 login qr through the shell on Windows with piped stdio', () => {
    const { spawn } = setup({ platform: 'win32' });
    expect(spawn).toHaveBeenCalledWith(
      'bili23 --no-color login qr',
      [],
      expect.objectContaining({
        shell: true,
        windowsVerbatimArguments: true,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    );
  });

  it('spawns directly with args on POSIX', () => {
    const { spawn } = setup({ platform: 'linux' });
    expect(spawn).toHaveBeenCalledWith(
      'bili23',
      ['--no-color', 'login', 'qr'],
      expect.not.objectContaining({ shell: true }),
    );
  });

  it('streams sanitized stdout and stderr chunks and reports done on close 0', () => {
    const { port, child, exit } = setup();
    child.emitData('\u001b[32m扫码\u001b[0m\n');
    child.stderr.emit('data', Buffer.from('warn\u0007', 'utf8'));
    expect(port.posted[0]).toEqual({ kind: 'output', chunk: '扫码\n' });
    expect(port.posted[1]).toEqual({ kind: 'output', chunk: 'warn' });
    child.emitClose(0);
    expect(port.posted.at(-1)).toMatchObject({
      kind: 'done',
      ok: true,
      code: 0,
    });
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('reports non-zero exit as not ok', () => {
    const { port, child } = setup();
    child.emitClose(4);
    expect(port.posted.at(-1)).toMatchObject({
      kind: 'done',
      ok: false,
      code: 4,
    });
  });

  it('cancels the child when the parent sends stop', () => {
    const { port, child, exit } = setup();
    port.emit({ kind: 'stop' });
    expect(child.killed).toBe(true);
    expect(port.posted.at(-1)).toMatchObject({
      kind: 'done',
      ok: false,
      cancelled: true,
      code: null,
    });
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('reports spawn errors and thrown spawn without leaving the worker silent', () => {
    const withError = setup();
    withError.child.emitError(new Error('spawn bili23 ENOENT'));
    expect(withError.port.posted.at(-1)).toMatchObject({
      kind: 'done',
      ok: false,
      code: -1,
    });
    expect(String(withError.port.posted.at(-1)?.message)).toContain('ENOENT');

    const thrown = setup({ spawnError: new Error('boom') });
    expect(thrown.port.posted.at(-1)).toMatchObject({
      kind: 'done',
      ok: false,
      code: -1,
    });
    expect(String(thrown.port.posted.at(-1)?.message)).toContain('boom');
  });

  it('spawns the config-path probe when started in config-path mode', () => {
    const port = new FakePort();
    const child = new FakeChild();
    const spawn = vi.fn(() => child as unknown as ChildProcess);
    startLoginWorker(port, {
      spawn,
      exit: vi.fn(),
      platform: 'linux',
      mode: 'config-path',
    });
    expect(spawn).toHaveBeenCalledWith(
      'bili23',
      ['--no-color', 'config', 'path'],
      expect.objectContaining({ stdio: ['ignore', 'pipe', 'pipe'] }),
    );
    child.emitData('C:/Users/test/Bili23/config.json\n');
    child.emitClose(0);
    expect(port.posted).toEqual([
      { kind: 'output', chunk: 'C:/Users/test/Bili23/config.json\n' },
      { kind: 'done', ok: true, code: 0, output: '' },
    ]);
  });

  it('selects config-path mode from the worker argv and otherwise login', () => {
    expect(loginWorkerModeFromArgv(['--config-path'])).toBe('config-path');
    expect(loginWorkerModeFromArgv([])).toBe('login');
  });
});
