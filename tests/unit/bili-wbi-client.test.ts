import { describe, expect, it } from 'vitest';
import {
  BILI_NAV_URL,
  encodeWbiParams,
  fetchWbiKeys,
  parseWbiKeys,
} from '../../src/external/bili-wbi-client.js';
import type { BiliLoginRequestOptions } from '../../src/external/bili-login-client.js';

describe('bili WBI client', () => {
  it('requests nav and extracts img/sub keys from wbi_img URLs', async () => {
    const calls: Array<{ url: string; options: BiliLoginRequestOptions }> = [];
    const result = await fetchWbiKeys({
      request: async (url, options) => {
        calls.push({ url, options });
        return {
          status: 200,
          body: {
            code: -101,
            message: '账号未登录',
            data: {
              isLogin: false,
              wbi_img: {
                img_url:
                  'https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png',
                sub_url:
                  'https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png',
              },
            },
          },
        };
      },
    });
    expect(result).toEqual({
      imgKey: '7cd084941338484aae1ad9425b84077c',
      subKey: '4932caff0ff746eab6f01bf08b70ac45',
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(BILI_NAV_URL);
    expect(calls[0]?.options.skipBilibiliCodeCheck).toBe(true);
    expect(calls[0]?.options.headers).toMatchObject({
      'User-Agent': expect.stringMatching(/Mozilla\/5\.0/),
      Referer: 'https://www.bilibili.com/',
    });
  });

  it('encodes WBI-signed query parameters matching the Bilibili algorithm', () => {
    const query = encodeWbiParams(
      {
        bvid: 'BV14TUozyEh8',
        cid: 44626283686,
        qn: 80,
        fnver: 0,
        fnval: 4048,
        fourk: 1,
      },
      {
        imgKey: '7cd084941338484aae1ad9425b84077c',
        subKey: '4932caff0ff746eab6f01bf08b70ac45',
      },
      1700000000,
    );
    expect(query).toBe(
      'bvid=BV14TUozyEh8&cid=44626283686&fnval=4048&fnver=0&fourk=1&qn=80&wts=1700000000&w_rid=beb48792f7c0f0a3551fac49908fc0af',
    );
  });

  it('returns null when the nav payload lacks WBI image URLs', () => {
    expect(parseWbiKeys(null)).toBeNull();
    expect(parseWbiKeys({ code: -101, data: {} })).toBeNull();
    expect(
      parseWbiKeys({
        data: { wbi_img: { img_url: 'not-a-url', sub_url: '' } },
      }),
    ).toBeNull();
  });
});
