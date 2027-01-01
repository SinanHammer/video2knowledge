import fs from 'node:fs/promises';
import path from 'node:path';
import { getEvidenceError, sha256Hex } from '../shared/evidence-contracts.js';
import type {
  EvidenceChunk,
  StageErrorInfo,
  SubtitleCandidate,
  SubtitleCue,
  SubtitleSelection,
} from '../shared/evidence-contracts.js';
import type { TaskArtifact, TaskRecord } from '../shared/task-schema.js';

export interface SubtitleTrackInfo {
  language?: string | null;
  type?: string | null;
  subtitleType?: string | null;
}

export interface DiscoverSubtitlesOptions {
  taskDir: string;
  attemptDirName: string;
  task: TaskRecord;
  subtitleTracks?: SubtitleTrackInfo[];
}

export type SubtitleResult<T> =
  { ok: true; value: T } | { ok: false; error: StageErrorInfo };

const TIME_LINE_PATTERN =
  /^(\d{2}):(\d{2}):(\d{2}),(\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2}),(\d{3})$/;

function isInside(base: string, target: string): boolean {
  const relative = path.relative(base, target);
  return (
    relative !== '' &&
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

function relativePosix(base: string, target: string): string {
  return path.relative(base, target).split(path.sep).join('/');
}

function normalizedExtension(fileName: string): string {
  return path.extname(fileName).toLowerCase();
}

function inferLanguageAndType(
  fileName: string,
  track: SubtitleTrackInfo | undefined,
): {
  language: string | null;
  subtitleType: SubtitleCandidate['subtitleType'];
} {
  const lowered = fileName.toLowerCase();
  const typeText = [track?.type ?? '', track?.subtitleType ?? '']
    .join(' ')
    .toLowerCase();
  const languageText = `${lowered} ${track?.language ?? ''}`.toLowerCase();

  let language: string | null = null;
  if (/(zh|中文|chinese|简体|繁体|简|繁)/.test(languageText)) {
    language = 'zh';
  } else if (/(^|[^a-z])en(?:$|[^a-z])|english|英语|英文/.test(languageText)) {
    language = 'en';
  } else if (
    /(^|[^a-z])ja(?:p)?(?:$|[^a-z])|japanese|日语|日文/.test(languageText)
  ) {
    language = 'ja';
  } else if (/(^|[^a-z])ko(?:$|[^a-z])|korean|韩语|韩文/.test(languageText)) {
    language = 'ko';
  }

  let subtitleType: SubtitleCandidate['subtitleType'] = null;
  if (/(^|[^a-z])human(?:$|[^a-z])|人工/.test(typeText)) {
    subtitleType = 'human';
  } else if (
    /(^|[^a-z])ai(?:$|[^a-z])|(?<![a-z])auto(?:$|[^a-z])|自动/.test(typeText)
  ) {
    subtitleType = 'ai';
  } else if (/specified|指定/.test(typeText)) {
    subtitleType = 'specified';
  }
  if (subtitleType === null) {
    if (/(^|[^a-z])human(?:$|[^a-z])|人工/.test(lowered)) {
      subtitleType = 'human';
    } else if (
      /(^|[^a-z])ai(?:$|[^a-z])|(?<![a-z])auto(?:$|[^a-z])|自动/.test(lowered)
    ) {
      subtitleType = 'ai';
    } else if (/specified|指定/.test(lowered)) {
      subtitleType = 'specified';
    } else if (/(^|[^a-z])funasr(?:$|[^a-z])/.test(lowered)) {
      // Local FunASR output is machine-generated; keep its fixed filename
      // `funasr-zh.srt` classified as a Chinese AI subtitle (rank 1).
      subtitleType = 'ai';
    }
  }
  return { language, subtitleType };
}

function rankCandidate(
  candidate: SubtitleCandidate,
  preferredLanguage: string,
): number {
  const isZh = candidate.language === 'zh';
  const isPreferred =
    preferredLanguage !== 'auto' && candidate.language === preferredLanguage;
  const isHuman = candidate.subtitleType === 'human';
  const isAi = candidate.subtitleType === 'ai';
  const isSpecified = candidate.subtitleType === 'specified';

  if (isZh && isHuman) return 0;
  if (isZh && isAi) return 1;
  if (isPreferred && isHuman) return 2;
  if (isPreferred && isAi) return 3;
  if (isPreferred && isSpecified) return 4;
  if (isZh) return 5;
  if (isHuman) return 6;
  if (isAi) return 7;
  return 8;
}

function toSeconds(
  hours: string,
  minutes: string,
  seconds: string,
  millis: string,
): number {
  return (
    Number(hours) * 3600 +
    Number(minutes) * 60 +
    Number(seconds) +
    Number(millis) / 1000
  );
}

export function cueId(episodeNumber: number, sequence: number): string {
  return `T${String(episodeNumber).padStart(2, '0')}-${String(sequence).padStart(6, '0')}`;
}

export function formatTimestamp(seconds: number): string {
  const totalMillis = Math.round(seconds * 1000);
  const millis = totalMillis % 1000;
  const totalSeconds = Math.floor(totalMillis / 1000);
  const secs = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mins = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(millis).padStart(3, '0')}`;
}

export function parseSrt(
  content: string,
  episodeNumber: number,
  subtitleType: SubtitleCue['subtitleType'] = null,
): SubtitleResult<{ cues: SubtitleCue[]; coveredSeconds: number }> {
  const normalized = content.replace(/^\uFEFF/, '').replace(/\r\n|\r/g, '\n');
  const blocks = normalized
    .split(/\n[ \t]*\n/)
    .map((block) => block.trim())
    .filter(Boolean);
  if (blocks.length === 0) {
    return { ok: false, error: getEvidenceError('SUBTITLE_INVALID_FORMAT')! };
  }
  const parsed: Array<{
    startSeconds: number;
    endSeconds: number;
    text: string;
    order: number;
  }> = [];
  for (let index = 0; index < blocks.length; index += 1) {
    const lines = blocks[index]!.split('\n');
    if (lines.length < 2 || !/^\d+$/.test(lines[0]!.trim())) {
      return { ok: false, error: getEvidenceError('SUBTITLE_INVALID_FORMAT')! };
    }
    const match = TIME_LINE_PATTERN.exec(lines[1]!.trim());
    if (!match) {
      return { ok: false, error: getEvidenceError('SUBTITLE_INVALID_FORMAT')! };
    }
    const startSeconds = toSeconds(match[1]!, match[2]!, match[3]!, match[4]!);
    const endSeconds = toSeconds(match[5]!, match[6]!, match[7]!, match[8]!);
    if (endSeconds < startSeconds) {
      return { ok: false, error: getEvidenceError('SUBTITLE_INVALID_FORMAT')! };
    }
    const text = lines.slice(2).join('\n').trim();
    parsed.push({ startSeconds, endSeconds, text, order: index });
  }
  parsed.sort((a, b) =>
    a.startSeconds !== b.startSeconds
      ? a.startSeconds - b.startSeconds
      : a.order - b.order,
  );
  const cues = parsed.map((cue, index) => ({
    id: cueId(episodeNumber, index + 1),
    startSeconds: cue.startSeconds,
    endSeconds: cue.endSeconds,
    text: cue.text,
    subtitleType,
  }));
  const coveredSeconds = cues.reduce(
    (maximum, cue) => Math.max(maximum, cue.endSeconds),
    0,
  );
  return { ok: true, value: { cues, coveredSeconds } };
}

export function buildEvidence(cues: SubtitleCue[]): EvidenceChunk[] {
  const buckets = new Map<number, SubtitleCue[]>();
  for (const cue of cues) {
    const bucket = Math.floor(cue.startSeconds / 600);
    const list = buckets.get(bucket) ?? [];
    list.push(cue);
    buckets.set(bucket, list);
  }
  const sorted = [...buckets.entries()].sort(([a], [b]) => a - b);
  return sorted.map(([bucket, list], index) => ({
    id: `CHUNK-${String(index + 1).padStart(3, '0')}`,
    startSeconds: list[0]!.startSeconds,
    endSeconds: (bucket + 1) * 600,
    cueIds: list.map((cue) => cue.id),
  }));
}

export async function discoverSubtitles(
  options: DiscoverSubtitlesOptions,
): Promise<SubtitleResult<SubtitleCandidate[]>> {
  const attemptDir = path.resolve(
    options.taskDir,
    'source',
    options.attemptDirName,
  );
  const expectedPrefix = `source/${options.attemptDirName}/`;
  const registered = new Map<string, TaskArtifact>();
  for (const artifact of options.task.artifacts) {
    if (
      artifact.kind !== 'subtitle' ||
      artifact.lifecycle !== 'current' ||
      !artifact.path.startsWith(expectedPrefix)
    ) {
      continue;
    }
    const resolved = path.resolve(options.taskDir, artifact.path);
    if (!isInside(attemptDir, resolved)) {
      continue;
    }
    registered.set(relativePosix(attemptDir, resolved), artifact);
  }

  const found: string[] = [];
  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const target = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(target);
      } else if (entry.isFile() && normalizedExtension(entry.name) === '.srt') {
        found.push(target);
      }
    }
  }
  await walk(attemptDir);
  found.sort((a, b) => {
    const left = relativePosix(attemptDir, a);
    const right = relativePosix(attemptDir, b);
    return left < right ? -1 : left > right ? 1 : 0;
  });

  const tracks = options.subtitleTracks ?? [];
  const candidates: SubtitleCandidate[] = [];
  for (const filePath of found) {
    const rel = relativePosix(attemptDir, filePath);
    const manifestEntry = registered.get(rel);
    let data: Buffer;
    try {
      data = await fs.readFile(filePath);
    } catch {
      if (manifestEntry) {
        return { ok: false, error: getEvidenceError('SUBTITLE_UNREADABLE')! };
      }
      continue;
    }
    const sha256 = sha256Hex(data);
    if (manifestEntry && manifestEntry.sha256 !== sha256) {
      return { ok: false, error: getEvidenceError('SUBTITLE_UNREADABLE')! };
    }
    const matchedTrack = tracks.find((track) => {
      const language = (track.language ?? '').toLowerCase();
      if (
        !language ||
        !new RegExp(
          `(^|[^a-z])${language.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z])`,
        ).test(
          `${path.basename(filePath)} ${rel}`
            .toLowerCase()
            .replace(/[\\/]/g, ' '),
        )
      ) {
        return false;
      }
      const type = (track.type ?? '').toLowerCase();
      const subtype = (track.subtitleType ?? '').toLowerCase();
      return [type, subtype].every(
        (token) =>
          !token ||
          new RegExp(
            `(^|[^a-z])${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z])`,
          ).test(
            `${path.basename(filePath)} ${rel}`
              .toLowerCase()
              .replace(/[\\/]/g, ' '),
          ),
      );
    });
    const inferred = inferLanguageAndType(
      path.basename(filePath),
      matchedTrack,
    );
    candidates.push({
      relativePath: rel,
      fileName: path.basename(filePath),
      registered: Boolean(manifestEntry),
      language: inferred.language,
      subtitleType: inferred.subtitleType,
      sha256,
      sizeBytes: data.length,
    });
  }
  return { ok: true, value: candidates };
}

export function selectSubtitle(
  candidates: SubtitleCandidate[],
  preferredLanguage = 'auto',
): SubtitleResult<SubtitleCandidate> {
  if (candidates.length === 0) {
    return { ok: false, error: getEvidenceError('SUBTITLE_NO_TRACKS')! };
  }
  const ranked = candidates
    .map((candidate, index) => ({
      candidate,
      rank: rankCandidate(candidate, preferredLanguage),
      index,
    }))
    .sort((a, b) =>
      a.rank !== b.rank
        ? a.rank - b.rank
        : a.candidate.fileName < b.candidate.fileName
          ? -1
          : a.candidate.fileName > b.candidate.fileName
            ? 1
            : a.index - b.index,
    );
  const best = ranked[0]!;
  const accepted =
    best.candidate.language === 'zh' ||
    (preferredLanguage !== 'auto' &&
      best.candidate.language === preferredLanguage);
  if (!accepted) {
    return { ok: false, error: getEvidenceError('SUBTITLE_NO_AVAILABLE')! };
  }
  return { ok: true, value: best.candidate };
}

export function resolveSelection(
  taskDir: string,
  attemptDirName: string,
  candidate: SubtitleCandidate,
): SubtitleSelection {
  const attemptDir = path.resolve(taskDir, 'source', attemptDirName);
  const resolved = path.resolve(attemptDir, candidate.relativePath);
  if (!isInside(attemptDir, resolved)) {
    throw new Error('candidate path outside attempt directory');
  }
  return { candidate, path: resolved };
}
