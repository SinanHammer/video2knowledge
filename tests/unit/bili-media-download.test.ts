import { describe, expect, it } from 'vitest';
import { isAllowedMediaUrl } from '../../src/external/bili-media-download.js';

describe('bili media download URL policy', () => {
  it('accepts HTTPS Bilibili media hosts only', () => {
    expect(
      isAllowedMediaUrl('https://cn-jsnj-fx-02-02.bilivideo.com/a.m4s'),
    ).toBe(true);
    expect(isAllowedMediaUrl('https://aisubtitle.hdslb.com/a.json')).toBe(true);
    expect(
      isAllowedMediaUrl('http://cn-jsnj-fx-02-02.bilivideo.com/a.m4s'),
    ).toBe(false);
    expect(isAllowedMediaUrl('https://example.com/a.m4s')).toBe(false);
    expect(isAllowedMediaUrl('not a url')).toBe(false);
  });
});
