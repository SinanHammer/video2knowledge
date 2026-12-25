import path from 'node:path';
import {
  BILI_CONFIG_PATH_TIMEOUT_MS,
  BILI_LOGIN_TIMEOUT_MS,
  type LoginPhase,
  type LoginWorkerEvent,
} from '../shared/login-contracts.js';

const OUTPUT_MAX_LENGTH = 16_000;

function defaultConfigPath(): string {
  return path.join(
    process.env.USERPROFILE ?? process.env.HOME ?? '',
    'AppData',
    'Local',
    'Bili23-Downloader',
    'Bili23-Downloader',
    'config.json',
  );
}

function phaseMessage(phase: LoginPhase): string | null {
  switch (phase) {
    case 'waiting':
      return '请使用手机哔哩哔哩客户端扫码登录。';
    case 'scanned':
      return '已扫码，请在手机上确认登录。';
    case 'expired':
      return '二维码已过期，请点击刷新二维码。';
    case 'succeeded':
      return '登录成功。';
    case 'failed':
      return '登录失败。';
    default:
      return null;
  }
}

export interface Bili23LoginState {
  running: boolean;
  code: number | null;
  output: string;
  message: string;
  phase: LoginPhase;
  qrUrl: string | null;
  expiresAt: number | null;
}

export type Bili23LoginStartOutcome =
  | ({ ok: true; state: Bili23LoginState } & {
      alreadyRunning?: boolean;
    })
  | { ok: false; code: string; message: string };

export interface Bili23LoginWorkerHandle {
  on(_event: 'message', _listener: (message: unknown) => void): unknown;
  on(_event: 'exit', _listener: (code: number) => void): unknown;
  postMessage(_message: unknown): void;
  kill(): void;
}

export interface Bili23LoginRunnerDeps {
  /**
   * Launches the login worker and relays its messages to the supplied listener.
   * The main layer must not spawn external processes directly, so the worker
   * (a `utilityProcess`) owns the child-process spawning.
   */
  startWorker(
    onEvent: (event: LoginWorkerEvent) => void,
  ): Bili23LoginWorkerHandle;
  fileExists?: (target: string) => Promise<boolean>;
  configPath?: () => Promise<string>;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (timer: ReturnType<typeof setTimeout>) => void;
  exitGraceMs?: number;
}

export function bili23LoginCommand(): string {
  return 'bili23 --no-color login qr';
}

/**
 * Resolves `bili23 --no-color config path` by asking a short-lived worker to
 * run the probe. The main layer never spawns processes directly.
 */
export function probeBili23ConfigPath(
  startWorker: (onEvent: (event: LoginWorkerEvent) => void) => {
    kill(): void;
  },
  timeoutMs: number = BILI_CONFIG_PATH_TIMEOUT_MS,
): Promise<string> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let out = '';
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = (value: string): void => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
      }
      resolve(value);
    };
    const fail = (error: Error): void => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
      }
      reject(error);
    };
    let worker: { kill(): void };
    try {
      worker = startWorker((event) => {
        if (event.kind === 'output') {
          out += event.chunk;
          return;
        }
        if (event.kind === 'done') {
          if (event.ok) {
            finish(out.trim());
          } else {
            fail(new Error(event.message ?? 'bili23 config path failed'));
          }
        }
      });
    } catch (error) {
      fail(error as Error);
      return;
    }
    timer = setTimeout(() => {
      try {
        worker.kill();
      } catch {
        // The worker may already have exited.
      }
      if (out.trim().length > 0) {
        finish(out.trim());
      } else {
        fail(new Error('bili23 config path timed out'));
      }
    }, timeoutMs);
    timer.unref?.();
  });
}

export function createBili23LoginRunner(deps: Bili23LoginRunnerDeps) {
  let worker: Bili23LoginWorkerHandle | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let graceTimer: ReturnType<typeof setTimeout> | null = null;
  let exited = false;
  let state: Bili23LoginState = {
    running: false,
    code: null,
    output: '',
    message: '',
    phase: 'idle',
    qrUrl: null,
    expiresAt: null,
  };
  const now = deps.now ?? (() => Date.now());
  const setTimer =
    deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer =
    deps.clearTimer ??
    ((handle: ReturnType<typeof setTimeout>) => clearTimeout(handle));
  const exitGraceMs = deps.exitGraceMs ?? 50;

  const clearTimers = (): void => {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
    if (graceTimer !== null) {
      clearTimer(graceTimer);
      graceTimer = null;
    }
  };

  const finish = (
    code: number | null,
    message: string,
    extra?: Partial<Bili23LoginState>,
  ): void => {
    clearTimers();
    worker = null;
    state = {
      ...state,
      ...extra,
      running: false,
      code,
      message,
      phase: code === 0 ? 'succeeded' : code === null ? 'cancelled' : 'failed',
    };
  };

  const defaultDoneMessage = (code: number | null): string =>
    code === 0
      ? '登录流程已结束，正在检查登录凭据……'
      : `登录命令已退出（退出码 ${code ?? '未知'}）。`;

  const appendChunk = (chunk: string): void => {
    const combined = (state.output + chunk).slice(-OUTPUT_MAX_LENGTH);
    state = { ...state, output: combined };
  };

  return {
    getState(): Bili23LoginState {
      return state;
    },

    start(): Bili23LoginStartOutcome {
      if (worker) {
        return { ok: true, state, alreadyRunning: true };
      }
      state = {
        running: true,
        code: null,
        output: '',
        message: '正在启动 bili23 登录流程……',
        phase: 'starting',
        qrUrl: null,
        expiresAt: null,
      };
      exited = false;
      const startedAt = now();
      let current: Bili23LoginWorkerHandle;
      const postStart = (cookieDir: string): void => {
        try {
          current.postMessage({ kind: 'start', cookieDir });
        } catch {
          // The worker may already be gone.
        }
      };
      try {
        current = deps.startWorker((event) => {
          if (worker !== current) {
            return;
          }
          if (event.kind === 'output') {
            appendChunk(event.chunk);
            return;
          }
          if (event.kind === 'qr') {
            state = {
              ...state,
              phase: 'waiting',
              qrUrl: event.url,
              expiresAt: event.expiresAt,
              message: '请使用手机哔哩哔哩客户端扫码登录。',
            };
            return;
          }
          if (event.kind === 'status') {
            const phase = event.status;
            const message = phaseMessage(phase);
            state = {
              ...state,
              phase,
              message: message ?? state.message,
            };
            return;
          }
          if (event.kind === 'done') {
            if (event.cancelled) {
              finish(null, '已取消登录。');
              return;
            }
            const code = event.code ?? null;
            const message =
              typeof event.message === 'string'
                ? event.message
                : defaultDoneMessage(code);
            if (typeof event.output === 'string' && event.output.length > 0) {
              appendChunk(event.output);
            }
            finish(code, message);
          }
        });
      } catch (error) {
        finish(-1, `启动 bili23 失败：${(error as Error).message}`);
        return { ok: true, state };
      }
      worker = current;
      current.on('message', (message: unknown) => {
        if (worker !== current) {
          return;
        }
        const event = message as { kind?: string } | null;
        if (event && event.kind === 'output') {
          const chunk = (event as { chunk?: unknown }).chunk;
          if (typeof chunk === 'string') {
            appendChunk(chunk);
          }
          return;
        }
        if (event && event.kind === 'qr') {
          const url = (event as { url?: unknown }).url;
          const expiresAt = (event as { expiresAt?: unknown }).expiresAt;
          if (typeof url === 'string') {
            state = {
              ...state,
              phase: 'waiting',
              qrUrl: url,
              expiresAt: typeof expiresAt === 'number' ? expiresAt : null,
              message: '请使用手机哔哩哔哩客户端扫码登录。',
            };
          }
          return;
        }
        if (event && event.kind === 'status') {
          const status = (event as { status?: unknown }).status;
          if (typeof status === 'string') {
            const phase = status as LoginPhase;
            const message = phaseMessage(phase);
            state = {
              ...state,
              phase,
              message: message ?? state.message,
            };
          }
          return;
        }
        if (event && event.kind === 'done') {
          if ((event as { cancelled?: boolean }).cancelled) {
            finish(null, '已取消登录。');
            return;
          }
          const code =
            typeof (event as { code?: unknown }).code === 'number'
              ? (event as { code: number }).code
              : null;
          const message = (event as { message?: unknown }).message;
          const output = (event as { output?: unknown }).output;
          if (typeof output === 'string' && output.length > 0) {
            appendChunk(output);
          }
          finish(
            code,
            typeof message === 'string' ? message : defaultDoneMessage(code),
          );
        }
      });
      current.on('exit', (code: number) => {
        if (worker !== current || exited) {
          return;
        }
        exited = true;
        // Electron may deliver exit before a queued message; observe exit 0
        // and wait briefly for the done event before failing.
        if (code === 0 || graceTimer !== null) {
          return;
        }
        graceTimer = setTimer(() => {
          if (worker === current) {
            finish(code, `登录进程已退出（退出码 ${code}）。`);
          }
        }, exitGraceMs);
        if (code === 0) {
          clearTimers();
          timer = setTimer(() => {
            if (worker === current) {
              finish(0, defaultDoneMessage(0));
            }
          }, exitGraceMs);
        }
      });
      const remaining = Math.max(
        0,
        BILI_LOGIN_TIMEOUT_MS - (now() - startedAt),
      );
      timer = setTimer(() => {
        timer = null;
        if (worker !== current) {
          return;
        }
        try {
          current.postMessage({ kind: 'stop' });
        } catch {
          try {
            current.kill();
          } catch {
            // ignore
          }
        }
        appendChunk('\n登录等待超时，已结束本次登录流程。');
        finish(-2, '登录等待超时，已结束本次登录流程。');
      }, remaining);
      void Promise.resolve(
        deps.configPath
          ? deps.configPath().catch(() => defaultConfigPath())
          : defaultConfigPath(),
      ).then((configPath) => {
        if (worker !== current) {
          return;
        }
        postStart(path.dirname(configPath));
      });
      return { ok: true, state };
    },

    refresh(): { ok: true; state: Bili23LoginState } {
      if (worker) {
        try {
          worker.postMessage({ kind: 'refresh' });
        } catch {
          // The worker may already have exited.
        }
        state = { ...state, phase: 'starting', qrUrl: null, expiresAt: null };
      }
      return { ok: true, state };
    },

    stop(): { ok: true; state: Bili23LoginState } {
      if (worker) {
        const current = worker;
        try {
          current.postMessage({ kind: 'stop' });
        } catch {
          try {
            current.kill();
          } catch {
            // ignore
          }
        }
        finish(null, '已取消登录。');
      }
      return { ok: true, state };
    },

    async checkCredentials(): Promise<{ configured: boolean }> {
      if (!deps.fileExists) {
        return { configured: false };
      }
      const configPath = deps.configPath
        ? await deps.configPath()
        : path.join(
            process.env.USERPROFILE ?? process.env.HOME ?? '',
            'config.json',
          );
      const cookiePath = path.join(path.dirname(configPath), 'cookie.json');
      return { configured: await deps.fileExists(cookiePath) };
    },
  };
}
