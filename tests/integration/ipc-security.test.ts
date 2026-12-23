import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsStore } from '../../src/pipeline/settings-store.js';
import { TaskStore } from '../../src/pipeline/task-store.js';

vi.mock('electron', () => ({
  contextBridge: {
    exposeInMainWorld: vi.fn(),
  },
  ipcRenderer: {
    invoke: vi.fn(),
  },
}));

interface RegisteredHandler {
  channel: string;
  listener: (
    event: { senderFrame: { origin: string } },
    ...args: unknown[]
  ) => Promise<unknown>;
}

async function register() {
  const handlers: RegisteredHandler[] = [];
  const ipcMain = {
    handle: vi.fn(
      (channel: string, listener: RegisteredHandler['listener']) => {
        handlers.push({ channel, listener });
      },
    ),
  };
  const directory = await mkdtemp(
    path.join(process.env.TEMP ?? '/tmp', 'video2knowledge-ipc-'),
  );
  const settingsStore = new SettingsStore(
    path.join(directory, 'settings.json'),
  );
  const taskRoot = path.join(directory, 'tasks');
  await settingsStore.saveTaskRoot(taskRoot);
  const taskStore = new TaskStore(taskRoot);

  return { directory, handlers, ipcMain, settingsStore, taskStore };
}

describe('local IPC security', () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'video2knowledge-ipc-'),
    );
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('registers exactly the approved narrow local channels', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc({
      ipcMain: setup.ipcMain,
      settingsStore: setup.settingsStore,
      taskStore: setup.taskStore,
      chooseDirectory: async () => ({ canceled: true, filePaths: [] }),
      allowedOrigins: ['app://video2knowledge'],
    });

    expect(setup.handlers.map((handler) => handler.channel).sort()).toEqual([
      'settings:archiveFutureVersion',
      'settings:chooseTaskRoot',
      'settings:get',
      'settings:repairCorrupt',
      'tasks:create',
      'tasks:get',
      'tasks:list',
    ]);
  });

  it('rejects IPC messages from a remote sender frame', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc({
      ipcMain: setup.ipcMain,
      settingsStore: setup.settingsStore,
      taskStore: setup.taskStore,
      chooseDirectory: async () => ({ canceled: true, filePaths: [] }),
      allowedOrigins: ['app://video2knowledge'],
    });

    const handler = setup.handlers.find(
      (candidate) => candidate.channel === 'tasks:list',
    );
    expect(handler).toBeDefined();

    const result = await handler?.listener({
      senderFrame: { origin: 'https://chat.deepseek.com' },
    });

    expect(result).toEqual({ ok: false, code: 'UNTRUSTED_SENDER' });
  });

  it('exposes only result-returning methods without Electron internals', async () => {
    const { createPreloadApi } = await import('../../src/preload/index.js');
    const invoke = vi.fn(async () => ({ ok: true }));
    const api = createPreloadApi({ invoke });

    expect(Object.keys(api).sort()).toEqual([
      'archiveFutureVersion',
      'chooseTaskRoot',
      'createTask',
      'getSettings',
      'getTask',
      'listTasks',
      'repairCorrupt',
    ]);
    expect(invoke).not.toHaveBeenCalled();
    expect(api).not.toHaveProperty('ipcRenderer');
  });

  it('exposes explicit corrupt and future-version recovery actions', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc({
      ipcMain: setup.ipcMain,
      settingsStore: setup.settingsStore,
      taskStore: setup.taskStore,
      chooseDirectory: async () => ({ canceled: true, filePaths: [] }),
      allowedOrigins: ['app://video2knowledge'],
    });
    const event = { senderFrame: { origin: 'app://video2knowledge' } };
    const settingsPath = path.join(setup.directory, 'settings.json');
    const repair = setup.handlers.find(
      (handler) => handler.channel === 'settings:repairCorrupt',
    );
    const archive = setup.handlers.find(
      (handler) => handler.channel === 'settings:archiveFutureVersion',
    );

    await writeFile(settingsPath, '{ broken', 'utf8');
    await expect(repair?.listener(event)).resolves.toEqual({ ok: true });
    await expect(setup.settingsStore.load()).resolves.toEqual(
      expect.objectContaining({ ok: false, status: 'missing' }),
    );

    await writeFile(settingsPath, JSON.stringify({ schemaVersion: 2 }), 'utf8');
    await expect(archive?.listener(event)).resolves.toEqual({ ok: true });
    await expect(setup.settingsStore.load()).resolves.toEqual(
      expect.objectContaining({ ok: false, status: 'missing' }),
    );
  });

  it('returns root-unavailable when the configured task root disappears', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc({
      ipcMain: setup.ipcMain,
      settingsStore: setup.settingsStore,
      taskStore: setup.taskStore,
      chooseDirectory: async () => ({ canceled: true, filePaths: [] }),
      allowedOrigins: ['app://video2knowledge'],
    });
    await rm(path.join(setup.directory, 'tasks'), {
      recursive: true,
      force: true,
    });

    const handler = setup.handlers.find(
      (candidate) => candidate.channel === 'settings:get',
    );
    await expect(
      handler?.listener({ senderFrame: { origin: 'app://video2knowledge' } }),
    ).resolves.toEqual(
      expect.objectContaining({ ok: false, status: 'root-unavailable' }),
    );
  });

  it('rejects taskId traversal and returns a task summary on create', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc({
      ipcMain: setup.ipcMain,
      settingsStore: setup.settingsStore,
      taskStore: setup.taskStore,
      chooseDirectory: async () => ({ canceled: true, filePaths: [] }),
      allowedOrigins: ['app://video2knowledge'],
    });
    const event = { senderFrame: { origin: 'app://video2knowledge' } };
    const create = setup.handlers.find(
      (handler) => handler.channel === 'tasks:create',
    );
    const get = setup.handlers.find(
      (handler) => handler.channel === 'tasks:get',
    );

    const created = await create?.listener(event, 'BV12345678901');
    expect(created).toMatchObject({
      ok: true,
      created: true,
      task: { bvid: 'BV12345678901', currentStage: 'environment' },
    });

    await expect(get?.listener(event, '../settings.json')).resolves.toEqual({
      ok: false,
      code: 'INVALID_TASK_ID',
    });
  });
});
