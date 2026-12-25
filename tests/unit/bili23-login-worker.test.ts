import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

function setup(
  options: {
    generate?: (deps?: unknown) => Promise<{ url: string; qrcodeKey: string }>;
    poll?: (
      key: string,
      deps?: unknown,
    ) => Promise<{
      status: 'waiting' | 'scanned' | 'expired' | 'succeeded';
      cookies: Record<string, string> | null;
    }>;
    writeCookie?: (
      dir: string,
      cookies: Record<string, string>,
    ) => Promise<void>;
    spawn?: () => unknown;
  } = {},
) {
  const port = new FakePort();
  const exit = vi.fn();
  const generate = vi.fn(
    options.generate ??
      (async () => ({
        url: 'https://account.bilibili.com/qr?qrcode_key=k1',
        qrcodeKey: 'k1',
      })),
  );
  const poll = vi.fn(
    options.poll ??
      (async () => ({ status: 'waiting' as const, cookies: null })),
  );
  const writeCookie = vi.fn(options.writeCookie ?? (async () => undefined));
  const spawn = vi.fn(options.spawn ?? (() => new EventEmitter()));
  startLoginWorker(port, {
    spawn: spawn as never,
    exit,
    platform: 'linux',
    client: {
      generateQrCode: generate,
      pollQrCode: poll,
      writeCookieFile: writeCookie,
    },
  });
  return { port, exit, generate, poll, writeCookie, spawn };
}

describe('bili23 login worker', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('generates a QR code after receiving start with a cookie directory', async () => {
    const { port, generate } = setup();
    port.emit({ kind: 'start', cookieDir: 'C:/bili23' });
    await vi.waitFor(() => {
      expect(generate).toHaveBeenCalledTimes(1);
      expect(port.posted.some((event) => event.kind === 'qr')).toBe(true);
    });
    const qr = port.posted.find((event) => event.kind === 'qr');
    expect(qr).toMatchObject({
      kind: 'qr',
      url: 'https://account.bilibili.com/qr?qrcode_key=k1',
    });
    expect(typeof qr?.expiresAt).toBe('number');
    expect(
      port.posted.some(
        (event) =>
          event.kind === 'output' && String(event.chunk).includes('二维码'),
      ),
    ).toBe(false);
  });

  it('unwraps Electron utilityProcess { data } message envelopes', async () => {
    const { port, generate } = setup();
    // In a real utilityProcess, parentPort 'message' emits `{ data, ports }`.
    port.emit({
      data: { kind: 'start', cookieDir: 'C:/bili23' },
      ports: [],
    });
    await vi.waitFor(() => {
      expect(generate).toHaveBeenCalledTimes(1);
      expect(port.posted.some((event) => event.kind === 'qr')).toBe(true);
    });
  });

  it('polls and posts status changes only', async () => {
    vi.useFakeTimers();
    const statuses = [
      { status: 'waiting' as const, cookies: null },
      { status: 'waiting' as const, cookies: null },
      { status: 'scanned' as const, cookies: null },
      { status: 'expired' as const, cookies: null },
    ];
    let index = 0;
    const { port, poll } = setup({
      poll: async () => statuses[Math.min(index++, statuses.length - 1)]!,
    });
    port.emit({ kind: 'start', cookieDir: 'C:/bili23' });
    await vi.advanceTimersByTimeAsync(0);
    expect(port.posted.some((event) => event.kind === 'qr')).toBe(true);
    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(2000);
    const statusesPosted = port.posted
      .filter((event) => event.kind === 'status')
      .map((event) => event.status);
    expect(statusesPosted).toEqual(['scanned', 'expired']);
    expect(poll.mock.calls.every(([key]) => key === 'k1')).toBe(true);
  });

  it('writes cookie.json and posts done when the poll succeeds', async () => {
    vi.useFakeTimers();
    const { port, writeCookie } = setup({
      poll: async () => ({
        status: 'succeeded',
        cookies: { SESSDATA: 's1', bili_jct: 'b2' },
      }),
    });
    port.emit({ kind: 'start', cookieDir: 'C:/bili23' });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(2000);
    expect(writeCookie).toHaveBeenCalledWith('C:/bili23', {
      SESSDATA: 's1',
      bili_jct: 'b2',
    });
    expect(port.posted.at(-1)).toMatchObject({
      kind: 'done',
      ok: true,
      code: 0,
    });
  });

  it('reports generate failures and risk control errors as a readable done event', async () => {
    const { port } = setup({
      generate: async () => {
        throw Object.assign(new Error('B 站拒绝了登录请求（HTTP 412）'), {
          code: 'BILI_LOGIN_RISK_CONTROL',
        });
      },
    });
    port.emit({ kind: 'start', cookieDir: 'C:/bili23' });
    await vi.waitFor(() => {
      expect(port.posted.at(-1)).toMatchObject({ kind: 'done', ok: false });
    });
    expect(String(port.posted.at(-1)?.message)).toContain('412');
  });

  it('stops polling and exits on stop, and reports cancellation', async () => {
    vi.useFakeTimers();
    const { port, poll } = setup();
    port.emit({ kind: 'start', cookieDir: 'C:/bili23' });
    await vi.advanceTimersByTimeAsync(0);
    port.emit({ kind: 'stop' });
    expect(port.posted.at(-1)).toMatchObject({
      kind: 'done',
      ok: false,
      cancelled: true,
      code: null,
    });
    const callsBefore = poll.mock.calls.length;
    await vi.advanceTimersByTimeAsync(6000);
    expect(poll.mock.calls.length).toBe(callsBefore);
  });

  it('regenerates the QR code on refresh and ignores refresh when not expired/running', async () => {
    vi.useFakeTimers();
    let count = 0;
    const { port, generate } = setup({
      poll: async () => {
        count += 1;
        return count === 1
          ? { status: 'expired' as const, cookies: null }
          : { status: 'waiting' as const, cookies: null };
      },
      generate: async () => {
        count += 0;
        return {
          url: `https://account.bilibili.com/qr?n=${generateCount++}`,
          qrcodeKey: `k${generateCount}`,
        };
      },
    });
    let generateCount = 0;
    port.emit({ kind: 'start', cookieDir: 'C:/bili23' });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(2000 + 2000 + 2000);
    const before = generate.mock.calls.length;
    port.emit({ kind: 'refresh' });
    await vi.advanceTimersByTimeAsync(0);
    expect(generate.mock.calls.length).toBeGreaterThan(before);
  });

  it('keeps the config-path mode spawning bili23 and reading stdout', () => {
    const port = new FakePort();
    const child = new EventEmitter() as EventEmitter & {
      stdout: EventEmitter;
      stderr: EventEmitter;
      kill: () => void;
    };
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = vi.fn();
    const spawn = vi.fn(() => child as never);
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
    child.stdout.emit(
      'data',
      Buffer.from('C:/Users/test/Bili23/config.json\n'),
    );
    child.emit('close', 0);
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
