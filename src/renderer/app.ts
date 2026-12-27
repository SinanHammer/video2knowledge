import { renderBrowserPanel, type BrowserPanelApi } from './browser-panel.js';
import { renderLoginPanel, type LoginApi } from './login-panel.js';
import { renderSettingsPanel, type SettingsApi } from './settings-panel.js';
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

export async function renderApplication(
  root: HTMLElement,
  api: ApplicationApi,
): Promise<void> {
  cleanupBrowserPanel();
  cleanupTaskPanel();
  cleanupLoginPanel();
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
  sidebarToggle.addEventListener('click', () => {
    setSidebarCollapsed(workspace.dataset.sidebarCollapsed !== 'true');
  });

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

  workspace.append(loginContainer, sidebar, browserContainer);
  root.replaceChildren(workspace);

  function setSidebarCollapsed(collapsed: boolean): void {
    workspace.dataset.sidebarCollapsed = collapsed ? 'true' : 'false';
    sidebarToggle.textContent = collapsed ? '›' : '‹';
    sidebarToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  }

  setSidebarCollapsed(false);
  const promptCoordinator = createTaskPromptCoordinator();
  renderTaskPanel(taskContainer, api, {
    onActiveTaskChange: (taskId, chunkCount) =>
      promptCoordinator.set(taskId, chunkCount),
  });
  if (
    typeof api.startBiliLogin === 'function' &&
    typeof api.stopBiliLogin === 'function' &&
    typeof api.getBiliLoginState === 'function' &&
    typeof api.checkBiliCredentials === 'function'
  ) {
    renderLoginPanel(loginContainer, api as LoginApi);
  } else {
    loginContainer.hidden = true;
  }
  renderBrowserPanel(
    browserContainer,
    api as BrowserPanelApi,
    settings.value.browserEntries,
    () => setSidebarCollapsed(true),
    promptCoordinator,
  );
}
