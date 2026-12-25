export type LoginWorkerMode = 'login' | 'config-path';

export type LoginWorkerEvent =
  | { kind: 'output'; chunk: string }
  | {
      kind: 'done';
      ok: boolean;
      code: number | null;
      cancelled?: boolean;
      message?: string;
      output?: string;
    };

export interface LoginWorkerPort {
  on(_event: 'message', _listener: (message: unknown) => void): unknown;
  postMessage(_message: unknown): void;
}

export const BILI_LOGIN_TIMEOUT_MS = 180_000;
export const BILI_CONFIG_PATH_TIMEOUT_MS = 15_000;
