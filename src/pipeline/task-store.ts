import fs from 'node:fs/promises';
import type { Dirent } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { canonicalizeVideoInput } from './canonical-url.js';
import type { CanonicalVideoReference } from '../shared/task-contracts.js';
import type {
  SkippedTask,
  TaskStoreCreateResult,
  TaskListResult,
  TaskRecord,
  TaskStage,
} from '../shared/task-schema.js';
import { TASK_STAGE_NAMES, toTaskSummary } from '../shared/task-schema.js';
import { getDownloadError } from '../shared/download-contracts.js';
import { isValidTaskId } from '../shared/task-id.js';

const TRANSIENT_RENAME_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const RENAME_RETRY_DELAYS_MS = [10, 25, 50, 100];

export class RootUnavailableError extends Error {
  readonly code = 'ROOT_UNAVAILABLE' as const;

  constructor(message?: string) {
    super(message ?? getDownloadError('ROOT_UNAVAILABLE')!.message);
    this.name = 'RootUnavailableError';
  }
}

export type TaskPatchMutator = (
  task: TaskRecord,
) => TaskRecord | undefined | void;

export type DeleteTaskDirectoryResult =
  | { ok: true }
  | {
      ok: false;
      code: 'INVALID_TASK_ID' | 'TASK_NOT_FOUND' | 'DELETE_TASK_FAILED';
      message: string;
    };

function hasNonBlankText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isShortLinkInput(input: string): boolean {
  try {
    const url = new URL(input.trim());
    return url.protocol === 'https:' && url.hostname === 'b23.tv';
  } catch {
    return false;
  }
}

function mergeConcurrentTaskFields(
  incoming: TaskRecord,
  disk: TaskRecord,
): TaskRecord {
  const source: TaskRecord['source'] = {
    ...incoming.source,
    title: hasNonBlankText(disk.source.title)
      ? disk.source.title
      : incoming.source.title,
  };
  if (hasNonBlankText(disk.source.videoTitle)) {
    source.videoTitle = disk.source.videoTitle;
  } else if (hasNonBlankText(incoming.source.videoTitle)) {
    source.videoTitle = incoming.source.videoTitle;
  } else {
    delete source.videoTitle;
  }
  const merged: TaskRecord = {
    ...incoming,
    source,
  };
  if (typeof disk.displayName === 'string' && disk.displayName.length > 0) {
    merged.displayName = disk.displayName;
  } else {
    delete merged.displayName;
  }
  if (disk.metadata !== undefined) {
    merged.metadata = disk.metadata;
  } else {
    delete merged.metadata;
  }
  return merged;
}

async function removeEntryBottomUp(entryPath: string, isDirectory: boolean) {
  if (!isDirectory) {
    await fs.unlink(entryPath);
    return;
  }
  const entries = await fs.readdir(entryPath, { withFileTypes: true });
  for (const entry of entries) {
    await removeEntryBottomUp(
      path.join(entryPath, entry.name),
      entry.isDirectory(),
    );
  }
  await fs.rmdir(entryPath);
}

function initialStages(): TaskStage[] {
  return TASK_STAGE_NAMES.map((name) => ({
    name,
    status: 'pending',
    attempt: 0,
    code: null,
    message: null,
    retryAction: null,
    startedAt: null,
    finishedAt: null,
  }));
}

function utcFileTimestamp(date: Date): string {
  return date
    .toISOString()
    .slice(0, 19)
    .replaceAll('-', '')
    .replaceAll(':', '');
}

function createTaskId(bvid: string, episodeNumber: number, now: Date): string {
  return `${utcFileTimestamp(now)}-${bvid}-p${episodeNumber}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readTaskFile(
  filePath: string,
): Promise<{ status: 'valid'; value: TaskRecord } | { status: 'missing' }> {
  let content: string;
  try {
    content = await fs.readFile(filePath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { status: 'missing' };
    }
    throw error;
  }

  const parsed: unknown = JSON.parse(content);
  if (!isRecord(parsed)) {
    throw new TypeError('Task root must be an object');
  }
  if (typeof parsed.schemaVersion !== 'number' || parsed.schemaVersion > 1) {
    throw new Error(`Unsupported task schema version: ${parsed.schemaVersion}`);
  }
  if (parsed.schemaVersion < 1) {
    throw new Error('Task schema version must be a positive integer');
  }

  return { status: 'valid', value: parsed as unknown as TaskRecord };
}

export class TaskStore {
  private readonly provider: string | (() => string | Promise<string>);
  private readonly writeQueues = new Map<string, Promise<void>>();
  private createQueue: Promise<void> = Promise.resolve();

  constructor(taskRootPath: string | (() => string | Promise<string>)) {
    this.provider = taskRootPath;
  }

  private async resolveTaskRoot(): Promise<string> {
    return typeof this.provider === 'function'
      ? await this.provider()
      : this.provider;
  }

  private enqueueCreate<T>(operation: () => Promise<T>): Promise<T> {
    const run = this.createQueue.then(operation);
    this.createQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private enqueueWrite<T>(
    taskId: string,
    operation: () => Promise<T>,
  ): Promise<T> {
    const previous = this.writeQueues.get(taskId) ?? Promise.resolve();
    const run = previous.then(operation);
    const tail = run.then(
      () => undefined,
      () => undefined,
    );
    this.writeQueues.set(taskId, tail);
    return run.finally(() => {
      if (this.writeQueues.get(taskId) === tail) {
        this.writeQueues.delete(taskId);
      }
    });
  }

  private async writeTask(task: TaskRecord): Promise<void> {
    const taskDirectory = path.join(await this.resolveTaskRoot(), task.id);
    const filePath = path.join(taskDirectory, 'task.json');
    const temporaryPath = `${filePath}.${randomUUID()}.tmp`;

    await fs.writeFile(
      temporaryPath,
      `${JSON.stringify(task, null, 2)}\n`,
      'utf8',
    );
    try {
      await this.renameWithRetry(temporaryPath, filePath);
    } catch (error) {
      await fs.rm(temporaryPath, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  private async renameWithRetry(from: string, to: string): Promise<void> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        await fs.rename(from, to);
        return;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        const delay = RENAME_RETRY_DELAYS_MS[attempt];
        if (
          code === undefined ||
          !TRANSIENT_RENAME_CODES.has(code) ||
          delay === undefined
        ) {
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  private async readTaskFromDisk(
    taskId: string,
  ): Promise<TaskRecord | undefined> {
    let taskRootPath: string;
    try {
      taskRootPath = await this.resolveTaskRoot();
    } catch (error) {
      throw new RootUnavailableError((error as Error).message);
    }
    try {
      const result = await readTaskFile(
        path.join(taskRootPath, taskId, 'task.json'),
      );
      return result.status === 'valid' ? result.value : undefined;
    } catch {
      return undefined;
    }
  }

  async listTasks(): Promise<TaskListResult> {
    const tasks: TaskRecord[] = [];
    const skipped: SkippedTask[] = [];
    let taskRootPath: string;
    try {
      taskRootPath = await this.resolveTaskRoot();
    } catch (error) {
      throw new RootUnavailableError((error as Error).message);
    }
    let entries: Dirent[];
    try {
      entries = await fs.readdir(taskRootPath, { withFileTypes: true });
    } catch (error) {
      // task-recovery D7: any readdir failure (ENOENT/EACCES/EPERM/…) means the
      // task root is not usable; callers must not treat it as an empty list.
      throw new RootUnavailableError((error as Error).message);
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }

      const taskDirectory = path.join(taskRootPath, entry.name);
      const filePath = path.join(taskDirectory, 'task.json');
      let parsed;
      try {
        parsed = await readTaskFile(filePath);
      } catch (error) {
        const message = (error as Error).message;
        if (message.startsWith('Unsupported task schema version')) {
          skipped.push({
            path: filePath,
            reason: 'future-version',
            message,
          });
        } else {
          skipped.push({
            path: filePath,
            reason: 'corrupt',
            message,
          });
        }
        continue;
      }

      if (parsed.status === 'valid') {
        tasks.push(parsed.value);
      }
    }

    return {
      tasks: tasks
        .map(toTaskSummary)
        .sort((first, second) =>
          second.createdAt.localeCompare(first.createdAt),
        ),
      skipped,
    };
  }

  async ensureTaskRootAvailable(): Promise<void> {
    let taskRootPath: string;
    try {
      taskRootPath = await this.resolveTaskRoot();
    } catch (error) {
      throw new RootUnavailableError((error as Error).message);
    }
    try {
      await fs.readdir(taskRootPath);
    } catch (error) {
      throw new RootUnavailableError((error as Error).message);
    }
  }

  async createTask(
    input: string,
    now = new Date(),
    target?: CanonicalVideoReference,
  ): Promise<TaskStoreCreateResult> {
    let reference: CanonicalVideoReference;
    if (target !== undefined) {
      const canonical = canonicalizeVideoInput(input);
      if (!canonical.ok && !isShortLinkInput(input)) {
        return {
          ok: false,
          code: canonical.code,
          message: canonical.message,
        };
      }
      reference = target;
    } else {
      const canonical = canonicalizeVideoInput(input);
      if (!canonical.ok) {
        return {
          ok: false,
          code: canonical.code,
          message: canonical.message,
        };
      }
      reference = canonical.value;
    }

    return this.enqueueCreate(async () => {
      let listed: Awaited<ReturnType<TaskStore['listTasks']>>;
      try {
        listed = await this.listTasks();
      } catch (error) {
        return {
          ok: false,
          code: 'ROOT_UNAVAILABLE',
          message: (error as Error).message,
        };
      }
      const existing = listed.tasks.find(
        (task) => task.canonicalUrl === reference.canonicalUrl,
      );
      if (existing) {
        const stored = await this.getTask(existing.id);
        if (stored) {
          return { ok: true, created: false, task: stored };
        }
      }

      let taskRootPath: string;
      try {
        taskRootPath = await this.resolveTaskRoot();
      } catch (error) {
        return {
          ok: false,
          code: 'ROOT_UNAVAILABLE',
          message: (error as Error).message,
        };
      }

      let id = createTaskId(reference.bvid, reference.episodeNumber, now);
      try {
        await fs.mkdir(path.join(taskRootPath, id), { recursive: false });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
          // createTask keeps the original exception message (D7); the IPC layer
          // normalizes it to the shared ROOT_UNAVAILABLE text.
          return {
            ok: false,
            code:
              (error as NodeJS.ErrnoException).code === 'ENOENT'
                ? 'ROOT_UNAVAILABLE'
                : 'TASK_DIRECTORY_FAILED',
            message: (error as Error).message,
          };
        }
        id = `${id}-${randomUUID().slice(0, 6)}`;
        await fs.mkdir(path.join(taskRootPath, id), { recursive: true });
      }

      const timestamp = now.toISOString();
      const task: TaskRecord = {
        schemaVersion: 1,
        id,
        dedupeKey: reference.canonicalUrl,
        source: {
          input,
          canonicalUrl: reference.canonicalUrl,
          bvid: reference.bvid,
          episodeNumber: reference.episodeNumber,
          title: '',
          uploader: '',
          durationSeconds: null,
        },
        paths: {
          root: id,
          source: null,
          package: null,
          notes: null,
          result: null,
          video: null,
          subtitle: null,
          finalNote: null,
        },
        subtitle: {
          path: null,
          language: null,
          subtitleType: null,
          cueCount: 0,
          coveredSeconds: 0,
        },
        package: {
          revision: 0,
          evidenceSha256: null,
          generatedAt: null,
        },
        stages: initialStages(),
        artifacts: [],
        browser: {
          entryId: null,
          partitionKey: null,
          lastOpenedAt: null,
        },
        result: {
          status: 'empty',
          userResultPath: null,
          validation: null,
        },
        createdAt: timestamp,
        updatedAt: timestamp,
      };

      try {
        await this.enqueueWrite(task.id, () => this.writeTask(task));
      } catch (error) {
        try {
          await fs.rm(path.join(taskRootPath, task.id), {
            recursive: true,
            force: true,
          });
        } catch {
          // Best effort: the original write failure is reported below.
        }
        const code = (error as NodeJS.ErrnoException).code;
        return {
          ok: false,
          code:
            code === 'ENOENT' ? 'ROOT_UNAVAILABLE' : 'TASK_DIRECTORY_FAILED',
          message: (error as Error).message,
        };
      }
      return { ok: true, created: true, task };
    });
  }

  async getTaskRootPath(): Promise<string> {
    return this.resolveTaskRoot();
  }

  async updateTask(task: TaskRecord): Promise<void> {
    await this.enqueueWrite(task.id, async () => {
      const current = await this.readTaskFromDisk(task.id);
      const next = current ? mergeConcurrentTaskFields(task, current) : task;
      await this.writeTask(next);
    });
  }

  async patchTask(
    taskId: string,
    mutator: TaskPatchMutator,
  ): Promise<TaskRecord | undefined> {
    if (!isValidTaskId(taskId)) {
      return undefined;
    }
    return this.enqueueWrite(taskId, async () => {
      const current = await this.readTaskFromDisk(taskId);
      if (!current) {
        return undefined;
      }
      const mutated = mutator(current);
      const next = mutated ?? current;
      await this.writeTask(next);
      return next;
    });
  }

  async deleteTaskDirectory(
    taskId: string,
  ): Promise<DeleteTaskDirectoryResult> {
    if (!isValidTaskId(taskId)) {
      return {
        ok: false,
        code: 'INVALID_TASK_ID',
        message: '任务 ID 无效。',
      };
    }
    return this.enqueueWrite(taskId, async () => {
      let taskRootPath: string;
      try {
        taskRootPath = await this.resolveTaskRoot();
      } catch (error) {
        throw new RootUnavailableError((error as Error).message);
      }
      const resolvedRoot = path.resolve(taskRootPath);
      try {
        await fs.readdir(resolvedRoot);
      } catch (error) {
        throw new RootUnavailableError((error as Error).message);
      }
      const taskDirectory = path.resolve(resolvedRoot, taskId);
      const relative = path.relative(resolvedRoot, taskDirectory);
      if (
        relative !== taskId ||
        path.basename(taskDirectory) !== taskId ||
        relative.startsWith('..') ||
        path.isAbsolute(relative)
      ) {
        return {
          ok: false,
          code: 'INVALID_TASK_ID',
          message: '任务 ID 无效。',
        };
      }

      let parsed;
      try {
        parsed = await readTaskFile(path.join(taskDirectory, 'task.json'));
      } catch {
        return {
          ok: false,
          code: 'TASK_NOT_FOUND',
          message: getDownloadError('TASK_NOT_FOUND')!.message,
        };
      }
      if (parsed.status !== 'valid' || parsed.value.id !== taskId) {
        return {
          ok: false,
          code: 'TASK_NOT_FOUND',
          message: getDownloadError('TASK_NOT_FOUND')!.message,
        };
      }

      try {
        const entries = await fs.readdir(taskDirectory, {
          withFileTypes: true,
        });
        for (const entry of entries) {
          if (entry.name === 'task.json') {
            continue;
          }
          await removeEntryBottomUp(
            path.join(taskDirectory, entry.name),
            entry.isDirectory(),
          );
        }
        await fs.unlink(path.join(taskDirectory, 'task.json'));
      } catch {
        const info = getDownloadError('DELETE_TASK_FAILED')!;
        return {
          ok: false,
          code: 'DELETE_TASK_FAILED',
          message: info.message,
        };
      }
      await fs.rmdir(taskDirectory).catch(() => undefined);
      return { ok: true };
    });
  }

  async getTask(taskId: string): Promise<TaskRecord | undefined> {
    try {
      const result = await readTaskFile(
        path.join(await this.resolveTaskRoot(), taskId, 'task.json'),
      );
      return result.status === 'valid' ? result.value : undefined;
    } catch {
      return undefined;
    }
  }
}
