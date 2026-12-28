// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SettingsApi } from '../../src/renderer/settings-panel.js';
import type {
  TaskSummary as PanelTaskSummary,
  TaskVideoMetadata,
} from '../../src/renderer/task-panel.js';

// Every legacy task-panel mock is completed with the browser preload API and
// the retry channel so `renderApplication` can always render both panels.
function withBrowserApi<T extends Record<string, unknown>>(api: T) {
  return {
    retryTask: vi.fn(async () => ({
      ok: false as const,
      code: 'STAGE_NOT_AVAILABLE',
    })),
    cancelStage: vi.fn(async () => ({
      ok: false as const,
      code: 'STAGE_NOT_RUNNING',
    })),
    deleteVideo: vi.fn(async () => ({
      ok: false as const,
      code: 'MATERIAL_NOT_READY',
    })),
    refreshTaskMetadata: vi.fn(async () => ({
      ok: false as const,
      code: 'METADATA_FETCH_FAILED',
      message: '视频信息获取失败。',
    })),
    renameTask: vi.fn(async () => ({
      ok: false as const,
      code: 'TASK_NOT_FOUND',
    })),
    deleteTask: vi.fn(async () => ({
      ok: false as const,
      code: 'TASK_NOT_FOUND',
    })),
    getBrowserState: vi.fn(async () => ({
      ok: true as const,
      state: { entries: [], active: null, lastError: null },
    })),
    openBrowser: vi.fn(async () => ({
      ok: false as const,
      code: 'UNKNOWN_ENTRY',
      message: '未知的浏览器入口。',
    })),
    openCustomBrowser: vi.fn(async () => ({
      ok: false as const,
      code: 'INVALID_URL',
      message: '无法打开该地址。',
    })),
    clearBrowserProfile: vi.fn(async () => ({
      ok: true as const,
      hostname: '',
    })),
    removeBrowserEntry: vi.fn(async () => ({
      ok: true as const,
      entries: [],
    })),
    setBrowserBounds: vi.fn(async () => ({ ok: true })),
    setBrowserVisible: vi.fn(async () => ({ ok: true })),
    onBrowserStateChanged: vi.fn(() => () => undefined),
    saveUserResult: vi.fn(async () => ({
      ok: false as const,
      code: 'PACKAGE_NOT_READY',
    })),
    validateAndComplete: vi.fn(async () => ({
      ok: false as const,
      code: 'PACKAGE_NOT_READY',
    })),
    getPackagePrompt: vi.fn(async () => ({
      ok: false as const,
      code: 'PACKAGE_UNREADABLE',
    })),
    copyToClipboard: vi.fn(async () => ({ ok: true as const })),
    ...api,
  };
}

describe('renderer task workspace', () => {
  beforeEach(() => {
    document.body.innerHTML = '<main id="root"></main>';
  });

  it('hides the task form until a task root is configured', async () => {
    const getSettings = vi.fn(
      async (): Promise<Awaited<ReturnType<SettingsApi['getSettings']>>> => ({
        ok: false,
        status: 'missing',
        path: 'D:/settings.json',
        message: '尚未选择任务根目录。',
      }),
    );
    const api = {
      getSettings,
      chooseTaskRoot: vi.fn(async () => ({ ok: true as const })),
      repairCorrupt: vi.fn(async () => ({ ok: true })),
      archiveFutureVersion: vi.fn(async () => ({ ok: true })),
      createTask: vi.fn(),
      listTasks: vi.fn(async () => ({ tasks: [], skipped: [] })),
      getTask: vi.fn(),
    };
    const { renderApplication } = await import('../../src/renderer/app.js');

    await renderApplication(
      document.getElementById('root') as HTMLElement,
      withBrowserApi(api),
    );

    expect(document.querySelector('[data-testid="task-form"]')).toBeNull();
    expect(document.body.textContent).toContain('选择任务根目录');

    getSettings.mockResolvedValueOnce({
      ok: true as const,
      value: {
        schemaVersion: 1,
        taskRootPath: 'D:/tasks',
        browserEntries: [],
        lastOpened: { entryId: null, openedAt: null },
      },
    });
    await document
      .querySelector<HTMLButtonElement>('[data-testid="choose-root"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="task-form"]'),
      ).not.toBeNull(),
    );
  });

  it('mounts the Bili login panel when the preload login API is present', async () => {
    const api = {
      getSettings: vi.fn(async () => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
        },
      })),
      chooseTaskRoot: vi.fn(async () => ({ ok: true as const })),
      repairCorrupt: vi.fn(async () => ({ ok: true as const })),
      archiveFutureVersion: vi.fn(async () => ({ ok: true as const })),
      createTask: vi.fn(),
      listTasks: vi.fn(async () => ({ tasks: [], skipped: [] })),
      getTask: vi.fn(),
      startBiliLogin: vi.fn(async () => ({
        ok: true as const,
        state: { running: false, code: null, output: '', message: '' },
      })),
      stopBiliLogin: vi.fn(async () => ({
        ok: true as const,
        state: { running: false, code: null, output: '', message: '' },
      })),
      getBiliLoginState: vi.fn(async () => ({
        ok: true as const,
        state: { running: false, code: null, output: '', message: '' },
      })),
      checkBiliCredentials: vi.fn(async () => ({
        ok: true as const,
        configured: false,
      })),
    };
    const { renderApplication } = await import('../../src/renderer/app.js');
    await renderApplication(
      document.getElementById('root') as HTMLElement,
      withBrowserApi(api) as never,
    );
    expect(
      document.querySelector('[data-testid="login-panel"]'),
    ).not.toBeNull();
    expect(api.getBiliLoginState).toHaveBeenCalled();
  });

  it('renders a top navigation bar and toggles the login panel from its entry', async () => {
    const api = {
      getSettings: vi.fn(async () => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
        },
      })),
      chooseTaskRoot: vi.fn(async () => ({ ok: true as const })),
      repairCorrupt: vi.fn(async () => ({ ok: true as const })),
      archiveFutureVersion: vi.fn(async () => ({ ok: true as const })),
      createTask: vi.fn(),
      listTasks: vi.fn(async () => ({ tasks: [], skipped: [] })),
      getTask: vi.fn(),
      startBiliLogin: vi.fn(async () => ({
        ok: true as const,
        state: { running: false, code: null, output: '', message: '' },
      })),
      stopBiliLogin: vi.fn(async () => ({
        ok: true as const,
        state: { running: false, code: null, output: '', message: '' },
      })),
      getBiliLoginState: vi.fn(async () => ({
        ok: true as const,
        state: { running: false, code: null, output: '', message: '' },
      })),
      checkBiliCredentials: vi.fn(async () => ({
        ok: true as const,
        configured: false,
      })),
    };
    const { renderApplication } = await import('../../src/renderer/app.js');
    await renderApplication(
      document.getElementById('root') as HTMLElement,
      withBrowserApi(api) as never,
    );

    const nav = document.querySelector<HTMLElement>('[data-testid="app-nav"]');
    expect(nav).not.toBeNull();
    expect(nav?.querySelector('.app-brand-title')?.textContent).toBe(
      'video2knowledge',
    );
    expect(nav?.querySelector('.app-brand-mark')?.textContent).toBe('');
    const entry = nav?.querySelector<HTMLButtonElement>(
      '[data-testid="login-entry"]',
    );
    const loginPanel = document.querySelector<HTMLElement>(
      '[data-testid="login-panel"]',
    );
    expect(entry).not.toBeNull();
    expect(loginPanel?.hidden).toBe(true);
    expect(entry?.getAttribute('aria-expanded')).toBe('false');

    entry?.click();
    expect(loginPanel?.hidden).toBe(false);
    expect(entry?.getAttribute('aria-expanded')).toBe('true');
    entry?.click();
    expect(loginPanel?.hidden).toBe(true);
    expect(entry?.getAttribute('aria-expanded')).toBe('false');
    expect(api.getBiliLoginState).toHaveBeenCalled();
  });

  it('hides the login panel when the preload login API is absent', async () => {
    const api = {
      getSettings: vi.fn(async () => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
        },
      })),
      chooseTaskRoot: vi.fn(async () => ({ ok: true as const })),
      repairCorrupt: vi.fn(async () => ({ ok: true as const })),
      archiveFutureVersion: vi.fn(async () => ({ ok: true as const })),
      createTask: vi.fn(),
      listTasks: vi.fn(async () => ({ tasks: [], skipped: [] })),
      getTask: vi.fn(),
    };
    const { renderApplication } = await import('../../src/renderer/app.js');
    await renderApplication(
      document.getElementById('root') as HTMLElement,
      withBrowserApi(api) as never,
    );
    const container = document.querySelector<HTMLElement>(
      '[data-testid="login-panel-container"]',
    );
    expect(container?.hidden).toBe(true);
    expect(
      document.querySelector<HTMLElement>('[data-testid="app-nav"]'),
    ).not.toBeNull();
    expect(document.querySelector('[data-testid="login-entry"]')).toBeNull();
  });

  it('creates a task and shows it in the list', async () => {
    const task = {
      schemaVersion: 1,
      id: '20261223T060000-BV12345678901-p1',
      dedupeKey: 'https://www.bilibili.com/video/BV12345678901?p=1',
      source: {
        input: 'BV12345678901',
        canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=1',
        bvid: 'BV12345678901',
        episodeNumber: 1,
        title: '',
        uploader: '',
        durationSeconds: null,
      },
      stages: [],
      artifacts: [],
      createdAt: '2026-12-23T06:00:00.000Z',
      updatedAt: '2026-12-23T06:00:00.000Z',
    };
    const api = {
      getSettings: vi.fn(async () => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
        },
      })),
      chooseTaskRoot: vi.fn(),
      repairCorrupt: vi.fn(async () => ({ ok: true })),
      archiveFutureVersion: vi.fn(async () => ({ ok: true })),
      createTask: vi.fn(async () => ({
        ok: true as const,
        created: true as const,
        task: {
          id: task.id,
          canonicalUrl: task.dedupeKey,
          bvid: task.source.bvid,
          episodeNumber: task.source.episodeNumber,
          title: '',
          createdAt: task.createdAt,
          updatedAt: task.updatedAt,
          currentStage: 'environment',
        },
      })),
      listTasks: vi.fn(async () => ({ tasks: [], skipped: [] })),
      getTask: vi.fn(async () => ({ ok: true as const, task })),
    };
    const { renderApplication } = await import('../../src/renderer/app.js');

    await renderApplication(
      document.getElementById('root') as HTMLElement,
      withBrowserApi(api),
    );
    const input = document.querySelector<HTMLInputElement>(
      '[data-testid="source-input"]',
    ) as HTMLInputElement;
    input.value = 'BV12345678901';

    await document
      .querySelector<HTMLFormElement>('[data-testid="task-form"]')
      ?.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));

    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('BV12345678901'),
    );
  });

  it('shows a stable error and creates no task item for invalid input', async () => {
    const api = {
      getSettings: vi.fn(async () => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
        },
      })),
      chooseTaskRoot: vi.fn(),
      repairCorrupt: vi.fn(async () => ({ ok: true })),
      archiveFutureVersion: vi.fn(async () => ({ ok: true })),
      createTask: vi.fn(async () => ({
        ok: false as const,
        code: 'INVALID_BVID',
        message: '输入不是有效的 BV 号或视频 URL。',
      })),
      listTasks: vi.fn(async () => ({ tasks: [], skipped: [] })),
      getTask: vi.fn(),
    };
    const { renderApplication } = await import('../../src/renderer/app.js');

    await renderApplication(
      document.getElementById('root') as HTMLElement,
      withBrowserApi(api),
    );
    const input = document.querySelector<HTMLInputElement>(
      '[data-testid="source-input"]',
    ) as HTMLInputElement;
    input.value = 'BV!';

    await document
      .querySelector<HTMLFormElement>('[data-testid="task-form"]')
      ?.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));

    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('INVALID_BVID'),
    );
    expect(document.querySelectorAll('[data-testid="task-item"]')).toHaveLength(
      0,
    );
  });

  it('surfaces handler rejections from create and detail requests', async () => {
    const api = {
      getSettings: vi.fn(async () => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
        },
      })),
      chooseTaskRoot: vi.fn(),
      repairCorrupt: vi.fn(async () => ({ ok: true })),
      archiveFutureVersion: vi.fn(async () => ({ ok: true })),
      createTask: vi.fn(() => Promise.reject(new Error('handler crashed'))),
      listTasks: vi.fn(async () => ({
        tasks: [
          {
            id: '20261223T060000-BV12345678901-p1',
            bvid: 'BV12345678901',
            currentStage: 'pending',
            createdAt: '2026-12-23T06:00:00.000Z',
          },
        ],
        skipped: [],
      })),
      getTask: vi.fn(() => Promise.reject(new Error('detail crashed'))),
    };
    const { renderApplication } = await import('../../src/renderer/app.js');

    await renderApplication(
      document.getElementById('root') as HTMLElement,
      withBrowserApi(api),
    );

    await document
      .querySelector<HTMLFormElement>('[data-testid="task-form"]')
      ?.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain(
        '创建任务失败: handler crashed',
      ),
    );

    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain(
        '打开任务失败: detail crashed',
      ),
    );
  });

  it('shows skipped corrupt and future version tasks', async () => {
    const api = {
      getSettings: vi.fn(async () => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
        },
      })),
      chooseTaskRoot: vi.fn(),
      repairCorrupt: vi.fn(async () => ({ ok: true })),
      archiveFutureVersion: vi.fn(async () => ({ ok: true })),
      createTask: vi.fn(),
      listTasks: vi.fn(async () => ({
        tasks: [],
        skipped: [
          { path: 'D:/tasks/bad/task.json', reason: 'corrupt' },
          { path: 'D:/tasks/future/task.json', reason: 'future-version' },
        ],
      })),
      getTask: vi.fn(),
    };
    const { renderApplication } = await import('../../src/renderer/app.js');

    await renderApplication(
      document.getElementById('root') as HTMLElement,
      withBrowserApi(api),
    );

    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('任务记录损坏'),
    );
    expect(document.body.textContent).toContain('需升级应用');
  });

  it('opens task details with seven stages and handles list failures', async () => {
    const api = {
      getSettings: vi.fn(async () => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
        },
      })),
      chooseTaskRoot: vi.fn(),
      repairCorrupt: vi.fn(async () => ({ ok: true })),
      archiveFutureVersion: vi.fn(async () => ({ ok: true })),
      createTask: vi.fn(async () => ({
        ok: true as const,
        created: true as const,
        task: {
          id: '20261223T060000-BV12345678901-p1',
          bvid: 'BV12345678901',
          currentStage: 'environment',
          createdAt: '2026-12-23T06:00:00Z',
        },
      })),
      listTasks: vi.fn(async () => ({
        tasks: [
          {
            id: '20261223T060000-BV12345678901-p1',
            bvid: 'BV12345678901',
            currentStage: 'environment',
            createdAt: '2026-12-23T06:00:00Z',
          },
        ],
        skipped: [],
      })),
      getTask: vi.fn(async () => ({
        ok: true as const,
        task: {
          schemaVersion: 1,
          id: '20261223T060000-BV12345678901-p1',
          stages: [
            { name: 'environment', status: 'pending' },
            { name: 'link', status: 'pending' },
            { name: 'material', status: 'pending' },
            { name: 'subtitle', status: 'pending' },
            { name: 'package', status: 'pending' },
            { name: 'manual', status: 'pending' },
            { name: 'result', status: 'pending' },
          ],
        },
      })),
    };
    const { renderApplication } = await import('../../src/renderer/app.js');

    await renderApplication(
      document.getElementById('root') as HTMLElement,
      withBrowserApi(api),
    );
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );

    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();

    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('环境检查'),
    );
    expect(document.body.textContent).toContain('粘贴结果');

    api.listTasks.mockRejectedValueOnce(new Error('任务根目录不可用'));
    await document
      .querySelector<HTMLFormElement>('[data-testid="task-form"]')
      ?.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));

    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('任务根目录不可用'),
    );
  });

  it('exposes explicit recovery actions for corrupt and future settings', async () => {
    const repairCorrupt = vi.fn(async () => ({ ok: true }));
    const archiveFutureVersion = vi.fn(async () => ({ ok: true }));
    const getSettings = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 'corrupt',
        path: 'D:/settings.json',
        message: '损坏',
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 'future-version',
        path: 'D:/settings.json',
        schemaVersion: 2,
        message: '版本过高',
      })
      .mockResolvedValue({
        ok: true,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
        },
      });
    const api = {
      getSettings,
      chooseTaskRoot: vi.fn(),
      repairCorrupt,
      archiveFutureVersion,
      createTask: vi.fn(),
      listTasks: vi.fn(async () => ({ tasks: [], skipped: [] })),
      getTask: vi.fn(),
    };
    const { renderApplication } = await import('../../src/renderer/app.js');

    await renderApplication(
      document.getElementById('root') as HTMLElement,
      withBrowserApi(api),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="repair-corrupt"]')
      ?.click();
    await vi.waitFor(() => expect(repairCorrupt).toHaveBeenCalledTimes(1));
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="archive-future-version"]'),
      ).not.toBeNull(),
    );

    document
      .querySelector<HTMLButtonElement>(
        '[data-testid="archive-future-version"]',
      )
      ?.click();
    await vi.waitFor(() =>
      expect(archiveFutureVersion).toHaveBeenCalledTimes(1),
    );
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="task-form"]'),
      ).not.toBeNull(),
    );
  });
});

interface PanelStage {
  name: string;
  status: string;
  attempt?: number;
  startedAt?: string | null;
  finishedAt?: string | null;
  code?: string | null;
  message?: string | null;
  retryAction?: string | null;
}

interface PanelDetail {
  stages: PanelStage[];
  displayName?: string;
  metadata?: TaskVideoMetadata;
  source?: {
    bvid: string;
    episodeNumber: number;
    durationSeconds: number | null;
    title?: string;
    uploader?: string;
  };
  subtitle?: {
    path: string | null;
    language: string | null;
    subtitleType: string | null;
    cueCount: number;
    coveredSeconds: number;
  };
  package?: {
    revision: number;
    evidenceSha256: string | null;
    generatedAt: string | null;
  };
  paths?: {
    package?: string | null;
    subtitle?: string | null;
    video?: string | null;
    result?: string | null;
    finalNote?: string | null;
  };
  result?: {
    status?: 'empty' | 'awaiting_result' | 'invalid' | 'validated';
    userResultPath?: string | null;
    validation?: Record<string, unknown> | null;
  };
  artifacts?: Array<{ path: string; kind: string; lifecycle: string }>;
}

type RetryImpl = (
  taskId: string,
  stageName: string,
  options?: { subtitleLanguage?: string },
) => Promise<
  | { ok: true; task: PanelDetail }
  | { ok: false; code: string; message?: string }
>;

function panelApi(
  detail: PanelDetail,
  extra: {
    retryTask?: RetryImpl;
    saveUserResult?: (
      taskId: string,
      markdown: string,
    ) => Promise<
      | { ok: true; task: PanelDetail; userResultText: string }
      | { ok: false; code: string; message?: string }
    >;
    validateAndComplete?: (
      taskId: string,
      markdown: string,
    ) => Promise<
      | {
          ok: true;
          task: PanelDetail;
          userResultText: string;
          validation?: {
            valid: true;
            packageRevision: number;
            anchorCount: number;
          };
        }
      | { ok: false; code: string; message?: string }
    >;
    cancelStage?: (
      taskId: string,
    ) => Promise<
      | { ok: true; task: PanelDetail }
      | { ok: false; code: string; message?: string }
    >;
    deleteVideo?: (
      taskId: string,
    ) => Promise<
      | { ok: true; task: PanelDetail }
      | { ok: false; code: string; message?: string }
    >;
    refreshTaskMetadata?: (
      taskId: string,
    ) => Promise<
      | { ok: true; task: PanelDetail }
      | { ok: false; code: string; message?: string }
    >;
    renameTask?: (
      taskId: string,
      displayName: string,
    ) => Promise<
      | { ok: true; task: PanelTaskSummary }
      | { ok: false; code: string; message?: string }
    >;
    deleteTask?: (
      taskId: string,
    ) => Promise<{ ok: true } | { ok: false; code: string; message?: string }>;
    chooseTaskRoot?: () => Promise<{ ok: boolean; code?: string }>;
  } = {},
) {
  return {
    chooseTaskRoot: extra.chooseTaskRoot
      ? vi.fn(extra.chooseTaskRoot)
      : vi.fn(async () => ({ ok: true })),
    createTask: vi.fn(
      async (): Promise<
        | { ok: true; created: boolean; task: PanelTaskSummary }
        | { ok: false; code: string; message?: string }
      > => ({
        ok: true,
        created: false,
        task: {
          id: 't1',
          bvid: 'BV12345678901',
          episodeNumber: 1,
          title: '',
          currentStage: 'environment',
          createdAt: '2026-12-24T00:00:00.000Z',
        },
      }),
    ),
    listTasks: vi.fn(
      async (): Promise<{
        ok?: true;
        tasks: PanelTaskSummary[];
        skipped: Array<{ path: string; reason: string }>;
      }> => ({
        tasks: [
          {
            id: 't1',
            bvid: 'BV12345678901',
            episodeNumber: 1,
            title: '',
            currentStage: 'environment',
            createdAt: '2026-12-24T00:00:00.000Z',
          },
        ],
        skipped: [],
      }),
    ),
    getTask: vi.fn(async (_taskId: string) => ({
      ok: true as const,
      task: detail,
    })),
    saveUserResult: extra.saveUserResult
      ? vi.fn(extra.saveUserResult)
      : vi.fn(async () => ({
          ok: true as const,
          task: detail,
          userResultText: '',
        })),
    validateAndComplete: extra.validateAndComplete
      ? vi.fn(extra.validateAndComplete)
      : vi.fn(async () => ({
          ok: true as const,
          task: detail,
          userResultText: '',
        })),
    retryTask: extra.retryTask
      ? vi.fn(extra.retryTask)
      : vi.fn(async () => ({ ok: true as const, task: detail })),
    cancelStage: extra.cancelStage
      ? vi.fn(extra.cancelStage)
      : vi.fn(async () => ({ ok: false as const, code: 'STAGE_NOT_RUNNING' })),
    deleteVideo: extra.deleteVideo
      ? vi.fn(extra.deleteVideo)
      : vi.fn(async () => ({ ok: false as const, code: 'MATERIAL_NOT_READY' })),
    refreshTaskMetadata: extra.refreshTaskMetadata
      ? vi.fn(extra.refreshTaskMetadata)
      : vi.fn(async () => ({
          ok: false as const,
          code: 'METADATA_FETCH_FAILED',
          message: '视频信息获取失败。',
        })),
    renameTask: extra.renameTask
      ? vi.fn(extra.renameTask)
      : vi.fn(async (taskId: string, displayName: string) => ({
          ok: true as const,
          task: taskSummary({
            id: taskId,
            ...(displayName ? { displayName } : {}),
          }),
        })),
    deleteTask: extra.deleteTask
      ? vi.fn(extra.deleteTask)
      : vi.fn(async () => ({ ok: true as const })),
  };
}

const SEVEN_PENDING = {
  stages: [
    'environment',
    'link',
    'material',
    'subtitle',
    'package',
    'manual',
    'result',
  ].map((name) => ({ name, status: 'pending', code: null, message: null })),
};

describe('task panel stage feedback', () => {
  beforeEach(() => {
    document.body.innerHTML = '<main id="panel"></main>';
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('polls about once per second while a stage is running and stops when none runs', async () => {
    vi.useFakeTimers();
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const running = {
      stages: [
        { name: 'environment', status: 'succeeded', code: null, message: null },
        { name: 'link', status: 'succeeded', code: null, message: null },
        { name: 'material', status: 'running', code: null, message: null },
        ...['subtitle', 'package', 'manual', 'result'].map((name) => ({
          name,
          status: 'pending',
          code: null,
          message: null,
        })),
      ],
    };
    const finished = {
      stages: [
        { name: 'environment', status: 'succeeded', code: null, message: null },
        { name: 'link', status: 'succeeded', code: null, message: null },
        { name: 'material', status: 'succeeded', code: null, message: null },
        ...['subtitle', 'package', 'manual', 'result'].map((name) => ({
          name,
          status: 'pending',
          code: null,
          message: null,
        })),
      ],
    };
    const api = panelApi(running);
    let calls = 0;
    api.getTask.mockImplementation(async () => {
      calls += 1;
      return { ok: true, task: calls >= 3 ? finished : running };
    });

    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.advanceTimersByTimeAsync(0);
    (
      document.querySelector<HTMLButtonElement>(
        '[data-testid="task-item"]',
      ) as HTMLButtonElement | null
    )?.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.getTask).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1000);
    expect(api.getTask.mock.calls.length).toBe(2);

    await vi.advanceTimersByTimeAsync(5000);
    expect(api.getTask.mock.calls.length).toBe(3);
  });

  it('shows code, message and retry action for a needs_user stage and retries it (spec R1/R6)', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const needsUser = {
      stages: [
        {
          name: 'environment',
          status: 'needs_user',
          code: 'CREDENTIALS_MISSING',
          message: '未登录或凭据未配置。',
          retryAction: '运行 bili23 --no-color login qr 登录后重试。',
        },
        ...['link', 'material', 'subtitle', 'package', 'manual', 'result'].map(
          (name) => ({ name, status: 'pending', code: null, message: null }),
        ),
      ],
    };
    const succeeded = {
      stages: [
        { name: 'environment', status: 'succeeded', code: null, message: null },
        ...['link', 'material', 'subtitle', 'package', 'manual', 'result'].map(
          (name) => ({ name, status: 'pending', code: null, message: null }),
        ),
      ],
    };
    const api = panelApi(needsUser);
    let opened = 0;
    api.getTask.mockImplementation(async () => {
      opened += 1;
      return { ok: true, task: opened > 1 ? succeeded : needsUser };
    });
    api.retryTask.mockImplementation(async () => ({
      ok: true as const,
      task: succeeded,
    }));

    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();

    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('CREDENTIALS_MISSING'),
    );
    expect(document.body.textContent).toContain(
      '运行 bili23 --no-color login qr 登录后重试。',
    );
    expect(document.body.textContent).not.toContain('环境：失败');

    document
      .querySelector<HTMLButtonElement>('[data-testid="stage-retry"]')
      ?.click();
    await vi.waitFor(() =>
      expect(api.retryTask).toHaveBeenCalledWith('t1', 'environment'),
    );
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="stage-status-environment"]')
          ?.textContent,
      ).toBe('已完成'),
    );
  });

  it('offers 开始处理 only for the pending chain start (spec R6 chain start)', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const api = panelApi(SEVEN_PENDING);
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();

    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>(
          '[data-testid="stage-retry"]',
        ),
      ).not.toBeNull(),
    );
    const buttons = document.querySelectorAll<HTMLButtonElement>(
      '[data-testid="stage-retry"]',
    );
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.textContent).toBe('开始处理');
  });

  it('surfaces retry rejections such as STAGE_BUSY (spec R6: Concurrent jobs refused)', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const failed = {
      stages: [
        {
          name: 'environment',
          status: 'failed',
          code: 'NETWORK_ERROR',
          message: '网络错误，无法访问 B 站。',
          retryAction: '检查网络连接后重试。',
        },
        ...['link', 'material', 'subtitle', 'package', 'manual', 'result'].map(
          (name) => ({ name, status: 'pending', code: null, message: null }),
        ),
      ],
    };
    const api = panelApi(failed, {
      retryTask: vi.fn(async () => ({
        ok: false as const,
        code: 'STAGE_BUSY',
        message: '已有任务阶段正在执行，请稍后再试。',
      })),
    });
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>(
          '[data-testid="stage-retry"]',
        ),
      ).not.toBeNull(),
    );
    expect(
      document.querySelector('[data-testid="stage-retry"]')?.textContent,
    ).toBe('重试');
    document
      .querySelector<HTMLButtonElement>('[data-testid="stage-retry"]')
      ?.click();

    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="task-error"]')?.textContent,
      ).toContain('STAGE_BUSY'),
    );
  });

  it('renders Chinese labels for all five chain stages and startedAt while running', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail: PanelDetail = {
      stages: [
        {
          name: 'environment',
          status: 'succeeded',
          startedAt: '2026-12-24T00:00:00.000Z',
        },
        {
          name: 'link',
          status: 'succeeded',
          startedAt: '2026-12-24T00:00:01.000Z',
        },
        {
          name: 'material',
          status: 'succeeded',
          startedAt: '2026-12-24T00:00:02.000Z',
        },
        {
          name: 'subtitle',
          status: 'running',
          startedAt: '2026-12-24T00:00:03.000Z',
        },
        { name: 'package', status: 'pending' },
        { name: 'manual', status: 'pending' },
        { name: 'result', status: 'pending' },
      ],
    };
    const api = panelApi(detail);
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();

    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="stage-status-subtitle"]')
          ?.textContent,
      ).toBe('执行中'),
    );
    expect(
      document.querySelector('[data-testid="stage-status-package"]')
        ?.textContent,
    ).toBe('待执行');
    expect(
      document.querySelector('[data-testid="stage-started-subtitle"]')
        ?.textContent,
    ).toContain('2026-12-24T00:00:03.000Z');
  });

  it('shows subtitle/package details and a regenerate action for succeeded package', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail: PanelDetail = {
      stages: ['environment', 'link', 'material', 'subtitle', 'package'].map(
        (name) => ({ name, status: 'succeeded' }),
      ),
      subtitle: {
        path: 'source/attempt-001/zh.human.srt',
        language: 'zh',
        subtitleType: 'human',
        cueCount: 12,
        coveredSeconds: 120,
      },
      package: {
        revision: 2,
        evidenceSha256: 'a'.repeat(64),
        generatedAt: '2026-12-24T00:01:00.000Z',
      },
      paths: {
        package: 'package',
        subtitle: 'source/attempt-001/zh.human.srt',
      },
      artifacts: [
        { path: 'package/README.md', kind: 'package', lifecycle: 'current' },
        {
          path: 'package/evidence/CHUNK-001.md',
          kind: 'package',
          lifecycle: 'current',
        },
      ],
    };
    const api = panelApi(detail);
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();

    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="subtitle-detail"]')?.textContent,
      ).toContain('human'),
    );
    expect(
      document.querySelector('[data-testid="subtitle-detail"]')?.textContent,
    ).toContain('zh');
    expect(
      document.querySelector('[data-testid="subtitle-detail"]')?.textContent,
    ).toContain('12');
    expect(
      document.querySelector('[data-testid="subtitle-detail"]')?.textContent,
    ).toContain('120');
    const packageDetail = document.querySelector(
      '[data-testid="package-detail"]',
    )?.textContent;
    expect(packageDetail).toContain('2');
    expect(packageDetail).toContain('1 分块');
    expect(packageDetail).toContain('package');
    expect(packageDetail).toContain('a'.repeat(64));
    expect(document.body.textContent).not.toContain('自动转写');

    const regenerate = document.querySelector<HTMLButtonElement>(
      '[data-testid="package-regenerate"]',
    );
    expect(regenerate?.textContent).toBe('重新生成任务包');
    regenerate?.click();
    await vi.waitFor(() =>
      expect(api.retryTask).toHaveBeenCalledWith('t1', 'package'),
    );
  });

  it('shows the result editor only after package succeeded and preserves the textarea DOM across polling', async () => {
    vi.useFakeTimers();
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const readyStages = [
      ...['environment', 'link', 'material', 'subtitle', 'package'].map(
        (name) => ({ name, status: 'succeeded' }),
      ),
      { name: 'manual', status: 'needs_user', code: null, message: null },
      { name: 'result', status: 'running', code: null, message: null },
    ];
    const detail: PanelDetail = { stages: readyStages };
    const api = {
      ...panelApi(detail),
      getTask: vi.fn(async () => ({
        ok: true as const,
        task: detail,
        userResultText: '# 回填草稿',
      })),
    };
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="result-input"]'),
      ).not.toBeNull(),
    );
    const textarea = document.querySelector<HTMLTextAreaElement>(
      '[data-testid="result-input"]',
    )!;
    expect(textarea.value).toBe('# 回填草稿');
    expect(
      document.querySelector('[data-testid="result-save"]'),
    ).not.toBeNull();
    expect(
      document.querySelector('[data-testid="result-validate"]'),
    ).not.toBeNull();
    textarea.value = '用户正在输入的未保存草稿 01:30';

    const getTaskMock = api.getTask as ReturnType<typeof vi.fn>;
    await vi.advanceTimersByTimeAsync(1000);
    expect(
      document.querySelector<HTMLTextAreaElement>(
        '[data-testid="result-input"]',
      ),
    ).toBe(textarea);
    expect(textarea.value).toBe('用户正在输入的未保存草稿 01:30');

    getTaskMock.mockImplementation(async () => ({
      ok: true as const,
      task: { stages: SEVEN_PENDING.stages },
      userResultText: undefined,
    }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(document.querySelector('[data-testid="result-input"]')).toBeNull();
  });

  it('preserves the textarea DOM when a background refresh re-renders without a running stage', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const readyStages = [
      ...['environment', 'link', 'material', 'subtitle', 'package'].map(
        (name) => ({ name, status: 'succeeded' }),
      ),
      { name: 'manual', status: 'needs_user', code: null, message: null },
      { name: 'result', status: 'needs_user', code: null, message: null },
    ];
    const detail: PanelDetail = {
      stages: readyStages,
      result: { status: 'awaiting_result', validation: null },
      paths: {
        package: 'package',
        subtitle: null,
        result: 'result/user-result.md',
        finalNote: null,
      },
    };
    const getTask = vi.fn(async () => ({
      ok: true as const,
      task: detail,
      userResultText: '# 回填草稿',
    }));
    const saveUserResult = vi.fn(async () => ({
      ok: true as const,
      task: detail,
      userResultText: '后台刷新前已输入的草稿 01:30',
    }));
    const api = { ...panelApi(detail, { saveUserResult }), getTask };
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="result-input"]'),
      ).not.toBeNull(),
    );
    const textarea = document.querySelector<HTMLTextAreaElement>(
      '[data-testid="result-input"]',
    )!;
    expect(textarea.value).toBe('# 回填草稿');
    textarea.value = '后台刷新前已输入的草稿 01:30';

    (
      document.querySelector('[data-testid="result-save"]') as HTMLButtonElement
    ).click();
    await vi.waitFor(() =>
      expect(getTask.mock.calls.length).toBeGreaterThanOrEqual(2),
    );
    const afterRefresh = document.querySelector<HTMLTextAreaElement>(
      '[data-testid="result-input"]',
    );
    expect(afterRefresh).toBe(textarea);
    expect(afterRefresh?.value).toBe('后台刷新前已输入的草稿 01:30');
    expect(saveUserResult).toHaveBeenCalledWith(
      't1',
      '后台刷新前已输入的草稿 01:30',
    );
  });

  it('shows validation failure details and a validated final note with re-validate', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const succeededStages = [
      ...['environment', 'link', 'material', 'subtitle', 'package'].map(
        (name) => ({ name, status: 'succeeded' }),
      ),
      { name: 'manual', status: 'needs_user', code: null, message: null },
      {
        name: 'result',
        status: 'failed',
        code: 'NO_TIME_ANCHOR',
        message: '结果中没有可解析的时间锚点。',
        retryAction: '添加时间锚点后重试。',
      },
    ];
    const detail: PanelDetail = {
      stages: succeededStages,
      result: { status: 'invalid', validation: null },
      paths: {
        package: 'package',
        subtitle: null,
        result: 'result/user-result.md',
        finalNote: null,
      },
    };
    const validatedDetail: PanelDetail = {
      ...detail,
      stages: succeededStages.map((stage) =>
        stage.name === 'manual' || stage.name === 'result'
          ? {
              ...stage,
              status: 'succeeded',
              code: null,
              message: null,
              retryAction: null,
            }
          : stage,
      ),
      result: {
        status: 'validated',
        validation: { valid: true, packageRevision: 1, anchorCount: 2 },
      },
      paths: {
        package: 'package',
        subtitle: null,
        result: 'result/user-result.md',
        finalNote: 'notes/final.md',
      },
    };
    const saveUserResult = vi.fn(async () => ({
      ok: true as const,
      task: detail,
      userResultText: '# 草稿 01:30',
    }));
    const validateAndComplete = vi.fn(async () => ({
      ok: true as const,
      task: validatedDetail,
      userResultText: '# 草稿 01:30',
      validation: { valid: true as const, packageRevision: 1, anchorCount: 2 },
    }));
    const api = panelApi(detail, { saveUserResult, validateAndComplete });
    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task:
        validateAndComplete.mock.calls.length > 0 ? validatedDetail : detail,
    }));
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="result-error-code"]')
          ?.textContent,
      ).toBe('NO_TIME_ANCHOR'),
    );
    expect(
      document.querySelector('[data-testid="result-error-message"]')
        ?.textContent,
    ).toContain('时间锚点');
    expect(
      document.querySelector('[data-testid="result-retry-action"]')
        ?.textContent,
    ).toContain('重试');
    const textarea = document.querySelector<HTMLTextAreaElement>(
      '[data-testid="result-input"]',
    )!;
    textarea.value = '# 草稿 01:30';
    document
      .querySelector<HTMLButtonElement>('[data-testid="result-save"]')
      ?.click();
    await vi.waitFor(() =>
      expect(saveUserResult).toHaveBeenCalledWith('t1', '# 草稿 01:30'),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="result-validate"]')
      ?.click();
    await vi.waitFor(() =>
      expect(validateAndComplete).toHaveBeenCalledWith('t1', '# 草稿 01:30'),
    );
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="result-final-note"]')
          ?.textContent,
      ).toContain('notes/final.md'),
    );
    expect(
      document.querySelector('[data-testid="result-validation"]')?.textContent,
    ).toContain('锚点 2');
    expect(
      document.querySelector<HTMLButtonElement>(
        '[data-testid="result-validate"]',
      )?.textContent,
    ).toBe('重新校验');
  });

  it('shows regenerate guidance when result validation rejects an old package', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail: PanelDetail = {
      stages: [
        ...['environment', 'link', 'material', 'subtitle', 'package'].map(
          (name) => ({ name, status: 'succeeded' }),
        ),
        { name: 'manual', status: 'needs_user', code: null, message: null },
        { name: 'result', status: 'needs_user', code: null, message: null },
      ],
      result: { status: 'awaiting_result', validation: null },
      paths: {
        package: 'package',
        subtitle: null,
        result: null,
        finalNote: null,
      },
    };
    const validateAndComplete = vi.fn(async () => ({
      ok: false as const,
      code: 'PACKAGE_VERIFY_FAILED',
      message:
        '证据任务包文件缺失、哈希校验不通过或规则版本已过期，请重新生成任务包后再校验结果。',
    }));
    const api = panelApi(detail, { validateAndComplete });
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>(
          '[data-testid="result-validate"]',
        ),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="result-validate"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="task-error"]')?.textContent,
      ).toContain('重新生成任务包'),
    );
    expect(
      document.querySelector('[data-testid="task-error"]')?.textContent,
    ).toContain('PACKAGE_VERIFY_FAILED');
  });

  it('offers language selection and manual .srt guidance when subtitle needs_user', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail: PanelDetail = {
      stages: [
        ...['environment', 'link', 'material'].map((name) => ({
          name,
          status: 'succeeded',
        })),
        {
          name: 'subtitle',
          status: 'needs_user',
          code: 'SUBTITLE_NO_AVAILABLE',
          message: '当前素材中没有可用的中文字幕，且未指定可用语言的字幕。',
          retryAction:
            '在当前素材目录手工放入 .srt 字幕后重试，或选择字幕语言后重试；MVP 不执行 ASR 转写。',
        },
        { name: 'package', status: 'pending' },
        { name: 'manual', status: 'pending' },
        { name: 'result', status: 'pending' },
      ],
    };
    const api = panelApi(detail);
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();

    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('SUBTITLE_NO_AVAILABLE'),
    );
    expect(document.body.textContent).toContain('.srt');
    const select = document.querySelector<HTMLSelectElement>(
      '[data-testid="subtitle-language"]',
    );
    expect(select).not.toBeNull();
    expect(Array.from(select!.options).map((option) => option.value)).toEqual([
      'auto',
      'zh',
      'en',
      'ja',
      'ko',
    ]);
    select!.value = 'en';
    document
      .querySelector<HTMLButtonElement>(
        '[data-testid="subtitle-language-retry"]',
      )
      ?.click();
    await vi.waitFor(() =>
      expect(api.retryTask).toHaveBeenCalledWith('t1', 'subtitle', {
        subtitleLanguage: 'en',
      }),
    );
  });

  it('shows attempt, finished time, error code, message and retryAction per stage', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail: PanelDetail = {
      stages: [
        {
          name: 'environment',
          status: 'succeeded',
          attempt: 1,
          startedAt: '2026-12-24T00:00:00.000Z',
          finishedAt: '2026-12-24T00:00:02.000Z',
        },
        {
          name: 'link',
          status: 'failed',
          attempt: 2,
          startedAt: '2026-12-24T00:00:03.000Z',
          finishedAt: '2026-12-24T00:00:04.000Z',
          code: 'NETWORK_ERROR',
          message: '网络错误，请检查网络连接后重试。',
          retryAction: '检查网络连接后重试。',
        },
        { name: 'material', status: 'pending', attempt: 0 },
        { name: 'subtitle', status: 'pending', attempt: 0 },
        { name: 'package', status: 'pending', attempt: 0 },
        { name: 'manual', status: 'pending', attempt: 0 },
        { name: 'result', status: 'pending', attempt: 0 },
      ],
    };
    const api = panelApi(detail);
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('NETWORK_ERROR'),
    );
    const envItem = document.querySelector<HTMLLIElement>(
      '[data-testid="stage-item-environment"]',
    )!;
    expect(envItem.textContent).toContain('#1');
    expect(envItem.textContent).toContain('2026-12-24T00:00:00.000Z');
    expect(envItem.textContent).toContain('2026-12-24T00:00:02.000Z');
    const linkItem = document.querySelector<HTMLLIElement>(
      '[data-testid="stage-item-link"]',
    )!;
    expect(linkItem.textContent).toContain('#2');
    expect(linkItem.textContent).toContain('网络错误');
    expect(linkItem.textContent).toContain('检查网络连接后重试');
    // pending chain start offers "开始处理"; the failed link offers "重试".
    const materialItem = document.querySelector<HTMLLIElement>(
      '[data-testid="stage-item-material"]',
    )!;
    expect(materialItem.textContent).toContain('—');
  });

  it('shows the actionable bili23 missing guidance in the environment stage row', async () => {
    const { getDownloadError } =
      await import('../../src/shared/download-contracts.js');
    const info = getDownloadError('BILI23_NOT_FOUND')!;
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail: PanelDetail = {
      stages: [
        {
          name: 'environment',
          status: 'failed',
          attempt: 1,
          startedAt: '2026-12-24T00:00:00.000Z',
          finishedAt: '2026-12-24T00:00:01.000Z',
          code: info.code,
          message: info.message,
          retryAction: info.retryAction,
        },
        { name: 'link', status: 'pending', attempt: 0 },
        { name: 'material', status: 'pending', attempt: 0 },
        { name: 'subtitle', status: 'pending', attempt: 0 },
        { name: 'package', status: 'pending', attempt: 0 },
        { name: 'manual', status: 'pending', attempt: 0 },
        { name: 'result', status: 'pending', attempt: 0 },
      ],
    };
    const api = panelApi(detail);
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="stage-item-environment"]'),
      ).not.toBeNull(),
    );
    const envItem = document.querySelector<HTMLElement>(
      '[data-testid="stage-item-environment"]',
    )!;
    expect(envItem.textContent).toContain('BILI23_NOT_FOUND');
    expect(envItem.textContent).toContain('未找到 bili23 命令行工具。');
    const action = envItem.querySelector<HTMLElement>(
      '[data-testid="stage-action"]',
    )!;
    expect(action.textContent).toContain('pip install bili23-downloader');
    expect(action.textContent).toContain('bili23 --version');
    expect(action.textContent).toContain('bili23 --no-color login qr');
    expect(action.textContent).toContain('重试');
    expect(
      envItem.querySelector('[data-testid="stage-retry"]')?.textContent,
    ).toBe('重试');
  });

  it('shows a cancel button while a stage is running and calls cancelStage', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail: PanelDetail = {
      stages: [
        { name: 'environment', status: 'succeeded', attempt: 1 },
        { name: 'link', status: 'succeeded', attempt: 1 },
        { name: 'material', status: 'running', attempt: 1 },
        { name: 'subtitle', status: 'pending', attempt: 0 },
        { name: 'package', status: 'pending', attempt: 0 },
        { name: 'manual', status: 'pending', attempt: 0 },
        { name: 'result', status: 'pending', attempt: 0 },
      ],
    };
    const cancelStage = vi.fn(async () => ({
      ok: true as const,
      task: detail,
    }));
    const api = panelApi(detail, { cancelStage });
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="stage-cancel-material"]'),
      ).not.toBeNull(),
    );
    expect(
      document.querySelector('[data-testid="stage-cancel-material"]')
        ?.textContent,
    ).toBe('取消阶段');
    // No delete-video button while a stage is running.
    expect(document.querySelector('[data-testid="delete-video"]')).toBeNull();
    document
      .querySelector<HTMLButtonElement>('[data-testid="stage-cancel-material"]')
      ?.click();
    await vi.waitFor(() => expect(cancelStage).toHaveBeenCalledWith('t1'));
  });

  it('shows a delete-video button only after material succeeded with no running stage and refreshes after deletion', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail: PanelDetail = {
      stages: [
        { name: 'environment', status: 'succeeded', attempt: 1 },
        { name: 'link', status: 'succeeded', attempt: 1 },
        { name: 'material', status: 'succeeded', attempt: 1 },
        { name: 'subtitle', status: 'pending', attempt: 0 },
        { name: 'package', status: 'pending', attempt: 0 },
        { name: 'manual', status: 'pending', attempt: 0 },
        { name: 'result', status: 'pending', attempt: 0 },
      ],
      paths: { video: 'source/attempt-001/video.mp4' },
    };
    const deleteVideo = vi.fn(async () => ({
      ok: true as const,
      task: detail,
    }));
    const api = panelApi(detail, { deleteVideo });
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="delete-video"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="delete-video"]')
      ?.click();
    await vi.waitFor(() => expect(deleteVideo).toHaveBeenCalledWith('t1'));
    await vi.waitFor(() => expect(api.getTask).toHaveBeenCalledTimes(2));
  });

  it('shows that the video was deleted when paths.video is null after material succeeded', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail: PanelDetail = {
      stages: [
        { name: 'environment', status: 'succeeded', attempt: 1 },
        { name: 'link', status: 'succeeded', attempt: 1 },
        { name: 'material', status: 'succeeded', attempt: 1 },
        { name: 'subtitle', status: 'pending', attempt: 0 },
        { name: 'package', status: 'pending', attempt: 0 },
        { name: 'manual', status: 'pending', attempt: 0 },
        { name: 'result', status: 'pending', attempt: 0 },
      ],
      paths: { video: null },
      artifacts: [
        {
          path: 'source/attempt-001/video.mp4',
          kind: 'video',
          lifecycle: 'deleted',
        },
      ],
    };
    const api = panelApi(detail);
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('视频已删除'),
    );
    expect(document.querySelector('[data-testid="delete-video"]')).toBeNull();
  });

  it('surfaces ARTIFACTS_INVALID and STAGE_NOT_RUNNING codes with messages and refreshes the detail', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail: PanelDetail = {
      stages: [
        { name: 'environment', status: 'succeeded', attempt: 1 },
        { name: 'link', status: 'succeeded', attempt: 1 },
        { name: 'material', status: 'failed', attempt: 1 },
        { name: 'subtitle', status: 'pending', attempt: 0 },
        { name: 'package', status: 'pending', attempt: 0 },
        { name: 'manual', status: 'pending', attempt: 0 },
        { name: 'result', status: 'pending', attempt: 0 },
      ],
    };
    const retryTask = vi.fn(async () => ({
      ok: false as const,
      code: 'ARTIFACTS_INVALID',
      message:
        '已有产物校验失败，对应阶段已重置。（source/attempt-001/video.mp4）',
    }));
    const cancelStage = vi.fn(async () => ({
      ok: false as const,
      code: 'STAGE_NOT_RUNNING',
      message: '当前没有正在执行的阶段。',
    }));
    const api = panelApi(detail, { retryTask, cancelStage });
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="stage-retry"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="stage-retry"]')
      ?.click();
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('ARTIFACTS_INVALID'),
    );
    expect(document.body.textContent).toContain('已有产物校验失败');
    await vi.waitFor(() => expect(api.getTask).toHaveBeenCalledTimes(2));
  });

  it('shows the root-unavailable recovery state for a {ok:false, code:ROOT_UNAVAILABLE} list result without clearing loaded tasks', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail: PanelDetail = { stages: [] };
    const chooseTaskRoot = vi.fn(async () => ({
      ok: true,
      code: 'CHOSEN',
    }));
    const api = panelApi(detail, { chooseTaskRoot });
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelectorAll('[data-testid="task-item"]').length,
      ).toBe(1),
    );
    api.listTasks.mockResolvedValueOnce({
      ok: false,
      code: 'ROOT_UNAVAILABLE',
      message: '任务根目录不可用，请重新选择任务根目录。',
    } as never);
    document
      .querySelector<HTMLFormElement>('[data-testid="task-form"]')
      ?.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('任务根目录不可用'),
    );
    // Root unavailable: the recovery state is visible and keeps the list.
    const recovery = document.querySelector<HTMLElement>(
      '[data-testid="root-unavailable-recovery"]',
    );
    await vi.waitFor(() => expect(recovery?.hidden).toBe(false));
    expect(document.querySelectorAll('[data-testid="task-item"]').length).toBe(
      1,
    );
    const chooseButton = document.querySelector<HTMLButtonElement>(
      '[data-testid="root-recovery-choose"]',
    );
    expect(chooseButton).not.toBeNull();
    chooseButton?.click();
    await vi.waitFor(() => expect(chooseTaskRoot).toHaveBeenCalledTimes(1));
    // A successful selection refreshes the list and hides the recovery state.
    await vi.waitFor(() => expect(recovery?.hidden).toBe(true));
  });

  it('shows the root-unavailable recovery state when retry returns ROOT_UNAVAILABLE', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail: PanelDetail = {
      stages: [
        { name: 'environment', status: 'failed', attempt: 1 },
        { name: 'link', status: 'pending', attempt: 0 },
        { name: 'material', status: 'pending', attempt: 0 },
        { name: 'subtitle', status: 'pending', attempt: 0 },
        { name: 'package', status: 'pending', attempt: 0 },
        { name: 'manual', status: 'pending', attempt: 0 },
        { name: 'result', status: 'pending', attempt: 0 },
      ],
    };
    const retryTask = vi.fn(async () => ({
      ok: false as const,
      code: 'ROOT_UNAVAILABLE',
      message: '任务根目录不可用，请重新选择任务根目录。',
    }));
    const api = panelApi(detail, { retryTask });
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="stage-retry"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="stage-retry"]')
      ?.click();
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('重新选择任务根目录'),
    );
  });

  it('shows the root-unavailable recovery state when listTasks returns {ok:false} on first load', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const api = {
      ...panelApi({ stages: [] }),
      listTasks: vi.fn(async () => ({
        ok: false as const,
        code: 'ROOT_UNAVAILABLE',
        message: '任务根目录不可用，请重新选择任务根目录。',
      })),
    };
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('重新选择任务根目录'),
    );
    expect(document.querySelectorAll('[data-testid="task-item"]').length).toBe(
      0,
    );
  });

  it('shows the root-unavailable recovery state when listTasks rejects', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const api = {
      ...panelApi({ stages: [] }),
      listTasks: vi.fn(async () => {
        throw new Error('root gone');
      }),
    };
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('加载任务失败'),
    );
  });

  it('shows a dash for missing stage timestamps and a finished placeholder while running (C6)', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail: PanelDetail = {
      stages: [
        {
          name: 'environment',
          status: 'failed',
          attempt: 1,
          startedAt: '2026-12-24T01:00:00.000Z',
          finishedAt: null,
        },
        {
          name: 'link',
          status: 'running',
          attempt: 2,
          startedAt: '2026-12-24T02:00:00.000Z',
          finishedAt: null,
        },
        { name: 'material', status: 'pending', attempt: 0 },
        { name: 'subtitle', status: 'pending', attempt: 0 },
        { name: 'package', status: 'pending', attempt: 0 },
        { name: 'manual', status: 'pending', attempt: 0 },
        { name: 'result', status: 'pending', attempt: 0 },
      ],
    };
    const api = panelApi(detail);
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="stage-finished-link"]'),
      ).not.toBeNull(),
    );
    expect(
      document.querySelector('[data-testid="stage-finished-environment"]')
        ?.textContent,
    ).toBe('结束 —');
    expect(
      document.querySelector('[data-testid="stage-time-environment"]')
        ?.textContent,
    ).toBe('开始 2026-12-24T01:00:00.000Z');
    expect(
      document.querySelector('[data-testid="stage-time-material"]')
        ?.textContent,
    ).toBe('开始 —');
    expect(
      document.querySelector('[data-testid="stage-finished-material"]')
        ?.textContent,
    ).toBe('结束 —');
    expect(
      document.querySelector('[data-testid="stage-finished-link"]')
        ?.textContent,
    ).toBe('结束 —');
    expect(
      document.querySelector('[data-testid="stage-started-link"]')?.textContent,
    ).toBe('开始于 2026-12-24T02:00:00.000Z');
  });

  it('renders the stage flow as a compact single-line row per stage', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail: PanelDetail = {
      stages: [
        {
          name: 'environment',
          status: 'succeeded',
          startedAt: '2026-12-25T00:00:01.000Z',
          finishedAt: '2026-12-25T00:00:02.000Z',
        },
        {
          name: 'material',
          status: 'pending',
          startedAt: null,
          finishedAt: null,
        },
      ],
    };
    const api = panelApi(detail);
    const container = document.createElement('section');
    document.body.append(container);
    renderTaskPanel(container, withBrowserApi(api));

    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    container
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="stage-item-material"]'),
      ).not.toBeNull(),
    );
    expect(
      container.querySelector('[data-testid="stage-item-material"]')
        ?.textContent,
    ).toContain('下载素材');
    expect(
      container.querySelector('[data-testid="stage-status-material"]')
        ?.textContent,
    ).toBe('待执行');
    const rows = container.querySelectorAll(
      '[data-testid="stage-item-material"] .stage-row',
    );
    expect(rows.length).toBe(1);
    const row = rows[0]!;
    expect(row.textContent).toContain('下载素材');
    expect(row.textContent).toContain('待执行');
    expect(row.textContent).not.toContain('2026-12-25');
    const extras = container.querySelectorAll(
      '[data-testid="stage-item-material"] .stage-extra-filled',
    );
    expect(extras.length).toBe(1);
    const extra = extras[0]!;
    expect(extra.textContent).toContain('开始处理');
    expect(extra.textContent).not.toContain('开始 ');
    expect(extra.textContent).not.toContain('结束 ');
    container.remove();
  });

  it('surfaces deleteVideo failure codes and messages and refreshes the detail (S3)', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail: PanelDetail = {
      stages: [
        { name: 'environment', status: 'succeeded', attempt: 1 },
        { name: 'link', status: 'succeeded', attempt: 1 },
        { name: 'material', status: 'succeeded', attempt: 1 },
        { name: 'subtitle', status: 'pending', attempt: 0 },
        { name: 'package', status: 'pending', attempt: 0 },
        { name: 'manual', status: 'pending', attempt: 0 },
        { name: 'result', status: 'pending', attempt: 0 },
      ],
      paths: { video: 'source/attempt-001/video.mp4' },
    };
    const deleteVideo = vi.fn(async () => ({
      ok: false as const,
      code: 'DELETE_FAILED',
      message: '删除视频文件失败。',
    }));
    const api = panelApi(detail, { deleteVideo });
    renderTaskPanel(document.getElementById('panel') as HTMLElement, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="delete-video"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="delete-video"]')
      ?.click();
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('DELETE_FAILED'),
    );
    expect(document.body.textContent).toContain(
      'DELETE_FAILED: 删除视频文件失败。',
    );
    await vi.waitFor(() => expect(api.getTask).toHaveBeenCalledTimes(2));
  });

  it('shows video title in the task list and refreshes it after link succeeds', async () => {
    vi.useFakeTimers();
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail: PanelDetail = {
      stages: [
        { name: 'environment', status: 'running', attempt: 1 },
        { name: 'link', status: 'pending', attempt: 0 },
      ],
    };
    const longTitle =
      '【漫士】宇宙中找不到外星人，意味着我们的未来很危险'.repeat(3);
    let title = '';
    const api = panelApi(detail);
    api.listTasks.mockImplementation(async () => ({
      tasks: [
        {
          id: 't1',
          bvid: 'BV1pGCHzdErG',
          episodeNumber: 2,
          title,
          currentStage: 'environment',
          createdAt: '2026-12-24T00:00:00.000Z',
        },
      ],
      skipped: [],
    }));
    const container = document.getElementById('panel') as HTMLElement;
    renderTaskPanel(container, api);
    await vi.advanceTimersByTimeAsync(0);
    expect(
      document.querySelector<HTMLButtonElement>('[data-testid="task-item"]')
        ?.textContent,
    ).toBe('BV1pGCHzdErG · P2');
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.advanceTimersByTimeAsync(0);

    title = longTitle;
    await vi.advanceTimersByTimeAsync(1000);
    const refreshedButton = document.querySelector<HTMLButtonElement>(
      '[data-testid="task-item"]',
    );
    expect(refreshedButton?.textContent?.endsWith('…')).toBe(true);
    expect([...(refreshedButton?.textContent ?? '')].length).toBe(61);
    expect(refreshedButton?.title).toBe(longTitle);
    (
      window as unknown as { __taskPanelCleanup?: () => void }
    ).__taskPanelCleanup?.();
    container.remove();
  });

  it('shows an exact short title with full tooltip', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const shortTitle = '【漫士】宇宙中找不到外星人，意味着我们的未来很危险';
    const api = panelApi({ stages: [] });
    api.listTasks.mockResolvedValue({
      tasks: [
        {
          id: 't1',
          bvid: 'BV1pGCHzdErG',
          episodeNumber: 1,
          title: shortTitle,
          currentStage: 'link',
          createdAt: '2026-12-24T00:00:00.000Z',
        },
      ],
      skipped: [],
    });
    const container = document.getElementById('panel') as HTMLElement;
    renderTaskPanel(container, api);
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLButtonElement>('[data-testid="task-item"]')
          ?.textContent,
      ).toBe(shortTitle),
    );
    expect(
      document.querySelector<HTMLButtonElement>('[data-testid="task-item"]')
        ?.title,
    ).toBe(shortTitle);
    (
      window as unknown as { __taskPanelCleanup?: () => void }
    ).__taskPanelCleanup?.();
    container.remove();
  });

  it('marks the active task in the list and moves the marker when another task is opened', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const api = panelApi(SEVEN_PENDING);
    api.listTasks.mockResolvedValue({
      tasks: [
        {
          id: 't1',
          bvid: 'BV1pGCHzdErG',
          episodeNumber: 1,
          title: '任务一',
          currentStage: 'environment',
          createdAt: '2026-12-24T00:00:00.000Z',
        },
        {
          id: 't2',
          bvid: 'BV1pGCHzdErH',
          episodeNumber: 2,
          title: '任务二',
          currentStage: 'link',
          createdAt: '2026-12-24T00:01:00.000Z',
        },
      ],
      skipped: [],
    });
    const container = document.getElementById('panel') as HTMLElement;
    renderTaskPanel(container, api);
    const items = () =>
      Array.from(
        container.querySelectorAll<HTMLButtonElement>(
          '[data-testid="task-item"]',
        ),
      );
    await vi.waitFor(() => expect(items()).toHaveLength(2));
    expect(items()[0]?.dataset.active).toBe('false');
    expect(items()[0]?.getAttribute('aria-current')).toBeNull();

    items()[0]?.click();
    await vi.waitFor(() => expect(items()[0]?.dataset.active).toBe('true'));
    expect(items()[0]?.getAttribute('aria-current')).toBe('true');
    expect(items()[1]?.dataset.active).toBe('false');

    items()[1]?.click();
    await vi.waitFor(() => expect(items()[1]?.dataset.active).toBe('true'));
    expect(items()[1]?.getAttribute('aria-current')).toBe('true');
    expect(items()[0]?.dataset.active).toBe('false');
    expect(items()[0]?.getAttribute('aria-current')).toBeNull();

    (
      window as unknown as { __taskPanelCleanup?: () => void }
    ).__taskPanelCleanup?.();
    container.remove();
  });
});

function taskSummary(
  overrides: Partial<PanelTaskSummary> & { id: string },
): PanelTaskSummary {
  return {
    bvid: 'BV12345678901',
    currentStage: 'environment',
    createdAt: '2026-12-24T00:00:00.000Z',
    ...overrides,
  };
}

function taskMetadata(
  overrides: Partial<TaskVideoMetadata> = {},
): TaskVideoMetadata {
  return {
    status: 'ok',
    fetchedAt: '2026-12-24T00:00:00.000Z',
    lastAttemptAt: '2026-12-24T00:00:00.000Z',
    errorCode: null,
    tid: 1,
    tidV2: 2096,
    mainCategory: '科技',
    subCategory: 'AI学习',
    tags: ['人工智能', '科技猎手', '小白', '额外标签'],
    uploader: 'TechUp',
    publishedAt: '2026-12-20T00:00:00.000Z',
    durationSeconds: 120,
    stats: { views: 10, likes: 2, danmaku: 1 },
    description: '一个简介',
    ...overrides,
  };
}

describe('task panel list organization', () => {
  beforeEach(() => {
    document.body.innerHTML = '<main id="panel"></main>';
  });

  afterEach(() => {
    (
      window as unknown as { __taskPanelCleanup?: () => void }
    ).__taskPanelCleanup?.();
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  async function mountPanel(api: ReturnType<typeof panelApi>) {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const container = document.getElementById('panel') as HTMLElement;
    renderTaskPanel(container, api);
    return container;
  }

  function taskButtons(container: HTMLElement) {
    return Array.from(
      container.querySelectorAll<HTMLButtonElement>(
        '[data-testid="task-item"]',
      ),
    );
  }

  function groupHeaders(container: HTMLElement) {
    return Array.from(
      container.querySelectorAll<HTMLButtonElement>(
        '[data-testid="task-group-header"]',
      ),
    );
  }

  function searchTasks(container: HTMLElement, query: string) {
    const input = container.querySelector<HTMLInputElement>(
      '[data-testid="task-search"]',
    )!;
    input.value = query;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function chooseFilter(container: HTMLElement, testid: string, value: string) {
    const select = container.querySelector<HTMLSelectElement>(
      `[data-testid="${testid}"]`,
    )!;
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  it('labels tasks by displayName, title or default, keeps full tooltip and sibling meta', async () => {
    const longTitle = '长'.repeat(65);
    const api = panelApi({ stages: [] });
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't-display',
          displayName: '自定义名称',
          title: '原始标题',
          metadata: taskMetadata(),
          createdAt: '2026-12-24T00:03:00.000Z',
        }),
        taskSummary({
          id: 't-title',
          title: longTitle,
          createdAt: '2026-12-24T00:02:00.000Z',
        }),
        taskSummary({
          id: 't-default',
          bvid: 'BV1pGCHzdErG',
          episodeNumber: 2,
          createdAt: '2026-12-24T00:01:00.000Z',
        }),
      ],
      skipped: [],
    });
    const container = await mountPanel(api);
    await vi.waitFor(() => expect(taskButtons(container)).toHaveLength(3));
    const buttons = taskButtons(container);
    const display = buttons.find(
      (button) => button.textContent === '自定义名称',
    )!;
    expect(display).toBeDefined();
    expect(display.title).toBe('自定义名称');
    const meta = display.parentElement?.querySelector(
      '[data-testid="task-item-meta"]',
    );
    expect(meta).not.toBeNull();
    expect(meta?.parentElement).toBe(display.parentElement);
    expect(meta?.textContent).toContain('AI学习');
    expect(meta?.textContent).toContain('人工智能');
    expect(meta?.textContent).not.toContain('额外标签');

    const titleButton = buttons.find((button) =>
      (button.textContent ?? '').endsWith('…'),
    )!;
    expect(titleButton).toBeDefined();
    expect([...(titleButton.textContent ?? '')]).toHaveLength(61);
    expect(titleButton.title).toBe(longTitle);
    expect(
      titleButton.parentElement?.querySelector(
        '[data-testid="task-item-meta"]',
      ),
    ).toBeNull();
    expect(
      buttons.some((button) => button.textContent === 'BV1pGCHzdErG · P2'),
    ).toBe(true);
  });

  it('filters locally by case-insensitive search across task and metadata fields without IPC', async () => {
    const api = panelApi({ stages: [] });
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't-match',
          title: 'Rust 异步编程',
          displayName: '我的 AI 笔记',
          bvid: 'BV1AbCdEfGhI',
          metadata: taskMetadata({
            mainCategory: '科技',
            subCategory: 'AI学习',
            uploader: 'TechUp',
            tags: ['RustLang', '人工智能'],
          }),
        }),
        taskSummary({
          id: 't-other',
          title: 'Cooking',
          bvid: 'BV1zzzzzzzzz',
          metadata: taskMetadata({
            mainCategory: '生活',
            subCategory: '美食',
            uploader: 'Chef',
            tags: ['Food'],
          }),
        }),
        taskSummary({
          id: 't-plain',
          title: 'Alpha',
          bvid: 'BV1NoMeta0001',
          createdAt: '2026-12-23T00:00:00.000Z',
        }),
      ],
      skipped: [],
    });
    const container = await mountPanel(api);
    await vi.waitFor(() => expect(taskButtons(container)).toHaveLength(3));
    expect(api.listTasks).toHaveBeenCalledTimes(1);

    for (const query of [
      'RUST',
      'techup',
      'ai学习',
      '我的 ai',
      'rustlang',
      'bv1abc',
    ]) {
      searchTasks(container, query);
      await vi.waitFor(() => expect(taskButtons(container)).toHaveLength(1));
      expect(taskButtons(container)[0]?.title).toBe('我的 AI 笔记');
    }
    for (const query of ['美食', '生活', 'food']) {
      searchTasks(container, query);
      await vi.waitFor(() => expect(taskButtons(container)).toHaveLength(1));
      expect(taskButtons(container)[0]?.title).toBe('Cooking');
    }

    searchTasks(container, 'customname');
    await vi.waitFor(() => expect(taskButtons(container)).toHaveLength(0));

    searchTasks(container, 'bv1nometa');
    await vi.waitFor(() => expect(taskButtons(container)).toHaveLength(1));
    expect(taskButtons(container)[0]?.textContent).toBe('Alpha');

    searchTasks(container, '   ');
    await vi.waitFor(() => expect(taskButtons(container)).toHaveLength(3));
    expect(api.listTasks).toHaveBeenCalledTimes(1);
    expect(api.getTask).not.toHaveBeenCalled();
  });

  it('combines main category, linked subcategory and five-state filters and clears back to all', async () => {
    const api = panelApi({ stages: [] });
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          title: 'One',
          status: 'completed',
          metadata: taskMetadata({
            mainCategory: '科技',
            subCategory: 'AI学习',
          }),
        }),
        taskSummary({
          id: 't2',
          title: 'Two',
          status: 'failed',
          metadata: taskMetadata({
            mainCategory: '科技',
            subCategory: '编程',
          }),
        }),
        taskSummary({
          id: 't3',
          title: 'Three',
          status: 'running',
          metadata: taskMetadata({
            mainCategory: '生活',
            subCategory: '美食',
          }),
        }),
        taskSummary({
          id: 't4',
          title: 'Four',
          status: 'pending',
        }),
        taskSummary({
          id: 't5',
          title: 'Five',
          status: 'needs_user',
          metadata: taskMetadata({
            mainCategory: '科技',
            subCategory: 'AI学习',
          }),
        }),
      ],
      skipped: [],
    });
    const container = await mountPanel(api);
    await vi.waitFor(() => expect(taskButtons(container)).toHaveLength(5));

    const mainOptions = Array.from(
      container.querySelectorAll<HTMLOptionElement>(
        '[data-testid="task-filter-main-category"] option',
      ),
    );
    expect(mainOptions.map((option) => option.value)).toEqual([
      '',
      '科技',
      '生活',
      '未分类',
    ]);
    const statusOptions = Array.from(
      container.querySelectorAll<HTMLOptionElement>(
        '[data-testid="task-filter-status"] option',
      ),
    );
    expect(
      statusOptions.map((option) => [option.value, option.textContent]),
    ).toEqual([
      ['', '全部'],
      ['pending', '待执行'],
      ['running', '执行中'],
      ['failed', '失败'],
      ['needs_user', '需处理'],
      ['completed', '已完成'],
    ]);

    chooseFilter(container, 'task-filter-main-category', '科技');
    await vi.waitFor(() =>
      expect(
        taskButtons(container).map((button) => button.textContent),
      ).toEqual(['One', 'Two', 'Five']),
    );
    const subOptions = Array.from(
      container.querySelectorAll<HTMLOptionElement>(
        '[data-testid="task-filter-sub-category"] option',
      ),
    );
    expect(subOptions.map((option) => option.value)).toEqual([
      '',
      '编程',
      'AI学习',
    ]);

    chooseFilter(container, 'task-filter-sub-category', 'AI学习');
    chooseFilter(container, 'task-filter-status', 'completed');
    await vi.waitFor(() => expect(taskButtons(container)).toHaveLength(1));
    expect(taskButtons(container)[0]?.textContent).toBe('One');

    searchTasks(container, 'five');
    await vi.waitFor(() => expect(taskButtons(container)).toHaveLength(0));
    searchTasks(container, 'one');
    await vi.waitFor(() => expect(taskButtons(container)).toHaveLength(1));
    expect(taskButtons(container)[0]?.textContent).toBe('One');

    container
      .querySelector<HTMLButtonElement>('[data-testid="task-filter-clear"]')
      ?.click();
    await vi.waitFor(() => expect(taskButtons(container)).toHaveLength(5));
    expect(
      container.querySelector<HTMLInputElement>('[data-testid="task-search"]')
        ?.value,
    ).toBe('');
    expect(
      container.querySelector<HTMLSelectElement>(
        '[data-testid="task-filter-main-category"]',
      )?.value,
    ).toBe('');
    expect(
      container.querySelector<HTMLSelectElement>(
        '[data-testid="task-filter-sub-category"]',
      )?.value,
    ).toBe('');
    expect(
      container.querySelector<HTMLSelectElement>(
        '[data-testid="task-filter-status"]',
      )?.value,
    ).toBe('');

    chooseFilter(container, 'task-filter-sub-category', '编程');
    await vi.waitFor(() => expect(taskButtons(container)).toHaveLength(1));
    chooseFilter(container, 'task-filter-main-category', '生活');
    await vi.waitFor(() => expect(taskButtons(container)).toHaveLength(1));
    expect(taskButtons(container)[0]?.textContent).toBe('Three');
    expect(
      container.querySelector<HTMLSelectElement>(
        '[data-testid="task-filter-sub-category"]',
      )?.value,
    ).toBe('');
  });

  it('groups by main category with uncategorized last and remembers collapse only in the panel session', async () => {
    const api = panelApi({ stages: [] });
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          title: 'Alpha 1',
          status: 'completed',
          metadata: taskMetadata({ mainCategory: 'Alpha', subCategory: 'A' }),
          createdAt: '2026-12-24T00:03:00.000Z',
        }),
        taskSummary({
          id: 't2',
          title: '未分类 1',
          status: 'pending',
          createdAt: '2026-12-24T00:02:00.000Z',
        }),
        taskSummary({
          id: 't3',
          title: 'Beta 1',
          status: 'completed',
          metadata: taskMetadata({ mainCategory: 'Beta', subCategory: 'B' }),
          createdAt: '2026-12-24T00:01:30.000Z',
        }),
        taskSummary({
          id: 't4',
          title: 'Alpha 2',
          status: 'failed',
          metadata: taskMetadata({ mainCategory: 'Alpha', subCategory: 'A' }),
          createdAt: '2026-12-24T00:01:00.000Z',
        }),
      ],
      skipped: [],
    });
    const container = await mountPanel(api);
    await vi.waitFor(() => expect(taskButtons(container)).toHaveLength(4));
    const headers = groupHeaders(container);
    expect(headers.map((header) => header.textContent)).toEqual([
      'Alpha (2)',
      'Beta (1)',
      '未分类 (1)',
    ]);
    expect(
      headers.every(
        (header) => header.getAttribute('aria-expanded') === 'true',
      ),
    ).toBe(true);
    const alphaGroup = headers[0]!.closest('li')!;
    expect(
      Array.from(
        alphaGroup.querySelectorAll<HTMLButtonElement>(
          '[data-testid="task-item"]',
        ),
      ).map((button) => button.textContent),
    ).toEqual(['Alpha 1', 'Alpha 2']);

    headers[0]!.click();
    expect(groupHeaders(container)[0]?.getAttribute('aria-expanded')).toBe(
      'false',
    );
    expect(taskButtons(container).map((button) => button.textContent)).toEqual([
      'Beta 1',
      '未分类 1',
    ]);

    chooseFilter(container, 'task-filter-status', 'completed');
    await vi.waitFor(() =>
      expect(
        groupHeaders(container).map((header) => header.textContent),
      ).toEqual(['Alpha (1)', 'Beta (1)']),
    );
    expect(groupHeaders(container)[0]?.getAttribute('aria-expanded')).toBe(
      'false',
    );
    expect(taskButtons(container).map((button) => button.textContent)).toEqual([
      'Beta 1',
    ]);

    container
      .querySelector<HTMLButtonElement>('[data-testid="task-filter-clear"]')
      ?.click();
    await vi.waitFor(() => expect(groupHeaders(container)).toHaveLength(3));
    expect(groupHeaders(container)[0]?.getAttribute('aria-expanded')).toBe(
      'false',
    );

    (
      window as unknown as { __taskPanelCleanup?: () => void }
    ).__taskPanelCleanup?.();
    document.body.innerHTML = '<main id="panel"></main>';
    const rebuilt = await mountPanel(api);
    await vi.waitFor(() => expect(groupHeaders(rebuilt)).toHaveLength(3));
    expect(groupHeaders(rebuilt)[0]?.getAttribute('aria-expanded')).toBe(
      'true',
    );
    expect(taskButtons(rebuilt)).toHaveLength(4);
  });
});

describe('task panel detail metadata', () => {
  beforeEach(() => {
    document.body.innerHTML = '<main id="panel"></main>';
  });

  afterEach(() => {
    (
      window as unknown as { __taskPanelCleanup?: () => void }
    ).__taskPanelCleanup?.();
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  async function openTask(
    detail: PanelDetail,
    api: ReturnType<typeof panelApi>,
    taskId = 't1',
  ) {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const container = document.getElementById('panel') as HTMLElement;
    renderTaskPanel(container, api);
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    const buttons = Array.from(
      container.querySelectorAll<HTMLButtonElement>(
        '[data-testid="task-item"]',
      ),
    );
    const button =
      buttons.find((entry) => entry.dataset.taskId === taskId) ?? buttons[0];
    button?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]'),
      ).not.toBeNull(),
    );
    return container;
  }

  function cardField(container: HTMLElement, testid: string): string | null {
    return (
      container.querySelector(`[data-testid="${testid}"]`)?.textContent ?? null
    );
  }

  it('shows the full detail name and metadata card fields as text before the stages', async () => {
    const longName = '完整任务名称'.repeat(12);
    const detail: PanelDetail = {
      ...SEVEN_PENDING,
      displayName: longName,
      metadata: taskMetadata({
        description: '<img src=x onerror=alert(1)> 简介文本',
      }),
      source: {
        bvid: 'BV1pGCHzdErG',
        episodeNumber: 2,
        durationSeconds: 120,
        title: '原始标题',
        uploader: 'TechUp',
      },
    };
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: 'BV1pGCHzdErG',
          displayName: longName,
          title: '原始标题',
          metadata: taskMetadata(),
        }),
      ],
      skipped: [],
    });
    const container = await openTask(detail, api);
    const detailName = container.querySelector(
      '[data-testid="task-detail-name"]',
    );
    expect(detailName?.tagName).toBe('H2');
    expect(detailName?.textContent).toBe(longName);

    const card = container.querySelector(
      'section[data-testid="task-metadata-card"]',
    );
    expect(card).not.toBeNull();
    const stageList = container.querySelector('.stage-list');
    expect(
      card!.compareDocumentPosition(stageList!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    expect(cardField(container, 'metadata-main-category')).toBe('科技');
    expect(cardField(container, 'metadata-sub-category')).toBe('AI学习');
    expect(cardField(container, 'metadata-tags')).toBe(
      '人工智能 / 科技猎手 / 小白 / 额外标签',
    );
    expect(cardField(container, 'metadata-uploader')).toBe('TechUp');
    expect(cardField(container, 'metadata-published-at')).toBe(
      '2026-12-20T00:00:00.000Z',
    );
    expect(cardField(container, 'metadata-duration')).toBe('02:00');
    expect(cardField(container, 'metadata-stats-views')).toBe('10');
    expect(cardField(container, 'metadata-stats-likes')).toBe('2');
    expect(cardField(container, 'metadata-stats-danmaku')).toBe('1');
    expect(cardField(container, 'metadata-description')).toBe(
      '<img src=x onerror=alert(1)> 简介文本',
    );
    expect(card!.querySelector('img')).toBeNull();
    expect(
      container.querySelector('[data-testid="metadata-description-toggle"]'),
    ).toBeNull();
    expect(
      container.querySelector('[data-testid="stage-item-material"]'),
    ).not.toBeNull();
  });

  it('falls back to the source title and then the default label for the detail name', async () => {
    const longTitle = '源标题'.repeat(20);
    const titled: PanelDetail = {
      ...SEVEN_PENDING,
      source: {
        bvid: 'BV1pGCHzdErG',
        episodeNumber: 2,
        durationSeconds: null,
        title: longTitle,
      },
    };
    const firstApi = panelApi(titled);
    const first = await openTask(titled, firstApi);
    expect(
      first.querySelector('[data-testid="task-detail-name"]')?.textContent,
    ).toBe(longTitle);

    (
      window as unknown as { __taskPanelCleanup?: () => void }
    ).__taskPanelCleanup?.();
    document.body.innerHTML = '<main id="panel"></main>';
    const fallback: PanelDetail = {
      ...SEVEN_PENDING,
      source: {
        bvid: 'BV1pGCHzdErG',
        episodeNumber: 2,
        durationSeconds: null,
        title: '',
      },
    };
    const secondApi = panelApi(fallback);
    const second = await openTask(fallback, secondApi);
    expect(
      second.querySelector('[data-testid="task-detail-name"]')?.textContent,
    ).toBe('BV1pGCHzdErG · P2');
  });

  it('uses placeholders and omits the subcategory row when fields are missing', async () => {
    const detail: PanelDetail = {
      ...SEVEN_PENDING,
      metadata: taskMetadata({
        mainCategory: '',
        subCategory: null,
        tags: ['  ', ''],
        uploader: null,
        publishedAt: null,
        durationSeconds: null,
        stats: null,
        description: '   ',
      }),
      source: {
        bvid: 'BV1pGCHzdErG',
        episodeNumber: 2,
        durationSeconds: null,
        title: '',
      },
    };
    const api = panelApi(detail);
    const container = await openTask(detail, api);
    expect(cardField(container, 'metadata-main-category')).toBe('未分类');
    expect(
      container.querySelector('[data-testid="metadata-sub-category"]'),
    ).toBeNull();
    expect(cardField(container, 'metadata-tags')).toBe('无标签');
    expect(cardField(container, 'metadata-uploader')).toBe('—');
    expect(cardField(container, 'metadata-published-at')).toBe('—');
    expect(cardField(container, 'metadata-duration')).toBe('—');
    expect(cardField(container, 'metadata-stats-views')).toBe('—');
    expect(cardField(container, 'metadata-stats-likes')).toBe('—');
    expect(cardField(container, 'metadata-stats-danmaku')).toBe('—');
    expect(cardField(container, 'metadata-description')).toBe('无简介');
  });

  it('truncates long descriptions by code points and resets expansion when switching tasks', async () => {
    const longDescription = '😀'.repeat(170);
    const firstDetail: PanelDetail = {
      ...SEVEN_PENDING,
      metadata: taskMetadata({ description: longDescription }),
    };
    const secondDetail: PanelDetail = {
      ...SEVEN_PENDING,
      metadata: taskMetadata({ description: '第二个任务的简介' }),
    };
    const api = panelApi(firstDetail);
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({ id: 't1', title: 'Task 1' }),
        taskSummary({ id: 't2', title: 'Task 2' }),
      ],
      skipped: [],
    });
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 't2' ? secondDetail : firstDetail,
    }));
    const container = await openTask(firstDetail, api);
    const expectedPreview = `${[...longDescription].slice(0, 160).join('')}…`;
    expect(cardField(container, 'metadata-description')).toBe(expectedPreview);
    const toggle = container.querySelector<HTMLButtonElement>(
      '[data-testid="metadata-description-toggle"]',
    );
    expect(toggle?.textContent).toBe('展开');
    toggle!.click();
    expect(cardField(container, 'metadata-description')).toBe(longDescription);
    expect(
      container.querySelector('[data-testid="metadata-description-toggle"]')
        ?.textContent,
    ).toBe('收起');
    container
      .querySelector<HTMLButtonElement>(
        '[data-testid="metadata-description-toggle"]',
      )
      ?.click();
    expect(cardField(container, 'metadata-description')).toBe(expectedPreview);
    expect(
      container.querySelector('[data-testid="metadata-description-toggle"]')
        ?.textContent,
    ).toBe('展开');

    container
      .querySelectorAll<HTMLButtonElement>('[data-testid="task-item"]')[1]
      ?.click();
    await vi.waitFor(() =>
      expect(cardField(container, 'metadata-description')).toBe(
        '第二个任务的简介',
      ),
    );
    container
      .querySelectorAll<HTMLButtonElement>('[data-testid="task-item"]')[0]
      ?.click();
    await vi.waitFor(() =>
      expect(cardField(container, 'metadata-description')).toBe(
        expectedPreview,
      ),
    );
    expect(
      container.querySelector('[data-testid="metadata-description-toggle"]')
        ?.textContent,
    ).toBe('展开');
  });

  it('shows empty metadata and a failed hint while keeping cached fields', async () => {
    const emptyDetail: PanelDetail = { ...SEVEN_PENDING };
    const emptyApi = panelApi(emptyDetail);
    const first = await openTask(emptyDetail, emptyApi);
    expect(
      first.querySelector('[data-testid="task-metadata-card"]')?.textContent,
    ).toContain('暂无视频信息');
    expect(
      first.querySelector<HTMLButtonElement>('[data-testid="metadata-refresh"]')
        ?.textContent,
    ).toBe('刷新信息');
    expect(
      first
        .querySelector('[data-testid="metadata-refresh"]')
        ?.hasAttribute('disabled'),
    ).toBe(false);
    expect(first.querySelector('[data-testid="metadata-status"]')).toBeNull();
    expect(
      first.querySelector('[data-testid="stage-item-material"]'),
    ).not.toBeNull();

    (
      window as unknown as { __taskPanelCleanup?: () => void }
    ).__taskPanelCleanup?.();
    document.body.innerHTML = '<main id="panel"></main>';
    const failedMeta = taskMetadata({
      status: 'failed',
      errorCode: 'METADATA_FETCH_FAILED',
      lastAttemptAt: '2026-12-25T00:00:00.000Z',
    });
    const failedDetail: PanelDetail = {
      ...SEVEN_PENDING,
      metadata: failedMeta,
    };
    const failedApi = panelApi(failedDetail);
    failedApi.listTasks.mockResolvedValue({
      tasks: [taskSummary({ id: 't1', metadata: failedMeta })],
      skipped: [],
    });
    const second = await openTask(failedDetail, failedApi);
    expect(cardField(second, 'metadata-status')).toBe(
      '信息获取失败，可点击「刷新信息」重试',
    );
    expect(cardField(second, 'metadata-uploader')).toBe('TechUp');
    expect(cardField(second, 'metadata-main-category')).toBe('科技');
  });

  it('disables the refresh button while refreshing and reloads detail and list on success', async () => {
    const emptyDetail: PanelDetail = { ...SEVEN_PENDING };
    let currentDetail = emptyDetail;
    const refreshedDetail: PanelDetail = {
      ...SEVEN_PENDING,
      metadata: taskMetadata({ uploader: 'NewUp' }),
    };
    let resolveRefresh!: (value: { ok: true; task: PanelDetail }) => void;
    const refreshPromise = new Promise<{
      ok: true;
      task: PanelDetail;
    }>((resolve) => {
      resolveRefresh = resolve;
    });
    const api = panelApi(emptyDetail, {
      refreshTaskMetadata: () => refreshPromise,
    });
    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: currentDetail,
    }));
    api.listTasks.mockImplementation(async () => ({
      tasks: [
        taskSummary({
          id: 't1',
          title: 'Task',
          ...(currentDetail.metadata
            ? { metadata: currentDetail.metadata }
            : {}),
        }),
      ],
      skipped: [],
    }));
    const container = await openTask(emptyDetail, api);
    expect(
      container.querySelector('[data-testid="task-metadata-card"]')
        ?.textContent,
    ).toContain('暂无视频信息');
    const getCallsBefore = api.getTask.mock.calls.length;
    const listCallsBefore = api.listTasks.mock.calls.length;
    const refreshButton = container.querySelector<HTMLButtonElement>(
      '[data-testid="metadata-refresh"]',
    )!;
    refreshButton.click();
    expect(api.refreshTaskMetadata).toHaveBeenCalledWith('t1');
    expect(refreshButton.disabled).toBe(true);
    expect(refreshButton.textContent).toBe('刷新中…');
    currentDetail = refreshedDetail;
    resolveRefresh({ ok: true, task: refreshedDetail });
    await vi.waitFor(() =>
      expect(cardField(container, 'metadata-uploader')).toBe('NewUp'),
    );
    expect(api.getTask.mock.calls.length).toBeGreaterThan(getCallsBefore);
    expect(api.listTasks.mock.calls.length).toBeGreaterThan(listCallsBefore);
    expect(
      container.querySelector<HTMLButtonElement>(
        '[data-testid="metadata-refresh"]',
      )?.disabled,
    ).toBe(false);
    expect(
      container.querySelector<HTMLButtonElement>(
        '[data-testid="metadata-refresh"]',
      )?.textContent,
    ).toBe('刷新信息');
  });

  it('shows METADATA_FETCH_FAILED on refresh failure and reloads the persisted failure while keeping cache', async () => {
    const cachedMetadata = taskMetadata();
    let currentDetail: PanelDetail = {
      ...SEVEN_PENDING,
      metadata: cachedMetadata,
    };
    const api = panelApi(currentDetail, {
      refreshTaskMetadata: vi.fn(async () => {
        currentDetail = {
          ...currentDetail,
          metadata: {
            ...cachedMetadata,
            status: 'failed',
            errorCode: 'METADATA_FETCH_FAILED',
            lastAttemptAt: '2026-12-25T00:00:00.000Z',
          },
        };
        return {
          ok: false as const,
          code: 'METADATA_FETCH_FAILED',
          message: '视频信息获取失败。',
        };
      }),
    });
    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: currentDetail,
    }));
    api.listTasks.mockImplementation(async () => ({
      tasks: [
        taskSummary({
          id: 't1',
          metadata: currentDetail.metadata ?? cachedMetadata,
        }),
      ],
      skipped: [],
    }));
    const container = await openTask(currentDetail, api);
    const getCallsBefore = api.getTask.mock.calls.length;
    const listCallsBefore = api.listTasks.mock.calls.length;
    container
      .querySelector<HTMLButtonElement>('[data-testid="metadata-refresh"]')
      ?.click();
    await vi.waitFor(() =>
      expect(cardField(container, 'metadata-status')).toBe(
        '信息获取失败，可点击「刷新信息」重试',
      ),
    );
    expect(api.refreshTaskMetadata).toHaveBeenCalledWith('t1');
    expect(
      container.querySelector('[data-testid="task-error"]')?.textContent,
    ).toContain('METADATA_FETCH_FAILED');
    expect(api.getTask.mock.calls.length).toBeGreaterThan(getCallsBefore);
    expect(api.listTasks.mock.calls.length).toBeGreaterThan(listCallsBefore);
    expect(cardField(container, 'metadata-uploader')).toBe('TechUp');
    expect(cardField(container, 'metadata-main-category')).toBe('科技');
  });

  it('polls metadata independently and reloads the open detail when the summary changes', async () => {
    vi.useFakeTimers();
    let summaryMetadata: TaskVideoMetadata | undefined = undefined;
    let currentDetail: PanelDetail = { ...SEVEN_PENDING };
    let currentDisplayName: string | undefined = undefined;
    const api = panelApi(currentDetail);
    api.listTasks.mockImplementation(async () => ({
      tasks: [
        taskSummary({
          id: 't1',
          title: 'Old title',
          ...(currentDisplayName ? { displayName: currentDisplayName } : {}),
          ...(summaryMetadata ? { metadata: summaryMetadata } : {}),
        }),
      ],
      skipped: [],
    }));
    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: currentDetail,
    }));
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const container = document.getElementById('panel') as HTMLElement;
    renderTaskPanel(container, api);
    await vi.advanceTimersByTimeAsync(0);
    container
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(
      container.querySelector('[data-testid="task-metadata-card"]')
        ?.textContent,
    ).toContain('暂无视频信息');
    const listCalls = api.listTasks.mock.calls.length;
    const getCalls = api.getTask.mock.calls.length;

    await vi.advanceTimersByTimeAsync(1000);
    expect(api.listTasks.mock.calls.length).toBe(listCalls + 1);
    expect(api.getTask.mock.calls.length).toBe(getCalls);

    currentDisplayName = '后台新名称';
    summaryMetadata = taskMetadata({ uploader: 'NewUp' });
    currentDetail = {
      ...SEVEN_PENDING,
      displayName: currentDisplayName,
      metadata: summaryMetadata,
    };
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(0);
    expect(cardField(container, 'metadata-uploader')).toBe('NewUp');
    expect(
      container.querySelector('[data-testid="task-detail-name"]')?.textContent,
    ).toBe('后台新名称');
    expect(api.getTask.mock.calls.length).toBe(getCalls + 1);

    const listCallsAfterMetadata = api.listTasks.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(api.listTasks.mock.calls.length).toBe(listCallsAfterMetadata);

    (
      window as unknown as { __taskPanelCleanup?: () => void }
    ).__taskPanelCleanup?.();
    await vi.advanceTimersByTimeAsync(5000);
    expect(api.listTasks.mock.calls.length).toBe(listCallsAfterMetadata);
  });

  it('keeps metadata polling after stage polling stops and clears both timers on cleanup', async () => {
    vi.useFakeTimers();
    const running: PanelDetail = {
      stages: [
        { name: 'environment', status: 'succeeded', code: null, message: null },
        { name: 'link', status: 'succeeded', code: null, message: null },
        { name: 'material', status: 'running', code: null, message: null },
        ...['subtitle', 'package', 'manual', 'result'].map((name) => ({
          name,
          status: 'pending',
          code: null,
          message: null,
        })),
      ],
    };
    const finished: PanelDetail = {
      stages: [
        { name: 'environment', status: 'succeeded', code: null, message: null },
        { name: 'link', status: 'succeeded', code: null, message: null },
        { name: 'material', status: 'succeeded', code: null, message: null },
        ...['subtitle', 'package', 'manual', 'result'].map((name) => ({
          name,
          status: 'pending',
          code: null,
          message: null,
        })),
      ],
    };
    const api = panelApi(running);
    let currentDetail = running;
    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: currentDetail,
    }));
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const container = document.getElementById('panel') as HTMLElement;
    renderTaskPanel(container, api);
    await vi.advanceTimersByTimeAsync(0);
    container
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.getTask).toHaveBeenCalledTimes(1);

    currentDetail = finished;
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(0);
    const getCallsAfterStageStop = api.getTask.mock.calls.length;
    const listCallsAfterStageStop = api.listTasks.mock.calls.length;
    expect(getCallsAfterStageStop).toBeGreaterThanOrEqual(2);

    await vi.advanceTimersByTimeAsync(5000);
    expect(api.getTask.mock.calls.length).toBe(getCallsAfterStageStop);
    expect(api.listTasks.mock.calls.length).toBeGreaterThan(
      listCallsAfterStageStop,
    );

    (
      window as unknown as { __taskPanelCleanup?: () => void }
    ).__taskPanelCleanup?.();
    const listCallsBeforeCleanup = api.listTasks.mock.calls.length;
    const getCallsBeforeCleanup = api.getTask.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(api.listTasks.mock.calls.length).toBe(listCallsBeforeCleanup);
    expect(api.getTask.mock.calls.length).toBe(getCallsBeforeCleanup);
  });

  it('stops metadata polling after 120 seconds without metadata progress and restarts on manual refresh', async () => {
    vi.useFakeTimers();
    const detail: PanelDetail = { ...SEVEN_PENDING };
    const api = panelApi(detail);
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const container = document.getElementById('panel') as HTMLElement;
    renderTaskPanel(container, api);
    await vi.advanceTimersByTimeAsync(0);
    container
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.advanceTimersByTimeAsync(0);

    await vi.advanceTimersByTimeAsync(120000);
    const listCallsAfterTimeout = api.listTasks.mock.calls.length;
    const getCallsAfterTimeout = api.getTask.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(api.listTasks.mock.calls.length).toBe(listCallsAfterTimeout);
    expect(api.getTask.mock.calls.length).toBe(getCallsAfterTimeout);

    container
      .querySelector<HTMLButtonElement>('[data-testid="metadata-refresh"]')
      ?.click();
    await vi.advanceTimersByTimeAsync(0);
    const listCallsAfterManual = api.listTasks.mock.calls.length;
    await vi.advanceTimersByTimeAsync(1000);
    expect(api.listTasks.mock.calls.length).toBe(listCallsAfterManual + 1);
  });
});

type PanelListResult = {
  tasks: PanelTaskSummary[];
  skipped: Array<{ path: string; reason: string }>;
};

function actionDetail(overrides: Partial<PanelDetail> = {}): PanelDetail {
  return {
    ...SEVEN_PENDING,
    metadata: taskMetadata(),
    source: {
      bvid: 'BV1pGCHzdErG',
      episodeNumber: 2,
      durationSeconds: 120,
      title: '原始标题',
      uploader: 'TechUp',
    },
    ...overrides,
  };
}

function actionSummary(
  id = 't1',
  overrides: Partial<PanelTaskSummary> = {},
): PanelTaskSummary {
  return taskSummary({
    id,
    bvid: 'BV1pGCHzdErG',
    episodeNumber: 2,
    title: '原始标题',
    metadata: taskMetadata(),
    ...overrides,
  });
}

describe('task panel task actions', () => {
  beforeEach(() => {
    document.body.innerHTML = '<main id="panel"></main>';
  });

  afterEach(() => {
    (
      window as unknown as { __taskPanelCleanup?: () => void }
    ).__taskPanelCleanup?.();
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  async function mountActions(
    api: ReturnType<typeof panelApi>,
    hooks?: {
      onActiveTaskChange?: (
        taskId: string | null,
        chunkCount: number | null,
      ) => void;
    },
  ) {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const container = document.getElementById('panel') as HTMLElement;
    renderTaskPanel(container, api, hooks);
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    return container;
  }

  function taskButton(container: HTMLElement, index = 0) {
    return Array.from(
      container.querySelectorAll<HTMLButtonElement>(
        '[data-testid="task-item"]',
      ),
    )[index]!;
  }

  function actionField(container: HTMLElement, testid: string) {
    return container.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
  }

  it('shows task actions only for a selected task and renames inline, cancels with Escape, and clears to default', async () => {
    const detail = actionDetail();
    const baseSummary = actionSummary();
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [baseSummary],
      skipped: [],
    });
    api.renameTask.mockImplementation(
      async (_taskId: string, displayName: string) => {
        const normalized = displayName.trim();
        return normalized
          ? {
              ok: true as const,
              task: { ...baseSummary, displayName: normalized },
            }
          : { ok: true as const, task: { ...baseSummary } };
      },
    );
    const container = await mountActions(api);
    expect(actionField(container, 'task-actions')).toBeNull();
    expect(actionField(container, 'task-rename')).toBeNull();
    expect(actionField(container, 'task-delete')).toBeNull();

    taskButton(container).click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-detail-name')).not.toBeNull(),
    );
    const actions = actionField(container, 'task-actions');
    expect(actions).not.toBeNull();
    expect(actionField(container, 'task-rename')?.textContent).toBe('重命名');
    expect(actionField(container, 'task-delete')?.textContent).toBe('删除任务');

    actionField(container, 'task-rename')?.click();
    const input = container.querySelector<HTMLInputElement>(
      '[data-testid="task-rename-input"]',
    )!;
    expect(input.value).toBe('');
    expect(input.placeholder).toBe('原始标题');
    expect(actionField(container, 'task-rename-save')?.textContent).toBe(
      '保存',
    );
    expect(actionField(container, 'task-rename-cancel')?.textContent).toBe(
      '取消',
    );

    input.value = '新名称';
    input.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      }),
    );
    await vi.waitFor(() =>
      expect(api.renameTask).toHaveBeenCalledWith('t1', '新名称'),
    );
    await vi.waitFor(() =>
      expect(taskButton(container).textContent).toBe('新名称'),
    );
    expect(taskButton(container).title).toBe('新名称');
    expect(actionField(container, 'task-detail-name')?.textContent).toBe(
      '新名称',
    );
    expect(actionField(container, 'task-rename-input')).toBeNull();

    actionField(container, 'task-rename')?.click();
    const secondInput = container.querySelector<HTMLInputElement>(
      '[data-testid="task-rename-input"]',
    )!;
    expect(secondInput.value).toBe('新名称');
    secondInput.value = '取消改名';
    secondInput.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(actionField(container, 'task-rename-input')).toBeNull();
    expect(api.renameTask).toHaveBeenCalledTimes(1);
    expect(taskButton(container).textContent).toBe('新名称');
    expect(actionField(container, 'task-detail-name')?.textContent).toBe(
      '新名称',
    );

    actionField(container, 'task-rename')?.click();
    const clearInput = container.querySelector<HTMLInputElement>(
      '[data-testid="task-rename-input"]',
    )!;
    clearInput.value = '';
    actionField(container, 'task-rename-save')?.click();
    await vi.waitFor(() =>
      expect(api.renameTask).toHaveBeenLastCalledWith('t1', ''),
    );
    await vi.waitFor(() =>
      expect(taskButton(container).textContent).toBe('原始标题'),
    );
    expect(taskButton(container).title).toBe('原始标题');
    expect(actionField(container, 'task-detail-name')?.textContent).toBe(
      '原始标题',
    );
  });

  it('keeps the inline editor and shows INVALID_DISPLAY_NAME when rename fails', async () => {
    const detail = actionDetail();
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [actionSummary()],
      skipped: [],
    });
    api.renameTask.mockResolvedValue({
      ok: false,
      code: 'INVALID_DISPLAY_NAME',
      message: '显示名称不合法。',
    });
    const container = await mountActions(api);
    taskButton(container).click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-rename')).not.toBeNull(),
    );
    actionField(container, 'task-rename')?.click();
    const input = container.querySelector<HTMLInputElement>(
      '[data-testid="task-rename-input"]',
    )!;
    input.value = '非法名称';
    actionField(container, 'task-rename-save')?.click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-error')?.textContent).toContain(
        'INVALID_DISPLAY_NAME: 显示名称不合法。',
      ),
    );
    expect(actionField(container, 'task-rename-input')).not.toBeNull();
    expect(
      container.querySelector<HTMLInputElement>(
        '[data-testid="task-rename-input"]',
      )?.value,
    ).toBe('非法名称');
    expect(actionField(container, 'task-rename-save')).not.toBeNull();
    expect(taskButton(container).textContent).toBe('原始标题');
    expect(actionField(container, 'task-detail-name')?.textContent).toBe(
      '原始标题',
    );
  });

  it('cancels delete without IPC, blocks STAGE_BUSY, and keeps confirmation state on failure', async () => {
    const detail = actionDetail();
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [actionSummary()],
      skipped: [],
    });
    api.deleteTask.mockResolvedValue({
      ok: false,
      code: 'STAGE_BUSY',
      message: '任务正在运行。',
    });
    const container = await mountActions(api);
    taskButton(container).click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-delete')).not.toBeNull(),
    );

    actionField(container, 'task-delete')?.click();
    expect(
      actionField(container, 'task-delete-warning')?.textContent,
    ).toContain('不可恢复');
    expect(actionField(container, 'task-delete-confirm')?.textContent).toBe(
      '确认删除',
    );
    expect(actionField(container, 'task-delete-cancel')?.textContent).toBe(
      '取消',
    );
    expect(api.deleteTask).not.toHaveBeenCalled();

    actionField(container, 'task-delete-cancel')?.click();
    expect(actionField(container, 'task-delete-confirm')).toBeNull();
    expect(actionField(container, 'task-rename')).not.toBeNull();
    expect(api.deleteTask).not.toHaveBeenCalled();
    expect(taskButton(container).textContent).toBe('原始标题');
    expect(actionField(container, 'task-detail-name')?.textContent).toBe(
      '原始标题',
    );

    actionField(container, 'task-delete')?.click();
    actionField(container, 'task-delete-confirm')?.click();
    await vi.waitFor(() => expect(api.deleteTask).toHaveBeenCalledWith('t1'));
    await vi.waitFor(() =>
      expect(actionField(container, 'task-error')?.textContent).toContain(
        'STAGE_BUSY: 任务正在运行。',
      ),
    );
    expect(taskButton(container).textContent).toBe('原始标题');
    expect(actionField(container, 'task-detail-name')?.textContent).toBe(
      '原始标题',
    );
    expect(actionField(container, 'task-delete-confirm')).not.toBeNull();
  });

  it('deletes the confirmed task, clears detail, notifies hooks, and blocks stale list responses from re-adding it', async () => {
    const detail = actionDetail();
    const first = actionSummary();
    const second = actionSummary('t2', {
      title: '第二个任务',
      bvid: 'BV1pGCHzdErH',
      episodeNumber: 1,
    });
    const api = panelApi(detail);
    let resolveStaleList!: (value: PanelListResult) => void;
    const staleListPromise = new Promise<PanelListResult>((resolve) => {
      resolveStaleList = resolve;
    });
    api.listTasks
      .mockResolvedValueOnce({ tasks: [first, second], skipped: [] })
      .mockImplementationOnce(() => staleListPromise);
    api.createTask.mockResolvedValue({
      ok: false,
      code: 'INVALID_BVID',
      message: 'bad',
    });
    const onActiveTaskChange = vi.fn();
    const container = await mountActions(api, { onActiveTaskChange });
    expect(taskButton(container, 1).textContent).toBe('第二个任务');

    taskButton(container).click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-detail-name')).not.toBeNull(),
    );
    document
      .querySelector<HTMLFormElement>('[data-testid="task-form"]')
      ?.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await vi.waitFor(() => expect(api.listTasks).toHaveBeenCalledTimes(2));

    actionField(container, 'task-delete')?.click();
    actionField(container, 'task-delete-confirm')?.click();
    await vi.waitFor(() => expect(api.deleteTask).toHaveBeenCalledWith('t1'));
    await vi.waitFor(() =>
      expect(
        container.querySelectorAll('[data-testid="task-item"]'),
      ).toHaveLength(1),
    );
    expect(taskButton(container).textContent).toBe('第二个任务');
    expect(actionField(container, 'task-detail-name')).toBeNull();
    expect(actionField(container, 'task-detail')?.textContent).toBe('');
    expect(actionField(container, 'task-actions')).toBeNull();
    expect(onActiveTaskChange).toHaveBeenLastCalledWith(null, null);

    resolveStaleList({ tasks: [first, second], skipped: [] });
    await Promise.resolve();
    await Promise.resolve();
    expect(
      Array.from(
        container.querySelectorAll<HTMLButtonElement>(
          '[data-testid="task-item"]',
        ),
      ).map((button) => button.textContent),
    ).toEqual(['第二个任务']);
    expect(actionField(container, 'task-detail-name')).toBeNull();

    api.listTasks.mockResolvedValueOnce({
      tasks: [first, second],
      skipped: [],
    });
    document
      .querySelector<HTMLFormElement>('[data-testid="task-form"]')
      ?.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await vi.waitFor(() => expect(api.listTasks).toHaveBeenCalledTimes(3));
    await Promise.resolve();
    await Promise.resolve();
    expect(
      Array.from(
        container.querySelectorAll<HTMLButtonElement>(
          '[data-testid="task-item"]',
        ),
      ).map((button) => button.textContent),
    ).toEqual(['第二个任务']);
  });

  it('drops a stale list response returned after a rename', async () => {
    const detail = actionDetail();
    const baseSummary = actionSummary();
    const api = panelApi(detail);
    let resolveStaleList!: (value: PanelListResult) => void;
    const staleListPromise = new Promise<PanelListResult>((resolve) => {
      resolveStaleList = resolve;
    });
    api.listTasks
      .mockResolvedValueOnce({ tasks: [baseSummary], skipped: [] })
      .mockImplementationOnce(() => staleListPromise);
    api.createTask.mockResolvedValue({
      ok: false,
      code: 'INVALID_BVID',
      message: 'bad',
    });
    api.renameTask.mockResolvedValue({
      ok: true,
      task: { ...baseSummary, displayName: '新名称' },
    });
    const container = await mountActions(api);
    taskButton(container).click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-rename')).not.toBeNull(),
    );
    document
      .querySelector<HTMLFormElement>('[data-testid="task-form"]')
      ?.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await vi.waitFor(() => expect(api.listTasks).toHaveBeenCalledTimes(2));

    actionField(container, 'task-rename')?.click();
    const input = container.querySelector<HTMLInputElement>(
      '[data-testid="task-rename-input"]',
    )!;
    input.value = '新名称';
    actionField(container, 'task-rename-save')?.click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-detail-name')?.textContent).toBe(
        '新名称',
      ),
    );

    resolveStaleList({ tasks: [baseSummary], skipped: [] });
    await Promise.resolve();
    await Promise.resolve();
    expect(taskButton(container).textContent).toBe('新名称');
    expect(taskButton(container).title).toBe('新名称');
    expect(actionField(container, 'task-detail-name')?.textContent).toBe(
      '新名称',
    );
  });

  it('reconciles DELETE_TASK_FAILED by removing a task that later lists no longer contain and blocks re-add', async () => {
    const detail = actionDetail();
    const baseSummary = actionSummary();
    const api = panelApi(detail);
    api.listTasks
      .mockResolvedValueOnce({ tasks: [baseSummary], skipped: [] })
      .mockResolvedValueOnce({ tasks: [], skipped: [] });
    api.deleteTask.mockResolvedValue({
      ok: false,
      code: 'DELETE_TASK_FAILED',
      message: '删除任务目录失败。',
    });
    api.createTask.mockResolvedValue({
      ok: false,
      code: 'INVALID_BVID',
      message: 'bad',
    });
    const onActiveTaskChange = vi.fn();
    const container = await mountActions(api, { onActiveTaskChange });
    taskButton(container).click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-detail-name')).not.toBeNull(),
    );
    actionField(container, 'task-delete')?.click();
    actionField(container, 'task-delete-confirm')?.click();
    await vi.waitFor(() => expect(api.deleteTask).toHaveBeenCalledWith('t1'));
    await vi.waitFor(() => expect(api.listTasks).toHaveBeenCalledTimes(2));
    await vi.waitFor(() =>
      expect(
        container.querySelectorAll('[data-testid="task-item"]'),
      ).toHaveLength(0),
    );
    expect(actionField(container, 'task-error')?.textContent).toContain(
      'DELETE_TASK_FAILED',
    );
    expect(actionField(container, 'task-detail-name')).toBeNull();
    expect(onActiveTaskChange).toHaveBeenLastCalledWith(null, null);

    api.listTasks.mockResolvedValueOnce({ tasks: [baseSummary], skipped: [] });
    document
      .querySelector<HTMLFormElement>('[data-testid="task-form"]')
      ?.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await vi.waitFor(() => expect(api.listTasks).toHaveBeenCalledTimes(3));
    await Promise.resolve();
    await Promise.resolve();
    expect(
      container.querySelectorAll('[data-testid="task-item"]'),
    ).toHaveLength(0);
  });

  it('keeps the task and confirmation state when DELETE_TASK_FAILED reconciliation still lists the task', async () => {
    const detail = actionDetail();
    const baseSummary = actionSummary();
    const api = panelApi(detail);
    api.listTasks
      .mockResolvedValueOnce({ tasks: [baseSummary], skipped: [] })
      .mockResolvedValueOnce({ tasks: [baseSummary], skipped: [] });
    api.deleteTask.mockResolvedValue({
      ok: false,
      code: 'DELETE_TASK_FAILED',
      message: '删除任务目录失败。',
    });
    const container = await mountActions(api);
    taskButton(container).click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-rename')).not.toBeNull(),
    );
    actionField(container, 'task-delete')?.click();
    actionField(container, 'task-delete-confirm')?.click();
    await vi.waitFor(() => expect(api.listTasks).toHaveBeenCalledTimes(2));
    await vi.waitFor(() =>
      expect(actionField(container, 'task-error')?.textContent).toContain(
        'DELETE_TASK_FAILED',
      ),
    );
    expect(taskButton(container).textContent).toBe('原始标题');
    expect(actionField(container, 'task-detail-name')?.textContent).toBe(
      '原始标题',
    );
    expect(actionField(container, 'task-delete-confirm')).not.toBeNull();
  });

  it('resets rename and delete confirmation state when switching selected tasks', async () => {
    const firstDetail = actionDetail();
    const secondDetail = actionDetail({
      source: {
        bvid: 'BV1pGCHzdErH',
        episodeNumber: 1,
        durationSeconds: 60,
        title: '第二个任务',
        uploader: 'OtherUp',
      },
    });
    const first = actionSummary();
    const second = actionSummary('t2', {
      title: '第二个任务',
      bvid: 'BV1pGCHzdErH',
      episodeNumber: 1,
    });
    const api = panelApi(firstDetail);
    api.listTasks.mockResolvedValue({
      tasks: [first, second],
      skipped: [],
    });
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 't2' ? secondDetail : firstDetail,
    }));
    const container = await mountActions(api);
    taskButton(container, 0).click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-detail-name')?.textContent).toBe(
        '原始标题',
      ),
    );
    actionField(container, 'task-rename')?.click();
    expect(actionField(container, 'task-rename-input')).not.toBeNull();
    taskButton(container, 1).click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-detail-name')?.textContent).toBe(
        '第二个任务',
      ),
    );
    expect(actionField(container, 'task-rename-input')).toBeNull();
    expect(actionField(container, 'task-rename')).not.toBeNull();

    actionField(container, 'task-delete')?.click();
    expect(actionField(container, 'task-delete-confirm')).not.toBeNull();
    taskButton(container, 0).click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-detail-name')?.textContent).toBe(
        '原始标题',
      ),
    );
    expect(actionField(container, 'task-delete-confirm')).toBeNull();
    expect(actionField(container, 'task-delete')).not.toBeNull();
  });

  it('drops late detail responses after rename, task switch, and deletion', async () => {
    const firstDetail = actionDetail();
    const secondDetail = actionDetail({
      source: {
        bvid: 'BV1pGCHzdErH',
        episodeNumber: 1,
        durationSeconds: 60,
        title: '第二个任务',
        uploader: 'OtherUp',
      },
    });
    const first = actionSummary();
    const second = actionSummary('t2', {
      title: '第二个任务',
      bvid: 'BV1pGCHzdErH',
      episodeNumber: 1,
    });
    const api = panelApi(firstDetail);
    api.listTasks.mockResolvedValue({
      tasks: [first, second],
      skipped: [],
    });

    let resolveOldDetail!: (value: { ok: true; task: PanelDetail }) => void;
    const oldDetailPromise = new Promise<{ ok: true; task: PanelDetail }>(
      (resolve) => {
        resolveOldDetail = resolve;
      },
    );
    api.getTask
      .mockResolvedValueOnce({ ok: true, task: firstDetail })
      .mockImplementationOnce(() => oldDetailPromise);
    api.renameTask.mockResolvedValue({
      ok: true,
      task: { ...first, displayName: '新名称' },
    });
    const container = await mountActions(api);
    taskButton(container, 0).click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-detail-name')?.textContent).toBe(
        '原始标题',
      ),
    );
    taskButton(container, 0).click();
    await vi.waitFor(() => expect(api.getTask).toHaveBeenCalledTimes(2));
    actionField(container, 'task-rename')?.click();
    const updateInput = container.querySelector<HTMLInputElement>(
      '[data-testid="task-rename-input"]',
    )!;
    updateInput.value = '新名称';
    actionField(container, 'task-rename-save')?.click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-detail-name')?.textContent).toBe(
        '新名称',
      ),
    );
    resolveOldDetail({ ok: true, task: firstDetail });
    await Promise.resolve();
    await Promise.resolve();
    expect(actionField(container, 'task-detail-name')?.textContent).toBe(
      '新名称',
    );
    expect(taskButton(container, 0).textContent).toBe('新名称');

    (
      window as unknown as { __taskPanelCleanup?: () => void }
    ).__taskPanelCleanup?.();
    document.body.innerHTML = '<main id="panel"></main>';
    let resolveFirstSwitchDetail!: (value: {
      ok: true;
      task: PanelDetail;
    }) => void;
    const firstSwitchPromise = new Promise<{
      ok: true;
      task: PanelDetail;
    }>((resolve) => {
      resolveFirstSwitchDetail = resolve;
    });
    const switchApi = panelApi(firstDetail);
    switchApi.listTasks.mockResolvedValue({
      tasks: [first, second],
      skipped: [],
    });
    switchApi.getTask
      .mockResolvedValueOnce({ ok: true, task: firstDetail })
      .mockImplementationOnce(() => firstSwitchPromise)
      .mockResolvedValueOnce({ ok: true, task: secondDetail });
    const switchContainer = await mountActions(switchApi);
    taskButton(switchContainer, 0).click();
    await vi.waitFor(() =>
      expect(
        actionField(switchContainer, 'task-detail-name')?.textContent,
      ).toBe('原始标题'),
    );
    taskButton(switchContainer, 0).click();
    await vi.waitFor(() => expect(switchApi.getTask).toHaveBeenCalledTimes(2));
    taskButton(switchContainer, 1).click();
    await vi.waitFor(() =>
      expect(
        actionField(switchContainer, 'task-detail-name')?.textContent,
      ).toBe('第二个任务'),
    );
    resolveFirstSwitchDetail({ ok: true, task: firstDetail });
    await Promise.resolve();
    await Promise.resolve();
    expect(actionField(switchContainer, 'task-detail-name')?.textContent).toBe(
      '第二个任务',
    );

    (
      window as unknown as { __taskPanelCleanup?: () => void }
    ).__taskPanelCleanup?.();
    document.body.innerHTML = '<main id="panel"></main>';
    let resolveDeletedDetail!: (value: { ok: true; task: PanelDetail }) => void;
    const deletedDetailPromise = new Promise<{
      ok: true;
      task: PanelDetail;
    }>((resolve) => {
      resolveDeletedDetail = resolve;
    });
    const deleteApi = panelApi(firstDetail);
    deleteApi.listTasks.mockResolvedValue({
      tasks: [first],
      skipped: [],
    });
    deleteApi.getTask
      .mockResolvedValueOnce({ ok: true, task: firstDetail })
      .mockImplementationOnce(() => deletedDetailPromise);
    const deleteContainer = await mountActions(deleteApi);
    taskButton(deleteContainer, 0).click();
    await vi.waitFor(() =>
      expect(
        actionField(deleteContainer, 'task-detail-name')?.textContent,
      ).toBe('原始标题'),
    );
    taskButton(deleteContainer, 0).click();
    await vi.waitFor(() => expect(deleteApi.getTask).toHaveBeenCalledTimes(2));
    actionField(deleteContainer, 'task-delete')?.click();
    actionField(deleteContainer, 'task-delete-confirm')?.click();
    await vi.waitFor(() =>
      expect(actionField(deleteContainer, 'task-detail-name')).toBeNull(),
    );
    resolveDeletedDetail({ ok: true, task: firstDetail });
    await Promise.resolve();
    await Promise.resolve();
    expect(actionField(deleteContainer, 'task-detail-name')).toBeNull();
    expect(actionField(deleteContainer, 'task-detail')?.textContent).toBe('');
  });

  it('ignores a late metadata refresh failure after switching tasks or deleting the task', async () => {
    const firstDetail = actionDetail();
    const secondDetail = actionDetail({
      source: {
        bvid: 'BV1pGCHzdErH',
        episodeNumber: 1,
        durationSeconds: 60,
        title: '第二个任务',
        uploader: 'OtherUp',
      },
    });
    const first = actionSummary();
    const second = actionSummary('t2', {
      title: '第二个任务',
      bvid: 'BV1pGCHzdErH',
      episodeNumber: 1,
    });
    const api = panelApi(firstDetail);
    api.listTasks.mockResolvedValue({ tasks: [first, second], skipped: [] });
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 't2' ? secondDetail : firstDetail,
    }));
    let resolveRefresh!: (value: {
      ok: false;
      code: string;
      message?: string;
    }) => void;
    const refreshPromise = new Promise<{
      ok: false;
      code: string;
      message?: string;
    }>((resolve) => {
      resolveRefresh = resolve;
    });
    api.refreshTaskMetadata.mockImplementationOnce(() => refreshPromise);
    const container = await mountActions(api);
    taskButton(container, 0).click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-detail-name')?.textContent).toBe(
        '原始标题',
      ),
    );
    actionField(container, 'metadata-refresh')?.click();
    await vi.waitFor(() =>
      expect(api.refreshTaskMetadata).toHaveBeenCalledWith('t1'),
    );
    taskButton(container, 1).click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-detail-name')?.textContent).toBe(
        '第二个任务',
      ),
    );
    resolveRefresh({
      ok: false,
      code: 'METADATA_FETCH_FAILED',
      message: '视频信息获取失败。',
    });
    await vi.waitFor(() =>
      expect(api.listTasks.mock.calls.length).toBeGreaterThan(1),
    );
    expect(actionField(container, 'task-error')?.textContent).toBe('');
    expect(actionField(container, 'task-detail-name')?.textContent).toBe(
      '第二个任务',
    );

    (
      window as unknown as { __taskPanelCleanup?: () => void }
    ).__taskPanelCleanup?.();
    document.body.innerHTML = '<main id="panel"></main>';
    const deleteApi = panelApi(firstDetail);
    deleteApi.listTasks.mockResolvedValue({ tasks: [first], skipped: [] });
    let resolveDeleteRefresh!: (value: {
      ok: false;
      code: string;
      message?: string;
    }) => void;
    const deleteRefreshPromise = new Promise<{
      ok: false;
      code: string;
      message?: string;
    }>((resolve) => {
      resolveDeleteRefresh = resolve;
    });
    deleteApi.refreshTaskMetadata.mockImplementationOnce(
      () => deleteRefreshPromise,
    );
    const deleteContainer = await mountActions(deleteApi);
    taskButton(deleteContainer, 0).click();
    await vi.waitFor(() =>
      expect(
        actionField(deleteContainer, 'task-detail-name')?.textContent,
      ).toBe('原始标题'),
    );
    actionField(deleteContainer, 'metadata-refresh')?.click();
    await vi.waitFor(() =>
      expect(deleteApi.refreshTaskMetadata).toHaveBeenCalledWith('t1'),
    );
    actionField(deleteContainer, 'task-delete')?.click();
    actionField(deleteContainer, 'task-delete-confirm')?.click();
    await vi.waitFor(() =>
      expect(actionField(deleteContainer, 'task-detail-name')).toBeNull(),
    );
    resolveDeleteRefresh({
      ok: false,
      code: 'TASK_NOT_FOUND',
      message: '任务不存在。',
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(actionField(deleteContainer, 'task-error')?.textContent).toBe('');
    expect(
      deleteContainer.querySelectorAll('[data-testid="task-item"]'),
    ).toHaveLength(0);
  });

  it('removes a task deleted successfully after the user switched to another task', async () => {
    const firstDetail = actionDetail();
    const secondDetail = actionDetail({
      source: {
        bvid: 'BV1pGCHzdErH',
        episodeNumber: 1,
        durationSeconds: 60,
        title: '第二个任务',
        uploader: 'OtherUp',
      },
    });
    const first = actionSummary();
    const second = actionSummary('t2', {
      title: '第二个任务',
      bvid: 'BV1pGCHzdErH',
      episodeNumber: 1,
    });
    const api = panelApi(firstDetail);
    let resolveStaleList!: (value: PanelListResult) => void;
    const staleListPromise = new Promise<PanelListResult>((resolve) => {
      resolveStaleList = resolve;
    });
    api.listTasks
      .mockResolvedValueOnce({ tasks: [first, second], skipped: [] })
      .mockImplementationOnce(() => staleListPromise);
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 't2' ? secondDetail : firstDetail,
    }));
    let resolveDelete!: (value: { ok: true }) => void;
    const deletePromise = new Promise<{ ok: true }>((resolve) => {
      resolveDelete = resolve;
    });
    api.deleteTask.mockImplementationOnce(() => deletePromise);
    api.createTask.mockResolvedValue({
      ok: false,
      code: 'INVALID_BVID',
      message: 'bad',
    });
    const container = await mountActions(api);
    taskButton(container, 0).click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-detail-name')?.textContent).toBe(
        '原始标题',
      ),
    );
    actionField(container, 'task-delete')?.click();
    actionField(container, 'task-delete-confirm')?.click();
    await vi.waitFor(() => expect(api.deleteTask).toHaveBeenCalledWith('t1'));
    taskButton(container, 1).click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-detail-name')?.textContent).toBe(
        '第二个任务',
      ),
    );
    actionField(container, 'task-rename')?.click();
    expect(actionField(container, 'task-rename-input')).not.toBeNull();

    resolveDelete({ ok: true });
    await vi.waitFor(() =>
      expect(
        container.querySelectorAll('[data-testid="task-item"]'),
      ).toHaveLength(1),
    );
    expect(taskButton(container).textContent).toBe('第二个任务');
    expect(actionField(container, 'task-detail-name')?.textContent).toBe(
      '第二个任务',
    );
    expect(actionField(container, 'task-rename-input')).not.toBeNull();

    document
      .querySelector<HTMLFormElement>('[data-testid="task-form"]')
      ?.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await vi.waitFor(() => expect(api.listTasks).toHaveBeenCalledTimes(2));
    resolveStaleList({ tasks: [first, second], skipped: [] });
    await Promise.resolve();
    await Promise.resolve();
    api.listTasks.mockResolvedValueOnce({
      tasks: [first, second],
      skipped: [],
    });
    document
      .querySelector<HTMLFormElement>('[data-testid="task-form"]')
      ?.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await vi.waitFor(() => expect(api.listTasks).toHaveBeenCalledTimes(3));
    await Promise.resolve();
    await Promise.resolve();
    expect(
      Array.from(
        container.querySelectorAll<HTMLButtonElement>(
          '[data-testid="task-item"]',
        ),
      ).map((button) => button.textContent),
    ).toEqual(['第二个任务']);
  });

  it('applies a rename saved after the user switched to another task and drops stale lists', async () => {
    const firstDetail = actionDetail();
    const secondDetail = actionDetail({
      source: {
        bvid: 'BV1pGCHzdErH',
        episodeNumber: 1,
        durationSeconds: 60,
        title: '第二个任务',
        uploader: 'OtherUp',
      },
    });
    const first = actionSummary();
    const second = actionSummary('t2', {
      title: '第二个任务',
      bvid: 'BV1pGCHzdErH',
      episodeNumber: 1,
    });
    const renamed = { ...first, displayName: '新名称' };
    const api = panelApi(firstDetail);
    let resolveStaleList!: (value: PanelListResult) => void;
    const staleListPromise = new Promise<PanelListResult>((resolve) => {
      resolveStaleList = resolve;
    });
    api.listTasks
      .mockResolvedValueOnce({ tasks: [first, second], skipped: [] })
      .mockImplementationOnce(() => staleListPromise)
      .mockResolvedValueOnce({ tasks: [renamed, second], skipped: [] });
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 't2' ? secondDetail : firstDetail,
    }));
    let resolveRename!: (value: { ok: true; task: PanelTaskSummary }) => void;
    const renamePromise = new Promise<{
      ok: true;
      task: PanelTaskSummary;
    }>((resolve) => {
      resolveRename = resolve;
    });
    api.renameTask.mockImplementationOnce(() => renamePromise);
    api.createTask.mockResolvedValue({
      ok: false,
      code: 'INVALID_BVID',
      message: 'bad',
    });
    const container = await mountActions(api);
    taskButton(container, 0).click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-detail-name')?.textContent).toBe(
        '原始标题',
      ),
    );
    actionField(container, 'task-rename')?.click();
    const input = container.querySelector<HTMLInputElement>(
      '[data-testid="task-rename-input"]',
    )!;
    input.value = '新名称';
    actionField(container, 'task-rename-save')?.click();
    await vi.waitFor(() =>
      expect(api.renameTask).toHaveBeenCalledWith('t1', '新名称'),
    );
    document
      .querySelector<HTMLFormElement>('[data-testid="task-form"]')
      ?.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await vi.waitFor(() => expect(api.listTasks).toHaveBeenCalledTimes(2));
    taskButton(container, 1).click();
    await vi.waitFor(() =>
      expect(actionField(container, 'task-detail-name')?.textContent).toBe(
        '第二个任务',
      ),
    );
    actionField(container, 'task-rename')?.click();
    expect(actionField(container, 'task-rename-input')).not.toBeNull();

    resolveRename({ ok: true, task: renamed });
    await vi.waitFor(() =>
      expect(
        Array.from(
          container.querySelectorAll<HTMLButtonElement>(
            '[data-testid="task-item"]',
          ),
        ).map((button) => button.textContent),
      ).toContain('新名称'),
    );
    expect(actionField(container, 'task-detail-name')?.textContent).toBe(
      '第二个任务',
    );
    expect(actionField(container, 'task-rename-input')).not.toBeNull();

    resolveStaleList({ tasks: [first, second], skipped: [] });
    await Promise.resolve();
    await Promise.resolve();
    expect(
      Array.from(
        container.querySelectorAll<HTMLButtonElement>(
          '[data-testid="task-item"]',
        ),
      ).map((button) => button.textContent),
    ).toEqual(['新名称', '第二个任务']);
  });
});
