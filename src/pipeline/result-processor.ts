import {
  FINAL_NOTE_HEADER_LINES,
  MAX_RESULT_BYTES,
  buildFinalNote as buildFinalNoteContract,
  getResultError,
  parseFinalNoteHeader,
  type ValidationOutcome,
} from '../shared/result-contracts.js';

export interface ValidateResultInput {
  markdown: unknown;
  bvid: string;
  episodeNumber: number;
  durationSeconds: number | null;
  knownCueIds: readonly string[];
  packageRevision: number;
}

const BVID_ANCHOR_PATTERN =
  /https:\/\/(www\.)?bilibili\.com\/video\/(BV[0-9A-Za-z]+)(?:\?([^\s\]()<>]+))?/gi;
const CUE_ANCHOR_PATTERN = /\[T(\d{2})-(\d{6})\]/g;
const TIME_ANCHOR_PATTERN =
  /(?<![\w:])(?:(\d{2}):(\d{2}):(\d{2})|(\d{2}):(\d{2}))(?![\w:])/g;

function errorOutcome(
  code: string,
  packageRevision: number,
): ValidationOutcome {
  return {
    valid: false,
    code: code as Extract<ValidationOutcome, { valid: false }>['code'],
    message: getResultError(code)?.message ?? '未知错误。',
    packageRevision,
  };
}

function parseBvidQuery(
  query: string,
): { episodeNumber: number; seconds: number | null } | null {
  const params = new URLSearchParams(query);
  const tValues = params.getAll('t');
  const pValues = params.getAll('p');
  if (
    tValues.length > 1 ||
    pValues.length > 1 ||
    [...params.keys()].some((key) => key !== 't' && key !== 'p')
  ) {
    return null;
  }
  const raw = tValues[0] ?? '';
  const seconds = /^[1-9]\d*$/.test(raw) ? Number(raw) : null;
  if (seconds !== null && !Number.isSafeInteger(seconds)) {
    return null;
  }
  const p = pValues[0];
  return {
    episodeNumber: p === undefined ? 1 : Number(p),
    seconds,
  };
}

export function validateResult(input: ValidateResultInput): ValidationOutcome {
  const {
    markdown,
    bvid,
    episodeNumber,
    durationSeconds,
    knownCueIds,
    packageRevision,
  } = input;
  if (typeof markdown !== 'string') {
    return errorOutcome('INVALID_RESULT', packageRevision);
  }
  if (Buffer.byteLength(markdown, 'utf8') > MAX_RESULT_BYTES) {
    return errorOutcome('RESULT_TOO_LARGE', packageRevision);
  }
  if (markdown.trim().length === 0) {
    return errorOutcome('EMPTY_RESULT', packageRevision);
  }

  const cueIds = new Set(knownCueIds);
  const anchors = new Set<string>();
  let wrongBvid = false;
  let invalidBvidSeconds = false;
  let unknownCueId = false;
  let invalidTimeSeconds = false;
  let needsMetadata = false;

  for (const match of markdown.matchAll(BVID_ANCHOR_PATTERN)) {
    const host = match[1] ?? '';
    const matchedBvid = match[2] ?? '';
    const query = match[3] ?? '';
    // Only the canonical https://www.bilibili.com/video/<BVID> form participates
    // in anchor checks; other URLs (http, bare host, other sites) are not anchors.
    if (host.toLowerCase() !== 'www.') {
      continue;
    }
    const parsed = query.length > 0 ? parseBvidQuery(query) : null;
    const isOwnBvid = matchedBvid === bvid;
    if (parsed !== null && parsed.episodeNumber !== episodeNumber) {
      wrongBvid = true;
      continue;
    }
    if (!isOwnBvid) {
      // Another BVID (with or without `t`) is always WRONG_BVID.
      wrongBvid = true;
      continue;
    }
    if (parsed === null) {
      // Own BVID with missing/malformed query: not a valid anchor and not a
      // usable `?t=<positive int>` seconds value.
      invalidBvidSeconds = true;
      continue;
    }
    if (parsed.seconds === null) {
      invalidBvidSeconds = true;
    } else if (durationSeconds === null) {
      needsMetadata = true;
    } else if (parsed.seconds > durationSeconds) {
      invalidBvidSeconds = true;
    } else {
      anchors.add(
        `bvid:${matchedBvid}:p${parsed.episodeNumber}:t${parsed.seconds}`,
      );
    }
  }

  for (const match of markdown.matchAll(CUE_ANCHOR_PATTERN)) {
    const cueEpisode = Number(match[1]);
    const cueId = `T${match[1]}-${match[2]}`;
    if (cueEpisode !== episodeNumber || !cueIds.has(cueId)) {
      unknownCueId = true;
    } else {
      anchors.add(cueId);
    }
  }

  for (const match of markdown.matchAll(TIME_ANCHOR_PATTERN)) {
    const hours = match[1] !== undefined ? Number(match[1]) : 0;
    const minutes = Number(match[1] !== undefined ? match[2] : match[4]);
    const seconds = Number(match[1] !== undefined ? match[3] : match[5]);
    if (minutes > 59 || seconds > 59) {
      continue;
    }
    const total = hours * 3600 + minutes * 60 + seconds;
    if (durationSeconds !== null && total > durationSeconds) {
      invalidTimeSeconds = true;
    } else {
      anchors.add(match[0]);
    }
  }

  if (wrongBvid) {
    return errorOutcome('WRONG_BVID', packageRevision);
  }
  if (invalidBvidSeconds) {
    return errorOutcome('INVALID_ANCHOR_SECONDS', packageRevision);
  }
  if (unknownCueId) {
    return errorOutcome('UNKNOWN_EVIDENCE_ID', packageRevision);
  }
  if (invalidTimeSeconds) {
    return errorOutcome('INVALID_ANCHOR_SECONDS', packageRevision);
  }
  if (needsMetadata) {
    return errorOutcome('PACKAGE_NOT_READY', packageRevision);
  }
  if (anchors.size === 0) {
    return errorOutcome('NO_TIME_ANCHOR', packageRevision);
  }
  return {
    valid: true,
    packageRevision,
    anchorCount: anchors.size,
  };
}

export function buildFinalNote(
  markdown: string,
  packageRevision: number,
  evidenceSha256: string,
): string {
  return buildFinalNoteContract(markdown, packageRevision, evidenceSha256);
}

export { FINAL_NOTE_HEADER_LINES, parseFinalNoteHeader };
