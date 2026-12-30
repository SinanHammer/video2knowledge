import { describe, expect, it, vi } from 'vitest';
import { resolveVisibleWindowBounds } from '../../src/main/index.js';

vi.mock('electron', () => ({
  app: {
    getPath: vi.fn(() => process.cwd()),
    getAppPath: vi.fn(() => process.cwd()),
    isPackaged: false,
    requestSingleInstanceLock: vi.fn(() => false),
    exit: vi.fn(),
    on: vi.fn(),
    whenReady: vi.fn(async () => undefined),
  },
  BaseWindow: vi.fn(),
  WebContentsView: vi.fn(),
  clipboard: {},
  dialog: {},
  ipcMain: {},
  screen: { getAllDisplays: vi.fn(() => []) },
  session: {},
  utilityProcess: {},
}));

vi.mock('../../src/main/protocol.js', () => ({
  configureRendererScheme: vi.fn(),
  registerRendererProtocol: vi.fn(),
}));

describe('window bounds visibility', () => {
  const displays = [
    { workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
    { workArea: { x: 1920, y: 0, width: 1280, height: 800 } },
  ];

  it('returns bounds that fit a display work area', () => {
    const bounds = { x: 100, y: 50, width: 1280, height: 800 };
    expect(resolveVisibleWindowBounds(bounds, displays)).toEqual(bounds);
  });

  it('returns undefined when bounds fall outside every work area', () => {
    expect(
      resolveVisibleWindowBounds(
        { x: 3000, y: 100, width: 1280, height: 800 },
        displays,
      ),
    ).toBeUndefined();
  });

  it('returns undefined when no displays are available', () => {
    expect(
      resolveVisibleWindowBounds({ x: 0, y: 0, width: 1280, height: 800 }, []),
    ).toBeUndefined();
  });

  it('rejects non-finite or non-positive geometry', () => {
    expect(
      resolveVisibleWindowBounds(
        { x: Number.NaN, y: 0, width: 1280, height: 800 },
        displays,
      ),
    ).toBeUndefined();
    expect(
      resolveVisibleWindowBounds(
        { x: 0, y: 0, width: 0, height: 800 },
        displays,
      ),
    ).toBeUndefined();
  });
});
