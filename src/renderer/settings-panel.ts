import type {
  AppSettings,
  SettingsLoadResult,
} from '../shared/settings-schema.js';

export interface SettingsApi {
  getSettings(): Promise<SettingsLoadResult>;
  chooseTaskRoot(): Promise<{ ok: boolean; code?: string }>;
  repairCorrupt(): Promise<{ ok: boolean; code?: string }>;
  archiveFutureVersion(): Promise<{ ok: boolean; code?: string }>;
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
  message.dataset.testid = 'settings-status';
  message.setAttribute('role', 'status');
  message.textContent =
    status === 'corrupt'
      ? '设置文件损坏，请选择修复/重设或取消。'
      : status === 'future-version'
        ? '设置版本高于当前应用支持，请选择归档并重新设置或取消。'
        : status === 'root-unavailable'
          ? '已配置的任务根目录不可用，请重新选择。'
          : '选择任务根目录';
  section.append(message);

  const actions = document.createElement('div');
  actions.dataset.testid = 'settings-actions';
  actions.className = 'settings-actions';

  const addButton = (
    testId: string,
    label: string,
    action: () => Promise<{ ok: boolean; code?: string }>,
  ) => {
    const button = document.createElement('button');
    button.dataset.testid = testId;
    if (testId !== 'cancel-recovery') {
      button.className = 'primary';
    }
    button.textContent = label;
    button.addEventListener('click', () => {
      void action().then(async (result) => {
        const statusRegion = section.querySelector<HTMLElement>(
          '[data-testid="settings-action-status"]',
        );
        if (result.ok) {
          await onReady();
          return;
        }
        if (statusRegion) {
          statusRegion.textContent = result.code ?? '操作未完成';
        }
      });
    });
    actions.append(button);
  };

  if (status === 'corrupt') {
    addButton('repair-corrupt', '修复/重设', () => api.repairCorrupt());
    addButton('cancel-recovery', '取消', async () => ({ ok: false }));
  } else if (status === 'future-version') {
    addButton('archive-future-version', '归档并重新设置', () =>
      api.archiveFutureVersion(),
    );
    addButton('cancel-recovery', '取消', async () => ({ ok: false }));
  } else {
    addButton('choose-root', '选择任务根目录', () => api.chooseTaskRoot());
  }

  const actionStatus = document.createElement('p');
  actionStatus.dataset.testid = 'settings-action-status';
  section.append(actions, actionStatus);
  container.append(section);
}
