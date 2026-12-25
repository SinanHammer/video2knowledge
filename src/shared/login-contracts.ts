export type LoginWorkerMode = 'login' | 'config-path';

export type LoginPhase =
  | 'idle'
  | 'starting'
  | 'waiting'
  | 'scanned'
  | 'expired'
  | 'succeeded'
  | 'failed'
  | 'cancelled';

export type LoginWorkerCommand =
  { kind: 'start'; cookieDir: string } | { kind: 'stop' } | { kind: 'refresh' };

export type LoginWorkerEvent =
  | { kind: 'qr'; url: string; expiresAt: number }
  | { kind: 'status'; status: LoginPhase }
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
export const BILI_LOGIN_QR_TTL_MS = 180_000;
export const BILI_LOGIN_POLL_MS = 2_000;
export const BILI_CONFIG_PATH_TIMEOUT_MS = 15_000;
