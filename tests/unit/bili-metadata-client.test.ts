import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BiliMetadataClient,
  type BiliMetadataHttp,
} from '../../src/external/bili-metadata-client.js';

const PUBDATE = Date.UTC(2026, 11, 1, 0, 0, 0) / 1000;

interface HttpCall {
  url: string;
  headers: Record<string, string>;
}

function createHttp(
  options: {
    view?: unknown;
    tags?: unknown;
    viewStatus?: number;
    tagsStatus?: number;
    failView?: boolean;
    failTags?: boolean;
  } = {},
): { http: BiliMetadataHttp; calls: HttpCall[] } {
  const calls: HttpCall[] = [];
  const http: BiliMetadataHttp = {
    getJson: async (url, requestOptions) => {
      calls.push({ url, headers: requestOptions.headers });
      if (url.includes('/x/web-interface/view')) {
        if (options.failView) {
          throw new Error('network down');
        }
        return {
          status: options.viewStatus ?? 200,
          body: options.view ?? {
            code: 0,
            data: {
              tid: 230,
              tid_v2: 2096,
              tname: '',
              tname_v2: '',
              title: '测试视频',
              desc: '这是简介',
              pubdate: PUBDATE,
              duration: 120,
              owner: { name: '测试UP' },
              stat: { view: 100, like: 10, danmaku: 5 },
            },
          },
        };
      }
      if (url.includes('/x/tag/archive/tags')) {
        if (options.failTags) {
          throw new Error('network down');
        }
        return {
          status: options.tagsStatus ?? 200,
          body: options.tags ?? {
            code: 0,
            data: [
              { tag_name: ' 科技猎手 ' },
              { tag_name: '人工智能' },
              { tag_name: '科技猎手' },
              { tag_name: '' },
              { tag_name: '   ' },
              { tag_name: 123 },
            ],
          },
        };
      }
      throw new Error(`unexpected URL: ${url}`);
    },
  };
  return { http, calls };
}

describe('bili metadata client', () => {
  it('fetches view and archive tags anonymously and normalizes the payload', async () => {
    const { http, calls } = createHttp();
    const client = new BiliMetadataClient({ http });

    const result = await client.fetchVideoMetadata('BV1KSKwzJEEV');

    expect(result).toEqual({
      ok: true,
      metadata: {
        title: '测试视频',
        tid: 230,
        tidV2: 2096,
        mainCategory: '人工智能',
        subCategory: 'AI学习',
        tags: ['科技猎手', '人工智能'],
        uploader: '测试UP',
        publishedAt: '2026-12-01T00:00:00.000Z',
        durationSeconds: 120,
        stats: { views: 100, likes: 10, danmaku: 5 },
        description: '这是简介',
      },
    });
    expect(calls.map((call) => call.url)).toEqual([
      'https://api.bilibili.com/x/web-interface/view?bvid=BV1KSKwzJEEV',
      'https://api.bilibili.com/x/tag/archive/tags?bvid=BV1KSKwzJEEV',
    ]);
    for (const call of calls) {
      expect(call.headers.Referer).toBe('https://www.bilibili.com/');
      expect(call.headers.Accept).toBe('application/json');
      expect((call.headers['User-Agent'] ?? '').length).toBeGreaterThan(0);
      expect(
        Object.keys(call.headers).some((key) => key.toLowerCase() === 'cookie'),
      ).toBe(false);
    }
  });

  it('ignores empty tname fields and degrades unknown or missing tid_v2 to uncategorized', async () => {
    const { http } = createHttp({
      view: {
        code: 0,
        data: {
          tid: 230,
          tid_v2: 999999,
          tname: '不应使用',
          tname_v2: '不应使用',
          title: '未知分区',
          desc: '',
          pubdate: 0,
          duration: 0,
          owner: {},
          stat: { view: 1.5, like: -1, danmaku: '3' },
        },
      },
    });
    const client = new BiliMetadataClient({ http });
    const result = await client.fetchVideoMetadata('BV1KSKwzJEEV');

    expect(result).toMatchObject({
      ok: true,
      metadata: {
        tid: 230,
        tidV2: 999999,
        mainCategory: '未分类',
        subCategory: null,
        uploader: null,
        publishedAt: null,
        durationSeconds: 0,
        stats: null,
        description: null,
      },
    });

    const missing = createHttp({
      view: {
        code: 0,
        data: { title: '缺少分区', tid: 1 },
      },
    });
    const missingResult = await new BiliMetadataClient({
      http: missing.http,
    }).fetchVideoMetadata('BV1KSKwzJEEV');
    expect(missingResult).toMatchObject({
      ok: true,
      metadata: {
        tidV2: null,
        mainCategory: '未分类',
        subCategory: null,
      },
    });
  });

  it.each([
    ['view non-zero code', { view: { code: -404, data: null } }],
    ['view missing data', { view: { code: 0, data: null } }],
    [
      'view non-2xx status',
      { viewStatus: 500, view: { code: 0, data: { title: 'x' } } },
    ],
    ['tags non-zero code', { tags: { code: 1, data: [] } }],
    ['tags non-array data', { tags: { code: 0, data: null } }],
    ['tags non-2xx status', { tagsStatus: 503, tags: { code: 0, data: [] } }],
    ['view network failure', { failView: true }],
    ['tags network failure', { failTags: true }],
  ])('returns METADATA_FETCH_FAILED for %s', async (_label, options) => {
    const { http } = createHttp(options);
    const result = await new BiliMetadataClient({
      http,
    }).fetchVideoMetadata('BV1KSKwzJEEV');

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'METADATA_FETCH_FAILED' },
    });
  });

  it('keeps the client source free of cookie access and auth headers', async () => {
    const source = await readFile(
      path.resolve(process.cwd(), 'src/external/bili-metadata-client.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/cookie/i);
    expect(source).not.toMatch(/SESSDATA|bili_jct|DedeUserID/);
  });
});
