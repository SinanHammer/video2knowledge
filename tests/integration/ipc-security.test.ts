import { mkdtemp, rm } from 'node:fs/promises';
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
      'settings:chooseTaskRoot',
      'settings:get',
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
      'chooseTaskRoot',
      'createTask',
      'getSettings',
      'getTask',
      'listTasks',
    ]);
    expect(invoke).not.toHaveBeenCalled();
    expect(api).not.toHaveProperty('ipcRenderer');
  });
});
