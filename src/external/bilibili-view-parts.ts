import type { VideoPartOption } from '../shared/task-contracts.js';

export type ParsedViewParts =
  | {
      ok: true;
      bvid: string;
      videoTitle: string;
      pages: VideoPartOption[];
    }
  | { ok: false };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates and normalizes a public `x/web-interface/view` response for the
 * target video's own `pages[]`. Ignores `ugc_season` entirely.
 */
export function parseBilibiliViewParts(
  body: unknown,
  expectedBvid: string,
): ParsedViewParts {
  if (!isRecord(body) || body.code !== 0) {
    return { ok: false };
  }
  const data = body.data;
  if (!isRecord(data)) {
    return { ok: false };
  }
  if (data.bvid !== expectedBvid) {
    return { ok: false };
  }
  if (typeof data.title !== 'string' || data.title.trim().length === 0) {
    return { ok: false };
  }
  if (
    !Array.isArray(data.pages) ||
    data.pages.length === 0 ||
    !data.pages.every(isRecord)
  ) {
    return { ok: false };
  }
  const videoTitle = data.title;
  const seenPages = new Set<number>();
  const pages: VideoPartOption[] = [];
  for (const entry of data.pages) {
    const page = entry.page;
    if (
      typeof page !== 'number' ||
      !Number.isSafeInteger(page) ||
      page <= 0 ||
      seenPages.has(page)
    ) {
      return { ok: false };
    }
    seenPages.add(page);
    if (
      typeof entry.cid !== 'number' ||
      !Number.isSafeInteger(entry.cid) ||
      entry.cid <= 0
    ) {
      return { ok: false };
    }
    let duration: unknown = entry.duration;
    if (duration === undefined || duration === null) {
      duration = data.duration;
    }
    if (
      typeof duration !== 'number' ||
      !Number.isFinite(duration) ||
      duration <= 0
    ) {
      return { ok: false };
    }
    const part = entry.part;
    const title =
      typeof part === 'string' && part.trim().length > 0
        ? part.trim()
        : videoTitle;
    pages.push({
      episodeNumber: page,
      title,
      durationSeconds: duration,
    });
  }
  pages.sort((a, b) => a.episodeNumber - b.episodeNumber);
  return { ok: true, bvid: expectedBvid, videoTitle, pages };
}
