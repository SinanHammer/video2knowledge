import { describe, expect, it } from 'vitest';
import {
  DOWNLOAD_STAGE_NAMES,
  PIPELINE_STAGE_NAMES,
  bili23ExitCodeToError,
  classifyArtifactFileName,
  getDownloadError,
  type Bili23JobOutcome,
  type Bili23JobRequest,
} from '../../src/shared/download-contracts.js';

describe('download contracts', () => {
  it('maps CLI exit codes to stable error codes (spec R5 exit-code table)', () => {
    expect(bili23ExitCodeToError(3)?.code).toBe('DOWNLOAD_CANCELLED');
    expect(bili23ExitCodeToError(4)?.code).toBe('LINK_PARSE_FAILED');
    expect(bili23ExitCodeToError(6)?.code).toBe('NETWORK_ERROR');
    expect(bili23ExitCodeToError(7)?.code).toBe('DISK_FULL');
    expect(bili23ExitCodeToError(8)?.code).toBe('FFMPEG_MISSING');
    expect(bili23ExitCodeToError(9)?.code).toBe('CONFIG_ERROR');
  });

  it('exit code 0 is success and not an error (spec R5: 0 成功)', () => {
    expect(bili23ExitCodeToError(0)).toBeNull();
  });

  it('exposes Chinese error entries for task management and metadata failures', () => {
    for (const code of [
      'INVALID_DISPLAY_NAME',
      'DELETE_TASK_FAILED',
      'METADATA_FETCH_FAILED',
      'STAGE_BUSY',
      'TASK_NOT_FOUND',
    ]) {
      const info = getDownloadError(code);
      expect(info?.code).toBe(code);
      expect(info?.message.length).toBeGreaterThan(0);
      expect(info?.message).toMatch(/[\u4e00-\u9fff]/);
      expect(info?.retryAction.length).toBeGreaterThan(0);
    }
    expect(getDownloadError('DELETE_TASK_FAILED')?.message).toContain(
      '删除任务失败',
    );
    expect(getDownloadError('INVALID_DISPLAY_NAME')?.message).toContain(
      '任务名称',
    );
  });

  it('defines the fetch-metadata job request and outcome shapes', () => {
    const request: Bili23JobRequest = {
      jobId: 'meta-1',
      kind: 'fetch-metadata',
      bvid: 'BV1KSKwzJEEV',
    };
    const outcome: Bili23JobOutcome = {
      kind: 'fetch-metadata',
      metadata: {
        title: '测试视频',
        tid: 230,
        tidV2: 2096,
        mainCategory: '人工智能',
        subCategory: 'AI学习',
        tags: ['人工智能'],
        uploader: '测试UP',
        publishedAt: null,
        durationSeconds: 120,
        stats: { views: 1, likes: 2, danmaku: 3 },
        description: '简介',
        pages: [{ episodeNumber: 1, title: '正片', durationSeconds: 120 }],
        collection: null,
      },
    };
    expect(request.kind).toBe('fetch-metadata');
    expect(outcome.metadata.title).toBe('测试视频');
    expect(outcome.metadata.pages).toEqual([
      { episodeNumber: 1, title: '正片', durationSeconds: 120 },
    ]);
  });

  it('unknown exit codes map to BILI23_OTHER (spec R5: 70 或未知码)', () => {
    expect(bili23ExitCodeToError(70)?.code).toBe('BILI23_OTHER');
    expect(bili23ExitCodeToError(42)?.code).toBe('BILI23_OTHER');
    expect(bili23ExitCodeToError(-1)?.code).toBe('BILI23_OTHER');
  });

  it('non-zero exit never reports success (spec R5: 非零退出不得静默成功)', () => {
    for (const exitCode of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 70, 99, -1]) {
      const error = bili23ExitCodeToError(exitCode);
      expect(error, `exit ${exitCode}`).not.toBeNull();
      expect(error?.code, `exit ${exitCode}`).not.toBe('');
      expect(error?.message.length, `exit ${exitCode}`).toBeGreaterThan(0);
    }
  });

  it('exit 5 waits for login on any command (spec R5: 任意命令退出 5 → needs_user 登录指引)', () => {
    const error = bili23ExitCodeToError(5);
    expect(error?.code).toBe('CREDENTIALS_REQUIRED');
    expect(error?.needsUser).toBe(true);
    expect(error?.retryAction).toContain('bili23 --no-color login qr');
  });

  it('credential failures are classified as needs_user (spec R1: CREDENTIALS_MISSING)', () => {
    expect(getDownloadError('CREDENTIALS_MISSING')?.needsUser).toBe(true);
    expect(getDownloadError('CREDENTIALS_REQUIRED')?.needsUser).toBe(true);
    expect(getDownloadError('NETWORK_ERROR')?.needsUser).toBe(false);
    expect(getDownloadError('WORKER_CRASHED')?.needsUser).toBe(false);
    expect(getDownloadError('WORKER_TIMEOUT')?.needsUser).toBe(false);
    expect(getDownloadError('WORKER_TIMEOUT')?.retryAction).toContain(
      '重试该阶段',
    );
    expect(getDownloadError('CONFIG_ERROR')?.retryAction).toContain(
      'bili23 --no-color login qr',
    );
  });

  it('every error entry has a non-empty code, message and retry action (design D3)', () => {
    const entries = [
      'BILI23_NOT_FOUND',
      'BILI23_VERSION_UNKNOWN',
      'CREDENTIALS_MISSING',
      'CREDENTIALS_REQUIRED',
      'LINK_PARSE_FAILED',
      'EPISODE_NOT_FOUND',
      'NETWORK_ERROR',
      'DISK_FULL',
      'FFMPEG_MISSING',
      'CONFIG_ERROR',
      'DOWNLOAD_CANCELLED',
      'BILI23_OTHER',
      'DOWNLOAD_FAILED',
      'ARTIFACTS_MISSING',
      'ARTIFACT_UNREADABLE',
      'WORKER_CRASHED',
      'WORKER_TIMEOUT',
      'INTERRUPTED',
      'STAGE_BUSY',
      'STAGE_NOT_AVAILABLE',
      'STAGE_NOT_RETRYABLE',
      'TASK_NOT_FOUND',
      'SUBTITLE_MISMATCH',
    ];
    for (const code of entries) {
      const info = getDownloadError(code);
      expect(info, code).toBeDefined();
      expect(info?.message.length, code).toBeGreaterThan(0);
      expect(info?.retryAction.length, code).toBeGreaterThan(0);
      expect(info?.needsUser, code).toBeTypeOf('boolean');
    }
  });

  it('defines SUBTITLE_MISMATCH as a non-user retryable material failure', () => {
    const info = getDownloadError('SUBTITLE_MISMATCH');
    expect(info?.code).toBe('SUBTITLE_MISMATCH');
    expect(info?.needsUser).toBe(false);
    expect(info?.message).toContain('字幕');
    expect(info?.message).toContain('不匹配');
    expect(info?.retryAction).toContain('重试下载阶段');
  });

  it('classifies artifact file names by extension (spec R4 kinds)', () => {
    expect(classifyArtifactFileName('video.mp4')).toBe('video');
    expect(classifyArtifactFileName('movie.MKV')).toBe('video');
    expect(classifyArtifactFileName('episode.webm')).toBe('video');
    expect(classifyArtifactFileName('subtitle.srt')).toBe('subtitle');
    expect(classifyArtifactFileName('metadata.nfo')).toBe('metadata');
    expect(classifyArtifactFileName('notes.txt')).toBeNull();
    expect(classifyArtifactFileName('archive.zip')).toBeNull();
    expect(classifyArtifactFileName('no-extension')).toBeNull();
  });

  it('exposes the three download stages and five pipeline stages', () => {
    expect([...DOWNLOAD_STAGE_NAMES]).toEqual([
      'environment',
      'link',
      'material',
    ]);
    expect([...PIPELINE_STAGE_NAMES]).toEqual([
      'environment',
      'link',
      'material',
      'subtitle',
      'package',
    ]);
    expect(getDownloadError('STAGE_NOT_AVAILABLE')?.retryAction).toBe(
      '仅环境检查、解析、下载、字幕与任务包阶段可手动执行。',
    );
  });

  it('guides LINK_PARSE_FAILED retries without stale bili23 config advice (AC6)', () => {
    const info = getDownloadError('LINK_PARSE_FAILED');
    expect(info?.needsUser).toBe(false);
    expect(info?.message).toContain('链接');
    expect(info?.message).not.toContain('bili23');
    expect(info?.message).not.toContain('配置');
    expect(info?.retryAction).toContain('完整视频链接');
    expect(info?.retryAction).toContain('BV');
    expect(info?.retryAction).not.toContain('bili23');
  });

  it('gives single-line actionable install guidance when bili23 is missing', () => {
    const info = getDownloadError('BILI23_NOT_FOUND');
    expect(info?.needsUser).toBe(false);
    expect(info?.message).toBe('未找到 bili23 命令行工具。');
    expect(info?.retryAction).toContain('pip install bili23-downloader');
    expect(info?.retryAction).toContain('bili23 --version');
    expect(info?.retryAction).toContain('PATH');
    expect(info?.retryAction).toContain('bili23 --no-color login qr');
    expect(info?.retryAction).toContain('重试');
    expect(info?.retryAction).not.toMatch(/[A-Z]:\\|\\\\|\n/);
  });
});
