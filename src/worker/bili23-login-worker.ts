import {
  generateQrCode,
  pollQrCode,
  writeCookieFile,
  type BiliLoginRequest,
  type GeneratedQrCode,
  type PollResult,
} from '../external/bili-login-client.js';
import {
  BILI_LOGIN_POLL_MS,
  BILI_LOGIN_QR_TTL_MS,
  type LoginWorkerCommand,
  type LoginWorkerEvent,
  type LoginWorkerMode,
  type LoginWorkerPort,
} from '../shared/login-contracts.js';
import { spawn, type ChildProcess } from 'node:child_process';

export interface LoginWorkerClientDeps {
  generateQrCode(deps?: {
    request?: BiliLoginRequest;
  }): Promise<GeneratedQrCode>;
  pollQrCode(
    key: string,
    deps?: { request?: BiliLoginRequest },
  ): Promise<PollResult>;
  writeCookieFile(
    directory: string,
    cookies: Record<string, string>,
  ): Promise<void>;
}

export interface LoginWorkerSpawnDeps {
  spawn(
    command: string,
    args: string[],
    options: {
      env?: NodeJS.ProcessEnv;
      stdio?: ('pipe' | 'ignore')[];
      windowsHide?: boolean;
      shell?: boolean;
      windowsVerbatimArguments?: boolean;
    },
  ): ChildProcess;
  exit?: (code: number) => void;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  mode?: LoginWorkerMode;
  argv?: string[];
  client?: LoginWorkerClientDeps;
}

const CONFIG_PATH_ARGS = ['--no-color', 'config', 'path'];
const OUTPUT_MAX_LENGTH = 16_000;

/**
 * Electron's `utilityProcess` `parentPort` emits `{ data, ports }`
 * (MessageEvent-like) events on `'message'`; plain `MessagePort` ports and
 * unit-test fakes deliver the payload directly. Accept both shapes.
 */
export function unwrapUtilityPortMessage(raw: unknown): unknown {
  return raw !== null &&
    typeof raw === 'object' &&
    'data' in raw &&
    !('kind' in raw)
    ? (raw as { data: unknown }).data
    : raw;
}

function quoteWindowsArg(arg: string): string {
  if (!/[\s&|<>^%!"]/.test(arg)) {
    return arg;
  }
  return `"${arg.replace(/"/g, '""')}"`;
}

export function sanitizeLoginOutput(raw: string): string {
  // eslint-disable-next-line no-control-regex
  const withoutAnsi = raw.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '');
  // eslint-disable-next-line no-control-regex
  const controlChars = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;
  const printable = withoutAnsi.replace(controlChars, '');
  return printable.length > OUTPUT_MAX_LENGTH
    ? printable.slice(printable.length - OUTPUT_MAX_LENGTH)
    : printable;
}

export function loginWorkerModeFromArgv(argv: string[]): LoginWorkerMode {
  return argv.includes('--config-path') ? 'config-path' : 'login';
}

const defaultClient: LoginWorkerClientDeps = {
  generateQrCode: (deps) => generateQrCode(deps),
  pollQrCode: (key, deps) => pollQrCode(key, deps),
  writeCookieFile: (directory, cookies) => writeCookieFile(directory, cookies),
};

export function startLoginWorker(
  port: LoginWorkerPort,
  deps: LoginWorkerSpawnDeps,
): void {
  const exit = deps.exit ?? ((code: number) => process.exit(code));
  const mode = deps.mode ?? loginWorkerModeFromArgv(deps.argv ?? []);
  if (mode === 'config-path') {
    startConfigPathWorker(port, deps, exit);
    return;
  }
  startQrLoginWorker(port, deps, exit);
}

function startConfigPathWorker(
  port: LoginWorkerPort,
  deps: LoginWorkerSpawnDeps,
  exit: (code: number) => void,
): void {
  const platform = deps.platform ?? process.platform;
  const useShell = platform === 'win32';
  const command = useShell
    ? ['bili23', ...CONFIG_PATH_ARGS].map(quoteWindowsArg).join(' ')
    : 'bili23';
  const args = useShell ? [] : CONFIG_PATH_ARGS;
  let child: ChildProcess;
  try {
    child = deps.spawn(command, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      ...(useShell ? { shell: true, windowsVerbatimArguments: true } : {}),
      ...(deps.env !== undefined ? { env: deps.env } : {}),
    });
  } catch (error) {
    port.postMessage({
      kind: 'done',
      ok: false,
      code: -1,
      message: `启动 bili23 失败：${(error as Error).message}`,
      output: '',
    });
    exit(0);
    return;
  }
  const onData = (chunk: Buffer | string): void => {
    port.postMessage({
      kind: 'output',
      chunk: sanitizeLoginOutput(chunk.toString()),
    });
  };
  child.stdout?.on('data', onData);
  child.stderr?.on('data', onData);
  child.on('error', (error) => {
    port.postMessage({
      kind: 'done',
      ok: false,
      code: -1,
      message: `启动 bili23 失败：${error.message}`,
      output: '',
    });
    exit(0);
  });
  child.on('close', (code) => {
    port.postMessage({ kind: 'done', ok: code === 0, code, output: '' });
    exit(0);
  });
}

function startQrLoginWorker(
  port: LoginWorkerPort,
  deps: LoginWorkerSpawnDeps,
  exit: (code: number) => void,
): void {
  const client = deps.client ?? defaultClient;
  const post = (event: LoginWorkerEvent): void => {
    port.postMessage(event);
  };
  const log = (chunk: string): void => {
    post({ kind: 'output', chunk });
  };

  let stopped = false;
  let started = false;
  let cookieDir = '';
  let qrcodeKey: string | null = null;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  let lastPhase = '';
  let lastErrorLogged = false;

  const clearPollTimer = (): void => {
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  };

  const finish = (
    ok: boolean,
    code: number | null,
    message?: string,
    cancelled?: boolean,
  ): void => {
    clearPollTimer();
    post({
      kind: 'done',
      ok,
      code,
      ...(cancelled ? { cancelled: true } : {}),
      ...(message ? { message } : {}),
    });
    exit(0);
  };

  const postStatus = (status: string): void => {
    if (lastPhase === status) {
      return;
    }
    lastPhase = status;
    post({ kind: 'status', status: status as never });
  };

  const schedulePoll = (): void => {
    if (stopped || qrcodeKey === null) {
      return;
    }
    clearPollTimer();
    pollTimer = setTimeout(() => {
      pollTimer = null;
      void pollOnce();
    }, BILI_LOGIN_POLL_MS);
  };

  const pollOnce = async (): Promise<void> => {
    if (stopped || qrcodeKey === null) {
      return;
    }
    const key = qrcodeKey;
    try {
      const result = await client.pollQrCode(key);
      if (stopped || qrcodeKey !== key) {
        return;
      }
      if (result.status === 'succeeded') {
        const cookies = result.cookies ?? {};
        try {
          await client.writeCookieFile(cookieDir, cookies);
        } catch (error) {
          finish(
            false,
            -1,
            `写入 cookie.json 失败：${(error as Error).message}`,
          );
          return;
        }
        qrcodeKey = null;
        finish(true, 0, '登录成功，已写入 cookie.json。');
        return;
      }
      postStatus(result.status);
      if (result.status === 'expired') {
        qrcodeKey = null;
        return;
      }
      schedulePoll();
    } catch (error) {
      const message = (error as Error).message;
      log(`[排查] 轮询扫码状态失败：${message}\n`);
      if (!lastErrorLogged) {
        lastErrorLogged = true;
      }
      finish(false, -1, `查询扫码状态失败：${message}`);
    }
  };

  const requestQrCode = async (): Promise<void> => {
    if (stopped) {
      return;
    }
    qrcodeKey = null;
    clearPollTimer();
    try {
      const generated = await client.generateQrCode();
      if (stopped) {
        return;
      }
      qrcodeKey = generated.qrcodeKey;
      lastErrorLogged = false;
      lastPhase = 'waiting';
      post({
        kind: 'qr',
        url: generated.url,
        expiresAt: Date.now() + BILI_LOGIN_QR_TTL_MS,
      });
      postStatus('waiting');
      schedulePoll();
    } catch (error) {
      const message = (error as Error).message;
      postStatus('failed');
      finish(false, -1, `获取登录二维码失败：${message}`);
    }
  };

  port.on('message', (raw: unknown) => {
    const message = unwrapUtilityPortMessage(raw);
    if (!message || typeof message !== 'object') {
      return;
    }
    const command = message as LoginWorkerCommand;
    if (command.kind === 'start') {
      if (started) {
        return;
      }
      started = true;
      cookieDir = command.cookieDir;
      void requestQrCode();
      return;
    }
    if (command.kind === 'refresh') {
      if (stopped || !started || qrcodeKey !== null) {
        return;
      }
      void requestQrCode();
      return;
    }
    if (command.kind === 'stop') {
      if (stopped) {
        return;
      }
      stopped = true;
      qrcodeKey = null;
      finish(false, null, '已取消登录。', true);
    }
  });
}

const utilityParentPort = (
  process as unknown as { parentPort?: LoginWorkerPort }
).parentPort;
if (utilityParentPort) {
  startLoginWorker(utilityParentPort, {
    spawn: (command, args, options) => spawn(command, args, options as never),
    argv: process.argv,
  });
}
