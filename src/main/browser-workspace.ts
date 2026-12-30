import {
  normalizeBrowserHostname,
  parseHttpsUrl,
  sanitizeRejectedUrl,
  toPartitionKey,
  type BrowserActiveState,
  type BrowserState,
} from '../shared/browser-schema.js';
import type { BrowserEntry } from '../shared/settings-schema.js';
import {
  buildCustomEntry,
  type SettingsStore,
} from '../pipeline/settings-store.js';

export interface BrowserWebContentsLike {
  loadURL(url: string): Promise<void>;
  close(): void;
  destroy?(): void;
  focus?(): void;
  paste?(): void;
  selectAll?(): void;
  delete?(): void;
  isDestroyed?(): boolean;
  getTitle?(): string;
  canGoBack?(): boolean;
  canGoForward?(): boolean;
  on(event: string, listener: (...args: unknown[]) => void): unknown;
  setWindowOpenHandler?(
    handler: (details: { url: string }) => { action: string },
  ): void;
  isDestroyed?(): boolean;
}

export interface BrowserViewLike {
  webContents: BrowserWebContentsLike;
  setBounds(bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  }): void;
  setVisible(visible: boolean): void;
}

export interface BrowserSessionLike {
  clearStorageData(): Promise<void>;
  clearCache(): Promise<void>;
  flushStorageData(): void;
  setPermissionRequestHandler(
    handler: (
      webContents: unknown,
      permission: string,
      callback: (granted: boolean) => void,
    ) => void,
  ): void;
  setPermissionCheckHandler(handler: () => boolean): void;
}

export interface BrowserViewCreateOptions {
  webPreferences: {
    contextIsolation: boolean;
    sandbox: boolean;
    nodeIntegration: boolean;
    session: BrowserSessionLike;
  };
}

export type BrowserViewFactory = (
  options: BrowserViewCreateOptions,
) => BrowserViewLike;

export interface BrowserWorkspaceDependencies {
  settingsStore: SettingsStore;
  parent: {
    addChildView(view: BrowserViewLike): void;
    removeChildView(view: BrowserViewLike): void;
    focusLocalView?: () => void;
  };
  createWebContentsView: BrowserViewFactory;
  getSession: (partitionKey: string) => BrowserSessionLike;
  getContentSize: () => { width: number; height: number };
  sendState: (state: BrowserState) => void;
}

export type BrowserResult<T> =
  ({ ok: true } & T) | { ok: false; code: string; message: string };

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ActiveView {
  view: BrowserViewLike;
  hostname: string;
  partitionKey: string;
  entryId: string | null;
  custom: boolean;
  url: string;
  title: string;
  loading: boolean;
  visible: boolean;
  bounds: Rect;
  certificateError: boolean;
  error: { code: string; message: string } | null;
}

function settingsFailure(
  status: string,
  message: string,
): { ok: false; code: string; message: string } {
  switch (status) {
    case 'missing':
      return { ok: false, code: 'SETTINGS_MISSING', message };
    case 'corrupt':
      return { ok: false, code: 'SETTINGS_CORRUPT', message };
    case 'future-version':
      return { ok: false, code: 'SETTINGS_TOO_NEW', message };
    case 'root-unavailable':
      return { ok: false, code: 'ROOT_UNAVAILABLE', message };
    default:
      return { ok: false, code: 'SETTINGS_UNAVAILABLE', message };
  }
}

function finiteOrZero(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function clampBounds(
  input: Partial<Rect> | null | undefined,
  content: { width: number; height: number },
): Rect {
  const x = Math.max(0, Math.floor(finiteOrZero(input?.x)));
  const y = Math.max(0, Math.floor(finiteOrZero(input?.y)));
  const width = Math.max(
    0,
    Math.min(Math.floor(finiteOrZero(input?.width)), content.width - x),
  );
  const height = Math.max(
    0,
    Math.min(Math.floor(finiteOrZero(input?.height)), content.height - y),
  );
  return { x, y, width, height };
}

export class BrowserWorkspace {
  private readonly settingsStore: SettingsStore;
  private readonly parent: BrowserWorkspaceDependencies['parent'];
  private readonly createWebContentsView: BrowserViewFactory;
  private readonly getSession: (partitionKey: string) => BrowserSessionLike;
  private readonly getContentSize: () => { width: number; height: number };
  private readonly sendState: (state: BrowserState) => void;
  private writeQueue: Promise<unknown> = Promise.resolve();
  private active: ActiveView | null = null;
  private lastError: { code: string; message: string } | null = null;

  constructor(dependencies: BrowserWorkspaceDependencies) {
    this.settingsStore = dependencies.settingsStore;
    this.parent = dependencies.parent;
    this.createWebContentsView = dependencies.createWebContentsView;
    this.getSession = dependencies.getSession;
    this.getContentSize = dependencies.getContentSize;
    this.sendState = dependencies.sendState;
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const run = this.writeQueue.then(operation, operation);
    this.writeQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async loadReadableSettings(): Promise<
    | { ok: true; entries: BrowserEntry[] }
    | { ok: false; code: string; message: string }
  > {
    const loaded = await this.settingsStore.load();
    if (!loaded.ok) {
      return settingsFailure(loaded.status, loaded.message);
    }
    return { ok: true, entries: loaded.value.browserEntries };
  }

  private buildState(entries: BrowserEntry[]): BrowserState {
    const active = this.active;
    const activeState: BrowserActiveState | null = active
      ? {
          entryId: active.entryId,
          custom: active.custom,
          url: active.url,
          hostname: active.hostname,
          partitionKey: active.partitionKey,
          title: active.title,
          loading: active.loading,
          canGoBack: active.view.webContents.canGoBack?.() ?? false,
          canGoForward: active.view.webContents.canGoForward?.() ?? false,
          error: active.error,
        }
      : null;
    return { entries, active: activeState, lastError: this.lastError };
  }

  private notify(entries: BrowserEntry[]): void {
    this.latestEntries = entries;
    this.sendState(this.buildState(entries));
  }

  async getState(): Promise<BrowserResult<{ state: BrowserState }>> {
    const readable = await this.loadReadableSettings();
    if (!readable.ok) {
      return readable;
    }
    this.latestEntries = readable.entries;
    return { ok: true, state: this.buildState(readable.entries) };
  }

  private closeCurrentView(): void {
    if (!this.active) {
      return;
    }
    this.parent.removeChildView(this.active.view);
    this.active.view.webContents.close();
    this.active = null;
    this.lastError = null;
  }

  private configureSessionPermissions(session: BrowserSessionLike): void {
    session.setPermissionRequestHandler(
      (_webContents, _permission, callback) => {
        callback(false);
      },
    );
    session.setPermissionCheckHandler(() => false);
  }

  private installSecurityHandlers(
    webContents: BrowserWebContentsLike,
    session: BrowserSessionLike,
    active: ActiveView,
  ): void {
    const reject = (event: { preventDefault(): void }, url: unknown): void => {
      const rawUrl = typeof url === 'string' ? url : '';
      const parsed = parseHttpsUrl(rawUrl);
      if (parsed.ok) {
        return;
      }
      event.preventDefault();
      const sanitized = sanitizeRejectedUrl(rawUrl);
      this.lastError = {
        code: parsed.code,
        message: `已阻止不符合 HTTPS 要求的导航（${sanitized}）。`,
      };
      // Design D3: main-frame and subframe rejections both record lastError
      // and notify the local renderer.
      if (this.latestEntries) {
        this.notify(this.latestEntries);
      } else {
        this.notifyActive();
      }
    };
    const rejectFrame = (event: unknown, url: unknown): void => {
      const details = event as {
        url?: unknown;
        isMainFrame?: boolean;
        preventDefault(): void;
      };
      reject(details, url ?? details.url);
    };

    webContents.on('will-navigate', (event: unknown, url?: unknown) => {
      rejectFrame(event, url);
    });
    webContents.on('will-redirect', (event: unknown, url?: unknown) => {
      rejectFrame(event, url);
    });
    webContents.on('will-frame-navigate', (event: unknown, url?: unknown) => {
      rejectFrame(event, url);
    });
    const handleLoadFailure = (args: unknown[]): void => {
      if (this.active !== active || active.certificateError) {
        return;
      }
      const errorCode = args.find(
        (candidate): candidate is number => typeof candidate === 'number',
      );
      if (errorCode === -3) {
        return;
      }
      active.loading = false;
      active.error = { code: 'LOAD_FAILED', message: '页面加载失败。' };
      this.notifyActive();
    };
    webContents.on('did-fail-load', (...args: unknown[]) => {
      handleLoadFailure(args);
    });
    webContents.on('did-fail-provisional-load', (...args: unknown[]) => {
      handleLoadFailure(args);
    });
    webContents.on('render-process-gone', () => {
      if (this.active !== active) {
        return;
      }
      active.loading = false;
      active.error = {
        code: 'RENDER_PROCESS_GONE',
        message: '页面进程已退出。',
      };
      this.notifyActive();
    });
    webContents.on('did-start-loading', () => {
      if (this.active !== active) {
        return;
      }
      active.loading = true;
      active.error = null;
      active.certificateError = false;
      this.notifyActive();
    });
    webContents.on('did-finish-load', () => {
      if (this.active !== active) {
        return;
      }
      active.loading = false;
      active.error = null;
      active.title = active.view.webContents.getTitle?.() ?? active.title;
      this.notifyActive();
    });
    webContents.on('did-navigate', (_event: unknown, url?: unknown) => {
      if (this.active !== active) {
        return;
      }
      const parsed = parseHttpsUrl(typeof url === 'string' ? url : '');
      if (!parsed.ok) {
        return;
      }
      active.url = parsed.url;
      active.hostname = parsed.hostname;
      active.partitionKey = parsed.partitionKey;
      active.title = active.view.webContents.getTitle?.() ?? active.title;
      active.error = null;
      active.loading = false;
      this.notifyActive();
    });
    webContents.on('page-title-updated', (_event: unknown, title?: unknown) => {
      if (this.active !== active) {
        return;
      }
      active.title =
        typeof title === 'string'
          ? title
          : (active.view.webContents.getTitle?.() ?? active.title);
      this.notifyActive();
    });
    webContents.on('will-attach-webview', (event: unknown) => {
      (event as { preventDefault(): void }).preventDefault();
    });
    webContents.on('certificate-error', (event: unknown) => {
      (event as { preventDefault(): void }).preventDefault();
      if (this.active === active) {
        active.certificateError = true;
        active.error = {
          code: 'CERTIFICATE_ERROR',
          message: '证书校验失败，已拒绝加载该页面。',
        };
        this.notifyActive();
      }
    });
    webContents.on('did-fail-load', (...args: unknown[]) => {
      handleLoadFailure(args);
    });
    webContents.on('did-fail-provisional-load', (...args: unknown[]) => {
      handleLoadFailure(args);
    });
    webContents.on('render-process-gone', () => {
      if (this.active !== active) {
        return;
      }
      active.loading = false;
      active.error = {
        code: 'RENDER_PROCESS_GONE',
        message: '页面进程已退出。',
      };
      this.notifyActive();
    });

    webContents.setWindowOpenHandler?.(() => ({ action: 'deny' }));
    this.configureSessionPermissions(session);
  }

  private notifyActive(): void {
    // Active-view lifecycle events are pushed with the last known entries.
    const entries = this.latestEntries;
    if (entries) {
      this.sendState(this.buildState(entries));
    } else {
      this.sendState({
        entries: [],
        active: null,
        lastError: this.lastError,
      });
    }
  }

  private latestEntries: BrowserEntry[] | null = null;

  async openEntry(
    entryId: string,
  ): Promise<BrowserResult<{ state: BrowserState }>> {
    return this.enqueue(async () => {
      const readable = await this.loadReadableSettings();
      if (!readable.ok) {
        return readable;
      }
      const entry = readable.entries.find(
        (candidate) => candidate.id === entryId,
      );
      if (!entry) {
        return {
          ok: false,
          code: 'UNKNOWN_ENTRY',
          message: '未知的浏览器入口。',
        };
      }
      const parsed = parseHttpsUrl(entry.url);
      if (!parsed.ok) {
        return { ok: false, code: parsed.code, message: parsed.message };
      }
      this.latestEntries = readable.entries;
      return this.openParsed({
        entryId: entry.id,
        custom: false,
        targetUrl: parsed.url,
        hostname: parsed.hostname,
        partitionKey: parsed.partitionKey,
        entries: readable.entries,
      });
    });
  }

  async openCustom(input: {
    url: string;
    remember: boolean;
    label?: string;
  }): Promise<BrowserResult<{ state: BrowserState }>> {
    return this.enqueue(async () => {
      const readable = await this.loadReadableSettings();
      if (!readable.ok) {
        return readable;
      }
      const parsed = parseHttpsUrl(input.url);
      if (!parsed.ok) {
        return { ok: false, code: parsed.code, message: parsed.message };
      }

      let entries = readable.entries;
      let entryId: string | null = null;
      if (input.remember) {
        const built = buildCustomEntry(
          {
            url: input.url,
            ...(input.label !== undefined ? { label: input.label } : {}),
          },
          entries,
        );
        if (!built.ok) {
          return { ok: false, code: built.code, message: built.message };
        }
        const saved = await this.settingsStore.upsertBrowserEntry({
          url: input.url,
          ...(input.label !== undefined ? { label: input.label } : {}),
        });
        if (!saved.ok) {
          return { ok: false, code: saved.code, message: saved.message };
        }
        entries = saved.entries;
        entryId = saved.entry.id;
      }

      this.latestEntries = entries;
      const opened = await this.openParsed({
        entryId,
        custom: true,
        targetUrl: parsed.url,
        hostname: parsed.hostname,
        partitionKey: parsed.partitionKey,
        entries,
      });
      return opened;
    });
  }

  private async openParsed(input: {
    entryId: string | null;
    custom: boolean;
    targetUrl: string;
    hostname: string;
    partitionKey: string;
    entries: BrowserEntry[];
  }): Promise<BrowserResult<{ state: BrowserState }>> {
    const current = this.active;
    if (current && current.hostname === input.hostname) {
      current.entryId = input.entryId;
      current.custom = input.custom;
      current.url = input.targetUrl;
      current.loading = true;
      current.error = null;
      current.certificateError = false;
      current.view.webContents.loadURL(input.targetUrl).catch(() => undefined);
      await this.settingsStore.updateLastOpened(
        input.entryId,
        new Date().toISOString(),
      );
      this.notify(input.entries);
      return { ok: true, state: this.buildState(input.entries) };
    }

    let session: BrowserSessionLike;
    let view: BrowserViewLike;
    try {
      session = this.getSession(input.partitionKey);
      view = this.createWebContentsView({
        webPreferences: {
          contextIsolation: true,
          sandbox: true,
          nodeIntegration: false,
          session,
        },
      });
    } catch {
      return {
        ok: false,
        code: 'BROWSER_UNAVAILABLE',
        message: '浏览器视图创建失败。',
      };
    }

    this.closeCurrentView();
    const next: ActiveView = {
      view,
      hostname: input.hostname,
      partitionKey: input.partitionKey,
      entryId: input.entryId,
      custom: input.custom,
      url: input.targetUrl,
      title: '',
      loading: true,
      visible: true,
      bounds: { x: 0, y: 0, width: 0, height: 0 },
      certificateError: false,
      error: null,
    };
    this.active = next;
    this.installSecurityHandlers(view.webContents, session, next);
    this.parent.addChildView(view);
    await view.webContents.loadURL(input.targetUrl).catch(() => undefined);
    await this.settingsStore.updateLastOpened(
      input.entryId,
      new Date().toISOString(),
    );
    this.notify(input.entries);
    return { ok: true, state: this.buildState(input.entries) };
  }

  async removeEntry(
    entryId: string,
  ): Promise<BrowserResult<{ entries: BrowserEntry[] }>> {
    return this.enqueue(async () => {
      const removed = await this.settingsStore.removeBrowserEntry(entryId);
      if (!removed.ok) {
        return removed;
      }
      const active = this.active;
      if (active && active.entryId === entryId) {
        this.closeCurrentView();
      }
      this.notify(removed.entries);
      return { ok: true, entries: removed.entries };
    });
  }

  async clearProfile(
    hostnameInput: string,
  ): Promise<BrowserResult<{ hostname: string }>> {
    const normalized = normalizeBrowserHostname(hostnameInput);
    if (!normalized.ok) {
      return {
        ok: false,
        code: 'INVALID_HOSTNAME',
        message: normalized.message,
      };
    }
    const hostname = normalized.hostname;
    return this.enqueue(async () => {
      const partitionKey = toPartitionKey(hostname);
      let session: BrowserSessionLike;
      try {
        session = this.getSession(partitionKey);
        await session.clearStorageData();
        await session.clearCache();
        session.flushStorageData();
      } catch {
        return {
          ok: false,
          code: 'PROFILE_CLEAR_FAILED',
          message: '清除站点档案失败。',
        };
      }
      this.configureSessionPermissions(session);
      const active = this.active;
      if (active && active.hostname === hostname) {
        active.view.webContents.loadURL('about:blank').catch(() => undefined);
        this.closeCurrentView();
        this.sendState({
          entries: this.latestEntries ?? [],
          active: null,
          lastError: null,
        });
      }
      return { ok: true, hostname };
    });
  }

  async injectPrompt(
    text: string,
    clear: boolean,
    writeClipboard: (text: string) => void,
  ): Promise<{ ok: true } | { ok: false; code: string; message: string }> {
    return this.enqueue(async () => {
      const active = this.active;
      if (!active || active.view.webContents.isDestroyed?.() === true) {
        return {
          ok: false as const,
          code: 'BROWSER_UNAVAILABLE',
          message: '当前没有可注入的浏览器页面。',
        };
      }
      const webContents = active.view.webContents;
      const focus = webContents.focus;
      const paste = webContents.paste;
      const selectAll = webContents.selectAll;
      const deleteSelection = webContents.delete;
      if (
        typeof focus !== 'function' ||
        typeof paste !== 'function' ||
        (clear &&
          (typeof selectAll !== 'function' ||
            typeof deleteSelection !== 'function'))
      ) {
        return {
          ok: false as const,
          code: 'BROWSER_UNAVAILABLE',
          message: '浏览器视图不支持注入。',
        };
      }
      try {
        writeClipboard(text);
      } catch {
        return {
          ok: false as const,
          code: 'CLIPBOARD_UNAVAILABLE',
          message: '剪贴板不可用。',
        };
      }
      try {
        focus.call(webContents);
        if (clear) {
          selectAll?.call(webContents);
          deleteSelection?.call(webContents);
        }
        paste.call(webContents);
      } catch {
        return {
          ok: false as const,
          code: 'BROWSER_UNAVAILABLE',
          message: '注入到网页输入框失败。',
        };
      }
      return { ok: true as const };
    });
  }

  async setBounds(bounds: Rect): Promise<{ ok: true }> {
    if (!this.active) {
      return { ok: true };
    }
    const content = this.getContentSize();
    if (!(content.width > 0 && content.height > 0)) {
      // Minimized windows report a zero-size content area; keep the last valid
      // bounds so the view can be restored when the window comes back.
      return { ok: true };
    }
    const clamped = clampBounds(bounds, content);
    this.active.bounds = clamped;
    this.active.view.setBounds(clamped);
    if (this.active.visible && clamped.width > 0 && clamped.height > 0) {
      this.active.view.setVisible(true);
    }
    // Visibility stays controlled solely by setVisible; a zero-size rect
    // does not flip the visibility flag or restore a hidden view.
    return { ok: true };
  }

  async setVisible(visible: boolean): Promise<{ ok: true }> {
    if (!this.active) {
      return { ok: true };
    }
    this.active.visible = visible;
    const showable =
      visible && this.active.bounds.width > 0 && this.active.bounds.height > 0;
    this.active.view.setVisible(showable);
    if (showable) {
      this.active.view.setBounds(this.active.bounds);
    } else if (!visible) {
      const localView = this.parent as unknown as {
        focusLocalView?: () => void;
      };
      localView.focusLocalView?.();
    }
    return { ok: true };
  }

  async handleWindowResize(contentSize: {
    width: number;
    height: number;
  }): Promise<void> {
    if (!this.active) {
      return;
    }
    if (!(contentSize.width > 0 && contentSize.height > 0)) {
      // A minimized window reports 0x0 on resize; do not overwrite the stored
      // bounds so restore can re-show the view at its last valid rectangle.
      return;
    }
    const clamped = clampBounds(this.active.bounds, contentSize);
    this.active.bounds = clamped;
    this.active.view.setBounds(clamped);
    if (this.active.visible && clamped.width > 0 && clamped.height > 0) {
      this.active.view.setVisible(true);
    }
  }

  closeActiveView(): void {
    this.closeCurrentView();
  }
}
