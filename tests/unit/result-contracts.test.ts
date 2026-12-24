import { describe, expect, it } from 'vitest';
import {
  FINAL_NOTE_HEADER_LINES,
  MAX_RESULT_BYTES,
  buildFinalNote,
  getResultError,
  parseFinalNoteHeader,
  type ValidationFailure,
  type ValidationSuccess,
} from '../../src/shared/result-contracts.js';

describe('result contracts', () => {
  it('defines stable validation and orchestration error codes with sanitized guidance', () => {
    const codes = [
      'EMPTY_RESULT',
      'NO_TIME_ANCHOR',
      'INVALID_ANCHOR_SECONDS',
      'UNKNOWN_EVIDENCE_ID',
      'WRONG_BVID',
      'PACKAGE_REVISION_CHANGED',
      'INVALID_RESULT',
      'RESULT_TOO_LARGE',
      'RESULT_WRITE_FAILED',
      'PACKAGE_ARCHIVE_FAILED',
      'PACKAGE_NOT_READY',
      'PACKAGE_VERIFY_FAILED',
      'STAGE_BUSY',
    ];
    for (const code of codes) {
      const info = getResultError(code);
      expect(info).not.toBeNull();
      expect(info?.code).toBe(code);
      expect(info?.message.length).toBeGreaterThan(0);
      expect(info?.retryAction.length).toBeGreaterThan(0);
      expect(info?.message).not.toMatch(/[A-Z]:\\|\\\\/);
      expect(info?.retryAction).not.toMatch(/[A-Z]:\\|\\\\/);
    }
    expect(getResultError('UNKNOWN_CODE')).toBeNull();
    expect(MAX_RESULT_BYTES).toBe(1048576);
  });

  it('builds and parses the fixed three-line final note header', () => {
    expect(FINAL_NOTE_HEADER_LINES).toBe(3);
    const sha256 = 'a'.repeat(64);
    const note = buildFinalNote('# 我的笔记\n[T01-000001] 00:00:00', 3, sha256);
    expect(note).toBe(
      `# 视频知识笔记\n> packageRevision: 3\n> evidenceSha256: ${sha256}\n\n# 我的笔记\n[T01-000001] 00:00:00`,
    );
    expect(parseFinalNoteHeader(note)).toEqual({
      packageRevision: 3,
      evidenceSha256: sha256,
    });
    expect(parseFinalNoteHeader('# 我的笔记\n> packageRevision: 2')).toBeNull();
    expect(
      parseFinalNoteHeader('# 视频知识笔记\n> packageRevision: 3'),
    ).toBeNull();
  });

  it('models precise validation and IPC response shapes', () => {
    const success: ValidationSuccess = {
      valid: true,
      packageRevision: 1,
      anchorCount: 2,
    };
    const failure: ValidationFailure = {
      valid: false,
      code: 'NO_TIME_ANCHOR',
      message: '未找到时间锚点。',
      packageRevision: 1,
    };
    expect(success.valid).toBe(true);
    expect(failure.valid).toBe(false);
    expect(failure.code).toBe('NO_TIME_ANCHOR');
  });
});
