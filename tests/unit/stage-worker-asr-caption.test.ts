import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:child_process', async () => {
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const { mkdir: mkdirAsync, writeFile: writeFileAsync } =
    await import('node:fs/promises');
  type Behavior = 'ok' | 'bad' | 'fail' | 'hang';
  type KillPolicy = 'none' | 'close-1' | 'write-and-close-0';
  let behavior: Behavior = 'ok';
  let srtContent = '';
  let killPolicy: KillPolicy = 'none';
  const setBehavior = (next: Behavior, content: string) => {
    behavior = next;
    srtContent = content;
  };
  const setKillPolicy = (next: KillPolicy) => {
    killPolicy = next;
  };
  const spawn = vi.fn((_command: string, args: readonly string[]) => {
    const listeners: Record<string, Array<(...args: unknown[]) => void>> = {};
    const outIndex = args.indexOf('--out-dir');
    const outDir = outIndex >= 0 ? args[outIndex + 1] : undefined;
    const emit = (event: string, ...payload: unknown[]) => {
      (listeners[event] ?? []).forEach((listener) => listener(...payload));
    };
    const child = {
      stdout: {
        setEncoding: vi.fn(),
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
        if (killPolicy === 'close-1') {
          emit('exit', 1);
          emit('close', 1);
        } else if (killPolicy === 'write-and-close-0') {
          if (outDir) {
            mkdirSync(outDir, { recursive: true });
            writeFileSync(path.join(outDir, 'subtitles.srt'), srtContent);
          }
          emit('exit', 0);
          emit('close', 0);
        }
      }),
    };
    void (async () => {
      await Promise.resolve();
      if ((behavior === 'ok' || behavior === 'bad') && outDir) {
        await mkdirAsync(outDir, { recursive: true });
        await writeFileAsync(path.join(outDir, 'subtitles.srt'), srtContent);
      }
      if (behavior === 'hang') {
        return;
      }
      (listeners['stdout:data'] ?? []).forEach((listener) =>
        listener(Buffer.from('ignored stdout', 'utf8')),
      );
      (listeners['stderr:data'] ?? []).forEach((listener) =>
        listener(Buffer.from('Traceback: C:\\secret\\stderr.txt', 'utf8')),
      );
      const closeCode = behavior === 'fail' ? 1 : 0;
      emit('exit', closeCode);
      emit('close', closeCode);
    })();
    return child;
  });
  return {
    spawn,
    __setBehavior: setBehavior,
    __setKillPolicy: setKillPolicy,
  };
});

import * as childProcess from 'node:child_process';
import { startStageWorker } from '../../src/worker/stage-worker.js';

const mockControl = childProcess as unknown as {
  __setBehavior: (
    behavior: 'ok' | 'bad' | 'fail' | 'hang',
    content: string,
  ) => void;
  __setKillPolicy: (policy: 'none' | 'close-1' | 'write-and-close-0') => void;
};
const setBehavior = mockControl.__setBehavior;
const setKillPolicy = mockControl.__setKillPolicy;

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

const VALID_SRT =
  '1\n00:00:00,000 --> 00:00:03,000\nFunASR 中文转写\n\n2\n00:00:04,000 --> 00:00:06,000\n第二句\n';

describe('stage worker asr-caption job', () => {
  let root: string;
  let taskDir: string;
  let attemptDir: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    setBehavior('ok', '');
    setKillPolicy('none');
    root = await mkdtemp(path.join(tmpdir(), 'v2k-wasr-'));
    taskDir = path.join(root, 'T');
    attemptDir = path.join(taskDir, 'source', 'attempt-001');
    await mkdir(attemptDir, { recursive: true });
    await mkdir(path.join(root, 'asr-out'), { recursive: true });
    await writeFile(path.join(attemptDir, 'video.mp4'), Buffer.from('fake'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  async function runJob(request: Record<string, unknown>) {
    const port = createFakePort();
    const exits: number[] = [];
    startStageWorker({
      port: port as never,
      client: {} as never,
      exit: (code) => exits.push(code),
    });
    port.deliver({ jobId: 'asr-1', kind: 'asr-caption', ...request });
    await waitFor(() => port.emitted.length > 0 && exits.length > 0);
    return { port, exits };
  }

  async function waitFor(predicate: () => boolean, attempts = 100) {
    for (let i = 0; i < attempts; i += 1) {
      if (predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }

  function baseRequest(overrides: Record<string, unknown> = {}) {
    return {
      taskRootDir: taskDir,
      attemptDirName: 'attempt-001',
      videoPath: path.join(attemptDir, 'video.mp4'),
      pythonPath: path.join(root, '.venv-funasr', 'Scripts', 'python.exe'),
      scriptPath: path.join(root, 'scripts', 'asr_caption.py'),
      outDir: path.join(root, 'asr-out'),
      language: 'zh',
      model: 'iic/SenseVoiceSmall',
      ...overrides,
    };
  }

  it('writes validated funasr-zh.srt and returns a SHA-256 artifact without stderr leakage', async () => {
    setBehavior('ok', VALID_SRT);
    const { port, exits } = await runJob(baseRequest());
    expect(exits).toEqual([0]);
    expect(port.emitted[0]).toMatchObject({
      jobId: 'asr-1',
      kind: 'done',
      ok: true,
    });
    const event = port.emitted[0] as {
      outcome: {
        kind: 'asr-caption';
        artifacts: Array<{ fileName: string; kind: string; sha256: string }>;
      };
    };
    expect(event.outcome.kind).toBe('asr-caption');
    expect(event.outcome.artifacts).toHaveLength(1);
    expect(event.outcome.artifacts[0]?.fileName).toBe('funasr-zh.srt');
    expect(event.outcome.artifacts[0]?.kind).toBe('subtitle');
    expect(event.outcome.artifacts[0]?.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(port.emitted[0])).not.toContain('Traceback');
    expect(JSON.stringify(port.emitted[0])).not.toContain('secret');
    expect(childProcess.spawn).toHaveBeenCalledWith(
      baseRequest().pythonPath,
      expect.arrayContaining([
        '--asr-backend',
        'funasr',
        '--model',
        'iic/SenseVoiceSmall',
      ]),
      expect.any(Object),
    );
    expect(await readFile(path.join(attemptDir, 'funasr-zh.srt'), 'utf8')).toBe(
      VALID_SRT,
    );
  });

  it('defaults a missing model to iic/SenseVoiceSmall', async () => {
    setBehavior('ok', VALID_SRT);
    const { port } = await runJob(baseRequest({ model: undefined }));
    expect(port.emitted[0]).toMatchObject({ ok: true });
    expect(childProcess.spawn).toHaveBeenCalledWith(
      baseRequest().pythonPath,
      expect.arrayContaining(['--model', 'iic/SenseVoiceSmall']),
      expect.any(Object),
    );
  });

  it('removes stale temp files before writing the final subtitle', async () => {
    setBehavior('ok', VALID_SRT);
    const stale = path.join(attemptDir, 'funasr-zh.srt.tmp-999');
    await writeFile(stale, 'stale');
    const { port } = await runJob(baseRequest());
    expect(port.emitted[0]).toMatchObject({ ok: true });
    await expect(readFile(stale, 'utf8')).rejects.toThrow();
    expect(await readdir(attemptDir)).not.toContain('funasr-zh.srt.tmp-999');
  });

  it('rejects invalid SRT without leaving partial files', async () => {
    setBehavior('bad', 'not an srt');
    const stale = path.join(attemptDir, 'funasr-zh.srt.tmp-999');
    await writeFile(stale, 'stale');
    const { port, exits } = await runJob(baseRequest());
    expect(exits).toEqual([0]);
    expect(port.emitted[0]).toMatchObject({
      jobId: 'asr-1',
      kind: 'done',
      ok: false,
      error: { code: 'SUBTITLE_INVALID_FORMAT' },
      artifacts: [],
    });
    await expect(
      readFile(path.join(attemptDir, 'funasr-zh.srt'), 'utf8'),
    ).rejects.toThrow();
    await expect(readFile(stale, 'utf8')).rejects.toThrow();
  });

  it('maps non-zero CLI exit to ASR_FAILED without partial files', async () => {
    setBehavior('fail', '');
    const { port, exits } = await runJob(baseRequest());
    expect(exits).toEqual([0]);
    expect(port.emitted[0]).toMatchObject({
      jobId: 'asr-1',
      kind: 'done',
      ok: false,
      error: { code: 'ASR_FAILED' },
      artifacts: [],
    });
    expect(JSON.stringify(port.emitted[0])).not.toContain('Traceback');
    expect(JSON.stringify(port.emitted[0])).not.toContain('secret');
    await expect(
      readFile(path.join(attemptDir, 'funasr-zh.srt'), 'utf8'),
    ).rejects.toThrow();
  });

  it('kills the Python child when the worker port closes during transcription', async () => {
    setBehavior('hang', '');
    const port = createFakePort();
    const exits: number[] = [];
    startStageWorker({
      port: port as never,
      client: {} as never,
      exit: (code) => exits.push(code),
    });
    port.deliver({
      jobId: 'asr-1',
      kind: 'asr-caption',
      ...baseRequest({ timeoutMs: 600_000 }),
    });
    await waitFor(() => vi.mocked(childProcess.spawn).mock.results.length > 0);
    port.close();
    const child = vi.mocked(childProcess.spawn).mock.results[0]?.value as {
      kill?: ReturnType<typeof vi.fn>;
    };
    expect(child?.kill).toHaveBeenCalled();
  });

  it('handles a cancel message by killing the Python child without writing output', async () => {
    setBehavior('hang', '');
    setKillPolicy('close-1');
    const port = createFakePort();
    const exits: number[] = [];
    startStageWorker({
      port: port as never,
      client: {} as never,
      exit: (code) => exits.push(code),
    });
    port.deliver({
      jobId: 'asr-1',
      kind: 'asr-caption',
      ...baseRequest({ timeoutMs: 600_000 }),
    });
    await waitFor(() => vi.mocked(childProcess.spawn).mock.results.length > 0);
    port.deliver({ jobId: 'asr-1', kind: 'cancel' });
    await waitFor(() => port.emitted.length > 0 && exits.length > 0);
    expect(port.emitted[0]).toMatchObject({
      jobId: 'asr-1',
      kind: 'done',
      ok: false,
      error: { code: 'ASR_FAILED' },
      artifacts: [],
    });
    const child = vi.mocked(childProcess.spawn).mock.results[0]?.value as {
      kill?: ReturnType<typeof vi.fn>;
    };
    expect(child?.kill).toHaveBeenCalled();
    await expect(
      readFile(path.join(attemptDir, 'funasr-zh.srt'), 'utf8'),
    ).rejects.toThrow();
  });

  it('kills the Python child and returns ASR_TIMEOUT on timeout', async () => {
    setBehavior('hang', '');
    const port = createFakePort();
    const exits: number[] = [];
    startStageWorker({
      port: port as never,
      client: {} as never,
      exit: (code) => exits.push(code),
    });
    port.deliver({
      jobId: 'asr-1',
      kind: 'asr-caption',
      ...baseRequest({ timeoutMs: 20 }),
    });
    await waitFor(() => port.emitted.length > 0);
    expect(port.emitted[0]).toMatchObject({
      jobId: 'asr-1',
      kind: 'done',
      ok: false,
      error: { code: 'ASR_TIMEOUT' },
      artifacts: [],
    });
    const child = vi.mocked(childProcess.spawn).mock.results[0]?.value as {
      kill?: ReturnType<typeof vi.fn>;
    };
    expect(child?.kill).toHaveBeenCalled();
  });

  it('ignores a late successful close after the timeout fired', async () => {
    setBehavior('hang', VALID_SRT);
    setKillPolicy('write-and-close-0');
    const { port, exits } = await runJob(
      baseRequest({ timeoutMs: 20, outDir: path.join(root, 'asr-out') }),
    );
    expect(exits).toEqual([0]);
    expect(port.emitted).toHaveLength(1);
    expect(port.emitted[0]).toMatchObject({
      ok: false,
      error: { code: 'ASR_TIMEOUT' },
    });
    await expect(
      readFile(path.join(attemptDir, 'funasr-zh.srt'), 'utf8'),
    ).rejects.toThrow();
  });

  it('discards a successful close that arrives after cancellation', async () => {
    setBehavior('hang', VALID_SRT);
    setKillPolicy('write-and-close-0');
    const port = createFakePort();
    const exits: number[] = [];
    startStageWorker({
      port: port as never,
      client: {} as never,
      exit: (code) => exits.push(code),
    });
    port.deliver({
      jobId: 'asr-1',
      kind: 'asr-caption',
      ...baseRequest({ timeoutMs: 600_000 }),
    });
    await waitFor(() => vi.mocked(childProcess.spawn).mock.results.length > 0);
    port.deliver({ jobId: 'asr-1', kind: 'cancel' });
    await waitFor(() => port.emitted.length > 0 && exits.length > 0);
    expect(port.emitted[0]).toMatchObject({
      ok: false,
      error: { code: 'ASR_FAILED' },
    });
    await expect(
      readFile(path.join(attemptDir, 'funasr-zh.srt'), 'utf8'),
    ).rejects.toThrow();
  });
});
