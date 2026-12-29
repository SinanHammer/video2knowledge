import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerLocalIpc } from '../../src/main/ipc.js';
import { TaskOrchestration } from '../../src/main/task-orchestration.js';
import { getDownloadError } from '../../src/shared/download-contracts.js';
import type { Bili23WorkerEvent } from '../../src/shared/download-contracts.js';
import { SettingsStore } from '../../src/pipeline/settings-store.js';
import { TaskStore } from '../../src/pipeline/task-store.js';
import { probePartsSingleEvent } from '../helpers/direct-create.js';

interface Handler {
  (
    event: { senderFrame: { origin: string } },
    ...args: unknown[]
  ): Promise<unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function createRecordingOrchestration(taskStore: TaskStore) {
  const jobs: string[] = [];
  const orchestration = new TaskOrchestration({
    taskStore,
    runJob: async (request): Promise<Bili23WorkerEvent> => {
      jobs.push(request.jobId);
      const probeParts = probePartsSingleEvent(request);
      if (probeParts) {
        return probeParts;
      }
      return {
        jobId: request.jobId,
        kind: 'done',
        ok: false,
        error: getDownloadError('NETWORK_ERROR')!,
        artifacts: [],
      };
    },
  });
  return { orchestration, jobs };
}

describe('project skeleton local task flow', () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'video2knowledge-local-flow-'),
    );
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  async function createContext() {
    const handlers = new Map<string, Handler>();
    const settingsStore = new SettingsStore(
      path.join(directory, 'settings.json'),
    );
    const taskStore = new TaskStore(async () => {
      const settings = await settingsStore.load();
      if (!settings.ok || settings.value.taskRootPath === '') {
        throw new Error('missing task root');
      }
      return settings.value.taskRootPath;
    });
    let nextDirectory = '';
    let canceled = true;
    const { orchestration, jobs } = createRecordingOrchestration(taskStore);

    registerLocalIpc({
      ipcMain: {
        handle(channel, listener) {
          handlers.set(channel, listener);
        },
      },
      settingsStore,
      taskStore,
      taskOrchestration: orchestration,
      chooseDirectory: async () => ({
        canceled,
        filePaths: canceled ? [] : [nextDirectory],
      }),
      allowedOrigins: ['file://'],
    });

    const call = async (channel: string, ...args: unknown[]) => {
      const handler = handlers.get(channel);
      if (!handler) {
        throw new Error(`Missing IPC handler: ${channel}`);
      }
      return handler({ senderFrame: { origin: 'file://' } }, ...args);
    };

    return {
      canceledGetter: () => canceled,
      call,
      canceledSetter: (value: boolean) => {
        canceled = value;
      },
      directorySetter: (value: string) => {
        nextDirectory = value;
      },
      handlers,
      orchestration,
      jobs,
    };
  }

  it('walks the local creation, stage chain and restart path with a fake runner', async () => {
    const context = await createContext();

    await expect(context.call('settings:get')).resolves.toEqual(
      expect.objectContaining({ ok: false, status: 'missing' }),
    );

    context.canceledSetter(true);
    await expect(context.call('settings:chooseTaskRoot')).resolves.toEqual(
      expect.objectContaining({ ok: false, code: 'SELECTION_CANCELED' }),
    );
    await expect(context.call('settings:get')).resolves.toEqual(
      expect.objectContaining({ ok: false, status: 'missing' }),
    );

    const taskRoot = path.join(directory, 'tasks');
    context.canceledSetter(false);
    context.directorySetter(taskRoot);
    await expect(
      context.call('settings:chooseTaskRoot'),
    ).resolves.toMatchObject({
      ok: true,
    });

    const first = await context.call('tasks:create', 'BV12345678901');
    expect(first).toMatchObject({ ok: true, created: true });
    if (!isRecord(first) || !first.ok) {
      throw new Error('Expected first task to be created.');
    }
    const firstTask = first.task as Record<string, unknown>;
    expect(firstTask.bvid).toBe('BV12345678901');
    expect(firstTask.currentStage).toBe('environment');
    await context.orchestration.settle();

    const detail = await context.call('tasks:get', firstTask.id);
    expect(detail).toMatchObject({ ok: true });
    if (!isRecord(detail) || !detail.ok) {
      throw new Error('Expected task detail.');
    }
    const detailTask = detail.task as Record<string, unknown>;
    expect(detailTask.stages).toHaveLength(7);
    const stageList = detailTask.stages as Array<{
      name: string;
      status: string;
      code: string | null;
    }>;
    expect(
      stageList.every((stage) =>
        stage.name === 'environment'
          ? stage.status === 'failed' && stage.code === 'NETWORK_ERROR'
          : stage.status === 'pending',
      ),
    ).toBe(true);

    const jobsBeforeDuplicate = context.jobs.length;
    const duplicate = await context.call(
      'tasks:create',
      'https://www.bilibili.com/video/BV12345678901?p=1',
    );
    expect(duplicate).toMatchObject({ ok: true, created: false });
    if (!isRecord(duplicate) || !duplicate.ok) {
      throw new Error('Expected duplicate create result.');
    }
    expect((duplicate.task as Record<string, unknown>).id).toBe(firstTask.id);
    await context.orchestration.settle();
    expect(context.jobs).toHaveLength(jobsBeforeDuplicate);

    await context.call('tasks:create', 'BV12345678902');
    await context.orchestration.settle();
    const listed = await context.call('tasks:list');
    expect(listed).toEqual(
      expect.objectContaining({
        skipped: [],
      }),
    );
    if (!isRecord(listed)) {
      throw new Error('Expected list result.');
    }
    expect(
      (listed.tasks as Array<{ bvid: string }>).map((task) => task.bvid),
    ).toEqual(['BV12345678902', 'BV12345678901']);
    await context.orchestration.settle();

    const corruptDirectory = path.join(taskRoot, 'broken');
    await mkdir(corruptDirectory);
    await writeFile(
      path.join(corruptDirectory, 'task.json'),
      '{ broken',
      'utf8',
    );

    const restartHandlers = new Map<string, Handler>();
    const restartedSettingsStore = new SettingsStore(
      path.join(directory, 'settings.json'),
    );
    const restartedTaskStore = new TaskStore(async () => {
      const settings = await restartedSettingsStore.load();
      if (!settings.ok) {
        throw new Error('missing settings');
      }
      return settings.value.taskRootPath;
    });
    const restartedOrchestration =
      createRecordingOrchestration(restartedTaskStore).orchestration;
    registerLocalIpc({
      ipcMain: {
        handle(channel, listener) {
          restartHandlers.set(channel, listener);
        },
      },
      settingsStore: restartedSettingsStore,
      taskStore: restartedTaskStore,
      taskOrchestration: restartedOrchestration,
      chooseDirectory: vi.fn(async () => ({ canceled: true, filePaths: [] })),
      allowedOrigins: ['file://'],
    });
    const restartList = await restartHandlers.get('tasks:list')?.({
      senderFrame: { origin: 'file://' },
    });

    expect(restartList).toMatchObject({
      tasks: [{ bvid: 'BV12345678902' }, { bvid: 'BV12345678901' }],
    });
    await restartedOrchestration.settle();
  });
});
