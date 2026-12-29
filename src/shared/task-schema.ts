import type {
  MultiPartSelection,
  VideoCollection,
  VideoPartOption,
} from './task-contracts.js';

export type TaskStageName =
  | 'environment'
  | 'link'
  | 'material'
  | 'subtitle'
  | 'package'
  | 'manual'
  | 'result';

export const TASK_STAGE_NAMES: readonly TaskStageName[] = [
  'environment',
  'link',
  'material',
  'subtitle',
  'package',
  'manual',
  'result',
];

export type TaskStageStatus =
  'pending' | 'running' | 'succeeded' | 'failed' | 'needs_user';

export interface TaskStage {
  name: TaskStageName;
  status: TaskStageStatus;
  attempt: number;
  code: string | null;
  message: string | null;
  retryAction: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface TaskArtifact {
  path: string;
  kind: string;
  sizeBytes: number;
  sha256: string;
  lifecycle: 'current' | 'partial' | 'superseded' | 'deleted';
}

export interface TaskVideoMetadata {
  status: 'ok' | 'failed';
  fetchedAt: string | null;
  lastAttemptAt: string;
  errorCode: string | null;
  tid: number | null;
  tidV2: number | null;
  mainCategory: string;
  subCategory: string | null;
  tags: string[];
  uploader: string | null;
  publishedAt: string | null;
  durationSeconds: number | null;
  stats: { views: number; likes: number; danmaku: number } | null;
  description: string | null;
  pages?: VideoPartOption[];
  collection?: VideoCollection | null;
}

export type TaskAggregateStatus =
  'pending' | 'running' | 'failed' | 'needs_user' | 'completed';

export interface TaskRecord {
  schemaVersion: 1;
  id: string;
  dedupeKey: string;
  source: {
    input: string;
    canonicalUrl: string;
    bvid: string;
    episodeNumber: number;
    title: string;
    videoTitle?: string;
    uploader: string;
    durationSeconds: number | null;
  };
  paths: {
    root: string;
    source: string | null;
    package: string | null;
    notes: string | null;
    result: string | null;
    video: string | null;
    subtitle: string | null;
    finalNote: string | null;
  };
  subtitle: {
    path: string | null;
    language: string | null;
    subtitleType: string | null;
    cueCount: number;
    coveredSeconds: number;
  };
  package: {
    revision: number;
    evidenceSha256: string | null;
    generatedAt: string | null;
  };
  stages: TaskStage[];
  artifacts: TaskArtifact[];
  browser: {
    entryId: string | null;
    partitionKey: string | null;
    lastOpenedAt: string | null;
  };
  result: {
    status: 'empty' | 'awaiting_result' | 'invalid' | 'validated';
    userResultPath: string | null;
    validation: Record<string, unknown> | null;
  };
  createdAt: string;
  updatedAt: string;
  displayName?: string;
  metadata?: TaskVideoMetadata;
  [key: string]: unknown;
}

export interface TaskSummary {
  id: string;
  canonicalUrl: string;
  bvid: string;
  episodeNumber: number;
  title: string;
  videoTitle?: string;
  createdAt: string;
  updatedAt: string;
  currentStage: TaskStageName;
  displayName?: string;
  status: TaskAggregateStatus;
  metadata?: TaskVideoMetadata;
}

function aggregateStatus(stages: TaskStage[]): TaskAggregateStatus {
  if (stages.some((stage) => stage.status === 'running')) {
    return 'running';
  }
  if (stages.some((stage) => stage.status === 'failed')) {
    return 'failed';
  }
  if (stages.some((stage) => stage.status === 'needs_user')) {
    return 'needs_user';
  }
  if (
    stages.length > 0 &&
    stages.every((stage) => stage.status === 'succeeded')
  ) {
    return 'completed';
  }
  return 'pending';
}

function cloneCollection(collection: VideoCollection): VideoCollection {
  return {
    id: collection.id,
    title: collection.title,
    sections: collection.sections.map((section) => ({
      title: section.title,
      episodes: section.episodes.map((episode) => ({ ...episode })),
    })),
  };
}

function cloneMetadata(metadata: TaskVideoMetadata): TaskVideoMetadata {
  return {
    ...metadata,
    tags: [...metadata.tags],
    stats: metadata.stats ? { ...metadata.stats } : null,
    ...(metadata.pages
      ? { pages: metadata.pages.map((page) => ({ ...page })) }
      : {}),
    ...(metadata.collection !== undefined
      ? {
          collection: metadata.collection
            ? cloneCollection(metadata.collection)
            : null,
        }
      : {}),
  };
}

export function toTaskSummary(task: TaskRecord): TaskSummary {
  const currentStage =
    task.stages.find((stage) => stage.status !== 'succeeded')?.name ??
    ('result' satisfies TaskStageName);

  return {
    id: task.id,
    canonicalUrl: task.dedupeKey,
    bvid: task.source.bvid,
    episodeNumber: task.source.episodeNumber,
    title: task.source.title,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    currentStage,
    status: aggregateStatus(task.stages),
    ...(typeof task.source.videoTitle === 'string' &&
    task.source.videoTitle.trim().length > 0
      ? { videoTitle: task.source.videoTitle }
      : {}),
    ...(typeof task.displayName === 'string' && task.displayName.length > 0
      ? { displayName: task.displayName }
      : {}),
    ...(task.metadata !== undefined
      ? { metadata: cloneMetadata(task.metadata) }
      : {}),
  };
}

export type CreateTaskResult =
  | { ok: true; created: boolean; task: TaskRecord }
  | { ok: true; selection: MultiPartSelection }
  | { ok: false; code: string; message: string };

export type TaskStoreCreateResult =
  | { ok: true; created: boolean; task: TaskRecord }
  | { ok: false; code: string; message: string };

export type BatchCreatePartResult =
  | {
      episodeNumber: number;
      status: 'created' | 'reused';
      task: TaskSummary;
    }
  | {
      episodeNumber: number;
      status: 'failed';
      code: string;
      message: string;
    };

export type BatchCreatePartsResult =
  | { ok: true; results: BatchCreatePartResult[] }
  | { ok: false; code: string; message: string };

export type BatchCreateCollectionEpisodeResult =
  | {
      bvid: string;
      page: number;
      status: 'created' | 'reused';
      task: TaskSummary;
    }
  | {
      bvid: string;
      page: number;
      status: 'failed';
      code: string;
      message: string;
    };

export type BatchCreateCollectionEpisodesResult =
  | { ok: true; results: BatchCreateCollectionEpisodeResult[] }
  | { ok: false; code: string; message: string };

export type SkippedTaskReason = 'corrupt' | 'future-version';

export interface SkippedTask {
  path: string;
  reason: SkippedTaskReason;
  message: string;
}

export interface TaskListResult {
  tasks: TaskSummary[];
  skipped: SkippedTask[];
}
