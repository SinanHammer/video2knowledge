import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsStore } from '../../src/pipeline/settings-store.js';
import { TaskStore } from '../../src/pipeline/task-store.js';
import { TaskOrchestration } from '../../src/main/task-orchestration.js';
import { registerLocalIpc } from '../../src/main/ipc.js';
import {
  getDownloadError,
  type Bili23JobRequest,
  type Bili23WorkerEvent,
  type BiliMetadataPayload,
} from '../../src/shared/download-contracts.js';
import type {
  BatchCreatePartResult,
  BatchCreatePartsResult,
  TaskRecord,
  TaskSummary,
  TaskVideoMetadata,
} from '../../src/shared/task-schema.js';
import type { VideoPartOption } from '../../src/shared/task-contracts.js';

interface RegisteredHandler {
  channel: string;
  listener: (
    event: { senderFrame: { origin: string } | null },
    ...args: unknown[]
  ) => Promise<unknown>;
}

const BVID = 'BV12345678901';
const VIDEO_TITLE = '多P合集';
const PART_ONE_URL = `https://www.bilibili.com/video/${BVID}?p=1`;
const PART_TWO_URL = `https://www.bilibili.com/video/${BVID}?p=2`;
const PART_THREE_URL = `https://www.bilibili.com/video/${BVID}?p=3`;
const PAGES: VideoPartOption[] = [
  { episodeNumber: 1, title: '第一讲', durationSeconds: 100 },
  { episodeNumber: 2, title: '第二讲', durationSeconds: 200 },
  { episodeNumber: 3, title: '第三讲', durationSeconds: 300 },
];

function tick(ms = 2): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function metadataPayload(): BiliMetadataPayload {
  const payload = {
    title: VIDEO_TITLE,
    tid: 230,
    tidV2: 2096,
    mainCategory: '人工智能',
    subCategory: 'AI学习',
    tags: ['科技猎手', '人工智能'],
    uploader: '测试UP',
    publishedAt: '2026-12-01T00:00:00.000Z',
    durationSeconds: 600,
    stats: { views: 100, likes: 10, danmaku: 5 },
    description: '这是简介',
    pages: PAGES.map((page) => ({ ...page })),
    collection: null,
    ugc_season: {
      id: 1,
      title: '不应展开的合集',
      sections: [{ episodes: [{ id: 99, title: '合集里的其他视频' }] }],
    },
    cookie: 'SESSDATA=secret-cookie',
  };
  return payload as unknown as BiliMetadataPayload;
}

function metadataSuccess(jobId: string): Bili23WorkerEvent {
  return {
    jobId,
    kind: 'done',
    ok: true,
    outcome: { kind: 'fetch-metadata', metadata: metadataPayload() },
  };
}

function failure(code: string, jobId = 'job'): Bili23WorkerEvent {
  return {
    jobId,
    kind: 'done',
    ok: false,
    error:
      getDownloadError(code) ??
      ({
        code,
        needsUser: false,
        message: code,
        retryAction: '重试。',
      } as const),
    artifacts: [],
  };
}

function environmentSuccess(jobId: string): Bili23WorkerEvent {
  return {
    jobId,
    kind: 'done',
    ok: true,
    outcome: {
      kind: 'run-stage',
      stage: 'environment',
      message: 'bili23 3.0.0',
      metadata: null,
      artifacts: [],
    },
  };
}

function linkSuccess(jobId: string, episodeNumber: number): Bili23WorkerEvent {
  const page = PAGES.find((entry) => entry.episodeNumber === episodeNumber);
  if (!page) {
    return failure('LINK_PARSE_FAILED', jobId);
  }
  return {
    jobId,
    kind: 'done',
    ok: true,
    outcome: {
      kind: 'run-stage',
      stage: 'link',
      message: null,
      metadata: {
        title: page.title,
        videoTitle: VIDEO_TITLE,
        uploader: '测试UP',
        durationSeconds: 600,
        bvid: BVID,
        episodeNumber,
      },
      artifacts: [],
    },
  };
}

function legacyMetadataWithoutPages(): TaskVideoMetadata {
  return {
    status: 'ok',
    fetchedAt: '2026-01-01T00:00:00.000Z',
    lastAttemptAt: '2026-01-01T00:00:00.000Z',
    errorCode: null,
    tid: 230,
    tidV2: 2096,
    mainCategory: '旧分类',
    subCategory: null,
    tags: ['旧标签'],
    uploader: '旧UP',
    publishedAt: null,
    durationSeconds: 100,
    stats: null,
    description: '旧简介',
  };
}

function expectReuse(
  entry: BatchCreatePartResult | undefined,
  episodeNumber: number,
  taskId: string,
): void {
  expect(entry).toMatchObject({
    episodeNumber,
    status: 'reused',
    task: { id: taskId },
  });
}

describe('task detail parts flow', () => {
  let directory: string;
  let taskRoot: string;
  let settingsStore: SettingsStore;
  let taskStore: TaskStore;

  beforeEach(async () => {
    directory = await fs.mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'video2knowledge-parts-flow-'),
    );
    taskRoot = path.join(directory, 'tasks');
    settingsStore = new SettingsStore(path.join(directory, 'settings.json'));
    await settingsStore.saveTaskRoot(taskRoot);
    taskStore = new TaskStore(taskRoot);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await fs.rm(directory, { recursive: true, force: true });
  });

  function registerIpc(
    runJob: (request: Bili23JobRequest) => Promise<Bili23WorkerEvent>,
  ) {
    const orchestration = new TaskOrchestration({ taskStore, runJob });
    const handlers: RegisteredHandler[] = [];
    const ipcMain = {
      handle: vi.fn(
        (channel: string, listener: RegisteredHandler['listener']) => {
          handlers.push({ channel, listener });
        },
      ),
    };
    registerLocalIpc({
      ipcMain,
      settingsStore,
      taskStore,
      taskOrchestration: orchestration,
      chooseDirectory: async () => ({ canceled: true, filePaths: [] }),
      allowedOrigins: ['app://video2knowledge'],
    });
    const invoke = (channel: string, ...args: unknown[]): Promise<unknown> => {
      const handler = handlers.find((entry) => entry.channel === channel);
      if (!handler) {
        throw new Error(`missing channel ${channel}`);
      }
      return handler.listener(
        { senderFrame: { origin: 'app://video2knowledge' } },
        ...args,
      );
    };
    return { orchestration, invoke };
  }

  it('caches pages for a legacy task, creates missing parts in one lane, and preserves title/file semantics', async () => {
    const requests: Bili23JobRequest[] = [];
    let activeStageJobs = 0;
    let maxActiveStageJobs = 0;
    const runJob = async (
      request: Bili23JobRequest,
    ): Promise<Bili23WorkerEvent> => {
      requests.push(request);
      if (request.kind === 'fetch-metadata') {
        return metadataSuccess(request.jobId);
      }
      if (request.kind !== 'run-stage') {
        return failure('UNEXPECTED_JOB', request.jobId);
      }
      activeStageJobs += 1;
      maxActiveStageJobs = Math.max(maxActiveStageJobs, activeStageJobs);
      try {
        await tick(5);
        if (request.stage === 'environment') {
          return environmentSuccess(request.jobId);
        }
        if (request.stage === 'link') {
          return linkSuccess(request.jobId, request.episodeNumber);
        }
        return failure('NETWORK_ERROR', request.jobId);
      } finally {
        activeStageJobs -= 1;
      }
    };
    const { orchestration, invoke } = registerIpc(runJob);

    const seeded = await taskStore.createTask(PART_ONE_URL);
    expect(seeded.ok).toBe(true);
    if (!seeded.ok) {
      return;
    }
    const p1Id = seeded.task.id;
    await taskStore.patchTask(p1Id, (task) => {
      task.metadata = legacyMetadataWithoutPages();
      return task;
    });
    const p1File = path.join(taskRoot, p1Id, 'task.json');

    const refreshed = (await invoke('tasks:refreshMetadata', p1Id)) as
      | { ok: true; task: TaskRecord }
      | { ok: false; code: string; message?: string };
    expect(refreshed).toMatchObject({ ok: true });
    if (!refreshed.ok) {
      return;
    }
    expect(refreshed.task.metadata?.pages).toEqual(PAGES);
    expect(refreshed.task.source.title).toBe('');
    expect(refreshed.task.source.videoTitle).toBeUndefined();
    expect('ugc_season' in (refreshed.task.metadata ?? {})).toBe(false);
    expect('cookie' in (refreshed.task.metadata ?? {})).toBe(false);
    const p1AfterRefresh = await fs.readFile(p1File, 'utf8');
    expect(p1AfterRefresh).not.toContain('ugc_season');
    expect(p1AfterRefresh).not.toContain('SESSDATA');
    expect(JSON.parse(p1AfterRefresh)).toMatchObject({
      schemaVersion: 1,
      metadata: { pages: PAGES },
    });

    const originalCreate = taskStore.createTask.bind(taskStore);
    let failP3Once = true;
    const createSpy = vi
      .spyOn(taskStore, 'createTask')
      .mockImplementation(async (input, now, target) => {
        if (failP3Once && target?.episodeNumber === 3) {
          failP3Once = false;
          return {
            ok: false,
            code: 'TASK_DIRECTORY_FAILED',
            message: 'simulated partial failure',
          };
        }
        return originalCreate(input, now, target);
      });

    const firstBatch = (await invoke(
      'tasks:createParts',
      BVID,
      [3, 1, 2],
    )) as BatchCreatePartsResult;
    expect(firstBatch.ok).toBe(true);
    if (!firstBatch.ok) {
      return;
    }
    expect(
      firstBatch.results.map((entry) => [entry.episodeNumber, entry.status]),
    ).toEqual([
      [1, 'reused'],
      [2, 'created'],
      [3, 'failed'],
    ]);
    expectReuse(firstBatch.results[0], 1, p1Id);
    const reusedP1 = firstBatch.results[0]!;
    if (reusedP1.status === 'failed') {
      return;
    }
    expect(reusedP1.task.metadata?.pages).toEqual(PAGES);
    const createdP2 = firstBatch.results[1]!;
    if (createdP2.status === 'failed') {
      return;
    }
    const p2Id = createdP2.task.id;
    expect(createdP2.task).toMatchObject({
      canonicalUrl: PART_TWO_URL,
      bvid: BVID,
      episodeNumber: 2,
    });
    expect(firstBatch.results[2]).toMatchObject({
      episodeNumber: 3,
      status: 'failed',
      code: 'ROOT_UNAVAILABLE',
      message: getDownloadError('ROOT_UNAVAILABLE')!.message,
    });
    expect(await fs.readFile(p1File, 'utf8')).toBe(p1AfterRefresh);

    await orchestration.settle();

    expect(await fs.readFile(p1File, 'utf8')).toBe(p1AfterRefresh);
    expect(maxActiveStageJobs).toBe(1);
    const firstStageRequests = requests.filter(
      (request): request is Extract<Bili23JobRequest, { kind: 'run-stage' }> =>
        request.kind === 'run-stage',
    );
    expect(
      firstStageRequests.map((request) => [
        request.stage,
        request.canonicalUrl,
      ]),
    ).toEqual([
      ['environment', PART_TWO_URL],
      ['link', PART_TWO_URL],
      ['material', PART_TWO_URL],
    ]);

    const p2Detail = (await invoke('tasks:get', p2Id)) as {
      ok: true;
      task: TaskRecord;
    };
    expect(p2Detail.ok).toBe(true);
    expect(p2Detail.task.metadata?.pages).toEqual(PAGES);
    expect(p2Detail.task.source.title).toBe('第二讲');
    expect(p2Detail.task.source.videoTitle).toBe(VIDEO_TITLE);

    const listedAfterFirst = (await invoke('tasks:list')) as {
      tasks: TaskSummary[];
      skipped: unknown[];
    };
    expect(listedAfterFirst.skipped).toEqual([]);
    expect(listedAfterFirst.tasks.map((task) => task.id).sort()).toEqual(
      [p1Id, p2Id].sort(),
    );
    expect(
      listedAfterFirst.tasks.find((task) => task.id === p1Id),
    ).toMatchObject({
      canonicalUrl: PART_ONE_URL,
      title: '',
      metadata: { pages: PAGES },
    });
    expect(
      listedAfterFirst.tasks.find((task) => task.id === p2Id),
    ).toMatchObject({
      canonicalUrl: PART_TWO_URL,
      title: '第二讲',
      videoTitle: VIDEO_TITLE,
      metadata: { pages: PAGES },
    });
    expect((await fs.readdir(taskRoot)).sort()).toEqual([p1Id, p2Id].sort());

    const p2File = path.join(taskRoot, p2Id, 'task.json');
    const p2BeforeRetry = await fs.readFile(p2File, 'utf8');
    createSpy.mockRestore();
    const requestsBeforeRetry = requests.length;

    const retry = (await invoke(
      'tasks:createParts',
      BVID,
      [2, 3],
    )) as BatchCreatePartsResult;
    expect(retry.ok).toBe(true);
    if (!retry.ok) {
      return;
    }
    expect(
      retry.results.map((entry) => [entry.episodeNumber, entry.status]),
    ).toEqual([
      [2, 'reused'],
      [3, 'created'],
    ]);
    expectReuse(retry.results[0], 2, p2Id);
    const createdP3 = retry.results[1]!;
    if (createdP3.status === 'failed') {
      return;
    }
    const p3Id = createdP3.task.id;
    expect(createdP3.task).toMatchObject({
      canonicalUrl: PART_THREE_URL,
      bvid: BVID,
      episodeNumber: 3,
    });
    expect(await fs.readFile(p2File, 'utf8')).toBe(p2BeforeRetry);

    await orchestration.settle();

    expect(maxActiveStageJobs).toBe(1);
    const retryStageRequests = requests
      .slice(requestsBeforeRetry)
      .filter(
        (
          request,
        ): request is Extract<Bili23JobRequest, { kind: 'run-stage' }> =>
          request.kind === 'run-stage',
      );
    expect(
      retryStageRequests.map((request) => [
        request.stage,
        request.canonicalUrl,
      ]),
    ).toEqual([
      ['environment', PART_THREE_URL],
      ['link', PART_THREE_URL],
      ['material', PART_THREE_URL],
    ]);

    expect(await fs.readFile(p1File, 'utf8')).toBe(p1AfterRefresh);
    expect(await fs.readFile(p2File, 'utf8')).toBe(p2BeforeRetry);
    const finalDirectories = (await fs.readdir(taskRoot)).sort();
    expect(finalDirectories).toEqual([p1Id, p2Id, p3Id].sort());
    for (const dir of finalDirectories) {
      const raw = await fs.readFile(
        path.join(taskRoot, dir, 'task.json'),
        'utf8',
      );
      expect(raw).not.toContain('ugc_season');
      expect(raw).not.toContain('SESSDATA');
      expect(raw).not.toContain('cookie');
      expect(JSON.parse(raw)).toMatchObject({ schemaVersion: 1 });
    }

    const p3Detail = (await invoke('tasks:get', p3Id)) as {
      ok: true;
      task: TaskRecord;
    };
    expect(p3Detail.task.metadata?.pages).toEqual(PAGES);
    expect(p3Detail.task.source.title).toBe('第三讲');
    expect(p3Detail.task.source.videoTitle).toBe(VIDEO_TITLE);

    const finalList = (await invoke('tasks:list')) as {
      tasks: TaskSummary[];
      skipped: unknown[];
    };
    expect(finalList.skipped).toEqual([]);
    expect(
      finalList.tasks
        .map(
          (task) =>
            [task.canonicalUrl, task.episodeNumber ?? 0, task.title] as const,
        )
        .sort((left, right) => left[1] - right[1]),
    ).toEqual([
      [PART_ONE_URL, 1, ''],
      [PART_TWO_URL, 2, '第二讲'],
      [PART_THREE_URL, 3, '第三讲'],
    ]);
    for (const summary of finalList.tasks) {
      expect(summary.metadata?.pages).toEqual(PAGES);
    }
    expect(finalList.tasks.filter((task) => task.id === p1Id)).toHaveLength(1);
    expect(finalList.tasks.filter((task) => task.id === p2Id)).toHaveLength(1);
    expect(finalList.tasks.filter((task) => task.id === p3Id)).toHaveLength(1);

    const metadataRequests = requests.filter(
      (request) => request.kind === 'fetch-metadata',
    );
    expect(metadataRequests).toHaveLength(3);
    for (const request of metadataRequests) {
      expect(Object.keys(request).sort()).toEqual(['bvid', 'jobId', 'kind']);
      expect(JSON.stringify(request)).not.toContain('cookie');
      expect(JSON.stringify(request)).not.toContain('SESSDATA');
    }
  });
});
