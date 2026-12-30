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

  // Regression: Bilibili migrated media streams to mcdn.bilivideo.cn and
  // edge.mountaintoys.cn. The old suffix list rejected every returned URL,
  // so the material stage failed immediately with "no allowed media stream
  // URLs" before any download started.
  it('accepts the CDN hosts Bilibili currently returns for playurl', () => {
    expect(
      isAllowedMediaUrl(
        'https://xy211x103x115x201xy.mcdn.bilivideo.cn/playurl.m4s',
      ),
    ).toBe(true);
    expect(
      isAllowedMediaUrl('https://uoo3080b.edge.mountaintoys.cn/playurl.m4s'),
    ).toBe(true);
    // Suffix matching is the existing policy (same as .hdslb.com), so any
    // subdomain of an allowed CDN host is accepted; a non-CDN host is not.
    expect(isAllowedMediaUrl('https://cdn.evil.com/x.m4s')).toBe(false);
  });
});
