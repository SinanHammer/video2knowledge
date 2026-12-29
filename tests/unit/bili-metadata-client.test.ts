import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BiliMetadataClient,
  type BiliMetadataHttp,
} from '../../src/external/bili-metadata-client.js';

const PUBDATE = Date.UTC(2026, 11, 1, 0, 0, 0) / 1000;

function validView(dataOverrides: Record<string, unknown> = {}): unknown {
  return {
    code: 0,
    data: {
      bvid: 'BV1KSKwzJEEV',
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
      pages: [{ page: 1, cid: 30000000001, part: '正片', duration: 120 }],
      ...dataOverrides,
    },
  };
}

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
          body: options.view ?? validView(),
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
        pages: [{ episodeNumber: 1, title: '正片', durationSeconds: 120 }],
        collection: null,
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
      view: validView({
        tid_v2: 999999,
        tname: '不应使用',
        tname_v2: '不应使用',
        title: '未知分区',
        desc: '',
        pubdate: 0,
        duration: 0,
        owner: {},
        stat: { view: 1.5, like: -1, danmaku: '3' },
        pages: [{ page: 1, cid: 111, part: '正片', duration: 60 }],
      }),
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
        pages: [{ episodeNumber: 1, title: '正片', durationSeconds: 60 }],
      },
    });

    const missing = createHttp({
      view: validView({ title: '缺少分区', tid: 1, tid_v2: undefined }),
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

  it('returns ordered parts, trims part titles with video title fallback and ignores ugc_season', async () => {
    const { http, calls } = createHttp({
      view: validView({
        title: '  多 P 视频  ',
        duration: 600,
        pages: [
          { page: 3, cid: 333, part: '   ', duration: 300 },
          { page: 1, cid: 111, part: ' 第一讲 ', duration: 100 },
          { page: 2, cid: 222, part: 123, duration: null },
        ],
        ugc_season: {
          episodes: [
            {
              bvid: 'BV1Other000001',
              page: 9,
              cid: 999,
              part: '合集分 P',
              duration: 10,
            },
          ],
        },
      }),
    });
    const client = new BiliMetadataClient({ http });
    const result = await client.fetchVideoMetadata('BV1KSKwzJEEV');

    expect(result).toMatchObject({
      ok: true,
      metadata: {
        title: '多 P 视频',
        pages: [
          { episodeNumber: 1, title: '第一讲', durationSeconds: 100 },
          { episodeNumber: 2, title: '  多 P 视频  ', durationSeconds: 600 },
          { episodeNumber: 3, title: '  多 P 视频  ', durationSeconds: 300 },
        ],
        collection: null,
      },
    });
    if (!result.ok) {
      return;
    }
    expect(result.metadata.pages.map((page) => page.episodeNumber)).toEqual([
      1, 2, 3,
    ]);
    expect(calls).toHaveLength(2);
  });

  it('normalizes ugc_season into the metadata collection and degrades malformed seasons', async () => {
    const { http, calls } = createHttp({
      view: validView({
        ugc_season: {
          id: 77,
          title: ' 连载合集 ',
          sections: [
            {
              title: '第一季',
              episodes: [
                {
                  bvid: 'BV1CQt365EzW',
                  title: ' 第一集 ',
                  page: { page: 1, duration: 100 },
                  arc: { title: '第一集', duration: 100 },
                },
                {
                  bvid: 'BV1kybV6DE47',
                  title: '第二集',
                  page: { page: 2, duration: 200 },
                  arc: { title: '第二集', duration: 200 },
                },
              ],
            },
          ],
        },
      }),
    });
    const result = await new BiliMetadataClient({ http }).fetchVideoMetadata(
      'BV1KSKwzJEEV',
    );
    expect(result).toMatchObject({
      ok: true,
      metadata: {
        collection: {
          id: 77,
          title: '连载合集',
          sections: [
            {
              title: '第一季',
              episodes: [
                {
                  bvid: 'BV1CQt365EzW',
                  page: 1,
                  title: '第一集',
                  durationSeconds: 100,
                },
                {
                  bvid: 'BV1kybV6DE47',
                  page: 2,
                  title: '第二集',
                  durationSeconds: 200,
                },
              ],
            },
          ],
        },
      },
    });
    expect(calls).toHaveLength(2);

    const malformed = createHttp({
      view: validView({
        ugc_season: { id: 'bad', title: '合集', sections: 'nope' },
      }),
    });
    const degraded = await new BiliMetadataClient({
      http: malformed.http,
    }).fetchVideoMetadata('BV1KSKwzJEEV');
    expect(degraded).toMatchObject({
      ok: true,
      metadata: {
        pages: [{ episodeNumber: 1, title: '正片', durationSeconds: 120 }],
        collection: null,
      },
    });
  });

  it.each([
    ['mismatched bvid', { bvid: 'BV1Other000001' }],
    ['missing pages', { pages: undefined }],
    ['non-array pages', { pages: 'not-array' }],
    ['empty pages', { pages: [] }],
    ['non-object page entry', { pages: ['bad'] }],
    [
      'duplicate page number',
      {
        pages: [
          { page: 1, cid: 111, duration: 10 },
          { page: 1, cid: 222, duration: 20 },
        ],
      },
    ],
    ['zero page number', { pages: [{ page: 0, cid: 111, duration: 10 }] }],
    ['string cid', { pages: [{ page: 1, cid: '111', duration: 10 }] }],
    ['zero cid', { pages: [{ page: 1, cid: 0, duration: 10 }] }],
    [
      'zero page duration with zero fallback',
      {
        duration: 0,
        pages: [{ page: 1, cid: 111, duration: 0 }],
      },
    ],
    ['blank title', { title: '   ' }],
  ])(
    'returns METADATA_FETCH_FAILED for invalid view payload: %s',
    async (_label, dataOverrides) => {
      const { http, calls } = createHttp({
        view: validView(dataOverrides),
      });
      const result = await new BiliMetadataClient({
        http,
      }).fetchVideoMetadata('BV1KSKwzJEEV');

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'METADATA_FETCH_FAILED' },
      });
      expect(calls).toHaveLength(1);
    },
  );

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
