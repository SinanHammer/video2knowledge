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
  [key: string]: unknown;
}

export interface TaskSummary {
  id: string;
  canonicalUrl: string;
  bvid: string;
  episodeNumber: number;
  title: string;
  createdAt: string;
  updatedAt: string;
  currentStage: TaskStageName;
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
  };
}

export type CreateTaskResult =
  | { ok: true; created: boolean; task: TaskRecord }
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
