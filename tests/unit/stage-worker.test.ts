import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startStageWorker } from '../../src/worker/stage-worker.js';
import {
  BiliLinkClient,
  type InspectVideoPartsOutcome,
} from '../../src/external/bili-link-client.js';
import { BiliLoginError } from '../../src/external/bili-login-client.js';
import {
  getDownloadError,
  type Bili23WorkerEvent,
  type DownloadErrorInfo,
} from '../../src/shared/download-contracts.js';
import type { VideoPartOption } from '../../src/shared/task-contracts.js';

interface FakePort {
  on(
    _event: 'message' | 'close',
    listener: ((message: unknown) => void) | (() => void),
  ): void;
  start(): void;
  postMessage(message: Bili23WorkerEvent): void;
  emitted: Bili23WorkerEvent[];
  started: boolean;
  deliver(message: unknown): void;
  close(): void;
}

function createFakePort(): FakePort {
  const listeners: Array<(message: unknown) => void> = [];
  const closeListeners: Array<() => void> = [];
  const port: FakePort = {
    emitted: [],
    started: false,
    on(_event, listener) {
      if (_event === 'close') {
        closeListeners.push(listener as () => void);
        return;
      }
      listeners.push(listener as (message: unknown) => void);
    },
    start() {
      port.started = true;
    },
    postMessage(message) {
      port.emitted.push(message);
    },
    deliver(message) {
      for (const listener of listeners) {
        listener(message);
      }
    },
    close() {
      for (const listener of closeListeners) {
        listener();
      }
    },
  };
  return port;
}

interface FakeClient {
  probeEnvironment: () => Promise<
    | { ok: true; version: string; cookieConfigured: boolean }
    | { ok: false; error: DownloadErrorInfo; diagnostic: string | null }
  >;
  parseVideoLink: (
    source: string,
    episodeNumber: number,
  ) => Promise<
    | {
        ok: true;
        title: string;
        videoTitle: string;
        uploader: string;
        durationSeconds: number | null;
        bvid: string;
        episodeNumber: number;
      }
    | { ok: false; error: DownloadErrorInfo; diagnostic: string | null }
  >;
  probeShortLink: (
    source: string,
    episodeNumber: number,
    episodeSpecified?: boolean,
  ) => Promise<
    | { ok: true; bvid: string; episodeNumber: number }
    | { ok: false; error: DownloadErrorInfo; diagnostic: string | null }
  >;
  inspectVideoParts: (bvid: string) => Promise<InspectVideoPartsOutcome>;
  inspectShortLink: (source: string) => Promise<InspectVideoPartsOutcome>;
  downloadEpisode: (params: {
    source: string;
    outputDir: string;
    episodeNumber: number;
  }) => Promise<
    | { ok: true }
    | { ok: false; error: DownloadErrorInfo; diagnostic: string | null }
  >;
  snapshotAttemptDir: (dir: string) => Promise<string[]>;
  verifyArtifacts: (
    dir: string,
    before: string[],
  ) => Promise<
    | { ok: true; files: unknown[] }
    | { ok: false; error: DownloadErrorInfo; files: unknown[] }
  >;
  fetchVideoMetadata: (bvid: string) => Promise<
    | {
        ok: true;
        metadata: {
          title: string;
          tid: number | null;
          tidV2: number | null;
          mainCategory: string;
          subCategory: string | null;
          tags: string[];
          uploader: string | null;
          publishedAt: string | null;
          durationSeconds: number | null;
          stats: { views: number; likes: number; danmaku: number } | null;
          description: string | null;
          pages: VideoPartOption[];
        };
      }
    | { ok: false; error: DownloadErrorInfo }
  >;
}

function errorInfo(code: string, needsUser = false): DownloadErrorInfo {
  return {
    code,
    needsUser,
    message: `message-${code}`,
    retryAction: `retry-${code}`,
  };
}

function createFakeClient(overrides: Partial<FakeClient> = {}): FakeClient {
  return {
    probeEnvironment: async () => ({
      ok: true,
      version: '3.0.0',
      cookieConfigured: true,
    }),
    parseVideoLink: async (_source, episodeNumber) => ({
      ok: true,
      title: '测试视频',
      videoTitle: '测试视频',
      uploader: 'UP主',
      durationSeconds: 120,
      bvid: 'BV12345678901',
      episodeNumber,
    }),
    probeShortLink: async (_source, episodeNumber) => ({
      ok: true,
      bvid: 'BV12345678901',
      episodeNumber,
    }),
    inspectVideoParts: async () => ({
      ok: true,
      mode: 'single',
      bvid: 'BV12345678901',
      episodeNumber: 1,
    }),
    inspectShortLink: async () => ({
      ok: true,
      mode: 'single',
      bvid: 'BV12345678901',
      episodeNumber: 1,
    }),
    downloadEpisode: async () => ({ ok: true }),
    snapshotAttemptDir: async () => [],
    verifyArtifacts: async () => ({ ok: true, files: [] }),
    fetchVideoMetadata: async () => ({
      ok: true,
      metadata: {
        title: '测试视频',
        tid: 230,
        tidV2: 2096,
        mainCategory: '人工智能',
        subCategory: 'AI学习',
        tags: ['人工智能'],
        uploader: '测试UP',
        publishedAt: '2026-12-01T00:00:00.000Z',
        durationSeconds: 120,
        stats: { views: 100, likes: 10, danmaku: 5 },
        description: '这是简介',
        pages: [{ episodeNumber: 1, title: '正片', durationSeconds: 120 }],
        collection: null,
      },
    }),
    ...overrides,
  };
}

let tempRoot: string;

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'stage-worker-'));
});

afterEach(async () => {
  await fs.rm(tempRoot, { recursive: true, force: true });
});

async function runJob(
  request: unknown,
  client: FakeClient,
): Promise<{ port: FakePort; exits: number[] }> {
  const port = createFakePort();
  const exits: number[] = [];
  startStageWorker({
    port,
    client: client as never,
    exit: (code) => {
      exits.push(code);
    },
  });
  port.deliver(request);
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (port.emitted.length > 0 && exits.length > 0) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  return { port, exits };
}

describe('stage worker', () => {
  it('starts the parent port when it exposes start()', async () => {
    const port = createFakePort();
    startStageWorker({
      port,
      client: createFakeClient() as never,
      exit: () => {},
    });
    expect(port.started).toBe(true);
  });

  it('posts the version summary on environment success (spec R1: Version is recorded)', async () => {
    const { port, exits } = await runJob(
      {
        jobId: 'job-1',
        kind: 'run-stage',
        stage: 'environment',
        canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=1',
        taskRootDir: tempRoot,
        attemptDirName: 'attempt-001',
        episodeNumber: 1,
      },
      createFakeClient(),
    );
    expect(port.emitted).toEqual([
      {
        jobId: 'job-1',
        kind: 'done',
        ok: true,
        outcome: {
          kind: 'run-stage',
          stage: 'environment',
          message: 'bili23 3.0.0',
          metadata: null,
          artifacts: [],
        },
      },
    ]);
    expect(exits).toEqual([0]);
  });

  it('maps a missing cookie.json to the needs_user credential failure (spec R1: Credential missing waits)', async () => {
    const { port } = await runJob(
      {
        jobId: 'job-2',
        kind: 'run-stage',
        stage: 'environment',
        canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=1',
        taskRootDir: tempRoot,
        attemptDirName: 'attempt-001',
        episodeNumber: 1,
      },
      createFakeClient({
        probeEnvironment: async () => ({
          ok: true,
          version: '3.0.0',
          cookieConfigured: false,
        }),
      }),
    );
    expect(port.emitted[0]?.kind).toBe('done');
    if (port.emitted[0]?.kind === 'done' && !port.emitted[0].ok) {
      expect(port.emitted[0].error.code).toBe('CREDENTIALS_MISSING');
      expect(port.emitted[0].error.needsUser).toBe(true);
    }
  });

  it('posts metadata on link success (spec R2: Metadata persisted)', async () => {
    const calls: Array<[string, number]> = [];
    const { port } = await runJob(
      {
        jobId: 'job-3',
        kind: 'run-stage',
        stage: 'link',
        canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=2',
        taskRootDir: tempRoot,
        attemptDirName: 'attempt-001',
        episodeNumber: 2,
      },
      createFakeClient({
        parseVideoLink: async (source, episodeNumber) => {
          calls.push([source, episodeNumber]);
          return {
            ok: true,
            title: '测试视频',
            videoTitle: '视频标题',
            uploader: 'UP主',
            durationSeconds: 120,
            bvid: 'BV12345678901',
            episodeNumber,
          };
        },
      }),
    );
    expect(calls).toEqual([
      ['https://www.bilibili.com/video/BV12345678901?p=2', 2],
    ]);
    const event = port.emitted[0];
    expect(event?.kind === 'done' && event.ok).toBe(true);
    if (event?.kind === 'done' && event.ok) {
      expect(event.outcome).toEqual({
        kind: 'run-stage',
        stage: 'link',
        message: null,
        metadata: {
          title: '测试视频',
          videoTitle: '视频标题',
          uploader: 'UP主',
          durationSeconds: 120,
          bvid: 'BV12345678901',
          episodeNumber: 2,
        },
        artifacts: [],
      });
    }
  });

  it('creates the attempt directory and posts artifacts on material success (spec R4: Manifest written)', async () => {
    const artifacts = [
      { fileName: 'video.mp4', kind: 'video', sizeBytes: 4, sha256: 'aa' },
    ];
    const { port } = await runJob(
      {
        jobId: 'job-4',
        kind: 'run-stage',
        stage: 'material',
        canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=1',
        taskRootDir: tempRoot,
        attemptDirName: 'attempt-002',
        episodeNumber: 1,
      },
      createFakeClient({
        verifyArtifacts: async () => ({ ok: true, files: artifacts }),
      }),
    );
    const attemptDir = path.join(tempRoot, 'source', 'attempt-002');
    await expect(fs.stat(attemptDir)).resolves.toBeTruthy();
    const event = port.emitted[0];
    expect(event?.kind === 'done' && event.ok).toBe(true);
    if (event?.kind === 'done' && event.ok) {
      expect(event.outcome).toEqual({
        kind: 'run-stage',
        stage: 'material',
        message: null,
        metadata: null,
        artifacts,
      });
    }
  });

  it('does not register unverified artifacts when the download exits non-zero (spec R3/R5 + CRITICAL #2)', async () => {
    const partials = [
      { fileName: 'video.mp4', kind: 'video', sizeBytes: 4, sha256: 'aa' },
    ];
    const { port } = await runJob(
      {
        jobId: 'job-5',
        kind: 'run-stage',
        stage: 'material',
        canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=1',
        taskRootDir: tempRoot,
        attemptDirName: 'attempt-001',
        episodeNumber: 1,
      },
      createFakeClient({
        downloadEpisode: async () => ({
          ok: false,
          error: errorInfo('NETWORK_ERROR'),
          diagnostic: 'connection refused',
        }),
        verifyArtifacts: async () => ({
          ok: false,
          error: errorInfo('ARTIFACTS_MISSING'),
          files: partials,
        }),
      }),
    );
    const event = port.emitted[0];
    expect(event?.kind === 'done' && !event.ok).toBe(true);
    if (event?.kind === 'done' && !event.ok) {
      expect(event.error.code).toBe('NETWORK_ERROR');
      expect(event.artifacts).toEqual([]);
      expect(partials.length).toBeGreaterThan(0);
    }
  });

  it('publishes SUBTITLE_MISMATCH with no artifacts when material subtitle validation fails', async () => {
    const partials = [
      { fileName: 'video.mp4', kind: 'video', sizeBytes: 4, sha256: 'aa' },
    ];
    const { port } = await runJob(
      {
        jobId: 'job-5b',
        kind: 'run-stage',
        stage: 'material',
        canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=1',
        taskRootDir: tempRoot,
        attemptDirName: 'attempt-001',
        episodeNumber: 1,
      },
      createFakeClient({
        downloadEpisode: async () => ({
          ok: false,
          error: getDownloadError('SUBTITLE_MISMATCH')!,
          diagnostic: 'subtitle duration mismatch',
        }),
        verifyArtifacts: async () => ({
          ok: false,
          error: errorInfo('ARTIFACTS_MISSING'),
          files: partials,
        }),
      }),
    );
    const event = port.emitted[0];
    expect(event?.kind).toBe('done');
    if (event?.kind === 'done' && !event.ok) {
      expect(event.error.code).toBe('SUBTITLE_MISMATCH');
      expect(event.error.needsUser).toBe(false);
      expect(event.artifacts).toEqual([]);
    } else {
      expect.unreachable('material subtitle mismatch must post an error event');
    }
  });

  it('posts the verification failure when no video appeared (spec R4: Missing video fails the stage)', async () => {
    const partials = [
      {
        fileName: 'subtitle.srt',
        kind: 'subtitle',
        sizeBytes: 3,
        sha256: 'bb',
      },
    ];
    const { port } = await runJob(
      {
        jobId: 'job-6',
        kind: 'run-stage',
        stage: 'material',
        canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=1',
        taskRootDir: tempRoot,
        attemptDirName: 'attempt-001',
        episodeNumber: 1,
      },
      createFakeClient({
        verifyArtifacts: async () => ({
          ok: false,
          error: errorInfo('ARTIFACTS_MISSING'),
          files: partials,
        }),
      }),
    );
    const event = port.emitted[0];
    if (event?.kind === 'done' && !event.ok) {
      expect(event.error.code).toBe('ARTIFACTS_MISSING');
      expect(event.artifacts).toEqual(partials);
    } else {
      expect.unreachable('material verify failure must post an error event');
    }
  });

  it('posts bvid for a short-link probe job (spec local-task-workspace: Short link probe)', async () => {
    const calls: Array<[string, number, boolean | undefined]> = [];
    const { port } = await runJob(
      {
        jobId: 'job-7',
        kind: 'probe-short-link',
        source: 'https://b23.tv/abc123',
        episodeNumber: 2,
      },
      createFakeClient({
        probeShortLink: async (source, episodeNumber, episodeSpecified) => {
          calls.push([source, episodeNumber, episodeSpecified]);
          return {
            ok: true,
            bvid: 'BV12345678901',
            episodeNumber,
          };
        },
      }),
    );
    expect(calls).toEqual([['https://b23.tv/abc123', 2, true]]);
    const event = port.emitted[0];
    expect(event?.kind === 'done' && event.ok).toBe(true);
    if (event?.kind === 'done' && event.ok) {
      expect(event.outcome).toEqual({
        kind: 'probe-short-link',
        bvid: 'BV12345678901',
        episodeNumber: 2,
      });
    }
  });

  it('passes episodeSpecified=false and returns the probe-resolved episode number (AC5 compat)', async () => {
    const calls: Array<[string, number, boolean | undefined]> = [];
    const { port } = await runJob(
      {
        jobId: 'job-7b',
        kind: 'probe-short-link',
        source: 'https://b23.tv/abc123',
        episodeNumber: 1,
        episodeSpecified: false,
      },
      createFakeClient({
        probeShortLink: async (source, episodeNumber, episodeSpecified) => {
          calls.push([source, episodeNumber, episodeSpecified]);
          return { ok: true, bvid: 'BV12345678901', episodeNumber: 3 };
        },
      }),
    );
    expect(calls).toEqual([['https://b23.tv/abc123', 1, false]]);
    const event = port.emitted[0];
    expect(event?.kind === 'done' && event.ok).toBe(true);
    if (event?.kind === 'done' && event.ok) {
      expect(event.outcome).toEqual({
        kind: 'probe-short-link',
        bvid: 'BV12345678901',
        episodeNumber: 3,
      });
    }
  });

  it('passes probe client errors through without creating a task outcome (AC5)', async () => {
    const { port, exits } = await runJob(
      {
        jobId: 'job-7c',
        kind: 'probe-short-link',
        source: 'https://b23.tv/abc123',
        episodeNumber: 1,
        episodeSpecified: false,
      },
      createFakeClient({
        probeShortLink: async () => ({
          ok: false,
          error: errorInfo('EPISODE_NOT_FOUND'),
          diagnostic: null,
        }),
      }),
    );
    const event = port.emitted[0];
    expect(event?.kind === 'done' && !event.ok).toBe(true);
    if (event?.kind === 'done' && !event.ok) {
      expect(event.error.code).toBe('EPISODE_NOT_FOUND');
    }
    expect(exits).toEqual([0]);
  });

  it('runs a probe-parts job from a BVID and posts the part list outcome', async () => {
    const calls: string[] = [];
    const { port, exits } = await runJob(
      {
        jobId: 'job-probe-parts-1',
        kind: 'probe-parts',
        sourceType: 'bvid',
        bvid: 'BV12345678901',
      },
      createFakeClient({
        inspectVideoParts: async (bvid) => {
          calls.push(bvid);
          return {
            ok: true,
            mode: 'parts',
            bvid,
            videoTitle: '多 P 视频',
            pages: [
              { episodeNumber: 1, title: '第一讲', durationSeconds: 100 },
              { episodeNumber: 2, title: '第二讲', durationSeconds: 200 },
            ],
          };
        },
      }),
    );
    expect(calls).toEqual(['BV12345678901']);
    const event = port.emitted[0];
    expect(event?.kind === 'done' && event.ok).toBe(true);
    if (event?.kind === 'done' && event.ok) {
      expect(event.outcome).toEqual({
        kind: 'probe-parts',
        mode: 'parts',
        bvid: 'BV12345678901',
        videoTitle: '多 P 视频',
        pages: [
          { episodeNumber: 1, title: '第一讲', durationSeconds: 100 },
          { episodeNumber: 2, title: '第二讲', durationSeconds: 200 },
        ],
      });
    }
    expect(exits).toEqual([0]);
  });

  it('runs a probe-parts job for a short link and forwards single/explicit outcomes', async () => {
    const calls: string[] = [];
    const { port, exits } = await runJob(
      {
        jobId: 'job-probe-parts-2',
        kind: 'probe-parts',
        sourceType: 'short-link',
        source: 'https://b23.tv/abc123',
      },
      createFakeClient({
        inspectShortLink: async (source) => {
          calls.push(source);
          return {
            ok: true,
            mode: 'explicit',
            bvid: 'BV12345678901',
            episodeNumber: 3,
          };
        },
      }),
    );
    expect(calls).toEqual(['https://b23.tv/abc123']);
    const event = port.emitted[0];
    expect(event?.kind === 'done' && event.ok).toBe(true);
    if (event?.kind === 'done' && event.ok) {
      expect(event.outcome).toEqual({
        kind: 'probe-parts',
        mode: 'explicit',
        bvid: 'BV12345678901',
        episodeNumber: 3,
      });
    }
    expect(exits).toEqual([0]);
  });

  it('passes probe-parts client error codes through without creating an outcome', async () => {
    for (const code of [
      'NETWORK_ERROR',
      'LINK_PARSE_FAILED',
      'EPISODE_NOT_FOUND',
    ]) {
      const { port, exits } = await runJob(
        {
          jobId: `job-probe-parts-error-${code}`,
          kind: 'probe-parts',
          sourceType: 'bvid',
          bvid: 'BV12345678901',
        },
        createFakeClient({
          inspectVideoParts: async () => ({
            ok: false,
            error: errorInfo(code),
            diagnostic: null,
          }),
        }),
      );
      const event = port.emitted[0];
      expect(event?.kind === 'done' && !event.ok).toBe(true);
      if (event?.kind === 'done' && !event.ok) {
        expect(event.error.code).toBe(code);
        expect(event.artifacts).toEqual([]);
      }
      expect(exits).toEqual([0]);
    }
  });

  it('uses a dedicated probe-parts catch that never maps failures to SUBTITLE_UNREADABLE', async () => {
    const failures: Array<[unknown, string]> = [
      [new BiliLoginError('BILI_LOGIN_NETWORK', 'offline'), 'NETWORK_ERROR'],
      [
        new BiliLoginError('BILI_LOGIN_PROXY_FAILED', 'proxy failed'),
        'NETWORK_ERROR',
      ],
      [
        new BiliLoginError('BILI_LOGIN_HTTP_ERROR', 'blocked'),
        'LINK_PARSE_FAILED',
      ],
      [new Error('unexpected shape'), 'LINK_PARSE_FAILED'],
    ];
    for (const [error, expectedCode] of failures) {
      const { port, exits } = await runJob(
        {
          jobId: 'job-probe-parts-throw',
          kind: 'probe-parts',
          sourceType: 'bvid',
          bvid: 'BV12345678901',
        },
        createFakeClient({
          inspectVideoParts: async () => {
            throw error;
          },
        }),
      );
      const event = port.emitted[0];
      expect(event?.kind === 'done' && !event.ok).toBe(true);
      if (event?.kind === 'done' && !event.ok) {
        expect(event.error.code).toBe(expectedCode);
      }
      expect(exits).toEqual([0]);
    }
  });

  it('unwraps Electron utilityProcess { data } message envelopes', async () => {
    const client = createFakeClient();
    const port = createFakePort();
    const exits: number[] = [];
    startStageWorker({
      port,
      client: client as never,
      exit: (code) => {
        exits.push(code);
      },
    });
    // Electron's parentPort 'message' emits MessageEvent-like `{ data, ports }`.
    port.deliver({
      data: {
        jobId: 'job-envelope',
        kind: 'probe-short-link',
        source: 'https://b23.tv/abc123',
        episodeNumber: 2,
      },
      ports: [],
    });
    for (let attempt = 0; attempt < 200; attempt += 1) {
      if (port.emitted.length > 0 && exits.length > 0) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    const event = port.emitted[0];
    expect(event?.kind === 'done' && event.ok).toBe(true);
    expect(exits).toEqual([0]);
  });

  it('rejects an unknown job kind with STAGE_NOT_AVAILABLE (tasks 1.3)', async () => {
    const { port, exits } = await runJob(
      { jobId: 'job-8', kind: 'bogus' },
      createFakeClient(),
    );
    const event = port.emitted[0];
    expect(event?.kind === 'done' && !event.ok).toBe(true);
    if (event?.kind === 'done' && !event.ok) {
      expect(event.error.code).toBe('STAGE_NOT_AVAILABLE');
    }
    expect(exits).toEqual([0]);
  });

  it('kills the in-flight child process when the parent port closes (design Risks: orphan bili23)', async () => {
    const port = createFakePort();
    let killed = 0;
    startStageWorker({
      port,
      client: {
        ...createFakeClient(),
        killChild: () => {
          killed += 1;
        },
      } as never,
      exit: () => {},
    });
    port.close();
    expect(killed).toBe(1);
  });

  it('ignores malformed messages without a jobId (defensive, design D2)', async () => {
    const { port } = await runJob('not-a-job', createFakeClient());
    expect(port.emitted).toEqual([]);
  });

  it('runs a fetch-metadata job and posts the normalized metadata outcome', async () => {
    const { port, exits } = await runJob(
      { jobId: 'job-meta-1', kind: 'fetch-metadata', bvid: 'BV1KSKwzJEEV' },
      createFakeClient(),
    );
    expect(port.emitted).toEqual([
      {
        jobId: 'job-meta-1',
        kind: 'done',
        ok: true,
        outcome: {
          kind: 'fetch-metadata',
          metadata: {
            title: '测试视频',
            tid: 230,
            tidV2: 2096,
            mainCategory: '人工智能',
            subCategory: 'AI学习',
            tags: ['人工智能'],
            uploader: '测试UP',
            publishedAt: '2026-12-01T00:00:00.000Z',
            durationSeconds: 120,
            stats: { views: 100, likes: 10, danmaku: 5 },
            description: '这是简介',
            pages: [{ episodeNumber: 1, title: '正片', durationSeconds: 120 }],
            collection: null,
          },
        },
      },
    ]);
    expect(exits).toEqual([0]);
  });

  it('normalizes fetch-metadata client failures to METADATA_FETCH_FAILED', async () => {
    const { port, exits } = await runJob(
      { jobId: 'job-meta-2', kind: 'fetch-metadata', bvid: 'BV1KSKwzJEEV' },
      createFakeClient({
        fetchVideoMetadata: async () => ({
          ok: false,
          error: errorInfo('NETWORK_ERROR'),
        }),
      }),
    );
    const event = port.emitted[0];
    expect(event?.kind === 'done' && !event.ok).toBe(true);
    if (event?.kind === 'done' && !event.ok) {
      expect(event.error.code).toBe('METADATA_FETCH_FAILED');
      expect(event.artifacts).toEqual([]);
    }
    expect(exits).toEqual([0]);
  });

  it('normalizes thrown fetch-metadata client exceptions to METADATA_FETCH_FAILED', async () => {
    const { port, exits } = await runJob(
      { jobId: 'job-meta-3', kind: 'fetch-metadata', bvid: 'BV1KSKwzJEEV' },
      createFakeClient({
        fetchVideoMetadata: async () => {
          throw new Error('unexpected shape');
        },
      }),
    );
    const event = port.emitted[0];
    expect(event?.kind === 'done' && !event.ok).toBe(true);
    if (event?.kind === 'done' && !event.ok) {
      expect(event.error.code).toBe('METADATA_FETCH_FAILED');
    }
    expect(exits).toEqual([0]);
  });

  it('runs a single-page link job through the real anonymous link client without touching bili23 config (AC1; spec: Link stage does not touch WBI keys or bili23 config)', async () => {
    const configPath = path.join(tempRoot, 'config.json');
    await fs.writeFile(
      configPath,
      JSON.stringify({ video_quality_id: 80 }, null, 2),
      'utf8',
    );
    const before = await fs.readFile(configPath, 'utf8');
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    const linkClient = new BiliLinkClient({
      http: {
        get: async (url, options) => {
          calls.push({ url, headers: options.headers });
          return {
            status: 200,
            body: {
              code: 0,
              data: {
                bvid: 'BV1E7wtzaEdq',
                title: '从 LLM 到 Agent Skill，一期视频带你打通底层逻辑！',
                owner: { name: '马克的技术工作坊' },
                duration: 1951,
                pages: [{ page: 1, cid: 36694721904, duration: 1951 }],
              },
            },
          };
        },
      },
    });
    const { port, exits } = await runJob(
      {
        jobId: 'job-link-real',
        kind: 'run-stage',
        stage: 'link',
        canonicalUrl: 'https://www.bilibili.com/video/BV1E7wtzaEdq?p=1',
        taskRootDir: tempRoot,
        attemptDirName: 'attempt-001',
        episodeNumber: 1,
      },
      createFakeClient({
        parseVideoLink: (source, episodeNumber) =>
          linkClient.parseVideoLink(source, episodeNumber),
      }),
    );
    expect(exits).toEqual([0]);
    expect(calls.map((call) => call.url)).toEqual([
      'https://api.bilibili.com/x/web-interface/view?bvid=BV1E7wtzaEdq',
    ]);
    for (const call of calls) {
      expect(
        Object.keys(call.headers).some(
          (name) => name.toLowerCase() === 'cookie',
        ),
      ).toBe(false);
    }
    expect(await fs.readFile(configPath, 'utf8')).toBe(before);
    const event = port.emitted[0];
    expect(event?.kind === 'done' && event.ok).toBe(true);
    if (event?.kind === 'done' && event.ok) {
      expect(event.outcome).toMatchObject({
        kind: 'run-stage',
        stage: 'link',
        metadata: {
          title: '从 LLM 到 Agent Skill，一期视频带你打通底层逻辑！',
          videoTitle: '从 LLM 到 Agent Skill，一期视频带你打通底层逻辑！',
          uploader: '马克的技术工作坊',
          durationSeconds: 1951,
          bvid: 'BV1E7wtzaEdq',
          episodeNumber: 1,
        },
      });
    }
  });

  it('runs a short-link probe through the real anonymous link client without touching bili23 config (spec: Link stage does not touch WBI keys or bili23 config)', async () => {
    const configPath = path.join(tempRoot, 'config.json');
    await fs.writeFile(
      configPath,
      JSON.stringify({ video_quality_id: 80 }, null, 2),
      'utf8',
    );
    const before = await fs.readFile(configPath, 'utf8');
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    const linkClient = new BiliLinkClient({
      http: {
        get: async (url, options) => {
          calls.push({ url, headers: options.headers });
          if (url.startsWith('https://api.bilibili.com/')) {
            return {
              status: 200,
              body: {
                code: 0,
                data: {
                  bvid: 'BV1KSKwzJEEV',
                  title: '从0开始“做”一个Agent！【n8n草履虫教程】',
                  owner: { name: '秋芝2046' },
                  duration: 2021,
                  pages: [
                    { page: 1, cid: 30599154822, duration: 2021 },
                    { page: 2, cid: 30599154823, duration: 100 },
                  ],
                },
              },
            };
          }
          return {
            status: 302,
            body: null,
            location: 'https://www.bilibili.com/video/BV1KSKwzJEEV?p=2',
          };
        },
      },
    });
    const { port, exits } = await runJob(
      {
        jobId: 'job-probe-real',
        kind: 'probe-short-link',
        source: 'https://b23.tv/abc123',
        episodeNumber: 1,
        episodeSpecified: false,
      },
      createFakeClient({
        probeShortLink: (source, episodeNumber, episodeSpecified) =>
          linkClient.probeShortLink(source, episodeNumber, episodeSpecified),
      }),
    );
    expect(exits).toEqual([0]);
    expect(calls.map((call) => call.url)).toEqual([
      'https://b23.tv/abc123',
      'https://api.bilibili.com/x/web-interface/view?bvid=BV1KSKwzJEEV',
    ]);
    for (const call of calls) {
      expect(
        Object.keys(call.headers).some(
          (name) => name.toLowerCase() === 'cookie',
        ),
      ).toBe(false);
    }
    expect(await fs.readFile(configPath, 'utf8')).toBe(before);
    const event = port.emitted[0];
    expect(event?.kind === 'done' && event.ok).toBe(true);
    if (event?.kind === 'done' && event.ok) {
      expect(event.outcome).toEqual({
        kind: 'probe-short-link',
        bvid: 'BV1KSKwzJEEV',
        episodeNumber: 2,
      });
    }
  });

  it('passes client failures through with the client error code (spec R2: Parse failure)', async () => {
    const { port } = await runJob(
      {
        jobId: 'job-9',
        kind: 'run-stage',
        stage: 'link',
        canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=1',
        taskRootDir: tempRoot,
        attemptDirName: 'attempt-001',
        episodeNumber: 1,
      },
      createFakeClient({
        parseVideoLink: async () => ({
          ok: false,
          error: errorInfo('LINK_PARSE_FAILED'),
          diagnostic: 'at line 1',
        }),
      }),
    );
    const event = port.emitted[0];
    if (event?.kind === 'done' && !event.ok) {
      expect(event.error.code).toBe('LINK_PARSE_FAILED');
      expect(event.artifacts).toEqual([]);
    } else {
      expect.unreachable('parse failure must post an error event');
    }
  });
});
