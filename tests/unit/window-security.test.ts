import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class WebContentsViewMock {
  static instances: WebContentsViewMock[] = [];
  webContents = {
    loadFile: vi.fn(),
    loadURL: vi.fn(),
    once: vi.fn(),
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
  contentView = {
    addChildView: vi.fn(),
    children: [{ setBounds: vi.fn() }],
  };

  constructor(public options: unknown) {
    BaseWindowMock.instances.push(this);
  }
}

const appMock = {
  quit: vi.fn(),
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
    const { startApplicationShell } = await import('../../src/main/window.js');

    startApplicationShell();
    await Promise.resolve();

    expect(appMock.quit).toHaveBeenCalledTimes(1);
    expect(BaseWindowMock.instances).toHaveLength(0);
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
});
