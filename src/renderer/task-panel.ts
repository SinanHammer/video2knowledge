import type {
  CollectionEpisodeTarget,
  MultiPartSelection,
  VideoCollection,
  VideoPartOption,
} from '../shared/task-contracts.js';
import type {
  BatchCreateCollectionEpisodeResult,
  BatchCreateCollectionEpisodesResult,
  BatchCreatePartResult,
  BatchCreatePartsResult,
  TaskAggregateStatus,
  TaskSummary as SharedTaskSummary,
  TaskVideoMetadata,
} from '../shared/task-schema.js';
import type { SettingsLoadResult } from '../shared/settings-schema.js';
import type {
  Bili23SetupLogEvent,
  FunAsrSetupDoneEvent,
  FunAsrSetupStartResult,
} from '../shared/download-contracts.js';

export type { TaskAggregateStatus, TaskVideoMetadata };

// Legacy fixtures and the renderer may omit newer summary fields; the IPC
// payload always carries status and keeps displayName/metadata optional.
export interface TaskSummary extends Partial<
  Omit<SharedTaskSummary, 'id' | 'bvid' | 'createdAt' | 'currentStage'>
> {
  id: string;
  bvid: string;
  currentStage: string;
  createdAt: string;
}

export interface TaskStageView {
  name: string;
  status: string;
  attempt?: number;
  startedAt?: string | null;
  finishedAt?: string | null;
  code?: string | null;
  message?: string | null;
  retryAction?: string | null;
}

export interface TaskDetail {
  stages: TaskStageView[];
  displayName?: string;
  metadata?: TaskVideoMetadata;
  source?: {
    bvid: string;
    episodeNumber: number;
    durationSeconds: number | null;
    title?: string;
    videoTitle?: string;
    uploader?: string;
  };
  subtitle?: {
    path: string | null;
    language: string | null;
    subtitleType: string | null;
    cueCount: number;
    coveredSeconds: number;
  };
  package?: {
    revision: number;
    evidenceSha256: string | null;
    generatedAt: string | null;
  };
  paths?: {
    package?: string | null;
    subtitle?: string | null;
    video?: string | null;
    result?: string | null;
    finalNote?: string | null;
    source?: string | null;
  };
  result?: {
    status?: 'empty' | 'awaiting_result' | 'invalid' | 'validated';
    userResultPath?: string | null;
    validation?: Record<string, unknown> | null;
  };
  artifacts?: Array<{
    path: string;
    kind: string;
    sizeBytes?: number;
    sha256?: string;
    lifecycle?: string;
  }>;
}

export interface RetryOptions {
  subtitleLanguage?: string;
}

export interface TaskApi {
  createTask(
    source: string,
  ): Promise<
    | { ok: true; created: boolean; task: TaskSummary }
    | { ok: true; selection: MultiPartSelection }
    | { ok: false; code: string; message?: string }
  >;
  createPart(
    source: string,
    episodeNumber: number,
  ): Promise<
    | { ok: true; created: boolean; task: TaskSummary }
    | { ok: false; code: string; message?: string }
  >;
  createParts(
    bvid: string,
    episodeNumbers: number[],
  ): Promise<BatchCreatePartsResult>;
  createCollectionEpisodes(
    episodes: CollectionEpisodeTarget[],
  ): Promise<BatchCreateCollectionEpisodesResult>;
  listTasks(): Promise<
    | {
        ok?: true;
        tasks: TaskSummary[];
        skipped: Array<{ path: string; reason: string }>;
      }
    | { ok: false; code: string; message?: string }
  >;
  chooseTaskRoot?(): Promise<{ ok: boolean; code?: string }>;
  getSettings?: (() => Promise<SettingsLoadResult>) | undefined;
  getTask(
    taskId: string,
  ): Promise<
    | { ok: true; task: TaskDetail; userResultText?: string }
    | { ok: false; code: string }
  >;
  cancelStage(
    taskId: string,
  ): Promise<
    | { ok: true; task: TaskDetail }
    | { ok: false; code: string; message?: string }
  >;
  deleteVideo(
    taskId: string,
  ): Promise<
    | { ok: true; task: TaskDetail }
    | { ok: false; code: string; message?: string }
  >;
  refreshTaskMetadata(
    taskId: string,
  ): Promise<
    | { ok: true; task: TaskDetail }
    | { ok: false; code: string; message?: string }
  >;
  renameTask(
    taskId: string,
    displayName: string,
  ): Promise<
    | { ok: true; task: TaskSummary }
    | { ok: false; code: string; message?: string }
  >;
  deleteTask(
    taskId: string,
  ): Promise<{ ok: true } | { ok: false; code: string; message?: string }>;
  saveUserResult(
    taskId: string,
    markdown: string,
  ): Promise<
    | { ok: true; task: TaskDetail; userResultText: string }
    | { ok: false; code: string; message?: string }
  >;
  validateAndComplete(
    taskId: string,
    markdown: string,
  ): Promise<
    | {
        ok: true;
        task: TaskDetail;
        userResultText: string;
        validation?: {
          valid: true;
          packageRevision: number;
          anchorCount: number;
        };
      }
    | { ok: false; code: string; message?: string }
  >;
  retryTask(
    taskId: string,
    stageName: string,
    options?: RetryOptions,
  ): Promise<
    | { ok: true; task: TaskDetail }
    | { ok: false; code: string; message?: string }
  >;
  transcribeAsr?: (
    taskId: string,
  ) => Promise<
    | { ok: true; task: TaskDetail }
    | { ok: false; code: string; message?: string }
  >;
  funasrSetupStart?: () => Promise<FunAsrSetupStartResult>;
  funasrSetupCancel?: (jobId: string) => Promise<{
    ok: boolean;
    code?: string;
    message?: string;
  }>;
  funasrSetupLog?: (
    callback: (event: Bili23SetupLogEvent) => void,
  ) => () => void;
  funasrSetupDone?: (
    callback: (event: FunAsrSetupDoneEvent) => void,
  ) => () => void;
}

const STAGE_LABELS: Record<string, string> = {
  environment: '环境检查',
  link: '解析链接',
  material: '下载素材',
  subtitle: '选择字幕',
  package: '生成任务包',
  manual: '浏览器人工处理',
  result: '粘贴结果',
};
const STATUS_LABELS: Record<string, string> = {
  pending: '待执行',
  running: '执行中',
  succeeded: '已完成',
  failed: '失败',
  needs_user: '需处理',
};
const SUBTITLE_LABELS: Record<string, string> = {
  auto: '自动',
  zh: '中文',
  en: '英文',
  ja: '日文',
  ko: '韩文',
};
const CHAIN_ORDER = ['environment', 'link', 'material', 'subtitle', 'package'];
const POLL_INTERVAL_MS = 1000;
const TITLE_MAX_CODE_POINTS = 60;
const DESCRIPTION_MAX_CODE_POINTS = 160;
const METADATA_POLL_TIMEOUT_MS = 120_000;
const BVID_PATTERN = /^BV[0-9A-Za-z]+$/;
const PART_LOADING_TEXT = '正在获取分 P…';
const PART_FAILED_TEXT = '分 P 信息获取失败，可点击重试';
const PART_INVALID_BVID_TEXT = '缺少有效的 BV 号，无法创建分 P 任务。';
const COLLECTION_LOADING_TEXT = '正在获取合集信息…';
const COLLECTION_FAILED_TEXT = '合集信息获取失败，可点击重试';

type DetailFetchStatus = 'loading' | 'failed';
type PartAreaStatus = 'hidden' | 'list' | 'loading' | 'failed';
type CollectionAreaStatus = 'hidden' | 'list' | 'loading' | 'failed';

interface PartAreaModel {
  pages: VideoPartOption[];
  status: PartAreaStatus;
  autoFetch: boolean;
}

interface CollectionEpisodeView {
  bvid: string;
  page: number | null;
  pageLabel: string;
  title: string;
  durationSeconds: number;
  valid: boolean;
  key: string;
  canonicalUrl: string | null;
}

interface CollectionSectionView {
  title: string;
  episodes: CollectionEpisodeView[];
}

interface CollectionView {
  id: number;
  title: string;
  sections: CollectionSectionView[];
  totalEpisodes: number;
}

type CollectionReadState =
  | { kind: 'unknown' }
  | { kind: 'none' }
  | { kind: 'ready'; collection: CollectionView };

interface CollectionAreaModel {
  state: CollectionReadState;
  status: CollectionAreaStatus;
}

interface DetailAreaModels {
  partArea: PartAreaModel;
  collectionArea: CollectionAreaModel;
  autoFetch: boolean;
}

function extractCollectionState(
  metadata: TaskVideoMetadata | undefined,
): CollectionReadState {
  if (!metadata || !('collection' in metadata)) {
    return { kind: 'unknown' };
  }
  const raw = metadata.collection as unknown;
  if (raw === null) {
    return { kind: 'none' };
  }
  if (raw === undefined || typeof raw !== 'object' || Array.isArray(raw)) {
    return { kind: 'unknown' };
  }
  const candidate = raw as Partial<VideoCollection>;
  if (
    typeof candidate.id !== 'number' ||
    !Number.isSafeInteger(candidate.id) ||
    candidate.id <= 0
  ) {
    return { kind: 'unknown' };
  }
  if (
    typeof candidate.title !== 'string' ||
    candidate.title.trim().length === 0
  ) {
    return { kind: 'unknown' };
  }
  if (!Array.isArray(candidate.sections) || candidate.sections.length === 0) {
    return { kind: 'unknown' };
  }
  const sections: CollectionSectionView[] = [];
  let totalEpisodes = 0;
  for (const rawSection of candidate.sections) {
    if (
      !rawSection ||
      typeof rawSection !== 'object' ||
      Array.isArray(rawSection)
    ) {
      continue;
    }
    const section = rawSection as unknown as Record<string, unknown>;
    if (
      typeof section.title !== 'string' ||
      section.title.trim().length === 0 ||
      !Array.isArray(section.episodes)
    ) {
      continue;
    }
    const episodes: CollectionEpisodeView[] = [];
    for (const rawEpisode of section.episodes) {
      if (
        !rawEpisode ||
        typeof rawEpisode !== 'object' ||
        Array.isArray(rawEpisode)
      ) {
        continue;
      }
      const episode = rawEpisode as Record<string, unknown>;
      const bvid = typeof episode.bvid === 'string' ? episode.bvid.trim() : '';
      if (!BVID_PATTERN.test(bvid)) {
        continue;
      }
      const title =
        typeof episode.title === 'string' ? episode.title.trim() : '';
      if (!title) {
        continue;
      }
      const durationSeconds = episode.durationSeconds;
      if (
        typeof durationSeconds !== 'number' ||
        !Number.isFinite(durationSeconds) ||
        durationSeconds <= 0
      ) {
        continue;
      }
      const rawPage = episode.page;
      const pageValid =
        typeof rawPage === 'number' &&
        Number.isSafeInteger(rawPage) &&
        rawPage > 0;
      const page = pageValid ? rawPage : null;
      const pageLabel = pageValid
        ? String(page)
        : rawPage === undefined || rawPage === null
          ? '?'
          : String(rawPage);
      episodes.push({
        bvid,
        page,
        pageLabel,
        title,
        durationSeconds,
        valid: pageValid,
        key: `${bvid}?p=${pageLabel}`,
        canonicalUrl: page !== null ? canonicalPartUrl(bvid, page) : null,
      });
      totalEpisodes += 1;
    }
    if (episodes.length > 0) {
      sections.push({ title: section.title.trim(), episodes });
    }
  }
  if (sections.length === 0) {
    return { kind: 'unknown' };
  }
  return {
    kind: 'ready',
    collection: {
      id: candidate.id,
      title: candidate.title.trim(),
      sections,
      totalEpisodes,
    },
  };
}

function extractValidPages(
  metadata: TaskVideoMetadata | undefined,
): VideoPartOption[] {
  if (!metadata || !Array.isArray(metadata.pages)) {
    return [];
  }
  const seen = new Set<number>();
  const pages: VideoPartOption[] = [];
  for (const raw of metadata.pages) {
    if (raw === null || typeof raw !== 'object') {
      continue;
    }
    const candidate = raw as Partial<VideoPartOption>;
    if (
      typeof candidate.episodeNumber !== 'number' ||
      !Number.isSafeInteger(candidate.episodeNumber) ||
      candidate.episodeNumber <= 0
    ) {
      continue;
    }
    if (typeof candidate.title !== 'string') {
      continue;
    }
    if (
      typeof candidate.durationSeconds !== 'number' ||
      !Number.isFinite(candidate.durationSeconds) ||
      candidate.durationSeconds <= 0
    ) {
      continue;
    }
    if (seen.has(candidate.episodeNumber)) {
      continue;
    }
    seen.add(candidate.episodeNumber);
    pages.push({
      episodeNumber: candidate.episodeNumber,
      title: candidate.title,
      durationSeconds: candidate.durationSeconds,
    });
  }
  pages.sort((a, b) => a.episodeNumber - b.episodeNumber);
  return pages;
}

function canonicalPartUrl(bvid: string, episodeNumber: number): string {
  return `https://www.bilibili.com/video/${bvid}?p=${episodeNumber}`;
}
const METADATA_FAILED_HINT = '信息获取失败，可点击「刷新信息」重试';
const UNCATEGORIZED = '未分类';
const STATUS_FILTER_OPTIONS: ReadonlyArray<{
  value: TaskAggregateStatus | '';
  label: string;
}> = [
  { value: '', label: '全部' },
  { value: 'pending', label: '待执行' },
  { value: 'running', label: '执行中' },
  { value: 'failed', label: '失败' },
  { value: 'needs_user', label: '需处理' },
  { value: 'completed', label: '已完成' },
];

let taskPanelInstance = 0;

function nonEmpty(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

function truncateLabel(value: string): string {
  const points = [...value];
  return points.length > TITLE_MAX_CODE_POINTS
    ? `${points.slice(0, TITLE_MAX_CODE_POINTS).join('')}…`
    : value;
}

function taskLabel(task: TaskSummary): string {
  const base = nonEmpty(task.displayName) || nonEmpty(task.title);
  if (base) {
    return truncateLabel(base);
  }
  return task.episodeNumber
    ? `${task.bvid} · P${task.episodeNumber}`
    : task.bvid;
}

function defaultTaskLabel(task: TaskSummary): string {
  const title = nonEmpty(task.title);
  if (title) {
    return truncateLabel(title);
  }
  return task.episodeNumber
    ? `${task.bvid} · P${task.episodeNumber}`
    : task.bvid;
}

function taskFullName(task: TaskSummary): string {
  const displayName = nonEmpty(task.displayName);
  if (displayName) {
    return displayName;
  }
  const title = nonEmpty(task.title);
  if (title) {
    return title;
  }
  return taskLabel(task);
}

function taskCategory(task: TaskSummary): string {
  return nonEmpty(task.metadata?.mainCategory) || UNCATEGORIZED;
}

function displayableParentTitle(
  videoTitle: string | null | undefined,
  taskTitle: string | null | undefined,
): string {
  const parent = nonEmpty(videoTitle);
  return parent && parent !== nonEmpty(taskTitle) ? parent : '';
}

function summarySignature(task: TaskSummary | undefined): string {
  if (!task) {
    return '';
  }
  const metadata = task.metadata;
  return [
    task.displayName ?? '',
    task.title ?? '',
    task.videoTitle ?? '',
    metadata ? `${metadata.lastAttemptAt}|${metadata.status}` : 'none',
  ].join('\u0000');
}

function detailEffectiveName(
  detail: TaskDetail,
  summary: TaskSummary | undefined,
  taskId: string,
): string {
  const displayName =
    nonEmpty(detail.displayName) || nonEmpty(summary?.displayName);
  if (displayName) {
    return displayName;
  }
  const title = nonEmpty(detail.source?.title) || nonEmpty(summary?.title);
  if (title) {
    return title;
  }
  const bvid = nonEmpty(detail.source?.bvid) || nonEmpty(summary?.bvid);
  if (bvid) {
    const episodeNumber =
      detail.source?.episodeNumber ?? summary?.episodeNumber;
    return episodeNumber ? `${bvid} · P${episodeNumber}` : bvid;
  }
  return taskId;
}

function formatDuration(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    return '—';
  }
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

function formatStatValue(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? String(value)
    : '—';
}

function sortCategoryNames(names: Iterable<string>): string[] {
  return [...new Set(names)].sort((a, b) => {
    if (a === UNCATEGORIZED && b !== UNCATEGORIZED) {
      return 1;
    }
    if (b === UNCATEGORIZED && a !== UNCATEGORIZED) {
      return -1;
    }
    return a.localeCompare(b, 'zh-Hans-CN');
  });
}

function replaceSelectOptions(
  select: HTMLSelectElement,
  options: ReadonlyArray<{ value: string; label: string }>,
  selected: string,
): string {
  select.innerHTML = '';
  for (const option of options) {
    const node = document.createElement('option');
    node.value = option.value;
    node.textContent = option.label;
    select.append(node);
  }
  const next = options.some((option) => option.value === selected)
    ? selected
    : '';
  select.value = next;
  return next;
}

function packageChunkCount(detail: TaskDetail): number {
  return (detail.artifacts ?? [])
    .filter(
      (entry) => entry.kind === 'package' && entry.lifecycle === 'current',
    )
    .filter((entry) => /^package\/evidence\/CHUNK-\d+\.md$/.test(entry.path))
    .length;
}

export function renderTaskPanel(
  container: HTMLElement,
  api: TaskApi,
  hooks?: {
    onActiveTaskChange?: (
      taskId: string | null,
      chunkCount: number | null,
    ) => void;
  },
): void {
  const tasks: TaskSummary[] = [];
  let skipped: Array<{ path: string; reason: string }> = [];
  let activeTaskId: string | null = null;
  let resultEditorTaskId: string | null = null;
  let resultEditor: HTMLTextAreaElement | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let metadataPollTimer: ReturnType<typeof setInterval> | null = null;
  let metadataProgressAt = Date.now();
  let metadataPendingIds = new Set<string>();
  let metadataPollingPaused = false;
  let metadataRefreshingTaskId: string | null = null;
  const detailFetchByTaskId = new Map<string, DetailFetchStatus>();
  let singlePartAction: {
    taskId: string;
    episodeNumber: number;
    token: number;
  } | null = null;
  let singlePartRequestToken = 0;
  const selectedPartEpisodes = new Set<number>();
  let batchSubmission: {
    taskId: string;
    token: number;
    epoch: number;
  } | null = null;
  let batchRequestToken = 0;
  let batchResults: BatchCreatePartResult[] = [];
  let batchResultsTaskId: string | null = null;
  const singleCollectionActions = new Map<
    string,
    { key: string; token: number }
  >();
  let singleCollectionRequestToken = 0;
  const selectedCollectionKeys = new Set<string>();
  const collectionSubmissions = new Map<
    string,
    { token: number; epoch: number }
  >();
  let collectionRequestToken = 0;
  let collectionResults: BatchCreateCollectionEpisodeResult[] = [];
  let collectionResultsTaskId: string | null = null;
  let expandedDescriptionTaskId: string | null = null;
  let activeSummarySignature = '';
  let currentDetail: {
    taskId: string;
    detail: TaskDetail;
    userResultText: string | undefined;
  } | null = null;
  let actionMode: 'idle' | 'rename' | 'confirm-delete' = 'idle';
  let actionPending = false;
  let renameDraft = '';
  let actionRequestToken = 0;
  let createState: 'idle' | 'probing' | 'selecting' | 'submitting' = 'idle';
  let createRequestToken = 0;
  let createSourceSnapshot = '';
  let createSelection: MultiPartSelection | null = null;
  let selectedPartEpisode: number | null = null;
  let listRequestToken = 0;
  let detailRequestToken = 0;
  let stateEpoch = 0;
  const deletedTaskIds = new Set<string>();
  const deleteFailedTaskIds = new Set<string>();
  let closed = false;
  let searchQuery = '';
  let mainCategoryFilter = '';
  let subCategoryFilter = '';
  let statusFilter: TaskAggregateStatus | '' = '';
  interface AsrSetupViewState {
    jobId: string;
    status: 'running' | 'succeeded' | 'failed';
    code: string | null;
    message: string | null;
    environmentReady: boolean;
    logs: string[];
  }
  let asrSetupState: AsrSetupViewState | null = null;
  let asrSetupLogElement: HTMLElement | null = null;
  let asrSetupUnsubLog: (() => void) | null = null;
  let asrSetupUnsubDone: (() => void) | null = null;
  const idPrefix = `task-panel-${(taskPanelInstance += 1)}`;
  container.innerHTML = '';

  const holder = window as unknown as {
    __taskPanelCleanup?: () => void;
  };
  holder.__taskPanelCleanup = () => {
    closed = true;
    actionMode = 'idle';
    actionPending = false;
    renameDraft = '';
    actionRequestToken += 1;
    createState = 'idle';
    createRequestToken += 1;
    createSourceSnapshot = '';
    createSelection = null;
    selectedPartEpisode = null;
    singlePartAction = null;
    singlePartRequestToken += 1;
    selectedPartEpisodes.clear();
    batchSubmission = null;
    batchRequestToken += 1;
    batchResults = [];
    batchResultsTaskId = null;
    singleCollectionActions.clear();
    singleCollectionRequestToken += 1;
    selectedCollectionKeys.clear();
    collectionSubmissions.clear();
    collectionRequestToken += 1;
    collectionResults = [];
    collectionResultsTaskId = null;
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (metadataPollTimer !== null) {
      clearInterval(metadataPollTimer);
      metadataPollTimer = null;
    }
    asrSetupUnsubLog?.();
    asrSetupUnsubLog = null;
    asrSetupUnsubDone?.();
    asrSetupUnsubDone = null;
    asrSetupState = null;
    asrSetupLogElement = null;
  };

  const form = document.createElement('form');
  form.dataset.testid = 'task-form';
  form.className = 'task-form';
  const input = document.createElement('input');
  input.dataset.testid = 'source-input';
  input.placeholder = '输入 BV 号、B 站 URL 或短链';
  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.className = 'primary';
  submit.textContent = '创建任务';
  form.append(input, submit);

  const errorRegion = document.createElement('p');
  errorRegion.dataset.testid = 'task-error';
  errorRegion.className = 'task-error';
  errorRegion.setAttribute('role', 'alert');

  const partPanel = document.createElement('div');
  partPanel.dataset.testid = 'part-panel';
  partPanel.className = 'part-panel';
  partPanel.hidden = true;

  // Renderer-side recovery entry for a lost task root: renders inside the task
  // panel so the last known task list stays visible while the user picks a root.
  const rootRecovery = document.createElement('div');
  rootRecovery.dataset.testid = 'root-unavailable-recovery';
  rootRecovery.className = 'root-recovery';
  rootRecovery.hidden = true;
  const rootRecoveryMessage = document.createElement('p');
  rootRecoveryMessage.dataset.testid = 'root-unavailable-message';
  rootRecoveryMessage.textContent = '任务根目录不可用，请重新选择任务根目录。';
  const rootRecoveryButton = document.createElement('button');
  rootRecoveryButton.type = 'button';
  rootRecoveryButton.dataset.testid = 'root-recovery-choose';
  rootRecoveryButton.textContent = '重新选择任务根目录';
  rootRecoveryButton.addEventListener('click', () => {
    const choose = (): Promise<{ ok: boolean; code?: string }> => {
      if (api.chooseTaskRoot) {
        return api.chooseTaskRoot();
      }
      return Promise.resolve({ ok: false, code: 'ROOT_UNAVAILABLE' });
    };
    void choose()
      .then((result) => {
        if (closed) {
          return;
        }
        if (result.ok) {
          rootRecovery.hidden = true;
          errorRegion.textContent = '';
          void refreshList();
          return;
        }
        rootRecoveryMessage.textContent = `${result.code ?? 'ROOT_UNAVAILABLE'}: 请重新选择任务根目录。`;
      })
      .catch((error) => {
        rootRecoveryMessage.textContent = `选择任务根目录失败: ${(error as Error).message}`;
      });
  });
  rootRecovery.append(rootRecoveryMessage, rootRecoveryButton);

  const showRootUnavailable = (message?: string): void => {
    rootRecovery.hidden = false;
    if (message) {
      rootRecoveryMessage.textContent = message;
    }
    errorRegion.textContent =
      message ?? '任务根目录不可用，请重新选择任务根目录。';
  };
  const hideRootUnavailable = (): void => {
    rootRecovery.hidden = true;
  };

  function syncCreateUi(): void {
    const busy = createState !== 'idle';
    input.disabled = busy;
    submit.disabled = busy;
    renderPartPanel();
  }

  function resetCreateToIdle(): void {
    createRequestToken += 1;
    createState = 'idle';
    createSourceSnapshot = '';
    createSelection = null;
    selectedPartEpisode = null;
    syncCreateUi();
  }

  function cancelPartSelection(): void {
    if (createState !== 'selecting') {
      return;
    }
    errorRegion.textContent = '';
    resetCreateToIdle();
  }

  function submitSelectedPart(): void {
    if (createState !== 'selecting' || selectedPartEpisode === null) {
      return;
    }
    const selected = selectedPartEpisode;
    const snapshot = createSourceSnapshot;
    const requestToken = (createRequestToken += 1);
    createState = 'submitting';
    errorRegion.textContent = '';
    syncCreateUi();
    void api
      .createPart(snapshot, selected)
      .then((result) => {
        if (
          closed ||
          requestToken !== createRequestToken ||
          createState !== 'submitting'
        ) {
          return;
        }
        if (!result.ok) {
          if (result.code === 'ROOT_UNAVAILABLE') {
            resetCreateToIdle();
            showRootUnavailable(result.message);
            return;
          }
          createState = 'selecting';
          errorRegion.textContent = `${result.code}: ${result.message ?? '无法创建任务'}`;
          syncCreateUi();
          return;
        }
        const created = result.created;
        const task = result.task;
        resetCreateToIdle();
        if (created) {
          tasks.unshift(task);
          input.value = '';
          metadataPollingPaused = false;
        }
        renderTasks();
        if (activeTaskId === task.id) {
          void loadDetail(task.id);
        } else {
          openTask(task.id);
        }
        void refreshList();
      })
      .catch((error) => {
        if (
          closed ||
          requestToken !== createRequestToken ||
          createState !== 'submitting'
        ) {
          return;
        }
        createState = 'selecting';
        errorRegion.textContent = `创建任务失败: ${(error as Error).message}`;
        syncCreateUi();
      });
  }

  function renderPartPanel(): void {
    partPanel.innerHTML = '';
    if (createState === 'idle') {
      partPanel.hidden = true;
      return;
    }
    partPanel.hidden = false;
    if (createState === 'probing') {
      const probing = document.createElement('p');
      probing.dataset.testid = 'part-probing';
      probing.className = 'part-probing';
      probing.textContent = '正在查询分 P…';
      partPanel.append(probing);
      return;
    }
    const selection = createSelection;
    if (!selection) {
      partPanel.hidden = true;
      return;
    }
    const section = document.createElement('section');
    section.dataset.testid = 'part-selection';
    section.className = 'part-selection';
    const videoTitle = document.createElement('p');
    videoTitle.dataset.testid = 'part-video-title';
    videoTitle.className = 'part-video-title';
    videoTitle.textContent = selection.videoTitle;
    videoTitle.title = selection.videoTitle;
    const fieldset = document.createElement('fieldset');
    fieldset.className = 'part-options';
    const legend = document.createElement('legend');
    legend.textContent = '选择分 P';
    fieldset.append(legend);
    const radioName = `${idPrefix}-part`;
    const submitting = createState === 'submitting';
    const pages = [...selection.pages].sort(
      (a, b) => a.episodeNumber - b.episodeNumber,
    );
    for (const page of pages) {
      const row = document.createElement('label');
      row.className = 'part-option';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = radioName;
      radio.value = String(page.episodeNumber);
      radio.dataset.testid = `part-option-${page.episodeNumber}`;
      radio.checked = selectedPartEpisode === page.episodeNumber;
      radio.disabled = submitting;
      radio.addEventListener('change', () => {
        if (createState !== 'selecting' || !radio.checked) {
          return;
        }
        selectedPartEpisode = page.episodeNumber;
        const createButton = partPanel.querySelector<HTMLButtonElement>(
          '[data-testid="part-create"]',
        );
        if (createButton) {
          createButton.disabled = false;
        }
      });
      const index = document.createElement('span');
      index.className = 'part-option-index';
      index.textContent = `P${page.episodeNumber}`;
      const title = document.createElement('span');
      title.className = 'part-option-title';
      title.textContent = page.title;
      title.title = page.title;
      const duration = document.createElement('span');
      duration.className = 'part-option-duration';
      duration.textContent = formatDuration(page.durationSeconds);
      row.append(radio, index, title, duration);
      const canonicalUrl = `https://www.bilibili.com/video/${selection.bvid}?p=${page.episodeNumber}`;
      if (tasks.some((task) => task.canonicalUrl === canonicalUrl)) {
        const existing = document.createElement('span');
        existing.dataset.testid = `part-existing-${page.episodeNumber}`;
        existing.className = 'part-existing';
        existing.textContent = '已有任务';
        row.append(existing);
      }
      fieldset.append(row);
    }
    const actions = document.createElement('div');
    actions.className = 'part-actions';
    const createButton = document.createElement('button');
    createButton.type = 'button';
    createButton.dataset.testid = 'part-create';
    createButton.className = 'primary';
    createButton.textContent = submitting ? '创建中…' : '创建任务';
    createButton.disabled = submitting || selectedPartEpisode === null;
    createButton.addEventListener('click', () => submitSelectedPart());
    const cancelButton = document.createElement('button');
    cancelButton.type = 'button';
    cancelButton.dataset.testid = 'part-cancel';
    cancelButton.textContent = '取消';
    cancelButton.disabled = submitting;
    cancelButton.addEventListener('click', () => cancelPartSelection());
    actions.append(createButton, cancelButton);
    section.append(videoTitle, fieldset, actions);
    partPanel.append(section);
  }

  const controls = document.createElement('div');
  controls.className = 'task-controls';
  controls.dataset.testid = 'task-controls';
  const searchLabel = document.createElement('label');
  searchLabel.className = 'task-search-label';
  searchLabel.htmlFor = `${idPrefix}-search`;
  searchLabel.textContent = '搜索任务';
  const searchInput = document.createElement('input');
  searchInput.id = `${idPrefix}-search`;
  searchInput.type = 'search';
  searchInput.dataset.testid = 'task-search';
  searchInput.placeholder = '标题、BV 号、UP 主、标签或分区';
  searchInput.value = searchQuery;
  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value;
    renderTasks();
  });
  const filters = document.createElement('div');
  filters.className = 'task-filters';

  const mainFilterLabel = document.createElement('label');
  mainFilterLabel.htmlFor = `${idPrefix}-main-category`;
  mainFilterLabel.textContent = '主分区';
  const mainFilter = document.createElement('select');
  mainFilter.id = `${idPrefix}-main-category`;
  mainFilter.dataset.testid = 'task-filter-main-category';
  mainFilter.addEventListener('change', () => {
    mainCategoryFilter = mainFilter.value;
    renderTasks();
  });

  const subFilterLabel = document.createElement('label');
  subFilterLabel.htmlFor = `${idPrefix}-sub-category`;
  subFilterLabel.textContent = '子分区';
  const subFilter = document.createElement('select');
  subFilter.id = `${idPrefix}-sub-category`;
  subFilter.dataset.testid = 'task-filter-sub-category';
  subFilter.addEventListener('change', () => {
    subCategoryFilter = subFilter.value;
    renderTasks();
  });

  const statusFilterLabel = document.createElement('label');
  statusFilterLabel.htmlFor = `${idPrefix}-status`;
  statusFilterLabel.textContent = '状态';
  const statusFilterSelect = document.createElement('select');
  statusFilterSelect.id = `${idPrefix}-status`;
  statusFilterSelect.dataset.testid = 'task-filter-status';
  for (const option of STATUS_FILTER_OPTIONS) {
    const node = document.createElement('option');
    node.value = option.value;
    node.textContent = option.label;
    statusFilterSelect.append(node);
  }
  statusFilterSelect.addEventListener('change', () => {
    statusFilter = statusFilterSelect.value as TaskAggregateStatus | '';
    renderTasks();
  });

  const clearFilters = document.createElement('button');
  clearFilters.type = 'button';
  clearFilters.dataset.testid = 'task-filter-clear';
  clearFilters.className = 'task-filter-clear';
  clearFilters.textContent = '清空筛选';
  clearFilters.addEventListener('click', () => {
    searchQuery = '';
    mainCategoryFilter = '';
    subCategoryFilter = '';
    statusFilter = '';
    searchInput.value = '';
    renderTasks();
  });
  filters.append(
    mainFilterLabel,
    mainFilter,
    subFilterLabel,
    subFilter,
    statusFilterLabel,
    statusFilterSelect,
    clearFilters,
  );
  controls.append(searchLabel, searchInput, filters);

  const list = document.createElement('ul');
  list.dataset.testid = 'task-list';
  list.className = 'task-list';
  const skippedList = document.createElement('ul');
  skippedList.dataset.testid = 'skipped-task-list';
  skippedList.className = 'skipped-list';
  const actionBar = document.createElement('div');
  actionBar.className = 'task-actions';
  actionBar.hidden = true;
  const detailRegion = document.createElement('section');
  detailRegion.dataset.testid = 'task-detail';
  detailRegion.className = 'task-detail';

  function renderSkipped(): void {
    skippedList.innerHTML = '';
    for (const item of skipped) {
      const entry = document.createElement('li');
      entry.dataset.testid = 'skipped-task-item';
      entry.className = 'skipped-task-item';
      const label =
        item.reason === 'future-version'
          ? '需升级应用查看该任务记录'
          : '任务记录损坏，已跳过且不修改原文件';
      entry.textContent = `${label}: ${item.path}`;
      skippedList.append(entry);
    }
  }

  function resetActionState(): void {
    actionMode = 'idle';
    actionPending = false;
    renameDraft = '';
    actionRequestToken += 1;
  }

  function partOperationInFlight(): boolean {
    return singlePartAction !== null || batchSubmission !== null;
  }

  function collectionOperationInFlight(taskId: string): boolean {
    return (
      singleCollectionActions.has(taskId) || collectionSubmissions.has(taskId)
    );
  }

  function clearPartSelectionAndResults(): void {
    selectedPartEpisodes.clear();
    batchResults = [];
    batchResultsTaskId = null;
  }

  function clearCollectionSelectionAndResults(): void {
    selectedCollectionKeys.clear();
    collectionResults = [];
    collectionResultsTaskId = null;
  }

  function forgetTaskPartState(taskId: string): void {
    detailFetchByTaskId.delete(taskId);
    if (singlePartAction?.taskId === taskId) {
      singlePartAction = null;
      singlePartRequestToken += 1;
    }
    if (batchResultsTaskId === taskId) {
      batchResults = [];
      batchResultsTaskId = null;
    }
    if (singleCollectionActions.delete(taskId)) {
      singleCollectionRequestToken += 1;
    }
    if (collectionSubmissions.delete(taskId)) {
      collectionRequestToken += 1;
    }
    if (collectionResultsTaskId === taskId) {
      collectionResults = [];
      collectionResultsTaskId = null;
    }
  }

  function clearSelectedTask(taskId: string | null): void {
    activeTaskId = null;
    activeSummarySignature = '';
    currentDetail = null;
    resultEditor = null;
    resultEditorTaskId = null;
    detailRegion.innerHTML = '';
    stopPolling();
    expandedDescriptionTaskId = null;
    clearPartSelectionAndResults();
    clearCollectionSelectionAndResults();
    if (taskId !== null) {
      forgetTaskPartState(taskId);
    }
    if (taskId !== null && metadataRefreshingTaskId === taskId) {
      metadataRefreshingTaskId = null;
    }
    hooks?.onActiveTaskChange?.(null, null);
  }

  function renderActionBar(): void {
    const taskId = activeTaskId;
    if (taskId === null || deletedTaskIds.has(taskId)) {
      actionBar.hidden = true;
      delete actionBar.dataset.testid;
      actionBar.innerHTML = '';
      return;
    }
    actionBar.hidden = false;
    actionBar.dataset.testid = 'task-actions';
    actionBar.innerHTML = '';
    const summary = tasks.find((task) => task.id === taskId);

    if (actionMode === 'rename') {
      const editor = document.createElement('div');
      editor.className = 'task-rename-editor';
      const renameInput = document.createElement('input');
      renameInput.type = 'text';
      renameInput.dataset.testid = 'task-rename-input';
      renameInput.value = renameDraft;
      renameInput.placeholder = summary ? defaultTaskLabel(summary) : '';
      renameInput.disabled = actionPending;
      renameInput.addEventListener('input', () => {
        renameDraft = renameInput.value;
      });
      renameInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          submitRename(taskId);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          cancelAction();
        }
      });
      const save = document.createElement('button');
      save.type = 'button';
      save.dataset.testid = 'task-rename-save';
      save.textContent = '保存';
      save.disabled = actionPending;
      save.addEventListener('click', () => submitRename(taskId));
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.dataset.testid = 'task-rename-cancel';
      cancel.textContent = '取消';
      cancel.disabled = actionPending;
      cancel.addEventListener('click', () => cancelAction());
      editor.append(renameInput, save, cancel);
      actionBar.append(editor);
      return;
    }

    if (actionMode === 'confirm-delete') {
      const warning = document.createElement('span');
      warning.dataset.testid = 'task-delete-warning';
      warning.className = 'task-delete-warning';
      warning.textContent = '删除后不可恢复，将删除该任务的整个目录。';
      const confirm = document.createElement('button');
      confirm.type = 'button';
      confirm.dataset.testid = 'task-delete-confirm';
      confirm.className = 'danger';
      confirm.textContent = '确认删除';
      confirm.disabled = actionPending;
      confirm.addEventListener('click', () => confirmDelete(taskId));
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.dataset.testid = 'task-delete-cancel';
      cancel.textContent = '取消';
      cancel.disabled = actionPending;
      cancel.addEventListener('click', () => cancelAction());
      actionBar.append(warning, confirm, cancel);
      return;
    }

    const rename = document.createElement('button');
    rename.type = 'button';
    rename.dataset.testid = 'task-rename';
    rename.textContent = '重命名';
    rename.addEventListener('click', () => beginRename(taskId));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.dataset.testid = 'task-delete';
    remove.className = 'danger';
    remove.textContent = '删除任务';
    remove.addEventListener('click', () => beginDeleteConfirm(taskId));
    actionBar.append(rename, remove);
  }

  function beginRename(taskId: string): void {
    if (activeTaskId !== taskId) {
      return;
    }
    errorRegion.textContent = '';
    actionMode = 'rename';
    actionPending = false;
    renameDraft = tasks.find((task) => task.id === taskId)?.displayName ?? '';
    renderActionBar();
    actionBar
      .querySelector<HTMLInputElement>('[data-testid="task-rename-input"]')
      ?.focus();
  }

  function beginDeleteConfirm(taskId: string): void {
    if (activeTaskId !== taskId) {
      return;
    }
    errorRegion.textContent = '';
    actionMode = 'confirm-delete';
    actionPending = false;
    renderActionBar();
  }

  function cancelAction(): void {
    resetActionState();
    renderActionBar();
  }

  function submitRename(taskId: string): void {
    if (activeTaskId !== taskId || actionPending) {
      return;
    }
    const inputEl = actionBar.querySelector<HTMLInputElement>(
      '[data-testid="task-rename-input"]',
    );
    renameDraft = inputEl ? inputEl.value : renameDraft;
    const requestToken = (actionRequestToken += 1);
    const requestEpoch = stateEpoch;
    actionPending = true;
    errorRegion.textContent = '';
    renderActionBar();
    void api
      .renameTask(taskId, renameDraft)
      .then((result) => {
        if (closed) {
          return;
        }
        if (result.ok) {
          applyRenamedTask(taskId, result.task);
          return;
        }
        if (
          requestToken !== actionRequestToken ||
          activeTaskId !== taskId ||
          requestEpoch !== stateEpoch ||
          deletedTaskIds.has(taskId)
        ) {
          return;
        }
        actionPending = false;
        errorRegion.textContent = `${result.code}: ${result.message ?? ''}`;
        if (result.code === 'ROOT_UNAVAILABLE') {
          showRootUnavailable(result.message);
        }
        renderActionBar();
      })
      .catch((error) => {
        if (
          closed ||
          requestToken !== actionRequestToken ||
          activeTaskId !== taskId
        ) {
          return;
        }
        actionPending = false;
        errorRegion.textContent = `重命名失败: ${(error as Error).message}`;
        renderActionBar();
      });
  }

  function applyRenamedTask(taskId: string, updated: TaskSummary): void {
    if (deletedTaskIds.has(taskId)) {
      return;
    }
    const index = tasks.findIndex((task) => task.id === taskId);
    if (index >= 0) {
      tasks[index] = updated;
    }
    if (activeTaskId !== taskId) {
      // The rename was saved for a task the user is no longer viewing:
      // reconcile the list and drop any list response started before the save.
      renderTasks();
      void refreshList();
      return;
    }
    if (currentDetail && currentDetail.taskId === taskId) {
      const nextDetail: TaskDetail = { ...currentDetail.detail };
      if (updated.displayName) {
        nextDetail.displayName = updated.displayName;
      } else {
        delete nextDetail.displayName;
      }
      currentDetail = { ...currentDetail, detail: nextDetail };
    }
    stateEpoch += 1;
    detailRequestToken += 1;
    resetActionState();
    activeSummarySignature = summarySignature(
      tasks.find((task) => task.id === taskId),
    );
    renderTasks();
    if (currentDetail?.taskId === taskId) {
      renderDetail(taskId, currentDetail.detail, currentDetail.userResultText);
    }
  }

  function confirmDelete(taskId: string): void {
    if (activeTaskId !== taskId || actionPending) {
      return;
    }
    const requestToken = (actionRequestToken += 1);
    const requestEpoch = stateEpoch;
    actionPending = true;
    errorRegion.textContent = '';
    renderActionBar();
    void api
      .deleteTask(taskId)
      .then((result) => {
        if (closed) {
          return;
        }
        if (result.ok) {
          removeTaskAfterDelete(taskId);
          return;
        }
        if (
          requestToken !== actionRequestToken ||
          activeTaskId !== taskId ||
          requestEpoch !== stateEpoch ||
          deletedTaskIds.has(taskId)
        ) {
          return;
        }
        actionPending = false;
        errorRegion.textContent = `${result.code}: ${result.message ?? ''}`;
        if (result.code === 'ROOT_UNAVAILABLE') {
          showRootUnavailable(result.message);
        }
        if (result.code === 'DELETE_TASK_FAILED') {
          deleteFailedTaskIds.add(taskId);
          renderActionBar();
          void refreshList();
          return;
        }
        renderActionBar();
      })
      .catch((error) => {
        if (
          closed ||
          requestToken !== actionRequestToken ||
          activeTaskId !== taskId
        ) {
          return;
        }
        actionPending = false;
        errorRegion.textContent = `删除任务失败: ${(error as Error).message}`;
        renderActionBar();
      });
  }

  function removeTaskAfterDelete(taskId: string): void {
    deletedTaskIds.add(taskId);
    deleteFailedTaskIds.delete(taskId);
    forgetTaskPartState(taskId);
    const index = tasks.findIndex((task) => task.id === taskId);
    if (index >= 0) {
      tasks.splice(index, 1);
    }
    if (activeTaskId === taskId) {
      stateEpoch += 1;
      detailRequestToken += 1;
      listRequestToken += 1;
      resetActionState();
      clearSelectedTask(taskId);
    } else {
      if (activeTaskId === null) {
        resetActionState();
      }
      if (metadataRefreshingTaskId === taskId) {
        metadataRefreshingTaskId = null;
      }
    }
    renderTasks();
    syncMetadataPolling();
  }

  function stopPolling(): void {
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function schedulePolling(stages: TaskStageView[]): void {
    const running = stages.some((stage) => stage.status === 'running');
    if (running && pollTimer === null) {
      pollTimer = setInterval(() => {
        if (activeTaskId) {
          void loadDetail(activeTaskId);
        }
        void refreshList();
      }, POLL_INTERVAL_MS);
    }
    if (!running) {
      stopPolling();
    }
  }

  function stopMetadataPolling(): void {
    if (metadataPollTimer !== null) {
      clearInterval(metadataPollTimer);
      metadataPollTimer = null;
    }
  }

  function startMetadataPolling(): void {
    if (metadataPollTimer !== null) {
      return;
    }
    metadataProgressAt = Date.now();
    metadataPendingIds = new Set(
      tasks
        .filter((task) => task.metadata === undefined)
        .map((task) => task.id),
    );
    metadataPollTimer = setInterval(() => {
      if (closed) {
        stopMetadataPolling();
        return;
      }
      if (Date.now() - metadataProgressAt >= METADATA_POLL_TIMEOUT_MS) {
        metadataPollingPaused = true;
        stopMetadataPolling();
        return;
      }
      void refreshList();
    }, POLL_INTERVAL_MS);
  }

  function syncMetadataPolling(): void {
    const missing = new Set(
      tasks
        .filter((task) => task.metadata === undefined)
        .map((task) => task.id),
    );
    let progressed = false;
    for (const id of metadataPendingIds) {
      if (!missing.has(id)) {
        progressed = true;
        break;
      }
    }
    metadataPendingIds = missing;
    if (progressed) {
      metadataProgressAt = Date.now();
    }
    if (missing.size === 0) {
      stopMetadataPolling();
      metadataPollingPaused = false;
      return;
    }
    if (metadataPollTimer === null && !metadataPollingPaused) {
      startMetadataPolling();
    }
  }

  function chainStartIndex(stages: TaskStageView[]): number {
    const order = CHAIN_ORDER.filter((name) =>
      stages.some((stage) => stage.name === name),
    );
    for (const name of order) {
      const stage = stages.find((entry) => entry.name === name);
      if (stage && stage.status !== 'succeeded') {
        return stages.indexOf(stage);
      }
    }
    return -1;
  }

  function predecessorsSucceeded(
    stages: TaskStageView[],
    index: number,
  ): boolean {
    for (let i = 0; i < index; i += 1) {
      if (stages[i]?.status !== 'succeeded') {
        return false;
      }
    }
    return true;
  }

  function buildMetadataCard(
    taskId: string,
    detail: TaskDetail,
    summary: TaskSummary | undefined,
    partArea: PartAreaModel,
    collectionArea: CollectionAreaModel,
  ): HTMLElement {
    const card = document.createElement('section');
    card.dataset.testid = 'task-metadata-card';
    card.className = 'task-metadata-card';
    const header = document.createElement('div');
    header.className = 'metadata-header';
    const title = document.createElement('h3');
    title.className = 'metadata-title';
    title.textContent = '视频信息';
    const refresh = document.createElement('button');
    refresh.type = 'button';
    refresh.dataset.testid = 'metadata-refresh';
    refresh.className = 'metadata-refresh';
    const refreshing = metadataRefreshingTaskId === taskId;
    refresh.disabled = refreshing;
    refresh.textContent = refreshing ? '刷新中…' : '刷新信息';
    refresh.addEventListener('click', () => {
      if (metadataRefreshingTaskId === taskId) {
        return;
      }
      refresh.disabled = true;
      refresh.textContent = '刷新中…';
      beginManualRefresh(taskId);
    });
    header.append(title, refresh);
    card.append(header);

    const metadata = detail.metadata;
    if (!metadata) {
      const empty = document.createElement('p');
      empty.dataset.testid = 'metadata-empty';
      empty.className = 'metadata-empty';
      empty.textContent = '暂无视频信息';
      card.append(empty);
    } else {
      if (metadata.status === 'failed') {
        const status = document.createElement('p');
        status.dataset.testid = 'metadata-status';
        status.className = 'metadata-status';
        status.textContent = METADATA_FAILED_HINT;
        card.append(status);
      }
      const fields = document.createElement('dl');
      fields.className = 'metadata-fields';
      const addField = (
        label: string,
        testid: string,
        value: string,
      ): HTMLElement => {
        const row = document.createElement('div');
        row.className = 'metadata-field';
        const dt = document.createElement('dt');
        dt.textContent = label;
        const dd = document.createElement('dd');
        dd.dataset.testid = testid;
        dd.textContent = value;
        row.append(dt, dd);
        fields.append(row);
        return dd;
      };
      addField(
        '主分区',
        'metadata-main-category',
        nonEmpty(metadata.mainCategory) || UNCATEGORIZED,
      );
      const subCategory = nonEmpty(metadata.subCategory);
      if (subCategory) {
        addField('子分区', 'metadata-sub-category', subCategory);
      }
      const rawTags = Array.isArray(metadata.tags) ? metadata.tags : [];
      const tags = rawTags
        .map((tag) => nonEmpty(tag))
        .filter((tag) => tag.length > 0);
      addField(
        '标签',
        'metadata-tags',
        tags.length > 0 ? tags.join(' / ') : '无标签',
      );
      addField(
        'UP 主',
        'metadata-uploader',
        nonEmpty(metadata.uploader) || '—',
      );
      addField(
        '发布时间',
        'metadata-published-at',
        nonEmpty(metadata.publishedAt) || '—',
      );
      addField(
        '时长',
        'metadata-duration',
        formatDuration(metadata.durationSeconds),
      );
      addField(
        '播放',
        'metadata-stats-views',
        formatStatValue(metadata.stats?.views),
      );
      addField(
        '点赞',
        'metadata-stats-likes',
        formatStatValue(metadata.stats?.likes),
      );
      addField(
        '弹幕',
        'metadata-stats-danmaku',
        formatStatValue(metadata.stats?.danmaku),
      );
      const description =
        typeof metadata.description === 'string' ? metadata.description : '';
      if (description.trim().length === 0) {
        addField('简介', 'metadata-description', '无简介');
      } else {
        const points = [...description];
        if (points.length > DESCRIPTION_MAX_CODE_POINTS) {
          let expanded = expandedDescriptionTaskId === taskId;
          const preview = `${points
            .slice(0, DESCRIPTION_MAX_CODE_POINTS)
            .join('')}…`;
          const descriptionNode = addField(
            '简介',
            'metadata-description',
            expanded ? description : preview,
          );
          const row = descriptionNode.parentElement;
          if (row) {
            const toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.dataset.testid = 'metadata-description-toggle';
            toggle.className = 'metadata-description-toggle';
            toggle.textContent = expanded ? '收起' : '展开';
            toggle.addEventListener('click', () => {
              expanded = !expanded;
              expandedDescriptionTaskId = expanded ? taskId : null;
              descriptionNode.textContent = expanded ? description : preview;
              toggle.textContent = expanded ? '收起' : '展开';
            });
            row.append(toggle);
          }
        } else {
          addField('简介', 'metadata-description', description);
        }
      }
      card.append(fields);
    }
    const parts = buildDetailParts(taskId, detail, summary, partArea);
    if (parts) {
      card.append(parts);
    }
    const collection = buildDetailCollection(
      taskId,
      detail,
      summary,
      collectionArea,
    );
    if (collection) {
      card.append(collection);
    }
    return card;
  }

  function detailCurrentCanonicalUrl(
    detail: TaskDetail,
    summary: TaskSummary | undefined,
  ): string | null {
    const rawBvid = nonEmpty(detail.source?.bvid) || nonEmpty(summary?.bvid);
    const validBvid = BVID_PATTERN.test(rawBvid) ? rawBvid : '';
    const episode =
      typeof detail.source?.episodeNumber === 'number'
        ? detail.source.episodeNumber
        : typeof summary?.episodeNumber === 'number'
          ? summary.episodeNumber
          : null;
    if (!validBvid || episode === null) {
      return null;
    }
    return canonicalPartUrl(validBvid, episode);
  }

  function resolveDetailAreas(
    taskId: string,
    detail: TaskDetail,
  ): DetailAreaModels {
    const pages = extractValidPages(detail.metadata);
    const collectionState = extractCollectionState(detail.metadata);
    const pagesKnown = pages.length > 0;
    const collectionKnown = collectionState.kind !== 'unknown';
    const needsFetch = !pagesKnown || !collectionKnown;
    const partKnownStatus: PartAreaStatus =
      pages.length > 1 ? 'list' : 'hidden';
    const collectionKnownStatus: CollectionAreaStatus =
      collectionState.kind === 'ready' &&
      collectionState.collection.totalEpisodes > 1
        ? 'list'
        : 'hidden';
    if (!needsFetch) {
      detailFetchByTaskId.delete(taskId);
      return {
        partArea: { pages, status: partKnownStatus, autoFetch: false },
        collectionArea: {
          state: collectionState,
          status: collectionKnownStatus,
        },
        autoFetch: false,
      };
    }
    const fetchStatus = detailFetchByTaskId.get(taskId);
    let unknownStatus: 'loading' | 'failed';
    let autoFetch = false;
    if (fetchStatus === 'loading') {
      unknownStatus = 'loading';
    } else if (
      detail.metadata?.status === 'failed' ||
      fetchStatus === 'failed'
    ) {
      detailFetchByTaskId.set(taskId, 'failed');
      unknownStatus = 'failed';
    } else {
      detailFetchByTaskId.set(taskId, 'loading');
      unknownStatus = 'loading';
      autoFetch = true;
    }
    return {
      partArea: {
        pages,
        status: pagesKnown ? partKnownStatus : unknownStatus,
        autoFetch: false,
      },
      collectionArea: {
        state: collectionState,
        status: collectionKnown ? collectionKnownStatus : unknownStatus,
      },
      autoFetch,
    };
  }

  function pruneCollectionSelectionForDetail(
    taskId: string,
    collection: CollectionView,
    currentCanonicalUrl: string | null,
  ): boolean {
    if (selectedCollectionKeys.size === 0) {
      return false;
    }
    if (collectionSubmissions.has(taskId)) {
      return false;
    }
    const creatableKeys = new Set<string>();
    for (const section of collection.sections) {
      for (const episode of section.episodes) {
        if (!episode.valid || !episode.canonicalUrl) {
          continue;
        }
        if (
          currentCanonicalUrl !== null &&
          episode.canonicalUrl === currentCanonicalUrl
        ) {
          continue;
        }
        if (tasks.some((task) => task.canonicalUrl === episode.canonicalUrl)) {
          continue;
        }
        creatableKeys.add(episode.key);
      }
    }
    let changed = false;
    for (const key of [...selectedCollectionKeys]) {
      if (!creatableKeys.has(key)) {
        selectedCollectionKeys.delete(key);
        changed = true;
      }
    }
    return changed;
  }

  function pruneSelectedCollectionForActiveTask(): boolean {
    if (activeTaskId === null || currentDetail?.taskId !== activeTaskId) {
      return false;
    }
    const detail = currentDetail.detail;
    const summary = tasks.find((task) => task.id === activeTaskId);
    const collectionState = extractCollectionState(detail.metadata);
    if (collectionState.kind !== 'ready') {
      return false;
    }
    return pruneCollectionSelectionForDetail(
      activeTaskId,
      collectionState.collection,
      detailCurrentCanonicalUrl(detail, summary),
    );
  }

  function pruneSelectionForDetail(
    taskId: string,
    pages: VideoPartOption[],
    currentEpisode: number | null,
    bvid: string,
  ): boolean {
    if (selectedPartEpisodes.size === 0) {
      return false;
    }
    if (batchSubmission?.taskId === taskId) {
      return false;
    }
    let changed = false;
    for (const episode of [...selectedPartEpisodes]) {
      const page = pages.find((entry) => entry.episodeNumber === episode);
      const existing =
        bvid !== '' &&
        tasks.some(
          (task) => task.canonicalUrl === canonicalPartUrl(bvid, episode),
        );
      if (!page || episode === currentEpisode || existing) {
        selectedPartEpisodes.delete(episode);
        changed = true;
      }
    }
    return changed;
  }

  function pruneSelectedPartsForActiveTask(): boolean {
    if (activeTaskId === null || currentDetail?.taskId !== activeTaskId) {
      return false;
    }
    const detail = currentDetail.detail;
    const summary = tasks.find((task) => task.id === activeTaskId);
    const rawBvid = nonEmpty(detail.source?.bvid) || nonEmpty(summary?.bvid);
    const bvid = BVID_PATTERN.test(rawBvid) ? rawBvid : '';
    const currentEpisode =
      typeof detail.source?.episodeNumber === 'number'
        ? detail.source.episodeNumber
        : typeof summary?.episodeNumber === 'number'
          ? summary.episodeNumber
          : null;
    return pruneSelectionForDetail(
      activeTaskId,
      extractValidPages(detail.metadata),
      currentEpisode,
      bvid,
    );
  }

  function buildDetailParts(
    taskId: string,
    detail: TaskDetail,
    summary: TaskSummary | undefined,
    partArea: PartAreaModel,
  ): HTMLElement | null {
    if (partArea.status === 'hidden') {
      return null;
    }
    const section = document.createElement('section');
    section.dataset.testid = 'detail-parts';
    section.className = 'detail-parts';
    if (partArea.status === 'loading') {
      const loading = document.createElement('p');
      loading.dataset.testid = 'detail-parts-loading';
      loading.className = 'detail-parts-state';
      loading.textContent = PART_LOADING_TEXT;
      section.append(loading);
      return section;
    }
    const anyPartPending = partOperationInFlight();
    if (partArea.status === 'failed') {
      const error = document.createElement('p');
      error.dataset.testid = 'detail-parts-error';
      error.className = 'detail-parts-state detail-parts-error';
      error.textContent = PART_FAILED_TEXT;
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.dataset.testid = 'detail-parts-retry';
      retry.className = 'detail-parts-retry';
      retry.textContent = '重试';
      retry.disabled = anyPartPending || metadataRefreshingTaskId === taskId;
      retry.addEventListener('click', () => {
        if (metadataRefreshingTaskId === taskId || partOperationInFlight()) {
          return;
        }
        beginManualRefresh(taskId);
      });
      section.append(error, retry);
      return section;
    }

    const rawBvid = nonEmpty(detail.source?.bvid) || nonEmpty(summary?.bvid);
    const validBvid = BVID_PATTERN.test(rawBvid) ? rawBvid : '';
    if (!validBvid) {
      const invalid = document.createElement('p');
      invalid.dataset.testid = 'detail-parts-invalid-bvid';
      invalid.className = 'detail-parts-state detail-parts-error';
      invalid.textContent = PART_INVALID_BVID_TEXT;
      section.append(invalid);
    }
    const currentEpisode =
      typeof detail.source?.episodeNumber === 'number'
        ? detail.source.episodeNumber
        : typeof summary?.episodeNumber === 'number'
          ? summary.episodeNumber
          : null;
    const fallbackVideoTitle =
      nonEmpty(detail.source?.videoTitle) || nonEmpty(summary?.videoTitle);
    pruneSelectionForDetail(taskId, partArea.pages, currentEpisode, validBvid);
    const existingTaskFor = (
      episodeNumber: number,
    ): TaskSummary | undefined => {
      if (!validBvid) {
        return undefined;
      }
      const canonical = canonicalPartUrl(validBvid, episodeNumber);
      return tasks.find((task) => task.canonicalUrl === canonical);
    };

    const list = document.createElement('ul');
    list.dataset.testid = 'detail-parts-list';
    list.className = 'detail-parts-list';
    const batchBar = document.createElement('div');
    batchBar.dataset.testid = 'detail-parts-batch';
    batchBar.className = 'detail-parts-batch';
    const selectedCount = document.createElement('span');
    selectedCount.dataset.testid = 'detail-parts-selected-count';
    selectedCount.className = 'detail-parts-selected';
    const batchSubmit = document.createElement('button');
    batchSubmit.type = 'button';
    batchSubmit.dataset.testid = 'detail-part-batch-submit';
    batchSubmit.className = 'detail-parts-batch-submit';
    let creatableCount = 0;
    const refreshBatchBar = (): void => {
      const inFlight = partOperationInFlight();
      const submittingHere = batchSubmission?.taskId === taskId;
      selectedCount.textContent = `已选 ${selectedPartEpisodes.size} 项`;
      batchSubmit.textContent = submittingHere
        ? '提交中…'
        : `批量创建（${selectedPartEpisodes.size}）`;
      batchSubmit.disabled =
        inFlight ||
        !validBvid ||
        creatableCount === 0 ||
        selectedPartEpisodes.size === 0;
    };
    batchSubmit.addEventListener('click', () => {
      if (
        closed ||
        activeTaskId !== taskId ||
        partOperationInFlight() ||
        !validBvid ||
        creatableCount === 0 ||
        selectedPartEpisodes.size === 0
      ) {
        return;
      }
      const episodes = [...selectedPartEpisodes]
        .filter((episode) =>
          partArea.pages.some((page) => page.episodeNumber === episode),
        )
        .sort((a, b) => a - b);
      if (episodes.length === 0) {
        return;
      }
      startBatchCreate(taskId, validBvid, episodes);
    });
    batchBar.append(selectedCount, batchSubmit);

    for (const page of partArea.pages) {
      const item = document.createElement('li');
      item.dataset.testid = `detail-part-${page.episodeNumber}`;
      item.className = 'detail-part';
      const main = document.createElement('div');
      main.className = 'detail-part-main';
      const index = document.createElement('span');
      index.dataset.testid = `detail-part-index-${page.episodeNumber}`;
      index.className = 'detail-part-index';
      index.textContent = `P${page.episodeNumber}`;
      const pageTitle =
        nonEmpty(page.title) || fallbackVideoTitle || `P${page.episodeNumber}`;
      const titleNode = document.createElement('span');
      titleNode.dataset.testid = `detail-part-title-${page.episodeNumber}`;
      titleNode.className = 'detail-part-title';
      titleNode.textContent = pageTitle;
      titleNode.title = pageTitle;
      const duration = document.createElement('span');
      duration.dataset.testid = `detail-part-duration-${page.episodeNumber}`;
      duration.className = 'detail-part-duration';
      duration.textContent = formatDuration(page.durationSeconds);
      const isCurrent = currentEpisode === page.episodeNumber;
      const existing = isCurrent
        ? undefined
        : existingTaskFor(page.episodeNumber);
      const creatable = !isCurrent && !existing;
      if (creatable) {
        creatableCount += 1;
        const selectLabel = document.createElement('label');
        selectLabel.className = 'detail-part-select';
        selectLabel.htmlFor = `${idPrefix}-detail-part-check-${page.episodeNumber}`;
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'detail-part-checkbox';
        checkbox.id = selectLabel.htmlFor;
        checkbox.dataset.testid = `detail-part-checkbox-${page.episodeNumber}`;
        checkbox.checked = selectedPartEpisodes.has(page.episodeNumber);
        checkbox.disabled = anyPartPending || !validBvid;
        checkbox.setAttribute('aria-label', `选择 P${page.episodeNumber}`);
        checkbox.addEventListener('change', () => {
          if (closed || activeTaskId !== taskId || partOperationInFlight()) {
            checkbox.checked = selectedPartEpisodes.has(page.episodeNumber);
            return;
          }
          if (checkbox.checked) {
            selectedPartEpisodes.add(page.episodeNumber);
          } else {
            selectedPartEpisodes.delete(page.episodeNumber);
          }
          refreshBatchBar();
        });
        selectLabel.append(checkbox, index);
        main.append(selectLabel, titleNode, duration);
      } else {
        main.append(index, titleNode, duration);
      }
      const actions = document.createElement('div');
      actions.className = 'detail-part-actions';
      if (isCurrent) {
        const current = document.createElement('span');
        current.dataset.testid = `detail-part-current-${page.episodeNumber}`;
        current.className = 'detail-part-badge detail-part-badge-current';
        current.textContent = '当前';
        actions.append(current);
      } else if (existing) {
        const badge = document.createElement('span');
        badge.dataset.testid = `detail-part-existing-${page.episodeNumber}`;
        badge.className = 'detail-part-badge';
        badge.textContent = '已有任务';
        const open = document.createElement('button');
        open.type = 'button';
        open.dataset.testid = `detail-part-open-${page.episodeNumber}`;
        open.className = 'detail-part-action';
        open.textContent = '打开任务';
        open.disabled = anyPartPending;
        open.addEventListener('click', () => {
          if (partOperationInFlight()) {
            return;
          }
          openTask(existing.id);
        });
        actions.append(badge, open);
      } else {
        const creating =
          singlePartAction?.taskId === taskId &&
          singlePartAction.episodeNumber === page.episodeNumber;
        const create = document.createElement('button');
        create.type = 'button';
        create.dataset.testid = `detail-part-create-${page.episodeNumber}`;
        create.className = 'detail-part-action';
        create.textContent = creating ? '创建中…' : '创建任务';
        create.disabled = anyPartPending || !validBvid;
        create.addEventListener('click', () => {
          if (
            partOperationInFlight() ||
            !validBvid ||
            activeTaskId !== taskId
          ) {
            return;
          }
          startSinglePartCreate(taskId, page.episodeNumber, validBvid);
        });
        actions.append(create);
      }
      item.append(main, actions);
      list.append(item);
    }
    refreshBatchBar();
    section.append(list, batchBar);
    if (batchResultsTaskId === taskId && batchResults.length > 0) {
      const results = document.createElement('ul');
      results.dataset.testid = 'detail-parts-results';
      results.className = 'detail-parts-results';
      const ordered = [...batchResults].sort(
        (a, b) => a.episodeNumber - b.episodeNumber,
      );
      for (const item of ordered) {
        const entry = document.createElement('li');
        entry.dataset.testid = `detail-part-result-${item.episodeNumber}`;
        entry.dataset.status = item.status;
        entry.className =
          item.status === 'failed'
            ? 'detail-part-result detail-part-result-failed'
            : 'detail-part-result';
        if (item.status === 'failed') {
          const message = typeof item.message === 'string' ? item.message : '';
          entry.textContent = `P${item.episodeNumber} 创建失败: ${item.code}${message ? ` ${message}` : ''}`;
        } else if (item.status === 'created') {
          entry.textContent = `P${item.episodeNumber} 已创建`;
        } else {
          entry.textContent = `P${item.episodeNumber} 已复用已有任务`;
        }
        results.append(entry);
      }
      section.append(results);
    }
    return section;
  }

  function buildDetailCollection(
    taskId: string,
    detail: TaskDetail,
    summary: TaskSummary | undefined,
    collectionArea: CollectionAreaModel,
  ): HTMLElement | null {
    if (collectionArea.status === 'hidden') {
      return null;
    }
    const section = document.createElement('section');
    section.dataset.testid = 'detail-collection';
    section.className = 'detail-collection';
    if (collectionArea.status === 'loading') {
      const loading = document.createElement('p');
      loading.dataset.testid = 'detail-collection-loading';
      loading.className = 'detail-collection-state';
      loading.textContent = COLLECTION_LOADING_TEXT;
      section.append(loading);
      return section;
    }
    if (
      collectionArea.status === 'failed' ||
      collectionArea.state.kind !== 'ready'
    ) {
      const error = document.createElement('p');
      error.dataset.testid = 'detail-collection-error';
      error.className = 'detail-collection-state detail-collection-error';
      error.textContent = COLLECTION_FAILED_TEXT;
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.dataset.testid = 'detail-collection-retry';
      retry.className = 'detail-collection-retry';
      retry.textContent = '重试';
      retry.disabled =
        collectionOperationInFlight(taskId) ||
        metadataRefreshingTaskId === taskId;
      retry.addEventListener('click', () => {
        if (
          metadataRefreshingTaskId === taskId ||
          collectionOperationInFlight(taskId)
        ) {
          return;
        }
        beginManualRefresh(taskId);
      });
      section.append(error, retry);
      return section;
    }

    const collection = collectionArea.state.collection;
    const currentCanonicalUrl = detailCurrentCanonicalUrl(detail, summary);
    pruneCollectionSelectionForDetail(taskId, collection, currentCanonicalUrl);
    const anyPending = collectionOperationInFlight(taskId);
    const checkboxByKey = new Map<string, HTMLInputElement[]>();
    const creatableTargets = (): Array<{
      key: string;
      bvid: string;
      page: number;
    }> => {
      const seen = new Set<string>();
      const targets: Array<{ key: string; bvid: string; page: number }> = [];
      for (const collectionSection of collection.sections) {
        for (const episode of collectionSection.episodes) {
          if (
            !episode.valid ||
            episode.page === null ||
            !episode.canonicalUrl
          ) {
            continue;
          }
          if (
            currentCanonicalUrl !== null &&
            episode.canonicalUrl === currentCanonicalUrl
          ) {
            continue;
          }
          if (
            tasks.some((task) => task.canonicalUrl === episode.canonicalUrl)
          ) {
            continue;
          }
          if (seen.has(episode.key)) {
            continue;
          }
          seen.add(episode.key);
          targets.push({
            key: episode.key,
            bvid: episode.bvid,
            page: episode.page,
          });
        }
      }
      return targets;
    };
    const collectSelectedTargets = (): Array<{
      key: string;
      bvid: string;
      page: number;
    }> =>
      creatableTargets().filter((target) =>
        selectedCollectionKeys.has(target.key),
      );

    const heading = document.createElement('h4');
    heading.dataset.testid = 'detail-collection-title';
    heading.className = 'detail-collection-title';
    heading.textContent = collection.title;
    heading.title = collection.title;
    section.append(heading);

    const batchBar = document.createElement('div');
    batchBar.dataset.testid = 'detail-collection-batch';
    batchBar.className = 'detail-collection-batch';
    const selectedCount = document.createElement('span');
    selectedCount.dataset.testid = 'detail-collection-selected-count';
    selectedCount.className = 'detail-collection-selected';
    const batchSubmit = document.createElement('button');
    batchSubmit.type = 'button';
    batchSubmit.dataset.testid = 'detail-collection-batch-submit';
    batchSubmit.className = 'detail-collection-batch-submit';
    const selectAllControls: Array<{
      button: HTMLButtonElement;
      keys: string[];
    }> = [];
    const refreshSelectAllButtons = (): void => {
      const inFlight = collectionOperationInFlight(taskId);
      for (const control of selectAllControls) {
        const allSelected =
          control.keys.length > 0 &&
          control.keys.every((key) => selectedCollectionKeys.has(key));
        control.button.textContent = allSelected ? '取消全选' : '全选';
        control.button.disabled = inFlight || control.keys.length === 0;
      }
    };
    const refreshBatchBar = (): void => {
      const selectedTargets = collectSelectedTargets();
      const creatableCount = creatableTargets().length;
      const inFlight = collectionOperationInFlight(taskId);
      const submittingHere = collectionSubmissions.has(taskId);
      selectedCount.textContent = `已选 ${selectedCollectionKeys.size} 项`;
      batchSubmit.textContent = submittingHere
        ? '提交中…'
        : `批量创建（${selectedCollectionKeys.size}）`;
      batchSubmit.disabled =
        inFlight || creatableCount === 0 || selectedTargets.length === 0;
      refreshSelectAllButtons();
    };
    batchSubmit.addEventListener('click', () => {
      if (
        closed ||
        activeTaskId !== taskId ||
        collectionOperationInFlight(taskId)
      ) {
        return;
      }
      const targets = collectSelectedTargets();
      if (targets.length === 0) {
        return;
      }
      startCollectionBatchCreate(taskId, targets);
    });

    const sectionsWrap = document.createElement('div');
    sectionsWrap.className = 'detail-collection-sections';
    collection.sections.forEach((collectionSection, sectionIndex) => {
      const sectionNode = document.createElement('div');
      sectionNode.dataset.testid = `detail-collection-section-${sectionIndex}`;
      sectionNode.className = 'detail-collection-section';
      const sectionHeader = document.createElement('div');
      sectionHeader.className = 'detail-collection-section-header';
      const sectionTitle = document.createElement('h5');
      sectionTitle.dataset.testid = 'detail-collection-section-title';
      sectionTitle.className = 'detail-collection-section-title';
      sectionTitle.textContent = collectionSection.title;
      sectionTitle.title = collectionSection.title;
      const selectAll = document.createElement('button');
      selectAll.type = 'button';
      selectAll.dataset.testid = `detail-collection-select-all-${sectionIndex}`;
      selectAll.className = 'detail-collection-select-all';
      selectAll.textContent = '全选';
      sectionHeader.append(sectionTitle, selectAll);
      sectionNode.append(sectionHeader);
      const list = document.createElement('ul');
      list.className = 'detail-collection-list';
      const sectionCreatableKeys = new Set<string>();
      collectionSection.episodes.forEach((episode, episodeIndex) => {
        const item = document.createElement('li');
        const pageToken = episode.pageLabel;
        item.dataset.testid = `detail-collection-episode-${episode.bvid}-p${pageToken}`;
        item.className = 'detail-collection-episode';
        const main = document.createElement('div');
        main.className = 'detail-collection-main';
        const isCurrent =
          currentCanonicalUrl !== null &&
          episode.canonicalUrl === currentCanonicalUrl;
        const existing =
          isCurrent || !episode.canonicalUrl
            ? undefined
            : tasks.find((task) => task.canonicalUrl === episode.canonicalUrl);
        const creatable =
          episode.valid &&
          episode.page !== null &&
          episode.canonicalUrl !== null &&
          !isCurrent &&
          !existing;
        const bvidNode = document.createElement('span');
        bvidNode.className = 'detail-collection-episode-bvid';
        bvidNode.textContent = episode.bvid;
        const titleNode = document.createElement('span');
        titleNode.dataset.testid = `detail-collection-episode-title-${episode.bvid}-p${pageToken}`;
        titleNode.className = 'detail-collection-episode-title';
        titleNode.textContent = episode.title;
        titleNode.title = episode.title;
        const durationNode = document.createElement('span');
        durationNode.className = 'detail-collection-episode-duration';
        durationNode.textContent = formatDuration(episode.durationSeconds);
        if (creatable) {
          sectionCreatableKeys.add(episode.key);
          const checkboxId = `${idPrefix}-collection-check-${episode.bvid}-p${pageToken}-${sectionIndex}-${episodeIndex}`;
          const selectLabel = document.createElement('label');
          selectLabel.className = 'detail-collection-select';
          selectLabel.htmlFor = checkboxId;
          const checkbox = document.createElement('input');
          checkbox.type = 'checkbox';
          checkbox.className = 'detail-collection-checkbox';
          checkbox.id = checkboxId;
          checkbox.dataset.testid = `detail-collection-checkbox-${episode.bvid}-p${pageToken}`;
          checkbox.checked = selectedCollectionKeys.has(episode.key);
          checkbox.disabled = anyPending;
          checkbox.setAttribute(
            'aria-label',
            `选择 ${episode.bvid} P${pageToken}`,
          );
          checkbox.addEventListener('change', () => {
            if (
              closed ||
              activeTaskId !== taskId ||
              collectionOperationInFlight(taskId)
            ) {
              checkbox.checked = selectedCollectionKeys.has(episode.key);
              return;
            }
            if (checkbox.checked) {
              selectedCollectionKeys.add(episode.key);
            } else {
              selectedCollectionKeys.delete(episode.key);
            }
            for (const node of checkboxByKey.get(episode.key) ?? []) {
              node.checked = selectedCollectionKeys.has(episode.key);
            }
            refreshBatchBar();
          });
          const existingBoxes = checkboxByKey.get(episode.key) ?? [];
          existingBoxes.push(checkbox);
          checkboxByKey.set(episode.key, existingBoxes);
          selectLabel.append(checkbox);
          main.append(selectLabel, bvidNode, titleNode, durationNode);
        } else {
          main.append(bvidNode, titleNode, durationNode);
        }
        const actions = document.createElement('div');
        actions.className = 'detail-collection-actions';
        if (isCurrent) {
          const current = document.createElement('span');
          current.dataset.testid = `detail-collection-current-${episode.bvid}-p${pageToken}`;
          current.className =
            'detail-collection-badge detail-collection-badge-current';
          current.textContent = '当前';
          actions.append(current);
        } else if (existing) {
          const badge = document.createElement('span');
          badge.dataset.testid = `detail-collection-existing-${episode.bvid}-p${pageToken}`;
          badge.className = 'detail-collection-badge';
          badge.textContent = '已有任务';
          const open = document.createElement('button');
          open.type = 'button';
          open.dataset.testid = `detail-collection-open-${episode.bvid}-p${pageToken}`;
          open.className = 'detail-collection-action';
          open.textContent = '打开任务';
          open.disabled = anyPending;
          open.addEventListener('click', () => {
            if (collectionOperationInFlight(taskId)) {
              return;
            }
            openTask(existing.id);
          });
          actions.append(badge, open);
        } else if (!creatable) {
          const create = document.createElement('button');
          create.type = 'button';
          create.dataset.testid = `detail-collection-create-${episode.bvid}-p${pageToken}`;
          create.className = 'detail-collection-action';
          create.textContent = '创建任务';
          create.disabled = true;
          actions.append(create);
        } else {
          const creating =
            singleCollectionActions.get(taskId)?.key === episode.key;
          const create = document.createElement('button');
          create.type = 'button';
          create.dataset.testid = `detail-collection-create-${episode.bvid}-p${pageToken}`;
          create.className = 'detail-collection-action';
          create.textContent = creating ? '创建中…' : '创建任务';
          create.disabled = anyPending;
          create.addEventListener('click', () => {
            if (
              collectionOperationInFlight(taskId) ||
              activeTaskId !== taskId
            ) {
              return;
            }
            startSingleCollectionCreate(taskId, episode);
          });
          actions.append(create);
        }
        item.append(main, actions);
        list.append(item);
      });
      const selectAllKeys = [...sectionCreatableKeys];
      selectAllControls.push({ button: selectAll, keys: selectAllKeys });
      selectAll.addEventListener('click', () => {
        if (
          closed ||
          activeTaskId !== taskId ||
          collectionOperationInFlight(taskId) ||
          selectAllKeys.length === 0
        ) {
          return;
        }
        const allSelected = selectAllKeys.every((key) =>
          selectedCollectionKeys.has(key),
        );
        for (const key of selectAllKeys) {
          if (allSelected) {
            selectedCollectionKeys.delete(key);
          } else {
            selectedCollectionKeys.add(key);
          }
        }
        for (const key of selectAllKeys) {
          for (const node of checkboxByKey.get(key) ?? []) {
            node.checked = selectedCollectionKeys.has(key);
          }
        }
        refreshBatchBar();
      });
      sectionNode.append(list);
      sectionsWrap.append(sectionNode);
    });

    batchBar.append(selectedCount, batchSubmit);
    section.append(sectionsWrap, batchBar);
    refreshBatchBar();

    if (collectionResultsTaskId === taskId && collectionResults.length > 0) {
      const results = document.createElement('ul');
      results.dataset.testid = 'detail-collection-results';
      results.className = 'detail-collection-results';
      for (const item of collectionResults) {
        const entry = document.createElement('li');
        entry.dataset.testid = `detail-collection-result-${item.bvid}-p${item.page}`;
        entry.dataset.status = item.status;
        entry.className =
          item.status === 'failed'
            ? 'detail-collection-result detail-collection-result-failed'
            : 'detail-collection-result';
        if (item.status === 'failed') {
          const message = typeof item.message === 'string' ? item.message : '';
          entry.textContent = `${item.bvid} P${item.page} 创建失败: ${item.code}${message ? ` ${message}` : ''}`;
        } else if (item.status === 'created') {
          entry.textContent = `${item.bvid} P${item.page} 已创建`;
        } else {
          entry.textContent = `${item.bvid} P${item.page} 已复用已有任务`;
        }
        results.append(entry);
      }
      section.append(results);
    }
    return section;
  }

  function upsertTaskSummary(task: TaskSummary): void {
    const index = tasks.findIndex((entry) => entry.id === task.id);
    if (index >= 0) {
      tasks[index] = task;
    } else {
      tasks.unshift(task);
    }
  }

  function rerenderCurrentDetail(taskId: string | null = activeTaskId): void {
    if (closed || taskId === null || activeTaskId !== taskId) {
      return;
    }
    if (!currentDetail || currentDetail.taskId !== taskId) {
      return;
    }
    renderDetail(taskId, currentDetail.detail, currentDetail.userResultText);
  }

  function beginManualRefresh(taskId: string): void {
    metadataRefreshingTaskId = taskId;
    metadataPollingPaused = false;
    detailFetchByTaskId.set(taskId, 'loading');
    rerenderCurrentDetail(taskId);
    void callRefreshMetadata(taskId);
  }

  function startSingleCollectionCreate(
    taskId: string,
    episode: CollectionEpisodeView,
  ): void {
    if (
      closed ||
      collectionOperationInFlight(taskId) ||
      !episode.valid ||
      episode.page === null ||
      !episode.canonicalUrl ||
      !BVID_PATTERN.test(episode.bvid)
    ) {
      return;
    }
    const epoch = stateEpoch;
    const token = (singleCollectionRequestToken += 1);
    singleCollectionActions.set(taskId, { key: episode.key, token });
    errorRegion.textContent = '';
    rerenderCurrentDetail(taskId);
    void api
      .createPart(episode.canonicalUrl, episode.page)
      .then((result) => {
        if (closed) {
          return;
        }
        const matches = singleCollectionActions.get(taskId)?.token === token;
        if (matches) {
          singleCollectionActions.delete(taskId);
        }
        if (!result.ok) {
          if (!matches) {
            return;
          }
          const sameTask =
            activeTaskId === taskId &&
            stateEpoch === epoch &&
            !deletedTaskIds.has(taskId);
          if (sameTask) {
            errorRegion.textContent = `${result.code}: ${result.message ?? ''}`;
            if (result.code === 'ROOT_UNAVAILABLE') {
              showRootUnavailable(result.message);
            }
            rerenderCurrentDetail(taskId);
          } else {
            rerenderCurrentDetail();
          }
          return;
        }
        // A succeeded create is already persisted even when this view's token
        // was invalidated (for example by deleting or switching the source
        // task), so always reconcile the list and never drop the new task.
        upsertTaskSummary(result.task);
        renderTasks();
        const sameTask =
          matches &&
          activeTaskId === taskId &&
          stateEpoch === epoch &&
          !deletedTaskIds.has(taskId);
        if (sameTask) {
          if (activeTaskId === result.task.id) {
            void loadDetail(result.task.id);
          } else {
            openTask(result.task.id);
          }
        } else {
          rerenderCurrentDetail();
        }
        void refreshList();
      })
      .catch((error) => {
        if (closed) {
          return;
        }
        const matches = singleCollectionActions.get(taskId)?.token === token;
        if (matches) {
          singleCollectionActions.delete(taskId);
        }
        if (!matches) {
          return;
        }
        const sameTask =
          activeTaskId === taskId &&
          stateEpoch === epoch &&
          !deletedTaskIds.has(taskId);
        if (sameTask) {
          errorRegion.textContent = `创建任务失败: ${(error as Error).message}`;
          rerenderCurrentDetail(taskId);
        } else {
          rerenderCurrentDetail();
        }
      });
  }

  function startCollectionBatchCreate(
    taskId: string,
    targets: Array<{ key: string; bvid: string; page: number }>,
  ): void {
    if (closed || collectionOperationInFlight(taskId)) {
      return;
    }
    const seen = new Set<string>();
    const apiTargets: CollectionEpisodeTarget[] = [];
    for (const target of targets) {
      if (
        !BVID_PATTERN.test(target.bvid) ||
        !Number.isSafeInteger(target.page) ||
        target.page <= 0
      ) {
        continue;
      }
      const key = `${target.bvid}?p=${target.page}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      apiTargets.push({ bvid: target.bvid, page: target.page });
    }
    if (apiTargets.length === 0) {
      return;
    }
    const token = (collectionRequestToken += 1);
    const epoch = stateEpoch;
    collectionSubmissions.set(taskId, { token, epoch });
    errorRegion.textContent = '';
    rerenderCurrentDetail(taskId);
    void api
      .createCollectionEpisodes(apiTargets)
      .then((result) => {
        if (closed) {
          return;
        }
        const matches = collectionSubmissions.get(taskId)?.token === token;
        if (matches) {
          collectionSubmissions.delete(taskId);
        }
        const sameTask =
          matches &&
          activeTaskId === taskId &&
          stateEpoch === epoch &&
          !deletedTaskIds.has(taskId) &&
          currentDetail?.taskId === taskId;
        if (!result.ok) {
          if (sameTask) {
            errorRegion.textContent = `${result.code}: ${result.message ?? ''}`;
            if (result.code === 'ROOT_UNAVAILABLE') {
              showRootUnavailable(result.message);
            }
            rerenderCurrentDetail(taskId);
          } else if (matches) {
            rerenderCurrentDetail();
            void refreshList();
          }
          return;
        }
        if (sameTask) {
          collectionResults = result.results;
          collectionResultsTaskId = taskId;
          for (const item of result.results) {
            const key = `${item.bvid}?p=${item.page}`;
            if (item.status === 'failed') {
              selectedCollectionKeys.add(key);
            } else {
              selectedCollectionKeys.delete(key);
            }
          }
          let listChanged = false;
          for (const item of result.results) {
            if (item.status !== 'failed') {
              const existingIndex = tasks.findIndex(
                (task) => task.id === item.task.id,
              );
              if (existingIndex >= 0) {
                tasks[existingIndex] = item.task;
              } else {
                tasks.unshift(item.task);
                listChanged = true;
              }
            }
          }
          if (listChanged) {
            renderTasks();
          }
          const rootFailure = result.results.find(
            (item) =>
              item.status === 'failed' && item.code === 'ROOT_UNAVAILABLE',
          );
          let rootFailureMessage: string | undefined;
          let hasRootFailure = false;
          if (rootFailure && rootFailure.status === 'failed') {
            hasRootFailure = true;
            rootFailureMessage = rootFailure.message;
            showRootUnavailable(rootFailure.message);
          }
          rerenderCurrentDetail(taskId);
          void refreshList().then(() => {
            if (closed) {
              return;
            }
            if (
              activeTaskId === taskId &&
              currentDetail?.taskId === taskId &&
              stateEpoch === epoch &&
              !deletedTaskIds.has(taskId)
            ) {
              if (hasRootFailure) {
                showRootUnavailable(rootFailureMessage);
              }
              rerenderCurrentDetail(taskId);
            }
          });
          return;
        }
        if (matches) {
          rerenderCurrentDetail();
        }
        void refreshList().then(() => {
          if (closed) {
            return;
          }
          if (
            activeTaskId === taskId &&
            currentDetail?.taskId === taskId &&
            stateEpoch === epoch &&
            !deletedTaskIds.has(taskId)
          ) {
            rerenderCurrentDetail(taskId);
          }
        });
      })
      .catch((error) => {
        if (closed) {
          return;
        }
        const matches = collectionSubmissions.get(taskId)?.token === token;
        if (matches) {
          collectionSubmissions.delete(taskId);
        }
        const sameTask =
          matches &&
          activeTaskId === taskId &&
          stateEpoch === epoch &&
          !deletedTaskIds.has(taskId) &&
          currentDetail?.taskId === taskId;
        if (sameTask) {
          errorRegion.textContent = `批量创建失败: ${(error as Error).message}`;
          rerenderCurrentDetail(taskId);
        } else if (matches) {
          rerenderCurrentDetail();
          void refreshList();
        }
      });
  }

  function startSinglePartCreate(
    taskId: string,
    episodeNumber: number,
    bvid: string,
  ): void {
    if (closed || partOperationInFlight() || !BVID_PATTERN.test(bvid)) {
      return;
    }
    const token = (singlePartRequestToken += 1);
    singlePartAction = { taskId, episodeNumber, token };
    errorRegion.textContent = '';
    rerenderCurrentDetail(taskId);
    void api
      .createPart(canonicalPartUrl(bvid, episodeNumber), episodeNumber)
      .then((result) => {
        if (closed || singlePartAction?.token !== token) {
          return;
        }
        singlePartAction = null;
        const sameTask = activeTaskId === taskId;
        if (!result.ok) {
          if (sameTask) {
            errorRegion.textContent = `${result.code}: ${result.message ?? ''}`;
            if (result.code === 'ROOT_UNAVAILABLE') {
              showRootUnavailable(result.message);
            }
            rerenderCurrentDetail(taskId);
          } else {
            rerenderCurrentDetail();
          }
          return;
        }
        if (!tasks.some((task) => task.id === result.task.id)) {
          tasks.unshift(result.task);
        }
        if (sameTask) {
          if (activeTaskId === result.task.id) {
            renderTasks();
            void loadDetail(result.task.id);
          } else {
            openTask(result.task.id);
          }
        } else {
          rerenderCurrentDetail();
        }
        void refreshList();
      })
      .catch((error) => {
        if (closed || singlePartAction?.token !== token) {
          return;
        }
        singlePartAction = null;
        if (activeTaskId === taskId) {
          errorRegion.textContent = `创建任务失败: ${(error as Error).message}`;
          rerenderCurrentDetail(taskId);
        } else {
          rerenderCurrentDetail();
        }
      });
  }

  function startBatchCreate(
    taskId: string,
    bvid: string,
    episodes: number[],
  ): void {
    if (closed || partOperationInFlight() || !BVID_PATTERN.test(bvid)) {
      return;
    }
    const selected = [
      ...new Set(
        episodes.filter(
          (episode) =>
            typeof episode === 'number' &&
            Number.isSafeInteger(episode) &&
            episode > 0,
        ),
      ),
    ].sort((a, b) => a - b);
    if (selected.length === 0) {
      return;
    }
    const token = (batchRequestToken += 1);
    const epoch = stateEpoch;
    batchSubmission = { taskId, token, epoch };
    errorRegion.textContent = '';
    rerenderCurrentDetail(taskId);
    void api
      .createParts(bvid, selected)
      .then((result) => {
        if (closed) {
          return;
        }
        const matches = batchSubmission?.token === token;
        if (matches) {
          batchSubmission = null;
        }
        const sameTask =
          matches &&
          activeTaskId === taskId &&
          stateEpoch === epoch &&
          !deletedTaskIds.has(taskId) &&
          currentDetail?.taskId === taskId;
        if (!result.ok) {
          if (sameTask) {
            errorRegion.textContent = `${result.code}: ${result.message ?? ''}`;
            if (result.code === 'ROOT_UNAVAILABLE') {
              showRootUnavailable(result.message);
            }
            rerenderCurrentDetail(taskId);
          } else if (matches) {
            rerenderCurrentDetail();
            void refreshList();
          }
          return;
        }
        if (sameTask) {
          batchResults = result.results;
          batchResultsTaskId = taskId;
          selectedPartEpisodes.clear();
          for (const item of result.results) {
            if (item.status === 'failed') {
              selectedPartEpisodes.add(item.episodeNumber);
            }
          }
          const newTasks: TaskSummary[] = [];
          for (const item of result.results) {
            if (item.status !== 'failed') {
              if (!tasks.some((task) => task.id === item.task.id)) {
                newTasks.push(item.task);
              }
            }
          }
          if (newTasks.length > 0) {
            tasks.unshift(...newTasks);
            renderTasks();
          }
          const rootFailure = result.results.find(
            (item) =>
              item.status === 'failed' && item.code === 'ROOT_UNAVAILABLE',
          );
          let rootFailureMessage: string | undefined;
          let hasRootFailure = false;
          if (rootFailure && rootFailure.status === 'failed') {
            hasRootFailure = true;
            rootFailureMessage = rootFailure.message;
            showRootUnavailable(rootFailure.message);
          }
          rerenderCurrentDetail(taskId);
          void refreshList().then(() => {
            if (closed) {
              return;
            }
            if (
              activeTaskId === taskId &&
              currentDetail?.taskId === taskId &&
              stateEpoch === epoch &&
              !deletedTaskIds.has(taskId)
            ) {
              if (hasRootFailure) {
                showRootUnavailable(rootFailureMessage);
              }
              rerenderCurrentDetail(taskId);
            }
          });
          return;
        } else if (matches) {
          rerenderCurrentDetail();
        }
        void refreshList().then(() => {
          if (closed) {
            return;
          }
          if (
            activeTaskId === taskId &&
            currentDetail?.taskId === taskId &&
            stateEpoch === epoch &&
            !deletedTaskIds.has(taskId)
          ) {
            rerenderCurrentDetail(taskId);
          }
        });
      })
      .catch((error) => {
        if (closed) {
          return;
        }
        const matches = batchSubmission?.token === token;
        if (matches) {
          batchSubmission = null;
        }
        const sameTask =
          matches &&
          activeTaskId === taskId &&
          stateEpoch === epoch &&
          !deletedTaskIds.has(taskId) &&
          currentDetail?.taskId === taskId;
        if (sameTask) {
          errorRegion.textContent = `批量创建失败: ${(error as Error).message}`;
          rerenderCurrentDetail(taskId);
        } else if (matches) {
          rerenderCurrentDetail();
          void refreshList();
        }
      });
  }

  function callRefreshMetadata(
    taskId: string,
    options: { automatic?: boolean } = {},
  ): void {
    const automatic = options.automatic === true;
    if (!automatic) {
      errorRegion.textContent = '';
    }
    void api
      .refreshTaskMetadata(taskId)
      .then((result) => {
        if (closed) {
          return;
        }
        if (metadataRefreshingTaskId === taskId) {
          metadataRefreshingTaskId = null;
        }
        const deleted =
          deletedTaskIds.has(taskId) ||
          (!result.ok && result.code === 'TASK_NOT_FOUND');
        if (deleted) {
          detailFetchByTaskId.delete(taskId);
          if (!deletedTaskIds.has(taskId)) {
            removeTaskAfterDelete(taskId);
          }
          void refreshList();
          return;
        }
        // Keep the part area in a failed state unless the reloaded detail
        // carries valid pages, which the render path will prefer and clear.
        detailFetchByTaskId.set(taskId, 'failed');
        if (!result.ok && result.code === 'ROOT_UNAVAILABLE') {
          if (activeTaskId === taskId) {
            showRootUnavailable(result.message);
            rerenderCurrentDetail(taskId);
          }
          return;
        }
        if (!result.ok) {
          if (automatic) {
            if (activeTaskId === taskId) {
              rerenderCurrentDetail(taskId);
            }
            return;
          }
          if (activeTaskId === taskId) {
            errorRegion.textContent = `${result.code}: ${result.message ?? ''}`;
            void loadDetail(taskId);
          }
          void refreshList();
          return;
        }
        if (activeTaskId === taskId) {
          void loadDetail(taskId);
        }
        void refreshList();
      })
      .catch((error) => {
        if (closed) {
          return;
        }
        if (metadataRefreshingTaskId === taskId) {
          metadataRefreshingTaskId = null;
        }
        if (deletedTaskIds.has(taskId)) {
          detailFetchByTaskId.delete(taskId);
          void refreshList();
          return;
        }
        detailFetchByTaskId.set(taskId, 'failed');
        if (automatic) {
          if (activeTaskId === taskId) {
            rerenderCurrentDetail(taskId);
          }
          return;
        }
        if (activeTaskId === taskId) {
          errorRegion.textContent = `刷新信息失败: ${(error as Error).message}`;
          void loadDetail(taskId);
        }
        void refreshList();
      });
  }

  function renderDetail(
    taskId: string,
    detail: TaskDetail,
    userResultText?: string,
  ): void {
    detailRegion.innerHTML = '';
    asrSetupLogElement = null;
    if (resultEditorTaskId !== taskId) {
      resultEditor = null;
      resultEditorTaskId = null;
    }
    const summary = tasks.find((task) => task.id === taskId);
    const detailNameHeading = document.createElement('h2');
    detailNameHeading.dataset.testid = 'task-detail-name';
    detailNameHeading.className = 'task-detail-name';
    detailNameHeading.textContent = detailEffectiveName(
      detail,
      summary,
      taskId,
    );
    const detailTitle =
      nonEmpty(detail.source?.title) || nonEmpty(summary?.title);
    const detailVideoTitle =
      nonEmpty(detail.source?.videoTitle) || nonEmpty(summary?.videoTitle);
    const parentTitle =
      detailVideoTitle && detailVideoTitle !== detailTitle
        ? detailVideoTitle
        : '';
    let detailVideoTitleLine: HTMLParagraphElement | null = null;
    if (parentTitle) {
      detailVideoTitleLine = document.createElement('p');
      detailVideoTitleLine.dataset.testid = 'task-detail-video-title';
      detailVideoTitleLine.className = 'task-detail-video-title';
      detailVideoTitleLine.textContent = `视频：${parentTitle}`;
      detailVideoTitleLine.title = parentTitle;
    }
    const { partArea, collectionArea, autoFetch } = resolveDetailAreas(
      taskId,
      detail,
    );
    const metadataCard = buildMetadataCard(
      taskId,
      detail,
      summary,
      partArea,
      collectionArea,
    );
    const heading = document.createElement('h2');
    heading.textContent = '任务阶段';
    const stages = document.createElement('ul');
    stages.className = 'stage-list';
    const chainStart = chainStartIndex(detail.stages);

    detail.stages.forEach((stage, index) => {
      const item = document.createElement('li');
      item.className = 'stage-item';
      item.dataset.status = stage.status;
      item.dataset.testid = `stage-item-${stage.name}`;
      const row = document.createElement('div');
      row.className = 'stage-row';
      const extra = document.createElement('div');
      extra.className = 'stage-extra';

      const indexBadge = document.createElement('span');
      indexBadge.className = 'stage-index';
      indexBadge.textContent = String(index + 1);
      const name = document.createElement('span');
      name.className = 'stage-name';
      name.textContent = STAGE_LABELS[stage.name] ?? stage.name;
      name.dataset.testid = `stage-name-${stage.name}`;
      const status = document.createElement('span');
      status.className = 'stage-status';
      status.dataset.testid = `stage-status-${stage.name}`;
      status.textContent = STATUS_LABELS[stage.status] ?? stage.status;
      row.append(indexBadge, name, status);
      if (stage.status === 'running' && stage.startedAt) {
        const started = document.createElement('span');
        started.className = 'stage-started';
        started.dataset.testid = `stage-started-${stage.name}`;
        started.textContent = `开始于 ${stage.startedAt}`;
        row.append(started);
      }
      if (typeof stage.attempt === 'number' && stage.attempt > 0) {
        const attempt = document.createElement('span');
        attempt.className = 'stage-attempt';
        attempt.dataset.testid = `stage-attempt-${stage.name}`;
        attempt.textContent = `#${stage.attempt}`;
        extra.append(attempt);
      }
      if (stage.status !== 'running') {
        const time = document.createElement('span');
        time.className = 'stage-started';
        time.dataset.testid = `stage-time-${stage.name}`;
        time.textContent = `开始 ${stage.startedAt ?? '—'}`;
        row.append(time);
        const finished = document.createElement('span');
        finished.className = 'stage-finished';
        finished.dataset.testid = `stage-finished-${stage.name}`;
        finished.textContent = `结束 ${stage.finishedAt ?? '—'}`;
        row.append(finished);
      } else {
        const finished = document.createElement('span');
        finished.className = 'stage-finished';
        finished.dataset.testid = `stage-finished-${stage.name}`;
        finished.textContent = '结束 —';
        row.append(finished);
      }

      if (
        stage.status === 'failed' ||
        stage.status === 'needs_user' ||
        stage.status === 'pending'
      ) {
        if (stage.code) {
          const code = document.createElement('span');
          code.className = 'stage-code';
          code.dataset.testid = 'stage-code';
          code.textContent = stage.code;
          extra.append(code);
        }
        if (stage.message) {
          const message = document.createElement('span');
          message.className = 'stage-message';
          message.dataset.testid = 'stage-message';
          message.textContent = stage.message;
          extra.append(message);
        }
        if (stage.retryAction) {
          const action = document.createElement('span');
          action.className = 'stage-action';
          action.dataset.testid = 'stage-action';
          action.textContent = stage.retryAction;
          extra.append(action);
        }
      }

      const retryable =
        CHAIN_ORDER.includes(stage.name) &&
        predecessorsSucceeded(detail.stages, index) &&
        (stage.status === 'failed' ||
          stage.status === 'needs_user' ||
          (stage.status === 'pending' && index === chainStart) ||
          (stage.name === 'package' && stage.status === 'succeeded'));
      if (retryable) {
        const retry = document.createElement('button');
        retry.dataset.testid =
          stage.name === 'package' && stage.status === 'succeeded'
            ? 'package-regenerate'
            : 'stage-retry';
        retry.className = 'stage-retry';
        retry.textContent =
          stage.name === 'package' && stage.status === 'succeeded'
            ? '重新生成任务包'
            : stage.status === 'pending'
              ? '开始处理'
              : '重试';
        retry.addEventListener('click', () => {
          callRetry(taskId, stage.name);
        });
        extra.append(retry);
      }

      if (stage.status === 'running' && CHAIN_ORDER.includes(stage.name)) {
        const cancel = document.createElement('button');
        cancel.dataset.testid = `stage-cancel-${stage.name}`;
        cancel.className = 'stage-retry';
        cancel.textContent = '取消阶段';
        cancel.addEventListener('click', () =>
          callStageAction(taskId, 'cancel'),
        );
        extra.append(cancel);
      }

      if (
        stage.name === 'subtitle' &&
        stage.status === 'needs_user' &&
        (stage.code === 'SUBTITLE_NO_AVAILABLE' ||
          stage.code === 'SUBTITLE_NO_TRACKS' ||
          stage.code === 'ASR_ENV_MISSING' ||
          stage.code === 'ASR_FAILED' ||
          stage.code === 'ASR_TIMEOUT' ||
          stage.code === 'ASR_VIDEO_MISSING' ||
          stage.code === 'SUBTITLE_INVALID_FORMAT')
      ) {
        const asrButton = document.createElement('button');
        asrButton.dataset.testid = 'subtitle-asr-transcribe';
        asrButton.className = 'stage-retry';
        asrButton.textContent = 'FunASR 转写';
        asrButton.disabled =
          typeof api.transcribeAsr !== 'function' ||
          asrSetupState?.status === 'running';
        asrButton.addEventListener('click', () => {
          callAsrTranscribe(taskId);
        });
        extra.append(asrButton);
      }

      if (
        stage.name === 'subtitle' &&
        stage.status === 'needs_user' &&
        stage.code === 'ASR_ENV_MISSING'
      ) {
        appendAsrSetupControls(extra);
      }

      if (
        stage.name === 'subtitle' &&
        stage.status === 'needs_user' &&
        stage.code === 'SUBTITLE_NO_AVAILABLE'
      ) {
        const languageRow = document.createElement('span');
        languageRow.className = 'stage-language';
        const select = document.createElement('select');
        select.dataset.testid = 'subtitle-language';
        const preferred = (summary as Record<string, unknown> | undefined)
          ?.subtitlePreferredLanguage;
        const defaultLanguage =
          typeof preferred === 'string' && preferred in SUBTITLE_LABELS
            ? preferred
            : 'auto';
        for (const [value, label] of Object.entries(SUBTITLE_LABELS)) {
          const option = document.createElement('option');
          option.value = value;
          option.textContent = label;
          option.selected = value === defaultLanguage;
          select.append(option);
        }
        select.value = defaultLanguage;
        const languageRetry = document.createElement('button');
        languageRetry.dataset.testid = 'subtitle-language-retry';
        languageRetry.className = 'stage-retry';
        languageRetry.textContent = '选择语言后重试';
        languageRetry.addEventListener('click', () => {
          callRetry(taskId, 'subtitle', {
            subtitleLanguage: select.value,
          });
        });
        languageRow.append(select, languageRetry);
        extra.append(languageRow);
      }

      if (
        stage.name === 'subtitle' &&
        stage.status === 'needs_user' &&
        stage.code === 'SUBTITLE_NO_TRACKS' &&
        typeof api.getSettings === 'function'
      ) {
        const sourcePath = detail.paths?.source;
        if (typeof sourcePath === 'string' && sourcePath.length > 0) {
          const pathLine = document.createElement('span');
          pathLine.className = 'stage-path';
          pathLine.dataset.testid = 'subtitle-source-path';
          pathLine.textContent = '素材目录：正在读取…';
          extra.append(pathLine);
          void api
            .getSettings()
            .then((loaded) => {
              if (loaded.ok) {
                pathLine.textContent = `素材目录：${loaded.value.taskRootPath}/${taskId}/${sourcePath}`;
              } else {
                pathLine.remove();
              }
            })
            .catch(() => {
              pathLine.remove();
            });
        }
      }

      if (extra.childElementCount > 0) {
        extra.classList.add('stage-extra-filled');
      }

      item.append(row, extra);
      stages.append(item);
    });
    const hasRunning = detail.stages.some(
      (stage) => stage.status === 'running',
    );
    const materialSucceeded = detail.stages.some(
      (stage) => stage.name === 'material' && stage.status === 'succeeded',
    );
    const videoDeleted = detail.paths?.video === null;
    const extraNodes = [
      renderSubtitleDetail(detail),
      renderPackageDetail(detail),
      renderResultDetail(taskId, detail, userResultText),
    ].filter((node): node is HTMLElement => node !== null);
    if (videoDeleted) {
      const deleted = document.createElement('div');
      deleted.dataset.testid = 'video-deleted';
      deleted.className = 'stage-detail';
      deleted.textContent = '视频已删除';
      extraNodes.push(deleted);
    } else if (materialSucceeded && !hasRunning) {
      const deleteButton = document.createElement('button');
      deleteButton.dataset.testid = 'delete-video';
      deleteButton.className = 'stage-retry';
      deleteButton.textContent = '删除视频';
      deleteButton.addEventListener('click', () =>
        callStageAction(taskId, 'delete'),
      );
      extraNodes.push(deleteButton);
    }
    detailRegion.append(
      detailNameHeading,
      ...(detailVideoTitleLine ? [detailVideoTitleLine] : []),
      metadataCard,
      heading,
      stages,
      ...extraNodes,
    );
    schedulePolling(detail.stages);
    if (autoFetch) {
      callRefreshMetadata(taskId, { automatic: true });
    }
  }

  function renderResultDetail(
    taskId: string,
    detail: TaskDetail,
    userResultText?: string,
  ): HTMLElement | null {
    const packageSucceeded = detail.stages.some(
      (stage) => stage.name === 'package' && stage.status === 'succeeded',
    );
    if (!packageSucceeded) {
      return null;
    }
    const block = document.createElement('div');
    block.dataset.testid = 'result-detail';
    block.className = 'stage-detail result-detail';
    const resultStage = detail.stages.find((stage) => stage.name === 'result');
    const status = detail.result?.status;

    const previousTextarea =
      resultEditorTaskId === taskId ? resultEditor : null;
    let textarea = resultEditor;
    if (textarea === null || resultEditorTaskId !== taskId) {
      textarea = document.createElement('textarea');
      textarea.dataset.testid = 'result-input';
      textarea.className = 'result-input';
      textarea.rows = 10;
      textarea.placeholder =
        '粘贴或输入网页 AI 生成的 Markdown 结果（含时间锚点）';
      textarea.value = userResultText ?? '';
      resultEditor = textarea;
      resultEditorTaskId = taskId;
    } else if (previousTextarea !== null) {
      // Keep the user's in-progress text across re-renders for the same task.
      textarea.value = previousTextarea.value;
    }
    block.append(textarea);

    const actions = document.createElement('div');
    actions.className = 'result-actions';
    const save = document.createElement('button');
    save.dataset.testid = 'result-save';
    save.textContent = '保存草稿';
    save.addEventListener('click', () => {
      callResultAction(taskId, 'save', textarea.value);
    });
    const validate = document.createElement('button');
    validate.dataset.testid = 'result-validate';
    validate.className = 'primary';
    validate.textContent = status === 'validated' ? '重新校验' : '校验并完成';
    validate.addEventListener('click', () => {
      callResultAction(taskId, 'validate', textarea.value);
    });
    actions.append(save, validate);
    block.append(actions);

    if (status === 'validated') {
      const done = document.createElement('div');
      done.dataset.testid = 'result-final-note';
      done.textContent = `最终笔记：${detail.paths?.finalNote ?? 'notes/final.md'}`;
      const summary = document.createElement('div');
      summary.dataset.testid = 'result-validation';
      const validation = detail.result?.validation;
      summary.textContent = `校验通过：版本 ${validation?.packageRevision ?? detail.package?.revision ?? '?'} / 锚点 ${validation?.anchorCount ?? '?'}`;
      block.append(done, summary);
    } else if (status === 'invalid' || status === 'awaiting_result') {
      const statusNode = document.createElement('div');
      statusNode.dataset.testid = 'result-status';
      statusNode.textContent =
        status === 'awaiting_result'
          ? '结果草稿已保存，等待校验。'
          : '结果校验未通过。';
      block.append(statusNode);
    }
    if (
      resultStage &&
      (resultStage.status === 'failed' || resultStage.status === 'needs_user')
    ) {
      if (resultStage.code) {
        const code = document.createElement('div');
        code.dataset.testid = 'result-error-code';
        code.textContent = resultStage.code;
        block.append(code);
      }
      if (resultStage.message) {
        const message = document.createElement('div');
        message.dataset.testid = 'result-error-message';
        message.textContent = resultStage.message;
        block.append(message);
      }
      if (resultStage.retryAction) {
        const action = document.createElement('div');
        action.dataset.testid = 'result-retry-action';
        action.textContent = resultStage.retryAction;
        block.append(action);
      }
    }
    return block;
  }

  function callResultAction(
    taskId: string,
    action: 'save' | 'validate',
    markdown: string,
  ): void {
    errorRegion.textContent = '';
    const request =
      action === 'save'
        ? api.saveUserResult(taskId, markdown)
        : api.validateAndComplete(taskId, markdown);
    void request
      .then((result) => {
        if (closed) {
          return;
        }
        if (!result.ok) {
          errorRegion.textContent = `${result.code}: ${result.message ?? ''}`;
          if (result.code === 'ROOT_UNAVAILABLE') {
            showRootUnavailable(result.message);
          }
          void loadDetail(taskId);
          return;
        }
        if (resultEditorTaskId === taskId && resultEditor) {
          resultEditor.value = result.userResultText;
        }
        void loadDetail(taskId, result.userResultText);
        void refreshList();
      })
      .catch((error) => {
        errorRegion.textContent = `结果处理失败: ${(error as Error).message}`;
      });
  }

  function callRetry(
    taskId: string,
    stageName: string,
    options?: { subtitleLanguage?: string },
  ): void {
    errorRegion.textContent = '';
    const request = options
      ? api.retryTask(taskId, stageName, options)
      : api.retryTask(taskId, stageName);
    void request
      .then((result) => {
        if (closed) {
          return;
        }
        if (!result.ok) {
          errorRegion.textContent = `${result.code}: ${result.message ?? ''}`;
          if (result.code === 'ROOT_UNAVAILABLE') {
            showRootUnavailable(result.message);
          }
          // ARTIFACTS_INVALID resets stages on disk: reload to show the reset
          // chain and the invalid paths from the message.
          void loadDetail(taskId);
          return;
        }
        void loadDetail(taskId);
        void refreshList();
      })
      .catch((error) => {
        errorRegion.textContent = `重试失败: ${(error as Error).message}`;
      });
  }

  function callAsrSetupStart(): void {
    errorRegion.textContent = '';
    if (typeof api.funasrSetupStart !== 'function') {
      errorRegion.textContent =
        'ASR_SETUP_UNAVAILABLE: 当前运行环境不支持一键安装 FunASR 环境。';
      return;
    }
    if (asrSetupState?.status === 'running') {
      return;
    }
    asrSetupState = {
      jobId: '',
      status: 'running',
      code: null,
      message: null,
      environmentReady: false,
      logs: [],
    };
    rerenderCurrentDetail();
    void api
      .funasrSetupStart()
      .then((result) => {
        if (closed) {
          return;
        }
        if (!result.ok) {
          asrSetupState = {
            jobId: '',
            status: 'failed',
            code: result.code,
            message: result.message ?? null,
            environmentReady: false,
            logs: asrSetupState?.logs ?? [],
          };
          errorRegion.textContent = `${result.code}: ${result.message ?? ''}`;
          rerenderCurrentDetail();
          return;
        }
        if (asrSetupState !== null && asrSetupState.status === 'running') {
          asrSetupState.jobId = result.jobId;
          rerenderCurrentDetail();
        }
      })
      .catch(() => {
        if (closed) {
          return;
        }
        asrSetupState = {
          jobId: '',
          status: 'failed',
          code: 'FATAL_INSTALL_FAILED',
          message: null,
          environmentReady: false,
          logs: [],
        };
        rerenderCurrentDetail();
      });
  }

  function callAsrSetupCancel(): void {
    const state = asrSetupState;
    if (
      state === null ||
      state.status !== 'running' ||
      state.jobId === '' ||
      typeof api.funasrSetupCancel !== 'function'
    ) {
      return;
    }
    void api
      .funasrSetupCancel(state.jobId)
      .then(() => undefined)
      .catch(() => undefined);
  }

  function appendAsrSetupControls(extra: HTMLElement): void {
    const state = asrSetupState;
    const panel = document.createElement('div');
    panel.dataset.testid = 'subtitle-asr-setup-panel';
    panel.className = 'asr-setup-panel';
    panel.dataset.state = state === null ? 'idle' : state.status;
    const header = document.createElement('div');
    header.className = 'asr-setup-header';
    const title = document.createElement('span');
    title.className = 'asr-setup-title';
    title.dataset.testid = 'subtitle-asr-setup-status';
    const actions = document.createElement('div');
    actions.className = 'asr-setup-actions';

    const addInstallButton = () => {
      if (typeof api.funasrSetupStart !== 'function') {
        return;
      }
      const install = document.createElement('button');
      install.type = 'button';
      install.dataset.testid = 'subtitle-asr-setup';
      install.className = 'stage-retry asr-setup-install';
      install.textContent = '一键安装环境';
      install.addEventListener('click', () => callAsrSetupStart());
      actions.append(install);
    };

    if (state === null) {
      title.textContent = 'FunASR 环境尚未就绪';
      addInstallButton();
    } else if (state.status === 'running') {
      title.textContent = '正在安装 FunASR 环境…';
      const spinner = document.createElement('span');
      spinner.className = 'asr-setup-spinner';
      spinner.setAttribute('aria-hidden', 'true');
      title.prepend(spinner);
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.dataset.testid = 'subtitle-asr-setup-cancel';
      cancel.className = 'stage-retry asr-setup-cancel';
      cancel.textContent = '取消';
      cancel.disabled =
        typeof api.funasrSetupCancel !== 'function' || state.jobId === '';
      cancel.addEventListener('click', () => callAsrSetupCancel());
      actions.append(cancel);
    } else if (state.status === 'succeeded' && state.environmentReady) {
      title.textContent = 'FunASR 环境已就绪';
    } else {
      title.textContent =
        state.code === 'FATAL_NO_PYTHON'
          ? '需要先安装 Python 3.10+'
          : state.code === 'DOWNLOAD_CANCELLED'
            ? '安装已取消'
            : state.code === 'ASR_ENV_MISSING'
              ? '环境探测未通过'
              : 'FunASR 环境安装失败';
      addInstallButton();
    }
    header.append(title, actions);
    panel.append(header);

    if (state !== null && state.status !== 'running') {
      const message = document.createElement('p');
      message.dataset.testid = 'subtitle-asr-setup-message';
      message.className = 'asr-setup-message';
      if (state.status === 'succeeded' && state.environmentReady) {
        message.textContent =
          'FunASR 环境已就绪，可点击「FunASR 转写」开始转写。';
      } else if (state.code === 'FATAL_NO_PYTHON') {
        message.append('需先安装 Python 3.10+，请从 ');
        const link = document.createElement('a');
        link.dataset.testid = 'subtitle-asr-setup-download';
        link.href = 'https://www.python.org/downloads/';
        link.target = '_blank';
        link.rel = 'noreferrer';
        link.textContent = 'https://www.python.org/downloads/';
        message.append(link, ' 下载安装后重试。');
      } else if (state.code === 'DOWNLOAD_CANCELLED') {
        message.textContent = '已取消安装，可重试一键安装。';
      } else if (state.code === 'ASR_ENV_MISSING') {
        message.textContent =
          '环境探测仍未通过，请重试一键安装或参考 setup_models.sh 手动安装。';
      } else {
        message.textContent =
          'FunASR 环境安装或模型预热失败，请检查网络连接后重试。';
      }
      panel.append(message);
    }
    if (
      state !== null &&
      (state.logs.length > 0 || state.status === 'running')
    ) {
      const logWrap = document.createElement('div');
      logWrap.className = 'asr-setup-log-wrap';
      const logLabel = document.createElement('div');
      logLabel.className = 'asr-setup-log-label';
      logLabel.textContent = '安装日志';
      const log = document.createElement('pre');
      log.dataset.testid = 'subtitle-asr-setup-log';
      log.className = 'asr-setup-log';
      log.textContent = state.logs.join('\n');
      logWrap.append(logLabel, log);
      panel.append(logWrap);
      asrSetupLogElement = log;
      log.scrollTop = log.scrollHeight;
    }
    extra.append(panel);
  }

  function callAsrTranscribe(taskId: string): void {
    errorRegion.textContent = '';
    if (typeof api.transcribeAsr !== 'function') {
      errorRegion.textContent =
        'ASR_TRANSCRIBE_UNAVAILABLE: 当前运行环境不支持 FunASR 转写。';
      return;
    }
    void api
      .transcribeAsr(taskId)
      .then((result) => {
        if (closed) {
          return;
        }
        if (!result.ok) {
          errorRegion.textContent = `${result.code}: ${result.message ?? ''}`;
          if (result.code === 'ROOT_UNAVAILABLE') {
            showRootUnavailable(result.message);
          }
          void loadDetail(taskId);
          return;
        }
        void loadDetail(taskId);
        void refreshList();
      })
      .catch(() => {
        errorRegion.textContent = '转写失败: ASR_FAILED';
      });
  }

  function callStageAction(taskId: string, action: 'cancel' | 'delete'): void {
    errorRegion.textContent = '';
    const request =
      action === 'cancel' ? api.cancelStage(taskId) : api.deleteVideo(taskId);
    void request
      .then((result) => {
        if (closed) {
          return;
        }
        if (!result.ok) {
          errorRegion.textContent = `${result.code}: ${result.message ?? ''}`;
          if (result.code === 'ROOT_UNAVAILABLE') {
            showRootUnavailable(result.message);
          }
          void loadDetail(taskId);
          void refreshList();
          return;
        }
        void loadDetail(taskId);
        void refreshList();
      })
      .catch((error) => {
        errorRegion.textContent = `操作失败: ${(error as Error).message}`;
      });
  }

  function renderSubtitleDetail(detail: TaskDetail): HTMLElement | null {
    const subtitle = detail.subtitle;
    if (!subtitle || subtitle.cueCount === 0) {
      return null;
    }
    const block = document.createElement('div');
    block.dataset.testid = 'subtitle-detail';
    block.className = 'stage-detail';
    const type = subtitle.subtitleType ?? '未知';
    const language = subtitle.language
      ? (SUBTITLE_LABELS[subtitle.language] ?? subtitle.language)
      : '未知';
    block.textContent = `字幕：${type} / ${language} / ${subtitle.cueCount} 句段 / 覆盖 ${subtitle.coveredSeconds} 秒 / ${subtitle.path ?? '无路径'}`;
    return block;
  }

  function renderPackageDetail(detail: TaskDetail): HTMLElement | null {
    const info = detail.package;
    if (!info || info.revision <= 0) {
      return null;
    }
    const cueCount = detail.subtitle?.cueCount ?? 0;
    const chunkCount = packageChunkCount(detail);
    const block = document.createElement('div');
    block.dataset.testid = 'package-detail';
    block.className = 'stage-detail';
    block.textContent = `任务包：版本 ${info.revision} / ${cueCount} 句段 / ${chunkCount} 分块 / ${detail.paths?.package ?? 'package'}`;
    if (info.evidenceSha256) {
      const hash = document.createElement('span');
      hash.dataset.testid = 'package-evidence-hash';
      hash.textContent = ` / 证据指纹 ${info.evidenceSha256}`;
      block.append(hash);
    }
    return block;
  }

  function loadDetail(taskId: string, knownResultText?: string): Promise<void> {
    if (activeTaskId !== taskId || deletedTaskIds.has(taskId)) {
      return Promise.resolve();
    }
    const requestToken = (detailRequestToken += 1);
    const requestEpoch = stateEpoch;
    const requestedTaskId = taskId;
    return api
      .getTask(taskId)
      .then((result) => {
        if (closed) {
          return;
        }
        if (
          requestToken !== detailRequestToken ||
          activeTaskId !== requestedTaskId ||
          requestEpoch !== stateEpoch ||
          deletedTaskIds.has(requestedTaskId)
        ) {
          return;
        }
        if (!result.ok) {
          stopPolling();
          errorRegion.textContent = `打开任务失败: ${result.code}`;
          if (result.code === 'ROOT_UNAVAILABLE') {
            showRootUnavailable();
          }
          return;
        }
        hideRootUnavailable();
        const userResultText = knownResultText ?? result.userResultText;
        currentDetail = {
          taskId: requestedTaskId,
          detail: result.task,
          userResultText,
        };
        renderDetail(requestedTaskId, result.task, userResultText);
        hooks?.onActiveTaskChange?.(
          requestedTaskId,
          packageChunkCount(result.task),
        );
      })
      .catch((error) => {
        if (
          closed ||
          requestToken !== detailRequestToken ||
          activeTaskId !== requestedTaskId ||
          requestEpoch !== stateEpoch ||
          deletedTaskIds.has(requestedTaskId)
        ) {
          return;
        }
        stopPolling();
        errorRegion.textContent = `打开任务失败: ${(error as Error).message}`;
      });
  }

  function openTask(taskId: string): void {
    if (activeTaskId !== taskId) {
      expandedDescriptionTaskId = null;
      clearPartSelectionAndResults();
      clearCollectionSelectionAndResults();
    }
    resetActionState();
    activeTaskId = taskId;
    activeSummarySignature = summarySignature(
      tasks.find((task) => task.id === taskId),
    );
    if (resultEditorTaskId !== taskId) {
      resultEditor = null;
      resultEditorTaskId = null;
    }
    renderTasks();
    renderActionBar();
    hooks?.onActiveTaskChange?.(taskId, null);
    void loadDetail(taskId);
  }

  function matchesSearch(task: TaskSummary, query: string): boolean {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return true;
    }
    const fields: Array<string | undefined> = [
      task.title,
      task.displayName,
      task.bvid,
      task.metadata?.uploader ?? undefined,
      ...(task.metadata?.tags ?? []),
      task.metadata?.mainCategory,
      task.metadata?.subCategory ?? undefined,
    ];
    return fields.some((field) =>
      (field ?? '').toLowerCase().includes(normalized),
    );
  }

  function filterTasks(): TaskSummary[] {
    return tasks.filter((task) => {
      if (!matchesSearch(task, searchQuery)) {
        return false;
      }
      if (
        mainCategoryFilter !== '' &&
        taskCategory(task) !== mainCategoryFilter
      ) {
        return false;
      }
      if (
        subCategoryFilter !== '' &&
        nonEmpty(task.metadata?.subCategory) !== subCategoryFilter
      ) {
        return false;
      }
      const status = task.status ?? 'pending';
      if (statusFilter !== '' && status !== statusFilter) {
        return false;
      }
      return true;
    });
  }

  function subCategoryNames(): string[] {
    const names: string[] = [];
    for (const task of tasks) {
      if (
        mainCategoryFilter !== '' &&
        taskCategory(task) !== mainCategoryFilter
      ) {
        continue;
      }
      const sub = nonEmpty(task.metadata?.subCategory);
      if (sub) {
        names.push(sub);
      }
    }
    return [...new Set(names)].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
  }

  function syncFilterControls(): void {
    const mainOptions = sortCategoryNames(tasks.map(taskCategory)).map(
      (name) => ({ value: name, label: name }),
    );
    mainCategoryFilter = replaceSelectOptions(
      mainFilter,
      [{ value: '', label: '全部主分区' }, ...mainOptions],
      mainCategoryFilter,
    );
    const subOptions = subCategoryNames().map((name) => ({
      value: name,
      label: name,
    }));
    subCategoryFilter = replaceSelectOptions(
      subFilter,
      [{ value: '', label: '全部子分区' }, ...subOptions],
      subCategoryFilter,
    );
    statusFilterSelect.value = statusFilter;
  }

  function renderTaskItem(task: TaskSummary): HTMLLIElement {
    const item = document.createElement('li');
    item.className = 'task-item-row';
    const button = document.createElement('button');
    button.dataset.testid = 'task-item';
    button.className = 'task-item';
    button.textContent = taskLabel(task);
    button.title = taskFullName(task);
    const active = task.id === activeTaskId;
    button.dataset.active = active ? 'true' : 'false';
    if (active) {
      button.setAttribute('aria-current', 'true');
    }
    button.addEventListener('click', () => openTask(task.id));
    item.append(button);
    const parentTitle = displayableParentTitle(task.videoTitle, task.title);
    if (parentTitle) {
      const parent = document.createElement('span');
      parent.dataset.testid = 'task-item-video-title';
      parent.className = 'task-item-video-title';
      parent.textContent = truncateLabel(parentTitle);
      parent.title = parentTitle;
      item.append(parent);
    }
    const metaParts: string[] = [];
    const subCategory = nonEmpty(task.metadata?.subCategory);
    if (subCategory) {
      metaParts.push(subCategory);
    }
    const tags = (task.metadata?.tags ?? [])
      .map((tag) => nonEmpty(tag))
      .filter((tag) => tag.length > 0);
    if (tags.length > 0) {
      metaParts.push(tags.slice(0, 3).join(' / '));
    }
    if (metaParts.length > 0) {
      const meta = document.createElement('span');
      meta.dataset.testid = 'task-item-meta';
      meta.className = 'task-item-meta';
      meta.textContent = metaParts.join(' · ');
      item.append(meta);
    }
    return item;
  }

  function renderTasks(): void {
    syncFilterControls();
    list.innerHTML = '';
    for (const task of filterTasks()) {
      list.append(renderTaskItem(task));
    }
    renderSkipped();
    if (actionMode === 'idle') {
      renderActionBar();
    }
    if (createState === 'selecting') {
      renderPartPanel();
    }
  }

  async function refreshList(): Promise<void> {
    const requestToken = (listRequestToken += 1);
    const requestEpoch = stateEpoch;
    try {
      const result = await api.listTasks();
      if (closed) {
        return;
      }
      if (requestToken !== listRequestToken || requestEpoch !== stateEpoch) {
        return;
      }
      if (
        !result.ok &&
        'code' in result &&
        result.code === 'ROOT_UNAVAILABLE'
      ) {
        // Root lost: surface the recovery state but keep already-loaded tasks.
        stopMetadataPolling();
        showRootUnavailable(result.message);
        return;
      }
      if (!('tasks' in result)) {
        return;
      }
      hideRootUnavailable();
      const existing = [...tasks];
      const listedIds = new Set(result.tasks.map((task) => task.id));
      const nextTasks = result.tasks.filter(
        (task) => !deletedTaskIds.has(task.id),
      );
      for (const task of existing) {
        if (
          !listedIds.has(task.id) &&
          !deletedTaskIds.has(task.id) &&
          !deleteFailedTaskIds.has(task.id)
        ) {
          nextTasks.push(task);
        }
      }
      let reconciled = false;
      for (const id of [...deleteFailedTaskIds]) {
        const stillListed = result.tasks.some((task) => task.id === id);
        deleteFailedTaskIds.delete(id);
        if (stillListed) {
          continue;
        }
        deletedTaskIds.add(id);
        const index = nextTasks.findIndex((task) => task.id === id);
        if (index >= 0) {
          nextTasks.splice(index, 1);
        }
        reconciled = true;
        if (activeTaskId === id) {
          clearSelectedTask(id);
        }
      }
      if (reconciled) {
        stateEpoch += 1;
        detailRequestToken += 1;
        resetActionState();
      }
      tasks.length = 0;
      tasks.push(...nextTasks);
      skipped = result.skipped;
      renderTasks();
      if (activeTaskId !== null) {
        let rerenderParts = pruneSelectedPartsForActiveTask();
        const collectionPruned = pruneSelectedCollectionForActiveTask();
        if (!rerenderParts && currentDetail?.taskId === activeTaskId) {
          if (extractValidPages(currentDetail.detail.metadata).length > 1) {
            rerenderParts = true;
          }
          const collectionState = extractCollectionState(
            currentDetail.detail.metadata,
          );
          if (
            collectionState.kind === 'ready' &&
            collectionState.collection.totalEpisodes > 1
          ) {
            rerenderParts = true;
          }
        }
        if (rerenderParts || collectionPruned) {
          rerenderCurrentDetail(activeTaskId);
        }
        const summary = tasks.find((task) => task.id === activeTaskId);
        const signature = summarySignature(summary);
        if (signature !== activeSummarySignature) {
          activeSummarySignature = signature;
          void loadDetail(activeTaskId);
        }
      }
      syncMetadataPolling();
    } catch (error) {
      if (
        closed ||
        requestToken !== listRequestToken ||
        requestEpoch !== stateEpoch
      ) {
        return;
      }
      errorRegion.textContent = `加载任务失败: ${(error as Error).message}`;
      if ((error as Error).message.includes('根目录不可用')) {
        stopMetadataPolling();
        showRootUnavailable((error as Error).message);
      }
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (closed || createState !== 'idle') {
      return;
    }
    const snapshot = input.value;
    const requestToken = (createRequestToken += 1);
    createSourceSnapshot = snapshot;
    createSelection = null;
    selectedPartEpisode = null;
    createState = 'probing';
    errorRegion.textContent = '';
    syncCreateUi();
    void api
      .createTask(snapshot)
      .then((result) => {
        if (
          closed ||
          requestToken !== createRequestToken ||
          createState !== 'probing'
        ) {
          return;
        }
        if (result.ok && 'selection' in result) {
          createSelection = {
            ...result.selection,
            pages: [...result.selection.pages].sort(
              (a, b) => a.episodeNumber - b.episodeNumber,
            ),
          };
          selectedPartEpisode = null;
          createState = 'selecting';
          syncCreateUi();
          return;
        }
        resetCreateToIdle();
        if (!result.ok) {
          errorRegion.textContent = `${result.code}: ${result.message ?? '无法创建任务'}`;
          renderTasks();
          // A lost task root shows the recovery state; do not refetch or
          // rebuild the root from the renderer.
          if (result.code === 'ROOT_UNAVAILABLE') {
            showRootUnavailable(result.message);
          } else {
            void refreshList();
          }
          return;
        }

        if (result.created) {
          tasks.unshift(result.task);
          input.value = '';
          metadataPollingPaused = false;
        }
        renderTasks();
        if (activeTaskId === result.task.id) {
          void loadDetail(result.task.id);
        } else {
          openTask(result.task.id);
        }
        void refreshList();
      })
      .catch((error) => {
        if (
          closed ||
          requestToken !== createRequestToken ||
          createState !== 'probing'
        ) {
          return;
        }
        resetCreateToIdle();
        errorRegion.textContent = `创建任务失败: ${(error as Error).message}`;
      });
  });

  container.append(
    form,
    errorRegion,
    partPanel,
    rootRecovery,
    controls,
    list,
    skippedList,
    actionBar,
    detailRegion,
  );

  if (typeof api.funasrSetupLog === 'function') {
    asrSetupUnsubLog = api.funasrSetupLog((event) => {
      if (closed) {
        return;
      }
      if (asrSetupState === null || asrSetupState.status !== 'running') {
        return;
      }
      if (asrSetupState.jobId !== '' && event.jobId !== asrSetupState.jobId) {
        return;
      }
      if (asrSetupState.jobId === '') {
        asrSetupState.jobId = event.jobId;
      }
      asrSetupState.logs.push(event.line);
      if (asrSetupLogElement) {
        asrSetupLogElement.textContent = asrSetupState.logs.join('\n');
        asrSetupLogElement.scrollTop = asrSetupLogElement.scrollHeight;
      }
    });
  }
  if (typeof api.funasrSetupDone === 'function') {
    asrSetupUnsubDone = api.funasrSetupDone((event) => {
      if (closed) {
        return;
      }
      if (asrSetupState === null || asrSetupState.status !== 'running') {
        return;
      }
      if (asrSetupState.jobId !== '' && event.jobId !== asrSetupState.jobId) {
        return;
      }
      asrSetupState.jobId = event.jobId;
      asrSetupState.code = event.code ?? null;
      asrSetupState.message = event.message ?? null;
      asrSetupState.environmentReady = event.environmentReady;
      asrSetupState.status =
        event.ok && event.environmentReady ? 'succeeded' : 'failed';
      rerenderCurrentDetail();
      if (event.ok && event.environmentReady && activeTaskId !== null) {
        void loadDetail(activeTaskId);
        void refreshList();
      }
    });
  }

  void refreshList();
}
