import { describe, expect, it, vi } from 'vitest';
import {
  createStageJobRunner,
  type StageWorkerChild,
} from '../../src/main/stage-job-runner.js';
import { getEvidenceError } from '../../src/shared/evidence-contracts.js';
import type {
  Bili23CancelJobMessage,
  Bili23JobRequest,
  Bili23SetupLogEvent,
  Bili23WorkerEvent,
} from '../../src/shared/download-contracts.js';

class FakeChild implements StageWorkerChild {
  readonly listeners: {
    message: Array<(message: unknown) => void>;
    exit: Array<(code: number) => void>;
  } = { message: [], exit: [] };
  killed = false;
  posted: Bili23JobRequest | Bili23CancelJobMessage | null = null;
  postThrows = false;

  on(event: 'message', listener: (message: unknown) => void): void;
  on(event: 'exit', listener: (code: number) => void): void;
  on(
    event: 'message' | 'exit',
    listener: ((message: unknown) => void) | ((code: number) => void),
  ): void {
    if (event === 'message') {
      this.listeners.message.push(listener as (message: unknown) => void);
    } else {
      this.listeners.exit.push(listener as (code: number) => void);
    }
  }

  kill(): void {
    this.killed = true;
  }

  postMessage(message: Bili23JobRequest | Bili23CancelJobMessage): void {
    if (this.postThrows) {
      throw new Error('postMessage failed');
    }
    this.posted = message;
  }

  emitMessage(message: unknown): void {
    for (const listener of this.listeners.message) {
      listener(message);
    }
  }

  emitExit(code: number): void {
    for (const listener of this.listeners.exit) {
      listener(code);
    }
  }
}

function environmentRequest(): Bili23JobRequest {
  return {
    jobId: 'job-1',
    kind: 'run-stage',
    stage: 'environment',
    canonicalUrl: 'https://www.bilibili.com/video/BV1pGCHzdErG?p=1',
    taskRootDir: 'task-dir',
    attemptDirName: 'attempt-001',
    episodeNumber: 1,
  };
}

function shortLinkRequest(): Bili23JobRequest {
  return {
    jobId: 'probe-1',
    kind: 'probe-short-link',
    source: 'b23.tv/abc',
    episodeNumber: 1,
  };
}

function probePartsRequest(): Bili23JobRequest {
  return {
    jobId: 'probe-parts-1',
    kind: 'probe-parts',
    sourceType: 'bvid',
    bvid: 'BV12345678901',
  };
}

function materialRequest(): Bili23JobRequest {
  return {
    jobId: 'job-material',
    kind: 'run-stage',
    stage: 'material',
    canonicalUrl: 'https://www.bilibili.com/video/BV1pGCHzdErG?p=1',
    taskRootDir: 'task-dir',
    attemptDirName: 'attempt-001',
    episodeNumber: 1,
  };
}

function asrCaptionRequest(): Bili23JobRequest {
  return {
    jobId: 'job-asr',
    kind: 'asr-caption',
    taskRootDir: 'task-dir',
    attemptDirName: 'attempt-001',
    videoPath: 'task-dir/source/attempt-001/video.mp4',
    pythonPath: 'python.exe',
    scriptPath: 'scripts/asr_caption.py',
    outDir: 'task-dir/asr-out',
    language: 'zh',
    model: 'SenseVoiceSmall',
    timeoutMs: 600_000,
  };
}

function asrSetupRequest(): Bili23JobRequest {
  return {
    jobId: 'job-setup',
    kind: 'asr-setup',
    venvDir: 'task-dir/.venv-funasr',
    scriptPath: 'scripts/setup_funasr.py',
    model: 'iic/SenseVoiceSmall',
  };
}

function successEvent(jobId: string): Bili23WorkerEvent {
  return {
    jobId,
    kind: 'done',
    ok: true,
    outcome: {
      kind: 'run-stage',
      stage: 'environment',
      message: 'bili23 3.0.0',
      metadata: null,
      artifacts: [],
    },
  };
}

describe('createStageJobRunner', () => {
  it('returns WORKER_CRASHED when fork throws', async () => {
    const run = createStageJobRunner({
      fork: () => {
        throw new Error('fork failed');
      },
      workerPath: 'worker.cjs',
    });
    const event = await run(environmentRequest());
    expect(event.ok).toBe(false);
    if (!event.ok) {
      expect(event.error.code).toBe('WORKER_CRASHED');
    }
  });

  it('kills the child and returns WORKER_CRASHED when postMessage throws', async () => {
    const child = new FakeChild();
    child.postThrows = true;
    const run = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
      timeoutMs: 5000,
    });
    const event = await run(environmentRequest());
    expect(child.killed).toBe(true);
    expect(event.ok).toBe(false);
    if (!event.ok) {
      expect(event.error.code).toBe('WORKER_CRASHED');
    }
  });

  it('does not preempt asr-caption with the short-stage timeout', async () => {
    vi.useFakeTimers();
    const child = new FakeChild();
    const run = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
      timeoutMs: 5000,
    });
    const pending = run(asrCaptionRequest());
    await vi.advanceTimersByTimeAsync(30_000);
    expect(child.killed).toBe(false);
    child.emitMessage({
      jobId: 'job-asr',
      kind: 'done',
      ok: false,
      error: getEvidenceError('ASR_TIMEOUT')!,
      artifacts: [],
    } satisfies Bili23WorkerEvent);
    const event = await pending;
    expect(event.ok).toBe(false);
    if (!event.ok) {
      expect(event.error.code).toBe('ASR_TIMEOUT');
    }
    vi.useRealTimers();
  });

  it('kills the child and returns WORKER_TIMEOUT on short-stage hang', async () => {
    vi.useFakeTimers();
    const child = new FakeChild();
    const run = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
      timeoutMs: 1000,
    });
    const pending = run(environmentRequest());
    await vi.advanceTimersByTimeAsync(1000);
    const event = await pending;
    expect(child.killed).toBe(true);
    expect(event.ok).toBe(false);
    if (!event.ok) {
      expect(event.error.code).toBe('WORKER_TIMEOUT');
      expect(event.error.retryAction).toContain('重试该阶段');
    }
    vi.useRealTimers();
  });

  it('bounds probe-short-link jobs during task creation', async () => {
    vi.useFakeTimers();
    const child = new FakeChild();
    const run = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
      timeoutMs: 1000,
    });
    const pending = run(shortLinkRequest());
    await vi.advanceTimersByTimeAsync(1000);
    const event = await pending;
    expect(child.killed).toBe(true);
    expect(event.ok).toBe(false);
    if (!event.ok) {
      expect(event.error.code).toBe('WORKER_TIMEOUT');
    }
    vi.useRealTimers();
  });

  it('bounds probe-parts jobs to the default 60-second timeout', async () => {
    vi.useFakeTimers();
    const child = new FakeChild();
    const run = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
    });
    const pending = run(probePartsRequest());
    await vi.advanceTimersByTimeAsync(59_999);
    expect(child.killed).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const event = await pending;
    expect(child.killed).toBe(true);
    expect(event.ok).toBe(false);
    if (!event.ok) {
      expect(event.error.code).toBe('WORKER_TIMEOUT');
    }
    vi.useRealTimers();
  });

  it('returns WORKER_CRASHED when fork or postMessage fails for probe-parts', async () => {
    const forkRun = createStageJobRunner({
      fork: () => {
        throw new Error('fork failed');
      },
      workerPath: 'worker.cjs',
    });
    const forkEvent = await forkRun(probePartsRequest());
    expect(forkEvent.ok).toBe(false);
    if (!forkEvent.ok) {
      expect(forkEvent.error.code).toBe('WORKER_CRASHED');
    }

    const child = new FakeChild();
    child.postThrows = true;
    const postRun = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
      timeoutMs: 5000,
    });
    const postEvent = await postRun(probePartsRequest());
    expect(child.killed).toBe(true);
    expect(postEvent.ok).toBe(false);
    if (!postEvent.ok) {
      expect(postEvent.error.code).toBe('WORKER_CRASHED');
    }
  });

  it('does not time out material download jobs', async () => {
    vi.useFakeTimers();
    const child = new FakeChild();
    const run = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
      timeoutMs: 1000,
    });
    const pending = run(materialRequest());
    await vi.advanceTimersByTimeAsync(10_000);
    child.emitMessage({
      jobId: 'job-material',
      kind: 'done',
      ok: false,
      error: {
        code: 'DOWNLOAD_FAILED',
        needsUser: false,
        message: 'x',
        retryAction: 'y',
      },
      artifacts: [],
    });
    const event = await pending;
    expect(child.killed).toBe(false);
    expect(event.ok).toBe(false);
    if (!event.ok) {
      expect(event.error.code).toBe('DOWNLOAD_FAILED');
    }
    vi.useRealTimers();
  });

  it('returns the normal done event unchanged and clears the timeout', async () => {
    vi.useFakeTimers();
    const child = new FakeChild();
    const run = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
      timeoutMs: 1000,
    });
    const pending = run(environmentRequest());
    child.emitMessage(successEvent('job-1'));
    const event = await pending;
    expect(event).toEqual(successEvent('job-1'));
    expect(child.killed).toBe(false);
    await vi.advanceTimersByTimeAsync(5000);
    vi.useRealTimers();
  });

  it('does not report WORKER_TIMEOUT inside the clean-exit grace window', async () => {
    vi.useFakeTimers();
    const child = new FakeChild();
    const run = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
      timeoutMs: 1000,
    });
    const pending = run(environmentRequest());
    child.emitExit(0);
    await vi.advanceTimersByTimeAsync(40);
    child.emitMessage(successEvent('job-1'));
    const event = await pending;
    expect(event).toEqual(successEvent('job-1'));
    vi.useRealTimers();
  });

  it('reports WORKER_CRASHED when exit 0 has no result after grace', async () => {
    vi.useFakeTimers();
    const child = new FakeChild();
    const run = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
      timeoutMs: 1000,
    });
    const pending = run(environmentRequest());
    child.emitExit(0);
    await vi.advanceTimersByTimeAsync(50);
    const event = await pending;
    expect(event.ok).toBe(false);
    if (!event.ok) {
      expect(event.error.code).toBe('WORKER_CRASHED');
    }
    vi.useRealTimers();
  });

  it('reports WORKER_CRASHED immediately on non-zero exit', async () => {
    const child = new FakeChild();
    const run = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
      timeoutMs: 1000,
    });
    const pending = run(environmentRequest());
    child.emitExit(1);
    const event = await pending;
    expect(event.ok).toBe(false);
    if (!event.ok) {
      expect(event.error.code).toBe('WORKER_CRASHED');
    }
  });

  it('sends a cancel message to the asr-caption worker before falling back to kill', async () => {
    vi.useFakeTimers();
    const child = new FakeChild();
    let cancel: (() => void) | undefined;
    const run = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
      timeoutMs: 1000,
    });
    const pending = run(asrCaptionRequest(), {
      onCancelReady: (fn) => {
        cancel = fn;
      },
    });
    cancel?.();
    expect(child.killed).toBe(false);
    expect(child.posted).toEqual({ kind: 'cancel', jobId: 'job-asr' });
    await vi.advanceTimersByTimeAsync(499);
    expect(child.killed).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(child.killed).toBe(true);
    child.emitExit(1);
    const event = await pending;
    expect(event.ok).toBe(false);
    if (!event.ok) {
      expect(event.error.code).toBe('WORKER_CRASHED');
    }
    vi.useRealTimers();
  });

  it('clears the cancel fallback timer when the asr-caption worker settles', async () => {
    vi.useFakeTimers();
    const child = new FakeChild();
    let cancel: (() => void) | undefined;
    const run = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
      timeoutMs: 1000,
    });
    const pending = run(asrCaptionRequest(), {
      onCancelReady: (fn) => {
        cancel = fn;
      },
    });
    cancel?.();
    const cancelledEvent: Bili23WorkerEvent = {
      jobId: 'job-asr',
      kind: 'done',
      ok: false,
      error: getEvidenceError('ASR_FAILED')!,
      artifacts: [],
    };
    child.emitMessage(cancelledEvent);
    expect(await pending).toEqual(cancelledEvent);
    await vi.advanceTimersByTimeAsync(1000);
    expect(child.killed).toBe(false);
    vi.useRealTimers();
  });

  it('keeps killing other stage workers immediately on cancel', async () => {
    const child = new FakeChild();
    let cancel: (() => void) | undefined;
    const run = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
      timeoutMs: 1000,
    });
    const pending = run(environmentRequest(), {
      onCancelReady: (fn) => {
        cancel = fn;
      },
    });
    cancel?.();
    expect(child.killed).toBe(true);
    child.emitExit(1);
    const event = await pending;
    expect(event.ok).toBe(false);
  });

  it('falls back to the default timeout for invalid overrides', async () => {
    vi.useFakeTimers();
    const child = new FakeChild();
    const run = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
      fallbackTimeoutMs: Number('not-a-number'),
    });
    const pending = run(environmentRequest());
    await vi.advanceTimersByTimeAsync(59_999);
    child.emitMessage(successEvent('job-1'));
    const event = await pending;
    expect(event.ok).toBe(true);
    vi.useRealTimers();
  });

  it('accepts a valid numeric timeout override', async () => {
    vi.useFakeTimers();
    const child = new FakeChild();
    const run = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
      fallbackTimeoutMs: 2000,
    });
    const pending = run(environmentRequest());
    await vi.advanceTimersByTimeAsync(2000);
    const event = await pending;
    expect(child.killed).toBe(true);
    expect(event.ok).toBe(false);
    if (!event.ok) {
      expect(event.error.code).toBe('WORKER_TIMEOUT');
    }
    vi.useRealTimers();
  });

  it('cancels cleanly when cancellation fires synchronously during fork', async () => {
    const child = new FakeChild();
    const run = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
      timeoutMs: 1000,
    });
    const pending = run(environmentRequest(), {
      onCancelReady: (fn) => {
        fn();
      },
    });
    expect(child.killed).toBe(true);
    expect(child.listeners.exit.length).toBe(1);
    child.emitExit(1);
    const event = await pending;
    expect(event.ok).toBe(false);
    if (!event.ok) {
      expect(event.error.code).toBe('WORKER_CRASHED');
    }
  });

  it('does not preempt asr-setup with the short-stage timeout and forwards log lines', async () => {
    vi.useFakeTimers();
    const child = new FakeChild();
    const events: Bili23SetupLogEvent[] = [];
    const run = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
      timeoutMs: 5000,
    });
    const pending = run(asrSetupRequest(), {
      onEvent: (event) => {
        events.push(event);
      },
    });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(child.killed).toBe(false);
    child.emitMessage({
      jobId: 'job-setup',
      kind: 'log',
      line: '[setup-funasr] Installing funasr>=1.4.29,<2 ...',
    } satisfies Bili23SetupLogEvent);
    expect(events).toEqual([
      {
        jobId: 'job-setup',
        kind: 'log',
        line: '[setup-funasr] Installing funasr>=1.4.29,<2 ...',
      },
    ]);
    child.emitMessage({
      jobId: 'job-setup',
      kind: 'done',
      ok: true,
      outcome: { kind: 'asr-setup' },
    } satisfies Bili23WorkerEvent);
    const event = await pending;
    expect(event).toMatchObject({ ok: true, outcome: { kind: 'asr-setup' } });
    vi.useRealTimers();
  });

  it('sends a cancel message to the asr-setup worker before falling back to kill', async () => {
    vi.useFakeTimers();
    const child = new FakeChild();
    let cancel: (() => void) | undefined;
    const run = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
      timeoutMs: 1000,
    });
    const pending = run(asrSetupRequest(), {
      onCancelReady: (fn) => {
        cancel = fn;
      },
    });
    cancel?.();
    expect(child.killed).toBe(false);
    expect(child.posted).toEqual({ kind: 'cancel', jobId: 'job-setup' });
    child.emitMessage({
      jobId: 'job-setup',
      kind: 'done',
      ok: false,
      error: {
        code: 'DOWNLOAD_CANCELLED',
        needsUser: false,
        message: 'x',
        retryAction: 'y',
      },
      artifacts: [],
    } satisfies Bili23WorkerEvent);
    const event = await pending;
    expect(event.ok).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(child.killed).toBe(false);
    vi.useRealTimers();
  });

  it('does not report timeout after a clean exit right before the deadline', async () => {
    vi.useFakeTimers();
    const child = new FakeChild();
    const run = createStageJobRunner({
      fork: () => child,
      workerPath: 'worker.cjs',
      timeoutMs: 1000,
    });
    const pending = run(environmentRequest());
    await vi.advanceTimersByTimeAsync(990);
    child.emitExit(0);
    await vi.advanceTimersByTimeAsync(20);
    child.emitMessage(successEvent('job-1'));
    const event = await pending;
    expect(event).toEqual(successEvent('job-1'));
    vi.useRealTimers();
  });
});
