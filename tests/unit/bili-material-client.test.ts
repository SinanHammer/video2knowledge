import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BiliMaterialClient,
  resolveFfmpegCommand,
  type BiliMaterialHttp,
} from '../../src/external/bili-material-client.js';

const COOKIE = {
  SESSDATA: 'secret-sessdata',
  bili_jct: 'secret-jct',
  DedeUserID: 'secret-uid',
  DedeUserID__ckMd5: 'secret-ckmd5',
};

interface FakeHttpOptions {
  viewCode?: number;
  viewBvid?: string | null;
  playCode?: number;
  playerCode?: number;
  playerCid?: unknown;
  playerBvid?: unknown;
  playerResponse?: unknown;
  episodeNumber?: number;
  pageDuration?: number;
  videoUrls?: string[];
  audioUrls?: string[];
  subtitles?: Array<Record<string, unknown>>;
  subtitleBodies?: Record<string, unknown>;
  failDownloadUrlPart?: string;
  failJsonPart?: string;
  diskFullOnDownload?: boolean;
}

interface HttpCall {
  url: string;
  headers: Record<string, string>;
}

function json(body: unknown): { status: number; body: unknown } {
  return { status: 200, body };
}

function createFakeHttp(options: FakeHttpOptions = {}): {
  http: BiliMaterialHttp;
  jsonCalls: HttpCall[];
  downloadCalls: HttpCall[];
} {
  const jsonCalls: HttpCall[] = [];
  const downloadCalls: HttpCall[] = [];
  const http: BiliMaterialHttp = {
    getJson: async (url, requestOptions) => {
      jsonCalls.push({ url, headers: requestOptions.headers });
      if (options.failJsonPart && url.includes(options.failJsonPart)) {
        throw new Error('network down');
      }
      if (url.includes('/x/web-interface/wbi/view?')) {
        const requestedBvid = new URL(url).searchParams.get('bvid') ?? '';
        const viewBvid =
          options.viewBvid !== undefined ? options.viewBvid : requestedBvid;
        return json({
          code: options.viewCode ?? 0,
          data: {
            ...(viewBvid !== null ? { bvid: viewBvid } : {}),
            title: '测试视频',
            owner: { name: '测试UP' },
            duration: 100,
            pages: [
              {
                page: 1,
                cid: 111,
                part: '第一集',
                duration: options.pageDuration ?? 60,
              },
              {
                page: 2,
                cid: 222,
                part: '第二集',
                duration: options.pageDuration ?? 40,
              },
            ],
          },
        });
      }
      if (url.includes('/x/player/wbi/playurl?')) {
        return json({
          code: options.playCode ?? 0,
          data: {
            dash: {
              video: [
                {
                  id: 80,
                  codecs: 'avc1.640032',
                  baseUrl:
                    options.videoUrls?.[0] ??
                    'https://upos.bilivideo.com/video.m4s',
                  backupUrl: options.videoUrls?.slice(1) ?? [],
                },
              ],
              audio: [
                {
                  id: 30280,
                  baseUrl:
                    options.audioUrls?.[0] ??
                    'https://upos.bilivideo.com/audio.m4s',
                  backupUrl: options.audioUrls?.slice(1) ?? [],
                },
              ],
            },
          },
        });
      }
      if (url.includes('/x/player/wbi/v2?')) {
        if (options.playerResponse !== undefined) {
          return json(options.playerResponse);
        }
        const query = new URL(url).searchParams;
        const requestedBvid = query.get('bvid') ?? '';
        const requestedCid = query.get('cid');
        const playerCid =
          options.playerCid !== undefined
            ? options.playerCid
            : requestedCid === null
              ? null
              : Number(requestedCid);
        const playerBvid =
          options.playerBvid !== undefined ? options.playerBvid : requestedBvid;
        return json({
          code: options.playerCode ?? 0,
          data: {
            cid: playerCid,
            bvid: playerBvid,
            subtitle: {
              subtitles: options.subtitles ?? [
                {
                  lan: 'ai-zh',
                  type: 1,
                  subtitle_url: '//aisubtitle.hdslb.com/zh.json',
                },
              ],
            },
          },
        });
      }
      if (
        options.subtitleBodies &&
        Object.prototype.hasOwnProperty.call(options.subtitleBodies, url)
      ) {
        return json(options.subtitleBodies[url]);
      }
      if (url === 'https://aisubtitle.hdslb.com/zh.json') {
        return json({
          body: [
            { from: 0, to: 2.5, content: '第一句字幕' },
            { from: 3, to: 5.25, content: '第二句字幕' },
          ],
        });
      }
      throw new Error(`unexpected URL: ${url}`);
    },
    download: async (url, destination, requestOptions) => {
      downloadCalls.push({ url, headers: requestOptions.headers });
      if (
        options.failDownloadUrlPart &&
        url.includes(options.failDownloadUrlPart)
      ) {
        throw new Error('mirror failed');
      }
      if (options.diskFullOnDownload) {
        const error = new Error('no space left') as NodeJS.ErrnoException;
        error.code = 'ENOSPC';
        throw error;
      }
      const content = url.includes('audio') ? 'AUDIO-BYTES' : 'VIDEO-BYTES';
      await fs.writeFile(destination, content, 'utf8');
    },
  };
  return { http, jsonCalls, downloadCalls };
}

let root: string;
let outputDir: string;
let configDir: string;
let configPath: string;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'bili-material-'));
  outputDir = path.join(root, 'source', 'attempt-001');
  configDir = path.join(root, 'config');
  configPath = path.join(configDir, 'config.json');
  await fs.mkdir(configDir, { recursive: true });
  await fs.writeFile(
    configPath,
    JSON.stringify({
      user_agent: 'test-agent',
      img_key: 'i'.repeat(32),
      sub_key: 's'.repeat(32),
    }),
    'utf8',
  );
  await fs.writeFile(
    path.join(configDir, 'cookie.json'),
    JSON.stringify(COOKIE),
    'utf8',
  );
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

function createClient(
  http: BiliMaterialHttp,
  overrides: Partial<ConstructorParameters<typeof BiliMaterialClient>[0]> = {},
): BiliMaterialClient {
  return new BiliMaterialClient({
    resolveConfigPath: async () => configPath,
    http,
    fetchWbiKeys: async () => ({
      imgKey: 'i'.repeat(32),
      subKey: 's'.repeat(32),
    }),
    runFfmpeg: async (input) => {
      await fs.writeFile(input.outputPath, 'MERGED-MP4', 'utf8');
    },
    ...overrides,
  });
}

describe('bili material client', () => {
  it('downloads the target episode video/audio, merges, writes srt and nfo without leaking cookies to media hosts', async () => {
    const { http, jsonCalls, downloadCalls } = createFakeHttp();
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=2',
      outputDir,
      episodeNumber: 2,
    });
    expect(result).toEqual({ ok: true });
    expect(await fs.readFile(path.join(outputDir, 'video.mp4'), 'utf8')).toBe(
      'MERGED-MP4',
    );
    const srt = await fs.readFile(path.join(outputDir, 'ai-zh.srt'), 'utf8');
    expect(srt).toBe(
      '1\n00:00:00,000 --> 00:00:02,500\n第一句字幕\n\n2\n00:00:03,000 --> 00:00:05,250\n第二句字幕\n',
    );
    const nfo = await fs.readFile(path.join(outputDir, 'video.nfo'), 'utf8');
    expect(nfo).toContain('<title>第二集</title>');
    expect(nfo).toContain('<studio>测试UP</studio>');
    expect(nfo).toContain('BV12345678901');

    const apiCalls = jsonCalls.filter((call) =>
      call.url.startsWith('https://api.bilibili.com/'),
    );
    expect(apiCalls.length).toBeGreaterThanOrEqual(3);
    for (const call of apiCalls) {
      expect(call.headers.Cookie).toContain('SESSDATA=secret-sessdata');
    }
    const viewCall = jsonCalls.find((call) =>
      call.url.includes('/x/web-interface/wbi/view?'),
    );
    expect(viewCall?.url).toContain('wts=');
    expect(viewCall?.url).toContain('w_rid=');
    const playCall = jsonCalls.find((call) =>
      call.url.includes('/x/player/wbi/playurl?'),
    );
    expect(playCall?.url).toContain('cid=222');
    expect(playCall?.url).toContain('qn=80');
    expect(playCall?.url).toContain('w_rid=');
    const playerCall = jsonCalls.find((call) =>
      call.url.includes('/x/player/wbi/v2?'),
    );
    expect(playerCall).toBeDefined();
    expect(playerCall?.url).toContain('wts=');
    expect(playerCall?.url).toContain('w_rid=');
    expect(playerCall?.url).toContain('bvid=BV12345678901');
    expect(playerCall?.url).toContain('cid=222');
    expect(jsonCalls.some((call) => call.url.includes('/x/player/v2?'))).toBe(
      false,
    );

    expect(downloadCalls).toHaveLength(2);
    for (const call of downloadCalls) {
      expect(call.headers.Cookie).toBeUndefined();
      expect(call.headers.Referer).toBe('https://www.bilibili.com/');
    }
    const subtitleCall = jsonCalls.find((call) =>
      call.url.includes('aisubtitle.hdslb.com'),
    );
    expect(subtitleCall?.headers.Cookie).toBeUndefined();
  });

  it('falls back to the config user_agent when customUserAgent is an empty string', async () => {
    const { http, jsonCalls, downloadCalls } = createFakeHttp();
    const client = createClient(http, { customUserAgent: '' });
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=2',
      outputDir,
      episodeNumber: 2,
    });
    expect(result).toEqual({ ok: true });
    // The Bilibili CDN WAF rejects an empty User-Agent header with 403,
    // so the resolved UA must be a non-empty real agent.
    for (const call of jsonCalls) {
      expect(call.headers['User-Agent']).toBe('test-agent');
    }
    for (const call of downloadCalls) {
      expect(call.headers['User-Agent']).toBe('test-agent');
    }
  });

  it('falls back to system ffmpeg when ffmpegPath is empty or undefined', () => {
    // The packaged app stores ffmpegPath as '' by default; passing '' to
    // child_process.spawn rejects with "The argument 'file' cannot be empty".
    expect(resolveFfmpegCommand('')).toBe('ffmpeg');
    expect(resolveFfmpegCommand(undefined)).toBe('ffmpeg');
    expect(resolveFfmpegCommand('D:\\tools\\ffmpeg.exe')).toBe(
      'D:\\tools\\ffmpeg.exe',
    );
  });

  it('percent-encodes unsafe SESSDATA characters when building the API Cookie header', async () => {
    const cases = [
      {
        input: 'token,1750000000,abc*binding',
        expected: 'SESSDATA=token%2C1750000000%2Cabc*binding',
      },
      {
        input: 'token%2C1750000000%2Cabc*binding',
        expected: 'SESSDATA=token%2C1750000000%2Cabc*binding',
      },
    ];
    for (const { input, expected } of cases) {
      const freshRoot = await fs.mkdtemp(
        path.join(os.tmpdir(), 'bili-mat-cookie-'),
      );
      const freshConfigDir = path.join(freshRoot, 'config');
      const freshConfigPath = path.join(freshConfigDir, 'config.json');
      const freshOutput = path.join(freshRoot, 'attempt');
      await fs.mkdir(freshConfigDir, { recursive: true });
      await fs.writeFile(
        freshConfigPath,
        JSON.stringify({ user_agent: 'test-agent' }),
        'utf8',
      );
      await fs.writeFile(
        path.join(freshConfigDir, 'cookie.json'),
        JSON.stringify({ ...COOKIE, SESSDATA: input }),
        'utf8',
      );
      const { http, jsonCalls } = createFakeHttp();
      const client = createClient(http, {
        resolveConfigPath: async () => freshConfigPath,
      });
      const result = await client.downloadEpisode({
        source: 'https://www.bilibili.com/video/BV12345678901?p=1',
        outputDir: freshOutput,
        episodeNumber: 1,
      });
      expect(result, input).toEqual({ ok: true });
      const apiCalls = jsonCalls.filter((call) =>
        call.url.startsWith('https://api.bilibili.com/'),
      );
      expect(apiCalls.length).toBeGreaterThan(0);
      for (const call of apiCalls) {
        expect(call.headers.Cookie).toContain(expected);
      }
      await fs.rm(freshRoot, { recursive: true, force: true });
    }
  });

  it('fails with CREDENTIALS_REQUIRED when cookie.json is missing or incomplete', async () => {
    await fs.rm(path.join(configDir, 'cookie.json'));
    const { http, jsonCalls } = createFakeHttp();
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=1',
      outputDir,
      episodeNumber: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('CREDENTIALS_REQUIRED');
      expect(result.error.needsUser).toBe(true);
      expect(JSON.stringify(result)).not.toContain('secret-sessdata');
    }
    expect(jsonCalls).toHaveLength(0);
  });

  it('maps auth error code from the view API to CREDENTIALS_REQUIRED', async () => {
    const { http } = createFakeHttp({ viewCode: -101 });
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=1',
      outputDir,
      episodeNumber: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('CREDENTIALS_REQUIRED');
    }
  });

  it('fails with EPISODE_NOT_FOUND when the target page is absent', async () => {
    const { http } = createFakeHttp();
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=9',
      outputDir,
      episodeNumber: 9,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('EPISODE_NOT_FOUND');
    }
  });

  it('maps API network failure to NETWORK_ERROR', async () => {
    const { http } = createFakeHttp({
      failJsonPart: '/x/web-interface/wbi/view?',
    });
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=1',
      outputDir,
      episodeNumber: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('NETWORK_ERROR');
    }
  });

  it('falls back to backup media URLs when the primary mirror fails', async () => {
    const { http, downloadCalls } = createFakeHttp({
      videoUrls: [
        'https://bad.bilivideo.com/bad-video.m4s',
        'https://upos.bilivideo.com/good-video.m4s',
      ],
      failDownloadUrlPart: 'bad.bilivideo.com',
    });
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=1',
      outputDir,
      episodeNumber: 1,
    });
    expect(result).toEqual({ ok: true });
    expect(
      downloadCalls.some((call) => call.url.includes('bad.bilivideo.com')),
    ).toBe(true);
    expect(
      downloadCalls.some((call) => call.url.includes('good-video.m4s')),
    ).toBe(true);
  });

  it('surfaces the last mirror error in the diagnostic when every video candidate fails', async () => {
    const { http } = createFakeHttp({
      videoUrls: [
        'https://bad.bilivideo.com/video-1.m4s',
        'https://bad.bilivideo.com/video-2.m4s',
      ],
      failDownloadUrlPart: 'bad.bilivideo.com',
    });
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=1',
      outputDir,
      episodeNumber: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('NETWORK_ERROR');
      expect(result.error.diagnostic).toBe(
        'video stream download failed: mirror failed',
      );
    }
    expect(JSON.stringify(result)).not.toContain('secret-');
  });

  it('surfaces the last mirror error in the diagnostic when every audio candidate fails', async () => {
    const { http } = createFakeHttp({
      audioUrls: [
        'https://bad.bilivideo.com/audio-1.m4s',
        'https://bad.bilivideo.com/audio-2.m4s',
      ],
      failDownloadUrlPart: 'bad.bilivideo.com',
    });
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=1',
      outputDir,
      episodeNumber: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('NETWORK_ERROR');
      expect(result.error.diagnostic).toBe(
        'audio stream download failed: mirror failed',
      );
    }
    expect(JSON.stringify(result)).not.toContain('secret-');
  });

  it('maps disk exhaustion to DISK_FULL', async () => {
    const { http } = createFakeHttp({ diskFullOnDownload: true });
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=1',
      outputDir,
      episodeNumber: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('DISK_FULL');
    }
  });

  it('maps missing ffmpeg to FFMPEG_MISSING', async () => {
    const { http } = createFakeHttp();
    const client = createClient(http, {
      runFfmpeg: async () => {
        const error = new Error('spawn ffmpeg ENOENT') as NodeJS.ErrnoException;
        error.code = 'ENOENT';
        throw error;
      },
    });
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=1',
      outputDir,
      episodeNumber: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('FFMPEG_MISSING');
    }
  });

  it('succeeds without subtitles when no subtitle track exists', async () => {
    const { http } = createFakeHttp({ subtitles: [] });
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=1',
      outputDir,
      episodeNumber: 1,
    });
    expect(result).toEqual({ ok: true });
    await expect(
      fs.readFile(path.join(outputDir, 'ai-zh.srt'), 'utf8'),
    ).rejects.toThrow();
    expect(await fs.readFile(path.join(outputDir, 'video.mp4'), 'utf8')).toBe(
      'MERGED-MP4',
    );
  });

  it('rejects a player response whose cid differs from the target', async () => {
    const { http } = createFakeHttp({ playerCid: 999 });
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=1',
      outputDir,
      episodeNumber: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('SUBTITLE_MISMATCH');
      expect(result.error.needsUser).toBe(false);
    }
    await expect(
      fs.readFile(path.join(outputDir, 'ai-zh.srt'), 'utf8'),
    ).rejects.toThrow();
    await expect(
      fs.readFile(path.join(outputDir, 'video.nfo'), 'utf8'),
    ).rejects.toThrow();
  });

  it('rejects a player response whose bvid is missing or differs from the target', async () => {
    for (const playerBvid of [null, 'BV1Other000001']) {
      const freshRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bili-mat-'));
      const freshOutput = path.join(freshRoot, 'attempt');
      const { http } = createFakeHttp({ playerBvid });
      const client = createClient(http);
      const result = await client.downloadEpisode({
        source: 'https://www.bilibili.com/video/BV12345678901?p=1',
        outputDir: freshOutput,
        episodeNumber: 1,
      });
      expect(result.ok, `playerBvid=${String(playerBvid)}`).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('SUBTITLE_MISMATCH');
      }
      await expect(
        fs.readFile(path.join(freshOutput, 'ai-zh.srt'), 'utf8'),
      ).rejects.toThrow();
      await expect(
        fs.readFile(path.join(freshOutput, 'video.nfo'), 'utf8'),
      ).rejects.toThrow();
      await fs.rm(freshRoot, { recursive: true, force: true });
    }
  });

  it('rejects a player response whose identity data or cid is missing', async () => {
    for (const options of [
      { playerResponse: { code: 0, data: null } },
      { playerCid: null },
    ]) {
      const freshRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bili-mat-'));
      const freshOutput = path.join(freshRoot, 'attempt');
      const { http } = createFakeHttp(options);
      const client = createClient(http);
      const result = await client.downloadEpisode({
        source: 'https://www.bilibili.com/video/BV12345678901?p=1',
        outputDir: freshOutput,
        episodeNumber: 1,
      });
      expect(result.ok, JSON.stringify(options)).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('SUBTITLE_MISMATCH');
        expect(result.error.needsUser).toBe(false);
      }
      await expect(
        fs.readFile(path.join(freshOutput, 'ai-zh.srt'), 'utf8'),
      ).rejects.toThrow();
      await expect(
        fs.readFile(path.join(freshOutput, 'video.nfo'), 'utf8'),
      ).rejects.toThrow();
      await fs.rm(freshRoot, { recursive: true, force: true });
    }
  });

  it('maps player authentication error codes to CREDENTIALS_REQUIRED', async () => {
    for (const code of [-101, -2, -111]) {
      const { http } = createFakeHttp({ playerCode: code });
      const client = createClient(http);
      const result = await client.downloadEpisode({
        source: 'https://www.bilibili.com/video/BV12345678901?p=1',
        outputDir,
        episodeNumber: 1,
      });
      expect(result.ok, `playerCode=${code}`).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('CREDENTIALS_REQUIRED');
        expect(result.error.needsUser).toBe(true);
      }
    }
  });

  it('surfaces the rejected media host in the diagnostic when no stream URL is allowed', async () => {
    const { http } = createFakeHttp({
      videoUrls: ['https://evil.cdn.example.com/video.m4s'],
      audioUrls: ['https://evil.cdn.example.com/audio.m4s'],
    });
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV1234567891?p=1',
      outputDir,
      episodeNumber: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('DOWNLOAD_FAILED');
      expect(result.error.diagnostic).toBe('no allowed media stream URLs');
    }
    expect(JSON.stringify(result)).not.toContain('secret-');
    await expect(
      fs.readFile(path.join(outputDir, 'video.mp4'), 'utf8'),
    ).rejects.toThrow();
  });

  it('maps other player API error codes and malformed responses to DOWNLOAD_FAILED', async () => {
    for (const options of [
      { playerCode: -404 },
      { playerResponse: 'not-an-object' },
      {
        playerResponse: {
          code: 0,
          data: {
            cid: 111,
            bvid: 'BV12345678901',
            subtitle: [],
          },
        },
      },
    ]) {
      const { http } = createFakeHttp(options);
      const client = createClient(http);
      const result = await client.downloadEpisode({
        source: 'https://www.bilibili.com/video/BV12345678901?p=1',
        outputDir,
        episodeNumber: 1,
      });
      expect(result.ok, JSON.stringify(options)).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('DOWNLOAD_FAILED');
      }
      await expect(
        fs.readFile(path.join(outputDir, 'ai-zh.srt'), 'utf8'),
      ).rejects.toThrow();
    }
  });

  it('maps player API network failure to NETWORK_ERROR', async () => {
    const { http } = createFakeHttp({
      failJsonPart: '/x/player/wbi/v2?',
    });
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=1',
      outputDir,
      episodeNumber: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('NETWORK_ERROR');
    }
    await expect(
      fs.readFile(path.join(outputDir, 'video.nfo'), 'utf8'),
    ).rejects.toThrow();
  });

  it('fails early with DOWNLOAD_FAILED when the view response bvid differs from the target', async () => {
    const { http, jsonCalls } = createFakeHttp({ viewBvid: 'BV1Other000001' });
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=1',
      outputDir,
      episodeNumber: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('DOWNLOAD_FAILED');
    }
    expect(jsonCalls).toHaveLength(1);
    expect(jsonCalls[0]?.url).toContain('/x/web-interface/wbi/view?');
    await expect(
      fs.readFile(path.join(outputDir, 'video.mp4'), 'utf8'),
    ).rejects.toThrow();
  });

  it('accepts a view response without bvid when player identity matches', async () => {
    const { http } = createFakeHttp({ viewBvid: null });
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=1',
      outputDir,
      episodeNumber: 1,
    });
    expect(result).toEqual({ ok: true });
    expect(
      await fs.readFile(path.join(outputDir, 'video.nfo'), 'utf8'),
    ).toContain('BV12345678901');
  });

  it('rejects a subtitle whose last cue ends far before the target duration', async () => {
    const { http } = createFakeHttp({ pageDuration: 1684 });
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=1',
      outputDir,
      episodeNumber: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('SUBTITLE_MISMATCH');
    }
    await expect(
      fs.readFile(path.join(outputDir, 'ai-zh.srt'), 'utf8'),
    ).rejects.toThrow();
    await expect(
      fs.readFile(path.join(outputDir, 'video.nfo'), 'utf8'),
    ).rejects.toThrow();
  });

  it('rejects a subtitle whose last cue ends more than 60 seconds after the target duration', async () => {
    const { http } = createFakeHttp({
      pageDuration: 60,
      subtitleBodies: {
        'https://aisubtitle.hdslb.com/zh.json': {
          body: [{ from: 0, to: 200, content: '过长字幕' }],
        },
      },
    });
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=1',
      outputDir,
      episodeNumber: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('SUBTITLE_MISMATCH');
    }
    await expect(
      fs.readFile(path.join(outputDir, 'ai-zh.srt'), 'utf8'),
    ).rejects.toThrow();
    await expect(
      fs.readFile(path.join(outputDir, 'video.nfo'), 'utf8'),
    ).rejects.toThrow();
  });

  it('validates every subtitle track before writing any SRT or NFO', async () => {
    const { http } = createFakeHttp({
      subtitles: [
        {
          lan: 'ai-zh',
          type: 1,
          subtitle_url: '//aisubtitle.hdslb.com/zh.json',
        },
        {
          lan: 'en',
          type: 0,
          subtitle_url: '//aisubtitle.hdslb.com/en.json',
        },
      ],
      subtitleBodies: {
        'https://aisubtitle.hdslb.com/en.json': { body: [] },
      },
    });
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=1',
      outputDir,
      episodeNumber: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('SUBTITLE_MISMATCH');
    }
    await expect(
      fs.readFile(path.join(outputDir, 'ai-zh.srt'), 'utf8'),
    ).rejects.toThrow();
    await expect(
      fs.readFile(path.join(outputDir, 'human-en.srt'), 'utf8'),
    ).rejects.toThrow();
    await expect(
      fs.readFile(path.join(outputDir, 'video.nfo'), 'utf8'),
    ).rejects.toThrow();
  });

  it('maps malformed or empty subtitle bodies to SUBTITLE_MISMATCH without writing files', async () => {
    const bodies: unknown[] = [
      'not-an-object',
      { body: 'not-an-array' },
      { body: [] },
      { body: [{ from: 5, to: 1, content: '非法时间轴' }] },
    ];
    for (const [index, body] of bodies.entries()) {
      const freshRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bili-mat-'));
      const freshOutput = path.join(freshRoot, 'attempt');
      const { http } = createFakeHttp({
        subtitleBodies: { 'https://aisubtitle.hdslb.com/zh.json': body },
      });
      const client = createClient(http);
      const result = await client.downloadEpisode({
        source: 'https://www.bilibili.com/video/BV12345678901?p=1',
        outputDir: freshOutput,
        episodeNumber: 1,
      });
      expect(result.ok, `body[${String(index)}]`).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('SUBTITLE_MISMATCH');
      }
      await expect(
        fs.readFile(path.join(freshOutput, 'ai-zh.srt'), 'utf8'),
      ).rejects.toThrow();
      await expect(
        fs.readFile(path.join(freshOutput, 'video.nfo'), 'utf8'),
      ).rejects.toThrow();
      await fs.rm(freshRoot, { recursive: true, force: true });
    }
  });

  it('maps invalid subtitle track names or URLs to DOWNLOAD_FAILED without writing files', async () => {
    const tracks: Array<Array<Record<string, unknown>>> = [
      [
        {
          lan: 'ai-zh',
          type: 1,
          subtitle_url: 'http://aisubtitle.hdslb.com/zh.json',
        },
      ],
      [
        {
          lan: '!!!',
          type: 1,
          subtitle_url: '//aisubtitle.hdslb.com/zh.json',
        },
      ],
    ];
    for (const [index, subtitles] of tracks.entries()) {
      const freshRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bili-mat-'));
      const freshOutput = path.join(freshRoot, 'attempt');
      const { http } = createFakeHttp({ subtitles });
      const client = createClient(http);
      const result = await client.downloadEpisode({
        source: 'https://www.bilibili.com/video/BV12345678901?p=1',
        outputDir: freshOutput,
        episodeNumber: 1,
      });
      expect(result.ok, `tracks[${String(index)}]`).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('DOWNLOAD_FAILED');
      }
      await expect(
        fs.readFile(path.join(freshOutput, 'ai-zh.srt'), 'utf8'),
      ).rejects.toThrow();
      await expect(
        fs.readFile(path.join(freshOutput, 'video.nfo'), 'utf8'),
      ).rejects.toThrow();
      await fs.rm(freshRoot, { recursive: true, force: true });
    }
  });

  it('maps subtitle CDN network failure to NETWORK_ERROR without writing NFO', async () => {
    const { http } = createFakeHttp({
      failJsonPart: 'aisubtitle.hdslb.com',
    });
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=1',
      outputDir,
      episodeNumber: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('NETWORK_ERROR');
    }
    await expect(
      fs.readFile(path.join(outputDir, 'ai-zh.srt'), 'utf8'),
    ).rejects.toThrow();
    await expect(
      fs.readFile(path.join(outputDir, 'video.nfo'), 'utf8'),
    ).rejects.toThrow();
  });

  it('succeeds without subtitle files when the player subtitle field is null or absent', async () => {
    for (const subtitle of [null, undefined]) {
      const freshRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bili-mat-'));
      const freshOutput = path.join(freshRoot, 'attempt');
      const { http } = createFakeHttp({
        playerResponse: {
          code: 0,
          data: { cid: 111, bvid: 'BV12345678901', subtitle },
        },
      });
      const client = createClient(http);
      const result = await client.downloadEpisode({
        source: 'https://www.bilibili.com/video/BV12345678901?p=1',
        outputDir: freshOutput,
        episodeNumber: 1,
      });
      expect(result, `subtitle=${String(subtitle)}`).toEqual({ ok: true });
      await expect(
        fs.readFile(path.join(freshOutput, 'ai-zh.srt'), 'utf8'),
      ).rejects.toThrow();
      expect(
        await fs.readFile(path.join(freshOutput, 'video.mp4'), 'utf8'),
      ).toBe('MERGED-MP4');
      expect(
        await fs.readFile(path.join(freshOutput, 'video.nfo'), 'utf8'),
      ).toContain('BV12345678901');
      await fs.rm(freshRoot, { recursive: true, force: true });
    }
  });

  it('writes a valid subtitle for a 60 second target and an NFO', async () => {
    const { http } = createFakeHttp({
      pageDuration: 60,
      subtitleBodies: {
        'https://aisubtitle.hdslb.com/zh.json': {
          body: [
            { from: 0, to: 30, content: '前半段字幕' },
            { from: 31, to: 55.25, content: '后半段字幕' },
          ],
        },
      },
    });
    const client = createClient(http);
    const result = await client.downloadEpisode({
      source: 'https://www.bilibili.com/video/BV12345678901?p=1',
      outputDir,
      episodeNumber: 1,
    });
    expect(result).toEqual({ ok: true });
    const srt = await fs.readFile(path.join(outputDir, 'ai-zh.srt'), 'utf8');
    expect(srt).toContain('00:00:31,000 --> 00:00:55,250');
    expect(
      await fs.readFile(path.join(outputDir, 'video.nfo'), 'utf8'),
    ).toContain('BV12345678901');
  });
});
