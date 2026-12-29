import { resolveBilibiliZone } from '../shared/bilibili-zones.js';
import {
  getDownloadError,
  type BiliMetadataPayload,
  type DownloadErrorInfo,
} from '../shared/download-contracts.js';
import { requestJson } from './bili-login-client.js';
import { parseBilibiliViewParts } from './bilibili-view-parts.js';
import { parseBilibiliViewCollection } from './bilibili-view-collection.js';

const BILI_WEB_ORIGIN = 'https://www.bilibili.com/';
const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36';
const BILI_VIEW_URL = 'https://api.bilibili.com/x/web-interface/view';
const BILI_TAGS_URL = 'https://api.bilibili.com/x/tag/archive/tags';

// Anonymous public metadata requests: only these headers are ever sent.
const ANONYMOUS_HEADERS = {
  'User-Agent': DEFAULT_USER_AGENT,
  Referer: BILI_WEB_ORIGIN,
  Accept: 'application/json',
} as const;

export interface BiliMetadataHttpResponse {
  status: number;
  body: unknown;
}

export interface BiliMetadataHttp {
  getJson(
    url: string,
    options: { headers: Record<string, string>; env?: NodeJS.ProcessEnv },
  ): Promise<BiliMetadataHttpResponse>;
}

export interface BiliMetadataClientOptions {
  http?: BiliMetadataHttp;
  env?: NodeJS.ProcessEnv;
}

export type BiliMetadataFetchOutcome =
  | { ok: true; metadata: BiliMetadataPayload }
  | { ok: false; error: DownloadErrorInfo };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(): BiliMetadataFetchOutcome {
  return { ok: false, error: getDownloadError('METADATA_FETCH_FAILED')! };
}

function nonNegativeInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

function trimmedString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function descriptionString(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return null;
  }
  return value;
}

function isoFromUnixSeconds(value: unknown): string | null {
  const seconds = nonNegativeInteger(value);
  if (seconds === null || seconds === 0) {
    return null;
  }
  const date = new Date(seconds * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function parseStats(
  value: unknown,
): { views: number; likes: number; danmaku: number } | null {
  if (!isRecord(value)) {
    return null;
  }
  const views = nonNegativeInteger(value.view);
  const likes = nonNegativeInteger(value.like);
  const danmaku = nonNegativeInteger(value.danmaku);
  if (views === null || likes === null || danmaku === null) {
    return null;
  }
  return { views, likes, danmaku };
}

function parseTags(body: unknown): string[] | null {
  if (!isRecord(body) || body.code !== 0 || !Array.isArray(body.data)) {
    return null;
  }
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const item of body.data) {
    if (!isRecord(item)) {
      continue;
    }
    const name = trimmedString(item.tag_name);
    if (name === null || seen.has(name)) {
      continue;
    }
    seen.add(name);
    tags.push(name);
  }
  return tags;
}

function parseView(
  body: unknown,
  bvid: string,
): Omit<BiliMetadataPayload, 'title' | 'tags'> | null {
  if (!isRecord(body) || body.code !== 0 || !isRecord(body.data)) {
    return null;
  }
  const parts = parseBilibiliViewParts(body, bvid);
  if (!parts.ok) {
    return null;
  }
  const data = body.data;
  const tidV2 = nonNegativeInteger(data.tid_v2);
  const zone = resolveBilibiliZone(tidV2);
  const owner = isRecord(data.owner) ? data.owner : null;
  return {
    tid: nonNegativeInteger(data.tid),
    tidV2,
    mainCategory: zone.mainCategory,
    subCategory: zone.subCategory,
    uploader: owner ? trimmedString(owner.name) : null,
    publishedAt: isoFromUnixSeconds(data.pubdate),
    durationSeconds: nonNegativeInteger(data.duration),
    stats: parseStats(data.stat),
    description: descriptionString(data.desc),
    pages: parts.pages,
    collection: parseBilibiliViewCollection(body, bvid),
  };
}

function parseTitle(body: unknown): string {
  if (!isRecord(body) || !isRecord(body.data)) {
    return '';
  }
  return typeof body.data.title === 'string' ? body.data.title.trim() : '';
}

export class BiliMetadataClient {
  private readonly env: NodeJS.ProcessEnv | undefined;
  private readonly http: BiliMetadataHttp;

  constructor(options: BiliMetadataClientOptions = {}) {
    this.env = options.env;
    this.http = options.http ?? {
      getJson: async (url, requestOptions) => {
        const response = await requestJson(url, {
          headers: requestOptions.headers,
          timeoutMs: 15_000,
          skipBilibiliCodeCheck: true,
          ...(requestOptions.env ? { env: requestOptions.env } : {}),
        });
        return { status: response.status, body: response.body };
      },
    };
  }

  async fetchVideoMetadata(bvid: string): Promise<BiliMetadataFetchOutcome> {
    if (!/^BV[0-9A-Za-z]+$/.test(bvid)) {
      return fail();
    }
    const requestOptions = {
      headers: { ...ANONYMOUS_HEADERS },
      ...(this.env ? { env: this.env } : {}),
    };
    const query = `bvid=${encodeURIComponent(bvid)}`;
    try {
      const viewResponse = await this.http.getJson(
        `${BILI_VIEW_URL}?${query}`,
        requestOptions,
      );
      if (viewResponse.status < 200 || viewResponse.status >= 300) {
        return fail();
      }
      const view = parseView(viewResponse.body, bvid);
      if (view === null) {
        return fail();
      }
      const tagsResponse = await this.http.getJson(
        `${BILI_TAGS_URL}?${query}`,
        requestOptions,
      );
      if (tagsResponse.status < 200 || tagsResponse.status >= 300) {
        return fail();
      }
      const tags = parseTags(tagsResponse.body);
      if (tags === null) {
        return fail();
      }
      return {
        ok: true,
        metadata: {
          title: parseTitle(viewResponse.body),
          ...view,
          tags,
        },
      };
    } catch {
      return fail();
    }
  }
}
