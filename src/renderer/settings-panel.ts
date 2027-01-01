import type {
  AppSettings,
  SettingsLoadResult,
} from '../shared/settings-schema.js';

export interface SettingsApi {
  getSettings(): Promise<SettingsLoadResult>;
  chooseTaskRoot(): Promise<{ ok: boolean; code?: string }>;
  repairCorrupt(): Promise<{ ok: boolean; code?: string }>;
  archiveFutureVersion(): Promise<{ ok: boolean; code?: string }>;
  setAutoDeleteVideo(
    enabled: boolean,
  ): Promise<
    | { ok: true; value: AppSettings }
    | { ok: false; code: string; message?: string }
  >;
  setAutoDeleteSettings(
    partial: Partial<{
      autoDeleteVideo: boolean;
      autoDeleteSubtitles: boolean;
      autoDeletePackage: boolean;
      autoDeleteFinalNote: boolean;
    }>,
  ): Promise<
    | { ok: true; value: AppSettings }
    | { ok: false; code: string; message?: string }
  >;
  updateSettings(
    partial: Partial<AppSettings>,
  ): Promise<
    | { ok: true; value: AppSettings }
    | { ok: false; code: string; message?: string }
  >;
}
export type { AppSettings };

export type SettingsPage = 'general' | 'advanced' | 'interface';

const PAGE_TABS: Array<{ id: SettingsPage; label: string }> = [
  { id: 'general', label: '常规' },
  { id: 'advanced', label: '进阶' },
  { id: 'interface', label: '界面' },
];

const VIDEO_QUALITIES: Array<{ value: number; label: string }> = [
  { value: 80, label: '1080P' },
  { value: 74, label: '720P' },
  { value: 64, label: '480P' },
  { value: 32, label: '360P' },
  { value: 0, label: '源画质（需大会员）' },
];

const SUBTITLE_LANGUAGES: Array<{
  value: AppSettings['defaultSubtitleLanguage'];
  label: string;
}> = [
  { value: 'auto', label: '自动' },
  { value: 'zh', label: '中文' },
  { value: 'en', label: '英文' },
  { value: 'ja', label: '日文' },
  { value: 'ko', label: '韩文' },
];

const PAGE_DEFAULTS: Record<SettingsPage, Partial<AppSettings>> = {
  general: {
    videoQualityId: 80,
    defaultSubtitleLanguage: 'auto',
  },
  advanced: {
    proxy: '',
    ffmpegPath: '',
    bili23Command: '',
    stageTimeoutMs: undefined,
    customUserAgent: '',
    asrPythonPath: '',
    asrModel: '',
    asrLanguage: '',
  },
  interface: {
    persistUiState: true,
    sidebarCollapsed: false,
    windowBounds: null,
  },
};

const ALL_DEFAULTS: Partial<AppSettings> = {
  ...PAGE_DEFAULTS.general,
  ...PAGE_DEFAULTS.advanced,
  ...PAGE_DEFAULTS.interface,
};

const PROXY_PATTERN = /^https?:\/\/[^\s/]+$/i;
const MIN_STAGE_TIMEOUT_MS = 5000;
const MAX_STAGE_TIMEOUT_MS = 600_000;

function defaultHint(value: string): HTMLSpanElement {
  const hint = document.createElement('span');
  hint.className = 'settings-default-hint';
  hint.textContent = `默认：${value}`;
  return hint;
}

function helperHint(value: string): HTMLParagraphElement {
  const hint = document.createElement('p');
  hint.className = 'settings-helper-hint';
  hint.textContent = value;
  return hint;
}

function fieldRow(
  labelText: string,
  control: HTMLElement,
  defaultValue: string,
  hint?: string,
): HTMLDivElement {
  const row = document.createElement('div');
  row.className = 'settings-field';
  const label = document.createElement('label');
  label.className = 'settings-field-label';
  label.textContent = labelText;
  const controls = document.createElement('div');
  controls.className = 'settings-field-controls';
  controls.append(control, defaultHint(defaultValue));
  row.append(label, controls);
  if (hint) {
    row.append(helperHint(hint));
  }
  return row;
}

function switchRow(
  testId: string,
  labelText: string,
  description: string,
  defaultValue: string,
): { row: HTMLDivElement; input: HTMLInputElement } {
  const row = document.createElement('div');
  row.className = 'settings-field settings-switch-field';
  const label = document.createElement('label');
  label.className = 'settings-switch-label';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.dataset.testid = testId;
  const text = document.createElement('span');
  text.textContent = labelText;
  const descriptionEl = document.createElement('span');
  descriptionEl.className = 'settings-switch-description';
  descriptionEl.textContent = description;
  label.append(input, text, descriptionEl);
  row.append(label, defaultHint(defaultValue));
  return { row, input };
}

function renderRecoveryPanel(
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
    button.type = 'button';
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

/**
 * Renders the full categorized settings panel (general / advanced / interface).
 * Every control persists immediately through `settings:update` (or the dedicated
 * `settings:setAutoDeleteVideo` IPC for auto-delete).
 */
export function renderSettingsPanel(
  container: HTMLElement,
  api: SettingsApi,
  onReady: () => Promise<void>,
  status?: string,
  initial?: { settings?: AppSettings; page?: SettingsPage },
): void {
  if (initial?.settings) {
    renderFullPanel(container, api, onReady, initial.settings, initial.page);
    return;
  }
  renderRecoveryPanel(container, api, onReady, status);
}

export function renderFullPanel(
  container: HTMLElement,
  api: SettingsApi,
  onReady: () => Promise<void>,
  settings: AppSettings,
  initialPage: SettingsPage = 'general',
): void {
  let current = settings;
  let activePage: SettingsPage = initialPage;
  let selectedQuality = settings.videoQualityId;
  // 自动删除保存的请求序号：并发保存时丢弃过期响应，
  // 避免「后返回者赢」把内存设置回退到旧快照（审查 W1）。
  let autoDeleteSaveSeq = 0;

  container.innerHTML = '';
  const section = document.createElement('section');
  section.className = 'settings-panel settings-panel-full';
  section.dataset.testid = 'settings-full-panel';

  const heading = document.createElement('h2');
  heading.className = 'settings-heading';
  heading.textContent = '设置';

  const tabs = document.createElement('div');
  tabs.className = 'settings-tabs';
  tabs.dataset.testid = 'settings-tabs';
  tabs.setAttribute('role', 'tablist');

  const tabButtons = new Map<SettingsPage, HTMLButtonElement>();
  for (const { id, label } of PAGE_TABS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'settings-tab';
    button.dataset.testid = `settings-tab-${id}`;
    button.dataset.page = id;
    button.setAttribute('role', 'tab');
    button.textContent = label;
    button.addEventListener('click', () => {
      activePage = id;
      renderBody();
    });
    tabButtons.set(id, button);
    tabs.append(button);
  }

  const body = document.createElement('div');
  body.className = 'settings-body';
  body.dataset.testid = 'settings-body';

  const footer = document.createElement('div');
  footer.className = 'settings-footer';
  footer.dataset.testid = 'settings-footer';
  const resetAllButton = document.createElement('button');
  resetAllButton.type = 'button';
  resetAllButton.dataset.testid = 'settings-reset-all';
  resetAllButton.textContent = '全部重置为默认';
  resetAllButton.addEventListener('click', () => {
    if (!window.confirm('确定将所有设置恢复为默认值吗？')) {
      return;
    }
    void applyPartial(ALL_DEFAULTS, () => {
      selectedQuality = ALL_DEFAULTS.videoQualityId!;
      renderBody();
    });
  });
  footer.append(resetAllButton);

  const statusEl = document.createElement('p');
  statusEl.className = 'settings-status-message';
  statusEl.dataset.testid = 'settings-save-status';
  statusEl.setAttribute('role', 'status');

  section.append(heading, tabs, body, footer, statusEl);
  container.append(section);

  function setStatus(message: string): void {
    statusEl.textContent = message;
  }

  async function applyPartial(
    partial: Partial<AppSettings>,
    onSuccess?: () => void,
  ): Promise<void> {
    const result = await api.updateSettings(partial);
    if (!result.ok) {
      setStatus(`${result.code}${result.message ? `: ${result.message}` : ''}`);
      return;
    }
    current = result.value;
    setStatus('已保存');
    onSuccess?.();
    await onReady();
  }

  function renderBody(): void {
    for (const [id, button] of tabButtons) {
      button.classList.toggle('active', id === activePage);
      button.setAttribute(
        'aria-selected',
        id === activePage ? 'true' : 'false',
      );
    }
    body.innerHTML = '';

    const pageHeader = document.createElement('div');
    pageHeader.className = 'settings-page-header';
    const pageTitle = document.createElement('h3');
    pageTitle.textContent =
      PAGE_TABS.find((tab) => tab.id === activePage)?.label ?? '';
    const resetPageButton = document.createElement('button');
    resetPageButton.type = 'button';
    resetPageButton.className = 'settings-reset-page';
    resetPageButton.dataset.testid = 'settings-reset-page';
    resetPageButton.textContent = '重置本页为默认';
    resetPageButton.addEventListener('click', () => {
      const partial = PAGE_DEFAULTS[activePage];
      void applyPartial(partial, () => {
        if (partial.videoQualityId !== undefined) {
          selectedQuality = partial.videoQualityId;
        }
        renderBody();
      });
    });
    pageHeader.append(pageTitle, resetPageButton);
    body.append(pageHeader);

    if (activePage === 'general') {
      renderGeneralPage();
    } else if (activePage === 'advanced') {
      renderAdvancedPage();
    } else {
      renderInterfacePage();
    }
  }

  function renderGeneralPage(): void {
    // Task root path field at the top
    const rootPathText = document.createElement('span');
    rootPathText.className = 'settings-task-root-path';
    rootPathText.textContent = current.taskRootPath || '（未设置）';
    const chooseRootButton = document.createElement('button');
    chooseRootButton.type = 'button';
    chooseRootButton.dataset.testid = 'settings-choose-task-root';
    chooseRootButton.textContent = '选择';
    chooseRootButton.addEventListener('click', () => {
      void api.chooseTaskRoot().then((result) => {
        if (!result.ok) {
          setStatus(result.code ?? '操作未完成');
          return;
        }
        // Refresh settings to get updated task root
        void api.getSettings().then((loadResult) => {
          if (loadResult.ok) {
            current = loadResult.value;
            rootPathText.textContent = current.taskRootPath || '（未设置）';
            setStatus('已保存');
          }
          void onReady();
        });
      });
    });
    const rootControl = document.createElement('div');
    rootControl.className = 'settings-field-controls';
    rootControl.append(rootPathText, chooseRootButton);
    const rootRow = document.createElement('div');
    rootRow.className = 'settings-field';
    const rootLabel = document.createElement('label');
    rootLabel.className = 'settings-field-label';
    rootLabel.textContent = '任务根目录';
    rootRow.append(rootLabel, rootControl);
    body.append(rootRow);

    const qualitySelect = document.createElement('select');
    qualitySelect.dataset.testid = 'settings-video-quality';
    for (const { value, label } of VIDEO_QUALITIES) {
      const option = document.createElement('option');
      option.value = String(value);
      option.textContent = label;
      option.selected = value === selectedQuality;
      qualitySelect.append(option);
    }
    qualitySelect.addEventListener('change', () => {
      const value = Number(qualitySelect.value);
      selectedQuality = value;
      void applyPartial({ videoQualityId: value });
    });
    body.append(
      fieldRow(
        '视频质量',
        qualitySelect,
        '1080P (80)',
        '修改后需在环境检查页点击『重新检查环境』生效；源画质需大会员或视频支持。',
      ),
    );

    const subtitleSelect = document.createElement('select');
    subtitleSelect.dataset.testid = 'settings-default-subtitle-language';
    for (const { value, label } of SUBTITLE_LANGUAGES) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      option.selected = value === current.defaultSubtitleLanguage;
      subtitleSelect.append(option);
    }
    subtitleSelect.addEventListener('change', () => {
      const value =
        subtitleSelect.value as AppSettings['defaultSubtitleLanguage'];
      void applyPartial({ defaultSubtitleLanguage: value });
    });
    body.append(
      fieldRow(
        '默认字幕语言',
        subtitleSelect,
        '自动',
        '新建任务时作为初始偏好；任务详情中仍可单独修改。',
      ),
    );

    const autoDeleteFields: Array<{
      field: keyof Pick<
        AppSettings,
        | 'autoDeleteVideo'
        | 'autoDeleteSubtitles'
        | 'autoDeletePackage'
        | 'autoDeleteFinalNote'
      >;
      testId: string;
      label: string;
    }> = [
      {
        field: 'autoDeleteVideo',
        testId: 'settings-auto-delete-video',
        label: '视频',
      },
      {
        field: 'autoDeleteSubtitles',
        testId: 'settings-auto-delete-subtitles',
        label: '字幕',
      },
      {
        field: 'autoDeletePackage',
        testId: 'settings-auto-delete-package',
        label: '任务包',
      },
      {
        field: 'autoDeleteFinalNote',
        testId: 'settings-auto-delete-final-note',
        label: '最终笔记',
      },
    ];
    const checkGroup = document.createElement('div');
    checkGroup.className = 'settings-check-group';
    checkGroup.title = '勾选要自动删除的产物类型';
    const checkInputs = new Map<string, HTMLInputElement>();
    for (const { field, testId, label } of autoDeleteFields) {
      const labelEl = document.createElement('label');
      labelEl.className = 'settings-switch-label';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.dataset.testid = testId;
      input.checked = current[field];
      const text = document.createElement('span');
      text.textContent = label;
      labelEl.append(input, text);
      checkGroup.append(labelEl);
      checkInputs.set(field, input);
    }
    const readAutoDelete = (): Partial<AppSettings> => {
      const payload: Partial<AppSettings> = {};
      for (const { field } of autoDeleteFields) {
        payload[field] = checkInputs.get(field)?.checked ?? false;
      }
      return payload;
    };
    const saveAutoDelete = (): void => {
      const seq = ++autoDeleteSaveSeq;
      void api.setAutoDeleteSettings(readAutoDelete()).then((result) => {
        if (seq !== autoDeleteSaveSeq) {
          return;
        }
        if (!result.ok) {
          setStatus(
            `${result.code}${result.message ? `: ${result.message}` : ''}`,
          );
          return;
        }
        current = result.value;
        setStatus('已保存');
        void onReady();
      });
    };
    for (const { field } of autoDeleteFields) {
      checkInputs.get(field)?.addEventListener('change', saveAutoDelete);
    }
    body.append(
      fieldRow(
        '处理完成后自动删除',
        checkGroup,
        '无（全部保留）',
        '勾选要自动删除的产物类型；任务通过结果校验时对应产物将被删除。',
      ),
    );
  }

  function renderAdvancedPage(): void {
    const proxyInput = document.createElement('input');
    proxyInput.type = 'text';
    proxyInput.dataset.testid = 'settings-proxy';
    proxyInput.placeholder = 'http://host:port';
    proxyInput.value = current.proxy;
    proxyInput.addEventListener('change', () => {
      const value = proxyInput.value.trim();
      if (value !== '' && !PROXY_PATTERN.test(value)) {
        setStatus('代理格式无效，请输入 http://host:port 或留空');
        proxyInput.value = current.proxy;
        return;
      }
      void applyPartial({ proxy: value });
    });
    body.append(
      fieldRow(
        '代理',
        proxyInput,
        '空（直连）',
        '仅对素材下载生效，其余请求直连；优先级高于环境变量。',
      ),
    );

    const ffmpegInput = document.createElement('input');
    ffmpegInput.type = 'text';
    ffmpegInput.dataset.testid = 'settings-ffmpeg-path';
    ffmpegInput.placeholder = '留空回退 PATH 查找 ffmpeg';
    ffmpegInput.value = current.ffmpegPath;
    ffmpegInput.addEventListener('change', () => {
      void applyPartial({ ffmpegPath: ffmpegInput.value.trim() });
    });
    body.append(fieldRow('ffmpeg 路径', ffmpegInput, '空（PATH）'));

    const bili23Input = document.createElement('input');
    bili23Input.type = 'text';
    bili23Input.dataset.testid = 'settings-bili23-command';
    bili23Input.placeholder = '如 bili23 --no-color';
    bili23Input.value = current.bili23Command;
    bili23Input.addEventListener('change', () => {
      void applyPartial({ bili23Command: bili23Input.value.trim() });
    });
    body.append(fieldRow('bili23 命令', bili23Input, '空（PATH）'));

    const timeoutInput = document.createElement('input');
    timeoutInput.type = 'number';
    timeoutInput.min = String(MIN_STAGE_TIMEOUT_MS);
    timeoutInput.max = String(MAX_STAGE_TIMEOUT_MS);
    timeoutInput.step = '1000';
    timeoutInput.dataset.testid = 'settings-stage-timeout';
    timeoutInput.placeholder = '留空回退环境变量或 60000ms';
    timeoutInput.value =
      current.stageTimeoutMs === undefined
        ? ''
        : String(current.stageTimeoutMs);
    timeoutInput.addEventListener('change', () => {
      const raw = timeoutInput.value.trim();
      if (raw === '') {
        void applyPartial({ stageTimeoutMs: undefined });
        return;
      }
      const value = Number(raw);
      if (
        !Number.isInteger(value) ||
        value < MIN_STAGE_TIMEOUT_MS ||
        value > MAX_STAGE_TIMEOUT_MS
      ) {
        setStatus(
          `阶段超时最小 ${MIN_STAGE_TIMEOUT_MS}ms，最大 ${MAX_STAGE_TIMEOUT_MS}ms`,
        );
        timeoutInput.value =
          current.stageTimeoutMs === undefined
            ? ''
            : String(current.stageTimeoutMs);
        return;
      }
      void applyPartial({ stageTimeoutMs: value });
    });
    body.append(
      fieldRow(
        '阶段超时（ms）',
        timeoutInput,
        '空（回退链）',
        '最小 5000ms；优先级高于环境变量。',
      ),
    );

    const uaInput = document.createElement('input');
    uaInput.type = 'text';
    uaInput.dataset.testid = 'settings-custom-user-agent';
    uaInput.placeholder = '留空用默认 Chrome UA';
    uaInput.value = current.customUserAgent;
    uaInput.addEventListener('change', () => {
      void applyPartial({ customUserAgent: uaInput.value.trim() });
    });
    body.append(
      fieldRow(
        'User-Agent',
        uaInput,
        '空（默认 UA）',
        '仅对素材下载生效，其余请求直连。',
      ),
    );

    const asrPythonInput = document.createElement('input');
    asrPythonInput.type = 'text';
    asrPythonInput.dataset.testid = 'settings-asr-python-path';
    asrPythonInput.placeholder = '留空使用 .venv-funasr 环境';
    asrPythonInput.value = current.asrPythonPath;
    asrPythonInput.addEventListener('change', () => {
      void applyPartial({ asrPythonPath: asrPythonInput.value.trim() });
    });
    body.append(
      fieldRow(
        'FunASR Python 路径',
        asrPythonInput,
        '空（.venv-funasr）',
        '留空探测项目或便携目录内 .venv-funasr 虚拟环境；需由用户手动运行安装脚本准备。',
      ),
    );

    const asrModelInput = document.createElement('input');
    asrModelInput.type = 'text';
    asrModelInput.dataset.testid = 'settings-asr-model';
    asrModelInput.placeholder = '留空使用 iic/SenseVoiceSmall';
    asrModelInput.value = current.asrModel;
    asrModelInput.addEventListener('change', () => {
      void applyPartial({ asrModel: asrModelInput.value.trim() });
    });
    body.append(
      fieldRow('FunASR 模型', asrModelInput, '空（iic/SenseVoiceSmall）'),
    );

    const asrLanguageInput = document.createElement('input');
    asrLanguageInput.type = 'text';
    asrLanguageInput.dataset.testid = 'settings-asr-language';
    asrLanguageInput.placeholder = '留空使用 zh';
    asrLanguageInput.value = current.asrLanguage;
    asrLanguageInput.addEventListener('change', () => {
      void applyPartial({ asrLanguage: asrLanguageInput.value.trim() });
    });
    body.append(
      fieldRow(
        'FunASR 转写语言',
        asrLanguageInput,
        '空（zh）',
        '支持 auto、zh、en、yue、ja、ko；其他值会导致转写失败。产物文件名始终为 funasr-zh.srt。',
      ),
    );
  }

  function renderInterfacePage(): void {
    const persist = switchRow(
      'settings-persist-ui-state',
      '记住界面状态',
      '开启后记忆侧栏折叠状态与窗口位置/大小。',
      '开启',
    );
    persist.input.checked = current.persistUiState;
    persist.input.addEventListener('change', () => {
      void applyPartial({ persistUiState: persist.input.checked }, renderBody);
    });
    body.append(persist.row);

    const sidebar = switchRow(
      'settings-sidebar-collapsed',
      '侧栏折叠记忆',
      '启动时恢复上次侧栏折叠状态。',
      '展开',
    );
    sidebar.input.checked = current.sidebarCollapsed;
    sidebar.input.disabled = !current.persistUiState;
    sidebar.row.dataset.testid = 'settings-sidebar-collapsed-row';
    sidebar.input.addEventListener('change', () => {
      void applyPartial({ sidebarCollapsed: sidebar.input.checked });
    });
    body.append(sidebar.row);

    const rememberBounds = switchRow(
      'settings-window-bounds-enabled',
      '窗口状态记忆',
      '关闭后不再写入窗口位置/大小，启动时使用默认几何。',
      '开启',
    );
    rememberBounds.input.checked = current.persistUiState;
    rememberBounds.input.disabled = !current.persistUiState;
    rememberBounds.row.dataset.testid = 'settings-window-bounds-row';
    rememberBounds.input.addEventListener('change', () => {
      void applyPartial(
        { persistUiState: rememberBounds.input.checked },
        () => {
          renderBody();
        },
      );
    });
    body.append(rememberBounds.row);
  }

  renderBody();
}
