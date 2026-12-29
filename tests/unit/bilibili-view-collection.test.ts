import { describe, expect, it } from 'vitest';
import { parseBilibiliViewCollection } from '../../src/external/bilibili-view-collection.js';

const BVID = 'BV1KSKwzJEEV';

function viewWithSeason(season: unknown): unknown {
  return {
    code: 0,
    data: {
      bvid: BVID,
      title: '目标视频',
      pages: [{ page: 1, cid: 111, part: '正片', duration: 120 }],
      ugc_season: season,
    },
  };
}

function validSeason(): Record<string, unknown> {
  return {
    id: 123,
    title: '  连载合集  ',
    sections: [
      {
        title: ' 第一季 ',
        episodes: [
          {
            bvid: 'BV1CQt365EzW',
            title: ' 第一集 ',
            page: { page: 1, part: '第一集', duration: 100 },
            arc: { title: '第一集', duration: 100 },
          },
          {
            bvid: 'BV1kybV6DE47',
            title: '',
            page: { page: 2, part: '', duration: 0 },
            arc: { title: ' 回退标题 ', duration: 200 },
          },
        ],
      },
      {
        title: '第二季',
        episodes: [
          {
            bvid: 'BV1pb8o6yE8f',
            title: '第三集',
            arc: { title: '第三集', duration: 300 },
          },
        ],
      },
    ],
  };
}

describe('parseBilibiliViewCollection', () => {
  it('normalizes a multi-section collection in response order', () => {
    expect(
      parseBilibiliViewCollection(viewWithSeason(validSeason()), BVID),
    ).toEqual({
      id: 123,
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
              title: '回退标题',
              durationSeconds: 200,
            },
          ],
        },
        {
          title: '第二季',
          episodes: [
            {
              bvid: 'BV1pb8o6yE8f',
              page: 1,
              title: '第三集',
              durationSeconds: 300,
            },
          ],
        },
      ],
    });
  });

  it.each([
    ['missing season', undefined],
    ['null season', null],
    ['non-object season', 'bad'],
    ['missing id', { ...validSeason(), id: undefined }],
    ['zero id', { ...validSeason(), id: 0 }],
    ['non-integer id', { ...validSeason(), id: 1.5 }],
    ['blank title', { ...validSeason(), title: '   ' }],
    ['non-array sections', { ...validSeason(), sections: 'bad' }],
    ['empty sections', { ...validSeason(), sections: [] }],
  ])('returns null for %s', (_label, season) => {
    expect(
      parseBilibiliViewCollection(viewWithSeason(season), BVID),
    ).toBeNull();
  });

  it('returns null when response fails the base view validation', () => {
    expect(
      parseBilibiliViewCollection(
        { code: -404, data: { bvid: BVID, ugc_season: validSeason() } },
        BVID,
      ),
    ).toBeNull();
    expect(
      parseBilibiliViewCollection(viewWithSeason(validSeason()), 'BV1Other'),
    ).toBeNull();
    expect(parseBilibiliViewCollection(null, BVID)).toBeNull();
  });

  it('skips malformed sections and episodes instead of failing', () => {
    const season = {
      id: 1,
      title: '合集',
      sections: [
        null,
        {
          title: '  ',
          episodes: [
            { bvid: 'BV1Valid00001', title: 'x', arc: { duration: 1 } },
          ],
        },
        { title: '空分区', episodes: [] },
        {
          title: '有效分区',
          episodes: [
            { bvid: 'bad', title: '坏 BV', arc: { duration: 10 } },
            {
              bvid: 'BV1Valid00002',
              title: '   ',
              arc: { title: '  ' },
              duration: 10,
            },
            { bvid: 'BV1Valid00003', title: '无时长', page: { page: 1 } },
            {
              bvid: 'BV1Valid00004',
              title: '坏时长',
              page: { page: 1, duration: -1 },
              arc: { duration: 0 },
            },
            'not-an-object',
            {
              bvid: 'BV1Valid00005',
              title: '有效',
              page: { page: 3, duration: 50 },
            },
          ],
        },
      ],
    };
    expect(parseBilibiliViewCollection(viewWithSeason(season), BVID)).toEqual({
      id: 1,
      title: '合集',
      sections: [
        {
          title: '有效分区',
          episodes: [
            {
              bvid: 'BV1Valid00005',
              page: 3,
              title: '有效',
              durationSeconds: 50,
            },
          ],
        },
      ],
    });
  });

  it('returns null when no section has a valid episode', () => {
    const season = {
      id: 1,
      title: '合集',
      sections: [{ title: '分区', episodes: [{ bvid: 'bad' }] }],
    };
    expect(
      parseBilibiliViewCollection(viewWithSeason(season), BVID),
    ).toBeNull();
  });

  it.each([
    ['page zero', { page: 0, duration: 10 }],
    ['negative page', { page: -1, duration: 10 }],
    ['fractional page', { page: 1.5, duration: 10 }],
    ['string page', { page: '2', duration: 10 }],
    ['unsafe page', { page: Number.MAX_SAFE_INTEGER + 1, duration: 10 }],
    ['non-object page', 2],
  ])(
    'skips an episode with present but malformed page (%s)',
    (_label, page) => {
      const season = {
        id: 1,
        title: '合集',
        sections: [
          {
            title: '分区',
            episodes: [
              {
                bvid: 'BV1Valid00001',
                title: '坏 page',
                page,
                arc: { duration: 10 },
              },
              {
                bvid: 'BV1Valid00002',
                title: '好 page',
                page: { page: 2, duration: 20 },
              },
            ],
          },
        ],
      };
      const result = parseBilibiliViewCollection(viewWithSeason(season), BVID);
      expect(result?.sections[0]?.episodes).toEqual([
        {
          bvid: 'BV1Valid00002',
          page: 2,
          title: '好 page',
          durationSeconds: 20,
        },
      ]);
    },
  );

  it('defaults missing or null page fields to P1 without coercing malformed values', () => {
    const season = {
      id: 1,
      title: '合集',
      sections: [
        {
          title: '分区',
          episodes: [
            { bvid: 'BV1Valid00001', title: '缺 page', arc: { duration: 10 } },
            {
              bvid: 'BV1Valid00002',
              title: 'null page',
              page: null,
              arc: { duration: 10 },
            },
            {
              bvid: 'BV1Valid00003',
              title: '缺 page.page',
              page: { duration: 10 },
            },
            {
              bvid: 'BV1Valid00004',
              title: 'null page.page',
              page: { page: null, duration: 10 },
            },
          ],
        },
      ],
    };
    const result = parseBilibiliViewCollection(viewWithSeason(season), BVID);
    expect(
      result?.sections[0]?.episodes.map((episode) => [
        episode.bvid,
        episode.page,
      ]),
    ).toEqual([
      ['BV1Valid00001', 1],
      ['BV1Valid00002', 1],
      ['BV1Valid00003', 1],
      ['BV1Valid00004', 1],
    ]);
  });
});
