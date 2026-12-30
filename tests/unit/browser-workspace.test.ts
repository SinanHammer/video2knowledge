import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserEntry } from '../../src/shared/settings-schema.js';
import type {
  BrowserSessionLike,
  BrowserViewFactory,
  BrowserViewLike,
} from '../../src/main/browser-workspace.js';
import { SettingsStore } from '../../src/pipeline/settings-store.js';

class FakeWebContents {
  loadURL = vi.fn(async (_url: string) => undefined);
  close = vi.fn();
  destroy = vi.fn();
  focus = vi.fn();
  paste = vi.fn();
  selectAll = vi.fn();
  delete = vi.fn();
  getTitle = vi.fn(() => '');
  canGoBack = vi.fn(() => false);
  canGoForward = vi.fn(() => false);
  on = vi.fn((event: string, listener: (...args: unknown[]) => void) => {
    const list = this.listeners.get(event) ?? [];
    list.push(listener);
    this.listeners.set(event, list);
    return this;
  });
  listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  setWindowOpenHandler = vi.fn(
    (handler: (details: unknown) => { action: string }) => {
      this.windowOpenHandler = handler;
    },
  );
  windowOpenHandler: ((details: unknown) => { action: string }) | undefined;
  isDestroyed = vi.fn(() => false);

  emit(event: string, ...args: unknown[]): void {
    for (const listener of this.listeners.get(event) ?? []) {
      listener(...args);
    }
  }
}

class FakeView implements BrowserViewLike {
  webContents = new FakeWebContents();
  bounds = { x: 0, y: 0, width: 0, height: 0 };
  visible = true;

  constructor(public options: unknown) {}

  setBounds(bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  }): void {
    this.bounds = bounds;
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
  }
}

class FakeSession implements BrowserSessionLike {
  clearStorageData = vi.fn(async () => undefined);
  clearCache = vi.fn(async () => undefined);
  flushStorageData = vi.fn(() => undefined);
  setPermissionRequestHandler = vi.fn();
  setPermissionCheckHandler = vi.fn();
  setCertificateVerifyProc = vi.fn();
  handlers = new Map<string, (...args: unknown[]) => boolean>();

  emit(name: string): void {
    this.handlers.get(name)?.({});
  }
}

interface Harness {
  workspace: InstanceType<
    typeof import('../../src/main/browser-workspace.js').BrowserWorkspace
  >;
  settingsStore: SettingsStore;
  views: FakeView[];
  sessions: Map<string, FakeSession>;
  sessionFor: (partitionKey: string) => FakeSession;
  parent: {
    addChildView: ReturnType<typeof vi.fn>;
    removeChildView: ReturnType<typeof vi.fn>;
  };
  sent: unknown[];
}

async function setup(
  options: {
    taskRoot?: string;
    settingsPath?: string;
    contentSize?: { width: number; height: number };
  } = {},
): Promise<Harness & { directory: string }> {
  const { BrowserWorkspace } =
    await import('../../src/main/browser-workspace.js');
  const directory = options.taskRoot
    ? path.dirname(
        options.settingsPath ?? path.join(options.taskRoot, 'settings.json'),
      )
    : await mkdtemp(path.join(tmpdir(), 'video2knowledge-browser-'));
  const settingsPath =
    options.settingsPath ?? path.join(directory, 'settings.json');
  const taskRoot = options.taskRoot ?? path.join(directory, 'tasks');
  const settingsStore = new SettingsStore(settingsPath);
  if (!options.taskRoot) {
    await settingsStore.saveTaskRoot(taskRoot);
  }

  const views: FakeView[] = [];
  const sessions = new Map<string, FakeSession>();
  const sessionFor = (partitionKey: string): FakeSession => {
    let session = sessions.get(partitionKey);
    if (!session) {
      session = new FakeSession();
      sessions.set(partitionKey, session);
    }
    return session;
  };
  const parent = { addChildView: vi.fn(), removeChildView: vi.fn() };
  const sent: unknown[] = [];
  const viewFactory: BrowserViewFactory = (createOptions) => {
    const view = new FakeView(createOptions);
    views.push(view);
    return view;
  };
  const workspace = new BrowserWorkspace({
    settingsStore,
    parent,
    createWebContentsView: viewFactory,
    getSession: sessionFor,
    getContentSize: () => options.contentSize ?? { width: 1280, height: 800 },
    sendState: (state) => sent.push(state),
  });

  return {
    workspace,
    settingsStore,
    views,
    sessions,
    sessionFor,
    parent,
    sent,
    directory,
  };
}

const sessionEvent = (
  url: string,
  isMainFrame = true,
): {
  url: string;
  isMainFrame: boolean;
  preventDefault: ReturnType<typeof vi.fn>;
} => ({
  url,
  isMainFrame,
  preventDefault: vi.fn(),
});

describe('BrowserWorkspace', () => {
  const directories: string[] = [];
  beforeEach(() => {
    directories.length = 0;
  });
  afterEach(async () => {
    for (const directory of directories) {
      await rm(directory, { recursive: true, force: true });
    }
  });

  const track = <T extends { directory: string }>(value: T): T => {
    directories.push(value.directory);
    return value;
  };

  it('creates a remote view with restricted preferences and a persist:v1 session', async () => {
    const h = track(await setup());

    const result = await h.workspace.openEntry('deepseek');

    expect(result).toEqual(
      expect.objectContaining({
        ok: true,
        state: expect.objectContaining({
          active: expect.objectContaining({
            entryId: 'deepseek',
            custom: false,
            hostname: 'chat.deepseek.com',
            partitionKey: 'persist:v1:chat.deepseek.com',
            loading: true,
          }),
        }),
      }),
    );
    expect(h.views).toHaveLength(1);
    const view = h.views[0] as FakeView;
    expect(view.options).toEqual({
      webPreferences: {
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        session: h.sessionFor('persist:v1:chat.deepseek.com'),
      },
    });
    expect(
      (view.options as { webPreferences: { preload?: unknown } }).webPreferences
        .preload,
    ).toBeUndefined();
    expect(
      (view.options as { webPreferences: { partition?: unknown } })
        .webPreferences.partition,
    ).toBeUndefined();
    expect(h.sessions.has('persist:v1:chat.deepseek.com')).toBe(true);
    expect(h.parent.addChildView).toHaveBeenCalledWith(view);
    expect(view.webContents.loadURL).toHaveBeenCalledWith(
      'https://chat.deepseek.com/',
    );
    expect(h.sent).not.toHaveLength(0);
  });

  it('returns UNKNOWN_ENTRY for an unknown entry id and does not create a view', async () => {
    const h = track(await setup());

    const result = await h.workspace.openEntry('missing-entry');

    expect(result).toEqual({
      ok: false,
      code: 'UNKNOWN_ENTRY',
      message: expect.any(String),
    });
    expect(h.views).toHaveLength(0);
    expect(h.parent.addChildView).not.toHaveBeenCalled();
  });

  it.each([
    ['http://example.com', 'UNSUPPORTED_SCHEME'],
    ['file:///C:/secret.txt', 'UNSUPPORTED_SCHEME'],
    ['javascript:alert(1)', 'UNSUPPORTED_SCHEME'],
    ['data:text/html,hi', 'UNSUPPORTED_SCHEME'],
    ['', 'INVALID_URL'],
    ['not a url', 'INVALID_URL'],
    ['https://user:pass@example.com', 'INVALID_URL'],
  ])('rejects custom URL %s with %s and creates no view', async (url, code) => {
    const h = track(await setup());

    const result = await h.workspace.openCustom({ url, remember: false });

    expect(result).toEqual({
      ok: false,
      code,
      message: expect.any(String),
    });
    expect(h.views).toHaveLength(0);
    const settings = await readFile(
      path.join(h.directory, 'settings.json'),
      'utf8',
    );
    expect(JSON.parse(settings).browserEntries).toHaveLength(2);
  });

  it('opens a custom HTTPS URL without remembering it and keeps browserEntries unchanged', async () => {
    const h = track(await setup());

    const result = await h.workspace.openCustom({
      url: 'https://Example.com/watch?v=1#frag',
      remember: false,
    });

    expect(result).toEqual(
      expect.objectContaining({
        ok: true,
        state: expect.objectContaining({
          active: expect.objectContaining({
            entryId: null,
            custom: true,
            hostname: 'example.com',
            partitionKey: 'persist:v1:example.com',
          }),
        }),
      }),
    );
    const raw = JSON.parse(
      await readFile(path.join(h.directory, 'settings.json'), 'utf8'),
    ) as {
      browserEntries: BrowserEntry[];
      lastOpened: { entryId: string | null };
    };
    expect(raw.browserEntries.map((entry) => entry.id)).toEqual([
      'deepseek',
      'yuanbao',
    ]);
    expect(raw.lastOpened.entryId).toBeNull();

    const reopened = new SettingsStore(path.join(h.directory, 'settings.json'));
    const loaded = await reopened.load();
    expect(
      loaded.ok && loaded.value.browserEntries.map((entry) => entry.id),
    ).toEqual(['deepseek', 'yuanbao']);
  });

  it('remembers a custom HTTPS URL once and deduplicates by hostname', async () => {
    const h = track(await setup());

    const first = await h.workspace.openCustom({
      url: 'https://Example.com/watch?v=1#frag',
      remember: true,
    });
    expect(first.ok).toBe(true);
    const second = await h.workspace.openCustom({
      url: 'https://example.com/other',
      remember: true,
    });
    expect(second.ok).toBe(true);

    const raw = JSON.parse(
      await readFile(path.join(h.directory, 'settings.json'), 'utf8'),
    ) as { browserEntries: BrowserEntry[] };
    expect(raw.browserEntries.map((entry) => entry.id)).toEqual([
      'deepseek',
      'yuanbao',
      'custom-example.com',
    ]);
    expect(raw.browserEntries[2]).toEqual({
      id: 'custom-example.com',
      label: 'example.com',
      url: 'https://example.com/watch?v=1',
    });

    // A fresh workspace (simulated restart) still lists the remembered entry.
    const restarted = track(
      await setup({ settingsPath: path.join(h.directory, 'settings.json') }),
    );
    const state = await restarted.workspace.getState();
    expect(state.ok && state.state.entries.map((entry) => entry.id)).toEqual([
      'deepseek',
      'yuanbao',
      'custom-example.com',
    ]);
  });

  it('blocks non-HTTPS navigation and redirects and records a sanitised error', async () => {
    const h = track(await setup());
    await h.workspace.openEntry('deepseek');
    const view = h.views[0] as FakeView;

    for (const eventName of [
      'will-navigate',
      'will-redirect',
      'will-frame-navigate',
    ]) {
      for (const url of [
        'http://evil.example.com/secret?token=abc',
        'file:///C:/secret.txt',
        'javascript:alert(1)',
        'data:text/html,hi',
      ]) {
        const event = sessionEvent(url);
        view.webContents.emit(eventName, event, url);
        expect(event.preventDefault).toHaveBeenCalledTimes(1);
      }
    }

    const state = await h.workspace.getState();
    expect(state.ok && state.state.lastError).toEqual(
      expect.objectContaining({ code: 'UNSUPPORTED_SCHEME' }),
    );
    expect(JSON.stringify(state)).not.toContain('secret');
    expect(JSON.stringify(state)).not.toContain('token');
    expect(state.ok && state.state.active?.hostname).toBe('chat.deepseek.com');

    // Rejections (including from subframes) are pushed with a sanitised URL.
    const pushed = JSON.stringify(
      h.sent.filter((s) => {
        const state = s as { lastError: { code: string } | null };
        return state.lastError?.code === 'UNSUPPORTED_SCHEME';
      }),
    );
    expect(h.sent.length).toBeGreaterThan(1);
    expect(pushed).toContain('http://evil.example.com');
    expect(pushed).not.toContain('secret');
    expect(pushed).not.toContain('token');
  });

  it('updates loading, title, navigation and history state from view events', async () => {
    const h = track(await setup());
    await h.workspace.openEntry('deepseek');
    const view = h.views[0] as FakeView;

    view.webContents.getTitle.mockReturnValue('DeepSeek - Into the Unknown');
    view.webContents.canGoBack.mockReturnValue(true);
    view.webContents.emit('did-start-loading');
    expect(h.sent.at(-1)).toMatchObject({
      active: { loading: true, error: null },
    });

    view.webContents.emit('did-finish-load');
    expect(h.sent.at(-1)).toMatchObject({
      active: {
        loading: false,
        title: 'DeepSeek - Into the Unknown',
        canGoBack: true,
        canGoForward: false,
        error: null,
      },
    });

    view.webContents.emit('did-navigate', {}, 'https://chat.deepseek.com/c/1');
    expect(h.sent.at(-1)).toMatchObject({
      active: {
        url: 'https://chat.deepseek.com/c/1',
        loading: false,
        error: null,
      },
    });

    view.webContents.emit('page-title-updated', {}, 'Chat');
    expect(h.sent.at(-1)).toMatchObject({
      active: { title: 'Chat' },
    });

    // Non-HTTPS did-navigate is ignored and keeps the last valid URL.
    view.webContents.emit('did-navigate', {}, 'http://evil.example.com/');
    const state = await h.workspace.getState();
    expect(state.ok && state.state.active?.url).toBe(
      'https://chat.deepseek.com/c/1',
    );
  });

  it('records did-fail-load and did-fail-provisional-load while ignoring ERR_ABORTED', async () => {
    const h = track(await setup());
    await h.workspace.openEntry('deepseek');
    const view = h.views[0] as FakeView;

    view.webContents.emit(
      'did-fail-load',
      {},
      -3,
      'ERR_ABORTED',
      'https://chat.deepseek.com/',
      true,
    );
    expect(h.sent.at(-1)).toMatchObject({
      active: { loading: true, error: null },
    });

    view.webContents.emit(
      'did-fail-load',
      {},
      -105,
      'ERR_NAME_NOT_RESOLVED',
      'https://chat.deepseek.com/',
      true,
    );
    expect(h.sent.at(-1)).toMatchObject({
      active: {
        loading: false,
        error: { code: 'LOAD_FAILED' },
        url: 'https://chat.deepseek.com/',
      },
    });

    view.webContents.emit('did-start-loading');
    view.webContents.emit(
      'did-fail-provisional-load',
      {},
      -6,
      'ERR_FILE_NOT_FOUND',
      'https://chat.deepseek.com/',
      true,
    );
    expect(h.sent.at(-1)).toMatchObject({
      active: { loading: false, error: { code: 'LOAD_FAILED' } },
    });
  });

  it('pushes subframe navigation rejections', async () => {
    const h = track(await setup());
    await h.workspace.openEntry('deepseek');
    const view = h.views[0] as FakeView;
    const before = h.sent.length;

    const event = sessionEvent('http://evil.example.com/x?token=abc', false);
    view.webContents.emit(
      'will-frame-navigate',
      event,
      'http://evil.example.com/x?token=abc',
    );
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(h.sent.length).toBe(before + 1);
    expect(h.sent.at(-1)).toMatchObject({
      lastError: {
        code: 'UNSUPPORTED_SCHEME',
        message: expect.stringContaining('http://evil.example.com'),
      },
      active: { hostname: 'chat.deepseek.com' },
    });
    expect(JSON.stringify(h.sent.at(-1))).not.toContain('token');
  });

  it('re-syncs remote bounds on window resize without changing visibility', async () => {
    const h = track(await setup({ contentSize: { width: 1000, height: 600 } }));
    await h.workspace.openEntry('deepseek');
    const view = h.views[0] as FakeView;
    await h.workspace.setBounds({ x: 0, y: 100, width: 900, height: 500 });

    await h.workspace.handleWindowResize({ width: 1400, height: 900 });
    expect(view.bounds).toEqual({ x: 0, y: 100, width: 900, height: 500 });

    await h.workspace.setVisible(false);
    await h.workspace.handleWindowResize({ width: 500, height: 400 });
    expect(view.bounds).toEqual({ x: 0, y: 100, width: 500, height: 300 });
    expect(view.visible).toBe(false);
  });

  it('keeps the last valid bounds across minimize/restore so the view becomes visible again', async () => {
    const contentSize = { width: 1000, height: 600 };
    const h = track(await setup({ contentSize }));
    await h.workspace.openEntry('deepseek');
    const view = h.views[0] as FakeView;
    await h.workspace.setBounds({ x: 0, y: 100, width: 900, height: 500 });

    contentSize.width = 0;
    contentSize.height = 0;
    await h.workspace.handleWindowResize({ width: 0, height: 0 });
    await h.workspace.setBounds({ x: 0, y: 0, width: 0, height: 0 });
    await h.workspace.setVisible(false);

    contentSize.width = 1000;
    contentSize.height = 600;
    await h.workspace.handleWindowResize({ width: 1000, height: 600 });
    await h.workspace.setVisible(true);

    expect(view.bounds).toEqual({ x: 0, y: 100, width: 900, height: 500 });
    expect(view.visible).toBe(true);
  });

  it('reuses the saved custom entry id when remembering the same hostname twice', async () => {
    const h = track(await setup());
    const first = await h.workspace.openCustom({
      url: 'https://example.com/a',
      remember: true,
    });
    const second = await h.workspace.openCustom({
      url: 'https://example.com/b',
      remember: true,
    });
    expect(first.ok && first.state.active?.entryId).toBe('custom-example.com');
    expect(second.ok && second.state.active?.entryId).toBe(
      'custom-example.com',
    );
  });

  it('keeps settings in sync on getState and clears current active state with a pushed frame', async () => {
    const h = track(await setup());
    const initial = await h.workspace.getState();
    expect(initial.ok && initial.state.active).toBeNull();
    expect(initial.ok && initial.state.entries.map((e) => e.id)).toEqual([
      'deepseek',
      'yuanbao',
    ]);

    await h.workspace.openEntry('deepseek');
    const before = h.sent.length;
    const result = await h.workspace.clearProfile('chat.deepseek.com');
    expect(result).toEqual({ ok: true, hostname: 'chat.deepseek.com' });
    expect(h.sent.length).toBe(before + 1);
    expect(h.sent.at(-1)).toMatchObject({
      active: null,
      lastError: null,
      entries: expect.arrayContaining([
        expect.objectContaining({ id: 'deepseek' }),
      ]),
    });
  });

  it('removes a remembered entry and closes its active view', async () => {
    const h = track(await setup({ contentSize: { width: 1000, height: 600 } }));
    await h.workspace.openCustom({
      url: 'https://chatglm.cn/',
      remember: true,
      label: '智谱清言',
    });
    expect(h.views).toHaveLength(1);
    const state = await h.workspace.getState();
    const entryId = state.ok
      ? (state.state.entries.find((entry) => entry.label === '智谱清言')?.id ??
        '')
      : '';
    expect(entryId).not.toBe('');

    const result = await h.workspace.removeEntry(entryId);
    expect(result).toEqual(
      expect.objectContaining({
        ok: true,
        entries: expect.arrayContaining([
          expect.objectContaining({ id: 'deepseek' }),
        ]),
      }),
    );
    expect(h.parent.removeChildView).toHaveBeenCalledWith(h.views[0]);
    expect(h.sent.at(-1)).toMatchObject({
      active: null,
      entries: expect.arrayContaining([
        expect.objectContaining({ id: 'deepseek' }),
      ]),
    });
    const afterRemoval = await h.workspace.getState();
    expect(
      afterRemoval.ok && afterRemoval.state.entries.map((entry) => entry.id),
    ).toEqual(['deepseek', 'yuanbao']);
  });

  it('keeps visibility controlled only by setVisible when setBounds runs', async () => {
    const h = track(await setup({ contentSize: { width: 1000, height: 600 } }));
    await h.workspace.openEntry('deepseek');
    const view = h.views[0] as FakeView;
    await h.workspace.setBounds({ x: 0, y: 0, width: 400, height: 300 });
    await h.workspace.setVisible(true);
    expect(view.visible).toBe(true);
    await h.workspace.setBounds({ x: 0, y: 0, width: 400, height: 300 });
    expect(view.visible).toBe(true);
    await h.workspace.setVisible(false);
    await h.workspace.setBounds({ x: 0, y: 0, width: 200, height: 200 });
    expect(view.visible).toBe(false);
  });

  it('configures permissions when clearing an unloaded hostname', async () => {
    const h = track(await setup());
    await h.workspace.clearProfile('never-loaded.example.com');
    const session = h.sessionFor('persist:v1:never-loaded.example.com');
    expect(session.setPermissionRequestHandler).toHaveBeenCalledTimes(1);
    expect(session.setPermissionCheckHandler).toHaveBeenCalledTimes(1);
  });

  it('denies window.open and never registers did-create-window', async () => {
    const h = track(await setup());
    await h.workspace.openEntry('deepseek');
    const view = h.views[0] as FakeView;

    expect(view.webContents.windowOpenHandler).toBeTypeOf('function');
    expect(
      view.webContents.windowOpenHandler?.({ url: 'https://evil.example.com' }),
    ).toEqual({
      action: 'deny',
    });
    expect(view.webContents.listeners.has('did-create-window')).toBe(false);
  });

  it('denies permission requests and certificate errors', async () => {
    const h = track(await setup());
    await h.workspace.openEntry('deepseek');
    const session = h.sessionFor('persist:v1:chat.deepseek.com');

    expect(session.setPermissionRequestHandler).toHaveBeenCalledTimes(1);
    const requestHandler = session.setPermissionRequestHandler.mock
      .calls[0]?.[0] as (
      wc: unknown,
      permission: string,
      callback: (granted: boolean) => void,
    ) => void;
    const callback = vi.fn();
    requestHandler({}, 'media', callback);
    requestHandler({}, 'notifications', callback);
    expect(callback).toHaveBeenNthCalledWith(1, false);
    expect(callback).toHaveBeenNthCalledWith(2, false);

    expect(session.setPermissionCheckHandler).toHaveBeenCalledTimes(1);
    const checkHandler = session.setPermissionCheckHandler.mock
      .calls[0]?.[0] as () => boolean;
    expect(checkHandler()).toBe(false);

    const view = h.views[0] as FakeView;
    const certEvent = sessionEvent('https://chat.deepseek.com', true);
    view.webContents.emit(
      'certificate-error',
      certEvent,
      undefined,
      'https://chat.deepseek.com',
      'ERR_CERT',
    );
    expect(certEvent.preventDefault).toHaveBeenCalledTimes(1);

    const state = await h.workspace.getState();
    expect(state.ok && state.state.active?.error).toEqual(
      expect.objectContaining({ code: 'CERTIFICATE_ERROR' }),
    );
  });

  it('clears only the requested hostname profile and leaves other profiles, settings and task files untouched', async () => {
    const h = track(await setup());
    await h.workspace.openEntry('deepseek');
    await h.workspace.openCustom({
      url: 'https://example.com/',
      remember: false,
    });
    const deepseekSession = h.sessionFor('persist:v1:chat.deepseek.com');
    const exampleSession = h.sessionFor('persist:v1:example.com');
    const settingsPath = path.join(h.directory, 'settings.json');
    const settingsBefore = await readFile(settingsPath, 'utf8');
    const taskFilesBefore = await readdir(path.join(h.directory, 'tasks'));

    const result = await h.workspace.clearProfile('EXAMPLE.com.');

    expect(result).toEqual({ ok: true, hostname: 'example.com' });
    expect(exampleSession.clearStorageData).toHaveBeenCalledTimes(1);
    expect(exampleSession.clearCache).toHaveBeenCalledTimes(1);
    expect(exampleSession.flushStorageData).toHaveBeenCalledTimes(1);
    expect(deepseekSession.clearStorageData).not.toHaveBeenCalled();
    expect(deepseekSession.clearCache).not.toHaveBeenCalled();
    expect(deepseekSession.flushStorageData).not.toHaveBeenCalled();
    expect(await readFile(settingsPath, 'utf8')).toBe(settingsBefore);
    expect(await readdir(path.join(h.directory, 'tasks'))).toEqual(
      taskFilesBefore,
    );

    const state = await h.workspace.getState();
    expect(state.ok && state.state.active).toBeNull();
  });

  it('rejects invalid hostnames and makes clearing an unloaded hostname idempotent', async () => {
    const h = track(await setup());

    for (const invalid of [
      '',
      'https://example.com/',
      'user@example.com',
      'bad host',
      'example.com:443',
    ]) {
      await expect(h.workspace.clearProfile(invalid)).resolves.toEqual({
        ok: false,
        code: 'INVALID_HOSTNAME',
        message: expect.any(String),
      });
    }
    for (const session of h.sessions.values()) {
      expect(session.clearStorageData).not.toHaveBeenCalled();
    }

    await expect(
      h.workspace.clearProfile('never-loaded.example.com'),
    ).resolves.toEqual({
      ok: true,
      hostname: 'never-loaded.example.com',
    });
  });

  it('maps profile clearing failures to PROFILE_CLEAR_FAILED without leaking details', async () => {
    const h = track(await setup());
    const session = h.sessionFor('persist:v1:chat.deepseek.com');
    session.clearCache.mockRejectedValueOnce(new Error('disk says secret'));

    const result = await h.workspace.clearProfile('chat.deepseek.com');

    expect(result).toEqual({
      ok: false,
      code: 'PROFILE_CLEAR_FAILED',
      message: expect.any(String),
    });
    expect(JSON.stringify(result)).not.toContain('secret');
  });

  it('clamps bounds, keeps visibility independent from bounds, and ignores calls without an active view', async () => {
    const h = track(await setup({ contentSize: { width: 1000, height: 600 } }));
    await expect(
      h.workspace.setBounds({ x: -5, y: 10, width: 2000, height: 2000 }),
    ).resolves.toEqual({
      ok: true,
    });
    await expect(h.workspace.setVisible(false)).resolves.toEqual({ ok: true });

    await h.workspace.openEntry('deepseek');
    const view = h.views[0] as FakeView;

    await h.workspace.setBounds({ x: -5, y: 10, width: 2000, height: 2000 });
    expect(view.bounds).toEqual({ x: 0, y: 10, width: 1000, height: 590 });

    await h.workspace.setBounds({
      x: 100,
      y: Number.NaN,
      width: -20,
      height: 50,
    });
    expect(view.bounds).toEqual({ x: 100, y: 0, width: 0, height: 50 });

    await h.workspace.setVisible(false);
    expect(view.visible).toBe(false);
    await h.workspace.setBounds({ x: 0, y: 0, width: 300, height: 300 });
    expect(view.visible).toBe(false);
    expect(view.bounds).toEqual({ x: 0, y: 0, width: 300, height: 300 });

    await h.workspace.setVisible(true);
    expect(view.visible).toBe(true);
  });

  it('reuses the view for the same hostname and closes the old view when the hostname changes', async () => {
    const h = track(await setup());
    await h.workspace.openEntry('deepseek');
    await h.workspace.openEntry('deepseek');
    expect(h.views).toHaveLength(1);
    const firstView = h.views[0] as FakeView;
    expect(firstView.webContents.loadURL).toHaveBeenCalledTimes(2);

    await h.workspace.openEntry('yuanbao');
    expect(h.views).toHaveLength(2);
    expect(h.parent.removeChildView).toHaveBeenCalledWith(firstView);
    expect(firstView.webContents.close).toHaveBeenCalledTimes(1);
    expect(firstView.webContents.destroy).not.toHaveBeenCalled();
  });

  it('closeActiveView removes the child view and resets active state', async () => {
    const h = track(await setup());
    await h.workspace.openEntry('deepseek');
    const view = h.views[0] as FakeView;

    h.workspace.closeActiveView();

    expect(h.parent.removeChildView).toHaveBeenCalledWith(view);
    expect(view.webContents.close).toHaveBeenCalledTimes(1);
    const state = await h.workspace.getState();
    expect(state.ok && state.state.active).toBeNull();
  });

  it('injects into the active view writing the clipboard first and clearing only when requested', async () => {
    const h = track(await setup());
    await h.workspace.openEntry('deepseek');
    const view = h.views[0] as FakeView;
    const written: string[] = [];
    const writeClipboard = vi.fn((text: string) => {
      written.push(text);
    });

    const appended = await h.workspace.injectPrompt(
      'PROMPT-1',
      false,
      writeClipboard,
    );
    expect(appended).toEqual({ ok: true });
    expect(written).toEqual(['PROMPT-1']);
    expect(view.webContents.focus).toHaveBeenCalledTimes(1);
    expect(view.webContents.paste).toHaveBeenCalledTimes(1);
    expect(view.webContents.selectAll).not.toHaveBeenCalled();
    expect(view.webContents.delete).not.toHaveBeenCalled();
    const appendOrder = [
      writeClipboard.mock.invocationCallOrder[0],
      view.webContents.focus.mock.invocationCallOrder[0],
      view.webContents.paste.mock.invocationCallOrder[0],
    ];
    expect(appendOrder).toEqual(
      [...appendOrder].sort((a, b) => (a ?? 0) - (b ?? 0)),
    );

    const cleared = await h.workspace.injectPrompt(
      'PROMPT-2',
      true,
      writeClipboard,
    );
    expect(cleared).toEqual({ ok: true });
    expect(written).toEqual(['PROMPT-1', 'PROMPT-2']);
    const clearOrder = [
      writeClipboard.mock.invocationCallOrder[1],
      view.webContents.focus.mock.invocationCallOrder[1],
      view.webContents.selectAll.mock.invocationCallOrder[0],
      view.webContents.delete.mock.invocationCallOrder[0],
      view.webContents.paste.mock.invocationCallOrder[1],
    ];
    expect(clearOrder).toEqual(
      [...clearOrder].sort((a, b) => (a ?? 0) - (b ?? 0)),
    );
  });

  it('returns BROWSER_UNAVAILABLE without clipboard or edit calls when no view is injectable', async () => {
    const h = track(await setup());
    const writeClipboard = vi.fn();
    await expect(
      h.workspace.injectPrompt('PROMPT', false, writeClipboard),
    ).resolves.toMatchObject({ ok: false, code: 'BROWSER_UNAVAILABLE' });
    expect(writeClipboard).not.toHaveBeenCalled();

    await h.workspace.openEntry('deepseek');
    const view = h.views[0] as FakeView;
    view.webContents.isDestroyed.mockReturnValue(true);
    await expect(
      h.workspace.injectPrompt('PROMPT', true, writeClipboard),
    ).resolves.toMatchObject({ ok: false, code: 'BROWSER_UNAVAILABLE' });
    expect(writeClipboard).not.toHaveBeenCalled();
    expect(view.webContents.focus).not.toHaveBeenCalled();
    expect(view.webContents.paste).not.toHaveBeenCalled();

    view.webContents.isDestroyed.mockReturnValue(false);
    const webContents = view.webContents as unknown as Record<string, unknown>;
    const saved = {
      focus: webContents.focus,
      paste: webContents.paste,
      selectAll: webContents.selectAll,
      delete: webContents.delete,
    };
    for (const [method, clear] of [
      ['focus', false],
      ['paste', false],
      ['selectAll', true],
      ['delete', true],
    ] as const) {
      webContents[method] = undefined;
      await expect(
        h.workspace.injectPrompt('PROMPT', clear, writeClipboard),
      ).resolves.toMatchObject({ ok: false, code: 'BROWSER_UNAVAILABLE' });
      webContents[method] = saved[method];
    }
    expect(writeClipboard).not.toHaveBeenCalled();
    expect(view.webContents.focus).not.toHaveBeenCalled();
    expect(view.webContents.paste).not.toHaveBeenCalled();
    expect(view.webContents.selectAll).not.toHaveBeenCalled();
    expect(view.webContents.delete).not.toHaveBeenCalled();

    // Clear-only edit methods are not required for a plain append.
    webContents.selectAll = undefined;
    webContents.delete = undefined;
    await expect(
      h.workspace.injectPrompt('PROMPT', false, writeClipboard),
    ).resolves.toEqual({ ok: true });
    expect(writeClipboard).toHaveBeenCalledWith('PROMPT');
    expect(view.webContents.paste).toHaveBeenCalledTimes(1);
  });

  it('maps clipboard and edit command failures without touching later commands', async () => {
    const h = track(await setup());
    await h.workspace.openEntry('deepseek');
    const view = h.views[0] as FakeView;
    const failingClipboard = vi.fn(() => {
      throw new Error('clipboard secret');
    });

    const clipboardResult = await h.workspace.injectPrompt(
      'PROMPT',
      true,
      failingClipboard,
    );
    expect(clipboardResult).toEqual({
      ok: false,
      code: 'CLIPBOARD_UNAVAILABLE',
      message: expect.any(String),
    });
    expect(JSON.stringify(clipboardResult)).not.toContain('clipboard secret');
    expect(view.webContents.focus).not.toHaveBeenCalled();
    expect(view.webContents.selectAll).not.toHaveBeenCalled();
    expect(view.webContents.delete).not.toHaveBeenCalled();
    expect(view.webContents.paste).not.toHaveBeenCalled();

    const writeClipboard = vi.fn();
    view.webContents.paste.mockImplementationOnce(() => {
      throw new Error('paste secret');
    });
    const editResult = await h.workspace.injectPrompt(
      'PROMPT',
      false,
      writeClipboard,
    );
    expect(writeClipboard).toHaveBeenCalledWith('PROMPT');
    expect(view.webContents.focus).toHaveBeenCalledTimes(1);
    expect(editResult).toEqual({
      ok: false,
      code: 'BROWSER_UNAVAILABLE',
      message: expect.any(String),
    });
    expect(JSON.stringify(editResult)).not.toContain('paste secret');
  });

  it('serializes injection behind clearProfile and does not touch the cleared view', async () => {
    const h = track(await setup());
    await h.workspace.openEntry('deepseek');
    const view = h.views[0] as FakeView;
    const session = h.sessionFor('persist:v1:chat.deepseek.com');
    let releaseClear: () => void = () => undefined;
    session.clearStorageData.mockImplementationOnce(
      () =>
        new Promise<undefined>((resolve) => {
          releaseClear = () => resolve(undefined);
        }),
    );

    const clearing = h.workspace.clearProfile('chat.deepseek.com');
    const writeClipboard = vi.fn();
    const injecting = h.workspace.injectPrompt('LATE', false, writeClipboard);
    await Promise.resolve();
    await Promise.resolve();
    expect(writeClipboard).not.toHaveBeenCalled();
    expect(view.webContents.paste).not.toHaveBeenCalled();

    releaseClear();
    await expect(clearing).resolves.toEqual({
      ok: true,
      hostname: 'chat.deepseek.com',
    });
    await expect(injecting).resolves.toMatchObject({
      ok: false,
      code: 'BROWSER_UNAVAILABLE',
    });
    expect(writeClipboard).not.toHaveBeenCalled();
    expect(view.webContents.focus).not.toHaveBeenCalled();
    expect(view.webContents.paste).not.toHaveBeenCalled();
    expect(view.webContents.close).toHaveBeenCalledTimes(1);
  });

  it('reuses the same partition key after a restart and isolates two hostnames', async () => {
    const h = track(await setup());
    await h.workspace.openEntry('deepseek');
    await h.workspace.openCustom({
      url: 'https://example.com/',
      remember: false,
    });

    expect([...h.sessions.keys()].sort()).toEqual([
      'persist:v1:chat.deepseek.com',
      'persist:v1:example.com',
    ]);

    const restarted = track(
      await setup({ settingsPath: path.join(h.directory, 'settings.json') }),
    );
    const result = await restarted.workspace.openEntry('deepseek');
    expect(result.ok && result.state.active?.partitionKey).toBe(
      'persist:v1:chat.deepseek.com',
    );
    expect(restarted.sessionFor('persist:v1:chat.deepseek.com')).not.toBe(
      h.sessionFor('persist:v1:chat.deepseek.com'),
    );
  });

  it('returns settings error codes and never writes settings when settings are corrupt or future-version', async () => {
    const directory = await mkdtemp(
      path.join(tmpdir(), 'video2knowledge-browser-'),
    );
    directories.push(directory);
    const settingsPath = path.join(directory, 'settings.json');
    const corrupt = '{ broken';
    await writeFile(settingsPath, corrupt, 'utf8');
    const h = track(
      await setup({ settingsPath, taskRoot: path.join(directory, 'tasks') }),
    );

    const state = await h.workspace.getState();
    expect(state).toEqual({
      ok: false,
      code: 'SETTINGS_CORRUPT',
      message: expect.any(String),
    });
    await expect(
      h.workspace.openCustom({ url: 'https://example.com/', remember: true }),
    ).resolves.toEqual({
      ok: false,
      code: 'SETTINGS_CORRUPT',
      message: expect.any(String),
    });
    expect(await readFile(settingsPath, 'utf8')).toBe(corrupt);
    expect(h.views).toHaveLength(0);

    const future = JSON.stringify({
      schemaVersion: 2,
      taskRootPath: 'D:\\future',
    });
    await writeFile(settingsPath, future, 'utf8');
    await expect(h.workspace.getState()).resolves.toMatchObject({
      ok: false,
      code: 'SETTINGS_TOO_NEW',
    });
    await expect(h.workspace.openEntry('deepseek')).resolves.toMatchObject({
      ok: false,
      code: 'SETTINGS_TOO_NEW',
    });
    expect(await readFile(settingsPath, 'utf8')).toBe(future);
  });

  it('updates lastOpened on a successful open', async () => {
    const h = track(await setup());

    await h.workspace.openEntry('yuanbao');

    const raw = JSON.parse(
      await readFile(path.join(h.directory, 'settings.json'), 'utf8'),
    ) as { lastOpened: { entryId: string | null; openedAt: string | null } };
    expect(raw.lastOpened.entryId).toBe('yuanbao');
    expect(raw.lastOpened.openedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('does not touch the cookie API: the workspace never reads or exports cookies', async () => {
    const h = track(await setup());
    await h.workspace.openEntry('deepseek');
    const source = await readFile(
      path.resolve('src/main/browser-workspace.ts'),
      'utf8',
    );
    expect(source).not.toMatch(
      /cookies\.getAllCookies|cookies\.get\b|exportCookies/,
    );
    expect(h.views).toHaveLength(1);
  });
});
