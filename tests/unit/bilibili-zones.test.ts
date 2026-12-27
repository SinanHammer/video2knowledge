import { describe, expect, it } from 'vitest';
import {
  BILIBILI_ZONES,
  resolveBilibiliZone,
} from '../../src/shared/bilibili-zones.js';

describe('bilibili tid_v2 zone map', () => {
  it('bundles the 236-entry snapshot with unique numeric tids', () => {
    expect(BILIBILI_ZONES).toHaveLength(236);
    const tids = BILIBILI_ZONES.map((zone) => zone.tidV2);
    expect(new Set(tids).size).toBe(236);
    expect(tids.every((tid) => Number.isInteger(tid) && tid > 0)).toBe(true);
  });

  it('resolves known sample tids to main and sub categories', () => {
    expect(resolveBilibiliZone(2094)).toEqual({
      mainCategory: '知识',
      subCategory: '科学科普',
    });
    expect(resolveBilibiliZone(2096)).toEqual({
      mainCategory: '人工智能',
      subCategory: 'AI学习',
    });
    expect(resolveBilibiliZone(2024)).toEqual({
      mainCategory: '音乐',
      subCategory: '电台·歌单',
    });
    expect(resolveBilibiliZone(2017)).toEqual({
      mainCategory: '音乐',
      subCategory: 'MV',
    });
  });

  it('degrades missing, unknown and non-integer tids to uncategorized', () => {
    for (const value of [null, 0, -1, 999999, 2094.5, Number.NaN]) {
      expect(resolveBilibiliZone(value), String(value)).toEqual({
        mainCategory: '未分类',
        subCategory: null,
      });
    }
  });
});
