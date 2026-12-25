import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  app,
  BaseWindow,
  dialog,
  ipcMain,
  session,
  utilityProcess,
  WebContentsView,
} from 'electron';
import { SettingsStore } from '../pipeline/settings-store.js';
import { TaskStore } from '../pipeline/task-store.js';
import { TaskOrchestration } from './task-orchestration.js';
import { getDownloadError } from '../shared/download-contracts.js';
import {
  BrowserWorkspace,
  type BrowserViewLike,
  type BrowserSessionLike,
  type BrowserViewCreateOptions,
} from './browser-workspace.js';
import { registerLocalIpc } from './ipc.js';
import {
  configureRendererScheme,
  registerRendererProtocol,
} from './protocol.js';
import { createStageJobRunner } from './stage-job-runner.js';
import {
  startApplicationShell,
  syncLocalViewBounds,
  type CreatedApplicationWindow,
} from './window.js';
import {
  resolveProcessingRulesDir,
  verifyProcessingRulesDir,
} from './app-resources.js';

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

  const rulesDir = resolveProcessingRulesDir({
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    appPath: app.getAppPath(),
  });
  const rulesResult = await verifyProcessingRulesDir(rulesDir);
  if (!rulesResult.ok) {
    // Log-only warning: the task package builder uses the in-code rule mirror,
    // so a missing resource directory must not block the shell from starting.
    console.error(`[resources] ${rulesResult.message}`);
  }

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

  // One utilityProcess per stage job: bounded short jobs, fork/postMessage
  // failures reported as WORKER_CRASHED, and hangs reported as WORKER_TIMEOUT.
  const workerPath = path.join(currentDirectory, 'worker.cjs');
  const runJob = createStageJobRunner({
    fork: (target, args, options) => utilityProcess.fork(target, args, options),
    workerPath,
    fallbackTimeoutMs: (() => {
      const raw = process.env.VIDEO2KNOWLEDGE_STAGE_TIMEOUT_MS;
      return raw === undefined ? undefined : Number(raw);
    })(),
  });

  const taskOrchestration = new TaskOrchestration({
    taskStore,
    runJob,
  });
  await taskOrchestration.initialize();

  // The browser workspace pushes state events only to the local renderer's
  // webContents; the window is created after IPC registration, so the target
  // is resolved per event.
  const browserWorkspace = new BrowserWorkspace({
    settingsStore,
    parent: {
      addChildView: (view) => {
        const window = BaseWindow.getAllWindows()[0];
        window?.contentView.addChildView(view as unknown as WebContentsView);
      },
      removeChildView: (view) => {
        const window = BaseWindow.getAllWindows()[0];
        window?.contentView.removeChildView(view as unknown as WebContentsView);
      },
      focusLocalView: () => {
        const window = BaseWindow.getAllWindows()[0];
        const localView = window?.contentView.children[0] as
          { webContents?: { focus?(): void } } | undefined;
        localView?.webContents?.focus?.();
      },
    },
    createWebContentsView: (options: BrowserViewCreateOptions) =>
      new WebContentsView({
        webPreferences: {
          contextIsolation: options.webPreferences.contextIsolation,
          sandbox: options.webPreferences.sandbox,
          nodeIntegration: options.webPreferences.nodeIntegration,
          session: options.webPreferences.session as never,
        },
      }) as unknown as BrowserViewLike,
    getSession: (partitionKey: string): BrowserSessionLike =>
      session.fromPartition(partitionKey) as unknown as BrowserSessionLike,
    getContentSize: () => {
      const window = BaseWindow.getAllWindows()[0];
      if (!window) {
        return { width: 1280, height: 800 };
      }
      const bounds = window.getContentBounds();
      return { width: bounds.width, height: bounds.height };
    },
    sendState: (state) => {
      const window = BaseWindow.getAllWindows()[0];
      const localView = window?.contentView.children[0] as
        | {
            webContents?: {
              isDestroyed?(): boolean;
              send?(channel: string, ...args: unknown[]): void;
            };
          }
        | undefined;
      const webContents = localView?.webContents;
      if (webContents && !webContents.isDestroyed?.()) {
        webContents.send?.('browser:state', state);
      }
    },
  });

  registerLocalIpc({
    ipcMain,
    settingsStore,
    taskStore,
    taskOrchestration,
    browserWorkspace,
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

  return (window: CreatedApplicationWindow) => {
    syncLocalViewBounds(window, {
      onResize: (bounds) => {
        void browserWorkspace.handleWindowResize({
          width: bounds.width,
          height: bounds.height,
        });
      },
      onHide: () => {
        void browserWorkspace.setVisible(false);
      },
      onShow: () => {
        void browserWorkspace.setVisible(true);
      },
      onClose: () => {
        browserWorkspace.closeActiveView();
      },
    });
  };
});
