import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BaseWindow, WebContentsView } from 'electron';
import { APP_DISPLAY_NAME } from '../shared/app-identity.js';
import { resolveAppIconPath } from './app-resources.js';

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
let activeWindow: BaseWindow | undefined;

export interface BrowserWindowLifecycleHooks {
  onResize?: (bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  }) => void;
  onHide?: () => void;
  onShow?: () => void;
  onClose?: () => void;
}

export type CreatedApplicationWindow = BaseWindow;

export interface ApplicationShellOptions {
  initialBounds?: {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null;
}

export function createApplicationShell(
  options: ApplicationShellOptions = {},
): BaseWindow {
  const { initialBounds } = options;

  // Default window bounds
  let width = 1280;
  let height = 800;
  let x: number | undefined;
  let y: number | undefined;

  // Apply saved bounds if available
  if (initialBounds) {
    width = initialBounds.width;
    height = initialBounds.height;
    x = initialBounds.x;
    y = initialBounds.y;
  }

  const windowOptions: {
    width: number;
    height: number;
    x?: number;
    y?: number;
    show: false;
    title: string;
    icon: string;
  } = {
    width,
    height,
    show: false,
    title: APP_DISPLAY_NAME,
    icon: resolveAppIconPath({
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      appPath: app.getAppPath(),
    }),
  };
  if (x !== undefined && y !== undefined) {
    windowOptions.x = x;
    windowOptions.y = y;
  }
  const window = new BaseWindow(windowOptions);
  const localView = new WebContentsView({
    webPreferences: {
      preload: path.join(currentDirectory, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  window.contentView.addChildView(localView);
  localView.setBounds({
    x: 0,
    y: 0,
    width,
    height,
  });

  localView.webContents.once('did-finish-load', () => window.show());

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    localView.webContents.loadURL(
      `${MAIN_WINDOW_VITE_DEV_SERVER_URL}/src/renderer/index.html`,
    );
  } else {
    localView.webContents.loadURL(
      'app://video2knowledge/src/renderer/index.html',
    );
  }

  activeWindow = window;
  return window;
}

/**
 * Keeps the local view's bounds aligned with the main window's content bounds
 * on resize (fixes the fixed 1280x800 view from the skeleton), and forwards
 * minimize/restore/hide/show/closed lifecycle events to the browser workspace.
 */
export function syncLocalViewBounds(
  window: BaseWindow,
  hooks: BrowserWindowLifecycleHooks = {},
): void {
  const localView = window.contentView.children[0] as
    WebContentsView | undefined;

  const applyBounds = (): void => {
    const content = window.getContentBounds();
    const bounds = {
      x: 0,
      y: 0,
      width: content.width,
      height: content.height,
    };
    localView?.setBounds(bounds);
    hooks.onResize?.(bounds);
  };

  applyBounds();
  window.on('resize', applyBounds);
  window.on('minimize', () => hooks.onHide?.());
  window.on('restore', () => hooks.onShow?.());
  window.on('hide', () => hooks.onHide?.());
  window.on('show', () => hooks.onShow?.());
  window.on('closed', () => {
    activeWindow = undefined;
    hooks.onClose?.();
  });
}

export interface ShellSetupResult {
  registerHooks?: (window: CreatedApplicationWindow) => void;
  createOptions?: ApplicationShellOptions;
}

export async function startApplicationShell(
  onShellReady?: (
    window: CreatedApplicationWindow | undefined,
  ) => Promise<ShellSetupResult | void> | ShellSetupResult | void,
): Promise<void> {
  if (!app.requestSingleInstanceLock()) {
    app.exit(0);
    return;
  }

  app.on('second-instance', () => {
    if (activeWindow?.isMinimized()) {
      activeWindow.restore();
    }
    activeWindow?.focus();
  });

  await app.whenReady();
  const ready = await onShellReady?.(activeWindow);
  const registerHooks = ready?.registerHooks;
  const createOptions = ready?.createOptions ?? {};

  if (!activeWindow) {
    const window = createApplicationShell(createOptions);
    activeWindow = window;
    registerHooks?.(window);
  }

  app.on('activate', () => {
    if (BaseWindow.getAllWindows().length === 0) {
      const window = createApplicationShell(createOptions);
      activeWindow = window;
      registerHooks?.(window);
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
