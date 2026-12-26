import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BiliMaterialClient,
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
  playCode?: number;
  episodeNumber?: number;
  videoUrls?: string[];
  audioUrls?: string[];
  subtitles?: Array<Record<string, unknown>>;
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
        return json({
          code: options.viewCode ?? 0,
          data: {
            title: '测试视频',
            owner: { name: '测试UP' },
            duration: 100,
            pages: [
              { page: 1, cid: 111, part: '第一集', duration: 60 },
              { page: 2, cid: 222, part: '第二集', duration: 40 },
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
      if (url.includes('/x/player/v2?')) {
        return json({
          code: 0,
          data: {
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
});
