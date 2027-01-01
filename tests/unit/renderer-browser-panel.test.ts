// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserState } from '../../src/shared/browser-schema.js';
import type {
  AppSettings,
  BrowserEntry,
} from '../../src/shared/settings-schema.js';
import type { SettingsLoadResult } from '../../src/shared/settings-schema.js';
import type { BrowserPanelApi } from '../../src/renderer/browser-panel.js';
import type { TaskPromptCoordinator } from '../../src/renderer/task-prompt-coordinator.js';
import { createTaskPromptCoordinator } from '../../src/renderer/task-prompt-coordinator.js';

const defaultEntries: BrowserEntry[] = [
  { id: 'deepseek', label: 'DeepSeek', url: 'https://chat.deepseek.com' },
  { id: 'yuanbao', label: '元宝', url: 'https://yuanbao.tencent.com' },
];

function activeState(
  overrides: Partial<NonNullable<BrowserState['active']>> = {},
): NonNullable<BrowserState['active']> {
  return {
    entryId: 'deepseek',
    custom: false,
    url: 'https://chat.deepseek.com/',
    hostname: 'chat.deepseek.com',
    partitionKey: 'persist:v1:chat.deepseek.com',
    title: '',
    loading: false,
    canGoBack: false,
    canGoForward: false,
    error: null,
    ...overrides,
  };
}

interface ApiOverrides {
  getSettings?: () => Promise<SettingsLoadResult>;
  setAutoDeleteVideo?: (enabled: boolean) => Promise<
    | {
        ok: true;
        value: import('../../src/shared/settings-schema.js').AppSettings;
      }
    | { ok: false; code: string; message?: string }
  >;
  setAutoDeleteSettings?: (
    partial: Partial<import('../../src/shared/settings-schema.js').AppSettings>,
  ) => Promise<
    | {
        ok: true;
        value: import('../../src/shared/settings-schema.js').AppSettings;
      }
    | { ok: false; code: string; message?: string }
  >;
  updateSettings?: (
    partial: Partial<import('../../src/shared/settings-schema.js').AppSettings>,
  ) => Promise<
    | {
        ok: true;
        value: import('../../src/shared/settings-schema.js').AppSettings;
      }
    | { ok: false; code: string; message?: string }
  >;
  openBrowser?: BrowserPanelApi['openBrowser'];
  openCustomBrowser?: BrowserPanelApi['openCustomBrowser'];
  clearBrowserProfile?: BrowserPanelApi['clearBrowserProfile'];
  removeBrowserEntry?: BrowserPanelApi['removeBrowserEntry'];
  setBrowserBounds?: BrowserPanelApi['setBrowserBounds'];
  setBrowserVisible?: BrowserPanelApi['setBrowserVisible'];
  onBrowserStateChanged?: BrowserPanelApi['onBrowserStateChanged'];
  getPackagePrompt?: BrowserPanelApi['getPackagePrompt'];
  copyToClipboard?: BrowserPanelApi['copyToClipboard'];
  injectPrompt?: BrowserPanelApi['injectPrompt'];
}

function createApi(overrides: ApiOverrides = {}) {
  const browserListeners: Array<(state: BrowserState) => void> = [];
  const noopTask = () => Promise.reject(new Error('not used in browser tests'));
  const api: BrowserPanelApi & {
    getSettings: () => Promise<SettingsLoadResult>;
    setAutoDeleteVideo: (enabled: boolean) => Promise<
      | {
          ok: true;
          value: import('../../src/shared/settings-schema.js').AppSettings;
        }
      | { ok: false; code: string; message?: string }
    >;
    updateSettings: (
      partial: Partial<
        import('../../src/shared/settings-schema.js').AppSettings
      >,
    ) => Promise<
      | {
          ok: true;
          value: import('../../src/shared/settings-schema.js').AppSettings;
        }
      | { ok: false; code: string; message?: string }
    >;
    chooseTaskRoot: () => Promise<{ ok: true }>;
    repairCorrupt: () => Promise<{ ok: true }>;
    archiveFutureVersion: () => Promise<{ ok: true }>;
    setAutoDeleteSettings: (
      partial: Partial<AppSettings>,
    ) => Promise<
      | { ok: true; value: AppSettings }
      | { ok: false; code: string; message?: string }
    >;
    createTask: () => Promise<never>;
    createPart: () => Promise<never>;
    createParts: () => Promise<never>;
    createCollectionEpisodes: () => Promise<never>;
    listTasks: () => Promise<{ tasks: []; skipped: [] }>;
    getTask: () => Promise<never>;
    retryTask: () => Promise<never>;
    cancelStage: () => Promise<never>;
    deleteVideo: () => Promise<never>;
    refreshTaskMetadata: () => Promise<never>;
    renameTask: () => Promise<never>;
    deleteTask: () => Promise<never>;
    saveUserResult: () => Promise<never>;
    validateAndComplete: () => Promise<never>;
    openBrowser: BrowserPanelApi['openBrowser'];
    openCustomBrowser: BrowserPanelApi['openCustomBrowser'];
    clearBrowserProfile: BrowserPanelApi['clearBrowserProfile'];
    removeBrowserEntry: BrowserPanelApi['removeBrowserEntry'];
    setBrowserBounds: BrowserPanelApi['setBrowserBounds'];
    setBrowserVisible: BrowserPanelApi['setBrowserVisible'];
    onBrowserStateChanged: BrowserPanelApi['onBrowserStateChanged'];
    injectPrompt: BrowserPanelApi['injectPrompt'];
  } = {
    getSettings:
      overrides.getSettings ??
      (async () => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: structuredClone(defaultEntries),
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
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
        },
      })),
    chooseTaskRoot: async () => ({ ok: true as const }),
    repairCorrupt: async () => ({ ok: true as const }),
    archiveFutureVersion: async () => ({ ok: true as const }),
    setAutoDeleteVideo:
      overrides.setAutoDeleteVideo ??
      (async (enabled: boolean) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: structuredClone(defaultEntries),
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: enabled,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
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
        },
      })),
    setAutoDeleteSettings:
      overrides.setAutoDeleteSettings ??
      (async (partial: Partial<AppSettings>) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: structuredClone(defaultEntries),
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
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
          ...partial,
        },
      })),
    updateSettings:
      overrides.updateSettings ??
      (async (partial: Partial<AppSettings>) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: structuredClone(defaultEntries),
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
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
          ...partial,
        },
      })),
    createTask: noopTask,
    createPart: noopTask,
    createParts: noopTask,
    createCollectionEpisodes: noopTask,
    listTasks: async () => ({ tasks: [] as [], skipped: [] as [] }),
    getTask: noopTask,
    retryTask: noopTask,
    cancelStage: noopTask,
    deleteVideo: noopTask,
    refreshTaskMetadata: noopTask,
    renameTask: noopTask,
    deleteTask: noopTask,
    saveUserResult: noopTask,
    validateAndComplete: noopTask,
    getBrowserState: vi.fn(async () => ({
      ok: true as const,
      state: {
        entries: structuredClone(defaultEntries),
        active: null,
        lastError: null,
      },
    })),
    openBrowser:
      overrides.openBrowser ??
      vi.fn(async () => ({
        ok: false as const,
        code: 'BROWSER_UNAVAILABLE',
        message: '浏览器不可用。',
      })),
    openCustomBrowser:
      overrides.openCustomBrowser ??
      vi.fn(async () => ({
        ok: false as const,
        code: 'BROWSER_UNAVAILABLE',
        message: '浏览器不可用。',
      })),
    clearBrowserProfile:
      overrides.clearBrowserProfile ??
      vi.fn(async () => ({
        ok: false as const,
        code: 'BROWSER_UNAVAILABLE',
        message: '浏览器不可用。',
      })),
    removeBrowserEntry:
      overrides.removeBrowserEntry ??
      vi.fn(async () => ({
        ok: true as const,
        entries: structuredClone(defaultEntries),
      })),
    setBrowserBounds:
      overrides.setBrowserBounds ?? vi.fn(async () => ({ ok: true })),
    setBrowserVisible:
      overrides.setBrowserVisible ?? vi.fn(async () => ({ ok: true })),
    onBrowserStateChanged:
      overrides.onBrowserStateChanged ??
      vi.fn((callback: (state: BrowserState) => void) => {
        browserListeners.push(callback);
        return vi.fn();
      }),
    getPackagePrompt:
      overrides.getPackagePrompt ??
      vi.fn(async () => ({
        ok: false as const,
        code: 'PACKAGE_UNREADABLE',
        message: '任务包缺失或损坏，请重新生成任务包。',
      })),
    copyToClipboard:
      overrides.copyToClipboard ?? vi.fn(async () => ({ ok: true as const })),
    injectPrompt:
      overrides.injectPrompt ?? vi.fn(async () => ({ ok: true as const })),
  };
  return { api, browserListeners };
}

async function render(api: ReturnType<typeof createApi>['api']) {
  const { renderApplication } = await import('../../src/renderer/app.js');
  await renderApplication(document.getElementById('root') as HTMLElement, api);
}

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  observed: Element[] = [];
  constructor(public callback: () => void) {
    FakeResizeObserver.instances.push(this);
  }
  observe = vi.fn((target: Element) => {
    this.observed.push(target);
  });
  unobserve = vi.fn();
  disconnect = vi.fn();
  trigger(): void {
    this.callback();
  }
}

function rect(
  left: number,
  top: number,
  width: number,
  height: number,
): DOMRect {
  return {
    x: left,
    y: top,
    width,
    height,
    top,
    left,
    right: left + width,
    bottom: top + height,
    toJSON: () => ({}),
  } as DOMRect;
}

describe('browser panel', () => {
  beforeEach(() => {
    document.body.innerHTML = '<main id="root"></main>';
    FakeResizeObserver.instances = [];
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not render the browser panel when settings are not ok', async () => {
    const { api } = createApi({
      getSettings: async () => ({
        ok: false as const,
        status: 'missing' as const,
        path: 'D:/settings.json',
        message: '尚未选择任务根目录。',
      }),
    });
    await render(api);
    expect(document.querySelector('[data-testid="browser-panel"]')).toBeNull();
    expect(
      document.querySelector('[data-testid="browser-view-host"]'),
    ).toBeNull();
    expect(
      document.querySelector('[data-testid="settings-status"]'),
    ).not.toBeNull();
    expect(api.getBrowserState).not.toHaveBeenCalled();
  });

  it('uses a two-column workspace with the browser beside the task panel', async () => {
    const { api } = createApi();
    await render(api);

    const workspace = document.querySelector('[data-testid="workspace"]');
    expect(workspace).not.toBeNull();
    expect(
      workspace?.querySelector('[data-testid="task-panel"]'),
    ).not.toBeNull();
    expect(
      workspace?.querySelector('[data-testid="browser-panel"]'),
    ).not.toBeNull();
    expect(
      document.querySelector('[data-testid="browser-view-host"]'),
    ).not.toBeNull();
  });

  it('collapses the task sidebar when opening a browser entry and expands it again', async () => {
    const { api } = createApi({
      openBrowser: vi.fn(async () => ({
        ok: true as const,
        state: {
          entries: structuredClone(defaultEntries),
          active: activeState({ loading: true }),
          lastError: null,
        },
      })),
    });
    await render(api);
    const workspace = document.querySelector<HTMLElement>(
      '[data-testid="workspace"]',
    ) as HTMLElement;
    expect(workspace.dataset.sidebarCollapsed).not.toBe('true');

    document
      .querySelector<HTMLButtonElement>('[data-testid="browser-entry"]')
      ?.click();
    await vi.waitFor(() =>
      expect(workspace.dataset.sidebarCollapsed).toBe('true'),
    );

    document
      .querySelector<HTMLButtonElement>('[data-testid="sidebar-toggle"]')
      ?.click();
    expect(workspace.dataset.sidebarCollapsed).not.toBe('true');
  });

  it('renders the local task panel beside the browser entries and a hidden view host', async () => {
    const { api } = createApi();
    await render(api);

    await vi.waitFor(() =>
      expect(api.getBrowserState).toHaveBeenCalledTimes(1),
    );
    expect(document.querySelector('[data-testid="task-form"]')).not.toBeNull();
    expect(
      document.querySelector('[data-testid="browser-panel"]'),
    ).not.toBeNull();
    const entries = [
      ...document.querySelectorAll<HTMLButtonElement>(
        '[data-testid="browser-entry"]',
      ),
    ];
    expect(entries.map((entry) => entry.textContent)).toEqual([
      'DeepSeek',
      '元宝',
    ]);
    expect(
      document.querySelector('[data-testid="browser-custom-url"]'),
    ).not.toBeNull();
    expect(
      document.querySelector('[data-testid="browser-remember"]'),
    ).not.toBeNull();
    expect(
      document.querySelector('[data-testid="browser-open-custom"]'),
    ).not.toBeNull();
    expect(
      document.querySelector<HTMLButtonElement>(
        '[data-testid="browser-clear-profile"]',
      )?.disabled,
    ).toBe(true);
    expect(
      document
        .querySelector('[data-testid="browser-view-host"]')
        ?.getAttribute('aria-hidden'),
    ).toBe('true');
    expect(api.getBrowserState).toHaveBeenCalledTimes(1);
    expect(api.onBrowserStateChanged).toHaveBeenCalledTimes(1);
  });

  it('opens a preset entry via openBrowser and shows the active site', async () => {
    const { api } = createApi({
      openBrowser: vi.fn(async () => ({
        ok: true as const,
        state: {
          entries: structuredClone(defaultEntries),
          active: activeState({ loading: true }),
          lastError: null,
        },
      })),
    });
    await render(api);

    document
      .querySelector<HTMLButtonElement>('[data-testid="browser-entry"]')
      ?.click();

    await vi.waitFor(() =>
      expect(api.openBrowser).toHaveBeenCalledWith('deepseek'),
    );
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="browser-active-site"]')
          ?.textContent,
      ).toContain('chat.deepseek.com'),
    );
    expect(document.querySelector('[data-testid="task-form"]')).not.toBeNull();
    expect(
      document.querySelector<HTMLButtonElement>(
        '[data-testid="browser-clear-profile"]',
      )?.disabled,
    ).toBe(false);
  });

  it('submits a custom label with the URL when remembering a site', async () => {
    const openCustomBrowser = vi.fn(async () => ({
      ok: true as const,
      state: {
        entries: [
          ...structuredClone(defaultEntries),
          {
            id: 'custom-chatglm-cn',
            label: '智谱清言',
            url: 'https://chatglm.cn/',
          },
        ],
        active: activeState({
          entryId: 'custom-chatglm-cn',
          url: 'https://chatglm.cn/',
          hostname: 'chatglm.cn',
        }),
        lastError: null,
      },
    }));
    const { api } = createApi({ openCustomBrowser });
    await render(api);

    const labelInput = document.querySelector<HTMLInputElement>(
      '[data-testid="browser-custom-label"]',
    ) as HTMLInputElement;
    const urlInput = document.querySelector<HTMLInputElement>(
      '[data-testid="browser-custom-url"]',
    ) as HTMLInputElement;
    const remember = document.querySelector<HTMLInputElement>(
      '[data-testid="browser-remember"]',
    ) as HTMLInputElement;
    labelInput.value = '智谱清言';
    urlInput.value = 'https://chatglm.cn/';
    remember.checked = true;

    document
      .querySelector<HTMLButtonElement>('[data-testid="browser-open-custom"]')
      ?.click();

    await vi.waitFor(() =>
      expect(openCustomBrowser).toHaveBeenCalledWith({
        url: 'https://chatglm.cn/',
        remember: true,
        label: '智谱清言',
      }),
    );
    await vi.waitFor(() =>
      expect(
        [...document.querySelectorAll('[data-testid="browser-entry"]')].map(
          (button) => button.textContent,
        ),
      ).toContain('智谱清言'),
    );
  });

  it('submits a custom URL with the remember flag and surfaces validation errors', async () => {
    const openCustomBrowser = vi.fn(async () => ({
      ok: false as const,
      code: 'INVALID_URL' as const,
      message: '请输入 HTTPS 地址。',
    }));
    const { api } = createApi({ openCustomBrowser });
    await render(api);
    const input = document.querySelector<HTMLInputElement>(
      '[data-testid="browser-custom-url"]',
    ) as HTMLInputElement;
    const remember = document.querySelector<HTMLInputElement>(
      '[data-testid="browser-remember"]',
    ) as HTMLInputElement;
    input.value = 'https://example.com/path';
    remember.checked = true;

    document
      .querySelector<HTMLButtonElement>('[data-testid="browser-open-custom"]')
      ?.click();

    await vi.waitFor(() =>
      expect(openCustomBrowser).toHaveBeenCalledWith({
        url: 'https://example.com/path',
        remember: true,
      }),
    );
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="browser-error"]')?.textContent,
      ).toContain('INVALID_URL'),
    );
    expect(input.value).toBe('https://example.com/path');
    expect(remember.checked).toBe(true);
  });

  it('sends the active hostname when clearing the site profile', async () => {
    const clearBrowserProfile = vi.fn(async (hostname: string) => ({
      ok: true as const,
      hostname,
    }));
    const { api, browserListeners } = createApi({ clearBrowserProfile });
    await render(api);
    browserListeners[0]?.({
      entries: structuredClone(defaultEntries),
      active: activeState({
        entryId: 'yuanbao',
        url: 'https://yuanbao.tencent.com/',
        hostname: 'yuanbao.tencent.com',
      }),
      lastError: null,
    });

    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>(
          '[data-testid="browser-clear-profile"]',
        )?.disabled,
      ).toBe(false),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="browser-clear-profile"]')
      ?.click();

    await vi.waitFor(() =>
      expect(clearBrowserProfile).toHaveBeenCalledWith('yuanbao.tencent.com'),
    );
  });

  it('shows the clear-profile error and keeps the active state', async () => {
    const { api, browserListeners } = createApi({
      clearBrowserProfile: vi.fn(async () => ({
        ok: false as const,
        code: 'PROFILE_CLEAR_FAILED',
        message: '清除站点档案失败。',
      })),
    });
    await render(api);
    browserListeners[0]?.({
      entries: structuredClone(defaultEntries),
      active: activeState(),
      lastError: null,
    });
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>(
          '[data-testid="browser-clear-profile"]',
        )?.disabled,
      ).toBe(false),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="browser-clear-profile"]')
      ?.click();

    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="browser-error"]')?.textContent,
      ).toContain('PROFILE_CLEAR_FAILED'),
    );
    expect(
      document.querySelector('[data-testid="browser-active-site"]')
        ?.textContent,
    ).toContain('chat.deepseek.com');
  });

  it('reports the view host bounds on ResizeObserver and window resize for an active view', async () => {
    const setBrowserBounds = vi.fn(async () => ({ ok: true }));
    const { api, browserListeners } = createApi({ setBrowserBounds });
    await render(api);
    const host = document.querySelector<HTMLElement>(
      '[data-testid="browser-view-host"]',
    ) as HTMLElement;
    host.getBoundingClientRect = () => rect(12, 34, 640, 480);

    FakeResizeObserver.instances[0]?.trigger();
    expect(setBrowserBounds).not.toHaveBeenCalled();

    browserListeners[0]?.({
      entries: structuredClone(defaultEntries),
      active: activeState(),
      lastError: null,
    });
    await vi.waitFor(() =>
      expect(setBrowserBounds).toHaveBeenCalledWith({
        x: 12,
        y: 34,
        width: 640,
        height: 480,
      }),
    );

    const countAfterObserver = setBrowserBounds.mock.calls.length;
    host.getBoundingClientRect = () => rect(0, 50, 800, 600);
    window.dispatchEvent(new Event('resize'));
    await vi.waitFor(() =>
      expect(setBrowserBounds).toHaveBeenCalledWith({
        x: 0,
        y: 50,
        width: 800,
        height: 600,
      }),
    );
    expect(setBrowserBounds.mock.calls.length).toBeGreaterThan(
      countAfterObserver,
    );
  });

  it('toggles browser visibility when an active view exists', async () => {
    const setBrowserVisible = vi.fn(async () => ({ ok: true }));
    const { api, browserListeners } = createApi({ setBrowserVisible });
    await render(api);

    browserListeners[0]?.({
      entries: structuredClone(defaultEntries),
      active: activeState(),
      lastError: null,
    });
    await vi.waitFor(() =>
      expect(setBrowserVisible).toHaveBeenCalledWith(true),
    );

    document
      .querySelector<HTMLButtonElement>('[data-testid="browser-toggle"]')
      ?.click();
    await vi.waitFor(() =>
      expect(setBrowserVisible).toHaveBeenLastCalledWith(false),
    );

    document
      .querySelector<HTMLButtonElement>('[data-testid="browser-toggle"]')
      ?.click();
    await vi.waitFor(() =>
      expect(setBrowserVisible).toHaveBeenLastCalledWith(true),
    );
  });

  it('hides the native browser view while the login panel is open and restores it on close', async () => {
    const setBrowserVisible = vi.fn(async () => ({ ok: true }));
    const { api, browserListeners } = createApi({ setBrowserVisible });
    const idleLoginState = {
      running: false,
      code: null,
      output: '',
      message: '',
    };
    const apiWithLogin = {
      ...api,
      startBiliLogin: vi.fn(async () => ({
        ok: true as const,
        state: idleLoginState,
      })),
      stopBiliLogin: vi.fn(async () => ({
        ok: true as const,
        state: idleLoginState,
      })),
      getBiliLoginState: vi.fn(async () => ({
        ok: true as const,
        state: idleLoginState,
      })),
      checkBiliCredentials: vi.fn(async () => ({
        ok: true as const,
        configured: false,
      })),
    };
    const { renderApplication } = await import('../../src/renderer/app.js');
    await renderApplication(
      document.getElementById('root') as HTMLElement,
      apiWithLogin as never,
    );
    browserListeners[0]?.({
      entries: structuredClone(defaultEntries),
      active: activeState(),
      lastError: null,
    });
    await vi.waitFor(() =>
      expect(setBrowserVisible).toHaveBeenCalledWith(true),
    );

    const entry = document.querySelector<HTMLButtonElement>(
      '[data-testid="login-entry"]',
    );
    entry?.click();
    await vi.waitFor(() =>
      expect(setBrowserVisible).toHaveBeenLastCalledWith(false),
    );
    entry?.click();
    await vi.waitFor(() =>
      expect(setBrowserVisible).toHaveBeenLastCalledWith(true),
    );
  });

  it('reports bounds before showing the view when replacing the active view', async () => {
    const calls: string[] = [];
    const setBrowserBounds = vi.fn(async () => {
      calls.push('bounds');
      return { ok: true };
    });
    const setBrowserVisible = vi.fn(async (visible: boolean) => {
      calls.push(`visible:${visible}`);
      return { ok: true };
    });
    const { api, browserListeners } = createApi({
      setBrowserBounds,
      setBrowserVisible,
    });
    await render(api);
    const host = document.querySelector<HTMLElement>(
      '[data-testid="browser-view-host"]',
    ) as HTMLElement;
    host.getBoundingClientRect = () => rect(12, 34, 640, 480);

    browserListeners[0]?.({
      entries: structuredClone(defaultEntries),
      active: activeState(),
      lastError: null,
    });
    await vi.waitFor(() => expect(calls).toContain('visible:true'));
    expect(calls.indexOf('bounds')).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf('bounds')).toBeLessThan(calls.indexOf('visible:true'));
  });

  it('clears the active state and hides the view after clearing a profile', async () => {
    const setBrowserVisible = vi.fn(async () => ({ ok: true }));
    const clearBrowserProfile = vi.fn(async (hostname: string) => ({
      ok: true as const,
      hostname,
    }));
    const { api, browserListeners } = createApi({
      clearBrowserProfile,
      setBrowserVisible,
    });
    await render(api);
    browserListeners[0]?.({
      entries: structuredClone(defaultEntries),
      active: activeState({
        entryId: 'yuanbao',
        url: 'https://yuanbao.tencent.com/',
        hostname: 'yuanbao.tencent.com',
      }),
      lastError: null,
    });
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>(
          '[data-testid="browser-clear-profile"]',
        )?.disabled,
      ).toBe(false),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="browser-clear-profile"]')
      ?.click();
    await vi.waitFor(() =>
      expect(setBrowserVisible).toHaveBeenLastCalledWith(false),
    );
    expect(
      document.querySelector('[data-testid="browser-active-site"]')
        ?.textContent,
    ).toBe('当前站点：无');
    expect(clearBrowserProfile).toHaveBeenCalledWith('yuanbao.tencent.com');
  });

  it('removes a remembered custom entry via its delete button', async () => {
    const entries: BrowserEntry[] = [
      ...structuredClone(defaultEntries),
      {
        id: 'custom-chatglm-cn',
        label: '智谱清言',
        url: 'https://chatglm.cn/',
      },
    ];
    const removeBrowserEntry = vi.fn(async () => ({
      ok: true as const,
      entries: structuredClone(defaultEntries),
    }));
    const { api, browserListeners } = createApi({ removeBrowserEntry });
    await render(api);
    browserListeners[0]?.({
      entries: structuredClone(entries),
      active: null,
      lastError: null,
    });
    await vi.waitFor(() =>
      expect(
        document.querySelectorAll('[data-testid="browser-entry-remove"]'),
      ).toHaveLength(1),
    );

    document
      .querySelector<HTMLButtonElement>(
        '[data-testid="browser-entry-remove"][data-entry-id="custom-chatglm-cn"]',
      )
      ?.click();

    await vi.waitFor(() =>
      expect(removeBrowserEntry).toHaveBeenCalledWith('custom-chatglm-cn'),
    );
    await vi.waitFor(() =>
      expect(
        [...document.querySelectorAll('[data-testid="browser-entry"]')].map(
          (button) => button.textContent,
        ),
      ).toEqual(['DeepSeek', '元宝']),
    );
  });

  it('does not show a delete button on preset entries', async () => {
    const { api } = createApi();
    await render(api);
    expect(
      document.querySelectorAll('[data-testid="browser-entry-remove"]'),
    ).toHaveLength(0);
  });

  it('unsubscribes from browser state changes when the panel is replaced', async () => {
    const unsubscribe = vi.fn();
    const { api } = createApi({
      onBrowserStateChanged: vi.fn(() => unsubscribe),
    });
    await render(api);
    const { renderApplication } = await import('../../src/renderer/app.js');
    await renderApplication(
      document.getElementById('root') as HTMLElement,
      api,
    );
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});

describe('package prompt section', () => {
  beforeEach(() => {
    document.body.innerHTML = '<main id="root"></main>';
    FakeResizeObserver.instances = [];
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  });

  afterEach(() => {
    vi.useRealTimers();
    const holder = window as unknown as { __browserPanelCleanup?: () => void };
    holder.__browserPanelCleanup?.();
    delete holder.__browserPanelCleanup;
    vi.unstubAllGlobals();
  });

  async function renderWithCoordinator(
    coordinator: TaskPromptCoordinator,
    overrides: ApiOverrides = {},
  ) {
    const { api, browserListeners } = createApi(overrides);
    const { renderBrowserPanel } =
      await import('../../src/renderer/browser-panel.js');
    renderBrowserPanel(
      document.getElementById('root') as HTMLElement,
      api,
      structuredClone(defaultEntries),
      undefined,
      coordinator,
    );
    return { api, browserListeners };
  }

  function promptButton(testId: string): HTMLButtonElement | null {
    return document.querySelector<HTMLButtonElement>(
      `[data-testid="${testId}"]`,
    );
  }

  function promptText(testId: string): string {
    return (
      document.querySelector(`[data-testid="${testId}"]`)?.textContent ?? ''
    );
  }

  function browserState(active: BrowserState['active']): BrowserState {
    return {
      entries: structuredClone(defaultEntries),
      active,
      lastError: null,
    };
  }

  function packagePrompt(prompt = 'SINGLE-STARTUP-INSTRUCTION') {
    return {
      ok: true as const,
      prompt,
      chunkId: 'CHUNK-001',
      chunkCount: 5,
    };
  }

  async function settle(): Promise<void> {
    await vi.advanceTimersByTimeAsync(0);
  }

  it('shows a placeholder without an active task and no legacy chunk controls', async () => {
    await renderWithCoordinator(createTaskPromptCoordinator());
    expect(
      document.querySelector('[data-testid="package-prompt"]'),
    ).not.toBeNull();
    expect(promptText('package-prompt-hint')).toContain('打开任务后');
    expect(promptButton('package-prompt-copy')?.hidden).toBe(true);
    expect(promptButton('package-prompt-inject')?.hidden).toBe(true);
    for (const legacy of [
      'package-prompt-chunk',
      'package-prompt-chunks',
      'package-prompt-next',
      'package-prompt-reset',
      'package-prompt-stop',
    ]) {
      expect(
        document.querySelector(`[data-testid="${legacy}"]`),
        legacy,
      ).toBeNull();
    }
  });

  it('shows a loading hint while the package chunk count is unknown', async () => {
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('task-loading', null);
    await renderWithCoordinator(coordinator);
    expect(promptText('package-prompt-hint')).toContain('正在读取任务包');
    expect(promptButton('package-prompt-copy')?.hidden).toBe(true);
    expect(promptButton('package-prompt-inject')?.hidden).toBe(true);

    coordinator.set('task-loading', 5);
    await vi.waitFor(() =>
      expect(promptButton('package-prompt-copy')?.hidden).toBe(false),
    );
  });

  it('renders a compact bar with copy and inject buttons for a multi-chunk task', async () => {
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('task-bar', 5);
    await renderWithCoordinator(coordinator);
    const copy = promptButton('package-prompt-copy');
    const inject = promptButton('package-prompt-inject');
    expect(copy?.hidden).toBe(false);
    expect(copy?.textContent).toBe('复制指令');
    expect(inject?.hidden).toBe(false);
    expect(inject?.textContent).toBe('一键注入');
    const hint = document.querySelector<HTMLElement>(
      '[data-testid="package-prompt-inject-hint"]',
    );
    expect(hint?.hidden).toBe(false);
    expect(hint?.textContent).toContain('注入前请先在网页输入框中点一下聚焦');
    expect(hint?.textContent).toContain('不会自动发送');
    expect(hint?.textContent).toContain(
      '提示词已包含完整处理规则、输出模板、自检清单、视频信息和全部字幕',
    );
    expect(hint?.textContent).toContain('无需上传 package/ 目录或运行脚本');
    expect(hint?.textContent).not.toContain('手动上传整个 package/ 目录');
    expect(hint?.textContent).not.toContain('应用不会自动上传');
    for (const legacy of [
      'package-prompt-chunk',
      'package-prompt-chunks',
      'package-prompt-next',
      'package-prompt-reset',
      'package-prompt-stop',
    ]) {
      expect(
        document.querySelector(`[data-testid="${legacy}"]`),
        legacy,
      ).toBeNull();
    }
  });

  it('copies the self-contained prompt once without changing inject state', async () => {
    vi.useFakeTimers();
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('task-copy', 5);
    const getPackagePrompt = vi.fn(async () => packagePrompt('COPY-ME'));
    const copyToClipboard = vi.fn(async () => ({ ok: true as const }));
    await renderWithCoordinator(coordinator, {
      getPackagePrompt,
      copyToClipboard,
    });

    promptButton('package-prompt-copy')?.click();
    await settle();
    expect(getPackagePrompt).toHaveBeenCalledTimes(1);
    expect(getPackagePrompt).toHaveBeenCalledWith('task-copy', 1);
    expect(copyToClipboard).toHaveBeenCalledTimes(1);
    expect(copyToClipboard).toHaveBeenCalledWith('COPY-ME');
    expect(promptText('package-prompt-hint')).toContain('指令已复制');
    expect(promptButton('package-prompt-copy')?.disabled).toBe(false);
    expect(promptButton('package-prompt-inject')?.textContent).toBe('一键注入');
    await vi.advanceTimersByTimeAsync(5000);
    await settle();
    expect(getPackagePrompt).toHaveBeenCalledTimes(1);
    expect(copyToClipboard).toHaveBeenCalledTimes(1);

    promptButton('package-prompt-inject')?.click();
    await settle();
    expect(getPackagePrompt).toHaveBeenCalledTimes(2);
    expect(getPackagePrompt).toHaveBeenLastCalledWith('task-copy', 1);
    expect(copyToClipboard).toHaveBeenCalledTimes(1);
  });

  it('shows the stable error code when reading the package fails and allows retry', async () => {
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('task-read-fail', 2);
    const getPackagePrompt = vi
      .fn<BrowserPanelApi['getPackagePrompt']>()
      .mockResolvedValueOnce({
        ok: false,
        code: 'PACKAGE_UNREADABLE',
        message: '任务包缺失或损坏，请重新生成任务包。',
      })
      .mockResolvedValueOnce(packagePrompt('RETRY-OK'));
    const copyToClipboard = vi.fn(async () => ({ ok: true as const }));
    await renderWithCoordinator(coordinator, {
      getPackagePrompt,
      copyToClipboard,
    });

    promptButton('package-prompt-copy')?.click();
    await vi.waitFor(() =>
      expect(promptText('package-prompt-error')).toContain(
        'PACKAGE_UNREADABLE',
      ),
    );
    expect(copyToClipboard).not.toHaveBeenCalled();
    expect(promptButton('package-prompt-copy')?.disabled).toBe(false);
    expect(promptButton('package-prompt-copy')?.textContent).toBe('复制指令');

    promptButton('package-prompt-copy')?.click();
    await vi.waitFor(() =>
      expect(copyToClipboard).toHaveBeenCalledWith('RETRY-OK'),
    );
    expect(promptText('package-prompt-error')).toBe('');
  });

  it('shows the error when the clipboard write fails and keeps controls ready', async () => {
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('task-clip-fail', 1);
    const copyToClipboard = vi
      .fn<BrowserPanelApi['copyToClipboard']>()
      .mockResolvedValueOnce({
        ok: false,
        code: 'CLIPBOARD_UNAVAILABLE',
        message: '剪贴板不可用。',
      })
      .mockResolvedValueOnce({ ok: true });
    await renderWithCoordinator(coordinator, {
      getPackagePrompt: vi.fn(async () => packagePrompt()),
      copyToClipboard,
    });

    promptButton('package-prompt-copy')?.click();
    await vi.waitFor(() =>
      expect(promptText('package-prompt-error')).toBe(
        'CLIPBOARD_UNAVAILABLE: 剪贴板不可用。',
      ),
    );
    expect(promptButton('package-prompt-copy')?.disabled).toBe(false);
    expect(promptButton('package-prompt-inject')?.disabled).toBe(false);

    promptButton('package-prompt-copy')?.click();
    await vi.waitFor(() =>
      expect(promptText('package-prompt-hint')).toContain('指令已复制'),
    );
    expect(copyToClipboard).toHaveBeenCalledTimes(2);
  });

  it('shows CLIPBOARD_TOO_LARGE for an oversized self-contained prompt and keeps controls ready', async () => {
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('task-too-large', 2);
    const getPackagePrompt = vi.fn(async () => packagePrompt('HUGE-PROMPT'));
    const copyToClipboard = vi
      .fn<BrowserPanelApi['copyToClipboard']>()
      .mockResolvedValueOnce({
        ok: false,
        code: 'CLIPBOARD_TOO_LARGE',
        message: '提示词超过剪贴板上限。',
      })
      .mockResolvedValueOnce({ ok: true });
    const injectPrompt = vi
      .fn<BrowserPanelApi['injectPrompt']>()
      .mockResolvedValueOnce({
        ok: false,
        code: 'CLIPBOARD_TOO_LARGE',
        message: '提示词超过剪贴板上限。',
      });
    await renderWithCoordinator(coordinator, {
      getPackagePrompt,
      copyToClipboard,
      injectPrompt,
    });

    promptButton('package-prompt-copy')?.click();
    await vi.waitFor(() =>
      expect(promptText('package-prompt-error')).toBe(
        'CLIPBOARD_TOO_LARGE: 提示词超过剪贴板上限。',
      ),
    );
    expect(copyToClipboard).toHaveBeenCalledWith('HUGE-PROMPT');
    expect(promptButton('package-prompt-copy')?.disabled).toBe(false);
    expect(promptButton('package-prompt-inject')?.disabled).toBe(false);

    promptButton('package-prompt-inject')?.click();
    await vi.waitFor(() =>
      expect(injectPrompt).toHaveBeenCalledWith('HUGE-PROMPT', false),
    );
    expect(promptText('package-prompt-error')).toBe(
      'CLIPBOARD_TOO_LARGE: 提示词超过剪贴板上限。',
    );
    expect(promptButton('package-prompt-inject')?.disabled).toBe(false);
    expect(promptButton('package-prompt-inject')?.textContent).toBe(
      '重新一键注入',
    );

    promptButton('package-prompt-copy')?.click();
    await vi.waitFor(() =>
      expect(promptButton('package-prompt-copy')?.disabled).toBe(false),
    );
    expect(promptText('package-prompt-error')).toBe('');
    expect(copyToClipboard).toHaveBeenCalledTimes(2);
  });

  it('injects the instruction once with clear=false and never on a timer', async () => {
    vi.useFakeTimers();
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('task-inject', 5);
    const getPackagePrompt = vi.fn(async () => packagePrompt('INJECT-ME'));
    const injectPrompt = vi.fn(async () => ({ ok: true as const }));
    await renderWithCoordinator(coordinator, {
      getPackagePrompt,
      injectPrompt,
    });

    promptButton('package-prompt-inject')?.click();
    await settle();
    expect(getPackagePrompt).toHaveBeenCalledTimes(1);
    expect(getPackagePrompt).toHaveBeenCalledWith('task-inject', 1);
    expect(injectPrompt).toHaveBeenCalledTimes(1);
    expect(injectPrompt).toHaveBeenCalledWith('INJECT-ME', false);
    const inject = promptButton('package-prompt-inject');
    expect(inject?.disabled).toBe(false);
    expect(inject?.textContent).toBe('重新一键注入');
    const hint = promptText('package-prompt-inject-hint');
    expect(hint).toContain('注入前请先在网页输入框中点一下聚焦');
    expect(hint).toContain('重新注入会先清空网页输入框当前内容');
    expect(hint).toContain('不会自动发送');
    expect(hint).toContain('提示词已包含完整处理规则');

    await vi.advanceTimersByTimeAsync(10_000);
    await settle();
    expect(getPackagePrompt).toHaveBeenCalledTimes(1);
    expect(injectPrompt).toHaveBeenCalledTimes(1);
  });

  it('re-injects with clear=true once and warns before and during the round', async () => {
    vi.useFakeTimers();
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('task-reinject', 2);
    const getPackagePrompt = vi.fn(async () => packagePrompt('REINJECT-ME'));
    let releaseSecond: (value: { ok: true }) => void = () => undefined;
    let calls = 0;
    const injectPrompt = vi.fn(
      (_text: string, _clear: boolean): Promise<{ ok: true }> => {
        calls += 1;
        if (calls === 2) {
          return new Promise<{ ok: true }>((resolve) => {
            releaseSecond = resolve;
          });
        }
        return Promise.resolve({ ok: true as const });
      },
    );
    await renderWithCoordinator(coordinator, {
      getPackagePrompt,
      injectPrompt,
    });

    promptButton('package-prompt-inject')?.click();
    await settle();
    expect(injectPrompt).toHaveBeenNthCalledWith(1, 'REINJECT-ME', false);
    expect(promptButton('package-prompt-inject')?.textContent).toBe(
      '重新一键注入',
    );
    expect(promptText('package-prompt-inject-hint')).toContain(
      '重新注入会先清空网页输入框当前内容',
    );

    promptButton('package-prompt-inject')?.click();
    await settle();
    expect(injectPrompt).toHaveBeenNthCalledWith(2, 'REINJECT-ME', true);
    expect(promptButton('package-prompt-inject')?.disabled).toBe(true);
    expect(promptButton('package-prompt-inject')?.textContent).toBe('注入中…');
    expect(promptText('package-prompt-inject-hint')).toContain(
      '重新注入会先清空网页输入框当前内容',
    );

    releaseSecond({ ok: true });
    await settle();
    expect(getPackagePrompt).toHaveBeenCalledTimes(2);
    expect(getPackagePrompt).toHaveBeenNthCalledWith(1, 'task-reinject', 1);
    expect(getPackagePrompt).toHaveBeenNthCalledWith(2, 'task-reinject', 1);
    expect(injectPrompt).toHaveBeenCalledTimes(2);
    expect(promptButton('package-prompt-inject')?.disabled).toBe(false);
    expect(promptButton('package-prompt-inject')?.textContent).toBe(
      '重新一键注入',
    );
  });

  it('does not clear when the first prompt read fails before any inject call', async () => {
    vi.useFakeTimers();
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('task-read-before-inject', 3);
    const getPackagePrompt = vi
      .fn<BrowserPanelApi['getPackagePrompt']>()
      .mockResolvedValueOnce({
        ok: false,
        code: 'TASK_NOT_FOUND',
        message: '任务不存在。',
      })
      .mockResolvedValueOnce(packagePrompt('OK-AFTER-READ'));
    const injectPrompt = vi.fn(async () => ({ ok: true as const }));
    await renderWithCoordinator(coordinator, {
      getPackagePrompt,
      injectPrompt,
    });

    promptButton('package-prompt-inject')?.click();
    await settle();
    expect(injectPrompt).not.toHaveBeenCalled();
    expect(promptText('package-prompt-error')).toBe(
      'TASK_NOT_FOUND: 任务不存在。',
    );
    expect(promptButton('package-prompt-inject')?.disabled).toBe(false);
    expect(promptButton('package-prompt-inject')?.textContent).toBe('一键注入');

    promptButton('package-prompt-inject')?.click();
    await settle();
    expect(injectPrompt).toHaveBeenCalledTimes(1);
    expect(injectPrompt).toHaveBeenCalledWith('OK-AFTER-READ', false);
    expect(promptText('package-prompt-error')).toBe('');
  });

  it('surfaces browser inject failures and leaves the button ready for retry', async () => {
    vi.useFakeTimers();
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('task-inject-fail', 2);
    const getPackagePrompt = vi.fn(async () => packagePrompt('INJECT-FAIL'));
    const injectPrompt = vi
      .fn<BrowserPanelApi['injectPrompt']>()
      .mockResolvedValueOnce({
        ok: false,
        code: 'BROWSER_UNAVAILABLE',
        message: '当前没有可注入的浏览器页面。',
      })
      .mockResolvedValueOnce({ ok: true });
    await renderWithCoordinator(coordinator, {
      getPackagePrompt,
      injectPrompt,
    });

    promptButton('package-prompt-inject')?.click();
    await settle();
    expect(promptText('package-prompt-error')).toBe(
      'BROWSER_UNAVAILABLE: 当前没有可注入的浏览器页面。',
    );
    expect(promptButton('package-prompt-inject')?.disabled).toBe(false);
    expect(promptButton('package-prompt-inject')?.textContent).toBe(
      '重新一键注入',
    );
    expect(promptButton('package-prompt-copy')?.disabled).toBe(false);
    await vi.advanceTimersByTimeAsync(5000);
    await settle();
    expect(getPackagePrompt).toHaveBeenCalledTimes(1);
    expect(injectPrompt).toHaveBeenCalledTimes(1);

    promptButton('package-prompt-inject')?.click();
    await settle();
    expect(injectPrompt).toHaveBeenCalledTimes(2);
    expect(injectPrompt).toHaveBeenLastCalledWith('INJECT-FAIL', true);
    expect(promptText('package-prompt-error')).toBe('');
  });

  it('surfaces a thrown inject call without scheduling another attempt', async () => {
    vi.useFakeTimers();
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('task-inject-throw', 1);
    const injectPrompt = vi.fn(async () => {
      throw new Error('boom');
    });
    await renderWithCoordinator(coordinator, {
      getPackagePrompt: vi.fn(async () => packagePrompt()),
      injectPrompt,
    });

    promptButton('package-prompt-inject')?.click();
    await settle();
    expect(promptText('package-prompt-error')).toBe(
      '注入到网页输入框失败: boom',
    );
    expect(promptButton('package-prompt-inject')?.disabled).toBe(false);
    await vi.advanceTimersByTimeAsync(5000);
    await settle();
    expect(injectPrompt).toHaveBeenCalledTimes(1);
  });

  it('disables both controls while copying or injecting and ignores extra clicks', async () => {
    vi.useFakeTimers();
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('task-busy', 2);
    let releasePrompt: (value: ReturnType<typeof packagePrompt>) => void = () =>
      undefined;
    const getPackagePrompt = vi.fn(
      () =>
        new Promise<ReturnType<typeof packagePrompt>>((resolve) => {
          releasePrompt = resolve;
        }),
    );
    const copyToClipboard = vi.fn(async () => ({ ok: true as const }));
    const injectPrompt = vi.fn(async () => ({ ok: true as const }));
    await renderWithCoordinator(coordinator, {
      getPackagePrompt,
      copyToClipboard,
      injectPrompt,
    });

    promptButton('package-prompt-inject')?.click();
    expect(promptButton('package-prompt-copy')?.disabled).toBe(true);
    expect(promptButton('package-prompt-inject')?.disabled).toBe(true);
    expect(promptButton('package-prompt-inject')?.textContent).toBe('注入中…');
    promptButton('package-prompt-copy')?.click();
    promptButton('package-prompt-inject')?.click();
    expect(getPackagePrompt).toHaveBeenCalledTimes(1);

    releasePrompt(packagePrompt());
    await settle();
    expect(getPackagePrompt).toHaveBeenCalledTimes(1);
    expect(copyToClipboard).not.toHaveBeenCalled();
    expect(injectPrompt).toHaveBeenCalledTimes(1);
    expect(promptButton('package-prompt-copy')?.disabled).toBe(false);
    expect(promptButton('package-prompt-inject')?.disabled).toBe(false);
  });

  it('resets injection state when switching tasks, including back to an injected task', async () => {
    vi.useFakeTimers();
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('task-a', 2);
    const getPackagePrompt = vi.fn(async (taskId: string) =>
      packagePrompt(`PROMPT-${taskId}`),
    );
    const injectPrompt = vi.fn(async () => ({ ok: true as const }));
    await renderWithCoordinator(coordinator, {
      getPackagePrompt,
      injectPrompt,
    });

    promptButton('package-prompt-inject')?.click();
    await settle();
    expect(getPackagePrompt).toHaveBeenLastCalledWith('task-a', 1);
    expect(injectPrompt).toHaveBeenLastCalledWith('PROMPT-task-a', false);
    expect(promptButton('package-prompt-inject')?.textContent).toBe(
      '重新一键注入',
    );

    coordinator.set('task-b', 2);
    expect(promptButton('package-prompt-inject')?.textContent).toBe('一键注入');
    expect(promptText('package-prompt-inject-hint')).toContain(
      '注入前请先在网页输入框中点一下聚焦',
    );
    promptButton('package-prompt-inject')?.click();
    await settle();
    expect(getPackagePrompt).toHaveBeenLastCalledWith('task-b', 1);
    expect(injectPrompt).toHaveBeenLastCalledWith('PROMPT-task-b', false);

    coordinator.set('task-a', 2);
    expect(promptButton('package-prompt-inject')?.textContent).toBe('一键注入');
    promptButton('package-prompt-inject')?.click();
    await settle();
    expect(getPackagePrompt).toHaveBeenLastCalledWith('task-a', 1);
    expect(injectPrompt).toHaveBeenLastCalledWith('PROMPT-task-a', false);
    expect(injectPrompt).toHaveBeenCalledTimes(3);
  });

  it('ignores an in-flight read after switching tasks and never injects the old response', async () => {
    vi.useFakeTimers();
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('task-old', 2);
    let releaseOld: (value: ReturnType<typeof packagePrompt>) => void = () =>
      undefined;
    const getPackagePrompt = vi.fn(
      (taskId: string) =>
        new Promise<ReturnType<typeof packagePrompt>>((resolve) => {
          if (taskId === 'task-old') {
            releaseOld = resolve;
            return;
          }
          resolve(packagePrompt('PROMPT-NEW'));
        }),
    );
    const injectPrompt = vi.fn(async () => ({ ok: true as const }));
    await renderWithCoordinator(coordinator, {
      getPackagePrompt,
      injectPrompt,
    });

    promptButton('package-prompt-inject')?.click();
    await vi.waitFor(() =>
      expect(getPackagePrompt).toHaveBeenCalledWith('task-old', 1),
    );
    coordinator.set('task-new', 2);
    releaseOld(packagePrompt('PROMPT-OLD'));
    await settle();
    expect(injectPrompt).not.toHaveBeenCalled();
    expect(promptButton('package-prompt-inject')?.textContent).toBe('一键注入');
    expect(promptButton('package-prompt-inject')?.disabled).toBe(false);

    promptButton('package-prompt-inject')?.click();
    await settle();
    expect(getPackagePrompt).toHaveBeenLastCalledWith('task-new', 1);
    expect(injectPrompt).toHaveBeenCalledTimes(1);
    expect(injectPrompt).toHaveBeenCalledWith('PROMPT-NEW', false);
  });

  it('ignores an in-flight read after the panel is unloaded', async () => {
    vi.useFakeTimers();
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('task-unload', 2);
    let releasePrompt: (value: ReturnType<typeof packagePrompt>) => void = () =>
      undefined;
    const getPackagePrompt = vi.fn(
      () =>
        new Promise<ReturnType<typeof packagePrompt>>((resolve) => {
          releasePrompt = resolve;
        }),
    );
    const injectPrompt = vi.fn(async () => ({ ok: true as const }));
    await renderWithCoordinator(coordinator, {
      getPackagePrompt,
      injectPrompt,
    });

    promptButton('package-prompt-inject')?.click();
    await vi.waitFor(() => expect(getPackagePrompt).toHaveBeenCalledTimes(1));
    const holder = window as unknown as { __browserPanelCleanup?: () => void };
    holder.__browserPanelCleanup?.();
    releasePrompt(packagePrompt('AFTER-UNLOAD'));
    await settle();
    expect(injectPrompt).not.toHaveBeenCalled();
    expect(promptText('package-prompt-error')).toBe('');
  });

  it('does not paste when the active browser target changes during an in-flight read', async () => {
    for (const nextActive of [
      activeState({ url: 'https://chat.deepseek.com/next' }),
      activeState({ partitionKey: 'persist:v1:other.example' }),
      null,
    ]) {
      vi.useFakeTimers();
      const coordinator = createTaskPromptCoordinator();
      coordinator.set('task-target', 3);
      let releasePrompt: (
        value: ReturnType<typeof packagePrompt>,
      ) => void = () => undefined;
      const getPackagePrompt = vi.fn(
        () =>
          new Promise<ReturnType<typeof packagePrompt>>((resolve) => {
            releasePrompt = resolve;
          }),
      );
      const injectPrompt = vi.fn(async () => ({ ok: true as const }));
      const { browserListeners } = await renderWithCoordinator(coordinator, {
        getPackagePrompt,
        injectPrompt,
      });
      await settle();
      const notify = browserListeners[0];
      expect(notify).toBeDefined();
      notify?.(browserState(activeState()));

      promptButton('package-prompt-inject')?.click();
      await vi.waitFor(() => expect(getPackagePrompt).toHaveBeenCalledTimes(1));
      notify?.(browserState(nextActive));
      releasePrompt(packagePrompt('TARGET-CHANGED'));
      await settle();
      expect(injectPrompt).not.toHaveBeenCalled();
      expect(promptButton('package-prompt-inject')?.disabled).toBe(false);
      expect(promptButton('package-prompt-inject')?.textContent).toBe(
        '一键注入',
      );
      await vi.advanceTimersByTimeAsync(5000);
      await settle();
      expect(getPackagePrompt).toHaveBeenCalledTimes(1);
      expect(injectPrompt).not.toHaveBeenCalled();

      const holder = window as unknown as {
        __browserPanelCleanup?: () => void;
      };
      holder.__browserPanelCleanup?.();
      delete holder.__browserPanelCleanup;
      vi.useRealTimers();
      document.body.innerHTML = '<main id="root"></main>';
    }
  });

  it('keeps injecting when the same view reports loading or title updates', async () => {
    vi.useFakeTimers();
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('task-same-view', 2);
    let releasePrompt: (value: ReturnType<typeof packagePrompt>) => void = () =>
      undefined;
    const getPackagePrompt = vi.fn(
      () =>
        new Promise<ReturnType<typeof packagePrompt>>((resolve) => {
          releasePrompt = resolve;
        }),
    );
    const injectPrompt = vi.fn(async () => ({ ok: true as const }));
    const { browserListeners } = await renderWithCoordinator(coordinator, {
      getPackagePrompt,
      injectPrompt,
    });
    await settle();
    const notify = browserListeners[0];
    expect(notify).toBeDefined();
    notify?.(browserState(activeState()));

    promptButton('package-prompt-inject')?.click();
    await vi.waitFor(() => expect(getPackagePrompt).toHaveBeenCalledTimes(1));
    notify?.(browserState(activeState({ loading: true, title: '新标题' })));
    releasePrompt(packagePrompt('SAME-VIEW'));
    await settle();
    expect(injectPrompt).toHaveBeenCalledTimes(1);
    expect(injectPrompt).toHaveBeenCalledWith('SAME-VIEW', false);
    expect(promptButton('package-prompt-inject')?.textContent).toBe(
      '重新一键注入',
    );
  });
});

describe('browser fullscreen', () => {
  beforeEach(() => {
    document.body.innerHTML = '<main id="root"></main>';
    FakeResizeObserver.instances = [];
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('disables the fullscreen toggle without an active browser', async () => {
    const { api } = createApi();
    await render(api);
    const button = document.querySelector<HTMLButtonElement>(
      '[data-testid="browser-fullscreen-toggle"]',
    );
    expect(button).not.toBeNull();
    expect(button?.disabled).toBe(true);
    expect(button?.textContent).toBe('全屏');
  });

  it('toggles fullscreen and resets when the browser closes', async () => {
    const clearBrowserProfile = vi.fn(async () => ({
      ok: true as const,
      hostname: 'chat.deepseek.com',
    }));
    const { api } = createApi({
      openBrowser: vi.fn(async () => ({
        ok: true as const,
        state: {
          entries: structuredClone(defaultEntries),
          active: activeState(),
          lastError: null,
        },
      })),
      clearBrowserProfile,
    });
    await render(api);
    document
      .querySelector<HTMLButtonElement>('[data-testid="browser-entry"]')
      ?.click();
    const button = document.querySelector<HTMLButtonElement>(
      '[data-testid="browser-fullscreen-toggle"]',
    );
    await vi.waitFor(() => expect(button?.disabled).toBe(false));

    button?.click();
    const workspace = document.querySelector<HTMLElement>(
      '[data-testid="workspace"]',
    );
    const root = document.getElementById('root');
    expect(workspace?.dataset.browserFullscreen).toBe('true');
    expect(root?.dataset.browserFullscreen).toBe('true');
    expect(button?.textContent).toBe('退出全屏');
    expect(
      document
        .querySelector('[data-testid="browser-panel"]')
        ?.getAttribute('data-fullscreen'),
    ).toBe('true');

    button?.click();
    expect(workspace?.dataset.browserFullscreen).toBe('false');
    expect(button?.textContent).toBe('全屏');

    button?.click();
    expect(workspace?.dataset.browserFullscreen).toBe('true');
    document
      .querySelector<HTMLButtonElement>('[data-testid="browser-clear-profile"]')
      ?.click();
    await vi.waitFor(() =>
      expect(workspace?.dataset.browserFullscreen).toBe('false'),
    );
    expect(root?.dataset.browserFullscreen).toBe('false');
  });
});
