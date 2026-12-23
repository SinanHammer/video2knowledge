import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, dialog, ipcMain } from 'electron';
import { SettingsStore } from '../pipeline/settings-store.js';
import { TaskStore } from '../pipeline/task-store.js';
import { registerLocalIpc } from './ipc.js';
import {
  configureRendererScheme,
  registerRendererProtocol,
} from './protocol.js';
import { startApplicationShell } from './window.js';

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));

configureRendererScheme();

void startApplicationShell(async () => {
  const rendererRoot = path.resolve(
    currentDirectory,
    '..',
    'renderer',
    'main_window',
  );
  registerRendererProtocol(rendererRoot);

  const settingsStore = new SettingsStore(
    path.join(app.getPath('userData'), 'settings.json'),
  );
  const taskStore = new TaskStore(async () => {
    const settings = await settingsStore.load();
    if (!settings.ok || settings.value.taskRootPath === '') {
      throw new Error('尚未选择任务根目录。');
    }
    return settings.value.taskRootPath;
  });

  const allowedOrigins = MAIN_WINDOW_VITE_DEV_SERVER_URL
    ? [new URL(MAIN_WINDOW_VITE_DEV_SERVER_URL).origin]
    : ['app://video2knowledge'];

  registerLocalIpc({
    ipcMain,
    settingsStore,
    taskStore,
    chooseDirectory: async () => {
      const result = await dialog.showOpenDialog({
        properties: ['openDirectory', 'createDirectory'],
      });
      return {
        canceled: result.canceled,
        filePaths: result.filePaths,
      };
    },
    allowedOrigins,
  });
});
