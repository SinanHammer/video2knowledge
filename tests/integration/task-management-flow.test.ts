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
import type { TaskRecord, TaskSummary } from '../../src/shared/task-schema.js';
import { probePartsSingleEvent } from '../helpers/direct-create.js';

interface RegisteredHandler {
  channel: string;
  listener: (
    event: { senderFrame: { origin: string } | null },
    ...args: unknown[]
  ) => Promise<unknown>;
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function tick(ms = 2): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(
  predicate: () => boolean | Promise<boolean>,
  timeoutMs = 10_000,
): Promise<void> {
  const start = Date.now();
  while (!(await predicate())) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('waitFor timed out');
    }
    await tick();
  }
}

async function exists(target: string): Promise<boolean> {
  try {
    await fs.stat(target);
    return true;
  } catch {
    return false;
  }
}

function metadataPayload(
  overrides: Partial<BiliMetadataPayload> = {},
): BiliMetadataPayload {
  return {
    title: '元数据标题',
    tid: 230,
    tidV2: 2096,
    mainCategory: '人工智能',
    subCategory: 'AI学习',
    tags: ['科技猎手', '人工智能'],
    uploader: '测试UP',
    publishedAt: '2026-12-01T00:00:00.000Z',
    durationSeconds: 120,
    stats: { views: 100, likes: 10, danmaku: 5 },
    description: '这是简介',
    pages: [{ episodeNumber: 1, title: '正片', durationSeconds: 120 }],
    collection: null,
    ...overrides,
  };
}

function metadataSuccess(
  jobId: string,
  payload: BiliMetadataPayload,
): Bili23WorkerEvent {
  return {
    jobId,
    kind: 'done',
    ok: true,
    outcome: { kind: 'fetch-metadata', metadata: payload },
  };
}

function metadataFailure(jobId: string): Bili23WorkerEvent {
  return {
    jobId,
    kind: 'done',
    ok: false,
    error: getDownloadError('METADATA_FETCH_FAILED')!,
    artifacts: [],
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

function environmentSuccess(): Bili23WorkerEvent {
  return {
    jobId: 'job',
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

function linkSuccess(bvid: string, title = '链接标题'): Bili23WorkerEvent {
  return {
    jobId: 'job',
    kind: 'done',
    ok: true,
    outcome: {
      kind: 'run-stage',
      stage: 'link',
      message: null,
      metadata: {
        title,
        videoTitle: title,
        uploader: '链接UP',
        durationSeconds: 2400,
        bvid,
        episodeNumber: 1,
      },
      artifacts: [],
    },
  };
}

function bvidOf(request: Bili23JobRequest & { kind: 'run-stage' }): string {
  return /video\/([^?]+)/.exec(request.canonicalUrl)?.[1] ?? 'BV0000000000';
}

describe('task management flow', () => {
  let directory: string;
  let taskRoot: string;
  let settingsStore: SettingsStore;
  let taskStore: TaskStore;

  beforeEach(async () => {
    directory = await fs.mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'video2knowledge-flow-'),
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

  it('fetches metadata after link, backfills old tasks in FIFO order, and persists rename/clear', async () => {
    const metadataRequests: string[] = [];
    const metadataPending: Array<{
      bvid: string;
      deferred: Deferred<Bili23WorkerEvent>;
    }> = [];
    const stageRequests: string[] = [];
    const runJob = (request: Bili23JobRequest): Promise<Bili23WorkerEvent> => {
      const probeParts = probePartsSingleEvent(request);
      if (probeParts) {
        return Promise.resolve(probeParts);
      }
      if (request.kind === 'fetch-metadata') {
        metadataRequests.push(request.bvid);
        const pending = deferred<Bili23WorkerEvent>();
        metadataPending.push({ bvid: request.bvid, deferred: pending });
        return pending.promise;
      }
      if (request.kind !== 'run-stage') {
        return Promise.resolve(failure('UNEXPECTED_JOB'));
      }
      stageRequests.push(request.stage);
      if (request.stage === 'environment') {
        return Promise.resolve(environmentSuccess());
      }
      if (request.stage === 'link') {
        return Promise.resolve(linkSuccess(bvidOf(request)));
      }
      return Promise.resolve(failure('NETWORK_ERROR'));
    };
    const { orchestration, invoke } = registerIpc(runJob);

    const oldCreated = await taskStore.createTask(
      'BV12345678902',
      new Date('2026-01-01T00:00:00.000Z'),
    );
    expect(oldCreated.ok).toBe(true);
    if (!oldCreated.ok) {
      return;
    }
    const oldId = oldCreated.task.id;

    const created = await invoke('tasks:create', 'BV12345678901');
    expect(created).toEqual(expect.objectContaining({ ok: true }));
    const newId = (created as { ok: true; task: TaskSummary }).task.id;

    await waitFor(
      () =>
        metadataPending.length === 1 &&
        metadataPending[0]!.bvid === 'BV12345678901',
    );
    expect(stageRequests).toContain('link');
    await waitFor(() => stageRequests.includes('material'));

    const listedBefore = (await invoke('tasks:list')) as {
      tasks: TaskSummary[];
    };
    expect(listedBefore.tasks.map((task) => task.id).sort()).toEqual(
      [oldId, newId].sort(),
    );
    expect(
      listedBefore.tasks.every((task) => task.metadata === undefined),
    ).toBe(true);
    await tick();
    expect(metadataRequests).toEqual(['BV12345678901']);

    metadataPending[0]!.deferred.resolve(
      metadataSuccess('metadata-new', metadataPayload()),
    );
    await waitFor(() => metadataPending.length === 2);
    expect(metadataRequests).toEqual(['BV12345678901', 'BV12345678902']);
    const storedNew = await taskStore.getTask(newId);
    expect(storedNew?.metadata?.status).toBe('ok');
    expect(storedNew?.metadata?.mainCategory).toBe('人工智能');
    expect(storedNew?.metadata?.tags).toEqual(['科技猎手', '人工智能']);

    metadataPending[1]!.deferred.resolve(
      metadataSuccess(
        'metadata-old',
        metadataPayload({
          mainCategory: '知识',
          subCategory: '社科·法律·心理',
          tags: ['历史'],
          uploader: '旧UP',
        }),
      ),
    );
    await waitFor(
      async () => (await taskStore.getTask(oldId))?.metadata?.status === 'ok',
    );
    await orchestration.settle();

    const listed = (await invoke('tasks:list')) as { tasks: TaskSummary[] };
    const newSummary = listed.tasks.find((task) => task.id === newId);
    const oldSummary = listed.tasks.find((task) => task.id === oldId);
    expect(newSummary?.status).toBe('failed');
    expect(newSummary?.metadata?.mainCategory).toBe('人工智能');
    expect(oldSummary?.status).toBe('pending');
    expect(oldSummary?.metadata?.uploader).toBe('旧UP');
    expect(
      listed.tasks
        .filter((task) =>
          task.metadata?.tags.some((tag) =>
            tag.toLowerCase().includes('人工智能'),
          ),
        )
        .map((task) => task.id),
    ).toEqual([newId]);
    expect(
      listed.tasks
        .filter((task) => task.metadata?.mainCategory === '知识')
        .map((task) => task.id),
    ).toEqual([oldId]);

    const renamed = await invoke('tasks:rename', newId, '  新   名称  ');
    expect(renamed).toEqual(expect.objectContaining({ ok: true }));
    const renamedTask = (renamed as { ok: true; task: TaskSummary }).task;
    expect(renamedTask.displayName).toBe('新 名称');
    expect(renamedTask.title).toBe('链接标题');
    expect(renamedTask.bvid).toBe('BV12345678901');
    const storedRenamed = await taskStore.getTask(newId);
    expect(storedRenamed?.displayName).toBe('新 名称');
    expect(storedRenamed?.source.title).toBe('链接标题');
    expect(storedRenamed?.id).toBe(newId);
    expect(await exists(path.join(taskRoot, newId))).toBe(true);

    const cleared = await invoke('tasks:rename', newId, '   ');
    expect(cleared).toEqual(expect.objectContaining({ ok: true }));
    const clearedTask = (cleared as { ok: true; task: TaskSummary }).task;
    expect(clearedTask.displayName).toBeUndefined();
    const storedCleared = await taskStore.getTask(newId);
    expect(storedCleared).toBeDefined();
    expect('displayName' in storedCleared!).toBe(false);
    expect(storedCleared?.source.title).toBe('链接标题');
  });

  it('rejects delete while a stage runs, removes the directory after completion, and does not rebuild from in-flight or queued metadata writes', async () => {
    const environmentPending = deferred<Bili23WorkerEvent>();
    const metadataPending: Array<{
      bvid: string;
      deferred: Deferred<Bili23WorkerEvent>;
    }> = [];
    const metadataRequests: string[] = [];
    const runJob = (request: Bili23JobRequest): Promise<Bili23WorkerEvent> => {
      const probeParts = probePartsSingleEvent(request);
      if (probeParts) {
        return Promise.resolve(probeParts);
      }
      if (request.kind === 'fetch-metadata') {
        metadataRequests.push(request.bvid);
        const pending = deferred<Bili23WorkerEvent>();
        metadataPending.push({ bvid: request.bvid, deferred: pending });
        return pending.promise;
      }
      if (request.kind !== 'run-stage') {
        return Promise.resolve(failure('UNEXPECTED_JOB'));
      }
      if (request.stage === 'environment') {
        return environmentPending.promise;
      }
      if (request.stage === 'link') {
        return Promise.resolve(linkSuccess(bvidOf(request)));
      }
      return Promise.resolve(failure('NETWORK_ERROR'));
    };
    const { orchestration, invoke } = registerIpc(runJob);

    const created = await invoke('tasks:create', 'BV12345678901');
    expect(created).toEqual(expect.objectContaining({ ok: true }));
    const taskAId = (created as { ok: true; task: TaskSummary }).task.id;
    const taskADir = path.join(taskRoot, taskAId);
    await waitFor(async () => {
      const stored = await taskStore.getTask(taskAId);
      return (
        stored?.stages.find((stage) => stage.name === 'environment')?.status ===
        'running'
      );
    });

    const busyDelete = await invoke('tasks:delete', taskAId);
    expect(busyDelete).toEqual(
      expect.objectContaining({ ok: false, code: 'STAGE_BUSY' }),
    );
    expect(await exists(taskADir)).toBe(true);

    environmentPending.resolve(environmentSuccess());
    await waitFor(
      () =>
        metadataPending.length === 1 &&
        metadataPending[0]!.bvid === 'BV12345678901',
    );
    await waitFor(
      async () =>
        (await taskStore.getTask(taskAId))?.stages.find(
          (stage) => stage.name === 'material',
        )?.status === 'failed' &&
        !(await exists(path.join(taskADir, 'task.lock'))),
    );
    await tick(5);

    const taskBCreated = await taskStore.createTask(
      'BV12345678902',
      new Date('2026-02-01T00:00:00.000Z'),
    );
    expect(taskBCreated.ok).toBe(true);
    if (!taskBCreated.ok) {
      return;
    }
    const taskBId = taskBCreated.task.id;
    const taskBDir = path.join(taskRoot, taskBId);
    const listed = (await invoke('tasks:list')) as { tasks: TaskSummary[] };
    expect(listed.tasks.map((task) => task.id)).toEqual(
      expect.arrayContaining([taskAId, taskBId]),
    );
    await tick();
    expect(metadataRequests).toEqual(['BV12345678901']);

    const deleteB = await invoke('tasks:delete', taskBId);
    expect(deleteB).toEqual({ ok: true });
    expect(await exists(taskBDir)).toBe(false);

    const deleteA = await invoke('tasks:delete', taskAId);
    expect(deleteA).toEqual({ ok: true });
    expect(await exists(taskADir)).toBe(false);

    metadataPending[0]!.deferred.resolve(
      metadataSuccess('metadata-a', metadataPayload()),
    );
    await orchestration.settle();

    expect(metadataRequests).toEqual(['BV12345678901']);
    expect(await exists(taskADir)).toBe(false);
    expect(await exists(taskBDir)).toBe(false);
    expect(await taskStore.getTask(taskAId)).toBeUndefined();
    expect(await taskStore.getTask(taskBId)).toBeUndefined();
  });

  it('keeps cached metadata and stage state when manual refresh fails', async () => {
    let refreshCount = 0;
    let metadataFailureCount = 0;
    const runJob = (request: Bili23JobRequest): Promise<Bili23WorkerEvent> => {
      const probeParts = probePartsSingleEvent(request);
      if (probeParts) {
        return Promise.resolve(probeParts);
      }
      if (request.kind === 'fetch-metadata') {
        refreshCount += 1;
        if (refreshCount === 1) {
          return Promise.resolve(
            metadataSuccess(
              request.jobId,
              metadataPayload({
                tags: ['缓存标签'],
                stats: { views: 321, likes: 45, danmaku: 6 },
              }),
            ),
          );
        }
        metadataFailureCount += 1;
        return Promise.resolve(metadataFailure(request.jobId));
      }
      return Promise.resolve(failure('UNEXPECTED_JOB'));
    };
    const { orchestration, invoke } = registerIpc(runJob);
    const created = await taskStore.createTask(
      'BV12345678903',
      new Date('2026-03-01T00:00:00.000Z'),
    );
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    const taskId = created.task.id;

    const first = await invoke('tasks:refreshMetadata', taskId);
    expect(first).toEqual(expect.objectContaining({ ok: true }));
    const firstTask = (first as { ok: true; task: TaskRecord }).task;
    expect(firstTask.metadata?.status).toBe('ok');
    const stagesBefore = structuredClone(firstTask.stages);
    const fetchedAtBefore = firstTask.metadata?.fetchedAt;
    await tick(5);

    const second = await invoke('tasks:refreshMetadata', taskId);
    expect(second).toEqual(
      expect.objectContaining({ ok: false, code: 'METADATA_FETCH_FAILED' }),
    );
    expect(refreshCount).toBe(2);
    expect(metadataFailureCount).toBe(1);

    const stored = await taskStore.getTask(taskId);
    expect(stored?.metadata?.status).toBe('failed');
    expect(stored?.metadata?.errorCode).toBe('METADATA_FETCH_FAILED');
    expect(stored?.metadata?.fetchedAt).toBe(fetchedAtBefore);
    expect(stored?.metadata?.mainCategory).toBe('人工智能');
    expect(stored?.metadata?.subCategory).toBe('AI学习');
    expect(stored?.metadata?.tags).toEqual(['缓存标签']);
    expect(stored?.metadata?.uploader).toBe('测试UP');
    expect(stored?.metadata?.stats).toEqual({
      views: 321,
      likes: 45,
      danmaku: 6,
    });
    expect(stored?.stages).toEqual(stagesBefore);
    expect(await exists(path.join(taskRoot, taskId))).toBe(true);
    await orchestration.settle();
  });
});
