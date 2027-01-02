import {
  getDownloadError,
  type Bili23CancelJobMessage,
  type Bili23JobRequest,
  type Bili23SetupLogEvent,
  type Bili23WorkerEvent,
} from '../shared/download-contracts.js';

export interface StageWorkerChild {
  on(event: 'message', listener: (message: unknown) => void): unknown;
  on(event: 'exit', listener: (code: number) => void): unknown;
  kill(): void;
  postMessage(message: Bili23JobRequest | Bili23CancelJobMessage): void;
}

export interface StageJobRunnerDeps {
  fork(
    workerPath: string,
    args: string[],
    options: { serviceName: string },
  ): StageWorkerChild;
  workerPath: string;
  fallbackTimeoutMs?: number | undefined;
  timeoutMs?: number | undefined;
  stageTimeoutMs?: number | undefined;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (timer: ReturnType<typeof setTimeout>) => void;
}

const EXIT_GRACE_MS = 50;
const CANCEL_GRACE_MS = 500;
const DEFAULT_TIMEOUT_MS = 60_000;
const MIN_TIMEOUT_MS = 1_000;
const MAX_TIMEOUT_MS = 600_000;

function resolveTimeoutMs(
  request: Bili23JobRequest,
  deps: StageJobRunnerDeps,
): number | null {
  // Long-running downloads and local ASR transcription/setup are bounded by
  // their own job timeouts; the short-stage runner timeout would otherwise
  // preempt ASR_TIMEOUT with WORKER_TIMEOUT.
  if (
    (request.kind === 'run-stage' && request.stage === 'material') ||
    request.kind === 'asr-caption' ||
    request.kind === 'asr-setup'
  ) {
    return null;
  }
  // Priority: request timeoutMs > deps.timeoutMs > deps.stageTimeoutMs > env var > DEFAULT
  const valid = (raw: unknown, minimum: number): number | null =>
    typeof raw === 'number' &&
    Number.isInteger(raw) &&
    raw >= minimum &&
    raw <= MAX_TIMEOUT_MS
      ? raw
      : null;
  if (deps.timeoutMs !== undefined) {
    const value = valid(deps.timeoutMs, MIN_TIMEOUT_MS);
    if (value !== null) {
      return value;
    }
  }
  if (deps.stageTimeoutMs !== undefined) {
    const value = valid(deps.stageTimeoutMs, 5000);
    if (value !== null) {
      return value;
    }
  }
  if (deps.fallbackTimeoutMs !== undefined) {
    const value = valid(deps.fallbackTimeoutMs, MIN_TIMEOUT_MS);
    if (value !== null) {
      return value;
    }
  }
  const envRaw = process.env.VIDEO2KNOWLEDGE_STAGE_TIMEOUT_MS;
  const envValue =
    envRaw === undefined ? null : valid(Number(envRaw), MIN_TIMEOUT_MS);
  return envValue ?? DEFAULT_TIMEOUT_MS;
}

function isWorkerEvent(
  value: unknown,
  jobId: string,
): value is Bili23WorkerEvent {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const event = value as Partial<Bili23WorkerEvent>;
  if (event.kind !== 'done' || event.jobId !== jobId) {
    return false;
  }
  if (event.ok === true) {
    return (
      !!event.outcome &&
      typeof event.outcome === 'object' &&
      'kind' in event.outcome
    );
  }
  return (
    event.ok === false &&
    !!event.error &&
    typeof event.error.code === 'string' &&
    Array.isArray(event.artifacts)
  );
}

export function createStageJobRunner(deps: StageJobRunnerDeps) {
  const now = deps.now ?? (() => Date.now());
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((timer) => clearTimeout(timer));

  return (
    request: Bili23JobRequest,
    controls?: {
      onCancelReady?: (cancel: () => void) => void;
      /** Receives non-terminal worker events (asr-setup progress log lines). */
      onEvent?: (event: Bili23SetupLogEvent) => void;
    },
  ): Promise<Bili23WorkerEvent> =>
    new Promise((resolve) => {
      let child: StageWorkerChild;
      try {
        child = deps.fork(deps.workerPath, [], {
          serviceName: 'video2knowledge-stage-worker',
        });
      } catch {
        resolve({
          jobId: request.jobId,
          kind: 'done',
          ok: false,
          error: getDownloadError('WORKER_CRASHED')!,
          artifacts: [],
        });
        return;
      }

      let settled = false;
      let messageReceived = false;
      let cleanExit = false;
      let timeoutTimer: ReturnType<typeof setTimeout> | null = null;
      let graceTimer: ReturnType<typeof setTimeout> | null = null;
      let cancelTimer: ReturnType<typeof setTimeout> | null = null;
      const timeoutMs = resolveTimeoutMs(request, deps);
      const startedAt = now();

      const finish = (event: Bili23WorkerEvent) => {
        if (settled) {
          return;
        }
        settled = true;
        if (timeoutTimer !== null) {
          clearTimer(timeoutTimer);
          timeoutTimer = null;
        }
        if (graceTimer !== null) {
          clearTimer(graceTimer);
          graceTimer = null;
        }
        if (cancelTimer !== null) {
          clearTimer(cancelTimer);
          cancelTimer = null;
        }
        resolve(event);
      };
      const killWorker = () => {
        try {
          child.kill();
        } catch {
          // The worker may already have exited; the cancel/timeout still settles.
        }
      };

      const failureEvent = (
        code: 'WORKER_CRASHED' | 'WORKER_TIMEOUT',
      ): Bili23WorkerEvent => ({
        jobId: request.jobId,
        kind: 'done',
        ok: false,
        error: getDownloadError(code)!,
        artifacts: [],
      });

      child.on('message', (message: unknown) => {
        if (
          message !== null &&
          typeof message === 'object' &&
          (message as { kind?: unknown }).kind === 'log' &&
          (message as { jobId?: unknown }).jobId === request.jobId &&
          typeof (message as { line?: unknown }).line === 'string'
        ) {
          // Progress line from the asr-setup script: side channel, not a
          // terminal worker event.
          controls?.onEvent?.(message as Bili23SetupLogEvent);
          return;
        }
        if (isWorkerEvent(message, request.jobId)) {
          messageReceived = true;
          finish(message);
        }
      });
      child.on('exit', (code: number) => {
        // Electron may deliver `exit` before the queued `message`; a clean
        // exit right after a result is not a crash and cancels timeout racing.
        if (code === 0 && !messageReceived) {
          cleanExit = true;
          if (timeoutTimer !== null) {
            clearTimer(timeoutTimer);
            timeoutTimer = null;
          }
          graceTimer = setTimer(
            () => finish(failureEvent('WORKER_CRASHED')),
            EXIT_GRACE_MS,
          );
          return;
        }
        finish(failureEvent('WORKER_CRASHED'));
      });

      // Register listeners and the timeout before exposing the cancel hook so
      // a synchronous cancellation cannot kill a child with no exit listener.
      controls?.onCancelReady?.(() => {
        if (request.kind === 'asr-caption' || request.kind === 'asr-setup') {
          // Ask the worker to kill its Python child and clean partial files; fall
          // back to killing the worker if it does not settle promptly.
          try {
            child.postMessage({ kind: 'cancel', jobId: request.jobId });
          } catch {
            killWorker();
            return;
          }
          if (cancelTimer === null && !settled) {
            cancelTimer = setTimer(() => {
              cancelTimer = null;
              if (!settled) {
                killWorker();
              }
            }, CANCEL_GRACE_MS);
          }
          return;
        }
        killWorker();
      });

      if (timeoutMs !== null) {
        timeoutTimer = setTimer(
          () => {
            timeoutTimer = null;
            if (cleanExit || messageReceived || settled) {
              return;
            }
            killWorker();
            finish(failureEvent('WORKER_TIMEOUT'));
          },
          Math.max(0, timeoutMs - (now() - startedAt)),
        );
      }

      try {
        child.postMessage(request);
      } catch {
        killWorker();
        finish(failureEvent('WORKER_CRASHED'));
      }
    });
}
