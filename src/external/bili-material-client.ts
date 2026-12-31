import { spawn } from 'node:child_process';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import {
  getDownloadError,
  type DownloadErrorInfo,
} from '../shared/download-contracts.js';
import {
  requestJson,
  type BiliLoginRequestOptions,
} from './bili-login-client.js';
import {
  BiliMediaDownloader,
  isAllowedMediaUrl,
  type MediaDownloadOptions,
} from './bili-media-download.js';
import { extractBilibiliVideoBvid } from './bilibili-video-url.js';
import {
  encodeWbiParams,
  fetchWbiKeys as fetchWbiKeysFromNav,
  type WbiKeys,
} from './bili-wbi-client.js';

const BILI_WEB_ORIGIN = 'https://www.bilibili.com/';
const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36';
const BILI_VIEW_URL = 'https://api.bilibili.com/x/web-interface/wbi/view';
const BILI_PLAYURL_URL = 'https://api.bilibili.com/x/player/wbi/playurl';
const BILI_PLAYER_INFO_URL = 'https://api.bilibili.com/x/player/wbi/v2';
const COOKIE_FIELDS = [
  'SESSDATA',
  'bili_jct',
  'DedeUserID',
  'DedeUserID__ckMd5',
] as const;
const SUBTITLE_ALLOWED_HOST_SUFFIXES = ['.hdslb.com', '.bilibili.com'];
const SUBTITLE_DURATION_TOLERANCE_SECONDS = 60;

export interface MaterialDownloadParams {
  source: string;
  outputDir: string;
  episodeNumber: number;
}

export type MaterialDownloadOutcome =
  | { ok: true }
  | { ok: false; error: DownloadErrorInfo; diagnostic: string | null };

export interface BiliMaterialHttpResponse {
  status: number;
  body: unknown;
}

export interface BiliMaterialHttp {
  getJson(
    url: string,
    options: { headers: Record<string, string>; env?: NodeJS.ProcessEnv },
  ): Promise<BiliMaterialHttpResponse>;
  download(
    url: string,
    destination: string,
    options: { headers: Record<string, string>; env?: NodeJS.ProcessEnv },
  ): Promise<void>;
}

export interface BiliMaterialFfmpegInput {
  videoPath: string;
  audioPath: string;
  outputPath: string;
  env?: NodeJS.ProcessEnv;
}

export interface BiliMaterialClientOptions {
  resolveConfigPath: () => Promise<string | null>;
  env?: NodeJS.ProcessEnv;
  http?: BiliMaterialHttp;
  fetchWbiKeys?: () => Promise<WbiKeys | null>;
  runFfmpeg?: (input: BiliMaterialFfmpegInput) => Promise<void>;
  preferredQuality?: number;
  nowSeconds?: () => number;
  proxy?: string;
  customUserAgent?: string;
  ffmpegPath?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// The packaged app stores `ffmpegPath` as '' when unset; `'' ?? 'ffmpeg'`
// would keep the empty string and `spawn('')` rejects with
// "The argument 'file' cannot be empty", so only a non-empty custom path
// overrides the system `ffmpeg` binary.
export function resolveFfmpegCommand(ffmpegPath: string | undefined): string {
  return typeof ffmpegPath === 'string' && ffmpegPath.length > 0
    ? ffmpegPath
    : 'ffmpeg';
}

function fail(
  code: string,
  diagnostic: string | null = null,
): MaterialDownloadOutcome {
  const base = getDownloadError(code) ?? getDownloadError('DOWNLOAD_FAILED')!;
  return {
    ok: false,
    error: { ...base, diagnostic },
    diagnostic,
  };
}

function sanitizeErrorMessage(error: unknown): string | null {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : '';
  const cleaned = message
    .split(/\r?\n/)
    // Diagnostic sanitization mirrors the bili23 client boundary requirement.
    // eslint-disable-next-line no-control-regex
    .map((line) => line.replace(/[\x00-\x1f\x7f]/g, ''))
    .filter(
      (line) =>
        line.trim().length > 0 &&
        !/cookie|credential|[A-Za-z]:[\\/]|\\\\[A-Za-z0-9._-]+\\/i.test(line),
    )
    .pop();
  if (!cleaned) {
    return null;
  }
  return cleaned.slice(0, 200);
}

// The contract message for NETWORK_ERROR is generic on purpose; this keeps the
// last underlying per-URL error (e.g. `connect ECONNREFUSED 127.0.0.1:7897`
// from a dead proxy, or a CDN 403) visible in the diagnostic so proxy failures
// and Bilibili-side failures can be told apart.
function describeStreamDownloadFailure(label: string, error: unknown): string {
  const message = sanitizeErrorMessage(error);
  if (message !== null) {
    return `${label} download failed: ${message}`;
  }
  const code =
    isRecord(error) && typeof error.code === 'string' && error.code !== ''
      ? error.code
      : null;
  return code !== null
    ? `${label} download failed: ${code}`
    : `${label} download failed`;
}

function readConfigJson(raw: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function encodeCookieValue(value: string): string {
  // cookie.json values parsed from URLs are already percent-decoded; restore
  // encoding for characters not allowed in a Cookie header (notably SESSDATA commas).
  return value.replace(
    /[^\x21\x23-\x2b\x2d-\x3a\x3c-\x5b\x5d-\x7e]/gu,
    (char) => encodeURIComponent(char),
  );
}

async function readCookieHeader(configPath: string): Promise<string | null> {
  const cookiePath = path.join(path.dirname(configPath), 'cookie.json');
  let raw: string;
  try {
    raw = await fsPromises.readFile(cookiePath, 'utf8');
  } catch {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
  if (!isRecord(parsed)) {
    return null;
  }
  const parts: string[] = [];
  for (const field of COOKIE_FIELDS) {
    const value = parsed[field];
    if (typeof value !== 'string' || value.length === 0) {
      return null;
    }
    parts.push(`${field}=${encodeCookieValue(value)}`);
  }
  return parts.join('; ');
}

function isAuthErrorCode(code: unknown): boolean {
  return code === -101 || code === -2 || code === -111;
}

function extractUrls(
  value: unknown,
  singleKeys: string[],
  listKeys: string[],
): string[] {
  const urls: string[] = [];
  if (isRecord(value)) {
    for (const key of singleKeys) {
      const item = value[key];
      if (typeof item === 'string' && item.length > 0) {
        urls.push(item);
      }
    }
    for (const key of listKeys) {
      const items = value[key];
      if (Array.isArray(items)) {
        for (const item of items) {
          if (typeof item === 'string' && item.length > 0) {
            urls.push(item);
          }
        }
      }
    }
  }
  return [...new Set(urls)].filter(isAllowedMediaUrl);
}

function selectVideoStream(
  videos: Record<string, unknown>[],
  preferredQuality: number,
): Record<string, unknown> | null {
  if (videos.length === 0) {
    return null;
  }
  const eligible = videos.filter(
    (entry) => typeof entry.id === 'number' && entry.id <= preferredQuality,
  );
  const pool = eligible.length > 0 ? eligible : videos;
  const numericIds = pool
    .map((entry) => (typeof entry.id === 'number' ? entry.id : 0))
    .filter((id) => id > 0);
  const bestId = numericIds.length > 0 ? Math.max(...numericIds) : 0;
  const sameQuality = pool.filter((entry) => entry.id === bestId);
  return (
    sameQuality.find(
      (entry) =>
        typeof entry.codecs === 'string' && entry.codecs.startsWith('avc1'),
    ) ??
    sameQuality[0] ??
    pool[0] ??
    null
  );
}

function selectAudioStream(
  audios: Record<string, unknown>[],
): Record<string, unknown> | null {
  if (audios.length === 0) {
    return null;
  }
  const sorted = [...audios].sort((left, right) => {
    const leftId = typeof left.id === 'number' ? left.id : 0;
    const rightId = typeof right.id === 'number' ? right.id : 0;
    return rightId - leftId;
  });
  return sorted[0] ?? null;
}

function formatSrtTimestamp(seconds: number): string {
  const totalMillis = Math.round(seconds * 1000);
  const millis = totalMillis % 1000;
  const totalSeconds = Math.floor(totalMillis / 1000);
  const secs = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mins = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(millis).padStart(3, '0')}`;
}

interface SubtitleCue {
  from: number;
  to: number;
  content: string;
}

function extractSubtitleCues(body: unknown): SubtitleCue[] | null {
  if (!Array.isArray(body)) {
    return null;
  }
  const cues: SubtitleCue[] = [];
  for (const raw of body) {
    if (!isRecord(raw)) {
      continue;
    }
    const from = typeof raw.from === 'number' ? raw.from : Number(raw.from);
    const to = typeof raw.to === 'number' ? raw.to : Number(raw.to);
    const content =
      typeof raw.content === 'string'
        ? raw.content.replace(/\r\n|\r/g, '\n').trim()
        : '';
    if (
      !Number.isFinite(from) ||
      !Number.isFinite(to) ||
      from < 0 ||
      to < from ||
      content.length === 0
    ) {
      continue;
    }
    cues.push({ from, to, content });
  }
  return cues.length > 0 ? cues : null;
}

function cuesToSrt(cues: SubtitleCue[]): string {
  return `${cues
    .map(
      (cue, index) =>
        `${index + 1}\n${formatSrtTimestamp(cue.from)} --> ${formatSrtTimestamp(
          cue.to,
        )}\n${cue.content}`,
    )
    .join('\n\n')}\n`;
}

function isSubtitleDurationCompatible(
  lastCueEnd: number,
  durationSeconds: number | null,
): boolean {
  if (
    durationSeconds === null ||
    !Number.isFinite(durationSeconds) ||
    durationSeconds <= 0
  ) {
    return true;
  }
  const lowerBound =
    durationSeconds * 0.5 - SUBTITLE_DURATION_TOLERANCE_SECONDS;
  const upperBound = durationSeconds + SUBTITLE_DURATION_TOLERANCE_SECONDS;
  return lastCueEnd >= lowerBound && lastCueEnd <= upperBound;
}

function subtitleFileName(track: Record<string, unknown>): string | null {
  const rawLan = typeof track.lan === 'string' ? track.lan : '';
  const lan = rawLan.toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (lan.length === 0) {
    return null;
  }
  const isAi = track.type === 1 || lan.startsWith('ai-');
  const base = isAi
    ? lan.startsWith('ai-')
      ? lan
      : `ai-${lan}`
    : lan.startsWith('human-')
      ? lan
      : `human-${lan}`;
  return `${base}.srt`;
}

function isAllowedSubtitleUrl(candidate: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') {
    return false;
  }
  const hostname = parsed.hostname.toLowerCase();
  return SUBTITLE_ALLOWED_HOST_SUFFIXES.some(
    (suffix) => hostname === suffix.slice(1) || hostname.endsWith(suffix),
  );
}

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildNfo(input: {
  title: string;
  episodeTitle: string;
  uploader: string;
  bvid: string;
  episodeNumber: number;
  durationSeconds: number | null;
  sourceUrl: string;
}): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<movie>',
    `  <title>${xmlEscape(input.episodeTitle || input.title)}</title>`,
    `  <originaltitle>${xmlEscape(input.title)}</originaltitle>`,
    `  <studio>${xmlEscape(input.uploader)}</studio>`,
    `  <uniqueid type="bilibili" default="true">${xmlEscape(input.bvid)}</uniqueid>`,
    `  <episode>${input.episodeNumber}</episode>`,
    ...(input.durationSeconds !== null
      ? [`  <runtime>${Math.round(input.durationSeconds)}</runtime>`]
      : []),
    `  <source>${xmlEscape(input.sourceUrl)}</source>`,
    '</movie>',
    '',
  ].join('\n');
}

export class BiliMaterialClient {
  private readonly resolveConfigPath: () => Promise<string | null>;
  private readonly env: NodeJS.ProcessEnv | undefined;
  private readonly http: BiliMaterialHttp;
  private readonly fetchWbiKeys: () => Promise<WbiKeys | null>;
  private readonly runFfmpeg: (input: BiliMaterialFfmpegInput) => Promise<void>;
  private readonly preferredQuality: number;
  private readonly nowSeconds: () => number;
  private readonly mediaDownloader: BiliMediaDownloader | null;
  private readonly proxy: string | undefined;
  private readonly customUserAgent: string | undefined;
  private readonly ffmpegPath: string | undefined;
  private activeFfmpeg: { kill(): void } | null = null;

  constructor(options: BiliMaterialClientOptions) {
    this.resolveConfigPath = options.resolveConfigPath;
    this.env = options.env;
    this.proxy = options.proxy;
    this.customUserAgent = options.customUserAgent;
    this.ffmpegPath = options.ffmpegPath;
    this.fetchWbiKeys =
      options.fetchWbiKeys ??
      (() => fetchWbiKeysFromNav(this.env ? { env: this.env } : {}));
    this.preferredQuality = options.preferredQuality ?? 80;
    this.nowSeconds =
      options.nowSeconds ?? (() => Math.floor(Date.now() / 1000));
    this.mediaDownloader = options.http ? null : new BiliMediaDownloader();
    this.http = options.http ?? {
      getJson: async (url, requestOptions) => {
        const requestOpts: BiliLoginRequestOptions = {
          headers: {
            ...requestOptions.headers,
            ...(this.customUserAgent
              ? { 'User-Agent': this.customUserAgent }
              : {}),
          },
          timeoutMs: 15_000,
          skipBilibiliCodeCheck: true,
          ...(requestOptions.env ? { env: requestOptions.env } : {}),
        };
        if (this.proxy) {
          (requestOpts as Record<string, unknown>).proxy = this.proxy;
        }
        return requestJson(url, requestOpts);
      },
      download: async (url, destination, downloadOptions) => {
        const downloadOpts: MediaDownloadOptions = {
          headers: downloadOptions.headers,
          ...(downloadOptions.env ? { env: downloadOptions.env } : {}),
        };
        if (this.proxy) {
          (downloadOpts as unknown as Record<string, unknown>).proxy =
            this.proxy;
        }
        await this.mediaDownloader!.download(url, destination, downloadOpts);
      },
    };
    this.runFfmpeg =
      options.runFfmpeg ?? ((input) => this.defaultRunFfmpeg(input));
  }

  killChild(): void {
    this.mediaDownloader?.abortAll();
    if (this.activeFfmpeg) {
      try {
        this.activeFfmpeg.kill();
      } catch {
        // The ffmpeg process may already have exited.
      }
      this.activeFfmpeg = null;
    }
  }

  async downloadEpisode(
    params: MaterialDownloadParams,
  ): Promise<MaterialDownloadOutcome> {
    try {
      return await this.runDownload(params);
    } catch (error) {
      const code =
        error instanceof Error
          ? (error as NodeJS.ErrnoException).code
          : undefined;
      if (code === 'ENOSPC') {
        return fail('DISK_FULL');
      }
      return fail('DOWNLOAD_FAILED', sanitizeErrorMessage(error));
    }
  }

  private async runDownload(
    params: MaterialDownloadParams,
  ): Promise<MaterialDownloadOutcome> {
    const configPath = await this.resolveConfigPath();
    if (configPath === null) {
      return fail('CONFIG_ERROR');
    }
    const cookieHeader = await readCookieHeader(configPath);
    if (cookieHeader === null) {
      return fail('CREDENTIALS_REQUIRED');
    }
    let config: Record<string, unknown> | null;
    try {
      config = readConfigJson(await fsPromises.readFile(configPath, 'utf8'));
    } catch {
      config = null;
    }
    const userAgent =
      typeof this.customUserAgent === 'string' &&
      this.customUserAgent.length > 0
        ? this.customUserAgent
        : typeof config?.user_agent === 'string' && config.user_agent.length > 0
          ? config.user_agent
          : DEFAULT_USER_AGENT;
    const bvid = extractBilibiliVideoBvid(params.source);
    if (bvid === null) {
      return fail('DOWNLOAD_FAILED', 'invalid canonical video source');
    }
    const keys = await this.resolveWbiKeys(config);
    if (keys === null) {
      return fail('NETWORK_ERROR', 'WBI keys unavailable');
    }
    const apiHeaders = {
      'User-Agent': userAgent,
      Referer: BILI_WEB_ORIGIN,
      Accept: 'application/json',
      Cookie: cookieHeader,
    };
    const requestOptions = {
      headers: apiHeaders,
      ...(this.env ? { env: this.env } : {}),
    };

    let viewResponse: BiliMaterialHttpResponse;
    try {
      viewResponse = await this.http.getJson(
        `${BILI_VIEW_URL}?${encodeWbiParams({ bvid }, keys, this.nowSeconds())}`,
        requestOptions,
      );
    } catch (error) {
      return fail('NETWORK_ERROR', sanitizeErrorMessage(error));
    }
    const viewBody = viewResponse.body;
    if (!isRecord(viewBody)) {
      return fail('DOWNLOAD_FAILED', 'invalid video info response');
    }
    if (isAuthErrorCode(viewBody.code)) {
      return fail('CREDENTIALS_REQUIRED');
    }
    if (viewBody.code !== 0) {
      return fail(
        'DOWNLOAD_FAILED',
        `video info code ${String(viewBody.code)}`,
      );
    }
    const viewData = isRecord(viewBody.data) ? viewBody.data : null;
    if (!viewData) {
      return fail('DOWNLOAD_FAILED', 'video info missing data');
    }
    if (
      typeof viewData.bvid === 'string' &&
      viewData.bvid.length > 0 &&
      viewData.bvid !== bvid
    ) {
      return fail('DOWNLOAD_FAILED', 'video info bvid mismatch');
    }
    const pages = Array.isArray(viewData.pages)
      ? viewData.pages.filter(isRecord)
      : [];
    const page = pages.find(
      (entry) =>
        entry.page === params.episodeNumber && typeof entry.cid === 'number',
    );
    if (!page || typeof page.cid !== 'number') {
      return fail('EPISODE_NOT_FOUND');
    }
    const cid = page.cid;
    const title = typeof viewData.title === 'string' ? viewData.title : '';
    const episodeTitle =
      typeof page.part === 'string' && page.part.length > 0 ? page.part : title;
    const owner = isRecord(viewData.owner) ? viewData.owner : null;
    const uploader = owner && typeof owner.name === 'string' ? owner.name : '';
    const durationSeconds =
      typeof page.duration === 'number'
        ? page.duration
        : typeof viewData.duration === 'number'
          ? viewData.duration
          : null;

    let playResponse: BiliMaterialHttpResponse;
    try {
      playResponse = await this.http.getJson(
        `${BILI_PLAYURL_URL}?${encodeWbiParams(
          {
            bvid,
            cid: String(cid),
            qn: String(this.preferredQuality),
            fnver: '0',
            fnval: '4048',
            fourk: '1',
          },
          keys,
          this.nowSeconds(),
        )}`,
        requestOptions,
      );
    } catch (error) {
      return fail('NETWORK_ERROR', sanitizeErrorMessage(error));
    }
    const playBody = playResponse.body;
    if (!isRecord(playBody)) {
      return fail('DOWNLOAD_FAILED', 'invalid playurl response');
    }
    if (isAuthErrorCode(playBody.code)) {
      return fail('CREDENTIALS_REQUIRED');
    }
    if (playBody.code !== 0) {
      // Check for source quality unavailable (e.g., code -403 or similar when VIP required)
      if (
        this.preferredQuality === 0 &&
        (playBody.code === -403 ||
          playBody.code === -404 ||
          playBody.code === 40012)
      ) {
        return fail('VIDEO_QUALITY_UNAVAILABLE');
      }
      return fail('DOWNLOAD_FAILED', `playurl code ${String(playBody.code)}`);
    }
    const playData = isRecord(playBody.data) ? playBody.data : null;
    const dash = playData && isRecord(playData.dash) ? playData.dash : null;
    const videos =
      dash && Array.isArray(dash.video) ? dash.video.filter(isRecord) : [];
    const audios =
      dash && Array.isArray(dash.audio) ? dash.audio.filter(isRecord) : [];
    const videoStream = selectVideoStream(videos, this.preferredQuality);
    const audioStream = selectAudioStream(audios);
    if (!videoStream || !audioStream) {
      return fail('DOWNLOAD_FAILED', 'DASH streams unavailable');
    }
    const videoUrls = extractUrls(
      videoStream,
      ['baseUrl', 'base_url'],
      ['backupUrl', 'backup_url'],
    );
    const audioUrls = extractUrls(
      audioStream,
      ['baseUrl', 'base_url'],
      ['backupUrl', 'backup_url'],
    );
    if (videoUrls.length === 0 || audioUrls.length === 0) {
      return fail('DOWNLOAD_FAILED', 'no allowed media stream URLs');
    }
    const mediaHeaders = {
      'User-Agent': userAgent,
      Referer: BILI_WEB_ORIGIN,
      Accept: '*/*',
    };
    const workDir = path.join(params.outputDir, '.bili-work');
    await fsPromises.rm(workDir, { recursive: true, force: true });
    await fsPromises.mkdir(workDir, { recursive: true });
    try {
      const videoPath = path.join(workDir, 'video.m4s');
      const audioPath = path.join(workDir, 'audio.m4s');
      const videoOutcome = await this.downloadFromCandidates(
        videoUrls,
        videoPath,
        mediaHeaders,
      );
      if (!videoOutcome.ok) {
        return fail(
          'NETWORK_ERROR',
          describeStreamDownloadFailure('video stream', videoOutcome.lastError),
        );
      }
      const audioOutcome = await this.downloadFromCandidates(
        audioUrls,
        audioPath,
        mediaHeaders,
      );
      if (!audioOutcome.ok) {
        return fail(
          'NETWORK_ERROR',
          describeStreamDownloadFailure('audio stream', audioOutcome.lastError),
        );
      }
      const mergedPath = path.join(workDir, 'merged.mp4');
      try {
        await this.runFfmpeg({
          videoPath,
          audioPath,
          outputPath: mergedPath,
          ...(this.env ? { env: this.env } : {}),
        });
      } catch (error) {
        const code =
          isRecord(error) && typeof error.code === 'string'
            ? error.code
            : error instanceof Error
              ? (error as NodeJS.ErrnoException).code
              : undefined;
        if (code === 'ENOENT' || code === 'FFMPEG_MISSING') {
          return fail('FFMPEG_MISSING');
        }
        return fail(
          'DOWNLOAD_FAILED',
          'ffmpeg merge failed: ' + sanitizeErrorMessage(error),
        );
      }
      const mergedStat = await fsPromises.stat(mergedPath).catch(() => null);
      if (!mergedStat || mergedStat.size === 0) {
        return fail('DOWNLOAD_FAILED', 'merged video missing');
      }
      const finalVideoPath = path.join(params.outputDir, 'video.mp4');
      await fsPromises.rm(finalVideoPath, { force: true });
      await fsPromises.rename(mergedPath, finalVideoPath);

      const subtitleOutcome = await this.writeSubtitles({
        bvid,
        cid,
        keys,
        durationSeconds,
        apiHeaders,
        userAgent,
        outputDir: params.outputDir,
      });
      if (!subtitleOutcome.ok) {
        return subtitleOutcome;
      }
      await fsPromises.writeFile(
        path.join(params.outputDir, 'video.nfo'),
        buildNfo({
          title,
          episodeTitle,
          uploader,
          bvid,
          episodeNumber: params.episodeNumber,
          durationSeconds,
          sourceUrl: params.source,
        }),
        'utf8',
      );
      return { ok: true };
    } finally {
      await fsPromises
        .rm(workDir, { recursive: true, force: true })
        .catch(() => undefined);
    }
  }

  private async resolveWbiKeys(
    config: Record<string, unknown> | null,
  ): Promise<WbiKeys | null> {
    let keys: WbiKeys | null;
    try {
      keys = await this.fetchWbiKeys();
    } catch {
      keys = null;
    }
    if (keys) {
      return keys;
    }
    const imgKey = config?.img_key;
    const subKey = config?.sub_key;
    if (
      typeof imgKey === 'string' &&
      imgKey.length > 0 &&
      typeof subKey === 'string' &&
      subKey.length > 0
    ) {
      return { imgKey, subKey };
    }
    return null;
  }

  private async downloadFromCandidates(
    candidates: string[],
    destination: string,
    headers: Record<string, string>,
  ): Promise<{ ok: boolean; lastError: unknown }> {
    let lastError: unknown = null;
    for (const url of candidates) {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          await fsPromises.rm(destination, { force: true });
          await this.http.download(url, destination, {
            headers,
            ...(this.env ? { env: this.env } : {}),
          });
          const stat = await fsPromises.stat(destination);
          if (stat.size > 0) {
            return { ok: true, lastError: null };
          }
        } catch (error) {
          lastError = error;
          if (
            error instanceof Error &&
            (error as NodeJS.ErrnoException).code === 'ENOSPC'
          ) {
            throw error;
          }
          // Try the next mirror or attempt.
        }
      }
    }
    await fsPromises.rm(destination, { force: true }).catch(() => undefined);
    return { ok: false, lastError };
  }

  private async writeSubtitles(input: {
    bvid: string;
    cid: number;
    keys: WbiKeys;
    durationSeconds: number | null;
    apiHeaders: Record<string, string>;
    userAgent: string;
    outputDir: string;
  }): Promise<MaterialDownloadOutcome> {
    let response: BiliMaterialHttpResponse;
    try {
      response = await this.http.getJson(
        `${BILI_PLAYER_INFO_URL}?${encodeWbiParams(
          { bvid: input.bvid, cid: String(input.cid) },
          input.keys,
          this.nowSeconds(),
        )}`,
        {
          headers: input.apiHeaders,
          ...(this.env ? { env: this.env } : {}),
        },
      );
    } catch (error) {
      return fail('NETWORK_ERROR', sanitizeErrorMessage(error));
    }
    const body = response.body;
    if (!isRecord(body)) {
      return fail('DOWNLOAD_FAILED', 'invalid player info response');
    }
    if (isAuthErrorCode(body.code)) {
      return fail('CREDENTIALS_REQUIRED');
    }
    if (body.code !== 0) {
      return fail('DOWNLOAD_FAILED', `player info code ${String(body.code)}`);
    }
    const data = isRecord(body.data) ? body.data : null;
    if (!data || data.cid !== input.cid || data.bvid !== input.bvid) {
      return fail('SUBTITLE_MISMATCH', 'player identity mismatch');
    }
    let tracks: Record<string, unknown>[] = [];
    if (data.subtitle !== undefined && data.subtitle !== null) {
      if (!isRecord(data.subtitle)) {
        return fail('DOWNLOAD_FAILED', 'invalid subtitle structure');
      }
      if (!Array.isArray(data.subtitle.subtitles)) {
        return fail('DOWNLOAD_FAILED', 'invalid subtitle track list');
      }
      tracks = data.subtitle.subtitles.filter(isRecord);
    }
    const usedNames = new Set<string>();
    const pendingWrites: Array<{ fileName: string; srt: string }> = [];
    for (const track of tracks) {
      const fileName = subtitleFileName(track);
      if (fileName === null) {
        return fail('DOWNLOAD_FAILED', 'invalid subtitle track name');
      }
      if (usedNames.has(fileName)) {
        continue;
      }
      const rawUrl =
        typeof track.subtitle_url === 'string' ? track.subtitle_url : '';
      if (rawUrl.length === 0) {
        return fail('DOWNLOAD_FAILED', 'missing subtitle URL');
      }
      const subtitleUrl = rawUrl.startsWith('//') ? `https:${rawUrl}` : rawUrl;
      if (!isAllowedSubtitleUrl(subtitleUrl)) {
        return fail('DOWNLOAD_FAILED', 'subtitle URL not allowed');
      }
      let subtitleResponse: BiliMaterialHttpResponse;
      try {
        subtitleResponse = await this.http.getJson(subtitleUrl, {
          headers: {
            'User-Agent': input.userAgent,
            Referer: BILI_WEB_ORIGIN,
            Accept: 'application/json',
          },
          ...(this.env ? { env: this.env } : {}),
        });
      } catch (error) {
        return fail('NETWORK_ERROR', sanitizeErrorMessage(error));
      }
      const payload = isRecord(subtitleResponse.body)
        ? subtitleResponse.body
        : null;
      if (payload === null) {
        return fail('SUBTITLE_MISMATCH', 'invalid subtitle body');
      }
      const cues = extractSubtitleCues(payload.body);
      if (cues === null) {
        return fail('SUBTITLE_MISMATCH', 'no valid subtitle cues');
      }
      const lastCueEnd = Math.max(...cues.map((cue) => cue.to));
      if (!isSubtitleDurationCompatible(lastCueEnd, input.durationSeconds)) {
        return fail('SUBTITLE_MISMATCH', 'subtitle duration mismatch');
      }
      pendingWrites.push({ fileName, srt: cuesToSrt(cues) });
      usedNames.add(fileName);
    }
    for (const write of pendingWrites) {
      await fsPromises.writeFile(
        path.join(input.outputDir, write.fileName),
        write.srt,
        'utf8',
      );
    }
    return { ok: true };
  }

  private defaultRunFfmpeg(input: BiliMaterialFfmpegInput): Promise<void> {
    return new Promise((resolve, reject) => {
      const ffmpegCmd = resolveFfmpegCommand(this.ffmpegPath);
      const child = spawn(
        ffmpegCmd,
        [
          '-y',
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          input.videoPath,
          '-i',
          input.audioPath,
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
          '-c',
          'copy',
          input.outputPath,
        ],
        {
          env: input.env ?? process.env,
          windowsHide: true,
          shell: !!this.ffmpegPath,
        },
      );
      this.activeFfmpeg = child;
      let stderr = '';
      child.stderr?.on('data', (chunk: Buffer) => {
        if (stderr.length < 2000) {
          stderr += chunk.toString('utf8');
        }
      });
      child.on('error', (error) => {
        if (this.activeFfmpeg === child) {
          this.activeFfmpeg = null;
        }
        reject(error);
      });
      child.on('close', (code) => {
        if (this.activeFfmpeg === child) {
          this.activeFfmpeg = null;
        }
        if (code === 0) {
          resolve();
        } else {
          reject(
            new Error(`ffmpeg exited with code ${String(code)} ${stderr}`),
          );
        }
      });
    });
  }
}
