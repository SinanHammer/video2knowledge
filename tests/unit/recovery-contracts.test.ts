import { describe, expect, it } from 'vitest';
import { getDownloadError } from '../../src/shared/download-contracts.js';
import type { TaskArtifact } from '../../src/shared/task-schema.js';

describe('recovery contracts', () => {
  it('defines stable recovery error codes with guidance and no absolute paths', () => {
    const codes = [
      'STAGE_NOT_RUNNING',
      'LOCK_WRITE_FAILED',
      'MATERIAL_NOT_READY',
      'DELETE_FAILED',
      'ARTIFACTS_INVALID',
      'ROOT_UNAVAILABLE',
    ];
    for (const code of codes) {
      const info = getDownloadError(code);
      expect(info).not.toBeNull();
      expect(info?.code).toBe(code);
      expect(info?.needsUser).toBe(false);
      expect(info?.message.length).toBeGreaterThan(0);
      expect(info?.retryAction.length).toBeGreaterThan(0);
      expect(info?.message).not.toMatch(/[A-Z]:\\|\\\\/);
      expect(info?.retryAction).not.toMatch(/[A-Z]:\\|\\\\/);
    }
    expect(getDownloadError('ROOT_UNAVAILABLE')?.message).toBe(
      '任务根目录不可用，请重新选择任务根目录。',
    );
  });

  it('accepts deleted as an artifact lifecycle value', () => {
    const artifact: TaskArtifact = {
      path: 'source/attempt-001/video.mp4',
      kind: 'video',
      sizeBytes: 1,
      sha256: 'a'.repeat(64),
      lifecycle: 'deleted',
    };
    expect(artifact.lifecycle).toBe('deleted');
  });
});
