import {
  getDownloadError,
  type DownloadErrorInfo,
} from '../shared/download-contracts.js';
import type { VideoPartOption } from '../shared/task-contracts.js';
import {
  BiliLoginError,
  requestJson,
  type BiliLoginRequestOptions,
} from './bili-login-client.js';
import { extractBilibiliVideoBvid } from './bilibili-video-url.js';

const BILI_WEB_ORIGIN = 'https://www.bilibili.com/';
const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36';
const BILI_VIEW_URL = 'https://api.bilibili.com/x/web-interface/view';
const SHORT_LINK_HOST = 'b23.tv';
const VIDEO_HOSTS = new Set([
  'www.bilibili.com',
  'bilibili.com',
  'm.bilibili.com',
]);
const MAX_SHORT_LINK_REDIRECTS = 5;
const REQUEST_TIMEOUT_MS = 15_000;
const SHORT_LINK_TOTAL_TIMEOUT_MS = 45_000;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const BVID_PATTERN = /^BV[0-9A-Za-z]+$/;

// Anonymous link requests: only these headers are ever sent.
const ANONYMOUS_HEADERS = {
  'User-Agent': DEFAULT_USER_AGENT,
  Referer: BILI_WEB_ORIGIN,
  Accept: 'application/json',
} as const;

export interface BiliLinkHttpResponse {
  status: number;
  body: unknown;
  location?: string;
}

export interface BiliLinkHttpOptions {
  headers: Record<string, string>;
  timeoutMs: number;
  acceptRedirectStatus?: boolean;
}

export interface BiliLinkHttp {
  get(url: string, options: BiliLinkHttpOptions): Promise<BiliLinkHttpResponse>;
}

export interface BiliLinkClientOptions {
  http?: BiliLinkHttp;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
}

type LinkFailureOutcome = {
  ok: false;
  error: DownloadErrorInfo;
  diagnostic: string | null;
};

export type ParseVideoLinkOutcome =
  | {
      ok: true;
      title: string;
      videoTitle: string;
      uploader: string;
      durationSeconds: number;
      bvid: string;
      episodeNumber: number;
    }
  | LinkFailureOutcome;

export type ProbeShortLinkOutcome =
  | { ok: true; bvid: string; episodeNumber: number }
  | LinkFailureOutcome;

export type InspectVideoPartsOutcome =
  | {
      ok: true;
      mode: 'parts';
      bvid: string;
      videoTitle: string;
      pages: VideoPartOption[];
    }
  | {
      ok: true;
      mode: 'single' | 'explicit';
      bvid: string;
      episodeNumber: number;
    }
  | LinkFailureOutcome;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(code: string): LinkFailureOutcome {
  return {
    ok: false,
    error: getDownloadError(code) ?? getDownloadError('LINK_PARSE_FAILED')!,
    diagnostic: null,
  };
}

function mapRequestError(error: unknown): LinkFailureOutcome {
  if (error instanceof BiliLoginError) {
    if (
      error.code === 'BILI_LOGIN_NETWORK' ||
      error.code === 'BILI_LOGIN_PROXY_FAILED'
    ) {
      return fail('NETWORK_ERROR');
    }
    return fail('LINK_PARSE_FAILED');
  }
  return fail('NETWORK_ERROR');
}

function parseViewPayload(
  body: unknown,
  bvid: string,
  episodeNumber: number,
): ParseVideoLinkOutcome {
  if (!isRecord(body) || body.code !== 0) {
    return fail('LINK_PARSE_FAILED');
  }
  const data = body.data;
  if (!isRecord(data)) {
    return fail('LINK_PARSE_FAILED');
  }
  if (data.bvid !== bvid) {
    return fail('LINK_PARSE_FAILED');
  }
  if (typeof data.title !== 'string' || data.title.trim().length === 0) {
    return fail('LINK_PARSE_FAILED');
  }
  if (
    !Array.isArray(data.pages) ||
    data.pages.length === 0 ||
    !data.pages.every(isRecord)
  ) {
    return fail('LINK_PARSE_FAILED');
  }
  const page = data.pages.find((entry) => entry.page === episodeNumber);
  if (!page) {
    return fail('EPISODE_NOT_FOUND');
  }
  if (
    typeof page.cid !== 'number' ||
    !Number.isSafeInteger(page.cid) ||
    page.cid <= 0
  ) {
    return fail('LINK_PARSE_FAILED');
  }
  let duration: unknown = page.duration;
  if (duration === undefined || duration === null) {
    duration = data.duration;
  }
  if (
    typeof duration !== 'number' ||
    !Number.isFinite(duration) ||
    duration <= 0
  ) {
    return fail('LINK_PARSE_FAILED');
  }
  const owner = isRecord(data.owner) ? data.owner : null;
  const uploader = owner && typeof owner.name === 'string' ? owner.name : '';
  let title = data.title;
  if (data.pages.length > 1) {
    const part = page.part;
    if (typeof part === 'string' && part.trim().length > 0) {
      title = part.trim();
    }
  }
  return {
    ok: true,
    title,
    videoTitle: data.title,
    uploader,
    durationSeconds: duration,
    bvid,
    episodeNumber,
  };
}

export function parseVideoPayloadParts(
  body: unknown,
  bvid: string,
): InspectVideoPartsOutcome {
  if (!isRecord(body) || body.code !== 0) {
    return fail('LINK_PARSE_FAILED');
  }
  const data = body.data;
  if (!isRecord(data)) {
    return fail('LINK_PARSE_FAILED');
  }
  if (data.bvid !== bvid) {
    return fail('LINK_PARSE_FAILED');
  }
  if (typeof data.title !== 'string' || data.title.trim().length === 0) {
    return fail('LINK_PARSE_FAILED');
  }
  if (
    !Array.isArray(data.pages) ||
    data.pages.length === 0 ||
    !data.pages.every(isRecord)
  ) {
    return fail('LINK_PARSE_FAILED');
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
      return fail('LINK_PARSE_FAILED');
    }
    seenPages.add(page);
    if (
      typeof entry.cid !== 'number' ||
      !Number.isSafeInteger(entry.cid) ||
      entry.cid <= 0
    ) {
      return fail('LINK_PARSE_FAILED');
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
      return fail('LINK_PARSE_FAILED');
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
  if (pages.length === 1) {
    return {
      ok: true,
      mode: 'single',
      bvid,
      episodeNumber: 1,
    };
  }
  return {
    ok: true,
    mode: 'parts',
    bvid,
    videoTitle,
    pages,
  };
}

function isAllowedRedirectHop(url: URL): boolean {
  if (url.protocol !== 'https:') {
    return false;
  }
  if (url.username.length > 0 || url.password.length > 0) {
    return false;
  }
  if (url.port !== '' && url.port !== '443') {
    return false;
  }
  const hostname = url.hostname.toLowerCase();
  return hostname === SHORT_LINK_HOST || VIDEO_HOSTS.has(hostname);
}

export class BiliLinkClient {
  private readonly http: BiliLinkHttp;
  private readonly timeoutMs: number;

  constructor(options: BiliLinkClientOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
    const env = options.env;
    this.http = options.http ?? {
      get: async (url, requestOptions) => {
        const requestOptionsForJson: BiliLoginRequestOptions = {
          headers: requestOptions.headers,
          timeoutMs: requestOptions.timeoutMs,
          skipBilibiliCodeCheck: true,
          ...(requestOptions.acceptRedirectStatus
            ? { acceptRedirectStatus: true }
            : {}),
          ...(env ? { env } : {}),
        };
        const response = await requestJson(url, requestOptionsForJson);
        return {
          status: response.status,
          body: response.body,
          ...(response.location ? { location: response.location } : {}),
        };
      },
    };
  }

  async parseVideoLink(
    source: string,
    episodeNumber: number,
  ): Promise<ParseVideoLinkOutcome> {
    const bvid = extractBilibiliVideoBvid(source);
    if (bvid === null) {
      return fail('LINK_PARSE_FAILED');
    }
    return this.requestView(bvid, episodeNumber);
  }

  async probeShortLink(
    source: string,
    episodeNumber: number,
    episodeSpecified = true,
  ): Promise<ProbeShortLinkOutcome> {
    if (
      episodeSpecified &&
      (!Number.isSafeInteger(episodeNumber) || episodeNumber < 1)
    ) {
      return fail('LINK_PARSE_FAILED');
    }
    const resolved = await this.resolveShortLink(source);
    if (!resolved.ok) {
      return resolved;
    }
    const targetEpisode = episodeSpecified
      ? episodeNumber
      : (resolved.redirectEpisode ?? 1);
    const remainingMs = resolved.deadline - Date.now();
    if (remainingMs <= 0) {
      return fail('NETWORK_ERROR');
    }
    const parsed = await this.requestView(
      resolved.bvid,
      targetEpisode,
      Math.min(this.timeoutMs, remainingMs),
    );
    if (!parsed.ok) {
      return parsed;
    }
    return { ok: true, bvid: resolved.bvid, episodeNumber: targetEpisode };
  }

  async inspectVideoParts(bvid: string): Promise<InspectVideoPartsOutcome> {
    return this.requestViewParts(bvid, this.timeoutMs);
  }

  async inspectShortLink(source: string): Promise<InspectVideoPartsOutcome> {
    const resolved = await this.resolveShortLink(source);
    if (!resolved.ok) {
      return resolved;
    }
    const remainingMs = resolved.deadline - Date.now();
    if (remainingMs <= 0) {
      return fail('NETWORK_ERROR');
    }
    const timeoutMs = Math.min(this.timeoutMs, remainingMs);
    if (resolved.redirectEpisode !== null) {
      const parsed = await this.requestView(
        resolved.bvid,
        resolved.redirectEpisode,
        timeoutMs,
      );
      if (!parsed.ok) {
        return parsed;
      }
      return {
        ok: true,
        mode: 'explicit',
        bvid: resolved.bvid,
        episodeNumber: resolved.redirectEpisode,
      };
    }
    return this.requestViewParts(resolved.bvid, timeoutMs);
  }

  private async resolveShortLink(source: string): Promise<
    | {
        ok: true;
        bvid: string;
        redirectEpisode: number | null;
        deadline: number;
      }
    | LinkFailureOutcome
  > {
    let current: URL;
    try {
      current = new URL(source);
    } catch {
      return fail('LINK_PARSE_FAILED');
    }
    if (
      !isAllowedRedirectHop(current) ||
      current.hostname.toLowerCase() !== SHORT_LINK_HOST
    ) {
      return fail('LINK_PARSE_FAILED');
    }

    const deadline = Date.now() + SHORT_LINK_TOTAL_TIMEOUT_MS;
    let redirects = 0;
    while (true) {
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) {
        return fail('NETWORK_ERROR');
      }
      let response: BiliLinkHttpResponse;
      try {
        response = await this.http.get(current.toString(), {
          headers: { ...ANONYMOUS_HEADERS },
          timeoutMs: Math.min(this.timeoutMs, remainingMs),
          acceptRedirectStatus: true,
        });
      } catch (error) {
        return mapRequestError(error);
      }
      if (REDIRECT_STATUSES.has(response.status)) {
        if (redirects >= MAX_SHORT_LINK_REDIRECTS) {
          return fail('LINK_PARSE_FAILED');
        }
        const location = response.location?.trim();
        if (!location) {
          return fail('LINK_PARSE_FAILED');
        }
        let next: URL;
        try {
          next = new URL(location, current);
        } catch {
          return fail('LINK_PARSE_FAILED');
        }
        if (!isAllowedRedirectHop(next)) {
          return fail('LINK_PARSE_FAILED');
        }
        current = next;
        redirects += 1;
        if (current.hostname.toLowerCase() !== SHORT_LINK_HOST) {
          break;
        }
        continue;
      }
      return fail('LINK_PARSE_FAILED');
    }

    const bvid = extractBilibiliVideoBvid(current.toString());
    if (bvid === null) {
      return fail('LINK_PARSE_FAILED');
    }
    const pValues = current.searchParams.getAll('p');
    if (pValues.length > 1) {
      return fail('LINK_PARSE_FAILED');
    }
    let redirectEpisode: number | null = null;
    if (pValues.length === 1) {
      const raw = pValues[0]!;
      const parsed = Number(raw);
      if (
        !/^[1-9][0-9]*$/.test(raw) ||
        !Number.isSafeInteger(parsed) ||
        parsed < 1
      ) {
        return fail('LINK_PARSE_FAILED');
      }
      redirectEpisode = parsed;
    }
    return { ok: true, bvid, redirectEpisode, deadline };
  }

  private async requestViewParts(
    bvid: string,
    timeoutMs: number,
  ): Promise<InspectVideoPartsOutcome> {
    if (!BVID_PATTERN.test(bvid)) {
      return fail('LINK_PARSE_FAILED');
    }
    let response: BiliLinkHttpResponse;
    try {
      response = await this.http.get(
        `${BILI_VIEW_URL}?bvid=${encodeURIComponent(bvid)}`,
        {
          headers: { ...ANONYMOUS_HEADERS },
          timeoutMs,
        },
      );
    } catch (error) {
      return mapRequestError(error);
    }
    if (response.status < 200 || response.status >= 300) {
      return fail('LINK_PARSE_FAILED');
    }
    return parseVideoPayloadParts(response.body, bvid);
  }

  private async requestView(
    bvid: string,
    episodeNumber: number,
    timeoutMs = this.timeoutMs,
  ): Promise<ParseVideoLinkOutcome> {
    let response: BiliLinkHttpResponse;
    try {
      response = await this.http.get(
        `${BILI_VIEW_URL}?bvid=${encodeURIComponent(bvid)}`,
        {
          headers: { ...ANONYMOUS_HEADERS },
          timeoutMs,
        },
      );
    } catch (error) {
      return mapRequestError(error);
    }
    if (response.status < 200 || response.status >= 300) {
      return fail('LINK_PARSE_FAILED');
    }
    return parseViewPayload(response.body, bvid, episodeNumber);
  }
}
