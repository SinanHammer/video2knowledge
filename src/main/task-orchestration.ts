import { createHash, randomUUID } from 'node:crypto';
import fsSync, { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  analyzeVideoInput,
  canonicalizeVideoInput,
} from '../pipeline/canonical-url.js';
import {
  acquireTaskLock,
  inspectTaskLock,
  releaseTaskLock,
  removeLockFile,
  type LockSnapshot,
} from './task-lock.js';
import {
  computeEvidenceFingerprint,
  verifyPackage,
} from '../pipeline/evidence-package.js';
import { validateResult } from '../pipeline/result-processor.js';
import {
  PACKAGE_RULES_VERSION,
  getEvidenceError,
  isSubtitleLanguage,
  sha256Hex,
  type StageErrorInfo,
} from '../shared/evidence-contracts.js';
import {
  FINAL_NOTE_HEADER_LINES,
  MAX_RESULT_BYTES,
  buildFinalNote,
  getResultError,
  parseFinalNoteHeader,
  type ResultErrorResult,
  type ValidationSuccess,
} from '../shared/result-contracts.js';
import type { TaskStore } from '../pipeline/task-store.js';
import type {
  CreateTaskResult,
  TaskRecord,
  TaskStage,
  TaskStageName,
  TaskStoreCreateResult,
  TaskVideoMetadata,
} from '../shared/task-schema.js';
import type {
  CanonicalVideoReference,
  CollectionEpisodeTarget,
  MultiPartSelection,
  VideoCollection,
  VideoPartOption,
} from '../shared/task-contracts.js';
import type {
  EvidenceChunk,
  SubtitleCue,
  SubtitleSelection,
} from '../shared/evidence-contracts.js';
import type {
  AppSettings,
  SettingsLoadResult,
} from '../shared/settings-schema.js';
import { isValidTaskId } from '../shared/task-id.js';
import {
  getDownloadError,
  type Bili23JobOutcome,
  type Bili23JobRequest,
  type Bili23WorkerEvent,
  type BiliMetadataPayload,
  type DownloadArtifactManifestEntry,
  type PipelineStageName,
} from '../shared/download-contracts.js';

export interface StageJobControls {
  onCancelReady?: (cancel: () => void) => void;
}

export interface TaskOrchestrationDeps {
  taskStore: TaskStore;
  runJob: (
    request: Bili23JobRequest,
    controls?: StageJobControls,
  ) => Promise<Bili23WorkerEvent>;
  archiveNote?: (taskDir: string, finalNote: string) => Promise<boolean>;
  swapPackage?: (
    taskDir: string,
    packageDir: string,
    stagingDir: string,
    rename: (from: string, to: string) => void,
  ) => boolean;
  onCancelTimeoutMs?: number;
  loadSettings?: () => Promise<SettingsLoadResult>;
  readCommandSetting?: (settings: AppSettings) => string;
  asrClient?: {
    probeEnvironment(settings: {
      asrPythonPath?: string;
      asrModel?: string;
      asrLanguage?: string;
    }): Promise<
      { ok: true; pythonPath: string } | { ok: false; error: StageErrorInfo }
    >;
    scriptPath?: string | undefined;
  };
}

export type OrchestrationResult =
  { ok: true; task: TaskRecord } | { ok: false; code: string; message: string };

export type BatchCreatePartOutcome =
  | {
      episodeNumber: number;
      status: 'created' | 'reused';
      task: TaskRecord;
    }
  | {
      episodeNumber: number;
      status: 'failed';
      code: string;
      message: string;
    };

export type BatchCreatePartsOutcome =
  | { ok: true; results: BatchCreatePartOutcome[] }
  | { ok: false; code: string; message: string };

export type BatchCreateCollectionEpisodeOutcome =
  | {
      bvid: string;
      page: number;
      status: 'created' | 'reused';
      task: TaskRecord;
    }
  | {
      bvid: string;
      page: number;
      status: 'failed';
      code: string;
      message: string;
    };

export type BatchCreateCollectionEpisodesOutcome =
  | { ok: true; results: BatchCreateCollectionEpisodeOutcome[] }
  | { ok: false; code: string; message: string };

interface BatchCreateTarget {
  bvid: string;
  episodeNumber: number;
  canonicalUrl: string;
}

type BatchCreateTargetOutcome =
  | {
      target: BatchCreateTarget;
      status: 'created' | 'reused';
      task: TaskRecord;
    }
  | {
      target: BatchCreateTarget;
      status: 'failed';
      code: string;
      message: string;
    };

export type TaskDeleteResult =
  { ok: true } | { ok: false; code: string; message: string };

interface MetadataQueueItem {
  taskId: string;
  kind: 'background' | 'manual';
  waiters: Array<(result: OrchestrationResult) => void>;
}

export type ResultOperationResult =
  | ({ ok: true; task: TaskRecord; userResultText: string } & (
      { validation?: undefined } | { validation: ValidationSuccess }
    ))
  | { ok: false; code: string; message: string };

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
const ASR_RETRYABLE_SUBTITLE_CODES: ReadonlySet<string> = new Set([
  'SUBTITLE_NO_TRACKS',
  'SUBTITLE_NO_AVAILABLE',
  'ASR_ENV_MISSING',
  'ASR_FAILED',
  'ASR_TIMEOUT',
  'ASR_VIDEO_MISSING',
  'SUBTITLE_INVALID_FORMAT',
]);
const ATTEMPT_PATH_PATTERN = /^source\/attempt-(\d+)\//;
const SHORT_LINK_PATTERN = /^https:\/\/b23\.tv\//i;
const BVID_PATTERN = /^BV[0-9A-Za-z]+$/;
const USER_RESULT_PATH = 'result/user-result.md';
const FINAL_NOTE_PATH = 'notes/final.md';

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

function createErrorResult(code: string): {
  ok: false;
  code: string;
  message: string;
} {
  const info = getDownloadError(code) ?? getEvidenceError(code);
  if (!info) {
    return { ok: false, code, message: '未知错误。' };
  }
  return { ok: false, code: info.code, message: info.message };
}

function createUnavailableAsrClient(): NonNullable<
  TaskOrchestrationDeps['asrClient']
> {
  return {
    scriptPath: undefined,
    probeEnvironment: async () => ({
      ok: false,
      error: getEvidenceError('ASR_ENV_MISSING')!,
    }),
  };
}

function nonEmptySetting(value: string | undefined, fallback: string): string {
  return typeof value === 'string' && value.trim() !== ''
    ? value.trim()
    : fallback;
}

function errorResult(code: string): OrchestrationResult {
  return createErrorResult(code);
}

function resultError(code: string): ResultErrorResult {
  const info = getResultError(code) ?? getDownloadError(code);
  return { ok: false, code, message: info?.message ?? '未知错误。' };
}

function invalidTaskIdResult(): {
  ok: false;
  code: string;
  message: string;
} {
  return { ok: false, code: 'INVALID_TASK_ID', message: '任务 ID 无效。' };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRootUnavailableError(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === 'ROOT_UNAVAILABLE';
}

function isSafePositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

type ProbePartsValidation =
  | { ok: true; kind: 'parts'; selection: MultiPartSelection }
  | { ok: true; kind: 'target'; bvid: string; episodeNumber: number }
  | { ok: false };

function parseProbePartsOutcome(
  outcome: Bili23JobOutcome,
  expectedBvid: string | null,
): ProbePartsValidation {
  if (outcome.kind !== 'probe-parts') {
    return { ok: false };
  }
  const bvid: unknown = outcome.bvid;
  if (typeof bvid !== 'string' || !BVID_PATTERN.test(bvid)) {
    return { ok: false };
  }
  if (expectedBvid !== null && bvid !== expectedBvid) {
    return { ok: false };
  }
  if (outcome.mode === 'parts') {
    const videoTitle: unknown = outcome.videoTitle;
    if (typeof videoTitle !== 'string' || videoTitle.trim().length === 0) {
      return { ok: false };
    }
    const rawPages: unknown = outcome.pages;
    if (!Array.isArray(rawPages) || rawPages.length === 0) {
      return { ok: false };
    }
    const pages: VideoPartOption[] = [];
    let previous = 0;
    for (const rawPage of rawPages) {
      if (!isRecord(rawPage)) {
        return { ok: false };
      }
      const episodeNumber = rawPage.episodeNumber;
      const title = rawPage.title;
      const durationSeconds = rawPage.durationSeconds;
      if (
        !isSafePositiveInteger(episodeNumber) ||
        episodeNumber <= previous ||
        typeof title !== 'string' ||
        title.trim().length === 0 ||
        typeof durationSeconds !== 'number' ||
        !Number.isFinite(durationSeconds) ||
        durationSeconds <= 0
      ) {
        return { ok: false };
      }
      previous = episodeNumber;
      pages.push({
        episodeNumber,
        title,
        durationSeconds,
      });
    }
    return {
      ok: true,
      kind: 'parts',
      selection: { bvid, videoTitle, pages },
    };
  }
  if (outcome.mode === 'single' || outcome.mode === 'explicit') {
    const episodeNumber: unknown = outcome.episodeNumber;
    if (!isSafePositiveInteger(episodeNumber)) {
      return { ok: false };
    }
    return {
      ok: true,
      kind: 'target',
      bvid,
      episodeNumber,
    };
  }
  return { ok: false };
}

function normalizeDisplayName(
  value: unknown,
): { ok: true; value: string } | { ok: false } {
  if (typeof value !== 'string') {
    return { ok: false };
  }
  const normalized = value.trim().replace(/\s+/gu, ' ');
  if ([...normalized].length > 200) {
    return { ok: false };
  }
  return { ok: true, value: normalized };
}

function isValidMetadataPages(value: unknown): value is VideoPartOption[] {
  if (!Array.isArray(value) || value.length === 0) {
    return false;
  }
  let previous = 0;
  for (const rawPage of value) {
    if (!isRecord(rawPage)) {
      return false;
    }
    const episodeNumber = rawPage.episodeNumber;
    const title = rawPage.title;
    const durationSeconds = rawPage.durationSeconds;
    if (
      !isSafePositiveInteger(episodeNumber) ||
      episodeNumber <= previous ||
      typeof title !== 'string' ||
      title.trim().length === 0 ||
      typeof durationSeconds !== 'number' ||
      !Number.isFinite(durationSeconds) ||
      durationSeconds <= 0
    ) {
      return false;
    }
    previous = episodeNumber;
  }
  return true;
}

function cloneMetadataPages(pages: VideoPartOption[]): VideoPartOption[] {
  return pages.map((page) => ({ ...page }));
}

function isValidVideoCollection(value: unknown): value is VideoCollection {
  if (!isRecord(value)) {
    return false;
  }
  if (!isSafePositiveInteger(value.id)) {
    return false;
  }
  if (typeof value.title !== 'string' || value.title.trim().length === 0) {
    return false;
  }
  if (!Array.isArray(value.sections) || value.sections.length === 0) {
    return false;
  }
  for (const section of value.sections) {
    if (!isRecord(section)) {
      return false;
    }
    if (
      typeof section.title !== 'string' ||
      section.title.trim().length === 0
    ) {
      return false;
    }
    if (!Array.isArray(section.episodes) || section.episodes.length === 0) {
      return false;
    }
    for (const episode of section.episodes) {
      if (!isRecord(episode)) {
        return false;
      }
      if (
        typeof episode.bvid !== 'string' ||
        !BVID_PATTERN.test(episode.bvid) ||
        !isSafePositiveInteger(episode.page) ||
        typeof episode.title !== 'string' ||
        episode.title.trim().length === 0 ||
        typeof episode.durationSeconds !== 'number' ||
        !Number.isFinite(episode.durationSeconds) ||
        episode.durationSeconds <= 0
      ) {
        return false;
      }
    }
  }
  return true;
}

function cloneVideoCollection(collection: VideoCollection): VideoCollection {
  return {
    id: collection.id,
    title: collection.title,
    sections: collection.sections.map((section) => ({
      title: section.title,
      episodes: section.episodes.map((episode) => ({ ...episode })),
    })),
  };
}

function isMetadataPayload(value: unknown): value is BiliMetadataPayload {
  if (!isRecord(value)) {
    return false;
  }
  if (
    typeof value.title !== 'string' ||
    typeof value.mainCategory !== 'string'
  ) {
    return false;
  }
  if (
    !(value.subCategory === null || typeof value.subCategory === 'string') ||
    !Array.isArray(value.tags) ||
    !value.tags.every((tag) => typeof tag === 'string') ||
    !(value.uploader === null || typeof value.uploader === 'string') ||
    !(value.publishedAt === null || typeof value.publishedAt === 'string') ||
    !(value.description === null || typeof value.description === 'string') ||
    !isValidMetadataPages(value.pages) ||
    !(value.collection === null || isValidVideoCollection(value.collection))
  ) {
    return false;
  }
  for (const numeric of [
    value.tid,
    value.tidV2,
    value.durationSeconds,
  ] as unknown[]) {
    if (numeric !== null && typeof numeric !== 'number') {
      return false;
    }
  }
  if (value.stats !== null) {
    if (
      !isRecord(value.stats) ||
      typeof value.stats.views !== 'number' ||
      typeof value.stats.likes !== 'number' ||
      typeof value.stats.danmaku !== 'number'
    ) {
      return false;
    }
  }
  return true;
}

function buildSuccessMetadata(
  payload: BiliMetadataPayload,
  now: string,
): TaskVideoMetadata {
  return {
    status: 'ok',
    fetchedAt: now,
    lastAttemptAt: now,
    errorCode: null,
    tid: payload.tid,
    tidV2: payload.tidV2,
    mainCategory: payload.mainCategory,
    subCategory: payload.subCategory,
    tags: [...payload.tags],
    uploader: payload.uploader,
    publishedAt: payload.publishedAt,
    durationSeconds: payload.durationSeconds,
    stats: payload.stats ? { ...payload.stats } : null,
    description: payload.description,
    pages: cloneMetadataPages(payload.pages),
    collection: payload.collection
      ? cloneVideoCollection(payload.collection)
      : null,
  };
}

function buildFailedMetadata(
  previous: TaskVideoMetadata | undefined,
  now: string,
): TaskVideoMetadata {
  if (previous) {
    const failed: TaskVideoMetadata = {
      ...previous,
      tags: [...previous.tags],
      stats: previous.stats ? { ...previous.stats } : null,
      ...(previous.pages ? { pages: cloneMetadataPages(previous.pages) } : {}),
      status: 'failed',
      lastAttemptAt: now,
      errorCode: 'METADATA_FETCH_FAILED',
    };
    if (previous.collection === undefined) {
      delete failed.collection;
    } else {
      failed.collection = previous.collection
        ? cloneVideoCollection(previous.collection)
        : null;
    }
    return failed;
  }
  return {
    status: 'failed',
    fetchedAt: null,
    lastAttemptAt: now,
    errorCode: 'METADATA_FETCH_FAILED',
    tid: null,
    tidV2: null,
    mainCategory: '未分类',
    subCategory: null,
    tags: [],
    uploader: null,
    publishedAt: null,
    durationSeconds: null,
    stats: null,
    description: null,
  };
}

function clearStageError(stage: TaskStage): void {
  stage.code = null;
  stage.message = null;
  stage.retryAction = null;
}

function applyStageError(stage: TaskStage, code: string): void {
  const info =
    getResultError(code) ?? getEvidenceError(code) ?? getDownloadError(code);
  stage.code = code;
  stage.message = info?.message ?? '未知错误。';
  stage.retryAction = info?.retryAction ?? '检查任务状态后重试。';
  stage.finishedAt = nowIso();
}

function sha256Of(data: string | Buffer): string {
  return sha256Hex(data);
}

async function atomicWriteText(target: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(target), { recursive: true });
  const temp = `${target}.tmp-${process.pid}-${randomUUID().slice(0, 8)}`;
  await fs.writeFile(temp, content, { encoding: 'utf8', flag: 'wx' });
  await fs.rename(temp, target);
}

async function readOptionalText(
  target: string,
  maxBytes: number,
): Promise<string | null> {
  try {
    const data = await fs.readFile(target);
    if (data.length > maxBytes) {
      return null;
    }
    return data.toString('utf8');
  } catch {
    return null;
  }
}

async function readStaleFinalNoteHeader(
  target: string,
  currentRevision: number,
  currentSha: string,
): Promise<'missing' | 'stale' | 'ok'> {
  try {
    const data = await fs.readFile(target);
    // Only the first fixed header lines are needed for version checking.
    const head = data
      .subarray(0, Math.min(data.length, MAX_RESULT_BYTES))
      .toString('utf8');
    const header = parseFinalNoteHeader(
      head.split(/\r\n|\r|\n/, FINAL_NOTE_HEADER_LINES).join('\n'),
    );
    if (
      header &&
      (header.packageRevision !== currentRevision ||
        header.evidenceSha256 !== currentSha)
    ) {
      return 'stale';
    }
    return 'ok';
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return 'missing';
    }
    return 'ok';
  }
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
  private readonly activeLocks = new Map<string, LockSnapshot>();
  private readonly activeRuns = new Map<
    string,
    {
      stage: PipelineStageName;
      attempt: number;
      attemptId: string;
      cancel: (() => void) | null;
      cancelled: boolean;
      settled: Promise<void>;
      resolveSettled: () => void;
    }
  >();
  private readonly applyOutcomeChains = new Map<string, Promise<void>>();
  private chainTaskId: string | null = null;
  private readonly metadataQueue: MetadataQueueItem[] = [];
  private metadataRunning = false;
  private metadataDrainPromise: Promise<void> | null = null;
  private readonly metadataInFlight = new Map<
    string,
    Promise<OrchestrationResult>
  >();
  private readonly metadataAttemptedIds = new Set<string>();
  private readonly asrClient: NonNullable<TaskOrchestrationDeps['asrClient']>;

  constructor(deps: TaskOrchestrationDeps) {
    this.deps = deps;
    this.asrClient = deps.asrClient ?? createUnavailableAsrClient();
  }

  private taskDir(taskId: string): Promise<string> {
    return this.deps.taskStore
      .getTaskRootPath()
      .then((root) => path.join(root, taskId));
  }

  private async normalizeOrphanLock(
    task: TaskRecord,
  ): Promise<{ normalized: boolean; occupied: boolean }> {
    if (task.stages.some((stage) => stage.status === 'running')) {
      // A running stage held by this very orchestration is an active run.
      const active = this.activeRuns.get(task.id);
      if (active) {
        return { normalized: false, occupied: true };
      }
    }
    const dir = await this.taskDir(task.id);
    const inspected = await inspectTaskLock(dir, task.id, this.activeLocks);
    if (inspected.state === 'occupied') {
      return { normalized: false, occupied: true };
    }
    if (inspected.state === 'missing') {
      const hasRunning = task.stages.some(
        (stage) => stage.status === 'running',
      );
      if (!hasRunning) {
        return { normalized: false, occupied: false };
      }
      this.markStagesInterrupted(task);
      task.updatedAt = nowIso();
      await this.deps.taskStore.updateTask(task);
      return { normalized: true, occupied: false };
    }
    // orphan or corrupt: normalize running stages first, then delete the lock.
    const hasRunning = task.stages.some((stage) => stage.status === 'running');
    if (hasRunning) {
      this.markStagesInterrupted(task);
      task.updatedAt = nowIso();
      await this.deps.taskStore.updateTask(task);
    }
    await removeLockFile(dir);
    return { normalized: true, occupied: false };
  }

  private markStagesInterrupted(task: TaskRecord): void {
    const info = getDownloadError('INTERRUPTED');
    if (!info) {
      return;
    }
    for (const stage of task.stages) {
      if (stage.status !== 'running') {
        continue;
      }
      stage.status = 'failed';
      stage.code = info.code;
      stage.message = info.message;
      stage.retryAction = info.retryAction;
      stage.finishedAt = nowIso();
    }
  }

  private async isAutoDeleteFieldEnabled(
    field:
      | 'autoDeleteVideo'
      | 'autoDeleteSubtitles'
      | 'autoDeletePackage'
      | 'autoDeleteFinalNote',
  ): Promise<boolean> {
    if (!this.deps.loadSettings) {
      return false;
    }
    try {
      const load = await this.deps.loadSettings();
      return load.ok && load.value[field] === true;
    } catch {
      return false;
    }
  }

  private async isAutoDeleteVideoEnabled(): Promise<boolean> {
    return this.isAutoDeleteFieldEnabled('autoDeleteVideo');
  }

  private async isAutoDeleteSubtitlesEnabled(): Promise<boolean> {
    return this.isAutoDeleteFieldEnabled('autoDeleteSubtitles');
  }

  private async isAutoDeletePackageEnabled(): Promise<boolean> {
    return this.isAutoDeleteFieldEnabled('autoDeletePackage');
  }

  private async isAutoDeleteFinalNoteEnabled(): Promise<boolean> {
    return this.isAutoDeleteFieldEnabled('autoDeleteFinalNote');
  }

  private async acquireStageLock(
    task: TaskRecord,
    stageName: PipelineStageName,
    attempt: number,
  ): Promise<LockSnapshot | 'STAGE_BUSY' | 'LOCK_WRITE_FAILED'> {
    const dir = await this.taskDir(task.id);
    const entry = {
      schemaVersion: 1 as const,
      taskId: task.id,
      ownerPid: process.pid,
      stage: stageName,
      attemptId: attemptDirName(attempt),
      startedAt: nowIso(),
    };
    const acquired = await acquireTaskLock(dir, entry, this.activeLocks);
    if (acquired === 'occupied') {
      return 'STAGE_BUSY';
    }
    if (acquired === 'LOCK_WRITE_FAILED') {
      return 'LOCK_WRITE_FAILED';
    }
    this.activeLocks.set(task.id, acquired);
    return acquired;
  }

  private async releaseStageLock(taskId: string): Promise<void> {
    const snapshot = this.activeLocks.get(taskId);
    if (!snapshot) {
      return;
    }
    this.activeLocks.delete(taskId);
    try {
      const dir = await this.taskDir(taskId);
      await releaseTaskLock(dir, snapshot);
    } catch {
      // Lock cleanup is best effort; the next startup normalization removes
      // an orphan lock whose owner process is no longer alive.
    }
  }

  private registerActiveRun(
    taskId: string,
    stage: PipelineStageName,
    attempt: number,
  ): void {
    let resolveSettled: () => void = () => {};
    const settled = new Promise<void>((resolve) => {
      resolveSettled = resolve;
    });
    this.activeRuns.set(taskId, {
      stage,
      attempt,
      attemptId: attemptDirName(attempt),
      cancel: null,
      cancelled: false,
      settled,
      resolveSettled,
    });
  }

  private finishActiveRun(taskId: string): void {
    const run = this.activeRuns.get(taskId);
    if (!run) {
      return;
    }
    this.activeRuns.delete(taskId);
    run.resolveSettled();
  }

  private async isRootUnavailable(): Promise<boolean> {
    try {
      await this.deps.taskStore.listTasks();
      return false;
    } catch (error) {
      if ((error as { code?: string }).code === 'ROOT_UNAVAILABLE') {
        return true;
      }
      throw error;
    }
  }

  private async taskOrRootUnavailable(
    taskId: string,
  ): Promise<
    | { kind: 'found'; task: TaskRecord }
    | { kind: 'not-found' }
    | { kind: 'root-unavailable' }
  > {
    let task: TaskRecord | undefined;
    try {
      task = await this.deps.taskStore.getTask(taskId);
    } catch {
      task = undefined;
    }
    if (task) {
      return { kind: 'found', task };
    }
    if (await this.isRootUnavailable()) {
      return { kind: 'root-unavailable' };
    }
    return { kind: 'not-found' };
  }

  async cancelStage(taskId: string): Promise<OrchestrationResult> {
    // Cancellation targets the stage currently held in this process, so it
    // must not take the orchestration lane (the running chain owns it) and
    // must not depend on the task root being readable (R1).
    const run = this.activeRuns.get(taskId);
    if (run && !run.cancelled) {
      // A live run owned by this orchestration is cancellable; its own
      // task.lock is tracked in activeLocks, not "occupied".
      run.cancelled = true;
      // Trigger the registered cancel callback if the job has already exposed it.
      try {
        run.cancel?.();
      } catch {
        // The timeout path still settles the job.
      }
      const timeoutMs = this.deps.onCancelTimeoutMs ?? 3000;
      let timer: ReturnType<typeof setTimeout> | null = null;
      await Promise.race([
        run.settled,
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, timeoutMs);
        }),
      ]);
      if (timer) {
        clearTimeout(timer);
      }
      let task: TaskRecord | undefined;
      try {
        task = await this.deps.taskStore.getTask(taskId);
      } catch {
        task = undefined;
      }
      if (task) {
        return { ok: true, task };
      }
      if (await this.isRootUnavailable()) {
        const info = getDownloadError('ROOT_UNAVAILABLE')!;
        return { ok: false, code: info.code, message: info.message };
      }
      return errorResult('TASK_NOT_FOUND');
    }
    // No live run in this process: an occupied task.lock owned by another
    // process refuses cancellation with STAGE_BUSY (D4); otherwise normalize
    // an orphan lock / residual running stage before STAGE_NOT_RUNNING (D3).
    const resolved = await this.taskOrRootUnavailable(taskId);
    if (resolved.kind === 'root-unavailable') {
      const info = getDownloadError('ROOT_UNAVAILABLE')!;
      return { ok: false, code: info.code, message: info.message };
    }
    if (resolved.kind === 'not-found') {
      return errorResult('TASK_NOT_FOUND');
    }
    const acquired = this.acquireLane();
    if (!acquired) {
      return errorResult('STAGE_BUSY');
    }
    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        this.releaseLane();
      }
    };
    try {
      const normalized = await this.normalizeOrphanLock(resolved.task);
      if (normalized.occupied) {
        return errorResult('STAGE_BUSY');
      }
      return errorResult('STAGE_NOT_RUNNING');
    } finally {
      release();
    }
  }

  /**
   * Resolves the current attempt's video path and absolute file path.
   * Returns null if paths.video is invalid or not in current attempt directory.
   */
  private resolveCurrentAttemptVideo(
    task: TaskRecord,
    taskDir: string,
  ): { videoPath: string; absolute: string } | null {
    const currentDir = resolveSourceAttemptDir(task);
    const videoPath = task.paths.video;
    if (
      typeof videoPath !== 'string' ||
      !videoPath.startsWith(`source/${currentDir}/`) ||
      videoPath.split('/').includes('..')
    ) {
      return null;
    }
    const absolute = path.join(taskDir, ...videoPath.split('/'));
    const resolvedDir = path.resolve(taskDir);
    const resolvedFile = path.resolve(absolute);
    if (!resolvedFile.startsWith(resolvedDir + path.sep)) {
      return null;
    }
    return { videoPath, absolute };
  }

  /**
   * Deletes the current attempt's video file and updates the task record in memory.
   * Does NOT call updateTask. Returns 'deleted' on success, 'invalid' if path invalid,
   * 'failed' if file deletion throws.
   */
  private async removeCurrentAttemptVideo(
    task: TaskRecord,
    taskDir: string,
  ): Promise<'deleted' | 'invalid' | 'failed'> {
    const resolved = this.resolveCurrentAttemptVideo(task, taskDir);
    if (!resolved) {
      return 'invalid';
    }
    try {
      await fs.rm(resolved.absolute, { force: true });
    } catch {
      return 'failed';
    }
    task.paths.video = null;
    for (const artifact of task.artifacts) {
      if (
        artifact.kind === 'video' &&
        artifact.path === resolved.videoPath &&
        artifact.lifecycle === 'current'
      ) {
        artifact.lifecycle = 'deleted';
      }
    }
    task.updatedAt = nowIso();
    return 'deleted';
  }

  /**
   * Resolves a task-relative path to an absolute path inside the task
   * directory. Returns null on traversal attempts ('..') or escapes outside
   * the task directory.
   */
  private resolveTaskRelativeFile(
    taskDir: string,
    relativePath: string,
  ): string | null {
    if (relativePath === '' || relativePath.split('/').includes('..')) {
      return null;
    }
    const absolute = path.join(taskDir, ...relativePath.split('/'));
    const resolvedDir = path.resolve(taskDir);
    const resolvedFile = path.resolve(absolute);
    if (!resolvedFile.startsWith(resolvedDir + path.sep)) {
      return null;
    }
    return absolute;
  }

  /**
   * Deletes the current attempt's subtitle file and updates the task record
   * in memory. Mirrors removeCurrentAttemptVideo: best-effort, does NOT call
   * updateTask.
   */
  private async removeCurrentAttemptSubtitles(
    task: TaskRecord,
    taskDir: string,
  ): Promise<'deleted' | 'invalid' | 'failed'> {
    const candidates = new Set<string>();
    if (typeof task.paths.subtitle === 'string' && task.paths.subtitle !== '') {
      candidates.add(task.paths.subtitle);
    }
    for (const artifact of task.artifacts) {
      if (artifact.kind === 'subtitle' && artifact.lifecycle === 'current') {
        candidates.add(artifact.path);
      }
    }
    if (candidates.size === 0) {
      return 'invalid';
    }
    try {
      for (const relative of candidates) {
        const absolute = this.resolveTaskRelativeFile(taskDir, relative);
        if (absolute) {
          await fs.rm(absolute, { force: true });
        }
      }
    } catch {
      return 'failed';
    }
    task.paths.subtitle = null;
    task.subtitle = {
      path: null,
      language: null,
      subtitleType: null,
      cueCount: 0,
      coveredSeconds: 0,
    };
    for (const artifact of task.artifacts) {
      if (artifact.kind === 'subtitle' && artifact.lifecycle === 'current') {
        artifact.lifecycle = 'deleted';
      }
    }
    task.updatedAt = nowIso();
    return 'deleted';
  }

  /**
   * Deletes the current task's package directory and updates the task record
   * in memory. Mirrors removeCurrentAttemptVideo: best-effort, does NOT call
   * updateTask.
   */
  private async removeCurrentAttemptPackage(
    task: TaskRecord,
    taskDir: string,
  ): Promise<'deleted' | 'invalid' | 'failed'> {
    const packagePath =
      typeof task.paths.package === 'string' && task.paths.package !== ''
        ? task.paths.package
        : 'package';
    if (packagePath !== 'package' && !packagePath.startsWith('package/')) {
      return 'invalid';
    }
    const absolute = this.resolveTaskRelativeFile(taskDir, packagePath);
    if (!absolute) {
      return 'invalid';
    }
    try {
      await fs.rm(absolute, { force: true, recursive: true });
    } catch {
      return 'failed';
    }
    task.paths.package = null;
    task.package = {
      revision: task.package.revision,
      evidenceSha256: null,
      generatedAt: null,
    };
    for (const artifact of task.artifacts) {
      if (artifact.kind === 'package' && artifact.lifecycle === 'current') {
        artifact.lifecycle = 'deleted';
      }
    }
    task.updatedAt = nowIso();
    return 'deleted';
  }

  /**
   * Deletes the task's auto-generated final note (notes/final.md) and updates
   * the task record in memory. The user draft (result/user-result.md) is never
   * touched. Mirrors removeCurrentAttemptVideo: best-effort, does NOT call
   * updateTask.
   */
  private async removeCurrentAttemptFinalNote(
    task: TaskRecord,
    taskDir: string,
  ): Promise<'deleted' | 'invalid' | 'failed'> {
    const notePath = task.paths.finalNote;
    if (typeof notePath !== 'string' || notePath === '') {
      return 'invalid';
    }
    const absolute = this.resolveTaskRelativeFile(taskDir, notePath);
    if (!absolute) {
      return 'invalid';
    }
    try {
      await fs.rm(absolute, { force: true });
    } catch {
      return 'failed';
    }
    task.paths.finalNote = null;
    for (const artifact of task.artifacts) {
      if (artifact.kind === 'final-note' && artifact.lifecycle === 'current') {
        artifact.lifecycle = 'deleted';
      }
    }
    task.updatedAt = nowIso();
    return 'deleted';
  }

  /**
   * Cleans up old material attempt directories and their artifact records.
   * Called after a successful material attempt, before updateTask.
   * Removes all source/attempt-* directories except the current one,
   * and removes artifact records pointing to those deleted directories.
   */
  private async cleanupOldMaterialAttempts(
    task: TaskRecord,
    currentDir: string,
  ): Promise<void> {
    const taskDir = await this.taskDir(task.id);
    const sourceDir = path.join(taskDir, 'source');

    // Collect attempt directory names from artifact records
    const artifactAttemptDirs = new Set<string>();
    const ATTEMPT_ARTIFACT_PATTERN = /^source\/(attempt-\d+)(?:\/|$)/;
    for (const artifact of task.artifacts) {
      const matched = ATTEMPT_ARTIFACT_PATTERN.exec(artifact.path);
      if (matched) {
        artifactAttemptDirs.add(matched[1]!);
      }
    }

    // Collect attempt directory names from disk
    const diskAttemptDirs = new Set<string>();
    try {
      const entries = await fs.readdir(sourceDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory() && /^attempt-\d+$/.test(entry.name)) {
          diskAttemptDirs.add(entry.name);
        }
      }
    } catch {
      // Source directory might not exist yet; ignore
    }

    // Combine and exclude current attempt
    const allOldAttemptDirs = new Set<string>();
    for (const dir of artifactAttemptDirs) {
      if (dir !== currentDir) {
        allOldAttemptDirs.add(dir);
      }
    }
    for (const dir of diskAttemptDirs) {
      if (dir !== currentDir) {
        allOldAttemptDirs.add(dir);
      }
    }

    // Delete each old attempt directory
    const removedDirs = new Set<string>();
    for (const dir of allOldAttemptDirs) {
      const absolute = path.join(sourceDir, dir);
      const resolvedSourceDir = path.resolve(sourceDir);
      const resolvedTarget = path.resolve(absolute);
      if (!resolvedTarget.startsWith(resolvedSourceDir + path.sep)) {
        continue; // Safety check
      }
      try {
        await fs.rm(absolute, { recursive: true, force: true });
        removedDirs.add(dir);
      } catch {
        // Deletion failed (permission, in-use, etc.); retain directory and its records
      }
    }

    // Remove artifact records for removed directories
    if (removedDirs.size > 0) {
      task.artifacts = task.artifacts.filter((artifact) => {
        const matched = ATTEMPT_ARTIFACT_PATTERN.exec(artifact.path);
        if (matched) {
          const attemptDir = matched[1]!;
          return attemptDir === currentDir || !removedDirs.has(attemptDir);
        }
        return true; // Keep non-attempt artifacts
      });
    }
  }

  async deleteVideo(taskId: string): Promise<OrchestrationResult> {
    const acquired = this.acquireLane();
    if (!acquired) {
      return errorResult('STAGE_BUSY');
    }
    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        this.releaseLane();
      }
    };
    try {
      const resolved = await this.taskOrRootUnavailable(taskId);
      if (resolved.kind === 'root-unavailable') {
        const info = getDownloadError('ROOT_UNAVAILABLE')!;
        return { ok: false, code: info.code, message: info.message };
      }
      if (resolved.kind === 'not-found') {
        return errorResult('TASK_NOT_FOUND');
      }
      const task = resolved.task;
      // D5: normalize an orphan lock first; an occupied lock or any residual
      // running stage means the task is busy.
      const normalized = await this.normalizeOrphanLock(task);
      if (normalized.occupied) {
        return errorResult('STAGE_BUSY');
      }
      // R5: always use the freshly read record after normalization so a
      // stale task object never overwrites concurrent changes; a normalized
      // residual running stage is already set to failed/INTERRUPTED.
      let fresh = task;
      try {
        fresh = (await this.deps.taskStore.getTask(taskId)) ?? task;
      } catch {
        fresh = task;
      }
      if (findStage(fresh, 'material').status !== 'succeeded') {
        return errorResult('MATERIAL_NOT_READY');
      }
      const dir = await this.taskDir(taskId);
      const result = await this.removeCurrentAttemptVideo(fresh, dir);
      if (result === 'invalid') {
        return errorResult('DELETE_FAILED');
      }
      if (result === 'failed') {
        return errorResult('DELETE_FAILED');
      }
      fresh.updatedAt = nowIso();
      await this.deps.taskStore.updateTask(fresh);
      return { ok: true, task: fresh };
    } finally {
      release();
    }
  }

  async deleteTask(taskId: string): Promise<TaskDeleteResult> {
    if (!isValidTaskId(taskId)) {
      return invalidTaskIdResult();
    }
    if (!this.acquireLane()) {
      return errorResult('STAGE_BUSY');
    }
    try {
      const resolved = await this.taskOrRootUnavailable(taskId);
      if (resolved.kind === 'root-unavailable') {
        return errorResult('ROOT_UNAVAILABLE');
      }
      if (resolved.kind === 'not-found' || resolved.task.id !== taskId) {
        return errorResult('TASK_NOT_FOUND');
      }
      const normalized = await this.normalizeOrphanLock(resolved.task);
      if (normalized.occupied || this.activeRuns.has(taskId)) {
        return errorResult('STAGE_BUSY');
      }
      let fresh: TaskRecord | undefined;
      try {
        fresh = await this.deps.taskStore.getTask(taskId);
      } catch {
        fresh = undefined;
      }
      if (!fresh || fresh.id !== taskId) {
        if (await this.isRootUnavailable()) {
          return errorResult('ROOT_UNAVAILABLE');
        }
        return errorResult('TASK_NOT_FOUND');
      }
      if (fresh.stages.some((stage) => stage.status === 'running')) {
        return errorResult('STAGE_BUSY');
      }
      let deleted;
      try {
        deleted = await this.deps.taskStore.deleteTaskDirectory(taskId);
      } catch (error) {
        if (isRootUnavailableError(error)) {
          return errorResult('ROOT_UNAVAILABLE');
        }
        throw error;
      }
      if (!deleted.ok) {
        if (deleted.code === 'INVALID_TASK_ID') {
          return invalidTaskIdResult();
        }
        if (deleted.code === 'TASK_NOT_FOUND') {
          return errorResult('TASK_NOT_FOUND');
        }
        return errorResult('DELETE_TASK_FAILED');
      }
      return { ok: true };
    } finally {
      this.releaseLane();
    }
  }

  async renameTask(
    taskId: string,
    displayName: unknown,
  ): Promise<OrchestrationResult> {
    if (!isValidTaskId(taskId)) {
      return invalidTaskIdResult();
    }
    const normalized = normalizeDisplayName(displayName);
    if (!normalized.ok) {
      return errorResult('INVALID_DISPLAY_NAME');
    }
    const resolved = await this.taskOrRootUnavailable(taskId);
    if (resolved.kind === 'root-unavailable') {
      return errorResult('ROOT_UNAVAILABLE');
    }
    if (resolved.kind === 'not-found' || resolved.task.id !== taskId) {
      return errorResult('TASK_NOT_FOUND');
    }
    try {
      const updated = await this.deps.taskStore.patchTask(taskId, (task) => {
        if (normalized.value.length === 0) {
          delete task.displayName;
        } else {
          task.displayName = normalized.value;
        }
        task.updatedAt = nowIso();
        return task;
      });
      if (!updated || updated.id !== taskId) {
        return errorResult('TASK_NOT_FOUND');
      }
      return { ok: true, task: structuredClone(updated) };
    } catch (error) {
      if (isRootUnavailableError(error)) {
        return errorResult('ROOT_UNAVAILABLE');
      }
      throw error;
    }
  }

  async refreshMetadata(taskId: string): Promise<OrchestrationResult> {
    if (!isValidTaskId(taskId)) {
      return invalidTaskIdResult();
    }
    const resolved = await this.taskOrRootUnavailable(taskId);
    if (resolved.kind === 'root-unavailable') {
      return errorResult('ROOT_UNAVAILABLE');
    }
    if (resolved.kind === 'not-found' || resolved.task.id !== taskId) {
      return errorResult('TASK_NOT_FOUND');
    }
    this.removePendingBackgroundMetadata(taskId);
    const inFlight = this.metadataInFlight.get(taskId);
    if (inFlight) {
      return inFlight;
    }
    const queued = this.metadataQueue.find((item) => item.taskId === taskId);
    if (queued) {
      return new Promise<OrchestrationResult>((resolve) => {
        queued.waiters.push(resolve);
      });
    }
    return new Promise<OrchestrationResult>((resolve) => {
      this.metadataQueue.unshift({
        taskId,
        kind: 'manual',
        waiters: [resolve],
      });
      this.startMetadataDrain();
    });
  }

  scheduleMetadataBackfill(
    summaries: ReadonlyArray<{ id: string; metadata?: unknown }>,
  ): void {
    for (const summary of summaries) {
      if (summary.metadata !== undefined) {
        continue;
      }
      if (!isValidTaskId(summary.id)) {
        continue;
      }
      if (this.isTaskChainActive(summary.id)) {
        continue;
      }
      this.enqueueBackgroundMetadata(summary.id);
    }
  }

  private isTaskChainActive(taskId: string): boolean {
    return (
      this.activeRuns.has(taskId) ||
      this.chainTaskId === taskId ||
      this.pendingChains.some((pending) => pending.taskId === taskId)
    );
  }

  private removePendingBackgroundMetadata(taskId: string): void {
    for (let index = this.metadataQueue.length - 1; index >= 0; index -= 1) {
      const item = this.metadataQueue[index]!;
      if (item.taskId === taskId && item.kind === 'background') {
        this.metadataQueue.splice(index, 1);
      }
    }
  }

  private enqueueBackgroundMetadata(taskId: string): void {
    if (this.metadataAttemptedIds.has(taskId)) {
      return;
    }
    if (this.metadataInFlight.has(taskId)) {
      return;
    }
    if (this.metadataQueue.some((item) => item.taskId === taskId)) {
      return;
    }
    this.metadataQueue.push({ taskId, kind: 'background', waiters: [] });
    this.startMetadataDrain();
  }

  private startMetadataDrain(): void {
    if (this.metadataRunning) {
      return;
    }
    this.metadataRunning = true;
    const run = this.drainMetadataQueue()
      .catch(() => undefined)
      .finally(() => {
        this.metadataRunning = false;
        if (this.metadataQueue.length > 0) {
          this.startMetadataDrain();
        } else {
          this.metadataDrainPromise = null;
        }
      });
    this.metadataDrainPromise = run;
  }

  private async drainMetadataQueue(): Promise<void> {
    while (this.metadataQueue.length > 0) {
      const item = this.metadataQueue.shift()!;
      let resolveInFlight!: (result: OrchestrationResult) => void;
      const inFlightResult = new Promise<OrchestrationResult>((resolve) => {
        resolveInFlight = resolve;
      });
      this.metadataInFlight.set(item.taskId, inFlightResult);
      let result: OrchestrationResult;
      try {
        result = await this.executeMetadataItem(item);
      } catch (error) {
        result = isRootUnavailableError(error)
          ? errorResult('ROOT_UNAVAILABLE')
          : errorResult('METADATA_FETCH_FAILED');
      } finally {
        this.metadataInFlight.delete(item.taskId);
      }
      resolveInFlight(result);
      for (const resolve of item.waiters) {
        resolve(result);
      }
    }
  }

  private async readMetadataTarget(
    taskId: string,
  ): Promise<
    | { kind: 'found'; task: TaskRecord }
    | { kind: 'not-found' }
    | { kind: 'root-unavailable' }
  > {
    let task: TaskRecord | undefined;
    try {
      task = await this.deps.taskStore.getTask(taskId);
    } catch {
      task = undefined;
    }
    if (task && task.id === taskId) {
      return { kind: 'found', task };
    }
    if (await this.isRootUnavailable()) {
      return { kind: 'root-unavailable' };
    }
    return { kind: 'not-found' };
  }

  private async fetchMetadataPayload(
    task: TaskRecord,
  ): Promise<BiliMetadataPayload | null> {
    const job: Bili23JobRequest = {
      jobId: `metadata:${task.id}:${randomUUID().slice(0, 8)}`,
      kind: 'fetch-metadata',
      bvid: task.source.bvid,
    };
    let event: unknown;
    try {
      event = await this.deps.runJob(job);
    } catch {
      return null;
    }
    if (
      !isRecord(event) ||
      event.kind !== 'done' ||
      event.ok !== true ||
      !isRecord(event.outcome) ||
      event.outcome.kind !== 'fetch-metadata'
    ) {
      return null;
    }
    const metadata = event.outcome.metadata;
    return isMetadataPayload(metadata) ? metadata : null;
  }

  private async executeMetadataItem(
    item: MetadataQueueItem,
  ): Promise<OrchestrationResult> {
    const current = await this.readMetadataTarget(item.taskId);
    if (current.kind === 'root-unavailable') {
      return errorResult('ROOT_UNAVAILABLE');
    }
    if (current.kind === 'not-found') {
      return errorResult('TASK_NOT_FOUND');
    }
    const task = current.task;
    if (item.kind === 'background' && task.metadata !== undefined) {
      return { ok: true, task: structuredClone(task) };
    }
    this.metadataAttemptedIds.add(item.taskId);
    const payload = await this.fetchMetadataPayload(task);
    const now = nowIso();
    if (payload) {
      try {
        const updated = await this.deps.taskStore.patchTask(
          item.taskId,
          (currentTask) => {
            currentTask.metadata = buildSuccessMetadata(payload, now);
            if (
              payload.pages.length === 1 &&
              currentTask.source.title.trim().length === 0 &&
              payload.title.trim().length > 0
            ) {
              currentTask.source.title = payload.title;
            }
            currentTask.updatedAt = now;
            return currentTask;
          },
        );
        if (!updated || updated.id !== item.taskId) {
          return errorResult('TASK_NOT_FOUND');
        }
        return { ok: true, task: structuredClone(updated) };
      } catch (error) {
        if (isRootUnavailableError(error)) {
          return errorResult('ROOT_UNAVAILABLE');
        }
        return errorResult('METADATA_FETCH_FAILED');
      }
    }
    try {
      const updated = await this.deps.taskStore.patchTask(
        item.taskId,
        (currentTask) => {
          currentTask.metadata = buildFailedMetadata(currentTask.metadata, now);
          currentTask.updatedAt = now;
          return currentTask;
        },
      );
      if (!updated || updated.id !== item.taskId) {
        return errorResult('TASK_NOT_FOUND');
      }
      return errorResult('METADATA_FETCH_FAILED');
    } catch (error) {
      if (isRootUnavailableError(error)) {
        return errorResult('ROOT_UNAVAILABLE');
      }
      return errorResult('METADATA_FETCH_FAILED');
    }
  }

  async initialize(): Promise<void> {
    let listed;
    try {
      listed = await this.deps.taskStore.listTasks();
    } catch (error) {
      if ((error as { code?: string }).code === 'ROOT_UNAVAILABLE') {
        return;
      }
      throw error;
    }
    for (const summary of listed.tasks) {
      const task = await this.deps.taskStore.getTask(summary.id);
      if (!task) {
        continue;
      }
      try {
        await this.normalizeOrphanLock(task);
      } catch (error) {
        // An unavailable task root or IO error must not crash startup.
        if ((error as { code?: string }).code !== 'ROOT_UNAVAILABLE') {
          throw error;
        }
        return;
      }
    }
  }

  private async rootUnavailableFailure(): Promise<{
    ok: false;
    code: string;
    message: string;
  } | null> {
    try {
      await this.deps.taskStore.ensureTaskRootAvailable();
      return null;
    } catch (error) {
      if (isRootUnavailableError(error)) {
        const info = getDownloadError('ROOT_UNAVAILABLE')!;
        return { ok: false, code: info.code, message: info.message };
      }
      throw error;
    }
  }

  private async runJobWithCrashMapping(
    job: Bili23JobRequest,
  ): Promise<Bili23WorkerEvent> {
    try {
      return await this.deps.runJob(job);
    } catch {
      return {
        jobId: job.jobId,
        kind: 'done',
        ok: false,
        error: getDownloadError('WORKER_CRASHED')!,
        artifacts: [],
      };
    }
  }

  private async createTaskFromTarget(
    input: string,
    target: CanonicalVideoReference,
  ): Promise<TaskStoreCreateResult> {
    const result = await this.deps.taskStore.createTask(
      input,
      new Date(),
      target,
    );
    if (!result.ok) {
      return result;
    }
    if (result.created && result.task.subtitlePreferredLanguage === undefined) {
      const settingsLoad = this.deps.loadSettings
        ? await this.deps.loadSettings().catch(() => null)
        : null;
      const language = settingsLoad?.ok
        ? settingsLoad.value.defaultSubtitleLanguage
        : 'auto';
      if (language !== 'auto') {
        const patch = await this.deps.taskStore.patchTask(
          result.task.id,
          (task) => {
            if (task.subtitlePreferredLanguage !== undefined) {
              return undefined;
            }
            return {
              ...task,
              subtitlePreferredLanguage: language,
            } as TaskRecord;
          },
        );
        if (patch) {
          result.task.subtitlePreferredLanguage = language;
        }
      }
    }
    if (result.created) {
      this.startChainWhenIdle(result.task.id, 0, false);
    }
    return {
      ...result,
      task: structuredClone(result.task),
    };
  }

  private async probeAndCreate(
    input: string,
    job: Extract<Bili23JobRequest, { kind: 'probe-parts' }>,
  ): Promise<CreateTaskResult> {
    const event = await this.runJobWithCrashMapping(job);
    if (!event.ok) {
      const info = getDownloadError(event.error.code) ?? {
        code: event.error.code,
        message: event.error.message,
      };
      return { ok: false, code: info.code, message: info.message };
    }
    const expectedBvid = job.sourceType === 'bvid' ? job.bvid : null;
    const parsed = parseProbePartsOutcome(event.outcome, expectedBvid);
    if (!parsed.ok) {
      return createErrorResult('LINK_PARSE_FAILED');
    }
    if (parsed.kind === 'parts') {
      return { ok: true, selection: parsed.selection };
    }
    const canonicalUrl = `https://www.bilibili.com/video/${encodeURIComponent(parsed.bvid)}?p=${parsed.episodeNumber}`;
    const canonical = canonicalizeVideoInput(canonicalUrl);
    if (!canonical.ok) {
      return {
        ok: false,
        code: canonical.code,
        message: canonical.message,
      };
    }
    return this.createTaskFromTarget(input, canonical.value);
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
      if (!episodeResult.episodeSpecified) {
        const rootFailure = await this.rootUnavailableFailure();
        if (rootFailure) {
          return rootFailure;
        }
        const job: Bili23JobRequest = {
          jobId: `probe-parts:${trimmed}`,
          kind: 'probe-parts',
          sourceType: 'short-link',
          source: trimmed,
        };
        return this.probeAndCreate(input, job);
      }
      const job: Bili23JobRequest = {
        jobId: `probe:${trimmed}:${episodeResult.episodeNumber}`,
        kind: 'probe-short-link',
        source: trimmed,
        episodeNumber: episodeResult.episodeNumber,
        episodeSpecified: episodeResult.episodeSpecified,
      };
      const event = await this.runJobWithCrashMapping(job);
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
      const canonicalUrl = `https://www.bilibili.com/video/${encodeURIComponent(event.outcome.bvid)}?p=${event.outcome.episodeNumber}`;
      const normalized = canonicalizeVideoInput(canonicalUrl);
      if (!normalized.ok) {
        return {
          ok: false,
          code: normalized.code,
          message: normalized.message,
        };
      }
      return this.createTaskFromTarget(trimmed, normalized.value);
    }

    const analyzed = analyzeVideoInput(input);
    if (!analyzed.ok) {
      return {
        ok: false,
        code: analyzed.code,
        message: analyzed.message,
      };
    }
    if (analyzed.episodeSpecified) {
      const result = await this.deps.taskStore.createTask(input);
      if (!result.ok) {
        return result;
      }
      if (result.created) {
        this.startChainWhenIdle(result.task.id, 0, false);
      }
      return {
        ...result,
        task: structuredClone(result.task),
      };
    }

    const rootFailure = await this.rootUnavailableFailure();
    if (rootFailure) {
      return rootFailure;
    }
    const job: Bili23JobRequest = {
      jobId: `probe-parts:${analyzed.bvid}`,
      kind: 'probe-parts',
      sourceType: 'bvid',
      bvid: analyzed.bvid,
    };
    return this.probeAndCreate(input, job);
  }

  async createLocalTaskPart(
    source: string,
    episodeNumber: number,
  ): Promise<TaskStoreCreateResult> {
    if (!isSafePositiveInteger(episodeNumber)) {
      return {
        ok: false,
        code: 'INVALID_EPISODE',
        message: '分 P 序号必须是大于 0 的整数。',
      };
    }
    const rootFailure = await this.rootUnavailableFailure();
    if (rootFailure) {
      return rootFailure;
    }
    const trimmed = source.trim();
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
        jobId: `create-part:${trimmed}:${episodeNumber}`,
        kind: 'probe-short-link',
        source: trimmed,
        episodeNumber,
        episodeSpecified: true,
      };
      const event = await this.runJobWithCrashMapping(job);
      if (!event.ok) {
        const info = getDownloadError(event.error.code) ?? {
          code: event.error.code,
          message: event.error.message,
        };
        return { ok: false, code: info.code, message: info.message };
      }
      if (!event.ok || event.outcome.kind !== 'probe-short-link') {
        return createErrorResult('LINK_PARSE_FAILED');
      }
      const outcome = event.outcome;
      if (
        typeof outcome.bvid !== 'string' ||
        !BVID_PATTERN.test(outcome.bvid) ||
        outcome.episodeNumber !== episodeNumber
      ) {
        return createErrorResult('LINK_PARSE_FAILED');
      }
      const canonicalUrl = `https://www.bilibili.com/video/${encodeURIComponent(outcome.bvid)}?p=${episodeNumber}`;
      const canonical = canonicalizeVideoInput(canonicalUrl);
      if (!canonical.ok) {
        return {
          ok: false,
          code: canonical.code,
          message: canonical.message,
        };
      }
      return this.createTaskFromTarget(source, canonical.value);
    }
    const analyzed = analyzeVideoInput(source);
    if (!analyzed.ok) {
      return {
        ok: false,
        code: analyzed.code,
        message: analyzed.message,
      };
    }
    const canonicalUrl = `https://www.bilibili.com/video/${encodeURIComponent(analyzed.bvid)}?p=${episodeNumber}`;
    const canonical = canonicalizeVideoInput(canonicalUrl);
    if (!canonical.ok) {
      return {
        ok: false,
        code: canonical.code,
        message: canonical.message,
      };
    }
    return this.createTaskFromTarget(source, canonical.value);
  }

  async createLocalTaskParts(
    bvid: string,
    episodeNumbers: number[],
  ): Promise<BatchCreatePartsOutcome> {
    if (typeof bvid !== 'string' || !BVID_PATTERN.test(bvid)) {
      return {
        ok: false,
        code: 'INVALID_BVID',
        message: '输入不是有效的 BV 号或视频 URL。',
      };
    }
    if (
      !Array.isArray(episodeNumbers) ||
      episodeNumbers.length === 0 ||
      episodeNumbers.some((episode) => !isSafePositiveInteger(episode))
    ) {
      return {
        ok: false,
        code: 'INVALID_EPISODE',
        message: '分 P 序号必须是大于 0 的整数且不能重复。',
      };
    }
    const sorted = [...episodeNumbers].sort((left, right) => left - right);
    if (
      sorted.some(
        (episode, index) => index > 0 && episode === sorted[index - 1],
      )
    ) {
      return {
        ok: false,
        code: 'INVALID_EPISODE',
        message: '分 P 序号必须是大于 0 的整数且不能重复。',
      };
    }
    const rootFailure = await this.rootUnavailableFailure();
    if (rootFailure) {
      return rootFailure;
    }
    const targets: BatchCreateTarget[] = sorted.map((episodeNumber) => ({
      bvid,
      episodeNumber,
      canonicalUrl: `https://www.bilibili.com/video/${encodeURIComponent(bvid)}?p=${episodeNumber}`,
    }));
    const outcomes = await this.createBatchTaskTargets(targets);
    const results: BatchCreatePartOutcome[] = outcomes.map((outcome) => {
      const episodeNumber = outcome.target.episodeNumber;
      if (outcome.status === 'failed') {
        return {
          episodeNumber,
          status: 'failed',
          code: outcome.code,
          message: outcome.message,
        };
      }
      return {
        episodeNumber,
        status: outcome.status,
        task: outcome.task,
      };
    });
    return { ok: true, results };
  }

  async createLocalTaskCollectionEpisodes(
    targets: CollectionEpisodeTarget[],
  ): Promise<BatchCreateCollectionEpisodesOutcome> {
    if (!Array.isArray(targets) || targets.length === 0) {
      return {
        ok: false,
        code: 'INVALID_BVID',
        message: '合集条目列表不能为空。',
      };
    }
    const normalized: CollectionEpisodeTarget[] = [];
    for (const raw of targets) {
      if (
        !isRecord(raw) ||
        typeof raw.bvid !== 'string' ||
        !BVID_PATTERN.test(raw.bvid)
      ) {
        return {
          ok: false,
          code: 'INVALID_BVID',
          message: '输入不是有效的 BV 号或视频 URL。',
        };
      }
      if (!isSafePositiveInteger(raw.page)) {
        return {
          ok: false,
          code: 'INVALID_EPISODE',
          message: '分 P 序号必须是大于 0 的整数。',
        };
      }
      normalized.push({ bvid: raw.bvid, page: raw.page });
    }
    const seen = new Set<string>();
    const batchTargets: BatchCreateTarget[] = [];
    for (const entry of normalized) {
      const canonicalUrl = `https://www.bilibili.com/video/${encodeURIComponent(entry.bvid)}?p=${entry.page}`;
      if (seen.has(canonicalUrl)) {
        continue;
      }
      seen.add(canonicalUrl);
      batchTargets.push({
        bvid: entry.bvid,
        episodeNumber: entry.page,
        canonicalUrl,
      });
    }
    const rootFailure = await this.rootUnavailableFailure();
    if (rootFailure) {
      return rootFailure;
    }
    const outcomes = await this.createBatchTaskTargets(batchTargets);
    const results: BatchCreateCollectionEpisodeOutcome[] = outcomes.map(
      (outcome) => {
        const { bvid, episodeNumber } = outcome.target;
        if (outcome.status === 'failed') {
          return {
            bvid,
            page: episodeNumber,
            status: 'failed',
            code: outcome.code,
            message: outcome.message,
          };
        }
        return {
          bvid,
          page: episodeNumber,
          status: outcome.status,
          task: outcome.task,
        };
      },
    );
    return { ok: true, results };
  }

  private async createBatchTaskTargets(
    targets: BatchCreateTarget[],
  ): Promise<BatchCreateTargetOutcome[]> {
    const outcomes: BatchCreateTargetOutcome[] = [];
    for (const target of targets) {
      const reference: CanonicalVideoReference = {
        canonicalUrl: target.canonicalUrl,
        bvid: target.bvid,
        episodeNumber: target.episodeNumber,
      };
      let result: TaskStoreCreateResult;
      try {
        result = await this.deps.taskStore.createTask(
          target.canonicalUrl,
          new Date(),
          reference,
        );
      } catch (error) {
        if (isRootUnavailableError(error)) {
          const info = getDownloadError('ROOT_UNAVAILABLE')!;
          outcomes.push({
            target,
            status: 'failed',
            code: info.code,
            message: info.message,
          });
        } else {
          outcomes.push({
            target,
            status: 'failed',
            code: 'TASK_DIRECTORY_FAILED',
            message:
              error instanceof Error && error.message.length > 0
                ? error.message
                : '任务目录写入失败。',
          });
        }
        continue;
      }
      if (!result.ok) {
        outcomes.push({
          target,
          status: 'failed',
          code: result.code,
          message: result.message,
        });
        continue;
      }
      if (result.created) {
        this.startChainWhenIdle(result.task.id, 0, false);
      }
      outcomes.push({
        target,
        status: result.created ? 'created' : 'reused',
        task: structuredClone(result.task),
      });
    }
    return outcomes;
  }

  private shortLinkEpisode(
    source: string,
  ):
    | { ok: true; episodeNumber: number; episodeSpecified: boolean }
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
    const episodeSpecified = value !== undefined;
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
    return { ok: true, episodeNumber, episodeSpecified };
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
    if (this.chain) {
      this.pendingChains.push({ taskId, index, preStarted });
      return;
    }
    this.chainTaskId = taskId;
    const run = this.runFrom(taskId, index, preStarted).catch(() => {
      // Keep the lane alive even if an unexpected orchestration error occurs.
    });
    this.chain = run;
    void run.finally(() => {
      if (this.chain === run) {
        this.chain = null;
        this.chainTaskId = null;
      }
      const pending = this.pendingChains.shift();
      if (pending) {
        this.scheduleChain(pending.taskId, pending.index, pending.preStarted);
      }
    });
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
        try {
          await this.deps.taskStore.listTasks();
        } catch (error) {
          if ((error as { code?: string }).code === 'ROOT_UNAVAILABLE') {
            this.releaseLane();
            const info = getDownloadError('ROOT_UNAVAILABLE')!;
            return { ok: false, code: info.code, message: info.message };
          }
          throw error;
        }
        this.releaseLane();
        return errorResult('TASK_NOT_FOUND');
      }
      const normalized = await this.normalizeOrphanLock(task);
      if (normalized.occupied) {
        this.releaseLane();
        return errorResult('STAGE_BUSY');
      }
      const fresh = normalized.normalized
        ? ((await this.deps.taskStore.getTask(taskId)) ?? task)
        : task;
      if (fresh.stages.some((stage) => stage.status === 'running')) {
        this.releaseLane();
        return errorResult('STAGE_BUSY');
      }
      const index = CHAIN_ORDER.findIndex(
        (name) => findStage(fresh, name).status !== 'succeeded',
      );
      if (index === -1) {
        this.releaseLane();
        return { ok: true, task: fresh };
      }
      const freshStage = findStage(fresh, CHAIN_ORDER[index]!);
      if (
        freshStage.status !== 'pending' &&
        freshStage.status !== 'failed' &&
        freshStage.status !== 'needs_user'
      ) {
        this.releaseLane();
        return errorResult('STAGE_NOT_RETRYABLE');
      }
      const started = await this.markRunning(fresh, CHAIN_ORDER[index]!);
      if (!started) {
        this.releaseLane();
        return errorResult('STAGE_NOT_RETRYABLE');
      }
      this.scheduleChain(taskId, index, true);
      const updated = await this.deps.taskStore.getTask(taskId);
      return { ok: true, task: updated ?? fresh };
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
      // task-recovery D7: surface a missing root as ROOT_UNAVAILABLE rather than
      // letting getTask swallow the error and report TASK_NOT_FOUND.
      const task = await this.deps.taskStore.getTask(taskId);
      if (!task) {
        try {
          await this.deps.taskStore.listTasks();
        } catch (error) {
          if ((error as { code?: string }).code === 'ROOT_UNAVAILABLE') {
            this.releaseLane();
            const info = getDownloadError('ROOT_UNAVAILABLE')!;
            return { ok: false, code: info.code, message: info.message };
          }
          throw error;
        }
        this.releaseLane();
        return errorResult('TASK_NOT_FOUND');
      }
      if (!isPipelineStage(stageName)) {
        this.releaseLane();
        return errorResult('STAGE_NOT_AVAILABLE');
      }
      const normalized = await this.normalizeOrphanLock(task);
      if (normalized.occupied) {
        this.releaseLane();
        return errorResult('STAGE_BUSY');
      }
      if (normalized.normalized) {
        const refreshed = await this.deps.taskStore.getTask(taskId);
        if (!refreshed) {
          this.releaseLane();
          return errorResult('TASK_NOT_FOUND');
        }
        task.stages = refreshed.stages;
        task.updatedAt = refreshed.updatedAt;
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
      const invalid = await this.verifyPredecessorArtifacts(task, stageName);
      if (invalid.length > 0) {
        await this.invalidatePredecessorArtifacts(task, stageName, invalid);
        this.releaseLane();
        const info = getDownloadError('ARTIFACTS_INVALID');
        return {
          ok: false,
          code: 'ARTIFACTS_INVALID',
          message: `${info?.message ?? '现有产物校验失败。'}（${invalid.join('、')}）`,
        };
      }
      const revert = this.applyRetrySubtitleLanguage(task, stageName, language);
      const started = await this.markRunning(task, stageName);
      if (typeof started === 'string') {
        revert();
        this.releaseLane();
        return errorResult(started);
      }
      if (this.chain || this.pendingChains.length > 0) {
        await this.releaseStageLock(taskId);
        this.finishActiveRun(taskId);
        revert();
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

  async transcribeWithAsr(taskId: string): Promise<OrchestrationResult> {
    const acquired = this.acquireLane();
    if (!acquired) {
      return errorResult('STAGE_BUSY');
    }
    let laneReleased = false;
    let runCleaned = false;
    const cleanup = async (releaseLane: boolean) => {
      if (runCleaned) {
        return;
      }
      runCleaned = true;
      await this.releaseStageLock(taskId);
      this.finishActiveRun(taskId);
      if (releaseLane && !laneReleased) {
        laneReleased = true;
        this.releaseLane();
      }
    };
    const fail = async (
      task: TaskRecord,
      error: StageErrorInfo,
      releaseLane: boolean,
    ): Promise<OrchestrationResult> => {
      const result = await this.recordAsrError(task, error);
      if (releaseLane) {
        await cleanup(true);
      }
      return result;
    };
    try {
      const located = await this.taskOrRootUnavailable(taskId);
      if (located.kind === 'root-unavailable') {
        await cleanup(true);
        const info = getDownloadError('ROOT_UNAVAILABLE')!;
        return { ok: false, code: info.code, message: info.message };
      }
      if (located.kind === 'not-found') {
        await cleanup(true);
        return errorResult('TASK_NOT_FOUND');
      }
      const task = located.task;
      const normalized = await this.normalizeOrphanLock(task);
      if (normalized.occupied) {
        await cleanup(true);
        return errorResult('STAGE_BUSY');
      }
      if (normalized.normalized) {
        const refreshed = await this.deps.taskStore.getTask(taskId);
        if (!refreshed) {
          await cleanup(true);
          return errorResult('TASK_NOT_FOUND');
        }
        task.stages = refreshed.stages;
        task.updatedAt = refreshed.updatedAt;
      }
      if (
        task.stages.some((stage) => stage.status === 'running') ||
        this.chain ||
        this.pendingChains.length > 0
      ) {
        await cleanup(true);
        return errorResult('STAGE_BUSY');
      }
      const subtitleStage = findStage(task, 'subtitle');
      if (
        subtitleStage.status !== 'needs_user' &&
        subtitleStage.status !== 'failed'
      ) {
        await cleanup(true);
        return errorResult('STAGE_NOT_RETRYABLE');
      }
      if (!ASR_RETRYABLE_SUBTITLE_CODES.has(subtitleStage.code ?? '')) {
        await cleanup(true);
        return errorResult('STAGE_NOT_RETRYABLE');
      }
      for (const predecessor of CHAIN_ORDER.slice(
        0,
        CHAIN_ORDER.indexOf('subtitle'),
      )) {
        if (findStage(task, predecessor).status !== 'succeeded') {
          await cleanup(true);
          return errorResult('STAGE_NOT_RETRYABLE');
        }
      }
      const invalid = await this.verifyPredecessorArtifacts(task, 'subtitle');
      if (invalid.length > 0) {
        await this.invalidatePredecessorArtifacts(task, 'subtitle', invalid);
        await cleanup(true);
        const info = getDownloadError('ARTIFACTS_INVALID');
        return {
          ok: false,
          code: 'ARTIFACTS_INVALID',
          message: `${info?.message ?? '现有产物校验失败。'}（${invalid.join('、')}）`,
        };
      }
      const settingsLoad = this.deps.loadSettings
        ? await this.deps.loadSettings().catch(() => null)
        : null;
      const settings = settingsLoad?.ok ? settingsLoad.value : null;
      const probed = await this.asrClient.probeEnvironment({
        ...(settings?.asrPythonPath !== undefined
          ? { asrPythonPath: settings.asrPythonPath }
          : {}),
      });
      if (!probed.ok) {
        return await fail(task, probed.error, true);
      }
      const taskDir = await this.taskDir(taskId);
      const video = this.resolveCurrentAttemptVideo(task, taskDir);
      if (!video) {
        return await fail(task, getEvidenceError('ASR_VIDEO_MISSING')!, true);
      }
      try {
        await fs.access(video.absolute);
      } catch {
        return await fail(task, getEvidenceError('ASR_VIDEO_MISSING')!, true);
      }

      const attempt = await this.nextAttemptNumber(task, 'subtitle');
      const sourceAttemptDir = resolveSourceAttemptDir(task);
      const lock = await this.acquireStageLock(task, 'subtitle', attempt);
      if (lock === 'STAGE_BUSY' || lock === 'LOCK_WRITE_FAILED') {
        await cleanup(true);
        return errorResult(
          lock === 'STAGE_BUSY' ? 'STAGE_BUSY' : 'LOCK_WRITE_FAILED',
        );
      }
      subtitleStage.status = 'running';
      subtitleStage.attempt = attempt;
      subtitleStage.startedAt = nowIso();
      subtitleStage.finishedAt = null;
      subtitleStage.code = null;
      subtitleStage.message = null;
      subtitleStage.retryAction = null;
      task.updatedAt = nowIso();
      await this.deps.taskStore.updateTask(task);
      this.registerActiveRun(taskId, 'subtitle', attempt);
      const run = this.activeRuns.get(taskId)!;

      const scriptPath = this.asrClient.scriptPath;
      if (scriptPath === undefined) {
        return await fail(task, getEvidenceError('ASR_ENV_MISSING')!, true);
      }
      const outDir = path.join(taskDir, 'asr-tmp');
      const asrRequest: Bili23JobRequest = {
        jobId: `${taskId}:asr-caption:${attempt}`,
        kind: 'asr-caption',
        taskRootDir: taskDir,
        attemptDirName: sourceAttemptDir,
        videoPath: video.absolute,
        pythonPath: probed.pythonPath,
        scriptPath,
        outDir,
        language: nonEmptySetting(settings?.asrLanguage, 'zh'),
        model: nonEmptySetting(settings?.asrModel, 'iic/SenseVoiceSmall'),
        timeoutMs: 600_000,
      };
      let event: Bili23WorkerEvent;
      try {
        event = await this.deps.runJob(asrRequest, {
          onCancelReady: (cancel) => {
            const active = this.activeRuns.get(taskId);
            if (!active) {
              return;
            }
            active.cancel = cancel;
            if (active.cancelled) {
              try {
                cancel();
              } catch {
                // Cancellation timeout still settles the run.
              }
            }
          },
        });
      } catch {
        event = {
          jobId: asrRequest.jobId,
          kind: 'done',
          ok: false,
          error: getEvidenceError('ASR_FAILED')!,
          artifacts: [],
        };
      }
      await fs
        .rm(outDir, { recursive: true, force: true })
        .catch(() => undefined);
      if (run.cancelled) {
        if (event.ok) {
          // The job completed in the cancellation window before the abort was
          // observed; never leave an unregistered subtitle or temp file behind.
          await fs
            .rm(
              path.join(taskDir, 'source', sourceAttemptDir, 'funasr-zh.srt'),
              {
                force: true,
              },
            )
            .catch(() => undefined);
          const attemptDir = path.join(taskDir, 'source', sourceAttemptDir);
          const entries = await fs.readdir(attemptDir).catch(() => []);
          await Promise.all(
            entries
              .filter((name) => name.startsWith('funasr-zh.srt.tmp-'))
              .map((name) =>
                fs
                  .rm(path.join(attemptDir, name), { force: true })
                  .catch(() => undefined),
              ),
          );
        }
        const info = getDownloadError('DOWNLOAD_CANCELLED')!;
        subtitleStage.status = 'needs_user';
        subtitleStage.code = info.code;
        subtitleStage.message = info.message;
        subtitleStage.retryAction = info.retryAction;
        subtitleStage.finishedAt = nowIso();
        task.updatedAt = nowIso();
        await this.deps.taskStore.updateTask(task);
        await cleanup(true);
        return errorResult('DOWNLOAD_CANCELLED');
      }
      if (event.ok) {
        const artifact =
          event.outcome.kind === 'asr-caption'
            ? event.outcome.artifacts.find(
                (entry) => entry.fileName === 'funasr-zh.srt',
              )
            : undefined;
        if (!artifact || artifact.kind !== 'subtitle') {
          return await fail(task, getEvidenceError('ASR_FAILED')!, true);
        }
        const relativePath = `source/${sourceAttemptDir}/${artifact.fileName}`;
        for (const existing of task.artifacts) {
          if (
            existing.kind === 'subtitle' &&
            existing.lifecycle === 'current'
          ) {
            existing.lifecycle = 'superseded';
          }
        }
        const existing = task.artifacts.find(
          (entry) =>
            entry.path === relativePath &&
            entry.kind === 'subtitle' &&
            entry.lifecycle === 'superseded',
        );
        if (existing) {
          existing.lifecycle = 'current';
          existing.sizeBytes = artifact.sizeBytes;
          existing.sha256 = artifact.sha256;
        } else {
          task.artifacts.push({
            path: relativePath,
            kind: 'subtitle',
            sizeBytes: artifact.sizeBytes,
            sha256: artifact.sha256,
            lifecycle: 'current',
          });
        }
        task.subtitle = {
          path: null,
          language: null,
          subtitleType: null,
          cueCount: 0,
          coveredSeconds: 0,
        };
        task.paths.subtitle = null;
        for (const stage of task.stages) {
          if (stage.name === 'package') {
            stage.status = 'pending';
            stage.code = null;
            stage.message = null;
            stage.retryAction = null;
            stage.startedAt = null;
            stage.finishedAt = null;
          } else if (stage.name === 'subtitle') {
            stage.status = 'pending';
            stage.code = null;
            stage.message = null;
            stage.retryAction = null;
            stage.finishedAt = null;
          }
        }
        for (const artifactEntry of task.artifacts) {
          if (
            artifactEntry.kind === 'package' &&
            artifactEntry.lifecycle === 'current'
          ) {
            artifactEntry.lifecycle = 'superseded';
          }
        }
        task.updatedAt = nowIso();
        await this.deps.taskStore.updateTask(task);
        await cleanup(false);
        this.scheduleChain(taskId, CHAIN_ORDER.indexOf('subtitle'), false);
        const updated = await this.deps.taskStore.getTask(taskId);
        return { ok: true, task: updated ?? task };
      }
      const code = event.error.code;
      const error =
        code === 'WORKER_TIMEOUT'
          ? getEvidenceError('ASR_TIMEOUT')!
          : code === 'WORKER_CRASHED'
            ? getEvidenceError('ASR_FAILED')!
            : (getEvidenceError(code) ?? getDownloadError(code) ?? event.error);
      return await fail(task, error, true);
    } catch (error) {
      await cleanup(true);
      throw error;
    }
  }

  private async recordAsrError(
    task: TaskRecord,
    error: StageErrorInfo,
  ): Promise<OrchestrationResult> {
    const stage = findStage(task, 'subtitle');
    stage.status = 'needs_user';
    stage.code = error.code;
    stage.message = error.message;
    stage.retryAction = error.retryAction;
    stage.finishedAt = nowIso();
    task.updatedAt = nowIso();
    await this.deps.taskStore.updateTask(task);
    return {
      ok: false,
      code: error.code,
      message: error.message,
    };
  }

  async settle(): Promise<void> {
    for (let i = 0; i < 20; i += 1) {
      const current = this.chain;
      if (!current) {
        break;
      }
      await current;
      if (this.chain === current && this.pendingChains.length === 0) {
        break;
      }
    }
    while (this.metadataRunning || this.metadataQueue.length > 0) {
      const current = this.metadataDrainPromise;
      if (!current) {
        this.startMetadataDrain();
        continue;
      }
      await current;
    }
  }

  async saveUserResult(
    taskId: string,
    markdown: unknown,
  ): Promise<ResultOperationResult> {
    const input = this.validateRawResult(markdown);
    if (!input.ok) {
      return input;
    }
    if (!this.acquireLane()) {
      return resultError('STAGE_BUSY');
    }
    try {
      let task: TaskRecord | undefined;
      try {
        task = await this.deps.taskStore.getTask(taskId);
      } catch {
        task = undefined;
      }
      if (!task) {
        const rootMissing = await this.isRootUnavailable();
        if (rootMissing) {
          return resultError('ROOT_UNAVAILABLE');
        }
        return resultError('TASK_NOT_FOUND');
      }
      if (task.stages.some((stage) => stage.status === 'running')) {
        return resultError('STAGE_BUSY');
      }
      const readiness = await this.checkPackageReady(task);
      if (readiness) {
        return resultError(readiness);
      }
      const taskDir = path.join(
        await this.deps.taskStore.getTaskRootPath(),
        task.id,
      );
      const archivedTarget = await this.invalidateFinalNote(task, taskDir);
      if (archivedTarget === null && task.paths.finalNote !== null) {
        return resultError('PACKAGE_ARCHIVE_FAILED');
      }
      const previousDraft = await readOptionalText(
        path.join(taskDir, USER_RESULT_PATH),
        MAX_RESULT_BYTES,
      );
      try {
        await atomicWriteText(
          path.join(taskDir, USER_RESULT_PATH),
          input.value,
        );
      } catch {
        await this.restoreFiles(previousDraft, archivedTarget, null, taskDir);
        return resultError('RESULT_WRITE_FAILED');
      }
      const manual = findStage(task, 'manual');
      const result = findStage(task, 'result');
      manual.status = 'needs_user';
      result.status = 'needs_user';
      clearStageError(manual);
      clearStageError(result);
      manual.finishedAt = null;
      result.finishedAt = null;
      task.paths.result = USER_RESULT_PATH;
      task.result = {
        status: 'awaiting_result',
        userResultPath: USER_RESULT_PATH,
        validation: null,
      };
      task.updatedAt = nowIso();
      try {
        await this.deps.taskStore.updateTask(task);
      } catch {
        await this.restoreFiles(previousDraft, archivedTarget, null, taskDir);
        return resultError('RESULT_WRITE_FAILED');
      }
      return {
        ok: true,
        task: structuredClone(task),
        userResultText: input.value,
      };
    } finally {
      this.releaseLane();
    }
  }

  async validateAndComplete(
    taskId: string,
    markdown: unknown,
  ): Promise<ResultOperationResult> {
    const input = this.validateRawResult(markdown);
    if (!input.ok) {
      return input;
    }
    if (!this.acquireLane()) {
      return resultError('STAGE_BUSY');
    }
    try {
      let task: TaskRecord | undefined;
      try {
        task = await this.deps.taskStore.getTask(taskId);
      } catch {
        task = undefined;
      }
      if (!task) {
        const rootMissing = await this.isRootUnavailable();
        if (rootMissing) {
          return resultError('ROOT_UNAVAILABLE');
        }
        return resultError('TASK_NOT_FOUND');
      }
      if (task.stages.some((stage) => stage.status === 'running')) {
        return resultError('STAGE_BUSY');
      }
      const readiness = await this.checkPackageReady(task);
      if (readiness) {
        return resultError(readiness);
      }
      const versionMismatch = await this.checkDiskVersion(task, input.value);
      if (versionMismatch) {
        return resultError(versionMismatch);
      }
      const taskDir = path.join(
        await this.deps.taskStore.getTaskRootPath(),
        task.id,
      );
      const packageCheck = await this.verifyPackageIntegrity(task, taskDir);
      if (!packageCheck.ok) {
        return resultError(packageCheck.code);
      }
      const outcome = validateResult({
        markdown: input.value,
        bvid: task.source.bvid,
        episodeNumber: task.source.episodeNumber,
        durationSeconds: task.source.durationSeconds,
        knownCueIds: packageCheck.cueIds,
        packageRevision: task.package.revision,
      });
      const archivedTarget = await this.invalidateFinalNote(task, taskDir);
      if (archivedTarget === null && task.paths.finalNote !== null) {
        return resultError('PACKAGE_ARCHIVE_FAILED');
      }
      const previousDraft = await readOptionalText(
        path.join(taskDir, USER_RESULT_PATH),
        MAX_RESULT_BYTES,
      );
      try {
        await atomicWriteText(
          path.join(taskDir, USER_RESULT_PATH),
          input.value,
        );
      } catch {
        await this.restoreFiles(previousDraft, archivedTarget, null, taskDir);
        return resultError('RESULT_WRITE_FAILED');
      }
      const manual = findStage(task, 'manual');
      const resultStage = findStage(task, 'result');
      clearStageError(manual);
      clearStageError(resultStage);
      resultStage.startedAt = null;
      task.paths.result = USER_RESULT_PATH;
      task.result.userResultPath = USER_RESULT_PATH;
      let wroteNote = false;
      if (outcome.valid) {
        const finalNote = buildFinalNote(
          input.value,
          task.package.revision,
          task.package.evidenceSha256!,
        );
        try {
          await atomicWriteText(path.join(taskDir, FINAL_NOTE_PATH), finalNote);
          wroteNote = true;
        } catch {
          await this.restoreFiles(previousDraft, archivedTarget, null, taskDir);
          return resultError('RESULT_WRITE_FAILED');
        }
        task.paths.finalNote = FINAL_NOTE_PATH;
        task.result = {
          status: 'validated',
          userResultPath: USER_RESULT_PATH,
          validation: outcome as unknown as Record<string, unknown>,
        };
        manual.status = 'succeeded';
        manual.finishedAt = nowIso();
        resultStage.status = 'succeeded';
        clearStageError(resultStage);
        resultStage.finishedAt = nowIso();
        for (const artifact of task.artifacts) {
          if (
            artifact.kind === 'final-note' &&
            artifact.lifecycle === 'current'
          ) {
            artifact.lifecycle = 'superseded';
          }
        }
        task.artifacts.push({
          path: FINAL_NOTE_PATH,
          kind: 'final-note',
          sizeBytes: Buffer.byteLength(finalNote, 'utf8'),
          sha256: sha256Of(finalNote),
          lifecycle: 'current',
        });
      } else {
        task.paths.finalNote = null;
        task.result = {
          status: 'invalid',
          userResultPath: USER_RESULT_PATH,
          validation: outcome as unknown as Record<string, unknown>,
        };
        manual.status = 'needs_user';
        manual.finishedAt = null;
        resultStage.status = 'failed';
        resultStage.startedAt = null;
        applyStageError(resultStage, outcome.code);
      }
      task.updatedAt = nowIso();

      // Auto-delete enabled product types when validation succeeds. Each
      // removal is best-effort: a failed deletion keeps the product on disk.
      if (outcome.valid) {
        if (await this.isAutoDeleteVideoEnabled()) {
          await this.removeCurrentAttemptVideo(task, taskDir);
        }
        if (await this.isAutoDeleteSubtitlesEnabled()) {
          await this.removeCurrentAttemptSubtitles(task, taskDir);
        }
        if (await this.isAutoDeletePackageEnabled()) {
          await this.removeCurrentAttemptPackage(task, taskDir);
        }
        if (await this.isAutoDeleteFinalNoteEnabled()) {
          await this.removeCurrentAttemptFinalNote(task, taskDir);
        }
      }

      try {
        await this.deps.taskStore.updateTask(task);
      } catch {
        await this.restoreFiles(
          previousDraft,
          archivedTarget,
          wroteNote ? FINAL_NOTE_PATH : null,
          taskDir,
        );
        return resultError('RESULT_WRITE_FAILED');
      }
      return outcome.valid
        ? {
            ok: true,
            validation: outcome,
            task: structuredClone(task),
            userResultText: input.value,
          }
        : resultError(outcome.code);
    } finally {
      this.releaseLane();
    }
  }

  private validateRawResult(
    markdown: unknown,
  ): { ok: true; value: string } | ResultErrorResult {
    if (typeof markdown !== 'string') {
      return resultError('INVALID_RESULT');
    }
    if (Buffer.byteLength(markdown, 'utf8') > MAX_RESULT_BYTES) {
      return resultError('RESULT_TOO_LARGE');
    }
    return { ok: true, value: markdown };
  }

  private async checkPackageReady(task: TaskRecord): Promise<string | null> {
    if (
      findStage(task, 'package').status !== 'succeeded' ||
      task.package.revision < 1 ||
      task.package.evidenceSha256 === null
    ) {
      return 'PACKAGE_NOT_READY';
    }
    return null;
  }

  private async checkDiskVersion(
    task: TaskRecord,
    markdown: string,
  ): Promise<string | null> {
    const currentRevision = task.package.revision;
    const currentSha = task.package.evidenceSha256;
    if (
      task.result.status === 'validated' &&
      task.result.validation?.valid === true &&
      task.result.validation.packageRevision !== currentRevision
    ) {
      return 'PACKAGE_REVISION_CHANGED';
    }
    const taskDir = path.join(
      await this.deps.taskStore.getTaskRootPath(),
      task.id,
    );
    const noteState = await readStaleFinalNoteHeader(
      path.join(taskDir, FINAL_NOTE_PATH),
      currentRevision,
      currentSha ?? '',
    );
    if (noteState === 'stale') {
      return 'PACKAGE_REVISION_CHANGED';
    }
    const lines = markdown.split(/\r\n|\r|\n/, FINAL_NOTE_HEADER_LINES);
    const pastedHeader = parseFinalNoteHeader(lines.join('\n'));
    if (
      pastedHeader &&
      (pastedHeader.packageRevision !== currentRevision ||
        pastedHeader.evidenceSha256 !== currentSha)
    ) {
      return 'PACKAGE_REVISION_CHANGED';
    }
    return null;
  }

  private async verifyPackageIntegrity(
    task: TaskRecord,
    taskDir: string,
  ): Promise<{ ok: true; cueIds: string[] } | { ok: false; code: string }> {
    const packageDir = path.join(taskDir, 'package');
    const currentPackageArtifacts = task.artifacts.filter(
      (entry) => entry.kind === 'package' && entry.lifecycle === 'current',
    );
    if (currentPackageArtifacts.length === 0) {
      return { ok: false, code: 'PACKAGE_VERIFY_FAILED' };
    }
    let source: {
      packageRevision?: unknown;
      evidenceSha256?: unknown;
      rulesVersion?: unknown;
      bvid?: unknown;
      episodeNumber?: unknown;
      title?: unknown;
      videoTitle?: unknown;
      uploader?: unknown;
      durationSeconds?: unknown;
      subtitlePath?: unknown;
      subtitleType?: unknown;
      language?: unknown;
    };
    let evidence: { cues?: unknown; chunks?: unknown };
    try {
      source = JSON.parse(
        await fs.readFile(path.join(packageDir, 'source.json'), 'utf8'),
      );
      evidence = JSON.parse(
        await fs.readFile(path.join(packageDir, 'evidence.json'), 'utf8'),
      );
    } catch {
      return { ok: false, code: 'PACKAGE_VERIFY_FAILED' };
    }
    if (
      source.packageRevision !== task.package.revision ||
      source.evidenceSha256 !== task.package.evidenceSha256 ||
      source.rulesVersion !== PACKAGE_RULES_VERSION ||
      !Array.isArray(evidence.cues) ||
      !Array.isArray(evidence.chunks) ||
      typeof source.bvid !== 'string' ||
      typeof source.episodeNumber !== 'number' ||
      typeof source.title !== 'string' ||
      (source.videoTitle !== undefined &&
        typeof source.videoTitle !== 'string') ||
      typeof source.uploader !== 'string' ||
      (source.durationSeconds !== null &&
        typeof source.durationSeconds !== 'number') ||
      typeof source.subtitlePath !== 'string' ||
      typeof source.subtitleType !== 'string' ||
      typeof source.language !== 'string'
    ) {
      return { ok: false, code: 'PACKAGE_VERIFY_FAILED' };
    }
    const chunks = evidence.chunks as EvidenceChunk[];
    const verified = await verifyPackage(packageDir, chunks);
    if (!verified.ok) {
      return { ok: false, code: 'PACKAGE_VERIFY_FAILED' };
    }
    const manifest = new Map(
      currentPackageArtifacts.map((entry) => [
        entry.path.startsWith('package/')
          ? entry.path.slice('package/'.length)
          : path.basename(entry.path),
        { sizeBytes: entry.sizeBytes, sha256: entry.sha256 },
      ]),
    );
    if (
      manifest.size !== verified.value.length ||
      verified.value.some((file) => {
        const expected = manifest.get(file.fileName);
        return (
          !expected ||
          expected.sizeBytes !== file.sizeBytes ||
          expected.sha256 !== file.sha256
        );
      })
    ) {
      return { ok: false, code: 'PACKAGE_VERIFY_FAILED' };
    }
    const recomputed = computeEvidenceFingerprint({
      rulesVersion: source.rulesVersion,
      task: {
        source: {
          bvid: source.bvid,
          episodeNumber: source.episodeNumber,
          title: source.title,
          uploader: source.uploader,
          durationSeconds: source.durationSeconds,
        },
      } as TaskRecord,
      selection: {
        candidate: {
          relativePath: source.subtitlePath,
          subtitleType: source.subtitleType,
          language: source.language,
        },
      } as SubtitleSelection,
      cues: evidence.cues as SubtitleCue[],
      chunks,
    });
    if (recomputed !== task.package.evidenceSha256) {
      return { ok: false, code: 'PACKAGE_VERIFY_FAILED' };
    }
    const cueIds = (evidence.cues as Array<{ id?: unknown }>)
      .map((cue) => cue?.id)
      .filter((id): id is string => typeof id === 'string');
    return { ok: true, cueIds };
  }

  /**
   * Archives the current `notes/final.md` and invalidates its `final-note` artifact.
   * Returns the exact archive target path for rollback, or null when no note existed.
   * On archive failure `task.paths.finalNote` stays unchanged and callers must abort.
   */
  private async invalidateFinalNote(
    task: TaskRecord,
    taskDir: string,
  ): Promise<string | null> {
    const finalNote = task.paths.finalNote;
    const diskNote = path.join(taskDir, FINAL_NOTE_PATH);
    if (!finalNote) {
      // Even when task.json lost track of the note (e.g. after a partial
      // rollback), an existing notes/final.md must be archived before a new
      // validation overwrites it.
      try {
        return await this.archiveFinalNoteFile(diskNote, taskDir, task);
      } catch {
        return null;
      }
    }
    if (this.deps.archiveNote) {
      const archived = await this.deps.archiveNote(taskDir, finalNote);
      if (!archived) {
        return null;
      }
      task.paths.finalNote = null;
      this.markFinalNoteArtifactsSuperseded(task);
      return path.resolve(taskDir, 'archive', 'final.md');
    }
    try {
      const absolute = path.resolve(taskDir, finalNote);
      if (
        finalNote !== FINAL_NOTE_PATH ||
        !absolute.startsWith(path.resolve(taskDir) + path.sep)
      ) {
        return null;
      }
      const archivedTarget = await this.archiveFinalNoteFile(
        absolute,
        taskDir,
        task,
      );
      task.paths.finalNote = null;
      return archivedTarget;
    } catch {
      return null;
    }
  }

  private async archiveFinalNoteFile(
    absolute: string,
    taskDir: string,
    task: TaskRecord,
  ): Promise<string> {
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
    this.markFinalNoteArtifactsSuperseded(task);
    return target;
  }

  private markFinalNoteArtifactsSuperseded(task: TaskRecord): void {
    for (const artifact of task.artifacts) {
      if (artifact.kind === 'final-note' && artifact.lifecycle === 'current') {
        artifact.lifecycle = 'superseded';
      }
    }
  }

  private async restoreFiles(
    previousDraft: string | null,
    archivedTarget: string | null,
    wroteNote: string | null,
    taskDir: string,
  ): Promise<void> {
    if (wroteNote) {
      await fs.rm(path.join(taskDir, wroteNote), { force: true });
    }
    if (archivedTarget) {
      try {
        await atomicWriteText(
          path.join(taskDir, FINAL_NOTE_PATH),
          await fs.readFile(archivedTarget, 'utf8'),
        );
        await fs.rm(archivedTarget, { force: true });
      } catch {
        // Keep the archived copy for manual recovery.
      }
    }
    if (previousDraft === null) {
      await fs.rm(path.join(taskDir, USER_RESULT_PATH), { force: true });
    } else {
      await atomicWriteText(
        path.join(taskDir, USER_RESULT_PATH),
        previousDraft,
      );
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

  private applyRetrySubtitleLanguage(
    task: TaskRecord,
    stageName: PipelineStageName,
    language: unknown,
  ): () => void {
    if (
      language === undefined ||
      stageName !== 'subtitle' ||
      !isSubtitleLanguage(language)
    ) {
      return () => {};
    }
    const record = task as Record<string, unknown>;
    const had = Object.prototype.hasOwnProperty.call(
      record,
      'subtitlePreferredLanguage',
    );
    const previous = record.subtitlePreferredLanguage;
    record.subtitlePreferredLanguage = language;
    return () => {
      if (had) {
        record.subtitlePreferredLanguage = previous;
      } else {
        delete record.subtitlePreferredLanguage;
      }
    };
  }

  private async markRunning(
    task: TaskRecord,
    stageName: PipelineStageName,
  ): Promise<boolean | 'STAGE_BUSY' | 'LOCK_WRITE_FAILED'> {
    const entry = findStage(task, stageName);
    const attempt = await this.nextAttemptNumber(task, stageName);
    const lock = await this.acquireStageLock(task, stageName, attempt);
    if (lock === 'STAGE_BUSY' || lock === 'LOCK_WRITE_FAILED') {
      return lock;
    }
    entry.status = 'running';
    entry.attempt = attempt;
    entry.startedAt = nowIso();
    entry.finishedAt = null;
    entry.code = null;
    entry.message = null;
    entry.retryAction = null;
    task.updatedAt = nowIso();
    try {
      await this.deps.taskStore.updateTask(task);
    } catch (error) {
      await this.releaseStageLock(task.id);
      throw error;
    }
    this.registerActiveRun(task.id, stageName, attempt);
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
      await this.releaseStageLock(taskId);
      this.finishActiveRun(taskId);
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
      const started = await this.markRunning(task, stageName);
      if (started !== true) {
        return;
      }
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
    const settingsLoad = this.deps.loadSettings
      ? await this.deps.loadSettings().catch(() => null)
      : null;
    const settings = settingsLoad?.ok ? settingsLoad.value : null;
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
      if (typeof preferred === 'string' && preferred.trim() !== '') {
        job.subtitleLanguage = preferred;
      } else if (settings && settings.defaultSubtitleLanguage !== 'auto') {
        job.subtitleLanguage = settings.defaultSubtitleLanguage;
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
    const run = this.activeRuns.get(taskId);
    let event: Bili23WorkerEvent;
    if (settings) {
      const qualityAndCommand = {
        videoQualityId: settings.videoQualityId,
        command: this.deps.readCommandSetting
          ? this.deps.readCommandSetting(settings)
          : null,
      };
      const networkAndPaths = {
        proxy: settings.proxy,
        customUserAgent: settings.customUserAgent,
        ffmpegPath: settings.ffmpegPath,
      };
      job.settings = {
        ...(stageName === 'environment'
          ? {
              videoQualityId: qualityAndCommand.videoQualityId,
              ...(qualityAndCommand.command !== null &&
              qualityAndCommand.command !== ''
                ? { command: qualityAndCommand.command }
                : {}),
            }
          : {}),
        ...(stageName === 'material' ? networkAndPaths : {}),
      };
    }
    try {
      if (run && run.cancelled) {
        return await this.applyCancelledOutcome(taskId, stageName);
      }
      event = await this.deps.runJob(job, {
        onCancelReady: (cancel) => {
          const active = this.activeRuns.get(taskId);
          if (!active) {
            return;
          }
          active.cancel = cancel;
          if (active.cancelled) {
            try {
              cancel();
            } catch {
              // The cancellation timeout still settles the run.
            }
          }
        },
      });
    } catch {
      event = {
        jobId: job.jobId,
        kind: 'done',
        ok: false,
        error: getDownloadError('WORKER_CRASHED')!,
        artifacts: [],
      };
    }
    if (run?.cancelled) {
      this.lastEvents.set(taskId, event);
      try {
        return await this.applyCancelledOutcome(taskId, stageName);
      } finally {
        this.lastEvents.delete(taskId);
        await this.releaseStageLock(taskId);
      }
    }
    const stop = await this.applyOutcome(taskId, stageName, event);
    await this.releaseStageLock(taskId);
    return stop;
  }

  private async applyCancelledOutcome(
    taskId: string,
    stageName: PipelineStageName,
  ): Promise<boolean> {
    const info = getDownloadError('DOWNLOAD_CANCELLED')!;
    return this.applyOutcome(taskId, stageName, {
      jobId: `${taskId}:${stageName}:cancelled`,
      kind: 'done',
      ok: false,
      error: info,
      artifacts: [],
    });
  }

  private async applyOutcome(
    taskId: string,
    stageName: PipelineStageName,
    event: Bili23WorkerEvent,
  ): Promise<boolean> {
    const previous = this.applyOutcomeChains.get(taskId) ?? Promise.resolve();
    const holder: { stop: boolean } = { stop: true };
    const next: Promise<void> = previous
      .catch(() => undefined)
      .then(async () => {
        holder.stop = await this.applyOutcomeSerial(taskId, stageName, event);
      });
    this.applyOutcomeChains.set(taskId, next);
    try {
      await next;
      return holder.stop;
    } finally {
      if (this.applyOutcomeChains.get(taskId) === next) {
        this.applyOutcomeChains.delete(taskId);
      }
    }
  }

  private async applyOutcomeSerial(
    taskId: string,
    stageName: PipelineStageName,
    event: Bili23WorkerEvent,
  ): Promise<boolean> {
    const task = await this.deps.taskStore.getTask(taskId);
    if (!task) {
      return true;
    }
    const run = this.activeRuns.get(taskId);
    const cancelled = run?.cancelled === true;
    const stage = findStage(task, stageName);
    stage.finishedAt = nowIso();

    if (cancelled) {
      event = {
        jobId: event.jobId,
        kind: 'done',
        ok: false,
        error: getDownloadError('DOWNLOAD_CANCELLED')!,
        artifacts: [],
      };
    }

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
        if (
          typeof outcome.metadata.videoTitle === 'string' &&
          outcome.metadata.videoTitle.trim().length > 0
        ) {
          task.source.videoTitle = outcome.metadata.videoTitle;
        }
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
        try {
          await this.cleanupOldMaterialAttempts(task, dir);
        } catch (error) {
          // Log but don't fail the stage - cleanup is best-effort
          console.warn('[cleanupOldMaterialAttempts] failed:', error);
        }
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
      if (stageName === 'link') {
        this.enqueueBackgroundMetadata(taskId);
      }
      return false;
    }

    const info =
      getDownloadError(event.error.code) ??
      getEvidenceError(event.error.code) ??
      event.error;
    stage.code = info.code;
    stage.retryAction = info.retryAction;
    // Surface the machine-readable detail (e.g. the specific API error or
    // the rejected media host) next to the human-readable message, so a
    // failed stage in task.json shows why it failed instead of a generic
    // "下载失败。".
    const diagnostic = event.error.diagnostic ?? null;
    stage.message = diagnostic
      ? `${info.message}（${diagnostic}）`
      : info.message;
    stage.status = info.needsUser ? 'needs_user' : 'failed';
    if (cancelled) {
      await this.recordCancelCleanup(task, stageName, stage);
    } else if (stageName === 'material' && event.artifacts.length > 0) {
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

  private async recordCancelCleanup(
    task: TaskRecord,
    stageName: PipelineStageName,
    stage: TaskStage,
  ): Promise<void> {
    const root = await this.deps.taskStore.getTaskRootPath();
    const taskDir = path.join(root, task.id);
    if (stageName === 'material') {
      const attempt = stage.attempt;
      const dir = attemptDirName(attempt);
      const attemptDir = path.join(taskDir, 'source', dir);
      const event = await this.lastMaterialEvent(task.id);
      const prefix = `source/${dir}/`;
      if (event?.kind === 'done' && !event.ok) {
        for (const artifact of event.artifacts) {
          const artifactPath = `${prefix}${artifact.fileName}`;
          const exists = task.artifacts.some(
            (entry) =>
              entry.path === artifactPath && entry.lifecycle === 'partial',
          );
          if (!exists) {
            task.artifacts.push({
              path: artifactPath,
              kind: artifact.kind,
              sizeBytes: artifact.sizeBytes,
              sha256: artifact.sha256,
              lifecycle: 'partial',
            });
          }
        }
      }
      let entries;
      try {
        entries = await fs.readdir(attemptDir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (!entry.isFile()) {
          continue;
        }
        const artifactPath = `${prefix}${entry.name}`;
        if (task.artifacts.some((a) => a.path === artifactPath)) {
          continue;
        }
        const absolute = path.join(attemptDir, entry.name);
        let data: Buffer;
        try {
          data = await fs.readFile(absolute);
        } catch {
          continue;
        }
        const known = artifactPath.endsWith('.mp4')
          ? 'video'
          : artifactPath.endsWith('.srt')
            ? 'subtitle'
            : 'metadata';
        task.artifacts.push({
          path: artifactPath,
          kind: known,
          sizeBytes: data.length,
          sha256: sha256Of(data),
          lifecycle: 'partial',
        });
      }
      return;
    }
    if (stageName === 'package') {
      let entries;
      try {
        entries = await fs.readdir(taskDir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.name.startsWith('package-next-')) {
          await fs.rm(path.join(taskDir, entry.name), {
            recursive: true,
            force: true,
          });
        }
      }
    }
  }

  private lastEvents = new Map<string, Bili23WorkerEvent>();

  private async lastMaterialEvent(
    taskId: string,
  ): Promise<Bili23WorkerEvent | null> {
    return this.lastEvents.get(taskId) ?? null;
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
    const archived = await this.invalidateFinalNote(task, taskDir);
    if (archived === null && task.paths.finalNote !== null) {
      return this.failEvidence(task, 'package', 'PACKAGE_ARCHIVE_FAILED');
    }
    if (!this.swapPackage(taskDir, packageDir, stagingDir)) {
      if (archived) {
        await fs.rm(archived, { force: true });
        task.paths.finalNote = FINAL_NOTE_PATH;
      }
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

  private async verifyPredecessorArtifacts(
    task: TaskRecord,
    stageName: PipelineStageName,
  ): Promise<string[]> {
    const index = CHAIN_ORDER.indexOf(stageName);
    const predecessors = CHAIN_ORDER.slice(0, index);
    if (predecessors.length === 0) {
      return [];
    }
    const root = await this.deps.taskStore.getTaskRootPath();
    const taskDir = path.join(root, task.id);
    const invalidArtifacts = new Set<string>();
    const checkFile = async (
      relative: string,
      expected: { sizeBytes: number; sha256: string } | null,
    ): Promise<void> => {
      const absolute = path.join(taskDir, ...relative.split('/'));
      const resolvedTask = path.resolve(taskDir);
      if (!path.resolve(absolute).startsWith(resolvedTask + path.sep)) {
        invalidArtifacts.add(relative);
        return;
      }
      try {
        const stat = await fs.stat(absolute);
        if (!stat.isFile() || stat.size !== expected?.sizeBytes) {
          invalidArtifacts.add(relative);
          return;
        }
      } catch {
        invalidArtifacts.add(relative);
        return;
      }
      // Stream the digest instead of buffering large video files in memory.
      const digest = createHash('sha256');
      const stream = createReadStream(absolute);
      try {
        for await (const chunk of stream) {
          digest.update(chunk as Buffer);
        }
      } catch {
        invalidArtifacts.add(relative);
        return;
      }
      if (digest.digest('hex') !== expected?.sha256?.toLowerCase()) {
        invalidArtifacts.add(relative);
      }
    };

    if (
      stageName === 'subtitle' ||
      stageName === 'package' ||
      findStage(task, 'material').status === 'succeeded'
    ) {
      if (predecessors.includes('material')) {
        for (const artifact of task.artifacts) {
          if (
            artifact.lifecycle !== 'current' ||
            (artifact.kind !== 'video' && artifact.kind !== 'metadata')
          ) {
            continue;
          }
          if (artifact.kind === 'video' && task.paths.video === null) {
            continue;
          }
          for (const relative of await this.expandArtifactPaths(
            taskDir,
            artifact.path,
          )) {
            await checkFile(relative, {
              sizeBytes: artifact.sizeBytes,
              sha256: artifact.sha256,
            });
          }
        }
      }
    }
    if (predecessors.includes('subtitle')) {
      for (const artifact of task.artifacts) {
        if (artifact.lifecycle !== 'current' || artifact.kind !== 'subtitle') {
          continue;
        }
        await checkFile(artifact.path, {
          sizeBytes: artifact.sizeBytes,
          sha256: artifact.sha256,
        });
      }
    }
    if (predecessors.includes('package')) {
      const packageDir = path.join(taskDir, 'package');
      const files = task.artifacts
        .filter(
          (artifact) =>
            artifact.kind === 'package' && artifact.lifecycle === 'current',
        )
        .map((artifact) => ({
          fileName: artifact.path.replace(/^package\//, ''),
          sizeBytes: artifact.sizeBytes,
          sha256: artifact.sha256,
        }));
      if (files.length > 0) {
        const verified = await verifyPackage(packageDir, undefined, files);
        if (!verified.ok) {
          for (const file of files) {
            invalidArtifacts.add(`package/${file.fileName}`);
          }
        }
      }
    }
    return [...invalidArtifacts];
  }

  private async expandArtifactPaths(
    taskDir: string,
    artifactPath: string,
  ): Promise<string[]> {
    const walked: string[] = [];
    const walk = async (relative: string): Promise<void> => {
      const absolute = path.join(taskDir, ...relative.split('/'));
      try {
        const stat = await fs.stat(absolute);
        if (stat.isDirectory()) {
          const entries = await fs.readdir(absolute, {
            withFileTypes: true,
          });
          if (entries.length === 0) {
            walked.push(relative);
            return;
          }
          for (const entry of entries) {
            await walk(`${relative}/${entry.name}`);
          }
          return;
        }
      } catch {
        // Missing paths are reported through checkFile.
      }
      walked.push(relative);
    };
    await walk(artifactPath);
    return walked;
  }

  private async invalidatePredecessorArtifacts(
    task: TaskRecord,
    stageName: PipelineStageName,
    invalid: string[],
  ): Promise<void> {
    // Reset the earliest affected stage and every downstream stage (D6).
    let earliest = CHAIN_ORDER.length - 1;
    const invalidSet = new Set(invalid);
    for (let i = 0; i < CHAIN_ORDER.length; i += 1) {
      const name = CHAIN_ORDER[i]!;
      const affected = task.artifacts.some((artifact) => {
        const ownsArtifact =
          (name === 'material' &&
            (artifact.kind === 'video' ||
              artifact.kind === 'metadata' ||
              artifact.kind === 'subtitle')) ||
          (name === 'subtitle' && artifact.kind === 'subtitle') ||
          (name === 'package' && artifact.kind === 'package');
        if (!ownsArtifact) {
          return false;
        }
        return [...invalidSet].some(
          (entry) =>
            entry === artifact.path ||
            entry.startsWith(`${artifact.path}/`) ||
            artifact.path.startsWith(`${entry}/`),
        );
      });
      if (affected) {
        earliest = Math.min(earliest, i);
        break;
      }
    }
    const resetNames = new Set<TaskStageName>(
      CHAIN_ORDER.slice(earliest, CHAIN_ORDER.indexOf(stageName) + 1),
    );
    for (const artifact of task.artifacts) {
      if (artifact.lifecycle !== 'current') {
        continue;
      }
      const inResetScope =
        (resetNames.has('material') &&
          (artifact.kind === 'video' ||
            artifact.kind === 'metadata' ||
            artifact.kind === 'subtitle')) ||
        (resetNames.has('subtitle') && artifact.kind === 'subtitle') ||
        (resetNames.has('package') && artifact.kind === 'package');
      if (inResetScope) {
        artifact.lifecycle = 'superseded';
      }
    }
    if (resetNames.has('material')) {
      task.paths.source = null;
      task.paths.video = null;
      task.paths.subtitle = null;
    }
    if (resetNames.has('subtitle')) {
      task.subtitle = {
        path: null,
        language: null,
        subtitleType: null,
        cueCount: 0,
        coveredSeconds: 0,
      };
    }
    if (resetNames.has('package')) {
      task.package = {
        revision: task.package.revision,
        evidenceSha256: null,
        generatedAt: null,
      };
      task.paths.package = null;
    }
    for (const stage of task.stages) {
      if (resetNames.has(stage.name)) {
        stage.status = 'pending';
        stage.code = null;
        stage.message = null;
        stage.retryAction = null;
        stage.startedAt = null;
        stage.finishedAt = null;
      }
    }
    task.updatedAt = nowIso();
    await this.deps.taskStore.updateTask(task);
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
