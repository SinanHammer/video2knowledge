import { describe, expect, it } from 'vitest';
import {
  analyzeVideoInput,
  canonicalizeVideoInput,
} from '../../src/pipeline/canonical-url.js';

describe('canonicalizeVideoInput', () => {
  it('normalizes a BV identifier to episode one', () => {
    expect(canonicalizeVideoInput('BV12345678901')).toEqual({
      ok: true,
      value: {
        canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=1',
        bvid: 'BV12345678901',
        episodeNumber: 1,
      },
    });
  });

  it.each([
    ['https://www.bilibili.com/video/BV12345678901', 1],
    ['https://bilibili.com/video/BV12345678901/', 1],
    ['https://m.bilibili.com/video/BV12345678901?p=3', 3],
    ['https://www.bilibili.com/video/BV12345678901?spm=abc&p=2#section', 2],
  ])('preserves episode %s from %s', (input, episodeNumber) => {
    const result = canonicalizeVideoInput(input);
    expect(result).toEqual({
      ok: true,
      value: {
        canonicalUrl: `https://www.bilibili.com/video/BV12345678901?p=${episodeNumber}`,
        bvid: 'BV12345678901',
        episodeNumber,
      },
    });
  });

  it('lowercases the scheme and host but preserves the BV identifier', () => {
    const result = canonicalizeVideoInput(
      'HTTPS://WWW.BILIBILI.COM/Video/BV1234567890a?p=2',
    );

    expect(result).toEqual({
      ok: true,
      value: {
        canonicalUrl: 'https://www.bilibili.com/video/BV1234567890a?p=2',
        bvid: 'BV1234567890a',
        episodeNumber: 2,
      },
    });
  });

  it.each([
    ['', 'EMPTY_INPUT'],
    ['   ', 'EMPTY_INPUT'],
    ['BV!', 'INVALID_BVID'],
    ['av123456', 'INVALID_BVID'],
    ['https://example.com/video/BV12345678901', 'UNSUPPORTED_HOST'],
    ['http://www.bilibili.com/video/BV12345678901', 'UNSUPPORTED_HOST'],
    ['https://www.bilibili.com/video/bv12345678901', 'UNSUPPORTED_URL_PATH'],
    ['https://www.bilibili.com/bangumi/play/123', 'UNSUPPORTED_URL_PATH'],
    ['https://b23.tv/abc', 'UNSUPPORTED_SHORT_LINK'],
    ['https://www.bilibili.com/video/BV12345678901?p=0', 'INVALID_EPISODE'],
    ['https://www.bilibili.com/video/BV12345678901?p=abc', 'INVALID_EPISODE'],
    ['https://www.bilibili.com/video/BV12345678901?p=1&p=2', 'INVALID_EPISODE'],
  ])('rejects invalid input %s with %s', (input, code) => {
    const result = canonicalizeVideoInput(input);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe(code);
      expect(result.message).toBeTruthy();
    }
  });
});

describe('analyzeVideoInput', () => {
  it.each([
    ['BV12345678901', 'BV12345678901', 1, false],
    [
      'https://www.bilibili.com/video/BV12345678901',
      'BV12345678901',
      1,
      false,
    ],
    [
      'https://m.bilibili.com/video/BV12345678901/?spm=abc',
      'BV12345678901',
      1,
      false,
    ],
    [
      'https://www.bilibili.com/video/BV12345678901?p=3',
      'BV12345678901',
      3,
      true,
    ],
    [
      'https://www.bilibili.com/video/BV12345678901?p=1',
      'BV12345678901',
      1,
      true,
    ],
  ])('analyzes %s as explicit=%s', (input, bvid, episodeNumber, explicit) => {
    expect(analyzeVideoInput(input)).toEqual({
      ok: true,
      bvid,
      episodeNumber,
      episodeSpecified: explicit,
    });
  });

  it.each([
    ['', 'EMPTY_INPUT'],
    ['BV!', 'INVALID_BVID'],
    ['https://example.com/video/BV12345678901', 'UNSUPPORTED_HOST'],
    ['https://www.bilibili.com/video/BV12345678901?p=0', 'INVALID_EPISODE'],
    ['https://www.bilibili.com/video/BV12345678901?p=1&p=2', 'INVALID_EPISODE'],
    ['https://b23.tv/abc', 'UNSUPPORTED_SHORT_LINK'],
  ])('rejects invalid input %s with %s', (input, code) => {
    const result = analyzeVideoInput(input);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe(code);
      expect(result.message).toBeTruthy();
    }
  });
});
