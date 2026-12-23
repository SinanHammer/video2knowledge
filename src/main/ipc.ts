import type { SettingsStore } from '../pipeline/settings-store.js';
import type { TaskStore } from '../pipeline/task-store.js';
import { createLocalTask } from './task-orchestration-seed.js';
import { toTaskSummary } from '../shared/task-schema.js';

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

const TASK_ID_PATTERN =
  /^\d{8}T\d{6}-BV[0-9A-Za-z]+-p[1-9]\d*(?:-[0-9a-f]{6})?$/;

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

function settingsErrorCode(status: string): string {
  switch (status) {
    case 'missing':
      return 'SETTINGS_MISSING';
    case 'corrupt':
      return 'SETTINGS_CORRUPT';
    case 'future-version':
      return 'SETTINGS_TOO_NEW';
    case 'root-unavailable':
      return 'ROOT_UNAVAILABLE';
    default:
      return 'SETTINGS_UNAVAILABLE';
  }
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

      return dependencies.settingsStore.saveTaskRoot(
        selection.filePaths[0] ?? '',
      );
    }),
  );

  dependencies.ipcMain.handle('settings:repairCorrupt', (event) =>
    trusted(event, () => dependencies.settingsStore.repairCorruptSettings()),
  );

  dependencies.ipcMain.handle('settings:archiveFutureVersion', (event) =>
    trusted(event, () => dependencies.settingsStore.archiveFutureVersion()),
  );

  dependencies.ipcMain.handle('tasks:create', (event, source: unknown) =>
    trusted(
      event,
      async (input) => {
        if (typeof input !== 'string') {
          return { ok: false, code: 'INVALID_SOURCE' };
        }
        const load = await dependencies.settingsStore.load();
        if (!load.ok) {
          return { ok: false, code: settingsErrorCode(load.status) };
        }

        const result = await createLocalTask(dependencies.taskStore, {
          input,
        });
        return result.ok
          ? { ...result, task: toTaskSummary(result.task) }
          : result;
      },
      source,
    ),
  );

  dependencies.ipcMain.handle('tasks:list', (event) =>
    trusted(event, () => dependencies.taskStore.listTasks()),
  );

  dependencies.ipcMain.handle('tasks:get', (event, taskId: unknown) =>
    trusted(
      event,
      async (id) => {
        if (typeof id !== 'string' || !TASK_ID_PATTERN.test(id)) {
          return { ok: false, code: 'INVALID_TASK_ID' };
        }
        const listed = await dependencies.taskStore.listTasks();
        if (!listed.tasks.some((task) => task.id === id)) {
          return { ok: false, code: 'TASK_NOT_FOUND' };
        }
        const task = await dependencies.taskStore.getTask(id);
        return task
          ? { ok: true, task }
          : { ok: false, code: 'TASK_NOT_FOUND' };
      },
      taskId,
    ),
  );
}
