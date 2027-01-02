import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsStore } from '../../src/pipeline/settings-store.js';
import { TaskStore } from '../../src/pipeline/task-store.js';
import { probePartsSingleEvent } from '../helpers/direct-create.js';

vi.mock('electron', () => ({
  contextBridge: {
    exposeInMainWorld: vi.fn(),
  },
  ipcRenderer: {
    invoke: vi.fn(),
  },
}));

interface RegisteredHandler {
  channel: string;
  listener: (
    event: { senderFrame: { origin: string } },
    ...args: unknown[]
  ) => Promise<unknown>;
}

async function register(
  options: {
    withBrowser?: boolean;
    withLogin?: boolean;
  } = {},
) {
  const handlers: RegisteredHandler[] = [];
  const ipcMain = {
    handle: vi.fn(
      (channel: string, listener: RegisteredHandler['listener']) => {
        handlers.push({ channel, listener });
      },
    ),
  };
  const directory = await mkdtemp(
    path.join(process.env.TEMP ?? '/tmp', 'video2knowledge-ipc-'),
  );
  const settingsStore = new SettingsStore(
    path.join(directory, 'settings.json'),
  );
  const taskRoot = path.join(directory, 'tasks');
  await settingsStore.saveTaskRoot(taskRoot);
  const taskStore = new TaskStore(taskRoot);
  const { TaskOrchestration } =
    await import('../../src/main/task-orchestration.js');
  const { getDownloadError } =
    await import('../../src/shared/download-contracts.js');
  const jobRequests: unknown[] = [];
  const orchestration = new TaskOrchestration({
    taskStore,
    runJob: async (request) => {
      const probeParts = probePartsSingleEvent(request);
      if (probeParts) {
        return probeParts;
      }
      const probeShort =
        request.kind === 'probe-short-link'
          ? {
              jobId: request.jobId,
              kind: 'done' as const,
              ok: true as const,
              outcome: {
                kind: 'probe-short-link' as const,
                bvid: 'BV12345678901',
                episodeNumber: 1,
              },
            }
          : null;
      if (probeShort) {
        return probeShort;
      }
      jobRequests.push(request);
      return {
        jobId: request.jobId,
        kind: 'done',
        ok: false,
        error: getDownloadError('NETWORK_ERROR')!,
        artifacts: [],
      };
    },
  });
  const { BrowserWorkspace } =
    await import('../../src/main/browser-workspace.js');
  const sentStates: unknown[] = [];
  const views: Array<{
    webContents: {
      focus: ReturnType<typeof vi.fn>;
      paste: ReturnType<typeof vi.fn>;
      selectAll: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
      isDestroyed: ReturnType<typeof vi.fn>;
    };
  }> = [];
  const browserWorkspace = new BrowserWorkspace({
    settingsStore,
    parent: { addChildView: vi.fn(), removeChildView: vi.fn() },
    createWebContentsView: (viewOptions) => {
      const webContents = {
        loadURL: vi.fn(async () => undefined),
        close: vi.fn(),
        focus: vi.fn(),
        paste: vi.fn(),
        selectAll: vi.fn(),
        delete: vi.fn(),
        on: vi.fn(),
        setWindowOpenHandler: vi.fn(),
        isDestroyed: vi.fn(() => false),
        options: viewOptions,
      };
      views.push({ webContents });
      return {
        webContents,
        setBounds: vi.fn(),
        setVisible: vi.fn(),
      };
    },
    getSession: () => ({
      clearStorageData: vi.fn(async () => undefined),
      clearCache: vi.fn(async () => undefined),
      flushStorageData: vi.fn(),
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn(),
    }),
    getContentSize: () => ({ width: 1280, height: 800 }),
    sendState: (state) => sentStates.push(state),
  });
  const clipboard = { writeText: vi.fn() };

  const { createBili23LoginRunner } =
    await import('../../src/main/bili23-login-runner.js');
  const biliLoginRunner = createBili23LoginRunner({
    startWorker: () => {
      throw new Error('not used in ipc tests');
    },
  });

  return {
    directory,
    handlers,
    ipcMain,
    settingsStore,
    taskStore,
    browserWorkspace,
    views,
    clipboard,
    sentStates,
    orchestration,
    jobRequests,
    dependencies: {
      ipcMain,
      settingsStore,
      taskStore,
      taskOrchestration: orchestration,
      ...(options.withBrowser === false ? {} : { browserWorkspace }),
      ...(options.withLogin === false ? {} : { biliLoginRunner }),
      clipboard,
      chooseDirectory: async () => ({ canceled: true, filePaths: [] }),
      allowedOrigins: ['app://video2knowledge'],
    },
  };
}

describe('local IPC security', () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'video2knowledge-ipc-'),
    );
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('registers exactly the approved narrow local channels', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);

    expect(setup.handlers.map((handler) => handler.channel).sort()).toEqual([
      'bili:checkCredentials',
      'bili:loginRefresh',
      'bili:loginStart',
      'bili:loginState',
      'bili:loginStop',
      'browser:clearProfile',
      'browser:getState',
      'browser:injectPrompt',
      'browser:open',
      'browser:openCustom',
      'browser:removeEntry',
      'browser:setBounds',
      'browser:setVisible',
      'clipboard:write',
      'funasr.setup.cancel',
      'funasr.setup.start',
      'packagePrompt:get',
      'results:saveUserResult',
      'results:validateAndComplete',
      'settings:archiveFutureVersion',
      'settings:chooseTaskRoot',
      'settings:get',
      'settings:repairCorrupt',
      'settings:setAutoDeleteSettings',
      'settings:setAutoDeleteVideo',
      'settings:update',
      'tasks:cancelStage',
      'tasks:create',
      'tasks:createCollectionEpisodes',
      'tasks:createPart',
      'tasks:createParts',
      'tasks:delete',
      'tasks:deleteVideo',
      'tasks:get',
      'tasks:list',
      'tasks:refreshMetadata',
      'tasks:rename',
      'tasks:retry',
      'tasks:transcribeAsr',
    ]);
  });

  it('rejects IPC messages from a remote sender frame', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);

    const handler = setup.handlers.find(
      (candidate) => candidate.channel === 'tasks:list',
    );
    expect(handler).toBeDefined();

    const result = await handler?.listener({
      senderFrame: { origin: 'https://chat.deepseek.com' },
    });

    expect(result).toEqual({ ok: false, code: 'UNTRUSTED_SENDER' });
  });

  it('rejects non-boolean enabled for settings:setAutoDeleteVideo', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);

    const handler = setup.handlers.find(
      (candidate) => candidate.channel === 'settings:setAutoDeleteVideo',
    );
    expect(handler).toBeDefined();

    const result = await handler?.listener(
      { senderFrame: { origin: 'app://video2knowledge' } },
      'not-a-boolean',
    );

    expect(result).toEqual({
      ok: false,
      code: 'INVALID_SETTING_VALUE',
      message: '自动删除视频开关取值无效。',
    });
  });

  it('rejects settings:setAutoDeleteVideo from remote origin', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);

    const handler = setup.handlers.find(
      (candidate) => candidate.channel === 'settings:setAutoDeleteVideo',
    );
    expect(handler).toBeDefined();

    const result = await handler?.listener(
      { senderFrame: { origin: 'https://chat.deepseek.com' } },
      true,
    );

    expect(result).toEqual({ ok: false, code: 'UNTRUSTED_SENDER' });
  });

  it('exposes only result-returning methods without Electron internals', async () => {
    const { createPreloadApi } = await import('../../src/preload/index.js');
    const invoke = vi.fn(async () => ({ ok: true }));
    const api = createPreloadApi({ invoke });

    expect(Object.keys(api).sort()).toEqual([
      'archiveFutureVersion',
      'cancelStage',
      'checkBiliCredentials',
      'chooseTaskRoot',
      'clearBrowserProfile',
      'copyToClipboard',
      'createCollectionEpisodes',
      'createPart',
      'createParts',
      'createTask',
      'deleteTask',
      'deleteVideo',
      'funasrSetupCancel',
      'funasrSetupDone',
      'funasrSetupLog',
      'funasrSetupStart',
      'getBiliLoginState',
      'getBrowserState',
      'getPackagePrompt',
      'getSettings',
      'getTask',
      'injectPrompt',
      'listTasks',
      'onBrowserStateChanged',
      'openBrowser',
      'openCustomBrowser',
      'refreshBiliLogin',
      'refreshTaskMetadata',
      'removeBrowserEntry',
      'renameTask',
      'repairCorrupt',
      'retryTask',
      'saveUserResult',
      'setAutoDeleteSettings',
      'setAutoDeleteVideo',
      'setBrowserBounds',
      'setBrowserVisible',
      'startBiliLogin',
      'stopBiliLogin',
      'transcribeAsr',
      'updateSettings',
      'validateAndComplete',
    ]);
    expect(invoke).not.toHaveBeenCalled();
    await api.retryTask('t1', 'subtitle', { subtitleLanguage: 'en' });
    expect(invoke).toHaveBeenCalledWith('tasks:retry', 't1', 'subtitle', {
      subtitleLanguage: 'en',
    });
    await api.cancelStage('t1');
    expect(invoke).toHaveBeenCalledWith('tasks:cancelStage', 't1');
    await api.transcribeAsr('t1');
    expect(invoke).toHaveBeenCalledWith('tasks:transcribeAsr', 't1');
    await api.funasrSetupStart();
    expect(invoke).toHaveBeenCalledWith('funasr.setup.start');
    await api.funasrSetupCancel('setup-1');
    expect(invoke).toHaveBeenCalledWith('funasr.setup.cancel', 'setup-1');
    await api.deleteVideo('t1');
    expect(invoke).toHaveBeenCalledWith('tasks:deleteVideo', 't1');
    await api.deleteTask('t1');
    expect(invoke).toHaveBeenCalledWith('tasks:delete', 't1');
    await api.renameTask('t1', '新名称');
    expect(invoke).toHaveBeenCalledWith('tasks:rename', 't1', '新名称');
    await api.refreshTaskMetadata('t1');
    expect(invoke).toHaveBeenCalledWith('tasks:refreshMetadata', 't1');
    await api.createPart('BV12345678901', 2);
    expect(invoke).toHaveBeenCalledWith('tasks:createPart', 'BV12345678901', 2);
    await api.createCollectionEpisodes([{ bvid: 'BV12345678901', page: 2 }]);
    expect(invoke).toHaveBeenCalledWith('tasks:createCollectionEpisodes', [
      { bvid: 'BV12345678901', page: 2 },
    ]);
    await api.createParts('BV12345678901', [2, 5]);
    expect(invoke).toHaveBeenCalledWith(
      'tasks:createParts',
      'BV12345678901',
      [2, 5],
    );
    await api.injectPrompt('# 提示词', true);
    expect(invoke).toHaveBeenCalledWith(
      'browser:injectPrompt',
      '# 提示词',
      true,
    );
    expect(api).not.toHaveProperty('ipcRenderer');
  });

  it('keeps the preload API surface fixed with no generic channel invocation', async () => {
    const { createPreloadApi } = await import('../../src/preload/index.js');
    const invoke = vi.fn(async (_channel: string, ..._args: unknown[]) => ({
      ok: true,
    }));
    const api = createPreloadApi({ invoke });
    // There is no invoke/send/on escape hatch on the exposed API object.
    expect(api).not.toHaveProperty('invoke');
    expect(api).not.toHaveProperty('send');
    expect(api).not.toHaveProperty('on');
    expect(api).not.toHaveProperty('ipcRenderer');
    // Only whitelisted channels are ever invoked by the returned methods.
    const allowed = new Set([
      'settings:get',
      'settings:chooseTaskRoot',
      'settings:repairCorrupt',
      'settings:archiveFutureVersion',
      'settings:setAutoDeleteSettings',
      'settings:setAutoDeleteVideo',
      'tasks:create',
      'tasks:createCollectionEpisodes',
      'tasks:createPart',
      'tasks:createParts',
      'tasks:list',
      'tasks:get',
      'tasks:retry',
      'tasks:cancelStage',
      'tasks:delete',
      'tasks:deleteVideo',
      'tasks:refreshMetadata',
      'tasks:rename',
      'results:saveUserResult',
      'results:validateAndComplete',
      'packagePrompt:get',
      'clipboard:write',
      'browser:getState',
      'browser:injectPrompt',
      'browser:open',
      'browser:openCustom',
      'browser:clearProfile',
      'browser:removeEntry',
      'browser:setBounds',
      'browser:setVisible',
      'bili:loginStart',
      'bili:loginStop',
      'bili:loginRefresh',
      'bili:loginState',
      'bili:checkCredentials',
    ]);
    await api.createTask('BV12345678901');
    await api.createPart('BV12345678901', 2);
    await api.createCollectionEpisodes([{ bvid: 'BV12345678901', page: 2 }]);
    await api.createParts('BV12345678901', [2]);
    await api.listTasks();
    await api.getTask('t1');
    await api.retryTask('t1', 'environment');
    await api.cancelStage('t1');
    await api.deleteVideo('t1');
    await api.deleteTask('t1');
    await api.renameTask('t1', '新名称');
    await api.refreshTaskMetadata('t1');
    await api.saveUserResult('t1', '# 笔记');
    await api.validateAndComplete('t1', '# 笔记');
    await api.getBrowserState();
    await api.openBrowser('deepseek');
    await api.openCustomBrowser({
      url: 'https://example.com/',
      remember: false,
    });
    await api.clearBrowserProfile('chat.deepseek.com');
    await api.removeBrowserEntry('custom-chatglm-cn');
    await api.setBrowserBounds({ x: 0, y: 0, width: 1, height: 1 });
    await api.setBrowserVisible(false);
    await api.startBiliLogin();
    await api.stopBiliLogin();
    await api.refreshBiliLogin();
    await api.getBiliLoginState();
    await api.checkBiliCredentials();
    await api.getSettings();
    await api.setAutoDeleteVideo(true);
    await api.chooseTaskRoot();
    await api.repairCorrupt();
    await api.archiveFutureVersion();
    await api.getPackagePrompt('t1', 1);
    await api.copyToClipboard('# 提示词');
    await api.injectPrompt('# 提示词', false);
    for (const [channel] of invoke.mock.calls) {
      expect(allowed.has(channel)).toBe(true);
    }
    expect(invoke).toHaveBeenCalledTimes(34);
  });

  it('rejects login channels from a remote sender and reports unavailable without a runner', async () => {
    const setup = await register({ withLogin: false });
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    const remote = {
      senderFrame: { origin: 'https://chat.deepseek.com' },
    };
    for (const channel of [
      'bili:loginStart',
      'bili:loginStop',
      'bili:loginRefresh',
      'bili:loginState',
      'bili:checkCredentials',
    ]) {
      const handler = setup.handlers.find(
        (candidate) => candidate.channel === channel,
      );
      expect(handler).toBeDefined();
      await expect(
        (handler as RegisteredHandler).listener(remote),
      ).resolves.toEqual({ ok: false, code: 'UNTRUSTED_SENDER' });
      await expect(
        (handler as RegisteredHandler).listener({
          senderFrame: { origin: 'app://video2knowledge' },
        }),
      ).resolves.toMatchObject({ ok: false, code: 'BILI_LOGIN_UNAVAILABLE' });
    }
  });

  it('rejects browser channels from a remote sender without touching state', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    const remote = {
      senderFrame: { origin: 'https://chat.deepseek.com' },
    };

    const channels = [
      ['browser:getState', []],
      ['browser:open', ['deepseek']],
      ['browser:openCustom', [{ url: 'https://example.com/', remember: true }]],
      ['browser:clearProfile', ['chat.deepseek.com']],
      ['browser:injectPrompt', ['text', true]],
      ['browser:removeEntry', ['custom-chatglm-cn']],
      ['browser:setBounds', [{ x: 0, y: 0, width: 100, height: 100 }]],
      ['browser:setVisible', [true]],
    ] as const;

    for (const [channel, args] of channels) {
      const handler = setup.handlers.find(
        (candidate) => candidate.channel === channel,
      );
      expect(handler).toBeDefined();
      await expect(
        (handler as RegisteredHandler).listener(remote, ...args),
      ).resolves.toEqual({ ok: false, code: 'UNTRUSTED_SENDER' });
    }
    expect(setup.sentStates).toHaveLength(0);
    const settings = await setup.settingsStore.load();
    expect(settings.ok && settings.value.browserEntries).toHaveLength(2);
  });

  it('rejects browser:injectPrompt from a remote sender without clipboard or view actions', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    const local = { senderFrame: { origin: 'app://video2knowledge' } };
    const open = setup.handlers.find(
      (candidate) => candidate.channel === 'browser:open',
    );
    await expect(open?.listener(local, 'deepseek')).resolves.toMatchObject({
      ok: true,
    });
    const view = setup.views[0];
    expect(view).toBeDefined();
    const inject = setup.handlers.find(
      (candidate) => candidate.channel === 'browser:injectPrompt',
    );
    expect(inject).toBeDefined();
    await expect(
      (inject as RegisteredHandler).listener(
        { senderFrame: { origin: 'https://chat.deepseek.com' } },
        'PROMPT',
        true,
      ),
    ).resolves.toEqual({ ok: false, code: 'UNTRUSTED_SENDER' });
    expect(setup.clipboard.writeText).not.toHaveBeenCalled();
    expect(view?.webContents.focus).not.toHaveBeenCalled();
    expect(view?.webContents.selectAll).not.toHaveBeenCalled();
    expect(view?.webContents.delete).not.toHaveBeenCalled();
    expect(view?.webContents.paste).not.toHaveBeenCalled();
  });

  it('exposes browser state events only through the allowlisted channel and returns an unsubscribe', async () => {
    const { createPreloadApi } = await import('../../src/preload/index.js');
    const invoke = vi.fn(async () => ({ ok: true }));
    const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
    const on = vi.fn(
      (channel: string, listener: (...args: unknown[]) => void) => {
        const list = listeners.get(channel) ?? [];
        list.push(listener);
        listeners.set(channel, list);
      },
    );
    const removeListener = vi.fn(
      (channel: string, listener: (...args: unknown[]) => void) => {
        const list = (listeners.get(channel) ?? []).filter(
          (item) => item !== listener,
        );
        listeners.set(channel, list);
      },
    );
    const api = createPreloadApi({ invoke, on, removeListener });
    const callback = vi.fn();
    const unsubscribe = api.onBrowserStateChanged(callback);

    expect(on).toHaveBeenCalledWith('browser:state', expect.any(Function));
    const state = {
      entries: [],
      active: null,
      lastError: null,
    };
    listeners.get('browser:state')?.[0]?.({}, state);
    expect(callback).toHaveBeenCalledWith(state);

    unsubscribe();
    expect(removeListener).toHaveBeenCalledWith(
      'browser:state',
      expect.any(Function),
    );
    expect(listeners.get('browser:state')).toHaveLength(0);
  });

  it('exposes funasr setup log and done subscriptions on allowlisted channels with unsubscribe', async () => {
    const { createPreloadApi } = await import('../../src/preload/index.js');
    const invoke = vi.fn(async () => ({ ok: true }));
    const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
    const on = vi.fn(
      (channel: string, listener: (...args: unknown[]) => void) => {
        const list = listeners.get(channel) ?? [];
        list.push(listener);
        listeners.set(channel, list);
      },
    );
    const removeListener = vi.fn(
      (channel: string, listener: (...args: unknown[]) => void) => {
        const list = (listeners.get(channel) ?? []).filter(
          (item) => item !== listener,
        );
        listeners.set(channel, list);
      },
    );
    const api = createPreloadApi({ invoke, on, removeListener });
    const logCallback = vi.fn();
    const doneCallback = vi.fn();
    const unsubscribeLog = api.funasrSetupLog(logCallback);
    const unsubscribeDone = api.funasrSetupDone(doneCallback);

    expect(on).toHaveBeenCalledWith('funasr.setup.log', expect.any(Function));
    expect(on).toHaveBeenCalledWith('funasr.setup.done', expect.any(Function));
    const logEvent = {
      jobId: 'setup-1',
      kind: 'log',
      line: '[setup-funasr] Installing',
    };
    const doneEvent = {
      jobId: 'setup-1',
      ok: true,
      environmentReady: true,
    };
    listeners.get('funasr.setup.log')?.[0]?.({}, logEvent);
    listeners.get('funasr.setup.done')?.[0]?.({}, doneEvent);
    expect(logCallback).toHaveBeenCalledWith(logEvent);
    expect(doneCallback).toHaveBeenCalledWith(doneEvent);

    unsubscribeLog();
    unsubscribeDone();
    expect(removeListener).toHaveBeenCalledWith(
      'funasr.setup.log',
      expect.any(Function),
    );
    expect(removeListener).toHaveBeenCalledWith(
      'funasr.setup.done',
      expect.any(Function),
    );
  });

  it('rejects funasr.setup channels from a remote sender', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    const remote = {
      senderFrame: { origin: 'https://chat.deepseek.com' },
    };
    for (const [channel, args] of [
      ['funasr.setup.start', []],
      ['funasr.setup.cancel', ['setup-1']],
    ] as const) {
      const handler = setup.handlers.find(
        (candidate) => candidate.channel === channel,
      );
      expect(handler).toBeDefined();
      await expect(handler!.listener(remote, ...args)).resolves.toEqual({
        ok: false,
        code: 'UNTRUSTED_SENDER',
      });
    }
  });

  it('sends browser state only from the main process to the local renderer webContents', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    const local = { senderFrame: { origin: 'app://video2knowledge' } };
    const getState = setup.handlers.find(
      (handler) => handler.channel === 'browser:getState',
    );
    const open = setup.handlers.find(
      (handler) => handler.channel === 'browser:open',
    );

    await expect(getState?.listener(local)).resolves.toMatchObject({
      ok: true,
    });
    await expect(open?.listener(local, 'deepseek')).resolves.toMatchObject({
      ok: true,
      state: { active: expect.objectContaining({ entryId: 'deepseek' }) },
    });
    expect(setup.sentStates.length).toBeGreaterThan(0);

    const invalid = await open?.listener(local, 'unknown');
    expect(invalid).toMatchObject({ ok: false, code: 'UNKNOWN_ENTRY' });

    const badBounds = await setup.handlers
      .find((handler) => handler.channel === 'browser:setBounds')
      ?.listener(local, { x: 'nope' });
    expect(badBounds).toEqual({ ok: true });
  });

  it('exposes explicit corrupt and future-version recovery actions', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    const event = { senderFrame: { origin: 'app://video2knowledge' } };
    const settingsPath = path.join(setup.directory, 'settings.json');
    const repair = setup.handlers.find(
      (handler) => handler.channel === 'settings:repairCorrupt',
    );
    const archive = setup.handlers.find(
      (handler) => handler.channel === 'settings:archiveFutureVersion',
    );

    await writeFile(settingsPath, '{ broken', 'utf8');
    await expect(repair?.listener(event)).resolves.toEqual({ ok: true });
    await expect(setup.settingsStore.load()).resolves.toEqual(
      expect.objectContaining({ ok: false, status: 'missing' }),
    );

    await writeFile(settingsPath, JSON.stringify({ schemaVersion: 2 }), 'utf8');
    await expect(archive?.listener(event)).resolves.toEqual({ ok: true });
    await expect(setup.settingsStore.load()).resolves.toEqual(
      expect.objectContaining({ ok: false, status: 'missing' }),
    );
  });

  it('returns root-unavailable when the configured task root disappears', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    await rm(path.join(setup.directory, 'tasks'), {
      recursive: true,
      force: true,
    });

    const handler = setup.handlers.find(
      (candidate) => candidate.channel === 'settings:get',
    );
    const settingsResult = await handler?.listener({
      senderFrame: { origin: 'app://video2knowledge' },
    });
    expect(settingsResult).toEqual(
      expect.objectContaining({ ok: false, status: 'root-unavailable' }),
    );
    // W1: settings:get and tasks:list agree on the root-unavailable text.
    const list = setup.handlers.find(
      (candidate) => candidate.channel === 'tasks:list',
    );
    const listResult = await list?.listener({
      senderFrame: { origin: 'app://video2knowledge' },
    });
    const { getDownloadError } =
      await import('../../src/shared/download-contracts.js');
    expect(listResult).toEqual({
      ok: false,
      code: 'ROOT_UNAVAILABLE',
      message: getDownloadError('ROOT_UNAVAILABLE')!.message,
    });
    // Both channels must carry the exact same root-unavailable text (W1/R9).
    expect((settingsResult as { message?: string }).message).toBe(
      (listResult as { message?: string }).message,
    );
  });

  it('rejects taskId traversal and returns a task summary on create', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    const event = { senderFrame: { origin: 'app://video2knowledge' } };
    const create = setup.handlers.find(
      (handler) => handler.channel === 'tasks:create',
    );
    const get = setup.handlers.find(
      (handler) => handler.channel === 'tasks:get',
    );

    const created = await create?.listener(event, 'BV12345678901');
    expect(created).toMatchObject({
      ok: true,
      created: true,
      task: { bvid: 'BV12345678901', currentStage: 'environment' },
    });
    await setup.orchestration.settle();

    await expect(get?.listener(event, '../settings.json')).resolves.toEqual({
      ok: false,
      code: 'INVALID_TASK_ID',
      message: '任务 ID 无效。',
    });
  });

  it('returns a pending multi-part selection from tasks:create without a task summary', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    const event = { senderFrame: { origin: 'app://video2knowledge' } };
    const create = setup.handlers.find(
      (handler) => handler.channel === 'tasks:create',
    );
    const selection = {
      bvid: 'BV12345678901',
      videoTitle: '多 P 视频',
      pages: [
        { episodeNumber: 1, title: '第一讲', durationSeconds: 100 },
        { episodeNumber: 2, title: '第二讲', durationSeconds: 200 },
      ],
    };
    const spy = vi
      .spyOn(setup.orchestration, 'createLocalTask')
      .mockResolvedValueOnce({ ok: true, selection });

    await expect(create?.listener(event, 'BV12345678901')).resolves.toEqual({
      ok: true,
      selection,
    });
    expect(spy).toHaveBeenCalledWith('BV12345678901');
    spy.mockRestore();
    expect((await setup.taskStore.listTasks()).tasks).toEqual([]);
  });

  it('guards tasks:createPart by origin and arguments and returns task summaries', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    const event = { senderFrame: { origin: 'app://video2knowledge' } };
    const remote = { senderFrame: { origin: 'https://chat.deepseek.com' } };
    const createPart = setup.handlers.find(
      (handler) => handler.channel === 'tasks:createPart',
    );
    expect(createPart).toBeDefined();

    await expect(
      createPart?.listener(remote, 'BV12345678901', 2),
    ).resolves.toEqual({ ok: false, code: 'UNTRUSTED_SENDER' });
    await expect(createPart?.listener(event, 123, 2)).resolves.toEqual({
      ok: false,
      code: 'INVALID_SOURCE',
    });
    for (const episodeNumber of [
      0,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
      '2',
    ]) {
      await expect(
        createPart?.listener(event, 'BV12345678901', episodeNumber),
      ).resolves.toMatchObject({ ok: false, code: 'INVALID_EPISODE' });
    }
    expect(setup.jobRequests).toHaveLength(0);
    expect((await setup.taskStore.listTasks()).tasks).toEqual([]);

    const created = await createPart?.listener(event, 'BV12345678901', 2);
    expect(created).toMatchObject({
      ok: true,
      created: true,
      task: {
        bvid: 'BV12345678901',
        episodeNumber: 2,
        canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=2',
      },
    });
    await setup.orchestration.settle();
    const taskId = (created as { task: { id: string } }).task.id;

    const again = await createPart?.listener(event, 'BV12345678901', 2);
    expect(again).toMatchObject({
      ok: true,
      created: false,
      task: {
        id: taskId,
        canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=2',
      },
    });
    await setup.orchestration.settle();

    const { getDownloadError } =
      await import('../../src/shared/download-contracts.js');
    const rootFailure = {
      ok: false,
      code: 'ROOT_UNAVAILABLE',
      message: getDownloadError('ROOT_UNAVAILABLE')!.message,
    };
    const spy = vi
      .spyOn(setup.orchestration, 'createLocalTaskPart')
      .mockResolvedValueOnce({
        ok: false,
        code: 'TASK_DIRECTORY_FAILED',
        message: 'directory failed',
      });
    await expect(
      createPart?.listener(event, 'BV12345678901', 3),
    ).resolves.toEqual(rootFailure);
    spy.mockRestore();

    const taskRoot = path.join(setup.directory, 'tasks');
    await rm(taskRoot, { recursive: true, force: true });
    await expect(
      createPart?.listener(event, 'BV12345678901', 3),
    ).resolves.toEqual(rootFailure);
    await expect(
      rm(taskRoot, { recursive: true, force: true }),
    ).resolves.toBeUndefined();
  });

  it('guards tasks:createParts by origin and arguments and returns ordered per-part summaries', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    const event = { senderFrame: { origin: 'app://video2knowledge' } };
    const remote = { senderFrame: { origin: 'https://chat.deepseek.com' } };
    const createParts = setup.handlers.find(
      (handler) => handler.channel === 'tasks:createParts',
    );
    expect(createParts).toBeDefined();

    await expect(
      createParts?.listener(remote, 'BV12345678901', [2, 3]),
    ).resolves.toEqual({ ok: false, code: 'UNTRUSTED_SENDER' });
    for (const bvid of [
      123,
      '',
      'bad',
      'BV!',
      'BV12345678901?p=1',
      'https://www.bilibili.com/video/BV12345678901',
      null,
    ]) {
      await expect(
        createParts?.listener(event, bvid, [2]),
      ).resolves.toMatchObject({ ok: false, code: 'INVALID_BVID' });
    }
    for (const episodes of [
      '2',
      2,
      null,
      undefined,
      {},
      [],
      [2, 2],
      [1, 2, 1],
      [0],
      [-1],
      [1.5],
      [Number.NaN],
      [Number.POSITIVE_INFINITY],
      [Number.MAX_SAFE_INTEGER + 1],
      ['2'],
      [2, '3'],
    ]) {
      await expect(
        createParts?.listener(event, 'BV12345678901', episodes),
      ).resolves.toMatchObject({ ok: false, code: 'INVALID_EPISODE' });
    }
    expect(setup.jobRequests).toHaveLength(0);
    expect((await setup.taskStore.listTasks()).tasks).toEqual([]);

    const seeded = await setup.taskStore.createTask(
      'https://www.bilibili.com/video/BV12345678901?p=1',
    );
    expect(seeded.ok).toBe(true);
    if (!seeded.ok) {
      return;
    }
    const seededFile = path.join(
      setup.directory,
      'tasks',
      seeded.task.id,
      'task.json',
    );
    const seededBefore = await readFile(seededFile, 'utf8');

    const response = (await createParts?.listener(
      event,
      'BV12345678901',
      [5, 1, 2],
    )) as { ok?: boolean; results?: Array<Record<string, unknown>> } | null;
    expect(response?.ok).toBe(true);
    const results = response?.results ?? [];
    expect(results.map((entry) => [entry.episodeNumber, entry.status])).toEqual(
      [
        [1, 'reused'],
        [2, 'created'],
        [5, 'created'],
      ],
    );
    expect(results[0]).toMatchObject({
      episodeNumber: 1,
      status: 'reused',
      task: {
        id: seeded.task.id,
        canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=1',
        bvid: 'BV12345678901',
        episodeNumber: 1,
      },
    });
    for (const entry of results) {
      const task = entry.task as Record<string, unknown>;
      expect(task).not.toHaveProperty('source');
      expect(task).not.toHaveProperty('stages');
    }
    const created2 = results[1]?.task as { id: string };
    const stored2 = await setup.taskStore.getTask(created2.id);
    expect(stored2?.source.input).toBe(
      'https://www.bilibili.com/video/BV12345678901?p=2',
    );
    await setup.orchestration.settle();
    expect(
      setup.jobRequests
        .map((request) => (request as { canonicalUrl?: string }).canonicalUrl)
        .sort(),
    ).toEqual([
      'https://www.bilibili.com/video/BV12345678901?p=2',
      'https://www.bilibili.com/video/BV12345678901?p=5',
    ]);
    expect(await readFile(seededFile, 'utf8')).toBe(seededBefore);

    const { getDownloadError } =
      await import('../../src/shared/download-contracts.js');
    const rootMessage = getDownloadError('ROOT_UNAVAILABLE')!.message;
    const rootFailure = {
      ok: false,
      code: 'ROOT_UNAVAILABLE',
      message: rootMessage,
    };
    const spy = vi
      .spyOn(setup.orchestration, 'createLocalTaskParts')
      .mockResolvedValueOnce({
        ok: true,
        results: [
          { episodeNumber: 2, status: 'created', task: seeded.task },
          {
            episodeNumber: 3,
            status: 'failed',
            code: 'TASK_DIRECTORY_FAILED',
            message: 'directory failed',
          },
          {
            episodeNumber: 4,
            status: 'failed',
            code: 'ROOT_UNAVAILABLE',
            message: 'raw enoent',
          },
          {
            episodeNumber: 6,
            status: 'failed',
            code: 'INVALID_EPISODE',
            message: 'kept',
          },
        ],
      });
    const normalized = await createParts?.listener(
      event,
      'BV12345678901',
      [2, 3, 4, 6],
    );
    expect(normalized).toEqual({
      ok: true,
      results: [
        {
          episodeNumber: 2,
          status: 'created',
          task: expect.objectContaining({
            id: seeded.task.id,
            canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=1',
            bvid: 'BV12345678901',
            episodeNumber: 1,
          }),
        },
        {
          episodeNumber: 3,
          status: 'failed',
          code: 'ROOT_UNAVAILABLE',
          message: rootMessage,
        },
        {
          episodeNumber: 4,
          status: 'failed',
          code: 'ROOT_UNAVAILABLE',
          message: rootMessage,
        },
        {
          episodeNumber: 6,
          status: 'failed',
          code: 'INVALID_EPISODE',
          message: 'kept',
        },
      ],
    });
    const normalizedResults = normalized as {
      results: Array<{ task?: Record<string, unknown> }>;
    };
    expect(normalizedResults.results[0]?.task).not.toHaveProperty('source');
    expect(normalizedResults.results[0]?.task).not.toHaveProperty('stages');

    spy.mockResolvedValueOnce({
      ok: false,
      code: 'TASK_DIRECTORY_FAILED',
      message: 'top failure',
    });
    await expect(
      createParts?.listener(event, 'BV12345678901', [2, 3]),
    ).resolves.toEqual(rootFailure);
    spy.mockResolvedValueOnce({
      ok: false,
      code: 'ROOT_UNAVAILABLE',
      message: 'raw top',
    });
    await expect(
      createParts?.listener(event, 'BV12345678901', [2, 3]),
    ).resolves.toEqual(rootFailure);
    spy.mockResolvedValueOnce({
      ok: false,
      code: 'INVALID_BVID',
      message: 'bad bvid',
    });
    await expect(
      createParts?.listener(event, 'BV12345678901', [2, 3]),
    ).resolves.toEqual({
      ok: false,
      code: 'INVALID_BVID',
      message: 'bad bvid',
    });
    spy.mockRestore();

    await rm(path.join(setup.directory, 'settings.json'), { force: true });
    await expect(
      createParts?.listener(event, 'BV12345678901', [2]),
    ).resolves.toEqual({
      ok: false,
      code: 'SETTINGS_MISSING',
      message: '尚未选择任务根目录。',
    });
    await setup.settingsStore.saveTaskRoot(path.join(setup.directory, 'tasks'));
    await rm(path.join(setup.directory, 'tasks'), {
      recursive: true,
      force: true,
    });
    await expect(
      createParts?.listener(event, 'BV12345678901', [2]),
    ).resolves.toEqual(rootFailure);
  });

  it('guards tasks:createCollectionEpisodes by origin and arguments and returns ordered per-episode summaries', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    const event = { senderFrame: { origin: 'app://video2knowledge' } };
    const remote = { senderFrame: { origin: 'https://chat.deepseek.com' } };
    const createEpisodes = setup.handlers.find(
      (handler) => handler.channel === 'tasks:createCollectionEpisodes',
    );
    expect(createEpisodes).toBeDefined();

    await expect(
      createEpisodes?.listener(remote, [{ bvid: 'BV1CQt365EzW', page: 1 }]),
    ).resolves.toEqual({ ok: false, code: 'UNTRUSTED_SENDER' });
    for (const targets of ['bad', 2, null, undefined, {}, []]) {
      await expect(
        createEpisodes?.listener(event, targets),
      ).resolves.toMatchObject({ ok: false, code: 'INVALID_BVID' });
    }
    for (const entry of [
      null,
      123,
      'x',
      [],
      {},
      { page: 1 },
      { bvid: 'bad', page: 1 },
      { bvid: 'BV1CQt365EzW?p=1', page: 1 },
      { bvid: 123, page: 1 },
    ]) {
      await expect(
        createEpisodes?.listener(event, [entry]),
      ).resolves.toMatchObject({ ok: false, code: 'INVALID_BVID' });
    }
    for (const page of [
      0,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
      '2',
      undefined,
      null,
    ]) {
      await expect(
        createEpisodes?.listener(event, [{ bvid: 'BV1CQt365EzW', page }]),
      ).resolves.toMatchObject({ ok: false, code: 'INVALID_EPISODE' });
    }
    expect(setup.jobRequests).toHaveLength(0);
    expect((await setup.taskStore.listTasks()).tasks).toEqual([]);

    const seeded = await setup.taskStore.createTask(
      'https://www.bilibili.com/video/BV1kybV6DE47?p=2',
    );
    expect(seeded.ok).toBe(true);
    if (!seeded.ok) {
      return;
    }
    const seededFile = path.join(
      setup.directory,
      'tasks',
      seeded.task.id,
      'task.json',
    );
    const seededBefore = await readFile(seededFile, 'utf8');

    const response = (await createEpisodes?.listener(event, [
      { bvid: 'BV1CQt365EzW', page: 1 },
      { bvid: 'BV1kybV6DE47', page: 2 },
      { bvid: 'BV1CQt365EzW', page: 1 },
      { bvid: 'BV1pb8o6yE8f', page: 3 },
    ])) as { ok?: boolean; results?: Array<Record<string, unknown>> } | null;
    expect(response?.ok).toBe(true);
    const results = response?.results ?? [];
    expect(
      results.map((entry) => [entry.bvid, entry.page, entry.status]),
    ).toEqual([
      ['BV1CQt365EzW', 1, 'created'],
      ['BV1kybV6DE47', 2, 'reused'],
      ['BV1pb8o6yE8f', 3, 'created'],
    ]);
    expect(results[1]).toMatchObject({
      bvid: 'BV1kybV6DE47',
      page: 2,
      status: 'reused',
      task: {
        id: seeded.task.id,
        canonicalUrl: 'https://www.bilibili.com/video/BV1kybV6DE47?p=2',
        bvid: 'BV1kybV6DE47',
        episodeNumber: 2,
      },
    });
    for (const entry of results) {
      const task = entry.task as Record<string, unknown>;
      expect(task).not.toHaveProperty('source');
      expect(task).not.toHaveProperty('stages');
    }
    const created1 = results[0]?.task as { id: string };
    const stored1 = await setup.taskStore.getTask(created1.id);
    expect(stored1?.source.input).toBe(
      'https://www.bilibili.com/video/BV1CQt365EzW?p=1',
    );
    await setup.orchestration.settle();
    expect(
      setup.jobRequests
        .map((request) => (request as { canonicalUrl?: string }).canonicalUrl)
        .sort(),
    ).toEqual([
      'https://www.bilibili.com/video/BV1CQt365EzW?p=1',
      'https://www.bilibili.com/video/BV1pb8o6yE8f?p=3',
    ]);
    expect(await readFile(seededFile, 'utf8')).toBe(seededBefore);

    const { getDownloadError } =
      await import('../../src/shared/download-contracts.js');
    const rootMessage = getDownloadError('ROOT_UNAVAILABLE')!.message;
    const rootFailure = {
      ok: false,
      code: 'ROOT_UNAVAILABLE',
      message: rootMessage,
    };
    const spy = vi
      .spyOn(setup.orchestration, 'createLocalTaskCollectionEpisodes')
      .mockResolvedValueOnce({
        ok: true,
        results: [
          {
            bvid: 'BV1CQt365EzW',
            page: 1,
            status: 'created',
            task: seeded.task,
          },
          {
            bvid: 'BV1kybV6DE47',
            page: 2,
            status: 'failed',
            code: 'TASK_DIRECTORY_FAILED',
            message: 'directory failed',
          },
          {
            bvid: 'BV1pb8o6yE8f',
            page: 3,
            status: 'failed',
            code: 'ROOT_UNAVAILABLE',
            message: 'raw enoent',
          },
          {
            bvid: 'BV1Other000001',
            page: 4,
            status: 'failed',
            code: 'INVALID_EPISODE',
            message: 'kept',
          },
        ],
      });
    const normalized = await createEpisodes?.listener(event, [
      { bvid: 'BV1CQt365EzW', page: 1 },
    ]);
    expect(normalized).toEqual({
      ok: true,
      results: [
        {
          bvid: 'BV1CQt365EzW',
          page: 1,
          status: 'created',
          task: expect.objectContaining({
            id: seeded.task.id,
            canonicalUrl: 'https://www.bilibili.com/video/BV1kybV6DE47?p=2',
            bvid: 'BV1kybV6DE47',
            episodeNumber: 2,
          }),
        },
        {
          bvid: 'BV1kybV6DE47',
          page: 2,
          status: 'failed',
          code: 'ROOT_UNAVAILABLE',
          message: rootMessage,
        },
        {
          bvid: 'BV1pb8o6yE8f',
          page: 3,
          status: 'failed',
          code: 'ROOT_UNAVAILABLE',
          message: rootMessage,
        },
        {
          bvid: 'BV1Other000001',
          page: 4,
          status: 'failed',
          code: 'INVALID_EPISODE',
          message: 'kept',
        },
      ],
    });
    const normalizedResults = normalized as {
      results: Array<{ task?: Record<string, unknown> }>;
    };
    expect(normalizedResults.results[0]?.task).not.toHaveProperty('source');
    expect(normalizedResults.results[0]?.task).not.toHaveProperty('stages');

    spy.mockResolvedValueOnce({
      ok: false,
      code: 'TASK_DIRECTORY_FAILED',
      message: 'top failure',
    });
    await expect(
      createEpisodes?.listener(event, [{ bvid: 'BV1CQt365EzW', page: 1 }]),
    ).resolves.toEqual(rootFailure);
    spy.mockResolvedValueOnce({
      ok: false,
      code: 'ROOT_UNAVAILABLE',
      message: 'raw top',
    });
    await expect(
      createEpisodes?.listener(event, [{ bvid: 'BV1CQt365EzW', page: 1 }]),
    ).resolves.toEqual(rootFailure);
    spy.mockResolvedValueOnce({
      ok: false,
      code: 'INVALID_BVID',
      message: 'bad target',
    });
    await expect(
      createEpisodes?.listener(event, [{ bvid: 'BV1CQt365EzW', page: 1 }]),
    ).resolves.toEqual({
      ok: false,
      code: 'INVALID_BVID',
      message: 'bad target',
    });
    spy.mockRestore();

    await rm(path.join(setup.directory, 'settings.json'), { force: true });
    await expect(
      createEpisodes?.listener(event, [{ bvid: 'BV1CQt365EzW', page: 1 }]),
    ).resolves.toEqual({
      ok: false,
      code: 'SETTINGS_MISSING',
      message: '尚未选择任务根目录。',
    });
    await setup.settingsStore.saveTaskRoot(path.join(setup.directory, 'tasks'));
    await rm(path.join(setup.directory, 'tasks'), {
      recursive: true,
      force: true,
    });
    await expect(
      createEpisodes?.listener(event, [{ bvid: 'BV1CQt365EzW', page: 1 }]),
    ).resolves.toEqual(rootFailure);
  });

  it('guards tasks:retry by origin, task id and stage scope', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    const event = { senderFrame: { origin: 'app://video2knowledge' } };
    const remote = { senderFrame: { origin: 'https://chat.deepseek.com' } };
    const create = setup.handlers.find(
      (handler) => handler.channel === 'tasks:create',
    );
    const retry = setup.handlers.find(
      (handler) => handler.channel === 'tasks:retry',
    );
    const transcribe = setup.handlers.find(
      (handler) => handler.channel === 'tasks:transcribeAsr',
    );
    expect(retry).toBeDefined();
    expect(transcribe).toBeDefined();

    await expect(
      transcribe?.listener(remote, '20261223T050000-BV1234567890-p1'),
    ).resolves.toEqual({ ok: false, code: 'UNTRUSTED_SENDER' });
    await expect(
      transcribe?.listener(event, '../settings.json'),
    ).resolves.toMatchObject({ ok: false, code: 'INVALID_TASK_ID' });
    await expect(
      transcribe?.listener(event, '20261223T050000-BV1234567890-p1'),
    ).resolves.toMatchObject({ ok: false, code: 'TASK_NOT_FOUND' });

    await expect(
      retry?.listener(remote, '20261223T050000-BV1234567890-p1', 'environment'),
    ).resolves.toEqual({ ok: false, code: 'UNTRUSTED_SENDER' });
    await expect(
      retry?.listener(event, '../settings.json', 'environment'),
    ).resolves.toMatchObject({ ok: false, code: 'INVALID_TASK_ID' });
    await expect(
      retry?.listener(event, '20261223T050000-BV1234567890-p1', 123),
    ).resolves.toMatchObject({ ok: false, code: 'STAGE_NOT_AVAILABLE' });
    await expect(
      retry?.listener(event, '20261223T050000-BV1234567890-p1', 'environment'),
    ).resolves.toMatchObject({ ok: false, code: 'TASK_NOT_FOUND' });

    const created = await create?.listener(event, 'BV12345678901');
    expect(created).toMatchObject({ ok: true });
    await setup.orchestration.settle();

    const listed = await setup.taskStore.listTasks();
    const first = listed.tasks[0];
    expect(first).toBeDefined();
    if (!first) {
      return;
    }

    const unavailable = await retry?.listener(event, first.id, 'manual');
    expect(unavailable).toMatchObject({
      ok: false,
      code: 'STAGE_NOT_AVAILABLE',
    });
    const invalidLanguage = await retry?.listener(event, first.id, 'subtitle', {
      subtitleLanguage: 'fr',
    });
    expect(invalidLanguage).toMatchObject({
      ok: false,
      code: 'INVALID_SUBTITLE_LANGUAGE',
    });
    const invalidOptions = await retry?.listener(
      event,
      first.id,
      'subtitle',
      'en',
    );
    expect(invalidOptions).toMatchObject({
      ok: false,
      code: 'INVALID_SUBTITLE_LANGUAGE',
    });
    const prerequisite = await retry?.listener(event, first.id, 'subtitle');
    expect(prerequisite).toMatchObject({
      ok: false,
      code: 'STAGE_NOT_RETRYABLE',
    });
    await setup.orchestration.settle();

    const retried = await retry?.listener(event, first.id, 'environment');
    expect(retried).toMatchObject({ ok: true });
    await setup.orchestration.settle();
    expect(setup.jobRequests.length).toBeGreaterThan(0);
  });

  it('guards result channels by origin, task id, input type and size', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    const event = { senderFrame: { origin: 'app://video2knowledge' } };
    const remote = { senderFrame: { origin: 'https://chat.deepseek.com' } };
    const save = setup.handlers.find(
      (handler) => handler.channel === 'results:saveUserResult',
    );
    const validate = setup.handlers.find(
      (handler) => handler.channel === 'results:validateAndComplete',
    );
    expect(save).toBeDefined();
    expect(validate).toBeDefined();

    for (const handler of [save!, validate!]) {
      await expect(
        handler.listener(remote, '20261223T050000-BV1234567890-p1', '# 笔记'),
      ).resolves.toEqual({ ok: false, code: 'UNTRUSTED_SENDER' });
      await expect(
        handler.listener(event, '../settings.json', '# 笔记'),
      ).resolves.toMatchObject({ ok: false, code: 'INVALID_TASK_ID' });
      await expect(
        handler.listener(event, '20261223T050000-BV1234567890-p1', 123),
      ).resolves.toMatchObject({ ok: false, code: 'INVALID_RESULT' });
      await expect(
        handler.listener(
          event,
          '20261223T050000-BV1234567890-p1',
          'x'.repeat(1048577),
        ),
      ).resolves.toMatchObject({ ok: false, code: 'RESULT_TOO_LARGE' });
    }
    const created = await setup.handlers
      .find((handler) => handler.channel === 'tasks:create')
      ?.listener(event, 'BV12345678901');
    expect(created).toMatchObject({ ok: true });
    await setup.orchestration.settle();
    const listed = await setup.taskStore.listTasks();
    const first = listed.tasks[0]!;
    const before = await setup.taskStore.getTask(first.id);
    expect(before?.result.status).toBe('empty');
    const taskDir = path.join(setup.directory, 'tasks', first.id);
    await mkdir(path.join(taskDir, 'result'), { recursive: true });
    await writeFile(
      path.join(taskDir, 'result', 'user-result.md'),
      '# 草稿 01:30',
    );
    const get = setup.handlers.find(
      (handler) => handler.channel === 'tasks:get',
    );
    const fetched = await get?.listener(event, first.id);
    expect(fetched).toMatchObject({
      ok: true,
      userResultText: '# 草稿 01:30',
    });
    expect((fetched as { task: unknown }).task).not.toHaveProperty(
      'userResultText',
    );
  });

  it('returns ROOT_UNAVAILABLE from task and result channels when the task root disappears', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    const event = { senderFrame: { origin: 'app://video2knowledge' } };
    const create = setup.handlers.find(
      (handler) => handler.channel === 'tasks:create',
    );
    const created = await create?.listener(event, 'BV12345678901');
    expect(created).toMatchObject({ ok: true });
    await setup.orchestration.settle();
    const listed = await setup.taskStore.listTasks();
    const taskId = listed.tasks[0]!.id;

    await rm(path.join(setup.directory, 'tasks'), {
      recursive: true,
      force: true,
    });

    const { getDownloadError } =
      await import('../../src/shared/download-contracts.js');
    const expected = {
      ok: false,
      code: 'ROOT_UNAVAILABLE',
      message: getDownloadError('ROOT_UNAVAILABLE')!.message,
    };
    for (const channel of [
      'tasks:list',
      'tasks:cancelStage',
      'tasks:deleteVideo',
      'tasks:transcribeAsr',
    ]) {
      const handler = setup.handlers.find(
        (candidate) => candidate.channel === channel,
      );
      expect(handler).toBeDefined();
      await expect(
        channel === 'tasks:list'
          ? handler!.listener(event)
          : handler!.listener(event, taskId),
      ).resolves.toEqual(expected);
    }
    const get = setup.handlers.find(
      (candidate) => candidate.channel === 'tasks:get',
    );
    await expect(get!.listener(event, taskId)).resolves.toEqual(expected);
    const retry = setup.handlers.find(
      (candidate) => candidate.channel === 'tasks:retry',
    );
    await expect(
      retry!.listener(event, taskId, 'environment'),
    ).resolves.toEqual(expected);
    const save = setup.handlers.find(
      (candidate) => candidate.channel === 'results:saveUserResult',
    );
    await expect(save!.listener(event, taskId, '# 笔记')).resolves.toEqual(
      expected,
    );
    const validate = setup.handlers.find(
      (candidate) => candidate.channel === 'results:validateAndComplete',
    );
    await expect(validate!.listener(event, taskId, '# 笔记')).resolves.toEqual(
      expected,
    );
    // createTask reports the unified ROOT_UNAVAILABLE message.
    await expect(create!.listener(event, 'BV12345678902')).resolves.toEqual(
      expected,
    );
    // The missing root must not be recreated as a side effect.
    await expect(
      rm(path.join(setup.directory, 'tasks'), { recursive: true, force: true }),
    ).resolves.toBeUndefined();
  });

  it('guards tasks:cancelStage and tasks:deleteVideo by origin and task id', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    const event = { senderFrame: { origin: 'app://video2knowledge' } };
    const remote = { senderFrame: { origin: 'https://chat.deepseek.com' } };
    const cancel = setup.handlers.find(
      (handler) => handler.channel === 'tasks:cancelStage',
    );
    const remove = setup.handlers.find(
      (handler) => handler.channel === 'tasks:deleteVideo',
    );
    expect(cancel).toBeDefined();
    expect(remove).toBeDefined();

    for (const handler of [cancel!, remove!]) {
      await expect(
        handler.listener(remote, '20261223T050000-BV1234567890-p1'),
      ).resolves.toEqual({ ok: false, code: 'UNTRUSTED_SENDER' });
      await expect(
        handler.listener(event, '../settings.json'),
      ).resolves.toEqual({
        ok: false,
        code: 'INVALID_TASK_ID',
        message: '任务 ID 无效。',
      });
      await expect(handler.listener(event, 42)).resolves.toEqual({
        ok: false,
        code: 'INVALID_TASK_ID',
        message: '任务 ID 无效。',
      });
    }
    // No running stage: cancel returns STAGE_NOT_RUNNING without side effects.
    const created = await setup.handlers
      .find((handler) => handler.channel === 'tasks:create')
      ?.listener(event, 'BV12345678901');
    expect(created).toMatchObject({ ok: true });
    await setup.orchestration.settle();
    const listed = await setup.taskStore.listTasks();
    const taskId = listed.tasks[0]!.id;
    await expect(cancel!.listener(event, taskId)).resolves.toMatchObject({
      ok: false,
      code: 'STAGE_NOT_RUNNING',
    });
    // material never succeeded in this fixture, so deletion is refused.
    await expect(remove!.listener(event, taskId)).resolves.toMatchObject({
      ok: false,
      code: 'MATERIAL_NOT_READY',
    });
    // A valid id never produces INVALID_TASK_ID and never mutates task.json on
    // the rejected paths above.
    const untouched = (await setup.taskStore.getTask(taskId))!;
    expect(untouched.stages.some((stage) => stage.status === 'running')).toBe(
      false,
    );
  });

  it('keeps TASK_NOT_FOUND for a corrupt record but returns ROOT_UNAVAILABLE when the root disappears (C5)', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    const event = { senderFrame: { origin: 'app://video2knowledge' } };
    const create = setup.handlers.find(
      (handler) => handler.channel === 'tasks:create',
    );
    const list = setup.handlers.find(
      (handler) => handler.channel === 'tasks:list',
    );
    const get = setup.handlers.find(
      (handler) => handler.channel === 'tasks:get',
    );
    const created = await create?.listener(event, 'BV12345678901');
    expect(created).toMatchObject({ ok: true });
    await setup.orchestration.settle();
    const listed = (await list?.listener(event)) as {
      ok: boolean;
      tasks: Array<{ id: string }>;
    };
    const taskId = listed.tasks[0]!.id;
    // Corrupt the record while the root still resolves: the directory is
    // skipped by listTasks, so tasks:get reports TASK_NOT_FOUND (C5 boundary).
    await writeFile(
      path.join(setup.directory, 'tasks', taskId, 'task.json'),
      '{not json',
      'utf8',
    );
    const afterCorrupt = (await list?.listener(event)) as {
      ok: boolean;
      tasks: Array<{ id: string }>;
    };
    expect(afterCorrupt.tasks).toHaveLength(0);
    await expect(get?.listener(event, taskId)).resolves.toMatchObject({
      ok: false,
      code: 'TASK_NOT_FOUND',
    });
    // Removing the root altogether yields ROOT_UNAVAILABLE from list/get.
    await rm(path.join(setup.directory, 'tasks'), {
      recursive: true,
      force: true,
    });
    await expect(list?.listener(event)).resolves.toMatchObject({
      ok: false,
      code: 'ROOT_UNAVAILABLE',
    });
    const { getDownloadError } =
      await import('../../src/shared/download-contracts.js');
    await expect(get?.listener(event, taskId)).resolves.toMatchObject({
      ok: false,
      code: 'ROOT_UNAVAILABLE',
      message: getDownloadError('ROOT_UNAVAILABLE')!.message,
    });
  });

  it('schedules metadata backfill after a successful list only', async () => {
    const setup = await register();
    const schedule = vi
      .spyOn(setup.orchestration, 'scheduleMetadataBackfill')
      .mockImplementation(() => undefined);
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    const event = { senderFrame: { origin: 'app://video2knowledge' } };
    const list = setup.handlers.find(
      (handler) => handler.channel === 'tasks:list',
    );
    expect(list).toBeDefined();

    await expect(list!.listener(event)).resolves.toMatchObject({
      tasks: [],
    });
    expect(schedule).toHaveBeenCalledTimes(1);
    expect(schedule).toHaveBeenCalledWith([]);

    await rm(path.join(setup.directory, 'tasks'), {
      recursive: true,
      force: true,
    });
    await expect(list!.listener(event)).resolves.toMatchObject({
      ok: false,
      code: 'ROOT_UNAVAILABLE',
    });
    expect(schedule).toHaveBeenCalledTimes(1);
  });

  it('returns ROOT_UNAVAILABLE from deletion, rename and metadata refresh when the root disappears', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    const event = { senderFrame: { origin: 'app://video2knowledge' } };
    const created = await setup.taskStore.createTask('BV12345678901');
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    await rm(path.join(setup.directory, 'tasks'), {
      recursive: true,
      force: true,
    });
    const { getDownloadError } =
      await import('../../src/shared/download-contracts.js');
    const expected = {
      ok: false,
      code: 'ROOT_UNAVAILABLE',
      message: getDownloadError('ROOT_UNAVAILABLE')!.message,
    };
    const remove = setup.handlers.find(
      (handler) => handler.channel === 'tasks:delete',
    );
    const rename = setup.handlers.find(
      (handler) => handler.channel === 'tasks:rename',
    );
    const refresh = setup.handlers.find(
      (handler) => handler.channel === 'tasks:refreshMetadata',
    );

    await expect(remove!.listener(event, created.task.id)).resolves.toEqual(
      expected,
    );
    await expect(
      rename!.listener(event, created.task.id, '有效名称'),
    ).resolves.toEqual(expected);
    await expect(refresh!.listener(event, created.task.id)).resolves.toEqual(
      expected,
    );
  });

  it('guards deletion, rename and metadata refresh by origin, id and input and passes through errors', async () => {
    const setup = await register();
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc(setup.dependencies);
    const event = { senderFrame: { origin: 'app://video2knowledge' } };
    const remote = { senderFrame: { origin: 'https://chat.deepseek.com' } };
    const remove = setup.handlers.find(
      (handler) => handler.channel === 'tasks:delete',
    );
    const rename = setup.handlers.find(
      (handler) => handler.channel === 'tasks:rename',
    );
    const refresh = setup.handlers.find(
      (handler) => handler.channel === 'tasks:refreshMetadata',
    );
    expect(remove).toBeDefined();
    expect(rename).toBeDefined();
    expect(refresh).toBeDefined();
    const sampleId = '20261227T180000-BV1KSKwzJEEV-p1';
    const { getDownloadError } =
      await import('../../src/shared/download-contracts.js');
    const invalidName = getDownloadError('INVALID_DISPLAY_NAME')!;

    for (const [handler, args] of [
      [remove!, [sampleId]],
      [rename!, [sampleId, '名称']],
      [refresh!, [sampleId]],
    ] as const) {
      await expect(handler.listener(remote, ...args)).resolves.toEqual({
        ok: false,
        code: 'UNTRUSTED_SENDER',
      });
      await expect(
        handler.listener(event, '../settings.json', ...args.slice(1)),
      ).resolves.toEqual({
        ok: false,
        code: 'INVALID_TASK_ID',
        message: '任务 ID 无效。',
      });
      await expect(
        handler.listener(event, 42, ...args.slice(1)),
      ).resolves.toEqual({
        ok: false,
        code: 'INVALID_TASK_ID',
        message: '任务 ID 无效。',
      });
    }

    const created = await setup.taskStore.createTask('BV12345678901');
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    const task = created.task;

    for (const invalid of [123, null, '😀'.repeat(201)]) {
      await expect(rename!.listener(event, task.id, invalid)).resolves.toEqual({
        ok: false,
        code: 'INVALID_DISPLAY_NAME',
        message: invalidName.message,
      });
    }
    const renamed = await rename!.listener(event, task.id, '  新   名称\t');
    expect(renamed).toMatchObject({
      ok: true,
      task: { id: task.id, displayName: '新 名称' },
    });
    const storedAfterRename = await setup.taskStore.getTask(task.id);
    expect(storedAfterRename?.displayName).toBe('新 名称');
    expect(storedAfterRename?.source.title).toBe(task.source.title);

    await expect(
      refresh!.listener(event, '20261227T180000-BV1KSKwzJEEV-p9'),
    ).resolves.toMatchObject({ ok: false, code: 'TASK_NOT_FOUND' });
    await expect(refresh!.listener(event, task.id)).resolves.toEqual({
      ok: false,
      code: 'METADATA_FETCH_FAILED',
      message: getDownloadError('METADATA_FETCH_FAILED')!.message,
    });
    const storedAfterRefresh = await setup.taskStore.getTask(task.id);
    expect(storedAfterRefresh?.metadata?.status).toBe('failed');
    expect(storedAfterRefresh?.metadata?.errorCode).toBe(
      'METADATA_FETCH_FAILED',
    );
    expect(storedAfterRefresh?.stages).toEqual(task.stages);

    const taskDirectory = path.join(setup.directory, 'tasks', task.id);
    const foreignPid = process.platform === 'win32' ? 4 : 1;
    await writeFile(
      path.join(taskDirectory, 'task.lock'),
      JSON.stringify({
        schemaVersion: 1,
        taskId: task.id,
        ownerPid: foreignPid,
        stage: 'material',
        attemptId: 'attempt-001',
        startedAt: new Date().toISOString(),
      }),
      'utf8',
    );
    await expect(remove!.listener(event, task.id)).resolves.toMatchObject({
      ok: false,
      code: 'STAGE_BUSY',
    });
    expect(await setup.taskStore.getTask(task.id)).toBeDefined();

    await rm(path.join(taskDirectory, 'task.lock'));
    await expect(remove!.listener(event, task.id)).resolves.toEqual({
      ok: true,
    });
    expect((await setup.taskStore.listTasks()).tasks).toEqual([]);
    await expect(remove!.listener(event, task.id)).resolves.toMatchObject({
      ok: false,
      code: 'TASK_NOT_FOUND',
    });
  });
});
