import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  acquireTaskLock,
  inspectTaskLock,
  isProcessAlive,
  releaseTaskLock,
  type LockEntry,
  type LockSnapshot,
} from '../../src/main/task-lock.js';

let directory: string;
let taskDir: string;
const TASK_ID = 'BV12345678901-1';

beforeEach(async () => {
  directory = await fs.mkdtemp(
    path.join(process.env.TEMP ?? '/tmp', 'video2knowledge-lock-'),
  );
  taskDir = path.join(directory, TASK_ID);
  await fs.mkdir(taskDir, { recursive: true });
});

afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true });
});

function entry(overrides: Partial<LockEntry> = {}): LockEntry {
  return {
    taskId: TASK_ID,
    ownerPid: process.pid,
    stage: 'material',
    attemptId: 'attempt-001',
    startedAt: '2026-12-24T10:00:00.000Z',
    ...overrides,
  };
}

async function writeLock(content: string): Promise<void> {
  await fs.writeFile(path.join(taskDir, 'task.lock'), content, 'utf8');
}

async function readLockText(): Promise<string> {
  return fs.readFile(path.join(taskDir, 'task.lock'), 'utf8');
}

describe('task lock', () => {
  it('atomically creates task.lock with the architecture shape', async () => {
    const snapshot = await acquireTaskLock(taskDir, entry(), new Map());
    expect(snapshot).toEqual({
      taskId: TASK_ID,
      ownerPid: process.pid,
      stage: 'material',
      attemptId: 'attempt-001',
      startedAt: '2026-12-24T10:00:00.000Z',
    });
    const raw = JSON.parse(await readLockText()) as Record<string, unknown>;
    expect(raw).toEqual({
      schemaVersion: 1,
      taskId: TASK_ID,
      ownerPid: process.pid,
      stage: 'material',
      attemptId: 'attempt-001',
      startedAt: '2026-12-24T10:00:00.000Z',
    });
    expect(Object.keys(raw).sort()).toEqual(
      [
        'attemptId',
        'ownerPid',
        'schemaVersion',
        'startedAt',
        'stage',
        'taskId',
      ].sort(),
    );
  });

  it('reports occupied without deleting when a matching live lock is not held here', async () => {
    // Use a live process PID that is not this process: pid 4 is a system
    // process on Windows and pid 1 on POSIX; if the environment cannot probe
    // it, fall back to skipping.
    const foreignPid = process.platform === 'win32' ? 4 : 1;
    if (foreignPid === process.pid || !isProcessAlive(foreignPid)) {
      return;
    }
    const existing = JSON.stringify({
      schemaVersion: 1,
      ...entry({ ownerPid: foreignPid }),
    });
    await writeLock(existing);
    const held: LockSnapshot[] = [];
    const result = await acquireTaskLock(taskDir, entry(), new Map());
    expect(result).toBe('occupied');
    expect(await readLockText()).toBe(existing);
    expect(held).toHaveLength(0);
  });

  it('reports occupied for a same-PID lock held by this process at a different startedAt', async () => {
    const first = await acquireTaskLock(taskDir, entry(), new Map());
    expect(first).not.toBe('occupied');
    const held = new Map([[TASK_ID, first as LockSnapshot]]);
    const second = await acquireTaskLock(
      taskDir,
      entry({
        startedAt: '2026-12-24T11:00:00.000Z',
        attemptId: 'attempt-002',
      }),
      held,
    );
    expect(second).toBe('occupied');
  });

  it.each([
    [
      'mismatched taskId',
      JSON.stringify({
        schemaVersion: 1,
        ...entry({ taskId: 'BV00000000000-1' }),
      }),
    ],
    [
      'dead ownerPid',
      JSON.stringify({ schemaVersion: 1, ...entry({ ownerPid: 2147483646 }) }),
    ],
    ['corrupt JSON', '{not json'],
    ['wrong schemaVersion', JSON.stringify({ schemaVersion: 2, ...entry() })],
    ['non-object JSON', JSON.stringify(['x'])],
  ])(
    'treats %s as orphan, removes it and acquires a fresh lock',
    async (_name, content) => {
      await writeLock(content);
      const snapshot = await acquireTaskLock(
        taskDir,
        entry({ stage: 'subtitle', attemptId: 'attempt-002' }),
        new Map(),
      );
      expect(snapshot).not.toBe('occupied');
      expect(snapshot).not.toBe('LOCK_WRITE_FAILED');
      const raw = JSON.parse(await readLockText()) as Record<string, unknown>;
      expect(raw).toEqual({
        schemaVersion: 1,
        ...entry({ stage: 'subtitle', attemptId: 'attempt-002' }),
      });
    },
  );

  it('treats a same-PID lock not present in the held table as orphan', async () => {
    await writeLock(JSON.stringify({ schemaVersion: 1, ...entry() }));
    const result = await acquireTaskLock(
      taskDir,
      entry({ startedAt: '2026-12-24T12:00:00.000Z' }),
      new Map(),
    );
    expect(result).not.toBe('occupied');
    const raw = JSON.parse(await readLockText()) as Record<string, unknown>;
    expect(raw.startedAt).toBe('2026-12-24T12:00:00.000Z');
  });

  it('returns LOCK_WRITE_FAILED when task.lock cannot be written', async () => {
    await fs.mkdir(path.join(taskDir, 'task.lock'), { recursive: true });
    const result = await acquireTaskLock(taskDir, entry(), new Map());
    expect(result).toBe('LOCK_WRITE_FAILED');
  });

  it('releases only when the full on-disk snapshot still matches', async () => {
    const snapshot = (await acquireTaskLock(
      taskDir,
      entry(),
      new Map(),
    )) as LockSnapshot;
    expect(await releaseTaskLock(taskDir, snapshot)).toBe(true);
    await expect(readLockText()).rejects.toMatchObject({ code: 'ENOENT' });

    await acquireTaskLock(taskDir, entry(), new Map());
    const other = { ...snapshot, startedAt: '2026-12-24T10:00:01.000Z' };
    expect(await releaseTaskLock(taskDir, other)).toBe(false);
    expect(JSON.parse(await readLockText())).toMatchObject({
      startedAt: '2026-12-24T10:00:00.000Z',
    });
  });

  it('reports missing/corrupt/occupied/orphan from inspectTaskLock', async () => {
    const held = new Map<string, LockSnapshot>();
    expect((await inspectTaskLock(taskDir, TASK_ID, held)).state).toBe(
      'missing',
    );

    await writeLock('{bad');
    expect((await inspectTaskLock(taskDir, TASK_ID, held)).state).toBe(
      'corrupt',
    );

    const snapshot = (await acquireTaskLock(
      taskDir,
      entry(),
      held,
    )) as LockSnapshot;
    held.set(TASK_ID, snapshot);
    expect((await inspectTaskLock(taskDir, TASK_ID, held)).state).toBe(
      'occupied',
    );

    // A different held snapshot for the same PID is orphan.
    held.set(TASK_ID, { ...snapshot, attemptId: 'attempt-002' });
    expect((await inspectTaskLock(taskDir, TASK_ID, held)).state).toBe(
      'orphan',
    );
  });

  it('re-reads a corrupt lock once so a lock completed by a concurrent writer is not deleted (R2)', async () => {
    const held = new Map<string, LockSnapshot>();
    await writeLock('{half');
    // Simulate the writer finishing within the re-read window: the second read
    // sees a complete lock with a live ownerPid and must not report corrupt.
    const pending = inspectTaskLock(taskDir, TASK_ID, held);
    await new Promise((resolve) => setTimeout(resolve, 2));
    await writeLock(
      JSON.stringify({
        schemaVersion: 1,
        taskId: TASK_ID,
        ownerPid: process.platform === 'win32' ? 4 : 1,
        stage: 'material',
        attemptId: 'attempt-001',
        startedAt: '2026-12-24T02:00:00.000Z',
      }),
    );
    expect((await pending).state).toBe('occupied');
  });

  it('checks process liveness with process.kill(pid, 0)', () => {
    expect(isProcessAlive(process.pid)).toBe(true);
    expect(isProcessAlive(2147483646)).toBe(false);
    expect(isProcessAlive(0)).toBe(false);
    expect(isProcessAlive(-1)).toBe(false);
  });
});
