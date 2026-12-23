import type { SettingsStore } from '../pipeline/settings-store.js';
import type { TaskStore } from '../pipeline/task-store.js';
import { createLocalTask } from './task-orchestration-seed.js';

interface IpcEvent {
  senderFrame: { origin: string } | null;
}

type IpcListener = (event: IpcEvent, ...args: unknown[]) => Promise<unknown>;

interface IpcMainLike {
  handle(channel: string, listener: IpcListener): void;
}

export interface DirectorySelection {
  canceled: boolean;
  filePaths: string[];
}

export interface IpcDependencies {
  ipcMain: IpcMainLike;
  settingsStore: SettingsStore;
  taskStore: TaskStore;
  chooseDirectory: () => Promise<DirectorySelection>;
  allowedOrigins: string[];
}

function isTrusted(event: IpcEvent, allowedOrigins: string[]): boolean {
  return (
    event.senderFrame !== null &&
    allowedOrigins.includes(event.senderFrame.origin)
  );
}

function onlyLocal<T extends unknown[]>(
  event: IpcEvent,
  allowedOrigins: string[],
  handler: (...args: T) => Promise<unknown>,
  ...args: T
): Promise<unknown> {
  if (!isTrusted(event, allowedOrigins)) {
    return Promise.resolve({ ok: false, code: 'UNTRUSTED_SENDER' });
  }
  return handler(...args);
}

export function registerLocalIpc(dependencies: IpcDependencies): void {
  const trusted = <T extends unknown[]>(
    event: IpcEvent,
    handler: (...args: T) => Promise<unknown>,
    ...args: T
  ) => onlyLocal(event, dependencies.allowedOrigins, handler, ...args);

  dependencies.ipcMain.handle('settings:get', (event) =>
    trusted(event, () => dependencies.settingsStore.load()),
  );

  dependencies.ipcMain.handle('settings:chooseTaskRoot', (event) =>
    trusted(event, async () => {
      const selection = await dependencies.chooseDirectory();
      if (selection.canceled || selection.filePaths.length === 0) {
        return { ok: false, code: 'SELECTION_CANCELED' };
      }

      const saved = await dependencies.settingsStore.saveTaskRoot(
        selection.filePaths[0] ?? '',
      );
      return saved;
    }),
  );

  dependencies.ipcMain.handle('tasks:create', (event, source: unknown) =>
    trusted(event, async () => {
      if (typeof source !== 'string') {
        return { ok: false, code: 'INVALID_SOURCE' };
      }
      const load = await dependencies.settingsStore.load();
      if (!load.ok) {
        return { ok: false, code: load.status };
      }

      return dependencies.taskStore.createTask(source);
    }),
  );

  dependencies.ipcMain.handle('tasks:list', (event) =>
    trusted(event, () => dependencies.taskStore.listTasks()),
  );

  dependencies.ipcMain.handle('tasks:get', (event, taskId: unknown) =>
    trusted(event, async () => {
      if (typeof taskId !== 'string') {
        return { ok: false, code: 'INVALID_TASK_ID' };
      }
      const task = await dependencies.taskStore.getTask(taskId);
      return task ? { ok: true, task } : { ok: false, code: 'TASK_NOT_FOUND' };
    }),
  );
}

export function createTaskOrchestrationSeed(): typeof createLocalTask {
  return createLocalTask;
}
