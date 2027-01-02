import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  app,
  BaseWindow,
  clipboard,
  dialog,
  ipcMain,
  screen,
  session,
  utilityProcess,
  WebContentsView,
} from 'electron';
import { SettingsStore } from '../pipeline/settings-store.js';
import { TaskStore } from '../pipeline/task-store.js';
import { TaskOrchestration } from './task-orchestration.js';
import {
  BrowserWorkspace,
  type BrowserViewLike,
  type BrowserSessionLike,
  type BrowserViewCreateOptions,
} from './browser-workspace.js';
import { registerLocalIpc } from './ipc.js';
import { FunAsrSetupController } from './funasr-setup.js';
import {
  configureRendererScheme,
  registerRendererProtocol,
} from './protocol.js';
import { createStageJobRunner } from './stage-job-runner.js';
import {
  createBili23LoginRunner,
  probeBili23ConfigPath,
} from './bili23-login-runner.js';
import {
  createConfigPathWorkerLauncher,
  createLoginWorkerLauncher,
} from './login-worker-fork.js';
import {
  startApplicationShell,
  syncLocalViewBounds,
  type ApplicationShellOptions,
  type CreatedApplicationWindow,
} from './window.js';
import {
  resolveProcessingRulesDir,
  verifyProcessingRulesDir,
} from './app-resources.js';
import { PROCESSING_RULES_DIR_ENV } from '../pipeline/evidence-package.js';
import type { AppSettings } from '../shared/settings-schema.js';
import {
  FunAsrCaptionClient,
  resolveFunAsrCaptionClientOptions,
} from '../pipeline/funasr-caption-client.js';

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));

const loginWorkerPath = path.join(currentDirectory, 'login-worker.cjs');
const probeConfigPathWorker = createConfigPathWorkerLauncher(loginWorkerPath);

async function resolveBili23ConfigPath(): Promise<string> {
  // `bili23 --no-color config path` prints the config file path; probe only
  // the path string, never the file content. Fall back to the per-user
  // default so credential checks stay best-effort when bili23 is unavailable.
  const fallback = path.join(
    process.env.USERPROFILE ?? process.env.HOME ?? '',
    'AppData',
    'Local',
    'Bili23-Downloader',
    'Bili23-Downloader',
    'config.json',
  );
  try {
    const probed = await probeBili23ConfigPath(probeConfigPathWorker);
    return probed.length > 0 ? probed : fallback;
  } catch {
    return fallback;
  }
}

export type WindowBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/**
 * Only restore saved window bounds when they fit inside a single display's
 * work area; otherwise fall back to Electron's default window geometry.
 */
export function resolveVisibleWindowBounds(
  bounds: WindowBounds | null | undefined,
  displays: Array<{ workArea: WindowBounds }>,
): WindowBounds | undefined {
  if (!bounds) {
    return undefined;
  }
  const { x, y, width, height } = bounds;
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return undefined;
  }
  const fitsWorkArea = displays.some(({ workArea }) => {
    const { x: dx, y: dy, width: dw, height: dh } = workArea;
    return (
      x >= dx &&
      y >= dy &&
      width <= dw &&
      height <= dh &&
      x + width <= dx + dw &&
      y + height <= dy + dh
    );
  });
  return fitsWorkArea ? bounds : undefined;
}

configureRendererScheme();

const BOUNDS_SAVE_DEBOUNCE_MS = 300;

export interface ShellSetup {
  registerHooks: (window: CreatedApplicationWindow) => void;
  createOptions: ApplicationShellOptions;
}

async function setupShell(): Promise<ShellSetup> {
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
  const settingsLoad = await settingsStore.load();
  const settings: AppSettings | null = settingsLoad.ok
    ? settingsLoad.value
    : null;

  const taskStore = new TaskStore(async () => {
    const current = await settingsStore.load();
    if (!current.ok || current.value.taskRootPath === '') {
      throw new Error('尚未选择任务根目录。');
    }
    return current.value.taskRootPath;
  });

  const allowedOrigins = MAIN_WINDOW_VITE_DEV_SERVER_URL
    ? [new URL(MAIN_WINDOW_VITE_DEV_SERVER_URL).origin]
    : ['app://video2knowledge'];

  // One utilityProcess per stage job: bounded short jobs, fork/postMessage
  // failures reported as WORKER_CRASHED, and hangs reported as WORKER_TIMEOUT.
  // The worker receives the same rules directory the main process resolved so
  // task packages read the shipped Skill files without guessing paths.
  const workerPath = path.join(currentDirectory, 'worker.cjs');
  const workerEnv: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) {
      workerEnv[key] = value;
    }
  }
  workerEnv[PROCESSING_RULES_DIR_ENV] = rulesDir;
  const runJob = createStageJobRunner({
    fork: (target, args, options) =>
      utilityProcess.fork(target, args, { ...options, env: workerEnv }),
    workerPath,
    stageTimeoutMs: settings?.stageTimeoutMs,
  });

  const asrClient = new FunAsrCaptionClient(
    resolveFunAsrCaptionClientOptions({
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      appPath: app.getAppPath(),
    }),
  );
  const taskOrchestration = new TaskOrchestration({
    taskStore,
    runJob,
    loadSettings: () => settingsStore.load(),
    readCommandSetting: (settings: AppSettings) => settings.bili23Command,
    asrClient,
  });
  await taskOrchestration.initialize();

  // Main-process push channel for the local renderer's webContents; the window
  // is created after IPC registration, so the target is resolved per event.
  const sendToRenderer = (channel: string, ...payload: unknown[]): void => {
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
      webContents.send?.(channel, ...payload);
    }
  };

  const funAsrSetup = new FunAsrSetupController({
    runJob,
    probeEnvironment: (settings) => asrClient.probeEnvironment(settings),
    loadSettings: () => settingsStore.load(),
    scriptPath: asrClient.setupScriptPath,
    venvDir: asrClient.venvDir,
    sendEvent: (channel, payload) => sendToRenderer(channel, payload),
  });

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
      sendToRenderer('browser:state', state);
    },
  });

  const biliLoginRunner = createBili23LoginRunner({
    startWorker: createLoginWorkerLauncher(loginWorkerPath),
    fileExists: async (target) => {
      try {
        await fs.access(target);
        return true;
      } catch {
        return false;
      }
    },
    configPath: resolveBili23ConfigPath,
  });

  registerLocalIpc({
    ipcMain,
    settingsStore,
    taskStore,
    taskOrchestration,
    browserWorkspace,
    biliLoginRunner,
    funAsrSetup,
    clipboard,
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

  const registerHooks = (window: CreatedApplicationWindow): void => {
    let boundsSaveTimer: ReturnType<typeof setTimeout> | null = null;
    const persistBounds = async (): Promise<void> => {
      const current = await settingsStore.load();
      if (!current.ok || !current.value.persistUiState) {
        return;
      }
      const bounds = window.getBounds();
      await settingsStore.updateSettings({
        windowBounds: {
          x: bounds.x,
          y: bounds.y,
          width: bounds.width,
          height: bounds.height,
        },
      });
    };
    const saveBoundsDebounced = (): void => {
      if (boundsSaveTimer !== null) {
        clearTimeout(boundsSaveTimer);
      }
      boundsSaveTimer = setTimeout(() => {
        boundsSaveTimer = null;
        void persistBounds();
      }, BOUNDS_SAVE_DEBOUNCE_MS);
    };

    syncLocalViewBounds(window, {
      onResize: (bounds) => {
        void browserWorkspace.handleWindowResize({
          width: bounds.width,
          height: bounds.height,
        });
        saveBoundsDebounced();
      },
      onHide: () => {
        void browserWorkspace.setVisible(false);
      },
      onShow: () => {
        void browserWorkspace.setVisible(true);
      },
      onClose: () => {
        browserWorkspace.closeActiveView();
        if (boundsSaveTimer !== null) {
          clearTimeout(boundsSaveTimer);
          boundsSaveTimer = null;
        }
        void persistBounds();
      },
    });

    window.on('move', saveBoundsDebounced);
  };

  return { registerHooks, createOptions: { initialBounds: null } };
}

void startApplicationShell(async () => {
  const initialShellBounds = await resolveInitialWindowBounds();
  const setup = await setupShell();
  const registerHooks = setup.registerHooks;
  return {
    registerHooks,
    createOptions: { initialBounds: initialShellBounds },
  };
});

async function resolveInitialWindowBounds(): Promise<WindowBounds | null> {
  const settingsStore = new SettingsStore(
    path.join(app.getPath('userData'), 'settings.json'),
  );
  const settingsLoad = await settingsStore.load();
  if (!settingsLoad.ok || !settingsLoad.value.persistUiState) {
    return null;
  }
  return (
    resolveVisibleWindowBounds(
      settingsLoad.value.windowBounds,
      screen.getAllDisplays().map((display) => ({
        workArea: display.workArea,
      })),
    ) ?? null
  );
}
