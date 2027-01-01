// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppSettings } from '../../src/renderer/settings-panel.js';
import type { ApplicationApi } from '../../src/renderer/app.js';
import { renderApplication } from '../../src/renderer/app.js';

function makeSettings(overrides: Partial<AppSettings> = {}): AppSettings {
  return {
    schemaVersion: 1,
    taskRootPath: 'C:\\tasks',
    browserEntries: [],
    lastOpened: { entryId: null, openedAt: null },
    autoDeleteVideo: false,
    autoDeleteSubtitles: false,
    autoDeletePackage: false,
    autoDeleteFinalNote: false,
    videoQualityId: 80,
    defaultSubtitleLanguage: 'auto',
    proxy: '',
    ffmpegPath: '',
    bili23Command: '',
    stageTimeoutMs: undefined,
    customUserAgent: '',
    asrPythonPath: '',
    asrModel: '',
    asrLanguage: '',
    persistUiState: true,
    sidebarCollapsed: false,
    windowBounds: null,
    ...overrides,
  };
}

function makeApi(settings: AppSettings) {
  let current = settings;
  const api = {
    getSettings: vi.fn(async () => ({ ok: true as const, value: current })),
    updateSettings: vi.fn(async (partial: Partial<AppSettings>) => {
      current = { ...current, ...partial };
      return { ok: true as const, value: current };
    }),
    setAutoDeleteVideo: vi.fn(async (enabled: boolean) => {
      current = { ...current, autoDeleteVideo: enabled };
      return { ok: true as const, value: current };
    }),
    chooseTaskRoot: vi.fn(async () => ({ ok: true })),
    repairCorrupt: vi.fn(async () => ({ ok: true })),
    archiveFutureVersion: vi.fn(async () => ({ ok: true })),
    createTask: vi.fn(async () => ({
      ok: false as const,
      code: 'INVALID_INPUT',
    })),
    listTasks: vi.fn(async () => ({
      ok: true as const,
      tasks: [],
      skipped: [],
    })),
    getTaskDetail: vi.fn(async () => ({
      ok: false as const,
      code: 'TASK_NOT_FOUND',
    })),
    retryTask: vi.fn(async () => ({
      ok: false as const,
      code: 'STAGE_NOT_AVAILABLE',
    })),
    cancelStage: vi.fn(async () => ({
      ok: false as const,
      code: 'STAGE_NOT_RUNNING',
    })),
    deleteVideo: vi.fn(async () => ({
      ok: false as const,
      code: 'MATERIAL_NOT_READY',
    })),
    refreshTaskMetadata: vi.fn(async () => ({
      ok: false as const,
      code: 'METADATA_FETCH_FAILED',
    })),
    renameTask: vi.fn(async () => ({
      ok: false as const,
      code: 'TASK_NOT_FOUND',
    })),
    deleteTask: vi.fn(async () => ({
      ok: false as const,
      code: 'TASK_NOT_FOUND',
    })),
    saveUserResult: vi.fn(async () => ({
      ok: false as const,
      code: 'PACKAGE_NOT_READY',
    })),
    validateAndComplete: vi.fn(async () => ({
      ok: false as const,
      code: 'PACKAGE_NOT_READY',
    })),
    getPackagePrompt: vi.fn(async () => ({
      ok: false as const,
      code: 'PACKAGE_UNREADABLE',
    })),
    copyToClipboard: vi.fn(async () => ({ ok: true as const })),
    getBrowserState: vi.fn(async () => ({
      ok: true as const,
      state: { entries: [], active: null, lastError: null },
    })),
    openBrowser: vi.fn(async () => ({
      ok: false as const,
      code: 'UNKNOWN_ENTRY',
    })),
    openCustomBrowser: vi.fn(async () => ({
      ok: false as const,
      code: 'INVALID_URL',
    })),
    clearBrowserProfile: vi.fn(async () => ({
      ok: true as const,
      hostname: '',
    })),
    removeBrowserEntry: vi.fn(async () => ({ ok: true as const, entries: [] })),
    setBrowserBounds: vi.fn(async () => ({ ok: true })),
    setBrowserVisible: vi.fn(async () => ({ ok: true })),
    onBrowserStateChanged: vi.fn(() => () => undefined),
  };
  return { api: api as unknown as ApplicationApi, getCurrent: () => current };
}

describe('renderer app: UI state persistence and settings entry', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(window, 'screenX', {
      value: 120,
      configurable: true,
    });
    Object.defineProperty(window, 'screenY', { value: 80, configurable: true });
    Object.defineProperty(window, 'outerWidth', {
      value: 1440,
      configurable: true,
    });
    Object.defineProperty(window, 'outerHeight', {
      value: 900,
      configurable: true,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('debounces resize/move into a single windowBounds update after 300ms', async () => {
    const { api } = makeApi(makeSettings());
    const root = document.createElement('div');
    document.body.append(root);
    await renderApplication(root, api);

    for (let i = 0; i < 5; i++) {
      Object.defineProperty(window, 'screenX', {
        value: 120 + i,
        configurable: true,
      });
      window.dispatchEvent(new Event(i % 2 === 0 ? 'resize' : 'move'));
    }
    await vi.advanceTimersByTimeAsync(299);
    expect(api.updateSettings).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(api.updateSettings).toHaveBeenCalledTimes(1);
    expect(api.updateSettings).toHaveBeenCalledWith({
      windowBounds: { x: 124, y: 80, width: 1440, height: 900 },
    });
  });

  it('skips bounds/collapsed writes when persistUiState is false', async () => {
    const { api } = makeApi(makeSettings({ persistUiState: false }));
    const root = document.createElement('div');
    document.body.append(root);
    await renderApplication(root, api);

    window.dispatchEvent(new Event('resize'));
    await vi.advanceTimersByTimeAsync(400);
    const toggle = root.querySelector<HTMLButtonElement>(
      '[data-testid="sidebar-toggle"]',
    )!;
    toggle.click();
    expect(api.updateSettings).not.toHaveBeenCalled();
  });

  it('restores sidebarCollapsed on startup and persists toggle changes', async () => {
    const { api } = makeApi(makeSettings({ sidebarCollapsed: true }));
    const root = document.createElement('div');
    document.body.append(root);
    await renderApplication(root, api);

    const workspace = root.querySelector<HTMLElement>(
      '[data-testid="workspace"]',
    )!;
    expect(workspace.dataset.sidebarCollapsed).toBe('true');
    const toggle = root.querySelector<HTMLButtonElement>(
      '[data-testid="sidebar-toggle"]',
    )!;
    toggle.click();
    expect(workspace.dataset.sidebarCollapsed).toBe('false');
    await vi.waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith({
        sidebarCollapsed: false,
      });
    });
  });

  it('shows a persistent settings entry in the Nav bar and opens the panel', async () => {
    const { api } = makeApi(makeSettings());
    const root = document.createElement('div');
    document.body.append(root);
    await renderApplication(root, api);

    const nav = root.querySelector<HTMLElement>('[data-testid="app-nav"]')!;
    const button = nav.querySelector<HTMLButtonElement>(
      '[data-testid="nav-settings"]',
    )!;
    expect(button).not.toBeNull();
    button.click();
    expect(
      root.querySelector('[data-testid="settings-full-panel"]'),
    ).not.toBeNull();
    expect(root.querySelector('[data-testid="settings-close"]')).not.toBeNull();
  });

  it('returns to the main workspace when closing the settings panel', async () => {
    const { api } = makeApi(makeSettings());
    const root = document.createElement('div');
    document.body.append(root);
    await renderApplication(root, api);
    root
      .querySelector<HTMLButtonElement>('[data-testid="nav-settings"]')!
      .click();
    root
      .querySelector<HTMLButtonElement>('[data-testid="settings-close"]')!
      .click();
    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="workspace"]')).not.toBeNull();
    });
  });
});
