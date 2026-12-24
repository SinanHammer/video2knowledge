import { randomUUID } from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { canonicalizeVideoInput } from '../pipeline/canonical-url.js';
import { verifyPackage } from '../pipeline/evidence-package.js';
import {
  getEvidenceError,
  isSubtitleLanguage,
} from '../shared/evidence-contracts.js';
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
  type PipelineStageName,
} from '../shared/download-contracts.js';

export interface TaskOrchestrationDeps {
  taskStore: TaskStore;
  runJob: (request: Bili23JobRequest) => Promise<Bili23WorkerEvent>;
  archiveNote?: (taskDir: string, finalNote: string) => Promise<boolean>;
  swapPackage?: (
    taskDir: string,
    packageDir: string,
    stagingDir: string,
    rename: (from: string, to: string) => void,
  ) => boolean;
}

export type OrchestrationResult =
  { ok: true; task: TaskRecord } | { ok: false; code: string; message: string };

export interface RetryOptions {
  subtitleLanguage?: unknown;
}

const CHAIN_ORDER: readonly PipelineStageName[] = [
  'environment',
  'link',
  'material',
  'subtitle',
  'package',
];
const ATTEMPT_PATH_PATTERN = /^source\/attempt-(\d+)\//;
const SHORT_LINK_PATTERN = /^https:\/\/b23\.tv\//i;

function nowIso(): string {
  return new Date().toISOString();
}

function isPipelineStage(stage: TaskStageName): stage is PipelineStageName {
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
  const info = getDownloadError(code) ?? getEvidenceError(code);
  if (!info) {
    return { ok: false, code, message: '未知错误。' };
  }
  return { ok: false, code: info.code, message: info.message };
}

function attemptDirName(attempt: number): string {
  return `attempt-${String(attempt).padStart(3, '0')}`;
}

function resolveSourceAttemptDir(task: TaskRecord): string {
  const source = task.paths.source;
  if (typeof source === 'string' && /^source\/attempt-\d+$/.test(source)) {
    return source.split('/')[1]!;
  }
  for (const artifact of task.artifacts) {
    const matched = /^source\/(attempt-\d+)\//.exec(artifact.path);
    if (matched) {
      return matched[1]!;
    }
  }
  return 'attempt-001';
}

export class TaskOrchestration {
  private readonly deps: TaskOrchestrationDeps;
  private chain: Promise<void> | null = null;
  private busy = false;
  private pendingChains: Array<{
    taskId: string;
    index: number;
    preStarted: boolean;
  }> = [];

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
      this.startChainWhenIdle(result.task.id, 0, false);
      return {
        ...result,
        task: structuredClone(result.task),
      };
    }

    const result = await this.deps.taskStore.createTask(input);
    if (!result.ok) {
      return result;
    }
    this.startChainWhenIdle(result.task.id, 0, false);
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

  private acquireLane(): boolean {
    if (this.busy) {
      return false;
    }
    this.busy = true;
    return true;
  }

  private releaseLane(): void {
    this.busy = false;
    const pending = this.pendingChains.shift();
    if (pending) {
      this.busy = true;
      this.scheduleChain(pending.taskId, pending.index, pending.preStarted);
    }
  }

  private scheduleChain(
    taskId: string,
    index: number,
    preStarted: boolean,
  ): void {
    const run = this.runFrom(taskId, index, preStarted)
      .catch(() => {
        // Keep the lane alive even if an unexpected orchestration error occurs.
      })
      .finally(() => {
        if (this.chain === run) {
          this.chain = null;
        }
      });
    this.chain = run;
  }

  private startChainWhenIdle(
    taskId: string,
    index: number,
    preStarted: boolean,
  ): void {
    if (this.busy) {
      this.pendingChains.push({ taskId, index, preStarted });
      return;
    }
    this.busy = true;
    this.scheduleChain(taskId, index, preStarted);
  }

  async continueTask(taskId: string): Promise<OrchestrationResult> {
    const acquired = this.acquireLane();
    if (!acquired) {
      return errorResult('STAGE_BUSY');
    }
    try {
      const task = await this.deps.taskStore.getTask(taskId);
      if (!task) {
        this.releaseLane();
        return errorResult('TASK_NOT_FOUND');
      }
      if (task.stages.some((stage) => stage.status === 'running')) {
        this.releaseLane();
        return errorResult('STAGE_BUSY');
      }
      const index = CHAIN_ORDER.findIndex(
        (name) => findStage(task, name).status !== 'succeeded',
      );
      if (index === -1) {
        this.releaseLane();
        return { ok: true, task };
      }
      const start = await this.markRunning(task, CHAIN_ORDER[index]!);
      if (!start) {
        this.releaseLane();
        return errorResult('STAGE_NOT_RETRYABLE');
      }
      this.scheduleChain(taskId, index, true);
      const updated = await this.deps.taskStore.getTask(taskId);
      return { ok: true, task: updated ?? task };
    } catch (error) {
      this.releaseLane();
      throw error;
    }
  }

  async retryStage(
    taskId: string,
    stageName: TaskStageName,
    options?: RetryOptions,
  ): Promise<OrchestrationResult> {
    const acquired = this.acquireLane();
    if (!acquired) {
      return errorResult('STAGE_BUSY');
    }
    try {
      const language = options?.subtitleLanguage;
      const task = await this.deps.taskStore.getTask(taskId);
      if (!task) {
        this.releaseLane();
        return errorResult('TASK_NOT_FOUND');
      }
      if (!isPipelineStage(stageName)) {
        this.releaseLane();
        return errorResult('STAGE_NOT_AVAILABLE');
      }
      if (task.stages.some((stage) => stage.status === 'running')) {
        this.releaseLane();
        return errorResult('STAGE_BUSY');
      }
      const stage = findStage(task, stageName);
      if (language !== undefined && !isSubtitleLanguage(language)) {
        this.releaseLane();
        return errorResult('INVALID_SUBTITLE_LANGUAGE');
      }
      const regeneration =
        stageName === 'package' && stage.status === 'succeeded';
      if (
        !regeneration &&
        stage.status !== 'pending' &&
        stage.status !== 'failed' &&
        stage.status !== 'needs_user'
      ) {
        this.releaseLane();
        return errorResult('STAGE_NOT_RETRYABLE');
      }
      const index = CHAIN_ORDER.indexOf(stageName);
      for (const predecessor of CHAIN_ORDER.slice(0, index)) {
        if (findStage(task, predecessor).status !== 'succeeded') {
          this.releaseLane();
          return errorResult('STAGE_NOT_RETRYABLE');
        }
      }
      if (language !== undefined && stageName === 'subtitle') {
        (task as Record<string, unknown>).subtitlePreferredLanguage = language;
      }
      const started = await this.markRunning(task, stageName);
      if (!started || this.chain) {
        this.releaseLane();
        return errorResult('STAGE_BUSY');
      }
      this.scheduleChain(taskId, index, true);
      const updated = await this.deps.taskStore.getTask(taskId);
      return { ok: true, task: updated ?? task };
    } catch (error) {
      this.releaseLane();
      throw error;
    }
  }

  async settle(): Promise<void> {
    for (let i = 0; i < 20; i += 1) {
      const current = this.chain;
      if (!current) {
        return;
      }
      await current;
      if (this.chain === current && this.pendingChains.length === 0) {
        return;
      }
    }
  }

  private async nextAttemptNumber(
    task: TaskRecord,
    stage: PipelineStageName,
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
        const entries = await fs.readdir(
          path.join(sourceDir, task.id, 'source'),
          {
            withFileTypes: true,
          },
        );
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
    stageName: PipelineStageName,
  ): Promise<boolean> {
    const entry = findStage(task, stageName);
    const attempt = await this.nextAttemptNumber(task, stageName);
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
    try {
      await this.runChain(taskId, startIndex, preStarted);
    } finally {
      this.releaseLane();
    }
  }

  private async runChain(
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
    stageName: PipelineStageName,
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
      attemptDirName:
        stageName === 'material'
          ? attemptDirName(stage.attempt)
          : resolveSourceAttemptDir(task),
      episodeNumber: task.source.episodeNumber,
    };
    if (stageName === 'subtitle') {
      const preferred = (task as Record<string, unknown>)
        .subtitlePreferredLanguage;
      if (typeof preferred === 'string') {
        job.subtitleLanguage = preferred;
      }
      const tracks = (task as Record<string, unknown>).subtitleTracks;
      if (Array.isArray(tracks)) {
        job.subtitleTracks = tracks;
      }
    }
    if (stageName === 'package') {
      const previous = task.package.evidenceSha256;
      const first = previous === null && task.paths.finalNote === null;
      job.packageRevision = first
        ? Math.max(1, task.package.revision + 1)
        : task.package.revision;
      job.packageGeneratedAt = task.package.generatedAt ?? nowIso();
    }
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
    stageName: PipelineStageName,
    event: Bili23WorkerEvent,
  ): Promise<boolean> {
    const task = await this.deps.taskStore.getTask(taskId);
    if (!task) {
      return true;
    }
    const stage = findStage(task, stageName);
    stage.finishedAt = nowIso();

    if (event.ok) {
      const outcome = event.outcome;
      if (
        outcome.kind !== 'run-stage' ||
        outcome.stage !== stageName ||
        (stageName === 'subtitle' && !('subtitle' in outcome)) ||
        (stageName === 'package' &&
          (!('package' in outcome) ||
            !Array.isArray(outcome.package.files) ||
            outcome.package.files.length === 0))
      ) {
        const info = getDownloadError('WORKER_CRASHED')!;
        stage.status = 'failed';
        stage.code = info.code;
        stage.message = info.message;
        stage.retryAction = info.retryAction;
        task.updatedAt = nowIso();
        await this.deps.taskStore.updateTask(task);
        return true;
      }
      stage.status = 'succeeded';
      stage.code = null;
      stage.retryAction = null;
      if (stageName === 'environment') {
        stage.message = outcome.message;
      } else if (stageName === 'link' && outcome.metadata) {
        stage.message = null;
        task.source.title = outcome.metadata.title;
        task.source.uploader = outcome.metadata.uploader;
        task.source.durationSeconds = outcome.metadata.durationSeconds;
        task.source.bvid = outcome.metadata.bvid;
        if (outcome.metadata.subtitleTracks) {
          (task as Record<string, unknown>).subtitleTracks =
            outcome.metadata.subtitleTracks;
        }
      } else if (stageName === 'material') {
        stage.message = null;
        const dir = attemptDirName(stage.attempt);
        this.promoteArtifacts(task, dir, outcome.artifacts);
        this.resetDownstreamStages(task);
      } else if (stageName === 'subtitle' && 'subtitle' in outcome) {
        stage.message = null;
        const info = outcome.subtitle;
        task.subtitle = {
          path: info.path,
          language: info.language,
          subtitleType: info.subtitleType,
          cueCount: info.cueCount,
          coveredSeconds: info.coveredSeconds,
        };
        task.paths.subtitle = info.path;
        const subtitlePath = `source/${resolveSourceAttemptDir(task)}/${info.relativePath}`;
        const existing = task.artifacts.find(
          (entry) =>
            entry.path === subtitlePath &&
            entry.kind === 'subtitle' &&
            entry.lifecycle === 'current',
        );
        if (existing) {
          existing.sizeBytes = info.sizeBytes;
          existing.sha256 = info.sha256;
        } else {
          task.artifacts.push({
            path: subtitlePath,
            kind: 'subtitle',
            sizeBytes: info.sizeBytes,
            sha256: info.sha256,
            lifecycle: 'current',
          });
        }
      } else if (stageName === 'package' && 'package' in outcome) {
        stage.message = null;
        const stop = await this.commitPackage(task, outcome.package);
        if (stop) {
          task.updatedAt = nowIso();
          await this.deps.taskStore.updateTask(task);
          return true;
        }
      }
      task.updatedAt = nowIso();
      await this.deps.taskStore.updateTask(task);
      return false;
    }

    const info =
      getDownloadError(event.error.code) ??
      getEvidenceError(event.error.code) ??
      event.error;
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

  private async commitPackage(
    task: TaskRecord,
    result: {
      stagingDir: string;
      evidenceSha256: string;
      revision: number;
      generatedAt?: string;
      files: Array<{ fileName: string; sizeBytes: number; sha256: string }>;
    },
  ): Promise<boolean> {
    const root = await this.deps.taskStore.getTaskRootPath();
    const taskDir = path.join(root, task.id);
    const packageDir = path.join(taskDir, 'package');
    const stagingDir = path.resolve(result.stagingDir);
    if (
      path.dirname(stagingDir) !== path.resolve(taskDir) ||
      !/^package-next-/.test(path.basename(stagingDir))
    ) {
      return this.failEvidence(task, 'package', 'PACKAGE_WRITE_FAILED');
    }
    const previous = task.package.evidenceSha256;
    const first = previous === null && task.paths.finalNote === null;
    if (first) {
      const revision = Math.max(1, result.revision, task.package.revision + 1);
      const generatedAt = result.generatedAt ?? nowIso();
      if (!this.swapPackage(taskDir, packageDir, stagingDir)) {
        return this.failEvidence(task, 'package', 'PACKAGE_WRITE_FAILED');
      }
      task.package.revision = revision;
      task.package.generatedAt = generatedAt;
      task.package.evidenceSha256 = result.evidenceSha256;
      this.registerPackageArtifacts(task, result.files);
      task.paths.package = 'package';
      task.result.status = 'awaiting_result';
      task.result.userResultPath = null;
      task.result.validation = null;
      this.setInformationalStage(task, 'manual', 'needs_user', null);
      this.setInformationalStage(task, 'result', 'pending', null);
      return false;
    }
    if (previous === result.evidenceSha256) {
      const verified = await verifyPackage(packageDir, undefined, result.files);
      if (verified.ok) {
        await fs.rm(stagingDir, { recursive: true, force: true });
        findStage(task, 'package').status = 'succeeded';
        return false;
      }
      if (!this.swapPackage(taskDir, packageDir, stagingDir)) {
        return this.failEvidence(task, 'package', 'PACKAGE_WRITE_FAILED');
      }
      this.registerPackageArtifacts(task, result.files);
      task.package.generatedAt = result.generatedAt ?? nowIso();
      task.paths.package = 'package';
      return false;
    }
    const archived = await this.archiveFinalNote(task, taskDir);
    if (!archived) {
      return this.failEvidence(task, 'package', 'PACKAGE_ARCHIVE_FAILED');
    }
    if (!this.swapPackage(taskDir, packageDir, stagingDir)) {
      await this.restoreArchivedFinalNote(task, taskDir);
      return this.failEvidence(task, 'package', 'PACKAGE_WRITE_FAILED');
    }
    task.package.revision = Math.max(
      1,
      result.revision,
      task.package.revision + 1,
    );
    task.package.generatedAt = result.generatedAt ?? nowIso();
    task.package.evidenceSha256 = result.evidenceSha256;
    this.registerPackageArtifacts(task, result.files);
    task.paths.package = 'package';
    task.paths.finalNote = null;
    task.result.status = 'awaiting_result';
    task.result.userResultPath = null;
    task.result.validation = null;
    const info = getEvidenceError('EVIDENCE_VERSION_CHANGED')!;
    this.setInformationalStage(task, 'manual', 'needs_user', info);
    this.setInformationalStage(task, 'result', 'pending', info);
    return false;
  }

  private setInformationalStage(
    task: TaskRecord,
    name: TaskStageName,
    status: 'needs_user' | 'pending',
    info: ReturnType<typeof getEvidenceError>,
  ): void {
    const stage = findStage(task, name);
    stage.status = status;
    stage.code = info?.code ?? null;
    stage.message = info?.message ?? null;
    stage.retryAction = info?.retryAction ?? null;
  }

  private async archiveFinalNote(
    task: TaskRecord,
    taskDir: string,
  ): Promise<boolean> {
    const finalNote = task.paths.finalNote;
    if (!finalNote) {
      return true;
    }
    if (this.deps.archiveNote) {
      const archived = await this.deps.archiveNote(taskDir, finalNote);
      if (archived) {
        task.paths.finalNote = null;
      }
      return archived;
    }
    try {
      const absolute = path.resolve(taskDir, finalNote);
      if (!absolute.startsWith(path.resolve(taskDir) + path.sep)) {
        return false;
      }
      const data = await fs.readFile(absolute);
      const folder = path.join(
        taskDir,
        'archive',
        `${nowIso().replace(/[-:.TZ]/g, '')}-${randomUUID().slice(0, 8)}`,
      );
      const target = path.join(folder, 'final.md');
      await fs.mkdir(folder, { recursive: true });
      await fs.writeFile(target, data, { flag: 'wx' });
      await fs.rm(absolute, { recursive: true });
      task.paths.finalNote = null;
      return true;
    } catch {
      return false;
    }
  }

  private async restoreArchivedFinalNote(
    task: TaskRecord,
    taskDir: string,
  ): Promise<void> {
    const archiveRoot = path.join(taskDir, 'archive');
    try {
      const folders = await fs.readdir(archiveRoot, { withFileTypes: true });
      const newest = folders
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
        .pop();
      if (!newest) {
        return;
      }
      const source = path.join(archiveRoot, newest, 'final.md');
      const target = path.join(taskDir, 'notes', 'final.md');
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.copyFile(source, target);
      await fs.rm(source);
      task.paths.finalNote = 'notes/final.md';
    } catch {
      // Leave paths.finalNote null for task-recovery if restore fails.
    }
  }

  private swapPackage(
    taskDir: string,
    packageDir: string,
    stagingDir: string,
  ): boolean {
    return this.swapPackageWithRename(
      taskDir,
      packageDir,
      stagingDir,
      (from, to) => fsSync.renameSync(from, to),
    );
  }

  private swapPackageWithRename(
    taskDir: string,
    packageDir: string,
    stagingDir: string,
    rename: (from: string, to: string) => void,
  ): boolean {
    const oldDir = path.join(
      taskDir,
      `package-old-${process.pid}-${randomUUID().slice(0, 8)}`,
    );
    let renamed = false;
    const activeRename = this.deps.swapPackage
      ? (from: string, to: string) => {
          if (from === stagingDir) {
            if (
              !this.deps.swapPackage!(taskDir, packageDir, stagingDir, (a, b) =>
                fsSync.renameSync(a, b),
              )
            ) {
              throw new Error('simulated package swap failure');
            }
          }
          rename(from, to);
        }
      : rename;
    try {
      if (fsSync.existsSync(packageDir)) {
        activeRename(packageDir, oldDir);
        renamed = true;
      }
      activeRename(stagingDir, packageDir);
      fsSync.rmSync(oldDir, { recursive: true, force: true });
      return true;
    } catch {
      if (renamed) {
        try {
          activeRename(oldDir, packageDir);
        } catch {
          // Keep oldDir for task-recovery cleanup if rollback fails.
        }
      }
      return false;
    }
  }

  private failEvidence(
    task: TaskRecord,
    stageName: PipelineStageName,
    code: string,
  ): boolean {
    const info = getEvidenceError(code) ?? getDownloadError('WORKER_CRASHED')!;
    const stage = findStage(task, stageName);
    stage.status = 'failed';
    stage.code = info.code;
    stage.message = info.message;
    stage.retryAction = info.retryAction;
    return true;
  }

  private registerPackageArtifacts(
    task: TaskRecord,
    files: Array<{ fileName: string; sizeBytes: number; sha256: string }>,
  ): void {
    for (const artifact of task.artifacts) {
      if (artifact.kind === 'package' && artifact.lifecycle === 'current') {
        artifact.lifecycle = 'superseded';
      }
    }
    for (const file of files) {
      task.artifacts.push({
        path: `package/${file.fileName}`,
        kind: 'package',
        sizeBytes: file.sizeBytes,
        sha256: file.sha256,
        lifecycle: 'current',
      });
    }
  }

  private resetDownstreamStages(task: TaskRecord): void {
    for (const stage of task.stages) {
      if (stage.name === 'subtitle' || stage.name === 'package') {
        stage.status = 'pending';
        stage.code = null;
        stage.message = null;
        stage.retryAction = null;
        stage.startedAt = null;
        stage.finishedAt = null;
      }
    }
    task.subtitle = {
      path: null,
      language: null,
      subtitleType: null,
      cueCount: 0,
      coveredSeconds: 0,
    };
    task.paths.subtitle = null;
    for (const artifact of task.artifacts) {
      if (artifact.kind === 'package' && artifact.lifecycle === 'current') {
        artifact.lifecycle = 'superseded';
      }
    }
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
