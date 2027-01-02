import type { TaskStageName } from './task-schema.js';
import type { VideoCollection, VideoPartOption } from './task-contracts.js';

export type DownloadStageName = Extract<
  TaskStageName,
  'environment' | 'link' | 'material'
>;

export const DOWNLOAD_STAGE_NAMES: readonly DownloadStageName[] = [
  'environment',
  'link',
  'material',
];

export type PipelineStageName = Extract<
  TaskStageName,
  'environment' | 'link' | 'material' | 'subtitle' | 'package'
>;

export const PIPELINE_STAGE_NAMES: readonly PipelineStageName[] = [
  'environment',
  'link',
  'material',
  'subtitle',
  'package',
];

export type {
  StageErrorInfo,
  PackageManifestEntry,
  SubtitleCandidate,
  SubtitleCue,
  EvidenceChunk,
  EvidenceJson,
  PackageSourceJson,
} from './evidence-contracts.js';
import type {
  PackageManifestEntry,
  StageErrorInfo,
} from './evidence-contracts.js';

export type DownloadErrorInfo = StageErrorInfo;

export type DownloadArtifactKind = 'video' | 'subtitle' | 'metadata';

const LOGIN_RETRY_ACTION = '运行 bili23 --no-color login qr 登录后重试。';

const DOWNLOAD_ERROR_TABLE: Record<string, DownloadErrorInfo> = {
  BILI23_NOT_FOUND: {
    code: 'BILI23_NOT_FOUND',
    needsUser: false,
    message: '未找到 bili23 命令行工具。',
    retryAction:
      '安装 bili23（pip install bili23-downloader）；确认命令行可运行 bili23 --version，并位于 PATH；需要登录时运行 bili23 --no-color login qr；完成后点击重试。',
  },
  BILI23_VERSION_UNKNOWN: {
    code: 'BILI23_VERSION_UNKNOWN',
    needsUser: false,
    message: '无法识别 bili23 的版本输出。',
    retryAction: '确认 bili23 已正确安装后重试。',
  },
  CREDENTIALS_MISSING: {
    code: 'CREDENTIALS_MISSING',
    needsUser: true,
    message: '未登录或凭据未配置。',
    retryAction: LOGIN_RETRY_ACTION,
  },
  CREDENTIALS_REQUIRED: {
    code: 'CREDENTIALS_REQUIRED',
    needsUser: true,
    message: 'bili23 需要登录凭据才能继续。',
    retryAction: LOGIN_RETRY_ACTION,
  },
  LINK_PARSE_FAILED: {
    code: 'LINK_PARSE_FAILED',
    needsUser: false,
    message: '解析视频信息失败，链接可能失效或返回内容异常。',
    retryAction:
      '确认链接有效且视频可访问，或改用含目标 BV 号的完整视频链接后重试；若为接口风控或临时异常，请稍后再试。',
  },
  EPISODE_NOT_FOUND: {
    code: 'EPISODE_NOT_FOUND',
    needsUser: false,
    message: '目标分 P 不在该视频中。',
    retryAction: '确认分 P 号后重试。',
  },
  NETWORK_ERROR: {
    code: 'NETWORK_ERROR',
    needsUser: false,
    message: '网络错误，无法访问 B 站。',
    retryAction: '检查网络连接后重试。',
  },
  DISK_FULL: {
    code: 'DISK_FULL',
    needsUser: false,
    message: '磁盘空间不足。',
    retryAction: '清理磁盘空间后重试。',
  },
  FFMPEG_MISSING: {
    code: 'FFMPEG_MISSING',
    needsUser: false,
    message: '缺少 FFmpeg，无法合并音视频。',
    retryAction: '安装 FFmpeg 并确认其在 PATH 中后重试。',
  },
  CONFIG_ERROR: {
    code: 'CONFIG_ERROR',
    needsUser: false,
    message: 'bili23 配置错误。',
    retryAction: '运行 bili23 --no-color login qr 初始化配置并登录后重试。',
  },
  DOWNLOAD_CANCELLED: {
    code: 'DOWNLOAD_CANCELLED',
    needsUser: false,
    message: '下载被取消。',
    retryAction: '重试下载阶段。',
  },
  BILI23_OTHER: {
    code: 'BILI23_OTHER',
    needsUser: false,
    message: 'bili23 返回未知错误。',
    retryAction: '重试；若持续失败请在命令行运行 bili23 查看输出。',
  },
  DOWNLOAD_FAILED: {
    code: 'DOWNLOAD_FAILED',
    needsUser: false,
    message: '下载失败。',
    retryAction: '重试下载阶段。',
  },
  SUBTITLE_MISMATCH: {
    code: 'SUBTITLE_MISMATCH',
    needsUser: false,
    message: '返回的字幕与目标视频不匹配，已拒绝写入字幕文件。',
    retryAction: '检查登录状态后重试下载阶段。',
  },
  ARTIFACTS_MISSING: {
    code: 'ARTIFACTS_MISSING',
    needsUser: false,
    message: '下载产物缺少视频文件。',
    retryAction: '重试下载阶段。',
  },
  ARTIFACT_UNREADABLE: {
    code: 'ARTIFACT_UNREADABLE',
    needsUser: false,
    message: '下载产物存在但无法读取。',
    retryAction: '重试下载阶段。',
  },
  WORKER_CRASHED: {
    code: 'WORKER_CRASHED',
    needsUser: false,
    message: '处理进程异常退出。',
    retryAction: '重试该阶段。',
  },
  WORKER_TIMEOUT: {
    code: 'WORKER_TIMEOUT',
    needsUser: false,
    message: '阶段处理超时，已停止该次执行。',
    retryAction: '重试该阶段；若反复超时，请检查 bili23 与网络连接后重试。',
  },
  VIDEO_QUALITY_UNAVAILABLE: {
    code: 'VIDEO_QUALITY_UNAVAILABLE',
    needsUser: true,
    message: '所选画质不可用（需大会员或视频不支持该画质）。',
    retryAction: '在设置中降低视频画质后重试。',
  },
  INTERRUPTED: {
    code: 'INTERRUPTED',
    needsUser: false,
    message: '上次执行被中断。',
    retryAction: '从失败阶段重试。',
  },
  STAGE_BUSY: {
    code: 'STAGE_BUSY',
    needsUser: false,
    message: '已有任务阶段正在执行，请稍后再试。',
    retryAction: '等待当前阶段完成后重试。',
  },
  STAGE_NOT_AVAILABLE: {
    code: 'STAGE_NOT_AVAILABLE',
    needsUser: false,
    message: '该阶段暂不支持手动执行。',
    retryAction: '仅环境检查、解析、下载、字幕与任务包阶段可手动执行。',
  },
  STAGE_NOT_RETRYABLE: {
    code: 'STAGE_NOT_RETRYABLE',
    needsUser: false,
    message: '前置阶段尚未成功，无法直接执行该阶段。',
    retryAction: '先重试未成功的前置阶段。',
  },
  TASK_NOT_FOUND: {
    code: 'TASK_NOT_FOUND',
    needsUser: false,
    message: '任务不存在或不可用。',
    retryAction: '刷新任务列表后重试。',
  },
  STAGE_NOT_RUNNING: {
    code: 'STAGE_NOT_RUNNING',
    needsUser: false,
    message: '当前没有正在运行的阶段，无法取消。',
    retryAction: '等待阶段进入运行状态后再取消，或刷新任务状态。',
  },
  LOCK_WRITE_FAILED: {
    code: 'LOCK_WRITE_FAILED',
    needsUser: false,
    message: '无法写入任务锁文件，阶段未启动。',
    retryAction: '检查任务目录是否可写后重试。',
  },
  MATERIAL_NOT_READY: {
    code: 'MATERIAL_NOT_READY',
    needsUser: false,
    message: '下载阶段尚未成功，无法删除视频。',
    retryAction: '先完成下载阶段后再删除视频。',
  },
  DELETE_FAILED: {
    code: 'DELETE_FAILED',
    needsUser: false,
    message: '删除视频文件失败。',
    retryAction: '确认视频文件位于当前下载目录且可写后重试。',
  },
  ARTIFACTS_INVALID: {
    code: 'ARTIFACTS_INVALID',
    needsUser: false,
    message: '已有产物校验失败，对应阶段已重置。',
    retryAction: '重试被重置的阶段以重新生成产物。',
  },
  ROOT_UNAVAILABLE: {
    code: 'ROOT_UNAVAILABLE',
    needsUser: false,
    message: '任务根目录不可用，请重新选择任务根目录。',
    retryAction: '重新选择任务根目录后刷新任务列表。',
  },
  INVALID_DISPLAY_NAME: {
    code: 'INVALID_DISPLAY_NAME',
    needsUser: false,
    message: '任务名称无效：必须是文本且不超过 200 个字符。',
    retryAction: '修改任务名称后重试。',
  },
  DELETE_TASK_FAILED: {
    code: 'DELETE_TASK_FAILED',
    needsUser: false,
    message: '删除任务失败，任务仍保留在列表中。',
    retryAction: '检查任务目录是否可写或文件是否被占用后重试。',
  },
  METADATA_FETCH_FAILED: {
    code: 'METADATA_FETCH_FAILED',
    needsUser: false,
    message: '获取视频信息失败。',
    retryAction: '检查网络连接后点击「刷新信息」重试。',
  },
};

export function getDownloadError(code: string): DownloadErrorInfo | null {
  return DOWNLOAD_ERROR_TABLE[code] ?? null;
}

export function bili23ExitCodeToError(
  exitCode: number,
): DownloadErrorInfo | null {
  if (exitCode === 0) {
    return null;
  }
  switch (exitCode) {
    case 3:
      return getDownloadError('DOWNLOAD_CANCELLED');
    case 4:
      return getDownloadError('LINK_PARSE_FAILED');
    case 5:
      return getDownloadError('CREDENTIALS_REQUIRED');
    case 6:
      return getDownloadError('NETWORK_ERROR');
    case 7:
      return getDownloadError('DISK_FULL');
    case 8:
      return getDownloadError('FFMPEG_MISSING');
    case 9:
      return getDownloadError('CONFIG_ERROR');
    default:
      return getDownloadError('BILI23_OTHER');
  }
}

const VIDEO_FILE_EXTENSIONS = [
  '.mp4',
  '.mkv',
  '.webm',
  '.avi',
  '.flv',
  '.m4v',
  '.ts',
];

export function classifyArtifactFileName(
  fileName: string,
): DownloadArtifactKind | null {
  const lowered = fileName.toLowerCase();
  if (lowered.endsWith('.srt')) {
    return 'subtitle';
  }
  if (lowered.endsWith('.nfo')) {
    return 'metadata';
  }
  if (VIDEO_FILE_EXTENSIONS.some((extension) => lowered.endsWith(extension))) {
    return 'video';
  }
  return null;
}

export interface DownloadArtifactManifestEntry {
  fileName: string;
  kind: DownloadArtifactKind;
  sizeBytes: number;
  sha256: string;
}

export interface SubtitleStageMetadata {
  path: string;
  relativePath: string;
  language: string | null;
  subtitleType: string | null;
  cueCount: number;
  coveredSeconds: number;
  sha256: string;
  sizeBytes: number;
}

export interface PackageStageMetadata {
  stagingDir: string;
  evidenceSha256: string;
  revision: number;
  files: PackageManifestEntry[];
  generatedAt?: string;
}

export interface SubtitleTrackMeta {
  language?: string | null;
  type?: string | null;
  subtitleType?: string | null;
}

export interface BiliMetadataPayload {
  title: string;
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
  pages: VideoPartOption[];
  collection: VideoCollection | null;
}

export type Bili23JobRequest =
  | {
      jobId: string;
      kind: 'probe-short-link';
      source: string;
      episodeNumber: number;
      /** Whether the short link itself carried an explicit `p`; defaults to true. */
      episodeSpecified?: boolean;
    }
  | {
      jobId: string;
      kind: 'probe-parts';
      sourceType: 'bvid';
      bvid: string;
    }
  | {
      jobId: string;
      kind: 'probe-parts';
      sourceType: 'short-link';
      source: string;
    }
  | {
      jobId: string;
      kind: 'fetch-metadata';
      bvid: string;
    }
  | {
      jobId: string;
      kind: 'asr-caption';
      taskRootDir: string;
      attemptDirName: string;
      videoPath: string;
      pythonPath: string;
      scriptPath: string;
      outDir: string;
      language: string;
      model: string;
      timeoutMs?: number;
    }
  | {
      jobId: string;
      kind: 'asr-setup';
      venvDir: string;
      pythonPath?: string;
      scriptPath: string;
      model?: string;
      timeoutMs?: number;
    }
  | {
      jobId: string;
      kind: 'run-stage';
      stage: PipelineStageName;
      canonicalUrl: string;
      taskRootDir: string;
      attemptDirName: string;
      episodeNumber: number;
      subtitleLanguage?: string;
      subtitleTracks?: SubtitleTrackMeta[];
      packageRevision?: number;
      packageGeneratedAt?: string;
      settings?: {
        videoQualityId?: number;
        command?: string;
        proxy?: string;
        customUserAgent?: string;
        ffmpegPath?: string;
      };
    };

export interface Bili23CancelJobMessage {
  kind: 'cancel';
  jobId: string;
}

export type Bili23JobOutcome =
  | { kind: 'probe-short-link'; bvid: string; episodeNumber: number }
  | {
      kind: 'probe-parts';
      mode: 'parts';
      bvid: string;
      videoTitle: string;
      pages: VideoPartOption[];
    }
  | {
      kind: 'probe-parts';
      mode: 'single' | 'explicit';
      bvid: string;
      episodeNumber: number;
    }
  | { kind: 'fetch-metadata'; metadata: BiliMetadataPayload }
  | {
      kind: 'asr-caption';
      artifacts: DownloadArtifactManifestEntry[];
    }
  | { kind: 'asr-setup' }
  | {
      kind: 'run-stage';
      stage: DownloadStageName;
      message: string | null;
      metadata: {
        title: string;
        videoTitle: string;
        uploader: string;
        durationSeconds: number | null;
        bvid: string;
        episodeNumber: number;
        subtitleTracks?: SubtitleTrackMeta[];
      } | null;
      artifacts: DownloadArtifactManifestEntry[];
    }
  | {
      kind: 'run-stage';
      stage: 'subtitle';
      message: null;
      metadata: null;
      artifacts: DownloadArtifactManifestEntry[];
      subtitle: SubtitleStageMetadata;
    }
  | {
      kind: 'run-stage';
      stage: 'package';
      message: null;
      metadata: null;
      artifacts: DownloadArtifactManifestEntry[];
      package: PackageStageMetadata;
    };

export type Bili23WorkerEvent =
  | { jobId: string; kind: 'done'; ok: true; outcome: Bili23JobOutcome }
  | {
      jobId: string;
      kind: 'done';
      ok: false;
      error: DownloadErrorInfo;
      artifacts: DownloadArtifactManifestEntry[];
    };

/** Progress line forwarded while an `asr-setup` job is running. */
export interface Bili23SetupLogEvent {
  jobId: string;
  kind: 'log';
  line: string;
}

/** Terminal event pushed to the renderer when an `asr-setup` job ends. */
export interface FunAsrSetupDoneEvent {
  jobId: string;
  ok: boolean;
  environmentReady: boolean;
  code?: string;
  message?: string;
}

export type FunAsrSetupStartResult =
  { ok: true; jobId: string } | { ok: false; code: string; message?: string };
