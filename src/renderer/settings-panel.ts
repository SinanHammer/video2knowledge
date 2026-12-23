import type {
  AppSettings,
  SettingsLoadResult,
} from '../shared/settings-schema.js';

export interface SettingsApi {
  getSettings(): Promise<SettingsLoadResult>;
  chooseTaskRoot(): Promise<{ ok: boolean; code?: string }>;
}
export type { AppSettings };

export function renderSettingsPanel(
  container: HTMLElement,
  api: SettingsApi,
  onReady: () => Promise<void>,
  status?: string,
): void {
  container.innerHTML = '';
  const section = document.createElement('section');
  section.className = 'settings-panel';

  const message = document.createElement('p');
  message.textContent =
    status === 'corrupt'
      ? '设置文件损坏，请选择任务根目录进行修复。'
      : status === 'future-version'
        ? '设置版本高于当前应用支持，请升级后重试。'
        : '选择任务根目录';
  section.append(message);

  if (status !== 'future-version') {
    const button = document.createElement('button');
    button.dataset.testid = 'choose-root';
    button.textContent = '选择任务根目录';
    button.addEventListener('click', () => {
      void api.chooseTaskRoot().then(async (result) => {
        if (result.ok) {
          await onReady();
        }
      });
    });
    section.append(button);
  }

  const statusRegion = document.createElement('p');
  statusRegion.dataset.testid = 'settings-status';
  statusRegion.setAttribute('role', 'status');
  section.append(statusRegion);
  container.append(section);
}
