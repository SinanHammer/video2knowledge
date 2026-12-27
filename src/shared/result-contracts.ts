import type { StageErrorInfo } from './evidence-contracts.js';

export const MAX_RESULT_BYTES = 1048576;
export const FINAL_NOTE_HEADER_LINES = 3;
export const FINAL_NOTE_TITLE = '# 视频知识笔记';
export const FINAL_NOTE_HEADER_PREFIX_REVISION = '> packageRevision: ';
export const FINAL_NOTE_HEADER_PREFIX_SHA256 = '> evidenceSha256: ';

export type ResultValidationCode =
  | 'EMPTY_RESULT'
  | 'NO_TIME_ANCHOR'
  | 'INVALID_ANCHOR_SECONDS'
  | 'UNKNOWN_EVIDENCE_ID'
  | 'WRONG_BVID'
  | 'PACKAGE_REVISION_CHANGED';

export type ResultOrchestrationCode =
  | ResultValidationCode
  | 'INVALID_RESULT'
  | 'RESULT_TOO_LARGE'
  | 'RESULT_WRITE_FAILED'
  | 'PACKAGE_ARCHIVE_FAILED'
  | 'PACKAGE_NOT_READY'
  | 'PACKAGE_VERIFY_FAILED'
  | 'STAGE_BUSY';

export interface ValidationSuccess {
  valid: true;
  packageRevision: number;
  anchorCount: number;
}

export interface ValidationFailure {
  valid: false;
  code: ResultValidationCode;
  message: string;
  packageRevision: number;
}

export type ValidationOutcome = ValidationSuccess | ValidationFailure;

export interface FinalNoteHeader {
  packageRevision: number;
  evidenceSha256: string;
}

export interface SaveUserResultResult {
  ok: true;
  task: import('./task-schema.js').TaskRecord;
  userResultText: string;
}

export interface GetTaskResult {
  ok: true;
  task: import('./task-schema.js').TaskRecord;
  userResultText: string;
}

export interface ValidateAndCompleteResult {
  ok: true;
  validation: ValidationSuccess;
  task: import('./task-schema.js').TaskRecord;
  userResultText: string;
}

export interface ResultErrorResult {
  ok: false;
  code: string;
  message: string;
}

const RESULT_ERROR_TABLE: Record<string, StageErrorInfo> = {
  EMPTY_RESULT: {
    code: 'EMPTY_RESULT',
    needsUser: true,
    message: '用户结果为空，无法完成校验。',
    retryAction: '粘贴或输入包含时间锚点的 Markdown 结果后重试。',
  },
  NO_TIME_ANCHOR: {
    code: 'NO_TIME_ANCHOR',
    needsUser: true,
    message: '结果中没有可解析的时间锚点。',
    retryAction:
      '添加一个视频时间链接、字幕证据 ID 或 HH:MM:SS/MM:SS 时间标记后重试。',
  },
  INVALID_ANCHOR_SECONDS: {
    code: 'INVALID_ANCHOR_SECONDS',
    needsUser: true,
    message: '结果中的时间锚点超出视频时长或秒数无效。',
    retryAction:
      '检查时间链接的 t 参数或时间标记是否在视频时长内，修正后重试。',
  },
  UNKNOWN_EVIDENCE_ID: {
    code: 'UNKNOWN_EVIDENCE_ID',
    needsUser: true,
    message: '结果中的字幕证据 ID 不属于当前任务包。',
    retryAction: '对照当前任务包中的 cue ID 修正后重试。',
  },
  WRONG_BVID: {
    code: 'WRONG_BVID',
    needsUser: true,
    message: '结果中的视频时间链接与本任务视频或分 P 不符。',
    retryAction: '改用当前任务的 BV 号与分 P 链接后重试。',
  },
  PACKAGE_REVISION_CHANGED: {
    code: 'PACKAGE_REVISION_CHANGED',
    needsUser: true,
    message: '证据版本已变化，旧结果已失效。',
    retryAction: '参照新任务包在网页 AI 中重新生成并粘贴最终结果。',
  },
  INVALID_RESULT: {
    code: 'INVALID_RESULT',
    needsUser: true,
    message: '用户结果必须是字符串。',
    retryAction: '以文本形式粘贴 Markdown 结果后重试。',
  },
  RESULT_TOO_LARGE: {
    code: 'RESULT_TOO_LARGE',
    needsUser: true,
    message: '用户结果超过 1 MiB 上限。',
    retryAction: '精简 Markdown 结果后重试。',
  },
  RESULT_WRITE_FAILED: {
    code: 'RESULT_WRITE_FAILED',
    needsUser: false,
    message: '用户结果或最终笔记写入失败，已恢复原有文件。',
    retryAction: '检查磁盘空间和目录权限后重试。',
  },
  PACKAGE_ARCHIVE_FAILED: {
    code: 'PACKAGE_ARCHIVE_FAILED',
    needsUser: false,
    message: '旧最终笔记归档失败，未写入任何文件。',
    retryAction: '检查 notes 与 archive 目录权限后重试。',
  },
  PACKAGE_NOT_READY: {
    code: 'PACKAGE_NOT_READY',
    needsUser: true,
    message: '任务包或视频元数据尚未就绪，无法保存或校验结果。',
    retryAction: '先完成环境检查、解析、下载、字幕与任务包阶段后再粘贴结果。',
  },
  PACKAGE_VERIFY_FAILED: {
    code: 'PACKAGE_VERIFY_FAILED',
    needsUser: false,
    message:
      '证据任务包文件缺失、哈希校验不通过或规则版本已过期，请重新生成任务包后再校验结果。',
    retryAction: '重新生成任务包后再校验结果。',
  },
  STAGE_BUSY: {
    code: 'STAGE_BUSY',
    needsUser: false,
    message: '当前任务正在执行其他操作。',
    retryAction: '等待当前操作完成后重试。',
  },
};

export function getResultError(code: string): StageErrorInfo | null {
  return RESULT_ERROR_TABLE[code] ?? null;
}

export function resultError(code: string): ResultErrorResult {
  const info = getResultError(code);
  return {
    ok: false,
    code,
    message: info?.message ?? '未知错误。',
  };
}

export function parseFinalNoteHeader(markdown: string): FinalNoteHeader | null {
  const lines = markdown.split(/\r\n|\r|\n/, FINAL_NOTE_HEADER_LINES);
  if (
    lines[0] !== FINAL_NOTE_TITLE ||
    typeof lines[1] !== 'string' ||
    !lines[1].startsWith(FINAL_NOTE_HEADER_PREFIX_REVISION) ||
    typeof lines[2] !== 'string' ||
    !lines[2].startsWith(FINAL_NOTE_HEADER_PREFIX_SHA256)
  ) {
    return null;
  }
  const revisionText = lines[1].slice(FINAL_NOTE_HEADER_PREFIX_REVISION.length);
  const sha256 = lines[2].slice(FINAL_NOTE_HEADER_PREFIX_SHA256.length);
  if (!/^[1-9]\d*$/.test(revisionText) || !/^[0-9a-f]{64}$/.test(sha256)) {
    return null;
  }
  return { packageRevision: Number(revisionText), evidenceSha256: sha256 };
}

export function stripFinalNoteHeader(markdown: string): string {
  const normalized = markdown.replace(/\r\n/g, '\n');
  if (parseFinalNoteHeader(normalized)) {
    return normalized
      .split('\n')
      .slice(FINAL_NOTE_HEADER_LINES)
      .join('\n')
      .replace(/^\n/, '');
  }
  return normalized;
}

export function buildFinalNote(
  markdown: string,
  packageRevision: number,
  evidenceSha256: string,
): string {
  return [
    FINAL_NOTE_TITLE,
    `${FINAL_NOTE_HEADER_PREFIX_REVISION}${packageRevision}`,
    `${FINAL_NOTE_HEADER_PREFIX_SHA256}${evidenceSha256}`,
    '',
    stripFinalNoteHeader(markdown),
  ].join('\n');
}
