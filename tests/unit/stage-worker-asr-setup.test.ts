import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:child_process', async () => {
  type Behavior = 'ok' | 'exit3' | 'fail' | 'hang' | 'enoent';
  let behavior: Behavior = 'ok';
  const setBehavior = (next: Behavior) => {
    behavior = next;
  };
  const spawn = vi.fn((_command: string, _args: readonly string[]) => {
    const listeners: Record<string, Array<(...args: unknown[]) => void>> = {};
    const emit = (event: string, ...payload: unknown[]) => {
      (listeners[event] ?? []).forEach((listener) => listener(...payload));
    };
    const child = {
      stdout: {
        on: vi.fn((event: string, listener: (...args: unknown[]) => void) => {
          (listeners[`stdout:${event}`] ??= []).push(listener);
        }),
      },
      stderr: {
        on: vi.fn((event: string, listener: (...args: unknown[]) => void) => {
          (listeners[`stderr:${event}`] ??= []).push(listener);
        }),
      },
      on: vi.fn((event: string, listener: (...args: unknown[]) => void) => {
        (listeners[event] ??= []).push(listener);
      }),
      kill: vi.fn(() => {
        emit('exit', 1);
        emit('close', 1);
      }),
    };
    void (async () => {
      await Promise.resolve();
      if (behavior === 'enoent') {
        emit('error', Object.assign(new Error('ENOENT'), { code: 'ENOENT' }));
        emit('close', -1);
        return;
      }
      if (behavior === 'hang') {
        return;
      }
      emit(
        'stdout:data',
        Buffer.from(
          '[setup-funasr] Creating virtual environment: C:\\tmp\\.venv-funasr\r\n[setup',
          'utf8',
        ),
      );
      emit(
        'stdout:data',
        Buffer.from(
          '-funasr] Installing funasr>=1.4.29,<2 ...\n[setup-funasr] Done. Python: x\n',
          'utf8',
        ),
      );
      emit(
        'stderr:data',
        Buffer.from('Traceback: C:\\secret\\setup.txt', 'utf8'),
      );
      if (behavior === 'ok') {
        emit('exit', 0);
        emit('close', 0);
        return;
      }
      if (behavior === 'exit3') {
        emit('exit', 3);
        emit('close', 3);
        return;
      }
      emit('exit', 1);
      emit('close', 1);
    })();
    return child;
  });
  return {
    spawn,
    __setBehavior: setBehavior,
  };
});

import * as childProcess from 'node:child_process';
import { startStageWorker } from '../../src/worker/stage-worker.js';

const mockControl = childProcess as unknown as {
  __setBehavior: (
    behavior: 'ok' | 'exit3' | 'fail' | 'hang' | 'enoent',
  ) => void;
};
const setBehavior = mockControl.__setBehavior;

interface FakePort {
  on(
    _event: 'message' | 'close',
    listener: ((message: unknown) => void) | (() => void),
  ): void;
  start(): void;
  postMessage(message: unknown): void;
  emitted: unknown[];
  deliver(message: unknown): void;
  close(): void;
}

function createFakePort(): FakePort {
  const listeners: Array<(message: unknown) => void> = [];
  const closeListeners: Array<() => void> = [];
  return {
    emitted: [],
    on(event, listener) {
      if (event === 'close') closeListeners.push(listener as () => void);
      else listeners.push(listener as (message: unknown) => void);
    },
    start() {},
    postMessage(message) {
      this.emitted.push(message);
    },
    deliver(message) {
      for (const listener of listeners) listener(message);
    },
    close() {
      for (const listener of closeListeners) listener();
    },
  };
}

async function waitFor(predicate: () => boolean, attempts = 100) {
  for (let i = 0; i < attempts; i += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

describe('stage worker asr-setup job', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setBehavior('ok');
  });

  afterEach(() => {
    setBehavior('ok');
  });

  function baseRequest(overrides: Record<string, unknown> = {}) {
    return {
      jobId: 'setup-1',
      kind: 'asr-setup',
      venvDir: path.join('root', '.venv-funasr'),
      scriptPath: path.join('root', 'scripts', 'setup_funasr.py'),
      model: 'iic/SenseVoiceSmall',
      ...overrides,
    };
  }

  function doneEvents(port: FakePort) {
    return port.emitted.filter(
      (event) => (event as { kind?: string }).kind === 'done',
    );
  }

  function startWorker() {
    const port = createFakePort();
    const exits: number[] = [];
    startStageWorker({
      port: port as never,
      client: {} as never,
      exit: (code) => exits.push(code),
    });
    return { port, exits };
  }

  it('streams stdout as log events and maps exit 0 to the asr-setup outcome', async () => {
    const { port, exits } = startWorker();
    port.deliver(baseRequest());
    await waitFor(() => doneEventsSettled(port, exits));

    const logs = port.emitted.filter(
      (event) => (event as { kind?: string }).kind === 'log',
    );
    expect(logs).toEqual([
      {
        jobId: 'setup-1',
        kind: 'log',
        line: '[setup-funasr] Creating virtual environment: C:\\tmp\\.venv-funasr',
      },
      {
        jobId: 'setup-1',
        kind: 'log',
        line: '[setup-funasr] Installing funasr>=1.4.29,<2 ...',
      },
      {
        jobId: 'setup-1',
        kind: 'log',
        line: '[setup-funasr] Done. Python: x',
      },
    ]);
    const done = doneEvents(port);
    expect(done).toHaveLength(1);
    expect(done[0]).toEqual({
      jobId: 'setup-1',
      kind: 'done',
      ok: true,
      outcome: { kind: 'asr-setup' },
    });
    expect(exits).toEqual([0]);
    expect(JSON.stringify(port.emitted)).not.toContain('Traceback');
    expect(JSON.stringify(port.emitted)).not.toContain('secret');

    const spawnCall = vi.mocked(childProcess.spawn).mock.calls[0]!;
    const args = spawnCall[1];
    expect(args).toContain(baseRequest().scriptPath);
    expect(args).toEqual(
      expect.arrayContaining([
        '--venv-dir',
        baseRequest().venvDir,
        '--model',
        'iic/SenseVoiceSmall',
      ]),
    );
    expect(args).not.toContain('--python');
    const options = spawnCall[2] as { env?: Record<string, string> };
    expect(options.env?.PYTHONIOENCODING).toBe('utf-8');
    expect(options.env?.FUNASR_MODELSCOPE_LOCAL_ONLY).toBeUndefined();
  });

  it('uses an explicit pythonPath as launcher and passes it as --python', async () => {
    const { port, exits } = startWorker();
    port.deliver(baseRequest({ pythonPath: 'C:\\Py311\\python.exe' }));
    await waitFor(() => doneEventsSettled(port, exits));

    const spawnCall = vi.mocked(childProcess.spawn).mock.calls[0]!;
    expect(spawnCall[0]).toBe('C:\\Py311\\python.exe');
    expect(spawnCall[1]).toEqual(
      expect.arrayContaining(['--python', 'C:\\Py311\\python.exe']),
    );
    expect(doneEvents(port)[0]).toMatchObject({ ok: true });
  });

  it('maps exit 3 to FATAL_NO_PYTHON', async () => {
    setBehavior('exit3');
    const { port, exits } = startWorker();
    port.deliver(baseRequest());
    await waitFor(() => doneEventsSettled(port, exits));

    expect(exits).toEqual([0]);
    expect(doneEvents(port)[0]).toMatchObject({
      jobId: 'setup-1',
      kind: 'done',
      ok: false,
      error: { code: 'FATAL_NO_PYTHON' },
      artifacts: [],
    });
  });

  it('maps any other non-zero exit to FATAL_INSTALL_FAILED without stderr leakage', async () => {
    setBehavior('fail');
    const { port, exits } = startWorker();
    port.deliver(baseRequest());
    await waitFor(() => doneEventsSettled(port, exits));

    expect(exits).toEqual([0]);
    expect(doneEvents(port)[0]).toMatchObject({
      jobId: 'setup-1',
      kind: 'done',
      ok: false,
      error: { code: 'FATAL_INSTALL_FAILED' },
      artifacts: [],
    });
    expect(JSON.stringify(port.emitted)).not.toContain('Traceback');
    expect(JSON.stringify(port.emitted)).not.toContain('secret');
  });

  it('returns FATAL_NO_PYTHON when the explicit python cannot be spawned', async () => {
    setBehavior('enoent');
    const { port, exits } = startWorker();
    port.deliver(baseRequest({ pythonPath: 'C:\\missing\\python.exe' }));
    await waitFor(() => doneEventsSettled(port, exits));

    // An explicit override is authoritative: no fallback launcher is tried.
    expect(childProcess.spawn).toHaveBeenCalledTimes(1);
    expect(doneEvents(port)[0]).toMatchObject({
      ok: false,
      error: { code: 'FATAL_NO_PYTHON' },
    });
  });

  it('kills the setup subprocess and returns DOWNLOAD_CANCELLED on cancel', async () => {
    setBehavior('hang');
    const { port, exits } = startWorker();
    port.deliver(baseRequest());
    await waitFor(() => vi.mocked(childProcess.spawn).mock.results.length > 0);
    port.deliver({ jobId: 'setup-1', kind: 'cancel' });
    await waitFor(() => doneEventsSettled(port, exits));

    const child = vi.mocked(childProcess.spawn).mock.results[0]?.value as {
      kill?: ReturnType<typeof vi.fn>;
    };
    expect(child.kill).toHaveBeenCalled();
    expect(doneEvents(port)[0]).toMatchObject({
      jobId: 'setup-1',
      kind: 'done',
      ok: false,
      error: { code: 'DOWNLOAD_CANCELLED' },
      artifacts: [],
    });
  });

  it('returns FATAL_INSTALL_FAILED and kills the child on timeout', async () => {
    setBehavior('hang');
    const { port, exits } = startWorker();
    port.deliver(baseRequest({ timeoutMs: 20 }));
    await waitFor(() => doneEventsSettled(port, exits));

    const child = vi.mocked(childProcess.spawn).mock.results[0]?.value as {
      kill?: ReturnType<typeof vi.fn>;
    };
    expect(child.kill).toHaveBeenCalled();
    expect(doneEvents(port)[0]).toMatchObject({
      ok: false,
      error: { code: 'FATAL_INSTALL_FAILED' },
    });
  });
});

function doneEventsSettled(port: FakePort, exits: number[]): boolean {
  return (
    port.emitted.some(
      (event) => (event as { kind?: string }).kind === 'done',
    ) && exits.length > 0
  );
}
