import { renderSettingsPanel, type SettingsApi } from './settings-panel.js';
import { renderTaskPanel, type TaskApi } from './task-panel.js';

export type ApplicationApi = SettingsApi & TaskApi;

export async function renderApplication(
  root: HTMLElement,
  api: ApplicationApi,
): Promise<void> {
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
  root.replaceChildren(heading, taskContainer);
  renderTaskPanel(taskContainer, api);
}
