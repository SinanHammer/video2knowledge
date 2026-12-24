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
import {
  getDownloadError,
  type Bili23JobRequest,
  type Bili23WorkerEvent,
} from '../shared/download-contracts.js';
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

  // One utilityProcess per stage job: fork the built worker entry, send the
  // job, await its done event, and treat an exit without result as a crash.
  const workerPath = path.join(currentDirectory, 'worker.cjs');
  const runJob = (
    request: Bili23JobRequest,
    controls?: { onCancelReady?: (cancel: () => void) => void },
  ): Promise<Bili23WorkerEvent> =>
    new Promise((resolve) => {
      const child = utilityProcess.fork(workerPath, [], {
        serviceName: 'video2knowledge-stage-worker',
      });
      let settled = false;
      let messageReceived = false;
      const finish = (event: Bili23WorkerEvent) => {
        if (settled) {
          return;
        }
        settled = true;
        resolve(event);
      };
      controls?.onCancelReady?.(() => {
        try {
          child.kill();
        } catch {
          // The worker may already have exited; the cancel timeout still settles.
        }
      });
      const crashEvent = (): Bili23WorkerEvent => ({
        jobId: request.jobId,
        kind: 'done',
        ok: false,
        error: getDownloadError('WORKER_CRASHED')!,
        artifacts: [],
      });
      const isWorkerEvent = (value: unknown): value is Bili23WorkerEvent => {
        if (!value || typeof value !== 'object') {
          return false;
        }
        const event = value as Partial<Bili23WorkerEvent>;
        if (event.kind !== 'done' || event.jobId !== request.jobId) {
          return false;
        }
        if (event.ok === true) {
          return (
            !!event.outcome &&
            typeof event.outcome === 'object' &&
            'kind' in event.outcome
          );
        }
        return (
          event.ok === false &&
          !!event.error &&
          typeof event.error.code === 'string' &&
          Array.isArray(event.artifacts)
        );
      };
      child.on('message', (message: unknown) => {
        if (isWorkerEvent(message)) {
          messageReceived = true;
          finish(message);
        }
      });
      child.on('exit', (code: number) => {
        // Electron may deliver `exit` before the queued `message`; a clean
        // exit right after a result is not a crash.
        if (code === 0 && !messageReceived) {
          setTimeout(() => finish(crashEvent()), 50);
          return;
        }
        finish(crashEvent());
      });
      child.postMessage(request);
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
