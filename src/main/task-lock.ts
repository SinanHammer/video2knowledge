import fs from 'node:fs/promises';
import path from 'node:path';
import type { PipelineStageName } from '../shared/download-contracts.js';

export interface LockEntry {
  taskId: string;
  ownerPid: number;
  stage: PipelineStageName;
  attemptId: string;
  startedAt: string;
}

export type LockSnapshot = LockEntry;

export type LockInspectResult =
  | { state: 'missing' }
  | { state: 'corrupt' }
  | { state: 'occupied'; entry: LockEntry }
  | { state: 'orphan'; entry: LockEntry | null };

export type AcquireLockResult = LockSnapshot | 'occupied' | 'LOCK_WRITE_FAILED';

const LOCK_FILE = 'task.lock';

function lockPath(taskDir: string): string {
  return path.join(taskDir, LOCK_FILE);
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function parseEntry(raw: unknown): LockEntry | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null;
  }
  const record = raw as Record<string, unknown>;
  if (record.schemaVersion !== 1) {
    return null;
  }
  if (
    typeof record.taskId !== 'string' ||
    record.taskId.length === 0 ||
    !isPositiveInt(record.ownerPid) ||
    typeof record.stage !== 'string' ||
    typeof record.attemptId !== 'string' ||
    typeof record.startedAt !== 'string'
  ) {
    return null;
  }
  return {
    taskId: record.taskId,
    ownerPid: record.ownerPid,
    stage: record.stage as PipelineStageName,
    attemptId: record.attemptId,
    startedAt: record.startedAt,
  };
}

function sameSnapshot(a: LockEntry, b: LockEntry): boolean {
  return (
    a.taskId === b.taskId &&
    a.ownerPid === b.ownerPid &&
    a.stage === b.stage &&
    a.attemptId === b.attemptId &&
    a.startedAt === b.startedAt
  );
}

export function isProcessAlive(pid: unknown): boolean {
  if (!isPositiveInt(pid)) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === 'EPERM';
  }
}

async function readLockEntry(
  taskDir: string,
): Promise<
  { state: 'missing' } | { state: 'present'; entry: LockEntry | null }
> {
  let text: string;
  try {
    text = await fs.readFile(lockPath(taskDir), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { state: 'missing' };
    }
    return { state: 'present', entry: null };
  }
  try {
    return { state: 'present', entry: parseEntry(JSON.parse(text)) };
  } catch {
    return { state: 'present', entry: null };
  }
}

export async function inspectTaskLock(
  taskDir: string,
  taskId: string,
  held: ReadonlyMap<string, LockSnapshot>,
): Promise<LockInspectResult> {
  const read = await readLockEntry(taskDir);
  if (read.state === 'missing') {
    return { state: 'missing' };
  }
  if (read.entry === null) {
    // The lock file is written in a single step (wx); a corrupt read may be
    // a writer in flight. Confirm it twice before treating it as an orphan
    // (D1: a complete lock with a live ownerPid is never removed).
    await new Promise((resolve) => setTimeout(resolve, 10));
    const second = await readLockEntry(taskDir);
    if (second.state === 'missing') {
      return { state: 'missing' };
    }
    if (second.entry === null) {
      return { state: 'corrupt' };
    }
    const reread = second.entry;
    if (reread.taskId !== taskId || !isProcessAlive(reread.ownerPid)) {
      return { state: 'orphan', entry: reread };
    }
    if (reread.ownerPid === process.pid) {
      const snapshot = held.get(taskId);
      if (!snapshot || !sameSnapshot(snapshot, reread)) {
        return { state: 'orphan', entry: reread };
      }
    }
    return { state: 'occupied', entry: reread };
  }
  const entry = read.entry;
  if (entry.taskId !== taskId || !isProcessAlive(entry.ownerPid)) {
    return { state: 'orphan', entry };
  }
  if (entry.ownerPid === process.pid) {
    const snapshot = held.get(taskId);
    if (!snapshot || !sameSnapshot(snapshot, entry)) {
      return { state: 'orphan', entry };
    }
  }
  return { state: 'occupied', entry };
}

export async function acquireTaskLock(
  taskDir: string,
  entry: LockEntry,
  held: ReadonlyMap<string, LockSnapshot>,
): Promise<AcquireLockResult> {
  const target = lockPath(taskDir);
  const content = `${JSON.stringify({
    schemaVersion: 1,
    taskId: entry.taskId,
    ownerPid: entry.ownerPid,
    stage: entry.stage,
    attemptId: entry.attemptId,
    startedAt: entry.startedAt,
  })}\n`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await fs.writeFile(target, content, { encoding: 'utf8', flag: 'wx' });
      return { ...entry };
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'EEXIST') {
        return 'LOCK_WRITE_FAILED';
      }
      const inspected = await inspectTaskLock(taskDir, entry.taskId, held);
      if (inspected.state === 'occupied') {
        return 'occupied';
      }
      if (inspected.state === 'missing') {
        continue;
      }
      try {
        await fs.rm(target, { force: true });
      } catch {
        return 'LOCK_WRITE_FAILED';
      }
    }
  }
  return 'occupied';
}

export async function releaseTaskLock(
  taskDir: string,
  snapshot: LockSnapshot,
): Promise<boolean> {
  const read = await readLockEntry(taskDir);
  if (
    read.state !== 'present' ||
    read.entry === null ||
    read.entry.taskId !== snapshot.taskId ||
    read.entry.ownerPid !== process.pid ||
    !sameSnapshot(read.entry, snapshot)
  ) {
    return false;
  }
  try {
    await fs.rm(lockPath(taskDir), { force: true });
    return true;
  } catch {
    return false;
  }
}

export async function removeLockFile(taskDir: string): Promise<void> {
  try {
    await fs.rm(lockPath(taskDir), { force: true });
  } catch {
    // Normalization treats an unremovable orphan lock as best effort.
  }
}
