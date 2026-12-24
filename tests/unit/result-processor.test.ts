import { describe, expect, it } from 'vitest';
import {
  buildFinalNote,
  validateResult,
  type ValidateResultInput,
} from '../../src/pipeline/result-processor.js';

function baseInput(
  overrides: Partial<ValidateResultInput> = {},
): ValidateResultInput {
  return {
    markdown: '# 笔记\n[T01-000001] 00:00:00',
    bvid: 'BV12345678901',
    episodeNumber: 1,
    durationSeconds: 2400,
    knownCueIds: ['T01-000001', 'T01-000002'],
    packageRevision: 1,
    ...overrides,
  };
}

describe('result processor', () => {
  it('rejects empty, non-string and oversized input', () => {
    expect(validateResult(baseInput({ markdown: '   \n  ' }))).toMatchObject({
      valid: false,
      code: 'EMPTY_RESULT',
    });
    expect(validateResult(baseInput({ markdown: 123 }))).toMatchObject({
      valid: false,
      code: 'INVALID_RESULT',
    });
    expect(
      validateResult(baseInput({ markdown: 'x'.repeat(1048577) })),
    ).toMatchObject({ valid: false, code: 'RESULT_TOO_LARGE' });
  });

  it('accepts all four anchor forms including Markdown links and is idempotent', () => {
    const bvidUrl = 'https://www.bilibili.com/video/BV12345678901?t=60';
    const cases: string[] = [
      bvidUrl,
      `[笔记](${bvidUrl})`,
      '[T01-000001]',
      '00:01:30',
      '01:30',
      '这段纯文本没有 Markdown 标记，但有 01:30',
    ];
    for (const markdown of cases) {
      const first = validateResult(baseInput({ markdown }));
      const second = validateResult(baseInput({ markdown }));
      expect(first).toEqual(second);
      expect(first).toMatchObject({ valid: true, packageRevision: 1 });
    }
    expect(
      validateResult(
        baseInput({ markdown: `${bvidUrl} 和 [笔记](${bvidUrl})` }),
      ),
    ).toMatchObject({ valid: true, anchorCount: 1 });
    expect(
      validateResult(baseInput({ markdown: '[T01-000001] 00:01:30 01:30' })),
    ).toMatchObject({ valid: true, anchorCount: 3 });
  });

  it('applies fixed fatal priority independent of text order', () => {
    const invalidSeconds =
      'https://www.bilibili.com/video/BV12345678901?t=2500';
    const wrongBvid = 'https://www.bilibili.com/video/BV99999999999?t=99999';
    expect(
      validateResult(baseInput({ markdown: `${wrongBvid} ${invalidSeconds}` })),
    ).toMatchObject({ valid: false, code: 'WRONG_BVID' });
    expect(
      validateResult(baseInput({ markdown: `${invalidSeconds} ${wrongBvid}` })),
    ).toMatchObject({ valid: false, code: 'WRONG_BVID' });
    expect(
      validateResult(
        baseInput({
          markdown: `${invalidSeconds} [T01-000999] 00:40:01`,
        }),
      ),
    ).toMatchObject({ valid: false, code: 'INVALID_ANCHOR_SECONDS' });
    expect(
      validateResult(
        baseInput({ markdown: '[T01-000001] [T01-000999] 00:40:01' }),
      ),
    ).toMatchObject({ valid: false, code: 'UNKNOWN_EVIDENCE_ID' });
    expect(
      validateResult(baseInput({ markdown: '[T01-000001] 00:40:01' })),
    ).toMatchObject({ valid: false, code: 'INVALID_ANCHOR_SECONDS' });
    expect(
      validateResult(baseInput({ markdown: '[T01-000002] 00:40:01' })),
    ).toMatchObject({ valid: false, code: 'INVALID_ANCHOR_SECONDS' });
  });

  it('reports stable error codes for invalid anchors and missing metadata', () => {
    expect(
      validateResult(baseInput({ markdown: '没有任何时间锚点' })),
    ).toMatchObject({ valid: false, code: 'NO_TIME_ANCHOR' });
    expect(
      validateResult(baseInput({ markdown: '时间 12:99:56 和 99:99:99' })),
    ).toMatchObject({ valid: false, code: 'NO_TIME_ANCHOR' });
    expect(
      validateResult(
        baseInput({
          markdown: 'https://www.bilibili.com/video/BV12345678901?t=0',
        }),
      ),
    ).toMatchObject({ valid: false, code: 'INVALID_ANCHOR_SECONDS' });
    expect(
      validateResult(
        baseInput({
          markdown: 'https://www.bilibili.com/video/BV12345678901?t=abc',
        }),
      ),
    ).toMatchObject({ valid: false, code: 'INVALID_ANCHOR_SECONDS' });
    expect(
      validateResult(
        baseInput({
          markdown: 'https://www.bilibili.com/video/BV12345678901?p=2&t=10',
        }),
      ),
    ).toMatchObject({ valid: false, code: 'WRONG_BVID' });
    expect(
      validateResult(
        baseInput({
          markdown: 'https://www.bilibili.com/video/BV99999999999?t=0',
        }),
      ),
    ).toMatchObject({ valid: false, code: 'WRONG_BVID' });
    // Missing duration metadata must not hide fatal anchor errors that are
    // already present in the text.
    expect(
      validateResult(
        baseInput({
          markdown:
            'https://www.bilibili.com/video/BV12345678901?t=10 https://www.bilibili.com/video/BV12345678901?t=0',
          durationSeconds: null,
        }),
      ),
    ).toMatchObject({ valid: false, code: 'INVALID_ANCHOR_SECONDS' });
    expect(
      validateResult(
        baseInput({
          markdown:
            '[T01-000999] https://www.bilibili.com/video/BV12345678901?t=10',
          durationSeconds: null,
        }),
      ),
    ).toMatchObject({ valid: false, code: 'UNKNOWN_EVIDENCE_ID' });
    expect(
      validateResult(
        baseInput({
          markdown: 'https://www.bilibili.com/video/BV12345678901?t=10',
          durationSeconds: null,
        }),
      ),
    ).toMatchObject({ valid: false, code: 'PACKAGE_NOT_READY' });
    expect(
      validateResult(baseInput({ markdown: '[T02-000001]' })),
    ).toMatchObject({ valid: false, code: 'UNKNOWN_EVIDENCE_ID' });
    expect(
      validateResult(
        baseInput({
          markdown:
            'http://www.bilibili.com/video/BV12345678901?t=10 [T01-000001]',
        }),
      ),
    ).toMatchObject({ valid: true, anchorCount: 1 });
    expect(
      validateResult(
        baseInput({
          markdown: 'https://www.bilibili.com/video/BV12345678901 [T01-000001]',
        }),
      ),
    ).toMatchObject({ valid: false, code: 'INVALID_ANCHOR_SECONDS' });
  });

  it('builds the version-bound final note without duplicating an existing header', () => {
    const sha = 'a'.repeat(64);
    const first = buildFinalNote('正文 01:30', 2, sha);
    expect(
      first.startsWith(
        `# 视频知识笔记\n> packageRevision: 2\n> evidenceSha256: ${sha}\n\n正文 01:30`,
      ),
    ).toBe(true);
    const second = buildFinalNote(first, 3, sha);
    expect(second).toBe(
      `# 视频知识笔记\n> packageRevision: 3\n> evidenceSha256: ${sha}\n\n正文 01:30`,
    );
  });

  it('validates 1 MiB result against 5000 cues well under one second', () => {
    const knownCueIds = Array.from(
      { length: 5000 },
      (_, index) => `T01-${String(index + 1).padStart(6, '0')}`,
    );
    const padding = '普通笔记内容，包含时间。'.repeat(20000);
    const markdown = `${padding}\n[T01-005000] 00:10:00`;
    expect(Buffer.byteLength(markdown, 'utf8')).toBeLessThanOrEqual(1048576);
    const started = performance.now();
    const outcome = validateResult(baseInput({ markdown, knownCueIds }));
    const elapsedMs = performance.now() - started;
    console.log(`result-processor 1MiB/5000cues: ${elapsedMs.toFixed(1)}ms`);
    expect(outcome).toMatchObject({ valid: true, anchorCount: 2 });
    expect(elapsedMs).toBeLessThan(1000);
  });
});
