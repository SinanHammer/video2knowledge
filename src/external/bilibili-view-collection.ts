import type {
  VideoCollection,
  VideoCollectionEpisode,
  VideoCollectionSection,
} from '../shared/task-contracts.js';

const BVID_PATTERN = /^BV[0-9A-Za-z]+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSafePositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function trimmedNonEmpty(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function positiveDuration(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return value;
}

function parseEpisodePage(entry: Record<string, unknown>): number | null {
  const rawPage = entry.page;
  if (rawPage === undefined || rawPage === null) {
    return 1;
  }
  if (!isRecord(rawPage)) {
    return null;
  }
  const value = rawPage.page;
  if (value === undefined || value === null) {
    return 1;
  }
  return isSafePositiveInteger(value) ? value : null;
}

function parseEpisode(entry: unknown): VideoCollectionEpisode | null {
  if (!isRecord(entry)) {
    return null;
  }
  const bvid = entry.bvid;
  if (typeof bvid !== 'string' || !BVID_PATTERN.test(bvid)) {
    return null;
  }
  const arc = isRecord(entry.arc) ? entry.arc : null;
  const title =
    trimmedNonEmpty(entry.title) ?? (arc ? trimmedNonEmpty(arc.title) : null);
  if (title === null) {
    return null;
  }
  const page = parseEpisodePage(entry);
  if (page === null) {
    return null;
  }
  const rawPage = entry.page;
  const pageDuration = isRecord(rawPage)
    ? positiveDuration(rawPage.duration)
    : null;
  const durationSeconds =
    pageDuration ?? (arc ? positiveDuration(arc.duration) : null);
  if (durationSeconds === null) {
    return null;
  }
  return {
    bvid,
    page,
    title,
    durationSeconds,
  };
}

/**
 * Validates and normalizes the optional `ugc_season` collection from a public
 * `x/web-interface/view` response. Returns `null` when the response has no
 * collection or when the collection structure is unusable; never throws.
 */
export function parseBilibiliViewCollection(
  body: unknown,
  expectedBvid: string,
): VideoCollection | null {
  if (!isRecord(body) || body.code !== 0) {
    return null;
  }
  const data = body.data;
  if (!isRecord(data) || data.bvid !== expectedBvid) {
    return null;
  }
  const season = data.ugc_season;
  if (season === undefined || season === null) {
    return null;
  }
  if (!isRecord(season)) {
    return null;
  }
  const id = season.id;
  if (!isSafePositiveInteger(id)) {
    return null;
  }
  const title = trimmedNonEmpty(season.title);
  if (title === null) {
    return null;
  }
  if (!Array.isArray(season.sections) || season.sections.length === 0) {
    return null;
  }
  const sections: VideoCollectionSection[] = [];
  for (const rawSection of season.sections) {
    if (!isRecord(rawSection)) {
      continue;
    }
    const sectionTitle = trimmedNonEmpty(rawSection.title);
    if (sectionTitle === null || !Array.isArray(rawSection.episodes)) {
      continue;
    }
    const episodes: VideoCollectionEpisode[] = [];
    for (const rawEpisode of rawSection.episodes) {
      const episode = parseEpisode(rawEpisode);
      if (episode) {
        episodes.push(episode);
      }
    }
    if (episodes.length > 0) {
      sections.push({ title: sectionTitle, episodes });
    }
  }
  if (sections.length === 0) {
    return null;
  }
  return { id, title, sections };
}
