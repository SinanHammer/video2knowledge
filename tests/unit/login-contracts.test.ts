import { describe, expect, it } from 'vitest';
import {
  BILI_LOGIN_POLL_MS,
  BILI_LOGIN_QR_TTL_MS,
  BILI_LOGIN_TIMEOUT_MS,
  type LoginPhase,
  type LoginWorkerCommand,
  type LoginWorkerEvent,
} from '../../src/shared/login-contracts.js';

describe('login contracts', () => {
  it('keeps the login timeout and exposes QR timing constants', () => {
    expect(BILI_LOGIN_TIMEOUT_MS).toBe(180_000);
    expect(BILI_LOGIN_QR_TTL_MS).toBe(180_000);
    expect(BILI_LOGIN_POLL_MS).toBe(2_000);
  });

  it('accepts qr, status, output and done worker events', () => {
    const events: LoginWorkerEvent[] = [
      { kind: 'qr', url: 'https://account.bilibili.com/qr', expiresAt: 1 },
      { kind: 'status', status: 'waiting' },
      { kind: 'output', chunk: 'log\n' },
      {
        kind: 'done',
        ok: true,
        code: 0,
        message: 'login ok',
      },
    ];
    expect(events.map((event) => event.kind)).toEqual([
      'qr',
      'status',
      'output',
      'done',
    ]);
  });

  it('accepts start, stop and refresh worker commands', () => {
    const commands: LoginWorkerCommand[] = [
      { kind: 'start', cookieDir: 'C:/bili23' },
      { kind: 'stop' },
      { kind: 'refresh' },
    ];
    expect(commands.map((command) => command.kind)).toEqual([
      'start',
      'stop',
      'refresh',
    ]);
  });

  it('lists the login phases', () => {
    const phases: LoginPhase[] = [
      'idle',
      'starting',
      'waiting',
      'scanned',
      'expired',
      'succeeded',
      'failed',
      'cancelled',
    ];
    expect(phases).toHaveLength(8);
  });
});
