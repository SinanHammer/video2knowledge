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
  BatchCreateCollectionEpisodesResult,
  TaskRecord,
  TaskSummary,
  TaskVideoMetadata,
} from '../../src/shared/task-schema.js';
import type {
  VideoCollection,
  VideoPartOption,
} from '../../src/shared/task-contracts.js';

interface RegisteredHandler {
  channel: string;
  listener: (
    event: { senderFrame: { origin: string } | null },
    ...args: unknown[]
  ) => Promise<unknown>;
}

const A_BVID = 'BV1aa411c7aa';
const CURRENT_BVID = 'BV1bb411c7bb';
const C_BVID = 'BV1cc411c7cc';
const D_BVID = 'BV1dd411c7dd';
const E_BVID = 'BV1ee411c7ee';
const COLLECTION_TITLE = '测试合集';
const CURRENT_URL = `https://www.bilibili.com/video/${CURRENT_BVID}?p=2`;

const COLLECTION: VideoCollection = {
  id: 98765,
  title: COLLECTION_TITLE,
  sections: [
    {
      title: '第一分区',
      episodes: [
        {
          bvid: A_BVID,
          page: 1,
          title: '第一集',
          durationSeconds: 65,
        },
        {
          bvid: CURRENT_BVID,
          page: 2,
          title: '第二集',
          durationSeconds: 125,
        },
        {
          bvid: C_BVID,
          page: 1,
          title: '第三集',
          durationSeconds: 90,
        },
      ],
    },
    {
      title: '第二分区',
      episodes: [
        {
          bvid: D_BVID,
          page: 3,
          title: '第四集',
          durationSeconds: 30,
        },
        {
          bvid: E_BVID,
          page: 1,
          title: '第五集',
          durationSeconds: 45,
        },
      ],
    },
  ],
};

function videoUrl(bvid: string, page: number): string {
  return `https://www.bilibili.com/video/${bvid}?p=${page}`;
}

function tick(ms = 2): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function episodeFor(bvid: string) {
  for (const section of COLLECTION.sections) {
    const episode = section.episodes.find((entry) => entry.bvid === bvid);
    if (episode) {
      return episode;
    }
  }
  return undefined;
}

function pagesFor(bvid: string): VideoPartOption[] {
  if (bvid === CURRENT_BVID) {
    return [
      { episodeNumber: 1, title: '第二集 P1', durationSeconds: 60 },
      { episodeNumber: 2, title: '第二集', durationSeconds: 125 },
    ];
  }
  if (bvid === D_BVID) {
    return [
      { episodeNumber: 1, title: '第四集 P1', durationSeconds: 10 },
      { episodeNumber: 2, title: '第四集 P2', durationSeconds: 10 },
      { episodeNumber: 3, title: '第四集', durationSeconds: 30 },
    ];
  }
  const episode = episodeFor(bvid);
  return [
    {
      episodeNumber: episode?.page ?? 1,
      title: episode?.title ?? `${bvid} 标题`,
      durationSeconds: episode?.durationSeconds ?? 30,
    },
  ];
}

function metadataPayload(bvid: string): BiliMetadataPayload {
  const payload = {
    title: `视频 ${bvid}`,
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
    pages: pagesFor(bvid),
    collection: COLLECTION,
    ugc_season: {
      id: COLLECTION.id,
      title: COLLECTION.title,
      sections: COLLECTION.sections,
    },
    cookie: 'SESSDATA=secret-cookie',
  };
  return payload as unknown as BiliMetadataPayload;
}

function metadataSuccess(jobId: string, bvid: string): Bili23WorkerEvent {
  return {
    jobId,
    kind: 'done',
    ok: true,
    outcome: { kind: 'fetch-metadata', metadata: metadataPayload(bvid) },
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

function linkSuccess(jobId: string, canonicalUrl: string): Bili23WorkerEvent {
  const match = /\/video\/(BV[0-9A-Za-z]+)\?p=(\d+)$/.exec(canonicalUrl);
  if (!match) {
    return failure('LINK_PARSE_FAILED', jobId);
  }
  const bvid = match[1]!;
  const episodeNumber = Number(match[2]);
  const episode = episodeFor(bvid);
  if (!episode) {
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
        title: episode.title,
        videoTitle: `视频 ${bvid}`,
        uploader: '测试UP',
        durationSeconds: episode.durationSeconds,
        bvid,
        episodeNumber,
      },
      artifacts: [],
    },
  };
}

function legacyMetadataWithoutCollection(): TaskVideoMetadata {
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

describe('task detail collection flow', () => {
  let directory: string;
  let taskRoot: string;
  let settingsStore: SettingsStore;
  let taskStore: TaskStore;

  beforeEach(async () => {
    directory = await fs.mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'video2knowledge-collection-flow-'),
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

  it('caches a collection for a legacy task, batch creates missing episodes in one lane, and preserves reuse/title semantics', async () => {
    const requests: Bili23JobRequest[] = [];
    let activeStageJobs = 0;
    let maxActiveStageJobs = 0;
    const runJob = async (
      request: Bili23JobRequest,
    ): Promise<Bili23WorkerEvent> => {
      requests.push(request);
      if (request.kind === 'fetch-metadata') {
        return metadataSuccess(request.jobId, request.bvid);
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
          return linkSuccess(request.jobId, request.canonicalUrl);
        }
        return failure('NETWORK_ERROR', request.jobId);
      } finally {
        activeStageJobs -= 1;
      }
    };
    const { orchestration, invoke } = registerIpc(runJob);

    const seededCurrent = await taskStore.createTask(CURRENT_URL);
    expect(seededCurrent.ok).toBe(true);
    if (!seededCurrent.ok) {
      return;
    }
    const currentId = seededCurrent.task.id;
    await taskStore.patchTask(currentId, (task) => {
      task.metadata = legacyMetadataWithoutCollection();
      return task;
    });
    const currentFile = path.join(taskRoot, currentId, 'task.json');

    const seededExisting = await taskStore.createTask(videoUrl(A_BVID, 1));
    expect(seededExisting.ok).toBe(true);
    if (!seededExisting.ok) {
      return;
    }
    const aId = seededExisting.task.id;
    await taskStore.patchTask(aId, (task) => {
      task.metadata = legacyMetadataWithoutCollection();
      return task;
    });
    const aFile = path.join(taskRoot, aId, 'task.json');
    const aBefore = await fs.readFile(aFile, 'utf8');

    const refreshed = (await invoke('tasks:refreshMetadata', currentId)) as
      | { ok: true; task: TaskRecord }
      | { ok: false; code: string; message?: string };
    expect(refreshed).toMatchObject({ ok: true });
    if (!refreshed.ok) {
      return;
    }
    expect(refreshed.task.metadata?.pages).toEqual(pagesFor(CURRENT_BVID));
    expect(refreshed.task.metadata?.collection).toEqual(COLLECTION);
    expect('ugc_season' in (refreshed.task.metadata ?? {})).toBe(false);
    expect('cookie' in (refreshed.task.metadata ?? {})).toBe(false);
    expect(refreshed.task.source.title).toBe('');
    expect(refreshed.task.source.videoTitle).toBeUndefined();
    const currentAfterRefresh = await fs.readFile(currentFile, 'utf8');
    expect(currentAfterRefresh).not.toContain('ugc_season');
    expect(currentAfterRefresh).not.toContain('SESSDATA');
    expect(JSON.parse(currentAfterRefresh)).toMatchObject({
      schemaVersion: 1,
      metadata: {
        pages: pagesFor(CURRENT_BVID),
        collection: COLLECTION,
      },
    });
    const metadataRequestsAfterRefresh = requests.filter(
      (request) => request.kind === 'fetch-metadata',
    );
    expect(
      metadataRequestsAfterRefresh.map((request) =>
        request.kind === 'fetch-metadata' ? request.bvid : '',
      ),
    ).toEqual([CURRENT_BVID]);

    const originalCreate = taskStore.createTask.bind(taskStore);
    let failDOnce = true;
    const createSpy = vi
      .spyOn(taskStore, 'createTask')
      .mockImplementation(async (input, now, target) => {
        if (
          failDOnce &&
          target?.bvid === D_BVID &&
          target?.episodeNumber === 3
        ) {
          failDOnce = false;
          return {
            ok: false,
            code: 'TASK_DIRECTORY_FAILED',
            message: 'simulated partial failure',
          };
        }
        return originalCreate(input, now, target);
      });

    const firstBatch = (await invoke('tasks:createCollectionEpisodes', [
      { bvid: A_BVID, page: 1 },
      { bvid: C_BVID, page: 1 },
      { bvid: D_BVID, page: 3 },
      { bvid: E_BVID, page: 1 },
      { bvid: C_BVID, page: 1 },
    ])) as BatchCreateCollectionEpisodesResult;
    expect(firstBatch.ok).toBe(true);
    if (!firstBatch.ok) {
      return;
    }
    expect(
      firstBatch.results.map((entry) => [entry.bvid, entry.page, entry.status]),
    ).toEqual([
      [A_BVID, 1, 'reused'],
      [C_BVID, 1, 'created'],
      [D_BVID, 3, 'failed'],
      [E_BVID, 1, 'created'],
    ]);
    expect(firstBatch.results[0]).toMatchObject({
      status: 'reused',
      task: { id: aId },
    });
    expect(firstBatch.results[2]).toMatchObject({
      status: 'failed',
      code: 'ROOT_UNAVAILABLE',
      message: getDownloadError('ROOT_UNAVAILABLE')!.message,
    });
    const cEntry = firstBatch.results[1]!;
    const eEntry = firstBatch.results[3]!;
    if (cEntry.status === 'failed' || eEntry.status === 'failed') {
      return;
    }
    const cId = cEntry.task.id;
    const eId = eEntry.task.id;
    expect(cEntry.task).toMatchObject({
      canonicalUrl: videoUrl(C_BVID, 1),
      bvid: C_BVID,
      episodeNumber: 1,
    });
    expect(eEntry.task).toMatchObject({
      canonicalUrl: videoUrl(E_BVID, 1),
      bvid: E_BVID,
      episodeNumber: 1,
    });
    expect(await fs.readFile(aFile, 'utf8')).toBe(aBefore);
    expect(await fs.readFile(currentFile, 'utf8')).toBe(currentAfterRefresh);

    await orchestration.settle();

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
      ['environment', videoUrl(C_BVID, 1)],
      ['link', videoUrl(C_BVID, 1)],
      ['material', videoUrl(C_BVID, 1)],
      ['environment', videoUrl(E_BVID, 1)],
      ['link', videoUrl(E_BVID, 1)],
      ['material', videoUrl(E_BVID, 1)],
    ]);

    const cDetail = (await invoke('tasks:get', cId)) as {
      ok: true;
      task: TaskRecord;
    };
    expect(cDetail.task.metadata?.pages).toEqual(pagesFor(C_BVID));
    expect(cDetail.task.metadata?.collection).toEqual(COLLECTION);
    expect(cDetail.task.source.title).toBe('第三集');
    expect(cDetail.task.source.videoTitle).toBe(`视频 ${C_BVID}`);
    expect(cDetail.task.source.input).toBe(videoUrl(C_BVID, 1));
    expect(cDetail.task.source.videoTitle).not.toBe(COLLECTION_TITLE);

    const listAfterFirst = (await invoke('tasks:list')) as {
      tasks: TaskSummary[];
      skipped: unknown[];
    };
    expect(listAfterFirst.skipped).toEqual([]);
    expect(listAfterFirst.tasks.map((task) => task.id).sort()).toEqual(
      [currentId, aId, cId, eId].sort(),
    );
    expect(
      listAfterFirst.tasks.find((task) => task.id === currentId),
    ).toMatchObject({
      canonicalUrl: CURRENT_URL,
      metadata: {
        pages: pagesFor(CURRENT_BVID),
        collection: COLLECTION,
      },
    });
    expect(listAfterFirst.tasks.find((task) => task.id === cId)).toMatchObject({
      canonicalUrl: videoUrl(C_BVID, 1),
      title: '第三集',
      videoTitle: `视频 ${C_BVID}`,
      metadata: { collection: COLLECTION },
    });
    expect((await fs.readdir(taskRoot)).sort()).toEqual(
      [currentId, aId, cId, eId].sort(),
    );

    const cFile = path.join(taskRoot, cId, 'task.json');
    const cBeforeRetry = await fs.readFile(cFile, 'utf8');
    createSpy.mockRestore();
    const requestsBeforeRetry = requests.length;

    const retry = (await invoke('tasks:createCollectionEpisodes', [
      { bvid: D_BVID, page: 3 },
      { bvid: C_BVID, page: 1 },
    ])) as BatchCreateCollectionEpisodesResult;
    expect(retry.ok).toBe(true);
    if (!retry.ok) {
      return;
    }
    expect(
      retry.results.map((entry) => [entry.bvid, entry.page, entry.status]),
    ).toEqual([
      [D_BVID, 3, 'created'],
      [C_BVID, 1, 'reused'],
    ]);
    const dEntry = retry.results[0]!;
    if (dEntry.status === 'failed') {
      return;
    }
    const dId = dEntry.task.id;
    expect(retry.results[1]).toMatchObject({
      status: 'reused',
      task: { id: cId },
    });
    expect(dEntry.task).toMatchObject({
      canonicalUrl: videoUrl(D_BVID, 3),
      bvid: D_BVID,
      episodeNumber: 3,
    });
    expect(await fs.readFile(cFile, 'utf8')).toBe(cBeforeRetry);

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
      ['environment', videoUrl(D_BVID, 3)],
      ['link', videoUrl(D_BVID, 3)],
      ['material', videoUrl(D_BVID, 3)],
    ]);

    const dDetail = (await invoke('tasks:get', dId)) as {
      ok: true;
      task: TaskRecord;
    };
    expect(dDetail.task.metadata?.pages).toEqual(pagesFor(D_BVID));
    expect(dDetail.task.metadata?.collection).toEqual(COLLECTION);
    expect(dDetail.task.source.title).toBe('第四集');
    expect(dDetail.task.source.videoTitle).toBe(`视频 ${D_BVID}`);
    expect(dDetail.task.source.input).toBe(videoUrl(D_BVID, 3));

    expect(await fs.readFile(currentFile, 'utf8')).toBe(currentAfterRefresh);
    expect(await fs.readFile(aFile, 'utf8')).toBe(aBefore);
    expect(await fs.readFile(cFile, 'utf8')).toBe(cBeforeRetry);
    const finalDirectories = (await fs.readdir(taskRoot)).sort();
    expect(finalDirectories).toEqual([currentId, aId, cId, eId, dId].sort());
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

    const finalList = (await invoke('tasks:list')) as {
      tasks: TaskSummary[];
      skipped: unknown[];
    };
    expect(finalList.skipped).toEqual([]);
    expect(finalList.tasks.map((task) => task.canonicalUrl).sort()).toEqual(
      [
        CURRENT_URL,
        videoUrl(A_BVID, 1),
        videoUrl(C_BVID, 1),
        videoUrl(D_BVID, 3),
        videoUrl(E_BVID, 1),
      ].sort(),
    );
    for (const id of [currentId, cId, eId, dId]) {
      expect(
        finalList.tasks.find((task) => task.id === id)?.metadata?.collection,
      ).toEqual(COLLECTION);
    }
    expect(finalList.tasks).toHaveLength(5);

    const metadataRequests = requests.filter(
      (request) => request.kind === 'fetch-metadata',
    );
    expect(
      metadataRequests.map((request) =>
        request.kind === 'fetch-metadata' ? request.bvid : '',
      ),
    ).toEqual([CURRENT_BVID, C_BVID, E_BVID, D_BVID]);
    for (const request of metadataRequests) {
      expect(Object.keys(request).sort()).toEqual(['bvid', 'jobId', 'kind']);
      expect(JSON.stringify(request)).not.toContain('cookie');
      expect(JSON.stringify(request)).not.toContain('SESSDATA');
    }
    expect(
      metadataRequests.some(
        (request) =>
          request.kind === 'fetch-metadata' && request.bvid === A_BVID,
      ),
    ).toBe(false);
  });
});
