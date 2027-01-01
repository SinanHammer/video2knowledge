import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:child_process', async () => {
  const { mkdir: mkdirAsync, writeFile: writeFileAsync } =
    await import('node:fs/promises');
  let behavior: 'ok' | 'bad' | 'fail' | 'hang' = 'ok';
  let srtContent = '';
  const setBehavior = (
    next: 'ok' | 'bad' | 'fail' | 'hang',
    content: string,
  ) => {
    behavior = next;
    srtContent = content;
  };
  const spawn = vi.fn((_command: string, args: readonly string[]) => {
    const listeners: Record<string, Array<(...args: unknown[]) => void>> = {};
    const child = {
      stdout: {
        setEncoding: vi.fn(),
        on: vi.fn((_event: string, listener: (...args: unknown[]) => void) => {
          (listeners.stdout ??= []).push(listener);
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
      kill: vi.fn(),
    };
    const outIndex = args.indexOf('--out-dir');
    const outDir = outIndex >= 0 ? args[outIndex + 1] : undefined;
    void (async () => {
      await Promise.resolve();
      if (behavior === 'ok' && outDir) {
        await mkdirAsync(outDir, { recursive: true });
        await writeFileAsync(path.join(outDir, 'subtitles.srt'), srtContent);
      } else if (behavior === 'bad' && outDir) {
        await mkdirAsync(outDir, { recursive: true });
        await writeFileAsync(path.join(outDir, 'subtitles.srt'), srtContent);
      }
      if (behavior === 'hang') {
        return;
      }
      (listeners.stdout ?? []).forEach((listener) =>
        listener(Buffer.from('ignored stdout', 'utf8')),
      );
      const closeCode = behavior === 'fail' ? 1 : 0;
      (listeners.exit ?? []).forEach((listener) => listener(closeCode));
      (listeners.close ?? []).forEach((listener) => listener(closeCode));
    })();
    return child;
  });
  return { spawn, __setBehavior: setBehavior };
});

import * as childProcess from 'node:child_process';
import { startStageWorker } from '../../src/worker/stage-worker.js';

const setBehavior = (
  childProcess as unknown as {
    __setBehavior: (
      behavior: 'ok' | 'bad' | 'fail' | 'hang',
      content: string,
    ) => void;
  }
).__setBehavior;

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
    for (let i = 0; i < 100; i += 1) {
      if (port.emitted.length > 0 && exits.length > 0) break;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    return { port, exits };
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
      model: 'SenseVoiceSmall',
      ...overrides,
    };
  }

  it('writes validated funasr-zh.srt and returns a SHA-256 artifact', async () => {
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
    expect(childProcess.spawn).toHaveBeenCalledWith(
      baseRequest().pythonPath,
      expect.arrayContaining([
        '--asr-backend',
        'funasr',
        '--model',
        'SenseVoiceSmall',
      ]),
      expect.any(Object),
    );
    expect(await readFile(path.join(attemptDir, 'funasr-zh.srt'), 'utf8')).toBe(
      VALID_SRT,
    );
  });

  it('rejects invalid SRT without leaving partial files', async () => {
    setBehavior('bad', 'not an srt');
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
    for (
      let i = 0;
      i < 100 && vi.mocked(childProcess.spawn).mock.results.length === 0;
      i += 1
    ) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    port.close();
    const spawnResult = vi.mocked(childProcess.spawn).mock.results[0];
    expect(spawnResult).toBeDefined();
    const child = (spawnResult as { value?: { kill?: unknown } }).value;
    expect(child?.kill).toHaveBeenCalled();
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
    for (let i = 0; i < 100 && port.emitted.length === 0; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect(port.emitted[0]).toMatchObject({
      jobId: 'asr-1',
      kind: 'done',
      ok: false,
      error: { code: 'ASR_TIMEOUT' },
      artifacts: [],
    });
    const spawnResult = vi.mocked(childProcess.spawn).mock.results[0];
    expect(spawnResult).toBeDefined();
    const child = (spawnResult as { value?: { kill?: unknown } }).value;
    expect(child?.kill).toHaveBeenCalled();
  });
});
