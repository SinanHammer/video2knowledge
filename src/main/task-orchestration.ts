import path from 'node:path';
import { readdir } from 'node:fs/promises';
import { canonicalizeVideoInput } from '../pipeline/canonical-url.js';
import type { TaskStore } from '../pipeline/task-store.js';
import type {
  CreateTaskResult,
  TaskRecord,
  TaskStage,
  TaskStageName,
} from '../shared/task-schema.js';
import {
  getDownloadError,
  type Bili23JobRequest,
  type Bili23WorkerEvent,
  type DownloadArtifactManifestEntry,
  type DownloadStageName,
} from '../shared/download-contracts.js';

export interface TaskOrchestrationDeps {
  taskStore: TaskStore;
  runJob: (request: Bili23JobRequest) => Promise<Bili23WorkerEvent>;
}

export type OrchestrationResult =
  { ok: true; task: TaskRecord } | { ok: false; code: string; message: string };

const CHAIN_ORDER: readonly DownloadStageName[] = [
  'environment',
  'link',
  'material',
];
const ATTEMPT_PATH_PATTERN = /^source\/attempt-(\d+)\//;
const SHORT_LINK_PATTERN = /^https:\/\/b23\.tv\//i;

function nowIso(): string {
  return new Date().toISOString();
}

function isDownloadStage(stage: TaskStageName): stage is DownloadStageName {
  return (CHAIN_ORDER as readonly TaskStageName[]).includes(stage);
}

function findStage(task: TaskRecord, name: TaskStageName): TaskStage {
  const stage = task.stages.find((entry) => entry.name === name);
  if (!stage) {
    throw new Error(`missing stage ${name}`);
  }
  return stage;
}

function errorResult(code: string): OrchestrationResult {
  const info = getDownloadError(code);
  if (!info) {
    return { ok: false, code, message: '未知错误。' };
  }
  return { ok: false, code: info.code, message: info.message };
}

function attemptDirName(attempt: number): string {
  return `attempt-${String(attempt).padStart(3, '0')}`;
}

export class TaskOrchestration {
  private readonly deps: TaskOrchestrationDeps;
  private chain: Promise<void> = Promise.resolve();
  private busy = false;

  constructor(deps: TaskOrchestrationDeps) {
    this.deps = deps;
  }

  async initialize(): Promise<void> {
    const listed = await this.deps.taskStore.listTasks();
    for (const summary of listed.tasks) {
      const task = await this.deps.taskStore.getTask(summary.id);
      if (!task) {
        continue;
      }
      let changed = false;
      for (const stage of task.stages) {
        if (stage.status !== 'running') {
          continue;
        }
        const info = getDownloadError('INTERRUPTED');
        if (!info) {
          continue;
        }
        stage.status = 'failed';
        stage.code = info.code;
        stage.message = info.message;
        stage.retryAction = info.retryAction;
        stage.finishedAt = nowIso();
        changed = true;
      }
      if (changed) {
        task.updatedAt = nowIso();
        await this.deps.taskStore.updateTask(task);
      }
    }
  }

  async createLocalTask(input: string): Promise<CreateTaskResult> {
    const trimmed = input.trim();
    if (SHORT_LINK_PATTERN.test(trimmed)) {
      const episodeResult = this.shortLinkEpisode(trimmed);
      if (!episodeResult.ok) {
        return {
          ok: false,
          code: episodeResult.code,
          message: episodeResult.message,
        };
      }
      const job: Bili23JobRequest = {
        jobId: `probe:${trimmed}:${episodeResult.episodeNumber}`,
        kind: 'probe-short-link',
        source: trimmed,
        episodeNumber: episodeResult.episodeNumber,
      };
      let event: Bili23WorkerEvent;
      try {
        event = await this.deps.runJob(job);
      } catch {
        event = {
          jobId: job.jobId,
          kind: 'done',
          ok: false,
          error: getDownloadError('WORKER_CRASHED')!,
          artifacts: [],
        };
      }
      if (!event.ok) {
        const info = getDownloadError(event.error.code) ?? {
          code: event.error.code,
          message: event.error.message,
        };
        return { ok: false, code: info.code, message: info.message };
      }
      if (event.outcome.kind !== 'probe-short-link') {
        const failure = getDownloadError('LINK_PARSE_FAILED')!;
        return { ok: false, code: failure.code, message: failure.message };
      }
      const canonicalUrl = `https://www.bilibili.com/video/${encodeURIComponent(event.outcome.bvid)}?p=${episodeResult.episodeNumber}`;
      const normalized = canonicalizeVideoInput(canonicalUrl);
      if (!normalized.ok) {
        return {
          ok: false,
          code: normalized.code,
          message: normalized.message,
        };
      }
      const result = await this.deps.taskStore.createTask(
        normalized.value.canonicalUrl,
      );
      if (!result.ok) {
        return result;
      }
      result.task.source.input = trimmed;
      await this.deps.taskStore.updateTask(result.task);
      void this.scheduleChain(result.task.id, 0, false);
      return {
        ...result,
        task: structuredClone(result.task),
      };
    }

    const result = await this.deps.taskStore.createTask(input);
    if (!result.ok) {
      return result;
    }
    void this.scheduleChain(result.task.id, 0, false);
    return {
      ...result,
      task: structuredClone(result.task),
    };
  }

  private shortLinkEpisode(
    source: string,
  ):
    | { ok: true; episodeNumber: number }
    | { ok: false; code: string; message: string } {
    let url: URL;
    try {
      url = new URL(source);
    } catch {
      return {
        ok: false,
        code: 'EMPTY_INPUT',
        message: '请输入有效的 B 站短链。',
      };
    }
    const values = url.searchParams.getAll('p');
    if (values.length > 1) {
      return {
        ok: false,
        code: 'INVALID_EPISODE',
        message: 'URL 中包含多个 p 参数，请只保留一个分 P。',
      };
    }
    const value = values[0];
    const episodeNumber = value === undefined ? 1 : Number(value);
    if (
      value !== undefined &&
      (!/^[1-9][0-9]*$/.test(value) ||
        !Number.isSafeInteger(episodeNumber) ||
        episodeNumber < 1)
    ) {
      return {
        ok: false,
        code: 'INVALID_EPISODE',
        message: 'p 参数必须是大于 0 的整数。',
      };
    }
    return { ok: true, episodeNumber };
  }

  async continueTask(taskId: string): Promise<OrchestrationResult> {
    if (this.busy) {
      return errorResult('STAGE_BUSY');
    }
    const task = await this.deps.taskStore.getTask(taskId);
    if (!task) {
      return errorResult('TASK_NOT_FOUND');
    }
    if (task.stages.some((stage) => stage.status === 'running')) {
      return errorResult('STAGE_BUSY');
    }
    const index = CHAIN_ORDER.findIndex(
      (name) => findStage(task, name).status !== 'succeeded',
    );
    if (index === -1) {
      return { ok: true, task };
    }
    const start = await this.markRunning(task, CHAIN_ORDER[index]!);
    if (!start) {
      return errorResult('STAGE_NOT_RETRYABLE');
    }
    void this.scheduleChain(taskId, index, true);
    const updated = await this.deps.taskStore.getTask(taskId);
    return { ok: true, task: updated ?? task };
  }

  async retryStage(
    taskId: string,
    stageName: TaskStageName,
  ): Promise<OrchestrationResult> {
    if (this.busy) {
      return errorResult('STAGE_BUSY');
    }
    const task = await this.deps.taskStore.getTask(taskId);
    if (!task) {
      return errorResult('TASK_NOT_FOUND');
    }
    if (!isDownloadStage(stageName)) {
      return errorResult('STAGE_NOT_AVAILABLE');
    }
    if (task.stages.some((stage) => stage.status === 'running')) {
      return errorResult('STAGE_BUSY');
    }
    const stage = findStage(task, stageName);
    if (
      stage.status !== 'pending' &&
      stage.status !== 'failed' &&
      stage.status !== 'needs_user'
    ) {
      return errorResult('STAGE_NOT_RETRYABLE');
    }
    const index = CHAIN_ORDER.indexOf(stageName);
    for (const predecessor of CHAIN_ORDER.slice(0, index)) {
      if (findStage(task, predecessor).status !== 'succeeded') {
        return errorResult('STAGE_NOT_RETRYABLE');
      }
    }
    const started = await this.markRunning(task, stageName);
    if (!started) {
      return errorResult('STAGE_BUSY');
    }
    void this.scheduleChain(taskId, index, true);
    const updated = await this.deps.taskStore.getTask(taskId);
    return { ok: true, task: updated ?? task };
  }

  async settle(): Promise<void> {
    await this.chain;
  }

  private async scheduleChain(
    taskId: string,
    index: number,
    preStarted: boolean,
  ): Promise<void> {
    if (this.busy) {
      return;
    }
    this.busy = true;
    this.chain = this.runFrom(taskId, index, preStarted).finally(() => {
      this.busy = false;
    });
    await this.chain;
  }

  private async nextAttemptNumber(
    task: TaskRecord,
    stage: DownloadStageName,
  ): Promise<number> {
    let max = findStage(task, stage).attempt;
    if (stage === 'material') {
      for (const artifact of task.artifacts) {
        const matched = ATTEMPT_PATH_PATTERN.exec(artifact.path);
        if (matched) {
          max = Math.max(max, Number.parseInt(matched[1] ?? '0', 10));
        }
      }
      try {
        const sourceDir = await this.deps.taskStore.getTaskRootPath();
        const entries = await readdir(path.join(sourceDir, task.id, 'source'), {
          withFileTypes: true,
        });
        for (const entry of entries) {
          const matched = /^attempt-(\d+)$/.exec(entry.name);
          if (matched && entry.isDirectory()) {
            max = Math.max(max, Number.parseInt(matched[1] ?? '0', 10));
          }
        }
      } catch {
        // No source directory yet; rely on recorded attempts.
      }
    }
    return max + 1;
  }

  private async markRunning(
    task: TaskRecord,
    stage: DownloadStageName,
  ): Promise<boolean> {
    const entry = findStage(task, stage);
    const attempt = await this.nextAttemptNumber(task, stage);
    entry.status = 'running';
    entry.attempt = attempt;
    entry.startedAt = nowIso();
    entry.finishedAt = null;
    entry.code = null;
    entry.message = null;
    entry.retryAction = null;
    task.updatedAt = nowIso();
    await this.deps.taskStore.updateTask(task);
    return true;
  }

  private async runFrom(
    taskId: string,
    startIndex: number,
    preStarted: boolean,
  ): Promise<void> {
    let index = startIndex;
    if (preStarted) {
      const stop = await this.runStageJob(taskId, CHAIN_ORDER[index]!);
      if (stop) {
        return;
      }
      index += 1;
    }
    for (; index < CHAIN_ORDER.length; index += 1) {
      const stageName = CHAIN_ORDER[index]!;
      const task = await this.deps.taskStore.getTask(taskId);
      if (!task) {
        return;
      }
      const stage = findStage(task, stageName);
      if (stage.status === 'succeeded') {
        continue;
      }
      if (stage.status === 'running') {
        return;
      }
      if (stage.status === 'needs_user' || stage.status === 'failed') {
        return;
      }
      await this.markRunning(task, stageName);
      const stop = await this.runStageJob(taskId, stageName);
      if (stop) {
        return;
      }
    }
  }

  private async runStageJob(
    taskId: string,
    stageName: DownloadStageName,
  ): Promise<boolean> {
    const task = await this.deps.taskStore.getTask(taskId);
    if (!task) {
      return true;
    }
    const stage = findStage(task, stageName);
    const requestRoot = await this.deps.taskStore.getTaskRootPath();
    const job: Bili23JobRequest = {
      jobId: `${taskId}:${stageName}:${stage.attempt}`,
      kind: 'run-stage',
      stage: stageName,
      canonicalUrl: task.dedupeKey,
      taskRootDir: path.join(requestRoot, task.id),
      attemptDirName: attemptDirName(stage.attempt),
      episodeNumber: task.source.episodeNumber,
    };

    let event: Bili23WorkerEvent;
    try {
      event = await this.deps.runJob(job);
    } catch {
      event = {
        jobId: job.jobId,
        kind: 'done',
        ok: false,
        error: getDownloadError('WORKER_CRASHED')!,
        artifacts: [],
      };
    }
    return this.applyOutcome(taskId, stageName, event);
  }

  private async applyOutcome(
    taskId: string,
    stageName: DownloadStageName,
    event: Bili23WorkerEvent,
  ): Promise<boolean> {
    const task = await this.deps.taskStore.getTask(taskId);
    if (!task) {
      return true;
    }
    const stage = findStage(task, stageName);
    stage.finishedAt = nowIso();

    if (event.ok) {
      stage.status = 'succeeded';
      stage.code = null;
      stage.retryAction = null;
      const outcome = event.outcome;
      if (outcome.kind === 'run-stage' && outcome.stage === 'environment') {
        stage.message = outcome.message;
      } else if (
        outcome.kind === 'run-stage' &&
        outcome.stage === 'link' &&
        outcome.metadata
      ) {
        stage.message = null;
        task.source.title = outcome.metadata.title;
        task.source.uploader = outcome.metadata.uploader;
        task.source.durationSeconds = outcome.metadata.durationSeconds;
        task.source.bvid = outcome.metadata.bvid;
      } else if (outcome.kind === 'run-stage' && outcome.stage === 'material') {
        stage.message = null;
        const dir = attemptDirName(stage.attempt);
        this.promoteArtifacts(task, dir, outcome.artifacts);
      }
      task.updatedAt = nowIso();
      await this.deps.taskStore.updateTask(task);
      return false;
    }

    const info = getDownloadError(event.error.code) ?? event.error;
    stage.code = info.code;
    stage.message = info.message;
    stage.retryAction = info.retryAction;
    stage.status = info.needsUser ? 'needs_user' : 'failed';
    if (stageName === 'material' && event.artifacts.length > 0) {
      const dir = attemptDirName(stage.attempt);
      for (const artifact of event.artifacts) {
        task.artifacts.push({
          path: `source/${dir}/${artifact.fileName}`,
          kind: artifact.kind,
          sizeBytes: artifact.sizeBytes,
          sha256: artifact.sha256,
          lifecycle: 'partial',
        });
      }
    }
    task.updatedAt = nowIso();
    await this.deps.taskStore.updateTask(task);
    return true;
  }

  private promoteArtifacts(
    task: TaskRecord,
    dir: string,
    entries: DownloadArtifactManifestEntry[],
  ): void {
    const kinds = new Set(['video', 'subtitle', 'metadata']);
    const prefix = `source/${dir}/`;
    for (const artifact of task.artifacts) {
      if (
        artifact.lifecycle === 'current' &&
        (artifact.path.startsWith(prefix) || artifact.path === `source/${dir}`)
      ) {
        artifact.lifecycle = 'superseded';
      }
    }
    for (const artifact of task.artifacts) {
      if (kinds.has(artifact.kind) && artifact.lifecycle === 'current') {
        artifact.lifecycle = 'superseded';
      }
    }
    let videoPath: string | null = null;
    let subtitlePath: string | null = null;
    for (const entry of entries) {
      const filePath = `source/${dir}/${entry.fileName}`;
      task.artifacts.push({
        path: filePath,
        kind: entry.kind,
        sizeBytes: entry.sizeBytes,
        sha256: entry.sha256,
        lifecycle: 'current',
      });
      if (entry.kind === 'video') {
        videoPath = filePath;
      }
      if (entry.kind === 'subtitle') {
        subtitlePath = filePath;
      }
    }
    task.paths.source = `source/${dir}`;
    task.paths.video = videoPath;
    task.paths.subtitle = subtitlePath;
  }
}
