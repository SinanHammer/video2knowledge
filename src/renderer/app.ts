import { renderBrowserPanel, type BrowserPanelApi } from './browser-panel.js';
import { renderLoginPanel, type LoginApi } from './login-panel.js';
import {
  renderFullPanel,
  renderSettingsPanel,
  type SettingsApi,
  type SettingsPage,
} from './settings-panel.js';
import { renderTaskPanel, type TaskApi } from './task-panel.js';
import { createTaskPromptCoordinator } from './task-prompt-coordinator.js';

export type ApplicationApi = SettingsApi &
  TaskApi &
  BrowserPanelApi &
  Partial<LoginApi>;

function cleanupBrowserPanel(): void {
  const holder = window as unknown as { __browserPanelCleanup?: () => void };
  holder.__browserPanelCleanup?.();
  delete holder.__browserPanelCleanup;
}

function cleanupTaskPanel(): void {
  const holder = window as unknown as { __taskPanelCleanup?: () => void };
  holder.__taskPanelCleanup?.();
  delete holder.__taskPanelCleanup;
}

function cleanupLoginPanel(): void {
  const holder = window as unknown as { __loginPanelCleanup?: () => void };
  holder.__loginPanelCleanup?.();
  delete holder.__loginPanelCleanup;
}

function cleanupUiStateListeners(): void {
  const holder = window as unknown as { __uiStateCleanup?: () => void };
  holder.__uiStateCleanup?.();
  delete holder.__uiStateCleanup;
}

const UI_STATE_BOUNDS_DEBOUNCE_MS = 300;

export async function renderApplication(
  root: HTMLElement,
  api: ApplicationApi,
): Promise<void> {
  cleanupBrowserPanel();
  cleanupTaskPanel();
  cleanupLoginPanel();
  cleanupUiStateListeners();
  const settings = await api.getSettings();

  if (!settings.ok) {
    root.replaceChildren();
    renderSettingsPanel(
      root,
      api,
      () => renderApplication(root, api),
      settings.status,
    );
    return;
  }

  const workspace = document.createElement('div');
  workspace.className = 'workspace';
  workspace.dataset.testid = 'workspace';

  const sidebar = document.createElement('aside');
  sidebar.className = 'workspace-sidebar';
  sidebar.dataset.testid = 'workspace-sidebar';

  const sidebarToggle = document.createElement('button');
  sidebarToggle.type = 'button';
  sidebarToggle.className = 'sidebar-toggle';
  sidebarToggle.dataset.testid = 'sidebar-toggle';
  sidebarToggle.setAttribute('aria-label', '展开或折叠任务侧栏');
  sidebarToggle.textContent = '‹';

  const taskContainer = document.createElement('section');
  taskContainer.className = 'task-panel';
  taskContainer.dataset.testid = 'task-panel';
  sidebar.append(sidebarToggle, taskContainer);

  const browserContainer = document.createElement('section');
  browserContainer.className = 'browser-panel-container';
  browserContainer.dataset.testid = 'browser-panel-container';

  const loginContainer = document.createElement('section');
  loginContainer.className = 'login-panel-container';
  loginContainer.dataset.testid = 'login-panel-container';

  const settingsButton = document.createElement('button');
  settingsButton.type = 'button';
  settingsButton.className = 'app-nav-settings';
  settingsButton.dataset.testid = 'nav-settings';
  settingsButton.setAttribute('aria-label', '设置');
  settingsButton.title = '设置';
  settingsButton.textContent = '⚙ 设置';

  const nav = document.createElement('header');
  nav.className = 'app-nav';
  nav.dataset.testid = 'app-nav';
  const brand = document.createElement('div');
  brand.className = 'app-brand';
  const brandMark = document.createElement('span');
  brandMark.className = 'app-brand-mark';
  brandMark.setAttribute('aria-hidden', 'true');
  const brandTitle = document.createElement('span');
  brandTitle.className = 'app-brand-title';
  brandTitle.textContent = 'video2knowledge';
  const brandSubtitle = document.createElement('span');
  brandSubtitle.className = 'app-brand-subtitle';
  brandSubtitle.textContent = '视频知识速览';
  brand.append(brandMark, brandTitle, brandSubtitle);
  const navActions = document.createElement('div');
  navActions.className = 'app-nav-actions';
  navActions.append(loginContainer, settingsButton);
  nav.append(brand, navActions);

  workspace.append(nav, sidebar, browserContainer);
  root.replaceChildren(workspace);

  let currentSettings = settings.value;
  let boundsSaveTimer: ReturnType<typeof setTimeout> | null = null;
  let currentSidebarCollapsed = settings.value.sidebarCollapsed;

  function persistUiState(): boolean {
    return currentSettings.persistUiState;
  }

  function readBounds(): {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null {
    if (
      typeof window.screenX !== 'number' &&
      typeof window.screenLeft !== 'number'
    ) {
      return null;
    }
    const x = window.screenX ?? window.screenLeft ?? 0;
    const y = window.screenY ?? window.screenTop ?? 0;
    const width = window.outerWidth || window.innerWidth;
    const height = window.outerHeight || window.innerHeight;
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      width <= 0 ||
      height <= 0
    ) {
      return null;
    }
    return { x, y, width, height };
  }

  const saveBoundsDebounced = (): void => {
    if (!persistUiState()) {
      return;
    }
    if (boundsSaveTimer !== null) {
      clearTimeout(boundsSaveTimer);
    }
    boundsSaveTimer = setTimeout(() => {
      boundsSaveTimer = null;
      const bounds = readBounds();
      if (!bounds || !persistUiState()) {
        return;
      }
      void api.updateSettings({ windowBounds: bounds }).then((result) => {
        if (result.ok) {
          currentSettings = result.value;
        }
      });
    }, UI_STATE_BOUNDS_DEBOUNCE_MS);
  };

  const onWindowGeometryChange = (): void => {
    saveBoundsDebounced();
  };
  const onWindowClose = (): void => {
    if (boundsSaveTimer !== null) {
      clearTimeout(boundsSaveTimer);
      boundsSaveTimer = null;
    }
    if (!persistUiState()) {
      return;
    }
    const bounds = readBounds();
    if (!bounds) {
      return;
    }
    void api.updateSettings({ windowBounds: bounds });
  };
  window.addEventListener('resize', onWindowGeometryChange);
  window.addEventListener('move', onWindowGeometryChange);
  window.addEventListener('close', onWindowClose);

  const holder = window as unknown as { __uiStateCleanup?: () => void };
  holder.__uiStateCleanup = () => {
    window.removeEventListener('resize', onWindowGeometryChange);
    window.removeEventListener('move', onWindowGeometryChange);
    window.removeEventListener('close', onWindowClose);
    if (boundsSaveTimer !== null) {
      clearTimeout(boundsSaveTimer);
      boundsSaveTimer = null;
    }
  };

  function setSidebarCollapsed(collapsed: boolean): void {
    workspace.dataset.sidebarCollapsed = collapsed ? 'true' : 'false';
    sidebarToggle.textContent = collapsed ? '›' : '‹';
    sidebarToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    if (persistUiState() && collapsed !== currentSidebarCollapsed) {
      currentSidebarCollapsed = collapsed;
      void api
        .updateSettings({ sidebarCollapsed: collapsed })
        .then((result) => {
          if (result.ok) {
            currentSettings = result.value;
            currentSidebarCollapsed = result.value.sidebarCollapsed;
          } else {
            currentSidebarCollapsed = !collapsed;
          }
        });
    }
  }

  sidebarToggle.addEventListener('click', () => {
    setSidebarCollapsed(workspace.dataset.sidebarCollapsed !== 'true');
  });

  setSidebarCollapsed(settings.value.sidebarCollapsed);

  const openSettingsPanel = (page: SettingsPage = 'general'): void => {
    renderFullPanel(
      root,
      api,
      async () => {
        const loaded = await api.getSettings();
        if (loaded.ok) {
          currentSettings = loaded.value;
        }
      },
      currentSettings,
      page,
    );
    const closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.className = 'settings-close';
    closeButton.dataset.testid = 'settings-close';
    closeButton.textContent = '返回主界面';
    closeButton.addEventListener('click', () => {
      void renderApplication(root, api);
    });
    root
      .querySelector('[data-testid="settings-full-panel"]')
      ?.append(closeButton);
  };

  settingsButton.addEventListener('click', () => openSettingsPanel());

  const promptCoordinator = createTaskPromptCoordinator();
  renderTaskPanel(taskContainer, api, {
    onActiveTaskChange: (taskId, chunkCount) =>
      promptCoordinator.set(taskId, chunkCount),
  });
  const browserController = renderBrowserPanel(
    browserContainer,
    api as BrowserPanelApi,
    settings.value.browserEntries,
    () => setSidebarCollapsed(true),
    promptCoordinator,
  );
  if (
    typeof api.startBiliLogin === 'function' &&
    typeof api.stopBiliLogin === 'function' &&
    typeof api.getBiliLoginState === 'function' &&
    typeof api.checkBiliCredentials === 'function'
  ) {
    renderLoginPanel(loginContainer, api as LoginApi, undefined, (open) =>
      browserController.setViewSuppressed(open),
    );
  } else {
    loginContainer.hidden = true;
  }
}
