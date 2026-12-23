import { describe, expect, it } from 'vitest';
import {
  normalizeBrowserHostname,
  parseHttpsUrl,
  sanitizeRejectedUrl,
} from '../../src/shared/browser-schema.js';

describe('browser policy', () => {
  it.each([
    'http://example.com',
    'file:///C:/secret.txt',
    'javascript:alert(1)',
    'data:text/html,hi',
  ])('parseHttpsUrl rejects unsupported scheme %s', (input) => {
    const result = parseHttpsUrl(input);
    expect(result).toEqual({
      ok: false,
      code: 'UNSUPPORTED_SCHEME',
      message: expect.any(String),
    });
  });

  it.each(['', 'not a url', 'https://', 'https://user:pass@example.com'])(
    'parseHttpsUrl rejects invalid or credentialed input %j',
    (input) => {
      const result = parseHttpsUrl(input);
      expect(result).toEqual({
        ok: false,
        code: 'INVALID_URL',
        message: expect.any(String),
      });
    },
  );

  it('parseHttpsUrl accepts a valid HTTPS URL and returns its hostname and partition key', () => {
    const result = parseHttpsUrl('https://Chat.DeepSeek.com/path?q=1#frag');
    expect(result).toEqual({
      ok: true,
      url: 'https://chat.deepseek.com/path?q=1#frag',
      hostname: 'chat.deepseek.com',
      partitionKey: 'persist:v1:chat.deepseek.com',
    });
  });

  it('normalizeBrowserHostname lowercases and strips a trailing dot', () => {
    expect(normalizeBrowserHostname('  Example.COM. ')).toEqual({
      ok: true,
      hostname: 'example.com',
    });
  });

  it.each([
    '',
    'example.com:443',
    'user@example.com',
    'bad host',
    '-example.com',
    'example..com',
    'https://example.com/path',
  ])('normalizeBrowserHostname rejects %j', (input) => {
    expect(normalizeBrowserHostname(input)).toEqual({
      ok: false,
      code: 'INVALID_HOSTNAME',
      message: expect.any(String),
    });
  });

  it('sanitizeRejectedUrl keeps only scheme and hostname', () => {
    expect(
      sanitizeRejectedUrl('http://evil.example.com/secret?token=abc'),
    ).toBe('http://evil.example.com');
    expect(sanitizeRejectedUrl('not a url')).toBe('invalid-url');
    expect(sanitizeRejectedUrl('file:///C:/secret.txt')).toBe('file://');
  });
});
