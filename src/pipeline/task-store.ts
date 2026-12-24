import fs from 'node:fs/promises';
import type { Dirent } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { canonicalizeVideoInput } from './canonical-url.js';
import type {
  CreateTaskResult,
  SkippedTask,
  TaskListResult,
  TaskRecord,
  TaskStage,
} from '../shared/task-schema.js';
import { TASK_STAGE_NAMES, toTaskSummary } from '../shared/task-schema.js';
import { getDownloadError } from '../shared/download-contracts.js';

export class RootUnavailableError extends Error {
  readonly code = 'ROOT_UNAVAILABLE' as const;

  constructor(message?: string) {
    super(message ?? getDownloadError('ROOT_UNAVAILABLE')!.message);
    this.name = 'RootUnavailableError';
  }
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

  constructor(taskRootPath: string | (() => string | Promise<string>)) {
    this.provider = taskRootPath;
  }

  private async resolveTaskRoot(): Promise<string> {
    return typeof this.provider === 'function'
      ? await this.provider()
      : this.provider;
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
    await fs.rename(temporaryPath, filePath);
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

  async createTask(input: string, now = new Date()): Promise<CreateTaskResult> {
    const canonical = canonicalizeVideoInput(input);
    if (!canonical.ok) {
      return {
        ok: false,
        code: canonical.code,
        message: canonical.message,
      };
    }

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
      (task) => task.canonicalUrl === canonical.value.canonicalUrl,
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

    let id = createTaskId(
      canonical.value.bvid,
      canonical.value.episodeNumber,
      now,
    );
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
      dedupeKey: canonical.value.canonicalUrl,
      source: {
        input,
        canonicalUrl: canonical.value.canonicalUrl,
        bvid: canonical.value.bvid,
        episodeNumber: canonical.value.episodeNumber,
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

    await this.writeTask(task);
    return { ok: true, created: true, task };
  }

  async getTaskRootPath(): Promise<string> {
    return this.resolveTaskRoot();
  }

  async updateTask(task: TaskRecord): Promise<void> {
    await this.writeTask(task);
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
