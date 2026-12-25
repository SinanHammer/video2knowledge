import type { BrowserState } from '../shared/browser-schema.js';
import type { BrowserEntry } from '../shared/settings-schema.js';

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
}

interface PanelState {
  entries: BrowserEntry[];
  active: BrowserState['active'];
  lastError: BrowserState['lastError'];
  visible: boolean;
  collapsed: boolean;
  errorText: string;
}

export function renderBrowserPanel(
  container: HTMLElement,
  api: BrowserPanelApi,
  initialEntries: BrowserEntry[],
  onBeforeViewOpen?: () => void,
): void {
  const state: PanelState = {
    entries: initialEntries,
    active: null,
    lastError: null,
    visible: false,
    collapsed: false,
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
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.dataset.testid = 'browser-toggle';
  toggle.textContent = '隐藏浏览器';
  statusRow.append(activeSite, clearProfile, toggle);

  const errorRegion = document.createElement('p');
  errorRegion.dataset.testid = 'browser-error';
  errorRegion.className = 'browser-error';
  errorRegion.setAttribute('role', 'alert');

  const viewHost = document.createElement('div');
  viewHost.id = 'browser-view-host';
  viewHost.dataset.testid = 'browser-view-host';
  viewHost.className = 'browser-view-host';
  viewHost.setAttribute('aria-hidden', 'true');

  section.append(title, toolbar, customRow, statusRow, errorRegion, viewHost);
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
          void api.setBrowserVisible(false);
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

  function renderStatus(): void {
    const active = state.active;
    activeSite.textContent = active
      ? `当前站点：${active.hostname}${active.loading ? '（加载中）' : ''}`
      : '当前站点：无';
    clearProfile.disabled = !active;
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

  function applyState(next: BrowserState): void {
    const previous = state.active;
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
        void api.setBrowserVisible(true);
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
    renderStatus();
    void api.setBrowserVisible(false);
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
        state.active = null;
        state.visible = false;
        state.collapsed = false;
        renderStatus();
        void api.setBrowserVisible(false);
      })
      .catch((error) => {
        showError(`清除站点档案失败: ${(error as Error).message}`);
      });
  });

  toggle.addEventListener('click', () => {
    if (!state.active) {
      return;
    }
    state.collapsed = !state.collapsed;
    state.visible = !state.collapsed;
    renderStatus();
    void api.setBrowserVisible(state.visible);
    if (state.visible) {
      reportBounds();
    }
  });

  const unsubscribe = api.onBrowserStateChanged((next) => {
    applyState(next);
  });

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
    unsubscribe();
    resizeObserver.disconnect();
    window.removeEventListener('resize', onWindowResize);
  };
}
