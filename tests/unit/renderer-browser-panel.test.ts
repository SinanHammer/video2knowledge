// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserState } from '../../src/shared/browser-schema.js';
import type { BrowserEntry } from '../../src/shared/settings-schema.js';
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
  openBrowser?: BrowserPanelApi['openBrowser'];
  openCustomBrowser?: BrowserPanelApi['openCustomBrowser'];
  clearBrowserProfile?: BrowserPanelApi['clearBrowserProfile'];
  removeBrowserEntry?: BrowserPanelApi['removeBrowserEntry'];
  setBrowserBounds?: BrowserPanelApi['setBrowserBounds'];
  setBrowserVisible?: BrowserPanelApi['setBrowserVisible'];
  onBrowserStateChanged?: BrowserPanelApi['onBrowserStateChanged'];
  getPackagePrompt?: BrowserPanelApi['getPackagePrompt'];
  copyToClipboard?: BrowserPanelApi['copyToClipboard'];
}

function createApi(overrides: ApiOverrides = {}) {
  const browserListeners: Array<(state: BrowserState) => void> = [];
  const noopTask = () => Promise.reject(new Error('not used in browser tests'));
  const api: BrowserPanelApi & {
    getSettings: () => Promise<SettingsLoadResult>;
    chooseTaskRoot: () => Promise<{ ok: true }>;
    repairCorrupt: () => Promise<{ ok: true }>;
    archiveFutureVersion: () => Promise<{ ok: true }>;
    createTask: () => Promise<never>;
    createPart: () => Promise<never>;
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
        },
      })),
    chooseTaskRoot: async () => ({ ok: true as const }),
    repairCorrupt: async () => ({ ok: true as const }),
    archiveFutureVersion: async () => ({ ok: true as const }),
    createTask: noopTask,
    createPart: noopTask,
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
    vi.unstubAllGlobals();
  });

  async function renderWithCoordinator(
    coordinator: TaskPromptCoordinator,
    overrides: ApiOverrides = {},
  ) {
    const { api } = createApi(overrides);
    const { renderBrowserPanel } =
      await import('../../src/renderer/browser-panel.js');
    renderBrowserPanel(
      document.getElementById('root') as HTMLElement,
      api,
      structuredClone(defaultEntries),
      undefined,
      coordinator,
    );
    return api;
  }

  it('shows a placeholder without an active task', async () => {
    await renderWithCoordinator(createTaskPromptCoordinator());
    expect(
      document.querySelector('[data-testid="package-prompt"]'),
    ).not.toBeNull();
    expect(
      document.querySelector('[data-testid="package-prompt-hint"]')
        ?.textContent,
    ).toContain('打开任务后');
    expect(
      document.querySelectorAll('[data-testid="package-prompt-chunk"]'),
    ).toHaveLength(0);
  });

  it('shows a loading hint while the package chunk count is unknown', async () => {
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('20261227T120000-BV1GJ411x7h7-p1', null);
    await renderWithCoordinator(coordinator);
    expect(
      document.querySelector('[data-testid="package-prompt-hint"]')
        ?.textContent,
    ).toContain('正在读取任务包');
  });

  it('renders compact chunk chips and copies the next chunk in order', async () => {
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('20261227T120000-BV1GJ411x7h7-p1', 2);
    const getPackagePrompt = vi.fn(
      async (_taskId: string, chunkIndex: number) =>
        ({
          ok: true,
          prompt: `PROMPT-${chunkIndex}`,
          chunkId: `CHUNK-00${chunkIndex}`,
          chunkCount: 2,
        }) as const,
    );
    const copyToClipboard = vi.fn(async () => ({ ok: true as const }));
    await renderWithCoordinator(coordinator, {
      getPackagePrompt,
      copyToClipboard,
    });

    const chips = () => [
      ...document.querySelectorAll<HTMLButtonElement>(
        '[data-testid="package-prompt-chunk"]',
      ),
    ];
    const next = () =>
      document.querySelector<HTMLButtonElement>(
        '[data-testid="package-prompt-next"]',
      );
    const hint = () =>
      document.querySelector('[data-testid="package-prompt-hint"]')
        ?.textContent ?? '';

    expect(chips().map((chip) => chip.textContent)).toEqual(['1', '2']);
    expect(chips().map((chip) => chip.dataset.copied)).toEqual([
      'false',
      'false',
    ]);
    expect(next()?.hidden).toBe(false);
    expect(next()?.textContent).toBe('复制第 1 块');
    expect(hint()).toContain('已复制 0/2');

    next()?.click();
    await vi.waitFor(() => expect(hint()).toContain('已复制 1/2'));
    expect(getPackagePrompt).toHaveBeenCalledWith(
      '20261227T120000-BV1GJ411x7h7-p1',
      1,
    );
    expect(copyToClipboard).toHaveBeenCalledWith('PROMPT-1');
    expect(chips()[0]?.dataset.copied).toBe('true');
    expect(chips()[0]?.textContent).toBe('✓1');
    expect(next()?.textContent).toBe('复制第 2 块');

    next()?.click();
    await vi.waitFor(() => expect(hint()).toContain('全部 2 块已复制 ✓'));
    expect(copyToClipboard).toHaveBeenLastCalledWith('PROMPT-2');
    expect(chips().every((chip) => chip.dataset.copied === 'true')).toBe(true);
    expect(next()?.hidden).toBe(true);
    const reset = document.querySelector<HTMLButtonElement>(
      '[data-testid="package-prompt-reset"]',
    );
    expect(reset?.hidden).toBe(false);

    reset?.click();
    await vi.waitFor(() => expect(hint()).toContain('已复制 0/2'));
    expect(chips().every((chip) => chip.dataset.copied === 'false')).toBe(true);
    expect(next()?.hidden).toBe(false);
    expect(next()?.textContent).toBe('复制第 1 块');
  });

  it('copies a specific chunk when its chip is clicked', async () => {
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('20261227T120000-BV1GJ411x7h7-p1', 3);
    const getPackagePrompt = vi.fn(
      async (_taskId: string, chunkIndex: number) => ({
        ok: true as const,
        prompt: `PROMPT-${chunkIndex}`,
        chunkId: `CHUNK-00${chunkIndex}`,
        chunkCount: 3,
      }),
    );
    const copyToClipboard = vi.fn(async () => ({ ok: true as const }));
    await renderWithCoordinator(coordinator, {
      getPackagePrompt,
      copyToClipboard,
    });
    document
      .querySelector<HTMLButtonElement>(
        '[data-testid="package-prompt-chunk"][data-chunk-index="3"]',
      )
      ?.click();
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>(
          '[data-testid="package-prompt-chunk"][data-chunk-index="3"]',
        )?.dataset.copied,
      ).toBe('true'),
    );
    expect(getPackagePrompt).toHaveBeenCalledWith(
      '20261227T120000-BV1GJ411x7h7-p1',
      3,
    );
    expect(copyToClipboard).toHaveBeenCalledWith('PROMPT-3');
    expect(
      document.querySelector<HTMLButtonElement>(
        '[data-testid="package-prompt-next"]',
      )?.textContent,
    ).toBe('复制第 1 块');
  });

  it('shows the stable error code when reading the package fails', async () => {
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('20261227T120000-BV1GJ411x7h7-p1', 1);
    await renderWithCoordinator(coordinator);
    document
      .querySelector<HTMLButtonElement>('[data-testid="package-prompt-next"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="package-prompt-error"]')
          ?.textContent,
      ).toContain('PACKAGE_UNREADABLE'),
    );
    expect(
      document.querySelector<HTMLButtonElement>(
        '[data-testid="package-prompt-chunk"]',
      )?.dataset.copied,
    ).toBe('false');
    expect(
      document.querySelector<HTMLButtonElement>(
        '[data-testid="package-prompt-next"]',
      )?.textContent,
    ).toBe('复制第 1 块');
  });

  it('shows the error when the clipboard write fails', async () => {
    const coordinator = createTaskPromptCoordinator();
    coordinator.set('20261227T120000-BV1GJ411x7h7-p1', 1);
    await renderWithCoordinator(coordinator, {
      getPackagePrompt: vi.fn(async () => ({
        ok: true as const,
        prompt: 'PROMPT',
        chunkId: 'CHUNK-001',
        chunkCount: 1,
      })),
      copyToClipboard: vi.fn(async () => ({
        ok: false as const,
        code: 'CLIPBOARD_UNAVAILABLE',
        message: '剪贴板不可用。',
      })),
    });
    document
      .querySelector<HTMLButtonElement>('[data-testid="package-prompt-chunk"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="package-prompt-error"]')
          ?.textContent,
      ).toContain('CLIPBOARD_UNAVAILABLE'),
    );
  });

  it('re-renders the chunk buttons when the active task changes', async () => {
    const coordinator = createTaskPromptCoordinator();
    await renderWithCoordinator(coordinator);
    coordinator.set('20261227T120000-BV1GJ411x7h7-p1', 3);
    await vi.waitFor(() =>
      expect(
        document.querySelectorAll('[data-testid="package-prompt-chunk"]'),
      ).toHaveLength(3),
    );
    coordinator.set(null, null);
    await vi.waitFor(() =>
      expect(
        document.querySelectorAll('[data-testid="package-prompt-chunk"]'),
      ).toHaveLength(0),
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
