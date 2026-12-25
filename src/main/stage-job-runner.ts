import {
  getDownloadError,
  type Bili23JobRequest,
  type Bili23WorkerEvent,
} from '../shared/download-contracts.js';

export interface StageWorkerChild {
  on(event: 'message', listener: (message: unknown) => void): unknown;
  on(event: 'exit', listener: (code: number) => void): unknown;
  kill(): void;
  postMessage(message: Bili23JobRequest): void;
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
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (timer: ReturnType<typeof setTimeout>) => void;
}

const EXIT_GRACE_MS = 50;
const DEFAULT_TIMEOUT_MS = 60_000;
const MIN_TIMEOUT_MS = 1_000;
const MAX_TIMEOUT_MS = 600_000;

function resolveTimeoutMs(
  request: Bili23JobRequest,
  deps: StageJobRunnerDeps,
): number | null {
  // Long-running downloads are bounded by bili23 retries and user cancellation.
  if (request.kind === 'run-stage' && request.stage === 'material') {
    return null;
  }
  if (deps.timeoutMs !== undefined) {
    return deps.timeoutMs;
  }
  const raw = deps.fallbackTimeoutMs ?? DEFAULT_TIMEOUT_MS;
  const value =
    typeof raw === 'number' &&
    Number.isInteger(raw) &&
    raw >= MIN_TIMEOUT_MS &&
    raw <= MAX_TIMEOUT_MS
      ? raw
      : DEFAULT_TIMEOUT_MS;
  return value;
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
    controls?: { onCancelReady?: (cancel: () => void) => void },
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
        resolve(event);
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
        try {
          child.kill();
        } catch {
          // The worker may already have exited; the cancel timeout still settles.
        }
      });

      if (timeoutMs !== null) {
        timeoutTimer = setTimer(
          () => {
            timeoutTimer = null;
            if (cleanExit || messageReceived || settled) {
              return;
            }
            try {
              child.kill();
            } catch {
              // The worker may already have exited.
            }
            finish(failureEvent('WORKER_TIMEOUT'));
          },
          Math.max(0, timeoutMs - (now() - startedAt)),
        );
      }

      try {
        child.postMessage(request);
      } catch {
        try {
          child.kill();
        } catch {
          // The worker may already have exited.
        }
        finish(failureEvent('WORKER_CRASHED'));
      }
    });
}
