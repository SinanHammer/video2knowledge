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

type InjectionOutcome = 'running' | 'completed' | 'stopped' | 'failed';

interface InjectionSession {
  taskId: string;
  total: number;
  completed: number;
  token: number;
  timer: ReturnType<typeof setTimeout> | null;
  outcome: InjectionOutcome;
  clearFirst: boolean;
}

const INJECT_FOCUS_HINT =
  '注入前请先在网页输入框中点一下聚焦；注入只填入内容，不会自动发送。';
const REINJECT_CLEAR_HINT =
  '重新注入会先清空网页输入框当前内容，再从第 1 块开始填入；请先点一下输入框聚焦，不会自动发送。';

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

  // One-click package prompt section: composes rules + template + chunk and
  // either copies to the system clipboard or injects chunks into the currently
  // focused remote input via main-process edit commands. Sending stays a manual
  // user action, so this works the same for preset and custom sites. Optional:
  // tests and callers without a coordinator simply omit the section.
  const promptSection = document.createElement('div');
  promptSection.className = 'package-prompt';
  promptSection.dataset.testid = 'package-prompt';
  const promptRow = document.createElement('div');
  promptRow.className = 'package-prompt-row';
  const promptHint = document.createElement('span');
  promptHint.dataset.testid = 'package-prompt-hint';
  promptHint.className = 'package-prompt-hint';
  const promptChunks = document.createElement('span');
  promptChunks.dataset.testid = 'package-prompt-chunks';
  promptChunks.className = 'package-prompt-chunks';
  const promptNext = document.createElement('button');
  promptNext.type = 'button';
  promptNext.className = 'primary package-prompt-next';
  promptNext.dataset.testid = 'package-prompt-next';
  promptNext.hidden = true;
  const promptReset = document.createElement('button');
  promptReset.type = 'button';
  promptReset.className = 'package-prompt-reset';
  promptReset.dataset.testid = 'package-prompt-reset';
  promptReset.textContent = '重来';
  promptReset.hidden = true;
  const promptInject = document.createElement('button');
  promptInject.type = 'button';
  promptInject.className = 'primary package-prompt-inject';
  promptInject.dataset.testid = 'package-prompt-inject';
  promptInject.textContent = '一键注入';
  promptInject.hidden = true;
  const promptStop = document.createElement('button');
  promptStop.type = 'button';
  promptStop.className = 'package-prompt-stop';
  promptStop.dataset.testid = 'package-prompt-stop';
  promptStop.textContent = '停止注入';
  promptStop.hidden = true;
  const promptInjectHint = document.createElement('p');
  promptInjectHint.dataset.testid = 'package-prompt-inject-hint';
  promptInjectHint.className = 'package-prompt-inject-hint';
  promptInjectHint.hidden = true;
  const promptError = document.createElement('p');
  promptError.dataset.testid = 'package-prompt-error';
  promptError.className = 'package-prompt-error';
  promptError.setAttribute('role', 'alert');
  promptRow.append(
    promptHint,
    promptChunks,
    promptNext,
    promptReset,
    promptInject,
    promptStop,
  );
  promptSection.append(promptRow, promptInjectHint, promptError);
  const copiedChunks = new Map<string, Set<number>>();
  const injectedTasks = new Set<string>();
  let nextPromptIndex: number | null = null;
  let lastActiveTaskId: string | null = null;
  let lastPromptChunkCount = 0;
  let disposed = false;
  let activeInjection: InjectionSession | null = null;

  function isInjectionRunning(): boolean {
    return activeInjection?.outcome === 'running';
  }

  function isActiveStep(session: InjectionSession, token: number): boolean {
    return (
      !disposed &&
      activeInjection === session &&
      session.outcome === 'running' &&
      session.token === token
    );
  }

  function cancelInjection(outcome: 'stopped' | 'failed'): void {
    const session = activeInjection;
    if (!session || session.outcome !== 'running') {
      return;
    }
    if (session.timer !== null) {
      clearTimeout(session.timer);
      session.timer = null;
    }
    session.token += 1;
    session.outcome = outcome;
  }

  function renderPromptSection(): void {
    if (disposed) {
      return;
    }
    const active = promptCoordinator?.get();
    promptChunks.innerHTML = '';
    promptNext.hidden = true;
    promptNext.disabled = false;
    promptReset.hidden = true;
    promptReset.disabled = false;
    promptInject.hidden = true;
    promptInject.disabled = true;
    promptInject.textContent = '一键注入';
    promptStop.hidden = true;
    promptInjectHint.hidden = true;
    promptInjectHint.textContent = '';
    nextPromptIndex = null;
    if (!active?.taskId) {
      promptHint.textContent = '任务包提示词：打开任务后可一键复制。';
      return;
    }
    if (active.chunkCount < 1) {
      promptHint.textContent = '任务包提示词：正在读取任务包…';
      return;
    }
    const session =
      activeInjection?.taskId === active.taskId ? activeInjection : null;
    const running = session?.outcome === 'running';
    const injected = injectedTasks.has(active.taskId);
    const copied = copiedChunks.get(active.taskId) ?? new Set<number>();
    let copiedCount = 0;
    for (let index = 1; index <= active.chunkCount; index += 1) {
      const isCopied = copied.has(index);
      if (isCopied) {
        copiedCount += 1;
      } else if (nextPromptIndex === null) {
        nextPromptIndex = index;
      }
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.dataset.testid = 'package-prompt-chunk';
      chip.dataset.chunkIndex = String(index);
      chip.dataset.copied = isCopied ? 'true' : 'false';
      chip.setAttribute('aria-label', `复制第 ${index} 块`);
      chip.textContent = isCopied ? `✓${index}` : String(index);
      chip.disabled = running;
      chip.addEventListener('click', () => void copyPromptChunk(index));
      promptChunks.append(chip);
    }
    promptInject.hidden = false;
    promptInject.disabled = running;
    promptInject.textContent = running
      ? '注入中…'
      : injected
        ? '重新一键注入'
        : '一键注入';
    promptStop.hidden = !running;
    promptInjectHint.hidden = false;
    promptInjectHint.textContent = injected
      ? REINJECT_CLEAR_HINT
      : INJECT_FOCUS_HINT;
    if (running && session) {
      promptHint.textContent = `任务包提示词：注入中 ${session.completed}/${session.total}`;
      if (nextPromptIndex !== null) {
        promptNext.hidden = false;
        promptNext.textContent = `复制第 ${nextPromptIndex} 块`;
      }
      promptNext.disabled = true;
      promptReset.disabled = true;
      return;
    }
    if (session?.outcome === 'completed') {
      promptHint.textContent = `任务包提示词：注入完成 全部 ${session.total} 块 ✓`;
      promptReset.hidden = false;
      return;
    }
    if (nextPromptIndex === null) {
      promptHint.textContent = `任务包提示词：全部 ${active.chunkCount} 块已复制 ✓`;
      promptReset.hidden = false;
      return;
    }
    promptHint.textContent = `任务包提示词：已复制 ${copiedCount}/${active.chunkCount}`;
    promptNext.hidden = false;
    promptNext.textContent = `复制第 ${nextPromptIndex} 块`;
  }

  function handlePromptCoordinatorChange(): void {
    const active = promptCoordinator?.get();
    const nextTaskId = active?.taskId ?? null;
    const nextChunkCount = active?.chunkCount ?? 0;
    if (nextTaskId !== lastActiveTaskId) {
      if (activeInjection) {
        cancelInjection('stopped');
        activeInjection = null;
      }
      copiedChunks.clear();
      injectedTasks.clear();
      promptError.textContent = '';
    } else if (nextChunkCount !== lastPromptChunkCount) {
      if (isInjectionRunning()) {
        cancelInjection('stopped');
      }
      activeInjection = null;
    }
    lastActiveTaskId = nextTaskId;
    lastPromptChunkCount = nextChunkCount;
    renderPromptSection();
  }

  function failInjection(
    session: InjectionSession,
    token: number,
    message: string,
  ): void {
    if (!isActiveStep(session, token)) {
      return;
    }
    cancelInjection('failed');
    promptError.textContent = message;
    renderPromptSection();
  }

  async function processInjectionChunk(
    session: InjectionSession,
    chunkIndex: number,
    token: number,
  ): Promise<void> {
    if (!isActiveStep(session, token)) {
      return;
    }
    let promptResult: PackagePromptResult;
    try {
      promptResult = await api.getPackagePrompt(session.taskId, chunkIndex);
    } catch (error) {
      failInjection(
        session,
        token,
        `读取任务包提示词失败: ${(error as Error).message}`,
      );
      return;
    }
    if (!isActiveStep(session, token)) {
      return;
    }
    if (!promptResult.ok) {
      failInjection(
        session,
        token,
        `${promptResult.code}: ${promptResult.message ?? '读取任务包提示词失败'}`,
      );
      return;
    }
    let injectResult: Awaited<ReturnType<BrowserPanelApi['injectPrompt']>>;
    try {
      injectResult = await api.injectPrompt(
        promptResult.prompt,
        session.clearFirst && chunkIndex === 1,
      );
    } catch (error) {
      failInjection(
        session,
        token,
        `注入到网页输入框失败: ${(error as Error).message}`,
      );
      return;
    }
    if (!isActiveStep(session, token)) {
      return;
    }
    if (!injectResult.ok) {
      failInjection(
        session,
        token,
        `${injectResult.code}: ${injectResult.message ?? '注入到网页输入框失败'}`,
      );
      return;
    }
    promptError.textContent = '';
    const copied = copiedChunks.get(session.taskId) ?? new Set<number>();
    copied.add(chunkIndex);
    copiedChunks.set(session.taskId, copied);
    session.completed = chunkIndex;
    if (chunkIndex >= session.total) {
      session.outcome = 'completed';
      renderPromptSection();
      return;
    }
    renderPromptSection();
    const nextIndex = chunkIndex + 1;
    session.timer = setTimeout(() => {
      session.timer = null;
      void processInjectionChunk(session, nextIndex, token);
    }, 1000);
  }

  async function startInjection(): Promise<void> {
    const active = promptCoordinator?.get();
    if (!active?.taskId || active.chunkCount < 1 || isInjectionRunning()) {
      return;
    }
    const taskId = active.taskId;
    const total = active.chunkCount;
    const clearFirst = injectedTasks.has(taskId);
    injectedTasks.add(taskId);
    copiedChunks.delete(taskId);
    promptError.textContent = '';
    const session: InjectionSession = {
      taskId,
      total,
      completed: 0,
      token: 0,
      timer: null,
      outcome: 'running',
      clearFirst,
    };
    activeInjection = session;
    renderPromptSection();
    await processInjectionChunk(session, 1, session.token);
  }

  promptNext.addEventListener('click', () => {
    if (nextPromptIndex !== null) {
      void copyPromptChunk(nextPromptIndex);
    }
  });

  promptReset.addEventListener('click', () => {
    if (isInjectionRunning()) {
      return;
    }
    const active = promptCoordinator?.get();
    if (!active?.taskId) {
      return;
    }
    copiedChunks.delete(active.taskId);
    if (activeInjection?.taskId === active.taskId) {
      activeInjection = null;
    }
    promptError.textContent = '';
    renderPromptSection();
  });

  promptInject.addEventListener('click', () => {
    void startInjection();
  });

  promptStop.addEventListener('click', () => {
    if (!isInjectionRunning()) {
      return;
    }
    cancelInjection('stopped');
    renderPromptSection();
  });

  function showPromptError(text: string): void {
    promptError.textContent = text;
  }

  async function copyPromptChunk(chunkIndex: number): Promise<void> {
    if (isInjectionRunning() || disposed) {
      return;
    }
    const active = promptCoordinator?.get();
    if (!active?.taskId) {
      return;
    }
    if (activeInjection?.taskId === active.taskId) {
      activeInjection = null;
      renderPromptSection();
    }
    let promptResult: PackagePromptResult;
    try {
      promptResult = await api.getPackagePrompt(active.taskId, chunkIndex);
    } catch (error) {
      showPromptError(`读取任务包提示词失败: ${(error as Error).message}`);
      return;
    }
    if (disposed) {
      return;
    }
    if (!promptResult.ok) {
      showPromptError(
        `${promptResult.code}: ${promptResult.message ?? '读取任务包提示词失败'}`,
      );
      return;
    }
    let copyResult: Awaited<ReturnType<typeof api.copyToClipboard>>;
    try {
      copyResult = await api.copyToClipboard(promptResult.prompt);
    } catch (error) {
      showPromptError(`复制到剪贴板失败: ${(error as Error).message}`);
      return;
    }
    if (disposed) {
      return;
    }
    if (!copyResult.ok) {
      showPromptError(
        `${copyResult.code}: ${copyResult.message ?? '复制到剪贴板失败'}`,
      );
      return;
    }
    promptError.textContent = '';
    const copied = copiedChunks.get(active.taskId) ?? new Set<number>();
    copied.add(chunkIndex);
    copiedChunks.set(active.taskId, copied);
    renderPromptSection();
  }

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
    if (
      isInjectionRunning() &&
      (previous?.partitionKey !== next.active?.partitionKey ||
        previous?.url !== next.active?.url)
    ) {
      cancelInjection('stopped');
      renderPromptSection();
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
        if (isInjectionRunning()) {
          cancelInjection('stopped');
          renderPromptSection();
        }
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
    cancelInjection('stopped');
    activeInjection = null;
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
