import type { BrowserState } from '../shared/browser-schema.js';
import type { BrowserEntry } from '../shared/settings-schema.js';
import type { PackagePromptResult } from '../shared/package-prompt-contracts.js';
import type { TaskPromptCoordinator } from './task-prompt-coordinator.js';

export interface BrowserPanelApi {
  getBrowserState(): Promise<
    | { ok: true; state: BrowserState }
    | { ok: false; code: string; message?: string }
  >;
  openBrowser(
    entryId: string,
  ): Promise<
    | { ok: true; state: BrowserState }
    | { ok: false; code: string; message?: string }
  >;
  openCustomBrowser(input: {
    url: string;
    remember: boolean;
    label?: string;
  }): Promise<
    | { ok: true; state: BrowserState }
    | { ok: false; code: string; message?: string }
  >;
  clearBrowserProfile(
    hostname: string,
  ): Promise<
    | { ok: true; hostname: string }
    | { ok: false; code: string; message?: string }
  >;
  removeBrowserEntry(
    entryId: string,
  ): Promise<
    | { ok: true; entries: BrowserEntry[] }
    | { ok: false; code: string; message?: string }
  >;
  setBrowserBounds(rect: {
    x: number;
    y: number;
    width: number;
    height: number;
  }): Promise<{ ok: boolean; code?: string }>;
  setBrowserVisible(visible: boolean): Promise<{ ok: boolean; code?: string }>;
  onBrowserStateChanged(callback: (state: BrowserState) => void): () => void;
  getPackagePrompt(
    taskId: string,
    chunkIndex: number,
  ): Promise<PackagePromptResult>;
  copyToClipboard(
    text: string,
  ): Promise<{ ok: true } | { ok: false; code: string; message?: string }>;
  injectPrompt(
    text: string,
    clear: boolean,
  ): Promise<{ ok: true } | { ok: false; code: string; message?: string }>;
}

export interface BrowserPanelController {
  setViewSuppressed(suppressed: boolean): void;
}

interface PanelState {
  entries: BrowserEntry[];
  active: BrowserState['active'];
  lastError: BrowserState['lastError'];
  visible: boolean;
  collapsed: boolean;
  fullscreen: boolean;
  suppressed: boolean;
  errorText: string;
}

const INJECT_FOCUS_HINT =
  '注入前请先在网页输入框中点一下聚焦；注入只填入内容，不会自动发送。';
const REINJECT_CLEAR_HINT =
  '重新注入会先清空网页输入框当前内容，再填入指令；注入前请先在网页输入框中点一下聚焦，不会自动发送。';
const SELF_CONTAINED_PROMPT_HINT =
  '提示词已包含完整处理规则、输出模板、自检清单、视频信息和全部字幕，无需上传 package/ 目录或运行脚本。';

export function renderBrowserPanel(
  container: HTMLElement,
  api: BrowserPanelApi,
  initialEntries: BrowserEntry[],
  onBeforeViewOpen?: () => void,
  promptCoordinator?: TaskPromptCoordinator,
): BrowserPanelController {
  const state: PanelState = {
    entries: initialEntries,
    active: null,
    lastError: null,
    visible: false,
    collapsed: false,
    fullscreen: false,
    suppressed: false,
    errorText: '',
  };
  container.innerHTML = '';

  const section = document.createElement('section');
  section.className = 'browser-panel';
  section.dataset.testid = 'browser-panel';

  const title = document.createElement('h2');
  title.textContent = '浏览器';

  const toolbar = document.createElement('div');
  toolbar.className = 'browser-toolbar';

  const entryList = document.createElement('ul');
  entryList.dataset.testid = 'browser-entry-list';
  entryList.className = 'browser-entry-list';

  const customRow = document.createElement('form');
  customRow.className = 'browser-custom-form';
  const labelInput = document.createElement('input');
  labelInput.dataset.testid = 'browser-custom-label';
  labelInput.placeholder = '名称（可选）';
  labelInput.setAttribute('aria-label', '自定义站点名称');
  const urlInput = document.createElement('input');
  urlInput.dataset.testid = 'browser-custom-url';
  urlInput.placeholder = 'https://example.com';
  urlInput.setAttribute('aria-label', '自定义 HTTPS 地址');
  const rememberLabel = document.createElement('label');
  rememberLabel.className = 'browser-remember';
  const remember = document.createElement('input');
  remember.type = 'checkbox';
  remember.dataset.testid = 'browser-remember';
  rememberLabel.append(remember, document.createTextNode('记住此站点'));
  const openCustom = document.createElement('button');
  openCustom.type = 'submit';
  openCustom.className = 'primary';
  openCustom.dataset.testid = 'browser-open-custom';
  openCustom.textContent = '打开';
  customRow.append(labelInput, urlInput, rememberLabel, openCustom);

  const header = document.createElement('div');
  header.className = 'browser-header';
  header.append(title, toolbar, customRow);

  const statusRow = document.createElement('div');
  statusRow.className = 'browser-status-row';
  const activeSite = document.createElement('span');
  activeSite.className = 'browser-active-site';
  activeSite.dataset.testid = 'browser-active-site';
  activeSite.textContent = '当前站点：无';
  const clearProfile = document.createElement('button');
  clearProfile.type = 'button';
  clearProfile.dataset.testid = 'browser-clear-profile';
  clearProfile.textContent = '清除此站点档案';
  const fullscreenButton = document.createElement('button');
  fullscreenButton.type = 'button';
  fullscreenButton.dataset.testid = 'browser-fullscreen-toggle';
  fullscreenButton.textContent = '全屏';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.dataset.testid = 'browser-toggle';
  toggle.textContent = '隐藏浏览器';
  statusRow.append(activeSite, clearProfile, fullscreenButton, toggle);

  const errorRegion = document.createElement('p');
  errorRegion.dataset.testid = 'browser-error';
  errorRegion.className = 'browser-error';
  errorRegion.setAttribute('role', 'alert');

  // One-click package prompt section: composes a self-contained prompt with
  // the package rules, template, checklist, video info and all chunk subtitle
  // evidence, then either copies it to the system clipboard or injects it
  // once into the currently focused remote input via main-process edit
  // commands. Sending stays a manual user action, so this works the same for
  // preset and custom sites. Optional: tests and callers without a coordinator
  // simply omit the section.
  const promptSection = document.createElement('div');
  promptSection.className = 'package-prompt';
  promptSection.dataset.testid = 'package-prompt';
  const promptRow = document.createElement('div');
  promptRow.className = 'package-prompt-row';
  const promptHint = document.createElement('span');
  promptHint.dataset.testid = 'package-prompt-hint';
  promptHint.className = 'package-prompt-hint';
  const promptCopy = document.createElement('button');
  promptCopy.type = 'button';
  promptCopy.className = 'primary package-prompt-copy';
  promptCopy.dataset.testid = 'package-prompt-copy';
  promptCopy.textContent = '复制指令';
  promptCopy.hidden = true;
  const promptInject = document.createElement('button');
  promptInject.type = 'button';
  promptInject.className = 'primary package-prompt-inject';
  promptInject.dataset.testid = 'package-prompt-inject';
  promptInject.textContent = '一键注入';
  promptInject.hidden = true;
  const promptInjectHint = document.createElement('p');
  promptInjectHint.dataset.testid = 'package-prompt-inject-hint';
  promptInjectHint.className = 'package-prompt-inject-hint';
  promptInjectHint.hidden = true;
  const promptError = document.createElement('p');
  promptError.dataset.testid = 'package-prompt-error';
  promptError.className = 'package-prompt-error';
  promptError.setAttribute('role', 'alert');
  promptRow.append(promptHint, promptCopy, promptInject);
  promptSection.append(promptRow, promptInjectHint, promptError);

  let promptBusy: 'copy' | 'inject' | null = null;
  let injected = false;
  let copiedNotice = false;
  let promptEpoch = 0;
  let lastActiveTaskId: string | null = null;
  let lastPromptChunkCount = 0;
  let disposed = false;

  function activeTaskId(): string | null {
    return promptCoordinator?.get().taskId ?? null;
  }

  function renderPromptSection(): void {
    if (disposed) {
      return;
    }
    const active = promptCoordinator?.get();
    promptCopy.hidden = true;
    promptCopy.disabled = false;
    promptCopy.textContent = '复制指令';
    promptInject.hidden = true;
    promptInject.disabled = false;
    promptInject.textContent = '一键注入';
    promptInjectHint.hidden = true;
    promptInjectHint.textContent = '';
    if (!active?.taskId) {
      promptHint.textContent = '任务包提示词：打开任务后可一键复制。';
      return;
    }
    if (active.chunkCount < 1) {
      promptHint.textContent = '任务包提示词：正在读取任务包…';
      return;
    }
    promptCopy.hidden = false;
    promptInject.hidden = false;
    const busy = promptBusy !== null;
    promptCopy.disabled = busy;
    promptInject.disabled = busy;
    promptCopy.textContent = promptBusy === 'copy' ? '复制中…' : '复制指令';
    promptInject.textContent =
      promptBusy === 'inject'
        ? '注入中…'
        : injected
          ? '重新一键注入'
          : '一键注入';
    promptInjectHint.hidden = false;
    promptInjectHint.textContent = `${
      injected ? REINJECT_CLEAR_HINT : INJECT_FOCUS_HINT
    } ${SELF_CONTAINED_PROMPT_HINT}`;
    if (promptBusy === 'copy') {
      promptHint.textContent = '任务包提示词：正在复制指令…';
    } else if (promptBusy === 'inject') {
      promptHint.textContent = '任务包提示词：注入中…';
    } else if (injected) {
      promptHint.textContent = '任务包提示词：指令已注入 ✓';
    } else if (copiedNotice) {
      promptHint.textContent = '任务包提示词：指令已复制 ✓';
    } else {
      promptHint.textContent = '任务包提示词：可复制指令或一键注入。';
    }
  }

  function handlePromptCoordinatorChange(): void {
    const active = promptCoordinator?.get();
    const nextTaskId = active?.taskId ?? null;
    const nextChunkCount = active?.chunkCount ?? 0;
    if (
      nextTaskId !== lastActiveTaskId ||
      nextChunkCount !== lastPromptChunkCount
    ) {
      promptEpoch += 1;
      promptBusy = null;
      injected = false;
      copiedNotice = false;
      promptError.textContent = '';
    }
    lastActiveTaskId = nextTaskId;
    lastPromptChunkCount = nextChunkCount;
    renderPromptSection();
  }

  function invalidatePromptForViewChange(): void {
    promptEpoch += 1;
    if (promptBusy !== null) {
      promptBusy = null;
      renderPromptSection();
    }
  }

  function isActionCurrent(epoch: number, taskId: string): boolean {
    return !disposed && epoch === promptEpoch && activeTaskId() === taskId;
  }

  function finishPromptFailure(
    epoch: number,
    taskId: string,
    message: string,
  ): void {
    if (!isActionCurrent(epoch, taskId)) {
      return;
    }
    promptBusy = null;
    promptError.textContent = message;
    renderPromptSection();
  }

  async function startInjection(): Promise<void> {
    if (disposed || promptBusy !== null) {
      return;
    }
    const active = promptCoordinator?.get();
    if (!active?.taskId || active.chunkCount < 1) {
      return;
    }
    const taskId = active.taskId;
    const epoch = promptEpoch;
    const clear = injected;
    promptBusy = 'inject';
    copiedNotice = false;
    promptError.textContent = '';
    renderPromptSection();
    let promptResult: PackagePromptResult;
    try {
      promptResult = await api.getPackagePrompt(taskId, 1);
    } catch (error) {
      finishPromptFailure(
        epoch,
        taskId,
        `读取任务包提示词失败: ${(error as Error).message}`,
      );
      return;
    }
    if (!isActionCurrent(epoch, taskId)) {
      return;
    }
    if (!promptResult.ok) {
      finishPromptFailure(
        epoch,
        taskId,
        `${promptResult.code}: ${promptResult.message ?? '读取任务包提示词失败'}`,
      );
      return;
    }
    // The injection round starts here: later attempts clear the focused input.
    injected = true;
    renderPromptSection();
    let injectResult: Awaited<ReturnType<BrowserPanelApi['injectPrompt']>>;
    try {
      injectResult = await api.injectPrompt(promptResult.prompt, clear);
    } catch (error) {
      finishPromptFailure(
        epoch,
        taskId,
        `注入到网页输入框失败: ${(error as Error).message}`,
      );
      return;
    }
    if (!isActionCurrent(epoch, taskId)) {
      return;
    }
    if (!injectResult.ok) {
      finishPromptFailure(
        epoch,
        taskId,
        `${injectResult.code}: ${injectResult.message ?? '注入到网页输入框失败'}`,
      );
      return;
    }
    promptBusy = null;
    promptError.textContent = '';
    renderPromptSection();
  }

  async function copyPrompt(): Promise<void> {
    if (disposed || promptBusy !== null) {
      return;
    }
    const active = promptCoordinator?.get();
    if (!active?.taskId || active.chunkCount < 1) {
      return;
    }
    const taskId = active.taskId;
    const epoch = promptEpoch;
    promptBusy = 'copy';
    copiedNotice = false;
    promptError.textContent = '';
    renderPromptSection();
    let promptResult: PackagePromptResult;
    try {
      promptResult = await api.getPackagePrompt(taskId, 1);
    } catch (error) {
      finishPromptFailure(
        epoch,
        taskId,
        `读取任务包提示词失败: ${(error as Error).message}`,
      );
      return;
    }
    if (!isActionCurrent(epoch, taskId)) {
      return;
    }
    if (!promptResult.ok) {
      finishPromptFailure(
        epoch,
        taskId,
        `${promptResult.code}: ${promptResult.message ?? '读取任务包提示词失败'}`,
      );
      return;
    }
    let copyResult: Awaited<ReturnType<BrowserPanelApi['copyToClipboard']>>;
    try {
      copyResult = await api.copyToClipboard(promptResult.prompt);
    } catch (error) {
      finishPromptFailure(
        epoch,
        taskId,
        `复制到剪贴板失败: ${(error as Error).message}`,
      );
      return;
    }
    if (!isActionCurrent(epoch, taskId)) {
      return;
    }
    if (!copyResult.ok) {
      finishPromptFailure(
        epoch,
        taskId,
        `${copyResult.code}: ${copyResult.message ?? '复制到剪贴板失败'}`,
      );
      return;
    }
    promptBusy = null;
    promptError.textContent = '';
    copiedNotice = true;
    renderPromptSection();
  }

  promptCopy.addEventListener('click', () => {
    void copyPrompt();
  });

  promptInject.addEventListener('click', () => {
    void startInjection();
  });

  const viewHost = document.createElement('div');
  viewHost.id = 'browser-view-host';
  viewHost.dataset.testid = 'browser-view-host';
  viewHost.className = 'browser-view-host';
  viewHost.setAttribute('aria-hidden', 'true');

  section.append(header, statusRow, promptSection, errorRegion, viewHost);
  toolbar.append(entryList);
  container.append(section);

  function showError(text: string): void {
    state.errorText = text;
    renderStatus();
  }

  function handleEntryClick(entry: BrowserEntry): void {
    onBeforeViewOpen?.();
    void api
      .openBrowser(entry.id)
      .then((result) => {
        if (!result.ok) {
          showError(`${result.code}: ${result.message ?? '无法打开该入口'}`);
          return;
        }
        state.errorText = '';
        applyState(result.state);
      })
      .catch((error) => {
        showError(`打开浏览器入口失败: ${(error as Error).message}`);
      });
  }

  function createEntryButton(entry: BrowserEntry): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.testid = 'browser-entry';
    button.dataset.entryId = entry.id;
    button.className = 'browser-entry';
    button.textContent = entry.label;
    button.addEventListener('click', () => handleEntryClick(entry));
    return button;
  }

  function isCustomEntry(entry: BrowserEntry): boolean {
    return entry.id !== 'deepseek' && entry.id !== 'yuanbao';
  }

  function handleRemoveEntry(entry: BrowserEntry): void {
    void api
      .removeBrowserEntry(entry.id)
      .then((result) => {
        if (!result.ok) {
          showError(`${result.code}: ${result.message ?? '删除站点失败'}`);
          return;
        }
        state.errorText = '';
        const activeRemoved = state.active?.entryId === entry.id;
        applyState({
          entries: result.entries,
          active: activeRemoved ? null : state.active,
          lastError: state.lastError,
        });
        if (activeRemoved) {
          state.visible = false;
          state.collapsed = false;
          renderStatus();
          syncViewVisibility();
        }
      })
      .catch((error) => {
        showError(`删除站点失败: ${(error as Error).message}`);
      });
  }

  function createEntryItem(entry: BrowserEntry): HTMLLIElement {
    const item = document.createElement('li');
    item.className = 'browser-entry-item';
    item.append(createEntryButton(entry));
    if (isCustomEntry(entry)) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'browser-entry-remove';
      remove.dataset.testid = 'browser-entry-remove';
      remove.dataset.entryId = entry.id;
      remove.setAttribute('aria-label', `删除 ${entry.label}`);
      remove.textContent = '×';
      remove.addEventListener('click', () => handleRemoveEntry(entry));
      item.append(remove);
    }
    return item;
  }

  function renderEntries(): void {
    const nextEntries = state.entries;
    const ids = new Set(nextEntries.map((entry) => entry.id));
    for (const item of [...entryList.children]) {
      const button = item.querySelector<HTMLButtonElement>(
        '[data-testid="browser-entry"]',
      );
      const id = button?.dataset.entryId ?? '';
      if (!button || !ids.has(id)) {
        item.remove();
      }
    }
    const existingItems = new Map(
      [...entryList.children]
        .map((item) => {
          const button = item.querySelector<HTMLButtonElement>(
            '[data-testid="browser-entry"]',
          );
          return button
            ? ([button.dataset.entryId ?? '', item] as const)
            : undefined;
        })
        .filter((pair): pair is readonly [string, HTMLLIElement] =>
          Boolean(pair),
        ),
    );
    for (const entry of nextEntries) {
      let item = existingItems.get(entry.id);
      if (!item) {
        item = createEntryItem(entry);
      } else {
        const button = item.querySelector<HTMLButtonElement>(
          '[data-testid="browser-entry"]',
        );
        if (button && button.textContent !== entry.label) {
          button.textContent = entry.label;
        }
        const remove = item.querySelector<HTMLButtonElement>(
          '[data-testid="browser-entry-remove"]',
        );
        if (isCustomEntry(entry) && !remove) {
          item.append(createEntryItem(entry).lastElementChild as HTMLElement);
        } else if (!isCustomEntry(entry) && remove) {
          remove.remove();
        }
      }
      item.className = 'browser-entry-item';
      entryList.append(item);
    }
  }

  function applyFullscreen(): void {
    const workspace = container.closest<HTMLElement>('.workspace');
    if (workspace) {
      workspace.dataset.browserFullscreen = state.fullscreen ? 'true' : 'false';
    }
    const rootElement = document.getElementById('root');
    if (rootElement) {
      rootElement.dataset.browserFullscreen = state.fullscreen
        ? 'true'
        : 'false';
    }
    section.dataset.fullscreen = state.fullscreen ? 'true' : 'false';
  }

  function renderStatus(): void {
    const active = state.active;
    activeSite.textContent = active
      ? `当前站点：${active.hostname}${active.loading ? '（加载中）' : ''}`
      : '当前站点：无';
    clearProfile.disabled = !active;
    fullscreenButton.disabled = !active;
    fullscreenButton.textContent = state.fullscreen ? '退出全屏' : '全屏';
    toggle.disabled = !active;
    toggle.textContent = state.collapsed ? '显示浏览器' : '隐藏浏览器';
    viewHost.setAttribute('aria-hidden', 'true');
    errorRegion.textContent =
      state.errorText ||
      (active?.error ? `${active.error.code}: ${active.error.message}` : '') ||
      (state.lastError
        ? `${state.lastError.code}: ${state.lastError.message}`
        : '');
  }

  function reportBounds(): void {
    const rect = viewHost.getBoundingClientRect();
    void api.setBrowserBounds({
      x: Math.round(rect.left),
      y: Math.round(rect.top),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    });
  }

  function syncViewVisibility(): void {
    const show = Boolean(state.active) && state.visible && !state.suppressed;
    void api.setBrowserVisible(show);
  }

  function applyState(next: BrowserState): void {
    const previous = state.active;
    const viewChanged =
      previous?.partitionKey !== next.active?.partitionKey ||
      previous?.url !== next.active?.url;
    if (viewChanged) {
      invalidatePromptForViewChange();
    }
    const previousHidden = state.collapsed;
    state.entries = next.entries;
    state.active = next.active;
    state.lastError = next.lastError;
    renderEntries();
    if (next.active) {
      const viewReplaced =
        !previous ||
        previous.partitionKey !== next.active.partitionKey ||
        previous.url !== next.active.url;
      if (viewReplaced) {
        state.collapsed = false;
        state.visible = true;
        renderStatus();
        reportBounds();
        syncViewVisibility();
      } else if (previousHidden) {
        // Keep a user-collapsed view hidden while state events keep arriving.
        state.collapsed = true;
        state.visible = false;
        renderStatus();
      } else {
        state.visible = true;
        renderStatus();
        reportBounds();
      }
      return;
    }
    state.visible = false;
    state.collapsed = false;
    state.fullscreen = false;
    applyFullscreen();
    renderStatus();
    syncViewVisibility();
  }

  const createResizeObserver = (
    callback: ResizeObserverCallback,
  ): { observe(target: Element): void; disconnect(): void } => {
    if (typeof ResizeObserver !== 'undefined') {
      return new ResizeObserver(callback);
    }
    return { observe: () => undefined, disconnect: () => undefined };
  };

  const resizeObserver = createResizeObserver(() => {
    if (state.active && state.visible) {
      reportBounds();
    }
  });
  resizeObserver.observe(viewHost);
  const onWindowResize = (): void => {
    if (state.active && state.visible) {
      reportBounds();
    }
  };
  window.addEventListener('resize', onWindowResize);

  customRow.addEventListener('submit', (event) => {
    event.preventDefault();
    onBeforeViewOpen?.();
    const url = urlInput.value;
    const shouldRemember = remember.checked;
    const label = labelInput.value.trim();
    void api
      .openCustomBrowser({
        url,
        remember: shouldRemember,
        ...(label !== '' ? { label } : {}),
      })
      .then((result) => {
        if (!result.ok) {
          showError(`${result.code}: ${result.message ?? '无法打开该地址'}`);
          return;
        }
        state.errorText = '';
        labelInput.value = '';
        applyState(result.state);
      })
      .catch((error) => {
        showError(`打开自定义地址失败: ${(error as Error).message}`);
      });
  });

  clearProfile.addEventListener('click', () => {
    const hostname = state.active?.hostname;
    if (!hostname) {
      return;
    }
    void api
      .clearBrowserProfile(hostname)
      .then((result) => {
        if (!result.ok) {
          showError(`${result.code}: ${result.message ?? '清除站点档案失败'}`);
          return;
        }
        state.errorText = '';
        invalidatePromptForViewChange();
        state.active = null;
        state.visible = false;
        state.collapsed = false;
        state.fullscreen = false;
        applyFullscreen();
        renderStatus();
        syncViewVisibility();
      })
      .catch((error) => {
        showError(`清除站点档案失败: ${(error as Error).message}`);
      });
  });

  fullscreenButton.addEventListener('click', () => {
    if (!state.active) {
      return;
    }
    state.fullscreen = !state.fullscreen;
    applyFullscreen();
    renderStatus();
    if (state.active && state.visible) {
      reportBounds();
    }
  });

  toggle.addEventListener('click', () => {
    if (!state.active) {
      return;
    }
    state.collapsed = !state.collapsed;
    state.visible = !state.collapsed;
    renderStatus();
    syncViewVisibility();
    if (state.visible && !state.suppressed) {
      reportBounds();
    }
  });

  const unsubscribe = api.onBrowserStateChanged((next) => {
    applyState(next);
  });

  let unsubscribePrompt: (() => void) | null = null;
  if (promptCoordinator) {
    unsubscribePrompt = promptCoordinator.subscribe(() =>
      handlePromptCoordinatorChange(),
    );
    handlePromptCoordinatorChange();
  }

  applyFullscreen();
  renderEntries();
  renderStatus();

  void api
    .getBrowserState()
    .then((result) => {
      if (!result.ok) {
        showError(`${result.code}: ${result.message ?? '无法读取浏览器状态'}`);
        return;
      }
      applyState(result.state);
    })
    .catch((error) => {
      showError(`读取浏览器状态失败: ${(error as Error).message}`);
    });

  const holder = window as unknown as { __browserPanelCleanup?: () => void };
  holder.__browserPanelCleanup = () => {
    disposed = true;
    promptEpoch += 1;
    promptBusy = null;
    injected = false;
    copiedNotice = false;
    unsubscribePrompt?.();
    unsubscribePrompt = null;
    unsubscribe();
    resizeObserver.disconnect();
    window.removeEventListener('resize', onWindowResize);
    const workspace = container.closest<HTMLElement>('.workspace');
    if (workspace) {
      workspace.dataset.browserFullscreen = 'false';
    }
    const rootElement = document.getElementById('root');
    if (rootElement) {
      rootElement.dataset.browserFullscreen = 'false';
    }
  };

  return {
    setViewSuppressed(suppressed: boolean): void {
      if (state.suppressed === suppressed) {
        return;
      }
      state.suppressed = suppressed;
      if (state.active && state.visible) {
        if (suppressed) {
          void api.setBrowserVisible(false);
        } else {
          reportBounds();
          void api.setBrowserVisible(true);
        }
      }
    },
  };
}
