import { spawn, type ChildProcess } from 'node:child_process';
import type {
  LoginWorkerEvent,
  LoginWorkerMode,
  LoginWorkerPort,
} from '../shared/login-contracts.js';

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
}

const LOGIN_COMMAND = 'bili23';
const LOGIN_ARGS = ['--no-color', 'login', 'qr'];
const CONFIG_PATH_ARGS = ['--no-color', 'config', 'path'];
const OUTPUT_MAX_LENGTH = 16_000;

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

function buildInvocation(
  mode: LoginWorkerMode,
  platform: NodeJS.Platform,
): { command: string; args: string[] } {
  const args = mode === 'config-path' ? CONFIG_PATH_ARGS : LOGIN_ARGS;
  if (platform !== 'win32') {
    return { command: LOGIN_COMMAND, args };
  }
  return {
    command: [LOGIN_COMMAND, ...args].map(quoteWindowsArg).join(' '),
    args: [],
  };
}

export function startLoginWorker(
  port: LoginWorkerPort,
  deps: LoginWorkerSpawnDeps,
): void {
  const exit = deps.exit ?? ((code: number) => process.exit(code));
  const mode = deps.mode ?? loginWorkerModeFromArgv(deps.argv ?? []);
  let child: ChildProcess | null = null;

  const post = (event: LoginWorkerEvent): void => {
    port.postMessage(event);
  };

  if (mode === 'login') {
    port.on('message', (message: unknown) => {
      if (
        message &&
        typeof message === 'object' &&
        (message as { kind?: unknown }).kind === 'stop' &&
        child
      ) {
        const current = child;
        child = null;
        try {
          current.kill();
        } catch {
          // The child may already have exited.
        }
        post({ kind: 'done', ok: false, cancelled: true, code: null });
        exit(0);
      }
    });
  }

  const platform = deps.platform ?? process.platform;
  const useShell = platform === 'win32';
  const { command, args } = buildInvocation(mode, platform);
  const options: {
    stdio?: ('pipe' | 'ignore')[];
    windowsHide?: boolean;
    shell?: boolean;
    windowsVerbatimArguments?: boolean;
    env?: NodeJS.ProcessEnv;
  } = {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  };
  if (deps.env !== undefined) {
    options.env = deps.env;
  }
  if (useShell) {
    options.shell = true;
    options.windowsVerbatimArguments = true;
  }

  try {
    child = deps.spawn(command, args, options);
  } catch (error) {
    post({
      kind: 'done',
      ok: false,
      code: -1,
      message: `启动 bili23 失败：${(error as Error).message}`,
      output: '',
    });
    exit(0);
    return;
  }

  const active = child;
  const onData = (chunk: Buffer | string): void => {
    post({
      kind: 'output',
      chunk: sanitizeLoginOutput(chunk.toString()),
    });
  };
  active.stdout?.on('data', onData);
  active.stderr?.on('data', onData);
  active.on('error', (error) => {
    if (child !== active) {
      return;
    }
    child = null;
    post({
      kind: 'done',
      ok: false,
      code: -1,
      message: `启动 bili23 失败：${error.message}`,
      output: '',
    });
    exit(0);
  });
  active.on('close', (code) => {
    if (child !== active) {
      return;
    }
    child = null;
    post({ kind: 'done', ok: code === 0, code, output: '' });
    exit(0);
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
