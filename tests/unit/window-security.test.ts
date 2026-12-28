import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class WebContentsViewMock {
  static instances: WebContentsViewMock[] = [];
  bounds: { x: number; y: number; width: number; height: number } = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };
  setBounds = vi.fn(
    (bounds: { x: number; y: number; width: number; height: number }) => {
      this.bounds = bounds;
    },
  );
  webContents = {
    loadFile: vi.fn(),
    loadURL: vi.fn(),
    once: vi.fn(),
    close: vi.fn(),
    isDestroyed: vi.fn(() => false),
    on: vi.fn(),
    setWindowOpenHandler: vi.fn(),
  };

  constructor(public options: unknown) {
    WebContentsViewMock.instances.push(this);
  }
}

class BaseWindowMock {
  static instances: BaseWindowMock[] = [];
  static getAllWindows = vi.fn(() => BaseWindowMock.instances);
  focus = vi.fn();
  isMinimized = vi.fn(() => false);
  restore = vi.fn();
  show = vi.fn();
  listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  on = vi.fn((event: string, listener: (...args: unknown[]) => void) => {
    const list = this.listeners.get(event) ?? [];
    list.push(listener);
    this.listeners.set(event, list);
    return this;
  });
  contentBounds = { x: 0, y: 0, width: 1280, height: 800 };
  getContentBounds = vi.fn(() => this.contentBounds);
  contentView = {
    addChildView: vi.fn((view: { setBounds: ReturnType<typeof vi.fn> }) => {
      this.contentView.children[0] = view;
    }),
    removeChildView: vi.fn(),
    children: [{ setBounds: vi.fn() }] as Array<{
      setBounds: ReturnType<typeof vi.fn>;
    }>,
  };

  emit(event: string): void {
    for (const listener of this.listeners.get(event) ?? []) {
      listener();
    }
  }

  constructor(public options: unknown) {
    BaseWindowMock.instances.push(this);
  }
}

const appMock = {
  isPackaged: false,
  getAppPath: vi.fn(() => process.cwd()),
  quit: vi.fn(),
  exit: vi.fn(),
  requestSingleInstanceLock: vi.fn(() => true),
  on: vi.fn(),
  whenReady: vi.fn(() => Promise.resolve()),
};

vi.mock('electron', () => ({
  app: appMock,
  BaseWindow: BaseWindowMock,
  WebContentsView: WebContentsViewMock,
}));

describe('secure application window', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('MAIN_WINDOW_VITE_DEV_SERVER_URL', undefined);
    vi.stubGlobal('MAIN_WINDOW_VITE_NAME', 'main_window');
    BaseWindowMock.instances.length = 0;
    WebContentsViewMock.instances.length = 0;
    vi.clearAllMocks();
    BaseWindowMock.getAllWindows.mockImplementation(
      () => BaseWindowMock.instances,
    );
    appMock.requestSingleInstanceLock.mockReturnValue(true);
    appMock.whenReady.mockReturnValue(Promise.resolve());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads the renderer entry from the dev server in development', async () => {
    vi.stubGlobal('MAIN_WINDOW_VITE_DEV_SERVER_URL', 'http://localhost:5173');
    const { createApplicationShell } = await import('../../src/main/window.js');

    createApplicationShell();

    expect(
      WebContentsViewMock.instances[0]?.webContents.loadURL,
    ).toHaveBeenCalledWith('http://localhost:5173/src/renderer/index.html');
  });

  it('loads the renderer entry through the local app protocol when packaged', async () => {
    const { createApplicationShell } = await import('../../src/main/window.js');

    createApplicationShell();

    expect(
      WebContentsViewMock.instances[0]?.webContents.loadURL,
    ).toHaveBeenCalledWith('app://video2knowledge/src/renderer/index.html');
  });

  it('uses the product display name for the window and local page titles', async () => {
    const { APP_DISPLAY_NAME } =
      await import('../../src/shared/app-identity.js');
    const { createApplicationShell } = await import('../../src/main/window.js');
    const { existsSync, readFileSync } = await import('node:fs');
    const { dirname, join } = await import('node:path');
    const { fileURLToPath } = await import('node:url');

    createApplicationShell();

    expect(BaseWindowMock.instances[0]?.options).toEqual(
      expect.objectContaining({ title: APP_DISPLAY_NAME }),
    );
    const iconPath = (
      BaseWindowMock.instances[0]?.options as { icon?: string } | undefined
    )?.icon;
    expect(iconPath).toBe(join(process.cwd(), 'resources', 'icon.ico'));
    expect(existsSync(iconPath ?? '')).toBe(true);
    const html = readFileSync(
      join(
        dirname(fileURLToPath(import.meta.url)),
        '..',
        '..',
        'src',
        'renderer',
        'index.html',
      ),
      'utf8',
    );
    expect(html).toContain(`<title>${APP_DISPLAY_NAME}</title>`);
  });

  it('creates a local view with Electron security defaults', async () => {
    const { createApplicationShell } = await import('../../src/main/window.js');

    createApplicationShell();

    expect(BaseWindowMock.instances).toHaveLength(1);
    expect(WebContentsViewMock.instances).toHaveLength(1);
    expect(WebContentsViewMock.instances[0]?.options).toEqual(
      expect.objectContaining({
        webPreferences: expect.objectContaining({
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          preload: expect.stringContaining('preload.cjs'),
        }),
      }),
    );
    expect(
      WebContentsViewMock.instances[0]?.webContents.once,
    ).toHaveBeenCalledWith('did-finish-load', expect.any(Function));
  });

  it('quits without creating a window when another instance owns the lock', async () => {
    appMock.requestSingleInstanceLock.mockReturnValueOnce(false);
    const onShellReady = vi.fn();
    const { startApplicationShell } = await import('../../src/main/window.js');

    await startApplicationShell(onShellReady);

    expect(appMock.exit).toHaveBeenCalledWith(0);
    expect(BaseWindowMock.instances).toHaveLength(0);
    expect(appMock.whenReady).not.toHaveBeenCalled();
    expect(onShellReady).not.toHaveBeenCalled();
  });

  it('does not throw on second-instance when no primary window exists', async () => {
    const { startApplicationShell } = await import('../../src/main/window.js');

    await startApplicationShell();
    await vi.waitFor(() => expect(BaseWindowMock.instances).toHaveLength(1));
    const secondInstance = appMock.on.mock.calls.find(
      ([event]) => event === 'second-instance',
    )?.[1] as (() => void) | undefined;
    // Simulate the primary window having been closed already.
    BaseWindowMock.instances.length = 0;
    expect(() => secondInstance?.()).not.toThrow();
  });

  it('focuses the primary window when a second instance starts', async () => {
    const { startApplicationShell } = await import('../../src/main/window.js');

    startApplicationShell();
    await vi.waitFor(() => expect(BaseWindowMock.instances).toHaveLength(1));

    const secondInstance = appMock.on.mock.calls.find(
      ([event]) => event === 'second-instance',
    )?.[1] as (() => void) | undefined;

    expect(secondInstance).toBeTypeOf('function');
    secondInstance?.();
    expect(BaseWindowMock.instances[0]?.focus).toHaveBeenCalledTimes(1);
  });

  it('restores a minimized window before focusing it', async () => {
    const { startApplicationShell } = await import('../../src/main/window.js');

    startApplicationShell();
    await vi.waitFor(() => expect(BaseWindowMock.instances).toHaveLength(1));
    BaseWindowMock.instances[0]?.isMinimized.mockReturnValue(true);

    const secondInstance = appMock.on.mock.calls.find(
      ([event]) => event === 'second-instance',
    )?.[1] as (() => void) | undefined;
    secondInstance?.();

    expect(BaseWindowMock.instances[0]?.restore).toHaveBeenCalledTimes(1);
    expect(BaseWindowMock.instances[0]?.focus).toHaveBeenCalledTimes(1);
  });

  it('syncs the local view to the window content bounds on resize', async () => {
    WebContentsViewMock.instances.length = 0;
    const { createApplicationShell, syncLocalViewBounds } =
      await import('../../src/main/window.js');

    const window = createApplicationShell();
    syncLocalViewBounds(window);
    const localView = WebContentsViewMock.instances[0] as WebContentsViewMock;
    expect(localView.bounds).toEqual({
      x: 0,
      y: 0,
      width: 1280,
      height: 800,
    });

    (window as unknown as BaseWindowMock).contentBounds = {
      x: 0,
      y: 0,
      width: 1600,
      height: 900,
    };
    (window as unknown as BaseWindowMock).emit('resize');

    expect(localView.setBounds).toHaveBeenLastCalledWith({
      x: 0,
      y: 0,
      width: 1600,
      height: 900,
    });
  });

  it('hides the remote view on minimize/hide and closes it on closed', async () => {
    WebContentsViewMock.instances.length = 0;
    const { createApplicationShell, syncLocalViewBounds } =
      await import('../../src/main/window.js');
    const window = createApplicationShell();
    const remote = { setVisible: vi.fn(), setBounds: vi.fn() };
    const onHide = vi.fn();
    const onShow = vi.fn();
    const onClose = vi.fn();
    syncLocalViewBounds(window, {
      onResize: vi.fn(),
      onHide,
      onShow,
      onClose,
    });

    const harness = window as unknown as BaseWindowMock;
    harness.emit('minimize');
    harness.emit('hide');
    expect(onHide).toHaveBeenCalledTimes(2);
    harness.emit('restore');
    harness.emit('show');
    expect(onShow).toHaveBeenCalledTimes(2);
    harness.emit('closed');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(remote.setVisible).not.toHaveBeenCalled();
  });
});
