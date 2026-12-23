import { renderBrowserPanel, type BrowserPanelApi } from './browser-panel.js';
import { renderSettingsPanel, type SettingsApi } from './settings-panel.js';
import { renderTaskPanel, type TaskApi } from './task-panel.js';

export type ApplicationApi = SettingsApi & TaskApi & BrowserPanelApi;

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

export async function renderApplication(
  root: HTMLElement,
  api: ApplicationApi,
): Promise<void> {
  cleanupBrowserPanel();
  cleanupTaskPanel();
  const settings = await api.getSettings();

  if (!settings.ok) {
    renderSettingsPanel(
      root,
      api,
      () => renderApplication(root, api),
      settings.status,
    );
    return;
  }

  const heading = document.createElement('h1');
  heading.textContent = '本地任务';
  const taskContainer = document.createElement('section');
  taskContainer.className = 'task-panel';
  const browserContainer = document.createElement('section');
  browserContainer.className = 'browser-panel-container';
  root.replaceChildren(heading, taskContainer, browserContainer);
  renderTaskPanel(taskContainer, api);
  renderBrowserPanel(
    browserContainer,
    api as BrowserPanelApi,
    settings.value.browserEntries,
  );
}
