// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AppSettings,
  SettingsApi,
} from '../../src/renderer/settings-panel.js';
import type { SettingsLoadResult } from '../../src/shared/settings-schema.js';
import type {
  TaskSummary as PanelTaskSummary,
  TaskVideoMetadata,
} from '../../src/renderer/task-panel.js';
import type {
  CollectionEpisodeTarget,
  MultiPartSelection,
} from '../../src/shared/task-contracts.js';
import type {
  BatchCreateCollectionEpisodesResult,
  BatchCreatePartsResult,
  TaskSummary as SharedTaskSummary,
} from '../../src/shared/task-schema.js';
import type {
  Bili23SetupLogEvent,
  FunAsrSetupDoneEvent,
} from '../../src/shared/download-contracts.js';

// Every legacy task-panel mock is completed with the browser preload API and
// the retry channel so `renderApplication` can always render both panels.
function withBrowserApi<T extends Record<string, unknown>>(api: T) {
  return {
    createPart: vi.fn(async () => ({
      ok: false as const,
      code: 'INVALID_EPISODE',
      message: '分 P 序号必须是大于 0 的整数。',
    })),
    createParts: vi.fn(async () => ({
      ok: true as const,
      results: [],
    })),
    createCollectionEpisodes: vi.fn(async () => ({
      ok: true as const,
      results: [],
    })),
    retryTask: vi.fn(async () => ({
      ok: false as const,
      code: 'STAGE_NOT_AVAILABLE',
    })),
    cancelStage: vi.fn(async () => ({
      ok: false as const,
      code: 'STAGE_NOT_RUNNING',
    })),
    transcribeAsr: vi.fn(async () => ({
      ok: false as const,
      code: 'ASR_ENV_MISSING',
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
    injectPrompt: vi.fn(async () => ({ ok: true as const })),
    setAutoDeleteSettings: vi.fn(async (partial: Partial<AppSettings>) => ({
      ok: true as const,
      value: {
        schemaVersion: 1 as const,
        taskRootPath: 'D:/tasks',
        browserEntries: [],
        lastOpened: { entryId: null, openedAt: null },
        autoDeleteVideo: false,
        autoDeleteSubtitles: false,
        autoDeletePackage: false,
        autoDeleteFinalNote: false,
        videoQualityId: 80,
        defaultSubtitleLanguage: 'auto' as const,
        proxy: '',
        ffmpegPath: '',
        bili23Command: '',
        stageTimeoutMs: undefined,
        customUserAgent: '',
        asrPythonPath: '',
        asrModel: '',
        asrLanguage: '',
        persistUiState: true,
        sidebarCollapsed: false,
        windowBounds: null,
        ...partial,
      },
    })),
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
      setAutoDeleteVideo: vi.fn(async (enabled: boolean) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: enabled,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
        },
      })),
      updateSettings: vi.fn(async (partial: Partial<AppSettings>) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
          ...partial,
        },
      })),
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
        autoDeleteVideo: false,
        autoDeleteSubtitles: false,
        autoDeletePackage: false,
        autoDeleteFinalNote: false,
        videoQualityId: 80,
        defaultSubtitleLanguage: 'auto',
        proxy: '',
        ffmpegPath: '',
        bili23Command: '',
        stageTimeoutMs: undefined,
        customUserAgent: '',
        asrPythonPath: '',
        asrModel: '',
        asrLanguage: '',
        persistUiState: true,
        sidebarCollapsed: false,
        windowBounds: null,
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
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
        },
      })),
      chooseTaskRoot: vi.fn(async () => ({ ok: true as const })),
      repairCorrupt: vi.fn(async () => ({ ok: true as const })),
      archiveFutureVersion: vi.fn(async () => ({ ok: true as const })),
      setAutoDeleteVideo: vi.fn(async (enabled: boolean) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: enabled,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
        },
      })),
      updateSettings: vi.fn(async (partial: Partial<AppSettings>) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
          ...partial,
        },
      })),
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
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
        },
      })),
      chooseTaskRoot: vi.fn(async () => ({ ok: true as const })),
      repairCorrupt: vi.fn(async () => ({ ok: true as const })),
      archiveFutureVersion: vi.fn(async () => ({ ok: true as const })),
      setAutoDeleteVideo: vi.fn(async (enabled: boolean) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: enabled,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
        },
      })),
      updateSettings: vi.fn(async (partial: Partial<AppSettings>) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
          ...partial,
        },
      })),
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
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
        },
      })),
      chooseTaskRoot: vi.fn(async () => ({ ok: true as const })),
      repairCorrupt: vi.fn(async () => ({ ok: true as const })),
      archiveFutureVersion: vi.fn(async () => ({ ok: true as const })),
      setAutoDeleteVideo: vi.fn(async (enabled: boolean) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: enabled,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
        },
      })),
      updateSettings: vi.fn(async (partial: Partial<AppSettings>) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
          ...partial,
        },
      })),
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
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
        },
      })),
      chooseTaskRoot: vi.fn(),
      repairCorrupt: vi.fn(async () => ({ ok: true })),
      archiveFutureVersion: vi.fn(async () => ({ ok: true })),
      setAutoDeleteVideo: vi.fn(async (enabled: boolean) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: enabled,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
        },
      })),
      updateSettings: vi.fn(async (partial: Partial<AppSettings>) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
          ...partial,
        },
      })),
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
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
        },
      })),
      chooseTaskRoot: vi.fn(),
      repairCorrupt: vi.fn(async () => ({ ok: true })),
      archiveFutureVersion: vi.fn(async () => ({ ok: true })),
      setAutoDeleteVideo: vi.fn(async (enabled: boolean) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: enabled,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
        },
      })),
      updateSettings: vi.fn(async (partial: Partial<AppSettings>) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
          ...partial,
        },
      })),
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
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
        },
      })),
      chooseTaskRoot: vi.fn(),
      repairCorrupt: vi.fn(async () => ({ ok: true })),
      archiveFutureVersion: vi.fn(async () => ({ ok: true })),
      setAutoDeleteVideo: vi.fn(async (enabled: boolean) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: enabled,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
        },
      })),
      updateSettings: vi.fn(async (partial: Partial<AppSettings>) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
          ...partial,
        },
      })),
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
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
        },
      })),
      chooseTaskRoot: vi.fn(),
      repairCorrupt: vi.fn(async () => ({ ok: true })),
      archiveFutureVersion: vi.fn(async () => ({ ok: true })),
      setAutoDeleteVideo: vi.fn(async (enabled: boolean) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: enabled,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
        },
      })),
      updateSettings: vi.fn(async (partial: Partial<AppSettings>) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
          ...partial,
        },
      })),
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
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
        },
      })),
      chooseTaskRoot: vi.fn(),
      repairCorrupt: vi.fn(async () => ({ ok: true })),
      archiveFutureVersion: vi.fn(async () => ({ ok: true })),
      setAutoDeleteVideo: vi.fn(async (enabled: boolean) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: enabled,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
        },
      })),
      updateSettings: vi.fn(async (partial: Partial<AppSettings>) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
          ...partial,
        },
      })),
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
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
        },
      });
    const api = {
      getSettings,
      chooseTaskRoot: vi.fn(),
      repairCorrupt,
      archiveFutureVersion,
      setAutoDeleteVideo: vi.fn(async (enabled: boolean) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: enabled,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
        },
      })),
      updateSettings: vi.fn(async (partial: Partial<AppSettings>) => ({
        ok: true as const,
        value: {
          schemaVersion: 1 as const,
          taskRootPath: 'D:/tasks',
          browserEntries: [],
          lastOpened: { entryId: null, openedAt: null },
          autoDeleteVideo: false,
          autoDeleteSubtitles: false,
          autoDeletePackage: false,
          autoDeleteFinalNote: false,
          videoQualityId: 80,
          defaultSubtitleLanguage: 'auto' as const,
          proxy: '',
          ffmpegPath: '',
          bili23Command: '',
          stageTimeoutMs: undefined,
          customUserAgent: '',
          asrPythonPath: '',
          asrModel: '',
          asrLanguage: '',
          persistUiState: true,
          sidebarCollapsed: false,
          windowBounds: null,
          ...partial,
        },
      })),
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
    videoTitle?: string;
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
    source?: string | null;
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
    createParts?: (
      bvid: string,
      episodeNumbers: number[],
    ) => Promise<BatchCreatePartsResult>;
    createCollectionEpisodes?: (
      episodes: CollectionEpisodeTarget[],
    ) => Promise<BatchCreateCollectionEpisodesResult>;
    chooseTaskRoot?: () => Promise<{ ok: boolean; code?: string }>;
    getSettings?: () => Promise<SettingsLoadResult>;
  } = {},
) {
  return {
    chooseTaskRoot: extra.chooseTaskRoot
      ? vi.fn(extra.chooseTaskRoot)
      : vi.fn(async () => ({ ok: true })),
    getSettings: extra.getSettings ? vi.fn(extra.getSettings) : undefined,
    createTask: vi.fn(
      async (): Promise<
        | { ok: true; created: boolean; task: PanelTaskSummary }
        | { ok: true; selection: MultiPartSelection }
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
    createPart: vi.fn(
      async (
        _source: string,
        _episodeNumber: number,
      ): Promise<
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
    createParts: extra.createParts
      ? vi.fn(extra.createParts)
      : vi.fn(
          async (
            _bvid: string,
            _episodeNumbers: number[],
          ): Promise<BatchCreatePartsResult> => ({ ok: true, results: [] }),
        ),
    createCollectionEpisodes: extra.createCollectionEpisodes
      ? vi.fn(extra.createCollectionEpisodes)
      : vi.fn(async (): Promise<BatchCreateCollectionEpisodesResult> => ({
          ok: true,
          results: [],
        })),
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
            '在当前素材目录手工放入 .srt 字幕后重试，或选择字幕语言后重试；也可点击「FunASR 转写」使用本地 FunASR 生成中文字幕。',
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
    // 指引只来自通用 retryAction，硬编码重复 span 必须删除
    expect(
      document.querySelector('[data-testid="subtitle-guidance"]'),
    ).toBeNull();
    expect(
      document
        .querySelector('[data-testid="stage-item-subtitle"]')
        ?.querySelectorAll('.stage-action').length,
    ).toBe(1);
    expect(
      document.querySelector('[data-testid="subtitle-asr-transcribe"]'),
    ).not.toBeNull();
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

  it('shows source directory path without language selector when SUBTITLE_NO_TRACKS', async () => {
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
          code: 'SUBTITLE_NO_TRACKS',
          message: '该视频未提供字幕（素材目录中没有字幕文件）。',
          retryAction:
            '请手工将该视频的字幕 .srt 文件放入素材目录后重试，或点击「FunASR 转写」使用本地 FunASR 生成中文字幕。',
        },
        { name: 'package', status: 'pending' },
        { name: 'manual', status: 'pending' },
        { name: 'result', status: 'pending' },
      ],
      paths: { source: 'source/attempt-001' },
    };
    const getSettings = vi.fn(async (): Promise<SettingsLoadResult> => ({
      ok: true,
      value: {
        schemaVersion: 1,
        taskRootPath: 'D:/tasks',
        browserEntries: [],
        lastOpened: { entryId: null, openedAt: null },
        autoDeleteVideo: false,
        autoDeleteSubtitles: false,
        autoDeletePackage: false,
        autoDeleteFinalNote: false,
        videoQualityId: 1,
        defaultSubtitleLanguage: 'auto',
        proxy: '',
        ffmpegPath: '',
        bili23Command: '',
        stageTimeoutMs: undefined,
        customUserAgent: '',
        asrPythonPath: '',
        asrModel: '',
        asrLanguage: '',
        persistUiState: false,
        sidebarCollapsed: false,
        windowBounds: null,
      },
    }));
    const api = panelApi(detail, { getSettings });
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
        document.querySelector('[data-testid="subtitle-source-path"]')
          ?.textContent,
      ).toContain('D:/tasks/t1/source/attempt-001'),
    );
    expect(
      document.querySelector('[data-testid="subtitle-asr-transcribe"]'),
    ).not.toBeNull();
    expect(getSettings).toHaveBeenCalled();
    // 零候选没有字幕可切语言：不渲染语言选择器
    expect(
      document.querySelector('[data-testid="subtitle-language"]'),
    ).toBeNull();
    expect(
      document.querySelector('[data-testid="subtitle-language-retry"]'),
    ).toBeNull();
    // 指引文案只出现一次（通用 retryAction），无硬编码重复
    expect(
      document.querySelector('[data-testid="subtitle-guidance"]'),
    ).toBeNull();
    expect(
      document
        .querySelector('[data-testid="stage-item-subtitle"]')
        ?.querySelectorAll('.stage-action').length,
    ).toBe(1);
  });

  it('falls back to retryAction only when SUBTITLE_NO_TRACKS and settings are unavailable', async () => {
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
          code: 'SUBTITLE_NO_TRACKS',
          message: '该视频未提供字幕（素材目录中没有字幕文件）。',
          retryAction:
            '请手工将该视频的字幕 .srt 文件放入素材目录后重试，或点击「FunASR 转写」使用本地 FunASR 生成中文字幕。',
        },
        { name: 'package', status: 'pending' },
        { name: 'manual', status: 'pending' },
        { name: 'result', status: 'pending' },
      ],
      paths: { source: 'source/attempt-001' },
    };
    const api = panelApi(detail); // 无 getSettings：降级不崩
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
      expect(document.body.textContent).toContain('SUBTITLE_NO_TRACKS'),
    );
    expect(
      document.querySelector('[data-testid="subtitle-source-path"]'),
    ).toBeNull();
    expect(
      document
        .querySelector('[data-testid="stage-item-subtitle"]')
        ?.querySelector('[data-testid="stage-action"]')?.textContent,
    ).toContain('放入素材目录后重试');
    expect(
      document.querySelector('[data-testid="subtitle-asr-transcribe"]')
        ?.textContent,
    ).toBe('FunASR 转写');
  });

  it('offers the FunASR button when a previous transcription failed with ASR or invalid-format codes', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    for (const code of [
      'ASR_ENV_MISSING',
      'ASR_FAILED',
      'ASR_TIMEOUT',
      'ASR_VIDEO_MISSING',
      'SUBTITLE_INVALID_FORMAT',
    ]) {
      const detail: PanelDetail = {
        stages: [
          ...['environment', 'link', 'material'].map((name) => ({
            name,
            status: 'succeeded',
          })),
          {
            name: 'subtitle',
            status: 'needs_user',
            code,
            message: '转写未生成字幕。',
            retryAction: '手工放入 .srt 后重试，或再次转写。',
          },
          { name: 'package', status: 'pending' },
          { name: 'manual', status: 'pending' },
          { name: 'result', status: 'pending' },
        ],
      };
      const transcribeAsr = vi.fn(async () => ({
        ok: true as const,
        task: detail,
      }));
      renderTaskPanel(document.getElementById('panel') as HTMLElement, {
        ...panelApi(detail),
        transcribeAsr,
      });
      await vi.waitFor(() =>
        expect(
          document.querySelector<HTMLButtonElement>(
            '[data-testid="task-item"]',
          ),
        ).not.toBeNull(),
      );
      document
        .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
        ?.click();
      await vi.waitFor(() => expect(document.body.textContent).toContain(code));
      expect(
        document.querySelector<HTMLButtonElement>(
          '[data-testid="subtitle-asr-transcribe"]',
        )?.textContent,
      ).toBe('FunASR 转写');
      document
        .querySelector<HTMLButtonElement>(
          '[data-testid="subtitle-asr-transcribe"]',
        )
        ?.click();
      await vi.waitFor(() => expect(transcribeAsr).toHaveBeenCalledWith('t1'));
      document.body.innerHTML = '<div id="panel"></div>';
    }
  });

  it('calls transcribeAsr from the needs_user FunASR button and shows ASR errors', async () => {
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
          code: 'SUBTITLE_NO_TRACKS',
          message: '该视频未提供字幕（素材目录中没有字幕文件）。',
          retryAction: '点击「FunASR 转写」使用本地 FunASR 生成中文字幕。',
        },
        { name: 'package', status: 'pending' },
        { name: 'manual', status: 'pending' },
        { name: 'result', status: 'pending' },
      ],
    };
    const transcribeAsr = vi.fn(async () => ({
      ok: false as const,
      code: 'ASR_ENV_MISSING',
      message: '未检测到本地 FunASR 环境。',
    }));
    const api = { ...panelApi(detail), transcribeAsr };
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
      expect(document.body.textContent).toContain('SUBTITLE_NO_TRACKS'),
    );
    document
      .querySelector<HTMLButtonElement>(
        '[data-testid="subtitle-asr-transcribe"]',
      )
      ?.click();
    await vi.waitFor(() => expect(transcribeAsr).toHaveBeenCalledWith('t1'));
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="task-error"]')?.textContent,
      ).toContain('ASR_ENV_MISSING'),
    );
  });

  it('shows a fixed ASR_FAILED message when transcribeAsr rejects without path leakage', async () => {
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
          code: 'SUBTITLE_NO_TRACKS',
          message: '该视频未提供字幕（素材目录中没有字幕文件）。',
          retryAction: '点击「FunASR 转写」使用本地 FunASR 生成中文字幕。',
        },
        { name: 'package', status: 'pending' },
        { name: 'manual', status: 'pending' },
        { name: 'result', status: 'pending' },
      ],
    };
    const transcribeAsr = vi.fn(async () => {
      throw new Error('C:\\secret\\asr_caption.py Traceback');
    });
    const api = { ...panelApi(detail), transcribeAsr };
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
      expect(document.body.textContent).toContain('SUBTITLE_NO_TRACKS'),
    );
    document
      .querySelector<HTMLButtonElement>(
        '[data-testid="subtitle-asr-transcribe"]',
      )
      ?.click();
    await vi.waitFor(() => {
      const text =
        document.querySelector('[data-testid="task-error"]')?.textContent ?? '';
      expect(text).toContain('ASR_FAILED');
      expect(text).not.toContain('secret');
      expect(text).not.toContain('Traceback');
    });
  });

  function asrEnvMissingDetail(): PanelDetail {
    return {
      stages: [
        ...['environment', 'link', 'material'].map((name) => ({
          name,
          status: 'succeeded',
        })),
        {
          name: 'subtitle',
          status: 'needs_user',
          code: 'ASR_ENV_MISSING',
          message: '未检测到本地 FunASR 环境。',
          retryAction:
            '请按 scripts/setup_models.sh 手动安装 FunASR 环境，或点击「一键安装环境」。',
        },
        { name: 'package', status: 'pending' },
        { name: 'manual', status: 'pending' },
        { name: 'result', status: 'pending' },
      ],
    };
  }

  it('runs one-click FunASR setup with log streaming, cancel and success re-probe without auto transcription', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail = asrEnvMissingDetail();
    let logCallback: ((event: Bili23SetupLogEvent) => void) | undefined;
    let doneCallback: ((event: FunAsrSetupDoneEvent) => void) | undefined;
    const unsubLog = vi.fn();
    const unsubDone = vi.fn();
    const funasrSetupStart = vi.fn(async () => ({
      ok: true as const,
      jobId: 'setup-1',
    }));
    const funasrSetupCancel = vi.fn(async () => ({ ok: true as const }));
    const funasrSetupLog = vi.fn((cb: (event: Bili23SetupLogEvent) => void) => {
      logCallback = cb;
      return unsubLog;
    });
    const funasrSetupDone = vi.fn(
      (cb: (event: FunAsrSetupDoneEvent) => void) => {
        doneCallback = cb;
        return unsubDone;
      },
    );
    const base = panelApi(detail);
    const transcribeAsr = vi.fn(async () => ({
      ok: true as const,
      task: detail,
    }));
    renderTaskPanel(document.getElementById('panel') as HTMLElement, {
      ...base,
      transcribeAsr,
      funasrSetupStart,
      funasrSetupCancel,
      funasrSetupLog,
      funasrSetupDone,
    });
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
        document.querySelector('[data-testid="subtitle-asr-setup"]')
          ?.textContent,
      ).toBe('一键安装环境'),
    );
    // Guidance stays visible while the action is offered.
    expect(
      document.querySelector('[data-testid="stage-action"]')?.textContent,
    ).toContain('setup_models.sh');
    const idlePanel = document.querySelector<HTMLElement>(
      '[data-testid="subtitle-asr-setup-panel"]',
    );
    expect(idlePanel?.dataset.state).toBe('idle');
    expect(
      document.querySelector('[data-testid="subtitle-asr-setup-status"]')
        ?.textContent,
    ).toContain('FunASR 环境尚未就绪');

    document
      .querySelector<HTMLButtonElement>('[data-testid="subtitle-asr-setup"]')
      ?.click();
    await vi.waitFor(() => expect(funasrSetupStart).toHaveBeenCalledTimes(1));
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="subtitle-asr-setup-cancel"]'),
      ).not.toBeNull(),
    );
    expect(
      document.querySelector<HTMLElement>(
        '[data-testid="subtitle-asr-setup-panel"]',
      )?.dataset.state,
    ).toBe('running');
    expect(
      document.querySelector('[data-testid="subtitle-asr-setup-status"]')
        ?.textContent,
    ).toContain('正在安装 FunASR 环境');
    expect(
      document.querySelector<HTMLButtonElement>(
        '[data-testid="subtitle-asr-transcribe"]',
      )?.disabled,
    ).toBe(true);

    logCallback?.({
      jobId: 'setup-1',
      kind: 'log',
      line: '[setup-funasr] Creating virtual environment',
    });
    logCallback?.({
      jobId: 'setup-1',
      kind: 'log',
      line: '[setup-funasr] Installing funasr>=1.4.29,<2 ...',
    });
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="subtitle-asr-setup-log"]')
          ?.textContent,
      ).toContain('[setup-funasr] Installing funasr>=1.4.29,<2 ...'),
    );
    // Fixed guidance is not replaced by the log panel.
    expect(
      document.querySelector('[data-testid="stage-action"]')?.textContent,
    ).toContain('setup_models.sh');

    const getTaskCallsBefore = vi.mocked(base.getTask).mock.calls.length;
    doneCallback?.({
      jobId: 'setup-1',
      ok: true,
      environmentReady: true,
    });
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="subtitle-asr-setup-message"]')
          ?.textContent,
      ).toContain('FunASR 环境已就绪'),
    );
    expect(
      document.querySelector<HTMLElement>(
        '[data-testid="subtitle-asr-setup-panel"]',
      )?.dataset.state,
    ).toBe('succeeded');
    expect(
      document.querySelector('[data-testid="subtitle-asr-setup-status"]')
        ?.textContent,
    ).toBe('FunASR 环境已就绪');
    expect(
      document.querySelector<HTMLButtonElement>(
        '[data-testid="subtitle-asr-transcribe"]',
      )?.disabled,
    ).toBe(false);
    expect(transcribeAsr).not.toHaveBeenCalled();
    expect(vi.mocked(base.getTask).mock.calls.length).toBeGreaterThan(
      getTaskCallsBefore,
    );
    expect(
      document.querySelector('[data-testid="subtitle-asr-setup"]'),
    ).toBeNull();
  });

  it('shows the fixed missing-Python message with download link after FATAL_NO_PYTHON', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail = asrEnvMissingDetail();
    let doneCallback: ((event: FunAsrSetupDoneEvent) => void) | undefined;
    const api = {
      ...panelApi(detail),
      funasrSetupStart: vi.fn(async () => ({
        ok: true as const,
        jobId: 'setup-1',
      })),
      funasrSetupCancel: vi.fn(async () => ({ ok: true as const })),
      funasrSetupLog: vi.fn(() => () => undefined),
      funasrSetupDone: vi.fn((cb: (event: FunAsrSetupDoneEvent) => void) => {
        doneCallback = cb;
        return () => undefined;
      }),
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
        document.querySelector('[data-testid="subtitle-asr-setup"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="subtitle-asr-setup"]')
      ?.click();
    await vi.waitFor(() => expect(api.funasrSetupStart).toHaveBeenCalled());
    doneCallback?.({
      jobId: 'setup-1',
      ok: false,
      environmentReady: false,
      code: 'FATAL_NO_PYTHON',
      message: '未找到可用的 Python 3.10+，无法安装 FunASR 环境。',
    });
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="subtitle-asr-setup-message"]')
          ?.textContent,
      ).toContain('需先安装 Python 3.10+'),
    );
    expect(
      document.querySelector<HTMLAnchorElement>(
        '[data-testid="subtitle-asr-setup-download"]',
      )?.href,
    ).toBe('https://www.python.org/downloads/');
    // Failure keeps the existing setup_models.sh guidance and retry button.
    expect(
      document.querySelector('[data-testid="stage-action"]')?.textContent,
    ).toContain('setup_models.sh');
    expect(
      document.querySelector('[data-testid="subtitle-asr-setup"]')?.textContent,
    ).toBe('一键安装环境');
  });

  it('keeps retryable controls and guidance after install failure and cancellation', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail = asrEnvMissingDetail();
    let doneCallback: ((event: FunAsrSetupDoneEvent) => void) | undefined;
    const funasrSetupStart = vi.fn(async () => ({
      ok: true as const,
      jobId: 'setup-1',
    }));
    const funasrSetupCancel = vi.fn(async () => ({ ok: true as const }));
    const api = {
      ...panelApi(detail),
      funasrSetupStart,
      funasrSetupCancel,
      funasrSetupLog: vi.fn(() => () => undefined),
      funasrSetupDone: vi.fn((cb: (event: FunAsrSetupDoneEvent) => void) => {
        doneCallback = cb;
        return () => undefined;
      }),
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
        document.querySelector('[data-testid="subtitle-asr-setup"]'),
      ).not.toBeNull(),
    );

    // Failure: fixed failure text, guidance kept, button retryable.
    document
      .querySelector<HTMLButtonElement>('[data-testid="subtitle-asr-setup"]')
      ?.click();
    await vi.waitFor(() => expect(funasrSetupStart).toHaveBeenCalledTimes(1));
    doneCallback?.({
      jobId: 'setup-1',
      ok: false,
      environmentReady: false,
      code: 'FATAL_INSTALL_FAILED',
      message: 'FunASR 环境安装或模型预热失败。',
    });
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="subtitle-asr-setup-message"]')
          ?.textContent,
      ).toContain('FunASR 环境安装或模型预热失败'),
    );
    expect(
      document.querySelector('[data-testid="stage-action"]')?.textContent,
    ).toContain('setup_models.sh');
    expect(
      document.querySelector('[data-testid="subtitle-asr-setup"]'),
    ).not.toBeNull();

    // Cancel: cancel button calls funasrSetupCancel and cancellation is retryable.
    document
      .querySelector<HTMLButtonElement>('[data-testid="subtitle-asr-setup"]')
      ?.click();
    await vi.waitFor(() => expect(funasrSetupStart).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => {
      const cancelBtn = document.querySelector<HTMLButtonElement>(
        '[data-testid="subtitle-asr-setup-cancel"]',
      );
      expect(cancelBtn).not.toBeNull();
      expect(cancelBtn?.disabled).toBe(false);
    });
    document
      .querySelector<HTMLButtonElement>(
        '[data-testid="subtitle-asr-setup-cancel"]',
      )
      ?.click();
    await vi.waitFor(() =>
      expect(funasrSetupCancel).toHaveBeenCalledWith('setup-1'),
    );
    doneCallback?.({
      jobId: 'setup-1',
      ok: false,
      environmentReady: false,
      code: 'DOWNLOAD_CANCELLED',
      message: '用户取消了下载。',
    });
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="subtitle-asr-setup-message"]')
          ?.textContent,
      ).toContain('已取消安装'),
    );
    expect(
      document.querySelector('[data-testid="subtitle-asr-setup"]'),
    ).not.toBeNull();
  });

  it('hides the one-click setup button when the preload API is unavailable', async () => {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const detail = asrEnvMissingDetail();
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
      expect(document.body.textContent).toContain('ASR_ENV_MISSING'),
    );
    expect(
      document.querySelector('[data-testid="subtitle-asr-setup"]'),
    ).toBeNull();
    expect(
      document.querySelector('[data-testid="subtitle-asr-transcribe"]'),
    ).not.toBeNull();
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

describe('task panel part selection', () => {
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

  const selection: MultiPartSelection = {
    bvid: 'BV12345678901',
    videoTitle: '多 P 视频 <img src=x onerror=alert(1)>',
    pages: [
      {
        episodeNumber: 2,
        title: '第二讲 <b>正文</b>',
        durationSeconds: 125,
      },
      { episodeNumber: 1, title: '第一讲', durationSeconds: 65 },
    ],
  };

  function submitSource(container: HTMLElement, value: string): void {
    const input = container.querySelector<HTMLInputElement>(
      '[data-testid="source-input"]',
    )!;
    input.value = value;
    container
      .querySelector<HTMLFormElement>('[data-testid="task-form"]')
      ?.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
  }

  async function mount(
    api: ReturnType<typeof panelApi>,
    expectedItems = 0,
  ): Promise<HTMLElement> {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const container = document.getElementById('panel') as HTMLElement;
    renderTaskPanel(container, api);
    if (expectedItems > 0) {
      await vi.waitFor(() =>
        expect(
          container.querySelectorAll('[data-testid="task-item"]'),
        ).toHaveLength(expectedItems),
      );
    } else {
      await vi.waitFor(() => expect(api.listTasks).toHaveBeenCalled());
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return container;
  }

  it('disables the form while probing and renders ordered single-select parts with existing markers', async () => {
    type CreateTaskResult = Awaited<
      ReturnType<ReturnType<typeof panelApi>['createTask']>
    >;
    let resolveCreate: ((value: CreateTaskResult) => void) | undefined;
    const pending = new Promise<CreateTaskResult>((resolve) => {
      resolveCreate = resolve;
    });
    const api = panelApi({ stages: [] });
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 'existing-p1',
          bvid: 'BV12345678901',
          episodeNumber: 1,
          canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=1',
          title: '第一讲',
          metadata: taskMetadata(),
        }),
        taskSummary({
          id: 'other-p1',
          bvid: 'BV99999999999',
          episodeNumber: 1,
          canonicalUrl: 'https://www.bilibili.com/video/BV99999999999?p=1',
          title: '其他任务',
          metadata: taskMetadata(),
        }),
      ],
      skipped: [],
    });
    api.createTask.mockImplementationOnce(() => pending);
    const container = await mount(api, 2);
    const input = container.querySelector<HTMLInputElement>(
      '[data-testid="source-input"]',
    )!;
    const submitButton = container.querySelector<HTMLButtonElement>(
      '[data-testid="task-form"] button[type="submit"]',
    )!;

    submitSource(container, '  BV12345678901  ');
    expect(api.createTask).toHaveBeenCalledWith('  BV12345678901  ');
    expect(input.disabled).toBe(true);
    expect(submitButton.disabled).toBe(true);
    expect(
      container.querySelector('[data-testid="part-probing"]')?.textContent,
    ).toContain('正在查询分 P');
    expect(
      container.querySelector('[data-testid="part-selection"]'),
    ).toBeNull();
    expect(container.querySelector('[data-testid="part-cancel"]')).toBeNull();
    // A duplicate submit while probing is ignored.
    submitSource(container, 'BV12345678901');
    expect(api.createTask).toHaveBeenCalledTimes(1);

    resolveCreate?.({ ok: true, selection });
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="part-selection"]'),
      ).not.toBeNull(),
    );
    expect(container.querySelector('[data-testid="part-probing"]')).toBeNull();
    const panel = container.querySelector<HTMLElement>(
      '[data-testid="part-selection"]',
    )!;
    const radios = Array.from(
      panel.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
    );
    expect(radios.map((radio) => radio.dataset.testid)).toEqual([
      'part-option-1',
      'part-option-2',
    ]);
    expect(new Set(radios.map((radio) => radio.name)).size).toBe(1);
    expect(radios.map((radio) => radio.value)).toEqual(['1', '2']);
    expect(radios.every((radio) => !radio.checked)).toBe(true);
    expect(radios.every((radio) => !radio.disabled)).toBe(true);
    expect(panel.textContent).toContain(
      '多 P 视频 <img src=x onerror=alert(1)>',
    );
    expect(panel.querySelector('img')).toBeNull();
    expect(panel.querySelector('b')).toBeNull();
    expect(panel.textContent).toContain('P1');
    expect(panel.textContent).toContain('第二讲 <b>正文</b>');
    expect(panel.textContent).toContain('01:05');
    expect(panel.textContent).toContain('02:05');
    expect(
      panel.querySelector('[data-testid="part-existing-1"]')?.textContent,
    ).toBe('已有任务');
    expect(panel.querySelector('[data-testid="part-existing-2"]')).toBeNull();
    const createButton = panel.querySelector<HTMLButtonElement>(
      '[data-testid="part-create"]',
    )!;
    expect(createButton.disabled).toBe(true);
    expect(
      panel.querySelector<HTMLButtonElement>('[data-testid="part-cancel"]'),
    ).not.toBeNull();
    expect(api.createPart).not.toHaveBeenCalled();
    expect(api.listTasks).toHaveBeenCalledTimes(1);
  });

  it('refreshes existing markers while preserving the selected row and source snapshot', async () => {
    vi.useFakeTimers();
    const api = panelApi({ stages: [] });
    const p1Task = taskSummary({
      id: 't-p1',
      bvid: 'BV12345678901',
      episodeNumber: 1,
      canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=1',
      title: '第一讲',
    });
    const p2Task = taskSummary({
      id: 't-p2',
      bvid: 'BV12345678901',
      episodeNumber: 2,
      canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=2',
      title: '第二讲',
    });
    api.listTasks.mockResolvedValueOnce({ tasks: [p1Task], skipped: [] });
    api.createTask.mockResolvedValueOnce({ ok: true, selection });
    const container = document.getElementById('panel') as HTMLElement;
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    renderTaskPanel(container, api);
    await vi.advanceTimersByTimeAsync(0);
    const input = container.querySelector<HTMLInputElement>(
      '[data-testid="source-input"]',
    )!;
    submitSource(container, '  BV12345678901  ');
    await vi.advanceTimersByTimeAsync(0);
    expect(
      container.querySelector('[data-testid="part-selection"]'),
    ).not.toBeNull();
    const radio2 = container.querySelector<HTMLInputElement>(
      '[data-testid="part-option-2"]',
    )!;
    radio2.checked = true;
    radio2.dispatchEvent(new Event('change', { bubbles: true }));
    expect(
      container.querySelector<HTMLButtonElement>('[data-testid="part-create"]')
        ?.disabled,
    ).toBe(false);

    api.listTasks.mockResolvedValue({ tasks: [p2Task], skipped: [] });
    await vi.advanceTimersByTimeAsync(1000);
    expect(
      container.querySelector('[data-testid="part-existing-2"]')?.textContent,
    ).toBe('已有任务');
    const refreshedRadio2 = container.querySelector<HTMLInputElement>(
      '[data-testid="part-option-2"]',
    )!;
    expect(refreshedRadio2.checked).toBe(true);
    expect(
      container.querySelector<HTMLButtonElement>('[data-testid="part-create"]')
        ?.disabled,
    ).toBe(false);
    expect(input.value).toBe('  BV12345678901  ');

    api.createPart.mockResolvedValueOnce({
      ok: true,
      created: false,
      task: p2Task,
    });
    container
      .querySelector<HTMLButtonElement>('[data-testid="part-create"]')
      ?.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.createPart).toHaveBeenCalledWith('  BV12345678901  ', 2);
  });

  it('cancels a pending selection without calling createPart or creating a task', async () => {
    const api = panelApi({ stages: [] });
    api.listTasks.mockResolvedValue({ tasks: [], skipped: [] });
    api.createTask.mockResolvedValueOnce({ ok: true, selection });
    const container = await mount(api);
    submitSource(container, 'BV12345678901');
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="part-selection"]'),
      ).not.toBeNull(),
    );

    container
      .querySelector<HTMLButtonElement>('[data-testid="part-cancel"]')
      ?.click();
    expect(
      container.querySelector('[data-testid="part-selection"]'),
    ).toBeNull();
    expect(container.querySelector('[data-testid="part-probing"]')).toBeNull();
    const input = container.querySelector<HTMLInputElement>(
      '[data-testid="source-input"]',
    )!;
    expect(input.value).toBe('BV12345678901');
    expect(input.disabled).toBe(false);
    expect(
      container.querySelector<HTMLButtonElement>(
        '[data-testid="task-form"] button[type="submit"]',
      )?.disabled,
    ).toBe(false);
    expect(api.createPart).not.toHaveBeenCalled();
    expect(
      container.querySelectorAll('[data-testid="task-item"]'),
    ).toHaveLength(0);
  });

  it('disables selection controls while submitting and retains the choice after failure for retry', async () => {
    type CreatePartResult = Awaited<
      ReturnType<ReturnType<typeof panelApi>['createPart']>
    >;
    let resolvePart: ((value: CreatePartResult) => void) | undefined;
    const pending = new Promise<CreatePartResult>((resolve) => {
      resolvePart = resolve;
    });
    const api = panelApi({ stages: [] });
    api.listTasks.mockResolvedValue({ tasks: [], skipped: [] });
    api.createTask.mockResolvedValueOnce({ ok: true, selection });
    const container = await mount(api);
    submitSource(container, 'BV12345678901');
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="part-selection"]'),
      ).not.toBeNull(),
    );
    const radio1 = container.querySelector<HTMLInputElement>(
      '[data-testid="part-option-1"]',
    )!;
    radio1.checked = true;
    radio1.dispatchEvent(new Event('change', { bubbles: true }));
    api.createPart.mockImplementationOnce(() => pending);

    container
      .querySelector<HTMLButtonElement>('[data-testid="part-create"]')
      ?.click();
    expect(api.createPart).toHaveBeenCalledWith('BV12345678901', 1);
    const createButton = container.querySelector<HTMLButtonElement>(
      '[data-testid="part-create"]',
    )!;
    const cancelButton = container.querySelector<HTMLButtonElement>(
      '[data-testid="part-cancel"]',
    )!;
    expect(createButton.textContent).toBe('创建中…');
    expect(createButton.disabled).toBe(true);
    expect(cancelButton.disabled).toBe(true);
    expect(
      Array.from(
        container.querySelectorAll<HTMLInputElement>(
          '[data-testid="part-selection"] input[type="radio"]',
        ),
      ).every((radio) => radio.disabled),
    ).toBe(true);

    resolvePart?.({
      ok: false,
      code: 'NETWORK_ERROR',
      message: '网络错误',
    });
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-error"]')?.textContent,
      ).toBe('NETWORK_ERROR: 网络错误'),
    );
    expect(
      container.querySelector('[data-testid="part-selection"]'),
    ).not.toBeNull();
    const restoredRadio1 = container.querySelector<HTMLInputElement>(
      '[data-testid="part-option-1"]',
    )!;
    expect(restoredRadio1.checked).toBe(true);
    expect(restoredRadio1.disabled).toBe(false);
    expect(
      container.querySelector<HTMLButtonElement>('[data-testid="part-create"]')
        ?.disabled,
    ).toBe(false);
    expect(
      container.querySelector<HTMLButtonElement>('[data-testid="part-cancel"]')
        ?.disabled,
    ).toBe(false);

    const newTask = taskSummary({
      id: 't-new',
      bvid: 'BV12345678901',
      episodeNumber: 1,
      canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=1',
      title: '第一讲',
      metadata: taskMetadata(),
    });
    api.createPart.mockResolvedValueOnce({
      ok: true,
      created: true,
      task: newTask,
    });
    api.listTasks.mockResolvedValue({ tasks: [newTask], skipped: [] });
    container
      .querySelector<HTMLButtonElement>('[data-testid="part-create"]')
      ?.click();
    await vi.waitFor(() => expect(api.createPart).toHaveBeenCalledTimes(2));
    expect(api.createPart).toHaveBeenNthCalledWith(2, 'BV12345678901', 1);
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="part-selection"]'),
      ).toBeNull(),
    );
    const input = container.querySelector<HTMLInputElement>(
      '[data-testid="source-input"]',
    )!;
    await vi.waitFor(() => expect(input.value).toBe(''));
    expect(input.disabled).toBe(false);
    expect(
      container.querySelector<HTMLButtonElement>(
        '[data-testid="task-form"] button[type="submit"]',
      )?.disabled,
    ).toBe(false);
    expect(
      container.querySelectorAll('[data-testid="task-item"]'),
    ).toHaveLength(1);
  });

  it('opens an existing selected part with created=false even when another task is active', async () => {
    const existing = taskSummary({
      id: 't-p2',
      bvid: 'BV12345678901',
      episodeNumber: 2,
      canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=2',
      title: '第二讲',
      metadata: taskMetadata(),
    });
    const other = taskSummary({
      id: 't-other',
      bvid: 'BV99999999999',
      episodeNumber: 1,
      canonicalUrl: 'https://www.bilibili.com/video/BV99999999999?p=1',
      title: '其他任务',
      metadata: taskMetadata(),
    });
    const otherDetail: PanelDetail = {
      ...SEVEN_PENDING,
      source: {
        bvid: 'BV99999999999',
        episodeNumber: 1,
        durationSeconds: null,
        title: '其他任务',
      },
    };
    const existingDetail: PanelDetail = {
      ...SEVEN_PENDING,
      source: {
        bvid: 'BV12345678901',
        episodeNumber: 2,
        durationSeconds: null,
        title: '第二讲',
      },
    };
    const api = panelApi(otherDetail);
    api.listTasks.mockResolvedValue({
      tasks: [existing, other],
      skipped: [],
    });
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 't-p2' ? existingDetail : otherDetail,
    }));
    api.createTask.mockResolvedValueOnce({ ok: true, selection });
    api.createPart.mockResolvedValueOnce({
      ok: true,
      created: false,
      task: existing,
    });
    const container = await mount(api, 2);
    const otherButton = Array.from(
      container.querySelectorAll<HTMLButtonElement>(
        '[data-testid="task-item"]',
      ),
    ).find((button) => button.textContent === '其他任务')!;
    otherButton.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('其他任务'),
    );

    submitSource(container, 'BV12345678901');
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="part-selection"]'),
      ).not.toBeNull(),
    );
    const radio2 = container.querySelector<HTMLInputElement>(
      '[data-testid="part-option-2"]',
    )!;
    radio2.checked = true;
    radio2.dispatchEvent(new Event('change', { bubbles: true }));
    container
      .querySelector<HTMLButtonElement>('[data-testid="part-create"]')
      ?.click();
    await vi.waitFor(() => expect(api.getTask).toHaveBeenCalledWith('t-p2'));
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('第二讲'),
    );
    expect(api.createPart).toHaveBeenCalledWith('BV12345678901', 2);
    expect(
      container.querySelector('[data-testid="part-selection"]'),
    ).toBeNull();
    expect(
      container.querySelectorAll('[data-testid="task-item"]'),
    ).toHaveLength(2);
    const input = container.querySelector<HTMLInputElement>(
      '[data-testid="source-input"]',
    )!;
    expect(input.value).toBe('BV12345678901');
    expect(input.disabled).toBe(false);
  });

  it('resets to idle and shows recovery when createPart returns ROOT_UNAVAILABLE', async () => {
    const api = panelApi({ stages: [] });
    api.listTasks.mockResolvedValue({ tasks: [], skipped: [] });
    api.createTask.mockResolvedValueOnce({ ok: true, selection });
    api.createPart.mockResolvedValueOnce({
      ok: false,
      code: 'ROOT_UNAVAILABLE',
      message: '任务根目录不可用，请重新选择任务根目录。',
    });
    const container = await mount(api);
    submitSource(container, 'BV12345678901');
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="part-selection"]'),
      ).not.toBeNull(),
    );
    const radio1 = container.querySelector<HTMLInputElement>(
      '[data-testid="part-option-1"]',
    )!;
    radio1.checked = true;
    radio1.dispatchEvent(new Event('change', { bubbles: true }));
    container
      .querySelector<HTMLButtonElement>('[data-testid="part-create"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector<HTMLElement>(
          '[data-testid="root-unavailable-recovery"]',
        )?.hidden,
      ).toBe(false),
    );
    expect(
      container.querySelector('[data-testid="part-selection"]'),
    ).toBeNull();
    const input = container.querySelector<HTMLInputElement>(
      '[data-testid="source-input"]',
    )!;
    expect(input.disabled).toBe(false);
    expect(
      container.querySelector<HTMLButtonElement>(
        '[data-testid="task-form"] button[type="submit"]',
      )?.disabled,
    ).toBe(false);
    expect(
      container.querySelector('[data-testid="task-error"]')?.textContent,
    ).toContain('任务根目录不可用');
  });

  it('opens a directly returned existing task even when another task is active', async () => {
    const activeTask = taskSummary({
      id: 't-active',
      bvid: 'BV11111111111',
      episodeNumber: 1,
      canonicalUrl: 'https://www.bilibili.com/video/BV11111111111?p=1',
      title: '当前任务',
      metadata: taskMetadata(),
    });
    const returnedTask = taskSummary({
      id: 't-returned',
      bvid: 'BV22222222222',
      episodeNumber: 2,
      canonicalUrl: 'https://www.bilibili.com/video/BV22222222222?p=2',
      title: '返回任务',
      metadata: taskMetadata(),
    });
    const activeDetail: PanelDetail = {
      ...SEVEN_PENDING,
      source: {
        bvid: 'BV11111111111',
        episodeNumber: 1,
        durationSeconds: null,
        title: '当前任务',
      },
    };
    const returnedDetail: PanelDetail = {
      ...SEVEN_PENDING,
      source: {
        bvid: 'BV22222222222',
        episodeNumber: 2,
        durationSeconds: null,
        title: '返回任务',
      },
    };
    const api = panelApi(activeDetail);
    api.listTasks.mockResolvedValue({
      tasks: [activeTask, returnedTask],
      skipped: [],
    });
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 't-returned' ? returnedDetail : activeDetail,
    }));
    api.createTask.mockResolvedValueOnce({
      ok: true,
      created: false,
      task: returnedTask,
    });
    const container = await mount(api, 2);
    const activeButton = Array.from(
      container.querySelectorAll<HTMLButtonElement>(
        '[data-testid="task-item"]',
      ),
    ).find((button) => button.textContent === '当前任务')!;
    activeButton.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('当前任务'),
    );

    submitSource(container, 'BV22222222222');
    await vi.waitFor(() =>
      expect(api.getTask).toHaveBeenCalledWith('t-returned'),
    );
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('返回任务'),
    );
    const input = container.querySelector<HTMLInputElement>(
      '[data-testid="source-input"]',
    )!;
    expect(input.value).toBe('BV22222222222');
    expect(input.disabled).toBe(false);
    expect(api.createTask).toHaveBeenCalledWith('BV22222222222');
  });
});

describe('task panel parent video titles', () => {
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

  it('shows the part title as the list label and a separate parent title line when different', async () => {
    const longVideoTitle = '父'.repeat(65);
    const rawVideoTitle = '多 P 视频 <img src=x onerror=alert(1)>';
    const api = panelApi({ stages: [] });
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't-multi',
          title: '第一讲：基础',
          videoTitle: rawVideoTitle,
          episodeNumber: 1,
          metadata: taskMetadata(),
        }),
        taskSummary({
          id: 't-same',
          title: '单 P 标题',
          videoTitle: '  单 P 标题  ',
          episodeNumber: 1,
        }),
        taskSummary({
          id: 't-old',
          title: '旧任务标题',
          episodeNumber: 1,
        }),
        taskSummary({
          id: 't-long',
          title: '长分 P 标题',
          videoTitle: longVideoTitle,
          episodeNumber: 2,
        }),
      ],
      skipped: [],
    });
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const container = document.getElementById('panel') as HTMLElement;
    renderTaskPanel(container, api);
    await vi.waitFor(() =>
      expect(
        container.querySelectorAll('[data-testid="task-item"]'),
      ).toHaveLength(4),
    );
    const buttons = Array.from(
      container.querySelectorAll<HTMLButtonElement>(
        '[data-testid="task-item"]',
      ),
    );
    const multiButton = buttons.find(
      (button) => button.textContent === '第一讲：基础',
    )!;
    expect(multiButton).toBeDefined();
    const multiParent = multiButton.parentElement?.querySelector(
      '[data-testid="task-item-video-title"]',
    );
    expect(multiParent?.textContent).toBe(rawVideoTitle);
    expect(multiParent?.getAttribute('title')).toBe(rawVideoTitle);
    expect(container.querySelector('img')).toBeNull();

    const sameButton = buttons.find(
      (button) => button.textContent === '单 P 标题',
    )!;
    expect(
      sameButton.parentElement?.querySelector(
        '[data-testid="task-item-video-title"]',
      ),
    ).toBeNull();
    const oldButton = buttons.find(
      (button) => button.textContent === '旧任务标题',
    )!;
    expect(
      oldButton.parentElement?.querySelector(
        '[data-testid="task-item-video-title"]',
      ),
    ).toBeNull();
    const longButton = buttons.find(
      (button) => button.textContent === '长分 P 标题',
    )!;
    const longParent = longButton.parentElement?.querySelector(
      '[data-testid="task-item-video-title"]',
    );
    expect([...(longParent?.textContent ?? '')]).toHaveLength(61);
    expect(longParent?.textContent?.endsWith('…')).toBe(true);
    expect(longParent?.getAttribute('title')).toBe(longVideoTitle);
  });

  it('shows the detail parent title only when different and prefers detail source data', async () => {
    const rawVideoTitle = '父标题 <img src=x onerror=alert(1)>';
    const detail: PanelDetail = {
      ...SEVEN_PENDING,
      displayName: '自定义名称',
      source: {
        bvid: 'BV1pGCHzdErG',
        episodeNumber: 2,
        durationSeconds: 120,
        title: '第二讲',
        videoTitle: rawVideoTitle,
      },
    };
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: 'BV1pGCHzdErG',
          episodeNumber: 2,
          title: '第二讲',
          videoTitle: '摘要里的父标题',
          displayName: '自定义名称',
          metadata: taskMetadata(),
        }),
      ],
      skipped: [],
    });
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const container = document.getElementById('panel') as HTMLElement;
    renderTaskPanel(container, api);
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
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('自定义名称'),
    );
    const parent = container.querySelector(
      '[data-testid="task-detail-video-title"]',
    );
    expect(parent?.textContent).toBe(`视频：${rawVideoTitle}`);
    expect(container.querySelector('img')).toBeNull();

    (
      window as unknown as { __taskPanelCleanup?: () => void }
    ).__taskPanelCleanup?.();
    document.body.innerHTML = '<main id="panel"></main>';
    const summaryOnlyDetail: PanelDetail = {
      ...SEVEN_PENDING,
      source: {
        bvid: 'BV1pGCHzdErG',
        episodeNumber: 2,
        durationSeconds: 120,
        title: '第二讲',
      },
    };
    const summaryApi = panelApi(summaryOnlyDetail);
    summaryApi.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: 'BV1pGCHzdErG',
          episodeNumber: 2,
          title: '第二讲',
          videoTitle: '摘要父标题',
          metadata: taskMetadata(),
        }),
      ],
      skipped: [],
    });
    renderTaskPanel(
      document.getElementById('panel') as HTMLElement,
      summaryApi,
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
      expect(
        document.querySelector('[data-testid="task-detail-name"]')?.textContent,
      ).toBe('第二讲'),
    );
    expect(
      document.querySelector('[data-testid="task-detail-video-title"]')
        ?.textContent,
    ).toBe('视频：摘要父标题');

    (
      window as unknown as { __taskPanelCleanup?: () => void }
    ).__taskPanelCleanup?.();
    document.body.innerHTML = '<main id="panel"></main>';
    const legacyDetail: PanelDetail = {
      ...SEVEN_PENDING,
      source: {
        bvid: 'BV1pGCHzdErG',
        episodeNumber: 2,
        durationSeconds: 120,
        title: '旧任务标题',
      },
    };
    const legacyApi = panelApi(legacyDetail);
    legacyApi.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: 'BV1pGCHzdErG',
          episodeNumber: 2,
          title: '旧任务标题',
          metadata: taskMetadata(),
        }),
      ],
      skipped: [],
    });
    renderTaskPanel(document.getElementById('panel') as HTMLElement, legacyApi);
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="task-item"]'),
      ).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="task-detail-name"]')?.textContent,
      ).toBe('旧任务标题'),
    );
    expect(
      document.querySelector('[data-testid="task-detail-video-title"]'),
    ).toBeNull();
  });

  it('refreshes the active detail when polling observes a new parent video title', async () => {
    vi.useFakeTimers();
    const partTitleState: { videoTitle?: string } = {};
    let currentDetail: PanelDetail = {
      stages: [SEVEN_PENDING.stages[0]!],
      source: {
        bvid: 'BV12345678901',
        episodeNumber: 1,
        durationSeconds: 120,
        title: '第一讲',
      },
    };
    const api = panelApi(currentDetail);
    api.listTasks.mockImplementation(async () => ({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: 'BV12345678901',
          episodeNumber: 1,
          title: '第一讲',
          ...(partTitleState.videoTitle
            ? { videoTitle: partTitleState.videoTitle }
            : {}),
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
    expect(api.getTask).toHaveBeenCalledTimes(1);
    expect(
      container.querySelector('[data-testid="task-detail-video-title"]'),
    ).toBeNull();

    partTitleState.videoTitle = '多 P 视频';
    currentDetail = {
      ...currentDetail,
      source: { ...currentDetail.source!, videoTitle: '多 P 视频' },
    };
    await vi.advanceTimersByTimeAsync(1000);
    expect(api.getTask).toHaveBeenCalledTimes(2);
    expect(
      container.querySelector('[data-testid="task-item-video-title"]')
        ?.textContent,
    ).toBe('多 P 视频');
    expect(
      container.querySelector('[data-testid="task-detail-video-title"]')
        ?.textContent,
    ).toBe('视频：多 P 视频');
  });
});

type TaskSummaryOverrides = Partial<Omit<PanelTaskSummary, 'metadata'>> & {
  id: string;
  metadata?: TaskVideoMetadata | undefined;
};

function taskSummary(overrides: TaskSummaryOverrides): PanelTaskSummary {
  const { metadata, ...rest } = overrides;
  const result: PanelTaskSummary = {
    bvid: 'BV12345678901',
    currentStage: 'environment',
    createdAt: '2026-12-24T00:00:00.000Z',
    ...rest,
  };
  if (metadata !== undefined) {
    result.metadata = metadata;
  }
  return result;
}

type TaskMetadataOverrides = Partial<
  Omit<TaskVideoMetadata, 'pages' | 'collection'>
> & {
  pages?: TaskVideoMetadata['pages'] | undefined;
  collection?: TaskVideoMetadata['collection'] | undefined;
};

function taskMetadata(
  overrides: TaskMetadataOverrides = {},
): TaskVideoMetadata {
  const base = {
    status: 'ok' as const,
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
  } as TaskVideoMetadata;
  if ('pages' in overrides) {
    if (overrides.pages === undefined) {
      delete base.pages;
    } else {
      base.pages = overrides.pages;
    }
  } else {
    base.pages = [
      { episodeNumber: 1, title: '默认分 P', durationSeconds: 120 },
    ];
  }
  if ('collection' in overrides) {
    if (overrides.collection === undefined) {
      delete base.collection;
    } else {
      base.collection = overrides.collection;
    }
  } else {
    base.collection = null;
  }
  return base;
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

  it('renders matching tasks in a flat list without category groups', async () => {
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
    expect(
      container.querySelectorAll('[data-testid="task-group"]'),
    ).toHaveLength(0);
    expect(
      container.querySelectorAll('[data-testid="task-group-header"]'),
    ).toHaveLength(0);
    expect(
      container.querySelectorAll('[data-testid="task-group-items"]'),
    ).toHaveLength(0);
    expect(taskButtons(container).map((button) => button.textContent)).toEqual([
      'Alpha 1',
      '未分类 1',
      'Beta 1',
      'Alpha 2',
    ]);

    chooseFilter(container, 'task-filter-status', 'completed');
    await vi.waitFor(() => expect(taskButtons(container)).toHaveLength(2));
    expect(taskButtons(container).map((button) => button.textContent)).toEqual([
      'Alpha 1',
      'Beta 1',
    ]);

    container
      .querySelector<HTMLButtonElement>('[data-testid="task-filter-clear"]')
      ?.click();
    await vi.waitFor(() => expect(taskButtons(container)).toHaveLength(4));
    expect(taskButtons(container).map((button) => button.textContent)).toEqual([
      'Alpha 1',
      '未分类 1',
      'Beta 1',
      'Alpha 2',
    ]);

    (
      window as unknown as { __taskPanelCleanup?: () => void }
    ).__taskPanelCleanup?.();
    document.body.innerHTML = '<main id="panel"></main>';
    const rebuilt = await mountPanel(api);
    await vi.waitFor(() => expect(taskButtons(rebuilt)).toHaveLength(4));
    expect(
      rebuilt.querySelectorAll('[data-testid="task-group-header"]'),
    ).toHaveLength(0);
    expect(taskButtons(rebuilt).map((button) => button.textContent)).toEqual([
      'Alpha 1',
      '未分类 1',
      'Beta 1',
      'Alpha 2',
    ]);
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

describe('task panel detail parts', () => {
  const MULTI_BVID = 'BV1pGCHzdErG';
  type DetailBatchResult = BatchCreatePartsResult;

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

  function resetPanel(): void {
    (
      window as unknown as { __taskPanelCleanup?: () => void }
    ).__taskPanelCleanup?.();
    document.body.innerHTML = '<main id="panel"></main>';
  }

  function multiMetadata(
    pages?: TaskVideoMetadata['pages'],
  ): TaskVideoMetadata {
    return taskMetadata({
      pages: pages ?? [
        { episodeNumber: 3, title: '   ', durationSeconds: 65 },
        {
          episodeNumber: 1,
          title: '  第一讲 <b>粗体</b>  ',
          durationSeconds: 125,
        },
        { episodeNumber: 2, title: '第二讲', durationSeconds: 130 },
      ],
    });
  }

  function multiDetail(overrides: Partial<PanelDetail> = {}): PanelDetail {
    return {
      ...SEVEN_PENDING,
      metadata: multiMetadata(),
      source: {
        bvid: MULTI_BVID,
        episodeNumber: 2,
        durationSeconds: 130,
        title: '第二讲',
        videoTitle: '父视频 <img src=x onerror=alert(1)>',
      },
      ...overrides,
    };
  }

  function legacyDetail(): PanelDetail {
    return {
      ...SEVEN_PENDING,
      metadata: taskMetadata({
        pages: undefined,
        uploader: 'LegacyUp',
      }),
      source: {
        bvid: MULTI_BVID,
        episodeNumber: 2,
        durationSeconds: null,
        title: '旧任务',
      },
    };
  }

  async function openDetail(
    detail: PanelDetail,
    api: ReturnType<typeof panelApi>,
  ): Promise<HTMLElement> {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const container = document.getElementById('panel') as HTMLElement;
    renderTaskPanel(container, api);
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
        container.querySelector('[data-testid="task-detail-name"]'),
      ).not.toBeNull(),
    );
    return container;
  }

  function partRow(
    container: HTMLElement,
    episode: number,
  ): HTMLElement | null {
    return container.querySelector<HTMLElement>(
      `[data-testid="detail-part-${episode}"]`,
    );
  }

  function card(container: HTMLElement): HTMLElement {
    return container.querySelector<HTMLElement>(
      '[data-testid="task-metadata-card"]',
    )!;
  }

  function partCheckbox(
    container: HTMLElement,
    episode: number,
  ): HTMLInputElement | null {
    return container.querySelector<HTMLInputElement>(
      `[data-testid="detail-part-checkbox-${episode}"]`,
    );
  }

  function batchButton(container: HTMLElement): HTMLButtonElement {
    return container.querySelector<HTMLButtonElement>(
      '[data-testid="detail-part-batch-submit"]',
    )!;
  }

  function resultsContainer(container: HTMLElement): HTMLElement | null {
    return container.querySelector<HTMLElement>(
      '[data-testid="detail-parts-results"]',
    );
  }

  function partTask(
    episode: number,
    title: string,
    id = `part-task-${episode}`,
  ): SharedTaskSummary {
    return {
      id,
      canonicalUrl: `https://www.bilibili.com/video/${MULTI_BVID}?p=${episode}`,
      bvid: MULTI_BVID,
      episodeNumber: episode,
      title,
      createdAt: '2026-12-24T00:00:00.000Z',
      updatedAt: '2026-12-24T00:00:00.000Z',
      currentStage: 'environment',
      status: 'pending',
      metadata: taskMetadata(),
    };
  }

  function activePartTask(detail: PanelDetail): PanelTaskSummary {
    return taskSummary({
      id: 't1',
      bvid: MULTI_BVID,
      episodeNumber: 2,
      title: '第二讲',
      canonicalUrl: `https://www.bilibili.com/video/${MULTI_BVID}?p=2`,
      metadata: detail.metadata,
    });
  }

  function otherMultiDetail(): PanelDetail {
    return {
      ...multiDetail(),
      source: {
        bvid: 'BV99999999999',
        episodeNumber: 2,
        durationSeconds: 130,
        title: '另一任务',
        videoTitle: '另一个父视频',
      },
    };
  }

  function otherTask(detail: PanelDetail): PanelTaskSummary {
    return taskSummary({
      id: 't2',
      bvid: 'BV99999999999',
      episodeNumber: 2,
      title: '另一任务',
      canonicalUrl: 'https://www.bilibili.com/video/BV99999999999?p=2',
      metadata: detail.metadata,
    });
  }

  function fourPageDetail(): PanelDetail {
    return multiDetail({
      metadata: multiMetadata([
        { episodeNumber: 4, title: '第四讲', durationSeconds: 95 },
        { episodeNumber: 1, title: '第一讲', durationSeconds: 125 },
        { episodeNumber: 2, title: '第二讲', durationSeconds: 130 },
        { episodeNumber: 3, title: '第三讲', durationSeconds: 65 },
      ]),
    });
  }

  function runningDetail(base: PanelDetail): PanelDetail {
    return {
      ...base,
      stages: base.stages.map((stage, index) => ({
        ...stage,
        status: index < 2 ? 'succeeded' : index === 2 ? 'running' : 'pending',
        ...(index === 2 ? { startedAt: '2026-12-24T00:00:00.000Z' } : {}),
      })),
    };
  }

  it('lists parts in ascending order with current, existing and creatable states as text', async () => {
    const detail = multiDetail();
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: MULTI_BVID,
          episodeNumber: 2,
          title: '第二讲',
          canonicalUrl: `https://www.bilibili.com/video/${MULTI_BVID}?p=2`,
          metadata: detail.metadata,
        }),
        taskSummary({
          id: 'existing-p1',
          bvid: MULTI_BVID,
          episodeNumber: 1,
          title: '第一讲',
          canonicalUrl: `https://www.bilibili.com/video/${MULTI_BVID}?p=1`,
          metadata: taskMetadata(),
        }),
      ],
      skipped: [],
    });
    const container = await openDetail(detail, api);
    expect(api.refreshTaskMetadata).not.toHaveBeenCalled();
    const section = container.querySelector<HTMLElement>(
      '[data-testid="detail-parts"]',
    );
    expect(section).not.toBeNull();
    const description = container.querySelector(
      '[data-testid="metadata-description"]',
    )!;
    expect(
      description.compareDocumentPosition(section!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const rows = Array.from(
      container.querySelectorAll<HTMLElement>(
        '[data-testid="detail-parts-list"] > li',
      ),
    );
    expect(rows.map((row) => row.dataset.testid)).toEqual([
      'detail-part-1',
      'detail-part-2',
      'detail-part-3',
    ]);

    const p1 = partRow(container, 1)!;
    expect(
      p1.querySelector('[data-testid="detail-part-index-1"]')?.textContent,
    ).toBe('P1');
    const p1Title = p1.querySelector<HTMLElement>(
      '[data-testid="detail-part-title-1"]',
    )!;
    expect(p1Title.textContent).toBe('第一讲 <b>粗体</b>');
    expect(p1Title.title).toBe('第一讲 <b>粗体</b>');
    expect(p1.querySelector('b')).toBeNull();
    expect(
      p1.querySelector('[data-testid="detail-part-duration-1"]')?.textContent,
    ).toBe('02:05');
    expect(
      p1.querySelector('[data-testid="detail-part-existing-1"]')?.textContent,
    ).toBe('已有任务');
    expect(
      p1.querySelector('[data-testid="detail-part-open-1"]'),
    ).not.toBeNull();
    expect(p1.querySelector('[data-testid="detail-part-create-1"]')).toBeNull();

    const p2 = partRow(container, 2)!;
    expect(
      p2.querySelector('[data-testid="detail-part-current-2"]')?.textContent,
    ).toBe('当前');
    expect(
      p2.querySelector('[data-testid="detail-part-existing-2"]'),
    ).toBeNull();
    expect(p2.querySelector('[data-testid="detail-part-create-2"]')).toBeNull();
    expect(p2.querySelector('[data-testid="detail-part-open-2"]')).toBeNull();

    const p3 = partRow(container, 3)!;
    const p3Title = p3.querySelector<HTMLElement>(
      '[data-testid="detail-part-title-3"]',
    )!;
    expect(p3Title.textContent).toBe('父视频 <img src=x onerror=alert(1)>');
    expect(p3Title.title).toBe('父视频 <img src=x onerror=alert(1)>');
    expect(p3.querySelector('img')).toBeNull();
    expect(
      p3.querySelector('[data-testid="detail-part-duration-3"]')?.textContent,
    ).toBe('01:05');
    expect(
      p3.querySelector('[data-testid="detail-part-current-3"]'),
    ).toBeNull();
    expect(
      p3.querySelector('[data-testid="detail-part-existing-3"]'),
    ).toBeNull();
    expect(
      p3.querySelector('[data-testid="detail-part-create-3"]')?.textContent,
    ).toBe('创建任务');
    expect(card(container).textContent).not.toContain('ugc_season');
  });

  it('ignores metadata pages with non-positive durations when building the part list', async () => {
    const detail = multiDetail({
      metadata: multiMetadata([
        { episodeNumber: 1, title: '零时长', durationSeconds: 0 },
        { episodeNumber: 2, title: '第二讲', durationSeconds: 130 },
        { episodeNumber: 3, title: '第三讲', durationSeconds: 60 },
      ]),
    });
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: MULTI_BVID,
          episodeNumber: 2,
          title: '第二讲',
          canonicalUrl: `https://www.bilibili.com/video/${MULTI_BVID}?p=2`,
          metadata: detail.metadata,
        }),
      ],
      skipped: [],
    });
    const container = await openDetail(detail, api);
    const rows = Array.from(
      container.querySelectorAll<HTMLElement>(
        '[data-testid="detail-parts-list"] > li',
      ),
    );
    expect(rows.map((row) => row.dataset.testid)).toEqual([
      'detail-part-2',
      'detail-part-3',
    ]);
    expect(partRow(container, 1)).toBeNull();
  });

  it('hides the part area for single-page tasks while keeping metadata and stages', async () => {
    const detail: PanelDetail = {
      ...SEVEN_PENDING,
      metadata: taskMetadata({
        pages: [{ episodeNumber: 1, title: '唯一分 P', durationSeconds: 120 }],
      }),
      source: {
        bvid: MULTI_BVID,
        episodeNumber: 1,
        durationSeconds: 120,
        title: '唯一分 P',
      },
    };
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: MULTI_BVID,
          episodeNumber: 1,
          metadata: detail.metadata,
        }),
      ],
      skipped: [],
    });
    const container = await openDetail(detail, api);
    expect(container.querySelector('[data-testid="detail-parts"]')).toBeNull();
    expect(
      container.querySelector('[data-testid="metadata-main-category"]')
        ?.textContent,
    ).toBe('科技');
    expect(
      container.querySelector('[data-testid="stage-item-material"]'),
    ).not.toBeNull();
    expect(api.refreshTaskMetadata).not.toHaveBeenCalled();
  });

  it('opens an existing part task without calling creation', async () => {
    const detail = multiDetail();
    const p1Detail: PanelDetail = {
      ...SEVEN_PENDING,
      metadata: taskMetadata({
        pages: [{ episodeNumber: 1, title: '第一讲', durationSeconds: 125 }],
      }),
      source: {
        bvid: MULTI_BVID,
        episodeNumber: 1,
        durationSeconds: 125,
        title: '第一讲',
      },
    };
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: MULTI_BVID,
          episodeNumber: 2,
          title: '第二讲',
          canonicalUrl: `https://www.bilibili.com/video/${MULTI_BVID}?p=2`,
          metadata: detail.metadata,
        }),
        taskSummary({
          id: 'existing-p1',
          bvid: MULTI_BVID,
          episodeNumber: 1,
          title: '第一讲',
          canonicalUrl: `https://www.bilibili.com/video/${MULTI_BVID}?p=1`,
          metadata: p1Detail.metadata,
        }),
      ],
      skipped: [],
    });
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 'existing-p1' ? p1Detail : detail,
    }));
    const container = await openDetail(detail, api);
    container
      .querySelector<HTMLButtonElement>('[data-testid="detail-part-open-1"]')
      ?.click();
    await vi.waitFor(() =>
      expect(api.getTask).toHaveBeenCalledWith('existing-p1'),
    );
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('第一讲'),
    );
    expect(api.createPart).not.toHaveBeenCalled();
    expect(api.createParts).not.toHaveBeenCalled();
  });

  it('creates a single missing part with its canonical URL and opens the new task', async () => {
    const detail = multiDetail();
    type CreatePartResult = Awaited<
      ReturnType<ReturnType<typeof panelApi>['createPart']>
    >;
    let resolveCreate: ((value: CreatePartResult) => void) | undefined;
    const pendingCreate = new Promise<CreatePartResult>((resolve) => {
      resolveCreate = resolve;
    });
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: MULTI_BVID,
          episodeNumber: 2,
          title: '第二讲',
          canonicalUrl: `https://www.bilibili.com/video/${MULTI_BVID}?p=2`,
          metadata: detail.metadata,
        }),
        taskSummary({
          id: 'existing-p1',
          bvid: MULTI_BVID,
          episodeNumber: 1,
          title: '第一讲',
          canonicalUrl: `https://www.bilibili.com/video/${MULTI_BVID}?p=1`,
          metadata: taskMetadata(),
        }),
      ],
      skipped: [],
    });
    api.createPart.mockImplementationOnce(() => pendingCreate);
    const p3Detail: PanelDetail = {
      ...SEVEN_PENDING,
      metadata: taskMetadata({
        pages: [{ episodeNumber: 3, title: '第三讲', durationSeconds: 65 }],
      }),
      source: {
        bvid: MULTI_BVID,
        episodeNumber: 3,
        durationSeconds: 65,
        title: '第三讲',
      },
    };
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 'new-p3' ? p3Detail : detail,
    }));
    const container = await openDetail(detail, api);
    const createButton = container.querySelector<HTMLButtonElement>(
      '[data-testid="detail-part-create-3"]',
    )!;
    createButton.click();
    expect(api.createPart).toHaveBeenCalledWith(
      `https://www.bilibili.com/video/${MULTI_BVID}?p=3`,
      3,
    );
    const busyButton = container.querySelector<HTMLButtonElement>(
      '[data-testid="detail-part-create-3"]',
    )!;
    expect(busyButton.disabled).toBe(true);
    expect(busyButton.textContent).toBe('创建中…');
    expect(
      container.querySelector<HTMLButtonElement>(
        '[data-testid="detail-part-open-1"]',
      )?.disabled,
    ).toBe(true);
    expect(api.getTask).not.toHaveBeenCalledWith('new-p3');

    resolveCreate?.({
      ok: true,
      created: true,
      task: taskSummary({
        id: 'new-p3',
        bvid: MULTI_BVID,
        episodeNumber: 3,
        canonicalUrl: `https://www.bilibili.com/video/${MULTI_BVID}?p=3`,
        title: '',
      }),
    });
    await vi.waitFor(() => expect(api.getTask).toHaveBeenCalledWith('new-p3'));
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('第三讲'),
    );
    expect(api.refreshTaskMetadata).not.toHaveBeenCalled();
  });

  it('opens the existing task returned by single creation with created=false', async () => {
    const detail = multiDetail();
    const existingDetail: PanelDetail = {
      ...SEVEN_PENDING,
      metadata: taskMetadata({
        pages: [{ episodeNumber: 3, title: '第三讲', durationSeconds: 65 }],
      }),
      source: {
        bvid: MULTI_BVID,
        episodeNumber: 3,
        durationSeconds: 65,
        title: '第三讲',
      },
    };
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: MULTI_BVID,
          episodeNumber: 2,
          metadata: detail.metadata,
        }),
      ],
      skipped: [],
    });
    api.createPart.mockResolvedValueOnce({
      ok: true,
      created: false,
      task: taskSummary({
        id: 'existing-p3',
        bvid: MULTI_BVID,
        episodeNumber: 3,
        canonicalUrl: `https://www.bilibili.com/video/${MULTI_BVID}?p=3`,
        title: '第三讲',
      }),
    });
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 'existing-p3' ? existingDetail : detail,
    }));
    const container = await openDetail(detail, api);
    container
      .querySelector<HTMLButtonElement>('[data-testid="detail-part-create-3"]')
      ?.click();
    await vi.waitFor(() =>
      expect(api.getTask).toHaveBeenCalledWith('existing-p3'),
    );
    expect(api.createParts).not.toHaveBeenCalled();
  });

  it('shows single creation failure in the error region and restores controls', async () => {
    const detail = multiDetail();
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: MULTI_BVID,
          episodeNumber: 2,
          metadata: detail.metadata,
        }),
      ],
      skipped: [],
    });
    api.createPart.mockResolvedValueOnce({
      ok: false,
      code: 'TASK_DIRECTORY_FAILED',
      message: '写入失败',
    });
    const container = await openDetail(detail, api);
    const getCallsBefore = api.getTask.mock.calls.length;
    container
      .querySelector<HTMLButtonElement>('[data-testid="detail-part-create-3"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-error"]')?.textContent,
      ).toContain('TASK_DIRECTORY_FAILED: 写入失败'),
    );
    expect(api.getTask.mock.calls.length).toBe(getCallsBefore);
    const restored = container.querySelector<HTMLButtonElement>(
      '[data-testid="detail-part-create-3"]',
    )!;
    expect(restored.disabled).toBe(false);
    expect(restored.textContent).toBe('创建任务');
    expect(
      container.querySelector('[data-testid="task-detail-name"]')?.textContent,
    ).toBe('第二讲');
  });

  it('disables part creation and shows an explicit error when the BVID is missing or invalid', async () => {
    const detail = multiDetail({
      source: {
        bvid: 'bad',
        episodeNumber: 2,
        durationSeconds: 130,
        title: '第二讲',
      },
    });
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: 'bad',
          episodeNumber: 2,
          metadata: detail.metadata,
        }),
      ],
      skipped: [],
    });
    const container = await openDetail(detail, api);
    expect(
      container.querySelector('[data-testid="detail-parts-invalid-bvid"]')
        ?.textContent,
    ).toContain('BV');
    const createButton = container.querySelector<HTMLButtonElement>(
      '[data-testid="detail-part-create-3"]',
    )!;
    expect(createButton.disabled).toBe(true);
    createButton.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.createPart).not.toHaveBeenCalled();
    expect(api.createParts).not.toHaveBeenCalled();
  });

  it('auto fetches missing pages once, shows loading, and renders the part list on success', async () => {
    const detail = legacyDetail();
    const refreshed: PanelDetail = {
      ...detail,
      metadata: multiMetadata(),
    };
    type RefreshResult = {
      ok: true;
      task: PanelDetail;
    };
    let resolveRefresh: ((value: RefreshResult) => void) | undefined;
    const pending = new Promise<RefreshResult>((resolve) => {
      resolveRefresh = resolve;
    });
    let currentDetail = detail;
    const api = panelApi(detail, {
      refreshTaskMetadata: () => pending,
    });
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: MULTI_BVID,
          episodeNumber: 2,
          title: '旧任务',
          metadata: detail.metadata,
        }),
      ],
      skipped: [],
    });
    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: currentDetail,
    }));
    const container = await openDetail(detail, api);
    await vi.waitFor(() =>
      expect(api.refreshTaskMetadata).toHaveBeenCalledWith('t1'),
    );
    expect(api.refreshTaskMetadata).toHaveBeenCalledTimes(1);
    expect(
      container.querySelector('[data-testid="detail-parts-loading"]')
        ?.textContent,
    ).toBe('正在获取分 P…');
    expect(
      container.querySelector('[data-testid="detail-parts-list"]'),
    ).toBeNull();

    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="metadata-refresh"]')
          ?.textContent,
      ).toBe('刷新信息'),
    );
    currentDetail = refreshed;
    resolveRefresh?.({ ok: true, task: refreshed });
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="detail-parts-list"]'),
      ).not.toBeNull(),
    );
    expect(
      container.querySelector('[data-testid="metadata-uploader"]')?.textContent,
    ).toBe('TechUp');
    expect(
      container.querySelectorAll('[data-testid="detail-parts-list"] > li'),
    ).toHaveLength(3);
    expect(api.refreshTaskMetadata).toHaveBeenCalledTimes(1);
  });

  it('does not repeat the automatic fetch when polling rebuilds the detail', async () => {
    vi.useFakeTimers();
    const detail = legacyDetail();
    const summaryState: { displayName?: string } = {};
    const pending = new Promise<{ ok: true; task: PanelDetail }>(
      () => undefined,
    );
    const api = panelApi(detail, {
      refreshTaskMetadata: () => pending,
    });
    api.listTasks.mockImplementation(async () => ({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: MULTI_BVID,
          episodeNumber: 2,
          title: '旧任务',
          ...(summaryState.displayName
            ? { displayName: summaryState.displayName }
            : {}),
        }),
      ],
      skipped: [],
    }));
    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: detail,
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
    expect(api.refreshTaskMetadata).toHaveBeenCalledTimes(1);
    const detailGets = api.getTask.mock.calls.length;

    summaryState.displayName = '后台新名称';
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(0);
    expect(api.getTask.mock.calls.length).toBeGreaterThan(detailGets);
    expect(api.refreshTaskMetadata).toHaveBeenCalledTimes(1);
    expect(
      container.querySelector('[data-testid="detail-parts-loading"]')
        ?.textContent,
    ).toBe('正在获取分 P…');
  });

  it('shows a retryable error for failed metadata without auto retry, and retries on demand', async () => {
    const failedDetail: PanelDetail = {
      ...legacyDetail(),
      metadata: taskMetadata({
        status: 'failed',
        pages: undefined,
        errorCode: 'METADATA_FETCH_FAILED',
      }),
    };
    const singleDetail: PanelDetail = {
      ...SEVEN_PENDING,
      metadata: taskMetadata({
        pages: [{ episodeNumber: 1, title: '另一个视频', durationSeconds: 30 }],
      }),
      source: {
        bvid: 'BV99999999999',
        episodeNumber: 1,
        durationSeconds: 30,
        title: '另一个视频',
      },
    };
    const refreshed: PanelDetail = {
      ...failedDetail,
      metadata: multiMetadata(),
    };
    const api = panelApi(failedDetail);
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: MULTI_BVID,
          episodeNumber: 2,
          title: '旧任务',
          metadata: failedDetail.metadata,
        }),
        taskSummary({
          id: 't2',
          bvid: 'BV99999999999',
          episodeNumber: 1,
          title: '另一个视频',
          metadata: singleDetail.metadata,
        }),
      ],
      skipped: [],
    });
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 't2' ? singleDetail : failedDetail,
    }));
    const container = await openDetail(failedDetail, api);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.refreshTaskMetadata).not.toHaveBeenCalled();
    expect(
      container.querySelector('[data-testid="detail-parts-error"]')
        ?.textContent,
    ).toContain('分 P 信息获取失败，可点击重试');
    expect(
      container.querySelector('[data-testid="detail-parts-retry"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="metadata-uploader"]')?.textContent,
    ).toBe('TechUp');

    const items = container.querySelectorAll<HTMLButtonElement>(
      '[data-testid="task-item"]',
    );
    items[1]?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('另一个视频'),
    );
    container
      .querySelectorAll<HTMLButtonElement>('[data-testid="task-item"]')[0]
      ?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="detail-parts-error"]'),
      ).not.toBeNull(),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.refreshTaskMetadata).not.toHaveBeenCalled();
    expect(
      container.querySelector('[data-testid="detail-parts-loading"]'),
    ).toBeNull();
    expect(
      container.querySelector('[data-testid="detail-parts-list"]'),
    ).toBeNull();

    type RefreshResult = {
      ok: true;
      task: PanelDetail;
    };
    let resolveRetry: ((value: RefreshResult) => void) | undefined;
    const retryPromise = new Promise<RefreshResult>((resolve) => {
      resolveRetry = resolve;
    });
    api.refreshTaskMetadata.mockImplementationOnce(() => retryPromise);
    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: failedDetail,
    }));
    container
      .querySelector<HTMLButtonElement>('[data-testid="detail-parts-retry"]')
      ?.click();
    expect(api.refreshTaskMetadata).toHaveBeenCalledWith('t1');
    expect(
      container.querySelector('[data-testid="detail-parts-loading"]')
        ?.textContent,
    ).toBe('正在获取分 P…');
    expect(
      container.querySelector<HTMLButtonElement>(
        '[data-testid="metadata-refresh"]',
      )?.disabled,
    ).toBe(true);

    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: refreshed,
    }));
    resolveRetry?.({ ok: true, task: refreshed });
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="detail-part-title-3"]'),
      ).not.toBeNull(),
    );
    expect(
      container.querySelector('[data-testid="detail-parts-error"]'),
    ).toBeNull();
  });

  it('shows the failure state after a rejected automatic fetch and after a response without valid pages', async () => {
    type RefreshResult =
      | { ok: true; task: PanelDetail }
      | { ok: false; code: string; message?: string };
    const detail = legacyDetail();
    const firstApi = panelApi(detail, {
      refreshTaskMetadata: () => Promise.reject(new Error('ipc crash')),
    });
    firstApi.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: MULTI_BVID,
          episodeNumber: 2,
          metadata: detail.metadata,
        }),
      ],
      skipped: [],
    });
    firstApi.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: detail,
    }));
    const first = await openDetail(detail, firstApi);
    await vi.waitFor(() =>
      expect(
        first.querySelector('[data-testid="detail-parts-error"]'),
      ).not.toBeNull(),
    );
    expect(
      first.querySelector('[data-testid="detail-parts-loading"]'),
    ).toBeNull();
    expect(
      first.querySelector('[data-testid="detail-parts-retry"]'),
    ).not.toBeNull();
    expect(
      first.querySelector('[data-testid="task-error"]')?.textContent ?? '',
    ).toBe('');

    resetPanel();
    const secondApi = panelApi(detail, {
      refreshTaskMetadata: async (): Promise<RefreshResult> => ({
        ok: true,
        task: detail,
      }),
    });
    secondApi.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: MULTI_BVID,
          episodeNumber: 2,
          metadata: detail.metadata,
        }),
      ],
      skipped: [],
    });
    secondApi.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: detail,
    }));
    const second = await openDetail(detail, secondApi);
    await vi.waitFor(() =>
      expect(
        second.querySelector('[data-testid="detail-parts-error"]'),
      ).not.toBeNull(),
    );
    expect(secondApi.refreshTaskMetadata).toHaveBeenCalledTimes(1);
    expect(
      second.querySelector('[data-testid="detail-parts-loading"]'),
    ).toBeNull();
  });

  it('shows root recovery when the automatic part fetch reports ROOT_UNAVAILABLE', async () => {
    const detail = legacyDetail();
    const api = panelApi(detail, {
      refreshTaskMetadata: async () => ({
        ok: false as const,
        code: 'ROOT_UNAVAILABLE',
        message: '任务根目录不可用，请重新选择任务根目录。',
      }),
    });
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: MULTI_BVID,
          episodeNumber: 2,
          metadata: detail.metadata,
        }),
      ],
      skipped: [],
    });
    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: detail,
    }));
    const container = await openDetail(detail, api);
    await vi.waitFor(() =>
      expect(
        container.querySelector<HTMLElement>(
          '[data-testid="root-unavailable-recovery"]',
        )?.hidden,
      ).toBe(false),
    );
    expect(
      container.querySelector('[data-testid="detail-parts-error"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="task-error"]')?.textContent,
    ).toContain('任务根目录不可用');
  });

  it('returns the part area to loading when refreshing from the metadata card button', async () => {
    const failedDetail: PanelDetail = {
      ...legacyDetail(),
      metadata: taskMetadata({
        status: 'failed',
        pages: undefined,
        errorCode: 'METADATA_FETCH_FAILED',
      }),
    };
    const refreshed: PanelDetail = {
      ...failedDetail,
      metadata: multiMetadata(),
    };
    type RefreshResult = { ok: true; task: PanelDetail };
    let resolveRefresh: ((value: RefreshResult) => void) | undefined;
    const pending = new Promise<RefreshResult>((resolve) => {
      resolveRefresh = resolve;
    });
    let currentDetail = failedDetail;
    const api = panelApi(failedDetail, {
      refreshTaskMetadata: () => pending,
    });
    api.listTasks.mockResolvedValue({
      tasks: [
        taskSummary({
          id: 't1',
          bvid: MULTI_BVID,
          episodeNumber: 2,
          metadata: failedDetail.metadata,
        }),
      ],
      skipped: [],
    });
    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: currentDetail,
    }));
    const container = await openDetail(failedDetail, api);
    expect(
      container.querySelector('[data-testid="detail-parts-error"]'),
    ).not.toBeNull();
    container
      .querySelector<HTMLButtonElement>('[data-testid="metadata-refresh"]')
      ?.click();
    expect(api.refreshTaskMetadata).toHaveBeenCalledWith('t1');
    expect(
      container.querySelector('[data-testid="detail-parts-loading"]')
        ?.textContent,
    ).toBe('正在获取分 P…');
    currentDetail = refreshed;
    resolveRefresh?.({ ok: true, task: refreshed });
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="detail-part-title-3"]'),
      ).not.toBeNull(),
    );
  });

  it('selects multiple creatable parts, submits in ascending order, and reconciles created tasks', async () => {
    const detail = fourPageDetail();
    let resolveBatch: ((value: DetailBatchResult) => void) | undefined;
    const pending = new Promise<DetailBatchResult>((resolve) => {
      resolveBatch = resolve;
    });
    const p3 = partTask(3, '第三讲', 'new-p3');
    const p4 = partTask(4, '第四讲', 'new-p4');
    const initialTasks = [
      activePartTask(detail),
      partTask(1, '第一讲', 'existing-p1'),
    ];
    let currentTasks = initialTasks;
    const api = panelApi(detail, {
      createParts: () => pending,
    });
    api.listTasks.mockImplementation(async () => ({
      tasks: currentTasks,
      skipped: [],
    }));
    const container = await openDetail(detail, api);
    expect(partCheckbox(container, 1)).toBeNull();
    expect(partCheckbox(container, 2)).toBeNull();
    expect(partCheckbox(container, 3)).not.toBeNull();
    expect(partCheckbox(container, 4)).not.toBeNull();
    expect(batchButton(container).disabled).toBe(true);
    expect(batchButton(container).textContent).toBe('批量创建（0）');
    expect(
      container.querySelector('[data-testid="detail-parts-selected-count"]')
        ?.textContent,
    ).toBe('已选 0 项');

    const checkbox4 = partCheckbox(container, 4)!;
    checkbox4.checked = true;
    checkbox4.dispatchEvent(new Event('change', { bubbles: true }));
    const checkbox3 = partCheckbox(container, 3)!;
    checkbox3.checked = true;
    checkbox3.dispatchEvent(new Event('change', { bubbles: true }));
    expect(batchButton(container).textContent).toBe('批量创建（2）');
    expect(batchButton(container).disabled).toBe(false);
    expect(
      container.querySelector('[data-testid="detail-parts-selected-count"]')
        ?.textContent,
    ).toBe('已选 2 项');

    const listCallsBefore = api.listTasks.mock.calls.length;
    batchButton(container).click();
    expect(api.createParts).toHaveBeenCalledWith(MULTI_BVID, [3, 4]);
    const busyButton = batchButton(container);
    expect(busyButton.textContent).toBe('提交中…');
    expect(busyButton.disabled).toBe(true);
    expect(partCheckbox(container, 3)?.disabled).toBe(true);
    expect(partCheckbox(container, 4)?.disabled).toBe(true);
    expect(
      container.querySelector<HTMLButtonElement>(
        '[data-testid="detail-part-open-1"]',
      )?.disabled,
    ).toBe(true);
    expect(
      container.querySelector<HTMLButtonElement>(
        '[data-testid="detail-part-create-3"]',
      )?.disabled,
    ).toBe(true);
    busyButton.click();
    expect(api.createParts).toHaveBeenCalledTimes(1);

    currentTasks = [
      activePartTask(detail),
      partTask(1, '第一讲', 'existing-p1'),
      p3,
      p4,
    ];
    resolveBatch?.({
      ok: true,
      results: [
        { episodeNumber: 3, status: 'created', task: p3 },
        { episodeNumber: 4, status: 'reused', task: p4 },
      ],
    });
    await vi.waitFor(() => expect(resultsContainer(container)).not.toBeNull());
    const resultsText = resultsContainer(container)!.textContent ?? '';
    expect(resultsText).toContain('P3 已创建');
    expect(resultsText).toContain('P4 已复用已有任务');
    await vi.waitFor(() =>
      expect(api.listTasks.mock.calls.length).toBeGreaterThan(listCallsBefore),
    );
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="detail-part-existing-3"]'),
      ).not.toBeNull(),
    );
    expect(
      container.querySelector('[data-testid="detail-part-existing-4"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="detail-part-create-3"]'),
    ).toBeNull();
    expect(
      container.querySelector('[data-testid="detail-parts-selected-count"]')
        ?.textContent,
    ).toBe('已选 0 项');
    expect(batchButton(container).disabled).toBe(true);
    expect(batchButton(container).textContent).toBe('批量创建（0）');
  });

  it('keeps failed parts selected after partial failure and retries only them with text-only results', async () => {
    const detail = fourPageDetail();
    const p3 = partTask(3, '第三讲', 'new-p3');
    const p4 = partTask(4, '第四讲', 'new-p4');
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [activePartTask(detail), partTask(1, '第一讲', 'existing-p1')],
      skipped: [],
    });
    api.createParts.mockResolvedValueOnce({
      ok: true,
      results: [
        { episodeNumber: 3, status: 'created', task: p3 },
        {
          episodeNumber: 4,
          status: 'failed',
          code: 'TASK_DIRECTORY_FAILED',
          message: '磁盘写入失败 <b>raw</b>',
        },
      ],
    });
    const container = await openDetail(detail, api);
    const checkbox3 = partCheckbox(container, 3)!;
    checkbox3.checked = true;
    checkbox3.dispatchEvent(new Event('change', { bubbles: true }));
    const checkbox4 = partCheckbox(container, 4)!;
    checkbox4.checked = true;
    checkbox4.dispatchEvent(new Event('change', { bubbles: true }));
    batchButton(container).click();
    await vi.waitFor(() => expect(resultsContainer(container)).not.toBeNull());
    const results = resultsContainer(container)!;
    expect(results.textContent).toContain('P3 已创建');
    expect(results.textContent).toContain(
      'P4 创建失败: TASK_DIRECTORY_FAILED 磁盘写入失败 <b>raw</b>',
    );
    expect(results.querySelector('b')).toBeNull();
    expect(partCheckbox(container, 3)).toBeNull();
    const failedCheckbox = partCheckbox(container, 4)!;
    expect(failedCheckbox.checked).toBe(true);
    expect(failedCheckbox.disabled).toBe(false);
    expect(
      container.querySelector('[data-testid="detail-parts-selected-count"]')
        ?.textContent,
    ).toBe('已选 1 项');
    expect(batchButton(container).textContent).toBe('批量创建（1）');
    expect(batchButton(container).disabled).toBe(false);

    api.createParts.mockResolvedValueOnce({
      ok: true,
      results: [{ episodeNumber: 4, status: 'created', task: p4 }],
    });
    batchButton(container).click();
    expect(api.createParts).toHaveBeenLastCalledWith(MULTI_BVID, [4]);
    await vi.waitFor(() =>
      expect(resultsContainer(container)?.textContent).toContain('P4 已创建'),
    );
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="detail-part-existing-4"]'),
      ).not.toBeNull(),
    );
    expect(
      container.querySelector('[data-testid="detail-parts-selected-count"]')
        ?.textContent,
    ).toBe('已选 0 项');
  });

  it('shows a whole batch failure in the error region and keeps selection for retry', async () => {
    const detail = fourPageDetail();
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [activePartTask(detail), partTask(1, '第一讲', 'existing-p1')],
      skipped: [],
    });
    api.createParts.mockResolvedValueOnce({
      ok: false,
      code: 'TASK_DIRECTORY_FAILED',
      message: '无法写入任务目录',
    });
    const container = await openDetail(detail, api);
    const checkbox3 = partCheckbox(container, 3)!;
    checkbox3.checked = true;
    checkbox3.dispatchEvent(new Event('change', { bubbles: true }));
    batchButton(container).click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-error"]')?.textContent,
      ).toContain('TASK_DIRECTORY_FAILED: 无法写入任务目录'),
    );
    expect(partCheckbox(container, 3)?.checked).toBe(true);
    expect(batchButton(container).textContent).toBe('批量创建（1）');
    expect(batchButton(container).disabled).toBe(false);
    expect(resultsContainer(container)).toBeNull();
  });

  it('shows root recovery when any batch item fails with ROOT_UNAVAILABLE', async () => {
    const detail = fourPageDetail();
    const p4 = partTask(4, '第四讲', 'new-p4');
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [activePartTask(detail), partTask(1, '第一讲', 'existing-p1')],
      skipped: [],
    });
    api.createParts.mockResolvedValueOnce({
      ok: true,
      results: [
        {
          episodeNumber: 3,
          status: 'failed',
          code: 'ROOT_UNAVAILABLE',
          message: '任务根目录不可用，请重新选择任务根目录。',
        },
        { episodeNumber: 4, status: 'created', task: p4 },
      ],
    });
    const container = await openDetail(detail, api);
    const checkbox3 = partCheckbox(container, 3)!;
    checkbox3.checked = true;
    checkbox3.dispatchEvent(new Event('change', { bubbles: true }));
    const checkbox4 = partCheckbox(container, 4)!;
    checkbox4.checked = true;
    checkbox4.dispatchEvent(new Event('change', { bubbles: true }));
    batchButton(container).click();
    await vi.waitFor(() =>
      expect(
        container.querySelector<HTMLElement>(
          '[data-testid="root-unavailable-recovery"]',
        )?.hidden,
      ).toBe(false),
    );
    expect(
      container.querySelector('[data-testid="task-error"]')?.textContent,
    ).toContain('任务根目录不可用');
    const resultsText = resultsContainer(container)?.textContent ?? '';
    expect(resultsText).toContain('P3 创建失败: ROOT_UNAVAILABLE');
    expect(resultsText).toContain('P4 已创建');
    expect(partCheckbox(container, 3)?.checked).toBe(true);
    expect(
      container.querySelector('[data-testid="detail-part-existing-4"]'),
    ).not.toBeNull();
  });

  it('keeps batch button disabled when there are no creatable parts', async () => {
    const detail = multiDetail({
      metadata: multiMetadata([
        { episodeNumber: 1, title: '第一讲', durationSeconds: 125 },
        { episodeNumber: 2, title: '第二讲', durationSeconds: 130 },
      ]),
    });
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [activePartTask(detail), partTask(1, '第一讲', 'existing-p1')],
      skipped: [],
    });
    const container = await openDetail(detail, api);
    expect(partCheckbox(container, 1)).toBeNull();
    expect(partCheckbox(container, 2)).toBeNull();
    expect(batchButton(container).disabled).toBe(true);
    expect(batchButton(container).textContent).toBe('批量创建（0）');
    expect(resultsContainer(container)).toBeNull();
  });

  it('keeps selections while submitting across polling rebuilds without pruning', async () => {
    vi.useFakeTimers();
    const base = fourPageDetail();
    const detail = runningDetail(base);
    let resolveBatch: ((value: DetailBatchResult) => void) | undefined;
    const pending = new Promise<DetailBatchResult>((resolve) => {
      resolveBatch = resolve;
    });
    const p3 = partTask(3, '第三讲', 'new-p3');
    let currentTasks = [
      activePartTask(detail),
      partTask(1, '第一讲', 'existing-p1'),
    ];
    const api = panelApi(detail, {
      createParts: () => pending,
    });
    api.listTasks.mockImplementation(async () => ({
      tasks: currentTasks,
      skipped: [],
    }));
    api.getTask.mockImplementation(async () => ({ ok: true, task: detail }));
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const container = document.getElementById('panel') as HTMLElement;
    renderTaskPanel(container, api);
    await vi.advanceTimersByTimeAsync(0);
    container
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.advanceTimersByTimeAsync(0);
    const checkbox3 = partCheckbox(container, 3)!;
    checkbox3.checked = true;
    checkbox3.dispatchEvent(new Event('change', { bubbles: true }));
    const checkbox4 = partCheckbox(container, 4)!;
    checkbox4.checked = true;
    checkbox4.dispatchEvent(new Event('change', { bubbles: true }));
    batchButton(container).click();
    expect(api.createParts).toHaveBeenCalledWith(MULTI_BVID, [3, 4]);
    expect(batchButton(container).textContent).toBe('提交中…');

    currentTasks = [
      activePartTask(detail),
      partTask(1, '第一讲', 'existing-p1'),
      p3,
    ];
    const getCallsBefore = api.getTask.mock.calls.length;
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(0);
    expect(api.getTask.mock.calls.length).toBeGreaterThan(getCallsBefore);
    expect(
      container.querySelector('[data-testid="detail-parts-selected-count"]')
        ?.textContent,
    ).toBe('已选 2 项');
    expect(batchButton(container).textContent).toBe('提交中…');
    expect(batchButton(container).disabled).toBe(true);
    expect(
      container.querySelector('[data-testid="detail-part-existing-3"]'),
    ).not.toBeNull();
    const checkbox4AfterPoll = partCheckbox(container, 4)!;
    expect(checkbox4AfterPoll.checked).toBe(true);
    expect(checkbox4AfterPoll.disabled).toBe(true);

    resolveBatch?.({
      ok: true,
      results: [
        { episodeNumber: 3, status: 'reused', task: p3 },
        {
          episodeNumber: 4,
          status: 'created',
          task: partTask(4, '第四讲', 'new-p4'),
        },
      ],
    });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);
  });

  it('removes a selected part from selection when a list refresh makes it existing outside submission', async () => {
    vi.useFakeTimers();
    const detail = runningDetail(fourPageDetail());
    const p3 = partTask(3, '第三讲', 'new-p3');
    let currentTasks = [
      activePartTask(detail),
      partTask(1, '第一讲', 'existing-p1'),
    ];
    const api = panelApi(detail);
    api.listTasks.mockImplementation(async () => ({
      tasks: currentTasks,
      skipped: [],
    }));
    api.getTask.mockImplementation(async () => ({ ok: true, task: detail }));
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const container = document.getElementById('panel') as HTMLElement;
    renderTaskPanel(container, api);
    await vi.advanceTimersByTimeAsync(0);
    container
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.advanceTimersByTimeAsync(0);
    for (const episode of [3, 4]) {
      const checkbox = partCheckbox(container, episode)!;
      checkbox.checked = true;
      checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    }
    expect(
      container.querySelector('[data-testid="detail-parts-selected-count"]')
        ?.textContent,
    ).toBe('已选 2 项');
    currentTasks = [
      activePartTask(detail),
      partTask(1, '第一讲', 'existing-p1'),
      p3,
    ];
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(0);
    expect(
      container.querySelector('[data-testid="detail-part-existing-3"]'),
    ).not.toBeNull();
    expect(partCheckbox(container, 3)).toBeNull();
    const checkbox4 = partCheckbox(container, 4)!;
    expect(checkbox4.checked).toBe(true);
    expect(
      container.querySelector('[data-testid="detail-parts-selected-count"]')
        ?.textContent,
    ).toBe('已选 1 项');
    expect(batchButton(container).textContent).toBe('批量创建（1）');
    expect(batchButton(container).disabled).toBe(false);
  });

  it('clears selection and results on task switch and isolates a late batch success', async () => {
    const detailA = fourPageDetail();
    const detailB = otherMultiDetail();
    const taskA = activePartTask(detailA);
    const taskB = otherTask(detailB);
    const p3 = partTask(3, '第三讲', 'new-p3');
    const p4 = partTask(4, '第四讲', 'new-p4');
    let currentTasks: PanelTaskSummary[] = [taskA, taskB];
    const api = panelApi(detailA);
    api.listTasks.mockImplementation(async () => ({
      tasks: currentTasks,
      skipped: [],
    }));
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 't2' ? detailB : detailA,
    }));
    api.createParts.mockResolvedValueOnce({
      ok: true,
      results: [{ episodeNumber: 3, status: 'created', task: p3 }],
    });
    const container = await openDetail(detailA, api);
    const checkbox3 = partCheckbox(container, 3)!;
    checkbox3.checked = true;
    checkbox3.dispatchEvent(new Event('change', { bubbles: true }));
    batchButton(container).click();
    await vi.waitFor(() => expect(resultsContainer(container)).not.toBeNull());
    currentTasks = [taskA, taskB, p3];

    const taskButtons = () =>
      container.querySelectorAll<HTMLButtonElement>(
        '[data-testid="task-item"]',
      );
    taskButtons()[1]?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('另一任务'),
    );
    expect(resultsContainer(container)).toBeNull();
    expect(
      container.querySelector('[data-testid="detail-parts-selected-count"]')
        ?.textContent,
    ).toBe('已选 0 项');

    taskButtons()[0]?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('第二讲'),
    );
    expect(resultsContainer(container)).toBeNull();
    expect(
      container.querySelector('[data-testid="detail-parts-selected-count"]')
        ?.textContent,
    ).toBe('已选 0 项');
    expect(
      container.querySelector('[data-testid="detail-part-existing-3"]'),
    ).not.toBeNull();

    let resolveBatch: ((value: DetailBatchResult) => void) | undefined;
    const pending = new Promise<DetailBatchResult>((resolve) => {
      resolveBatch = resolve;
    });
    api.createParts.mockImplementationOnce(() => pending);
    const checkbox4 = partCheckbox(container, 4)!;
    checkbox4.checked = true;
    checkbox4.dispatchEvent(new Event('change', { bubbles: true }));
    batchButton(container).click();
    expect(api.createParts).toHaveBeenLastCalledWith(MULTI_BVID, [4]);

    taskButtons()[1]?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('另一任务'),
    );
    expect(partCheckbox(container, 3)?.disabled).toBe(true);
    const listCallsBeforeResolve = api.listTasks.mock.calls.length;
    currentTasks = [taskA, taskB, p3, p4];
    resolveBatch?.({
      ok: true,
      results: [{ episodeNumber: 4, status: 'created', task: p4 }],
    });
    await vi.waitFor(() =>
      expect(api.listTasks.mock.calls.length).toBeGreaterThan(
        listCallsBeforeResolve,
      ),
    );
    await vi.waitFor(() =>
      expect(
        Array.from(
          container.querySelectorAll<HTMLButtonElement>(
            '[data-testid="task-item"]',
          ),
        ).some((button) => button.textContent?.includes('第四讲')),
      ).toBe(true),
    );
    expect(
      container.querySelector('[data-testid="task-detail-name"]')?.textContent,
    ).toBe('另一任务');
    expect(resultsContainer(container)).toBeNull();
    expect(
      container.querySelector('[data-testid="detail-parts-selected-count"]')
        ?.textContent,
    ).toBe('已选 0 项');
    expect(partCheckbox(container, 3)?.disabled).toBe(false);
  });

  it('ignores a late batch failure after switching tasks', async () => {
    const detailA = fourPageDetail();
    const detailB = otherMultiDetail();
    const taskA = activePartTask(detailA);
    const taskB = otherTask(detailB);
    let resolveBatch: ((value: DetailBatchResult) => void) | undefined;
    const pending = new Promise<DetailBatchResult>((resolve) => {
      resolveBatch = resolve;
    });
    const api = panelApi(detailA);
    api.listTasks.mockResolvedValue({
      tasks: [taskA, taskB],
      skipped: [],
    });
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 't2' ? detailB : detailA,
    }));
    api.createParts.mockImplementationOnce(() => pending);
    const container = await openDetail(detailA, api);
    const checkbox3 = partCheckbox(container, 3)!;
    checkbox3.checked = true;
    checkbox3.dispatchEvent(new Event('change', { bubbles: true }));
    batchButton(container).click();
    const taskButtons = () =>
      container.querySelectorAll<HTMLButtonElement>(
        '[data-testid="task-item"]',
      );
    taskButtons()[1]?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('另一任务'),
    );
    expect(partCheckbox(container, 3)?.disabled).toBe(true);
    resolveBatch?.({
      ok: false,
      code: 'TASK_DIRECTORY_FAILED',
      message: '写入失败',
    });
    await vi.waitFor(() =>
      expect(partCheckbox(container, 3)?.disabled).toBe(false),
    );
    expect(
      container.querySelector('[data-testid="task-detail-name"]')?.textContent,
    ).toBe('另一任务');
    expect(
      container.querySelector('[data-testid="task-error"]')?.textContent ?? '',
    ).toBe('');
    expect(resultsContainer(container)).toBeNull();
    expect(
      container.querySelector('[data-testid="detail-parts-selected-count"]')
        ?.textContent,
    ).toBe('已选 0 项');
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

describe('task panel detail collection', () => {
  const CURRENT_BVID = 'BV1pGCHzdErG';
  const EP1_BVID = 'BV1aa411c7aa';
  const EP3_BVID = 'BV1cc411c7cc';
  const EP4_BVID = 'BV1dd411c7dd';
  const OTHER_BVID = 'BV1zz411c7zz';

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

  function resetPanel(): void {
    (
      window as unknown as { __taskPanelCleanup?: () => void }
    ).__taskPanelCleanup?.();
    document.body.innerHTML = '<main id="panel"></main>';
  }

  function sampleCollection() {
    return {
      id: 12345,
      title: '合集 <b>标题</b>',
      sections: [
        {
          title: '第一分区 <i>一</i>',
          episodes: [
            {
              bvid: EP1_BVID,
              page: 1,
              title: '第一集 <b>标题</b>',
              durationSeconds: 65,
            },
            {
              bvid: CURRENT_BVID,
              page: 2,
              title: '当前集',
              durationSeconds: 125,
            },
          ],
        },
        {
          title: '第二分区',
          episodes: [
            {
              bvid: EP3_BVID,
              page: 1,
              title: '第三集',
              durationSeconds: 90,
            },
            {
              bvid: EP4_BVID,
              page: 3,
              title: '第四集',
              durationSeconds: 30,
            },
          ],
        },
      ],
    };
  }

  function collectionDetail(
    metadata: TaskVideoMetadata = taskMetadata({
      pages: [{ episodeNumber: 1, title: '单 P', durationSeconds: 120 }],
      collection: sampleCollection(),
    }),
    overrides: Partial<PanelDetail> = {},
  ): PanelDetail {
    return {
      ...SEVEN_PENDING,
      metadata,
      source: {
        bvid: CURRENT_BVID,
        episodeNumber: 2,
        durationSeconds: 125,
        title: '当前集',
      },
      ...overrides,
    };
  }

  function collectionTaskSummary(
    detail: PanelDetail,
    id = 't1',
  ): PanelTaskSummary {
    return taskSummary({
      id,
      bvid: CURRENT_BVID,
      episodeNumber: 2,
      title: '当前集',
      canonicalUrl: `https://www.bilibili.com/video/${CURRENT_BVID}?p=2`,
      metadata: detail.metadata,
    });
  }

  function existingEp1Task(): PanelTaskSummary {
    return taskSummary({
      id: 'existing-ep1',
      bvid: EP1_BVID,
      episodeNumber: 1,
      title: '第一集标题',
      canonicalUrl: `https://www.bilibili.com/video/${EP1_BVID}?p=1`,
      metadata: taskMetadata(),
    });
  }

  function collectionEpisodeTask(
    id: string,
    bvid: string,
    page: number,
    title = '',
  ): SharedTaskSummary {
    return {
      id,
      canonicalUrl: `https://www.bilibili.com/video/${bvid}?p=${page}`,
      bvid,
      episodeNumber: page,
      title,
      createdAt: '2026-12-24T00:00:00.000Z',
      updatedAt: '2026-12-24T00:00:00.000Z',
      currentStage: 'environment',
      status: 'pending',
      metadata: taskMetadata(),
    };
  }

  function otherTaskSummary(): PanelTaskSummary {
    return taskSummary({
      id: 't2',
      bvid: OTHER_BVID,
      episodeNumber: 1,
      title: '另一个任务',
      canonicalUrl: `https://www.bilibili.com/video/${OTHER_BVID}?p=1`,
      metadata: taskMetadata(),
    });
  }

  function runningDetail(base: PanelDetail): PanelDetail {
    return {
      ...base,
      stages: base.stages.map((stage, index) => ({
        ...stage,
        status: index < 2 ? 'succeeded' : index === 2 ? 'running' : 'pending',
        ...(index === 2 ? { startedAt: '2026-12-24T00:00:00.000Z' } : {}),
      })),
    };
  }

  async function openDetail(
    detail: PanelDetail,
    api: ReturnType<typeof panelApi>,
  ): Promise<HTMLElement> {
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const container = document.getElementById('panel') as HTMLElement;
    renderTaskPanel(container, api);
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
        container.querySelector('[data-testid="task-detail-name"]'),
      ).not.toBeNull(),
    );
    return container;
  }

  function collectionSection(container: HTMLElement): HTMLElement | null {
    return container.querySelector<HTMLElement>(
      '[data-testid="detail-collection"]',
    );
  }

  function episodeRow(
    container: HTMLElement,
    bvid: string,
    page: number | string,
  ): HTMLElement | null {
    return container.querySelector<HTMLElement>(
      `[data-testid="detail-collection-episode-${bvid}-p${page}"]`,
    );
  }

  function collectionCheckbox(
    container: HTMLElement,
    bvid: string,
    page: number | string,
  ): HTMLInputElement | null {
    return container.querySelector<HTMLInputElement>(
      `[data-testid="detail-collection-checkbox-${bvid}-p${page}"]`,
    );
  }

  function collectionButton(
    container: HTMLElement,
    testid: string,
  ): HTMLButtonElement | null {
    return container.querySelector<HTMLButtonElement>(
      `[data-testid="${testid}"]`,
    );
  }

  it('renders the whole collection after metadata with sections, states and plain text titles', async () => {
    const detail = collectionDetail();
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(detail), existingEp1Task()],
      skipped: [],
    });
    const container = await openDetail(detail, api);
    expect(api.refreshTaskMetadata).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="detail-parts"]')).toBeNull();
    const section = collectionSection(container)!;
    expect(section).not.toBeNull();
    const card = container.querySelector<HTMLElement>(
      '[data-testid="task-metadata-card"]',
    )!;
    expect(card.contains(section)).toBe(true);
    const description = container.querySelector(
      '[data-testid="metadata-description"]',
    )!;
    expect(
      description.compareDocumentPosition(section) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const title = section.querySelector<HTMLElement>(
      '[data-testid="detail-collection-title"]',
    )!;
    expect(title.textContent).toBe('合集 <b>标题</b>');
    expect(title.title).toBe('合集 <b>标题</b>');
    expect(section.querySelector('b')).toBeNull();
    expect(section.querySelector('i')).toBeNull();

    const sections = Array.from(
      section.querySelectorAll<HTMLElement>(
        '[data-testid^="detail-collection-section-"]:not([data-testid="detail-collection-section-title"])',
      ),
    );
    expect(sections.map((node) => node.dataset.testid)).toEqual([
      'detail-collection-section-0',
      'detail-collection-section-1',
    ]);
    expect(
      sections[0]?.querySelector(
        '[data-testid="detail-collection-section-title"]',
      )?.textContent,
    ).toBe('第一分区 <i>一</i>');
    expect(
      sections[1]?.querySelector(
        '[data-testid="detail-collection-section-title"]',
      )?.textContent,
    ).toBe('第二分区');

    const rows = Array.from(
      section.querySelectorAll<HTMLElement>(
        '[data-testid^="detail-collection-episode-"]:not([data-testid^="detail-collection-episode-title-"])',
      ),
    );
    expect(rows.map((row) => row.dataset.testid)).toEqual([
      `detail-collection-episode-${EP1_BVID}-p1`,
      `detail-collection-episode-${CURRENT_BVID}-p2`,
      `detail-collection-episode-${EP3_BVID}-p1`,
      `detail-collection-episode-${EP4_BVID}-p3`,
    ]);

    const ep1 = episodeRow(container, EP1_BVID, 1)!;
    expect(ep1.textContent).toContain(EP1_BVID);
    expect(ep1.textContent).toContain('第一集 <b>标题</b>');
    expect(ep1.textContent).toContain('01:05');
    const ep1Title = ep1.querySelector<HTMLElement>(
      `[data-testid="detail-collection-episode-title-${EP1_BVID}-p1"]`,
    )!;
    expect(ep1Title.textContent).toBe('第一集 <b>标题</b>');
    expect(ep1Title.title).toBe('第一集 <b>标题</b>');
    expect(
      ep1.querySelector(
        `[data-testid="detail-collection-existing-${EP1_BVID}-p1"]`,
      )?.textContent,
    ).toBe('已有任务');
    expect(
      ep1.querySelector(
        `[data-testid="detail-collection-open-${EP1_BVID}-p1"]`,
      ),
    ).not.toBeNull();
    expect(
      ep1.querySelector(
        `[data-testid="detail-collection-checkbox-${EP1_BVID}-p1"]`,
      ),
    ).toBeNull();
    expect(
      ep1.querySelector(
        `[data-testid="detail-collection-create-${EP1_BVID}-p1"]`,
      ),
    ).toBeNull();

    const current = episodeRow(container, CURRENT_BVID, 2)!;
    expect(
      current.querySelector(
        `[data-testid="detail-collection-current-${CURRENT_BVID}-p2"]`,
      )?.textContent,
    ).toBe('当前');
    expect(
      current.querySelector(
        `[data-testid="detail-collection-checkbox-${CURRENT_BVID}-p2"]`,
      ),
    ).toBeNull();
    expect(
      current.querySelector(
        `[data-testid="detail-collection-create-${CURRENT_BVID}-p2"]`,
      ),
    ).toBeNull();

    const ep3 = episodeRow(container, EP3_BVID, 1)!;
    expect(ep3.querySelector('b')).toBeNull();
    expect(
      ep3.querySelector<HTMLInputElement>(
        `[data-testid="detail-collection-checkbox-${EP3_BVID}-p1"]`,
      ),
    ).not.toBeNull();
    expect(
      ep3.querySelector<HTMLButtonElement>(
        `[data-testid="detail-collection-create-${EP3_BVID}-p1"]`,
      )?.textContent,
    ).toBe('创建任务');
    expect(
      section.querySelector('[data-testid="detail-collection-selected-count"]')
        ?.textContent,
    ).toBe('已选 0 项');
    const batch = section.querySelector<HTMLButtonElement>(
      '[data-testid="detail-collection-batch-submit"]',
    )!;
    expect(batch.textContent).toBe('批量创建（0）');
    expect(batch.disabled).toBe(true);
  });

  it('hides the collection area for null or single-episode collections without fetching', async () => {
    const nullDetail = collectionDetail(
      taskMetadata({
        pages: [{ episodeNumber: 1, title: '单 P', durationSeconds: 120 }],
        collection: null,
      }),
    );
    const nullApi = panelApi(nullDetail);
    nullApi.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(nullDetail)],
      skipped: [],
    });
    const first = await openDetail(nullDetail, nullApi);
    expect(collectionSection(first)).toBeNull();
    expect(nullApi.refreshTaskMetadata).not.toHaveBeenCalled();

    resetPanel();
    const singleDetail = collectionDetail(
      taskMetadata({
        pages: [{ episodeNumber: 1, title: '单 P', durationSeconds: 120 }],
        collection: {
          id: 9,
          title: '单集合',
          sections: [
            {
              title: '唯一分区',
              episodes: [
                {
                  bvid: CURRENT_BVID,
                  page: 2,
                  title: '唯一集',
                  durationSeconds: 125,
                },
              ],
            },
          ],
        },
      }),
    );
    const singleApi = panelApi(singleDetail);
    singleApi.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(singleDetail)],
      skipped: [],
    });
    const second = await openDetail(singleDetail, singleApi);
    expect(collectionSection(second)).toBeNull();
    expect(singleApi.refreshTaskMetadata).not.toHaveBeenCalled();
  });

  it('auto fetches once when collection is unknown while pages are known, then renders on success', async () => {
    const detail = collectionDetail(
      taskMetadata({
        pages: [
          { episodeNumber: 1, title: 'P1', durationSeconds: 60 },
          { episodeNumber: 2, title: 'P2', durationSeconds: 70 },
        ],
        collection: undefined,
      }),
    );
    const refreshed = collectionDetail(
      taskMetadata({
        pages: [
          { episodeNumber: 1, title: 'P1', durationSeconds: 60 },
          { episodeNumber: 2, title: 'P2', durationSeconds: 70 },
        ],
        collection: sampleCollection(),
      }),
    );
    type RefreshResult = { ok: true; task: PanelDetail };
    let resolveRefresh: ((value: RefreshResult) => void) | undefined;
    const pending = new Promise<RefreshResult>((resolve) => {
      resolveRefresh = resolve;
    });
    let currentDetail = detail;
    const api = panelApi(detail, { refreshTaskMetadata: () => pending });
    api.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(detail)],
      skipped: [],
    });
    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: currentDetail,
    }));
    const container = await openDetail(detail, api);
    await vi.waitFor(() =>
      expect(api.refreshTaskMetadata).toHaveBeenCalledWith('t1'),
    );
    expect(api.refreshTaskMetadata).toHaveBeenCalledTimes(1);
    expect(
      container.querySelector('[data-testid="detail-collection-loading"]')
        ?.textContent,
    ).toBe('正在获取合集信息…');
    expect(
      container.querySelector('[data-testid="detail-parts-list"]'),
    ).not.toBeNull();

    currentDetail = refreshed;
    resolveRefresh?.({ ok: true, task: refreshed });
    await vi.waitFor(() =>
      expect(
        container.querySelector(
          `[data-testid="detail-collection-episode-${EP4_BVID}-p3"]`,
        ),
      ).not.toBeNull(),
    );
    expect(collectionSection(container)).not.toBeNull();
    expect(api.refreshTaskMetadata).toHaveBeenCalledTimes(1);
  });

  it('auto fetches once when a cached collection has no valid sections', async () => {
    const damagedCollection = {
      id: 12345,
      title: '损坏合集',
      sections: [
        {
          title: '损坏分区',
          episodes: [{ bvid: 'bad', page: 1, title: '', durationSeconds: 0 }],
        },
      ],
    };
    const detail = collectionDetail(
      taskMetadata({
        pages: [{ episodeNumber: 1, title: '单 P', durationSeconds: 120 }],
        collection: damagedCollection as unknown as NonNullable<
          TaskVideoMetadata['collection']
        >,
      }),
    );
    const refreshed = collectionDetail(
      taskMetadata({
        pages: [{ episodeNumber: 1, title: '单 P', durationSeconds: 120 }],
        collection: sampleCollection(),
      }),
    );
    type RefreshResult = { ok: true; task: PanelDetail };
    let resolveRefresh: ((value: RefreshResult) => void) | undefined;
    const pending = new Promise<RefreshResult>((resolve) => {
      resolveRefresh = resolve;
    });
    let currentDetail = detail;
    const api = panelApi(detail, { refreshTaskMetadata: () => pending });
    api.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(detail)],
      skipped: [],
    });
    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: currentDetail,
    }));
    const container = await openDetail(detail, api);
    await vi.waitFor(() =>
      expect(api.refreshTaskMetadata).toHaveBeenCalledWith('t1'),
    );
    expect(api.refreshTaskMetadata).toHaveBeenCalledTimes(1);
    expect(
      container.querySelector('[data-testid="detail-collection-loading"]')
        ?.textContent,
    ).toBe('正在获取合集信息…');

    currentDetail = refreshed;
    resolveRefresh?.({ ok: true, task: refreshed });
    await vi.waitFor(() =>
      expect(
        container.querySelector(
          `[data-testid="detail-collection-episode-${EP4_BVID}-p3"]`,
        ),
      ).not.toBeNull(),
    );
    expect(collectionSection(container)).not.toBeNull();
    expect(api.refreshTaskMetadata).toHaveBeenCalledTimes(1);
  });

  it('auto fetches once when both pages and collection are missing, then hides null collection', async () => {
    const detail = collectionDetail(
      taskMetadata({ pages: undefined, collection: undefined }),
    );
    const refreshed = collectionDetail(
      taskMetadata({
        pages: [{ episodeNumber: 1, title: '单 P', durationSeconds: 120 }],
        collection: null,
      }),
    );
    type RefreshResult = { ok: true; task: PanelDetail };
    let resolveRefresh: ((value: RefreshResult) => void) | undefined;
    const pending = new Promise<RefreshResult>((resolve) => {
      resolveRefresh = resolve;
    });
    let currentDetail = detail;
    const api = panelApi(detail, { refreshTaskMetadata: () => pending });
    api.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(detail)],
      skipped: [],
    });
    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: currentDetail,
    }));
    const container = await openDetail(detail, api);
    await vi.waitFor(() =>
      expect(api.refreshTaskMetadata).toHaveBeenCalledWith('t1'),
    );
    expect(api.refreshTaskMetadata).toHaveBeenCalledTimes(1);
    expect(
      container.querySelector('[data-testid="detail-parts-loading"]')
        ?.textContent,
    ).toBe('正在获取分 P…');
    expect(
      container.querySelector('[data-testid="detail-collection-loading"]')
        ?.textContent,
    ).toBe('正在获取合集信息…');

    currentDetail = refreshed;
    resolveRefresh?.({ ok: true, task: refreshed });
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="detail-parts-loading"]'),
      ).toBeNull(),
    );
    expect(collectionSection(container)).toBeNull();
    expect(api.refreshTaskMetadata).toHaveBeenCalledTimes(1);
  });

  it('does not repeat the automatic collection fetch when polling rebuilds the detail', async () => {
    vi.useFakeTimers();
    const detail = runningDetail(
      collectionDetail(
        taskMetadata({
          pages: [{ episodeNumber: 1, title: '单 P', durationSeconds: 120 }],
          collection: undefined,
        }),
      ),
    );
    const summaryState: { displayName?: string } = {};
    const pending = new Promise<{ ok: true; task: PanelDetail }>(
      () => undefined,
    );
    const api = panelApi(detail, { refreshTaskMetadata: () => pending });
    api.listTasks.mockImplementation(async () => ({
      tasks: [
        {
          ...collectionTaskSummary(detail),
          ...(summaryState.displayName
            ? { displayName: summaryState.displayName }
            : {}),
        },
      ],
      skipped: [],
    }));
    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: detail,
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
    expect(api.refreshTaskMetadata).toHaveBeenCalledTimes(1);
    const detailGets = api.getTask.mock.calls.length;

    summaryState.displayName = '后台新名称';
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(0);
    expect(api.getTask.mock.calls.length).toBeGreaterThan(detailGets);
    expect(api.refreshTaskMetadata).toHaveBeenCalledTimes(1);
    expect(
      container.querySelector('[data-testid="detail-collection-loading"]')
        ?.textContent,
    ).toBe('正在获取合集信息…');
  });

  it('shows a retryable collection error for failed metadata without auto retry and retries on demand', async () => {
    const failedDetail = collectionDetail(
      taskMetadata({
        status: 'failed',
        pages: [
          { episodeNumber: 1, title: 'P1', durationSeconds: 60 },
          { episodeNumber: 2, title: 'P2', durationSeconds: 70 },
        ],
        collection: undefined,
        errorCode: 'METADATA_FETCH_FAILED',
      }),
    );
    const otherDetail = collectionDetail(
      taskMetadata({
        pages: [{ episodeNumber: 1, title: '另一个', durationSeconds: 30 }],
        collection: null,
      }),
      {
        source: {
          bvid: OTHER_BVID,
          episodeNumber: 1,
          durationSeconds: 30,
          title: '另一个任务',
        },
      },
    );
    const refreshed = collectionDetail(
      taskMetadata({
        pages: [
          { episodeNumber: 1, title: 'P1', durationSeconds: 60 },
          { episodeNumber: 2, title: 'P2', durationSeconds: 70 },
        ],
        collection: sampleCollection(),
      }),
    );
    const api = panelApi(failedDetail);
    api.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(failedDetail), otherTaskSummary()],
      skipped: [],
    });
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 't2' ? otherDetail : failedDetail,
    }));
    const container = await openDetail(failedDetail, api);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.refreshTaskMetadata).not.toHaveBeenCalled();
    expect(
      container.querySelector('[data-testid="detail-collection-error"]')
        ?.textContent,
    ).toContain('合集信息获取失败，可点击重试');
    expect(
      container.querySelector('[data-testid="detail-collection-retry"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="detail-parts-list"]'),
    ).not.toBeNull();

    const items = container.querySelectorAll<HTMLButtonElement>(
      '[data-testid="task-item"]',
    );
    items[1]?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('另一个任务'),
    );
    container
      .querySelectorAll<HTMLButtonElement>('[data-testid="task-item"]')[0]
      ?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="detail-collection-error"]'),
      ).not.toBeNull(),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.refreshTaskMetadata).not.toHaveBeenCalled();
    expect(
      container.querySelector('[data-testid="detail-collection-loading"]'),
    ).toBeNull();

    type RefreshResult = { ok: true; task: PanelDetail };
    let resolveRetry: ((value: RefreshResult) => void) | undefined;
    const retryPromise = new Promise<RefreshResult>((resolve) => {
      resolveRetry = resolve;
    });
    api.refreshTaskMetadata.mockImplementationOnce(() => retryPromise);
    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: failedDetail,
    }));
    container
      .querySelector<HTMLButtonElement>(
        '[data-testid="detail-collection-retry"]',
      )
      ?.click();
    expect(api.refreshTaskMetadata).toHaveBeenCalledWith('t1');
    expect(
      container.querySelector('[data-testid="detail-collection-loading"]')
        ?.textContent,
    ).toBe('正在获取合集信息…');
    expect(
      container.querySelector<HTMLButtonElement>(
        '[data-testid="metadata-refresh"]',
      )?.disabled,
    ).toBe(true);

    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: refreshed,
    }));
    resolveRetry?.({ ok: true, task: refreshed });
    await vi.waitFor(() =>
      expect(
        container.querySelector(
          `[data-testid="detail-collection-episode-${EP3_BVID}-p1"]`,
        ),
      ).not.toBeNull(),
    );
    expect(
      container.querySelector('[data-testid="detail-collection-error"]'),
    ).toBeNull();
  });

  it('shows a retryable collection error after rejected or incomplete automatic fetches', async () => {
    type RefreshResult =
      | { ok: true; task: PanelDetail }
      | { ok: false; code: string; message?: string };
    const detail = collectionDetail(
      taskMetadata({
        pages: [{ episodeNumber: 1, title: '单 P', durationSeconds: 120 }],
        collection: undefined,
      }),
    );
    const stillMissing = collectionDetail(
      taskMetadata({
        pages: [{ episodeNumber: 1, title: '单 P', durationSeconds: 120 }],
        collection: undefined,
      }),
    );
    const firstApi = panelApi(detail, {
      refreshTaskMetadata: () => Promise.reject(new Error('ipc crash')),
    });
    firstApi.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(detail)],
      skipped: [],
    });
    firstApi.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: detail,
    }));
    const first = await openDetail(detail, firstApi);
    await vi.waitFor(() =>
      expect(
        first.querySelector('[data-testid="detail-collection-error"]'),
      ).not.toBeNull(),
    );
    expect(
      first.querySelector('[data-testid="detail-collection-loading"]'),
    ).toBeNull();
    expect(
      first.querySelector('[data-testid="detail-collection-retry"]'),
    ).not.toBeNull();
    expect(
      first.querySelector('[data-testid="task-error"]')?.textContent ?? '',
    ).toBe('');

    resetPanel();
    const secondApi = panelApi(detail, {
      refreshTaskMetadata: async (): Promise<RefreshResult> => ({
        ok: true,
        task: stillMissing,
      }),
    });
    secondApi.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(detail)],
      skipped: [],
    });
    secondApi.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: stillMissing,
    }));
    const second = await openDetail(detail, secondApi);
    await vi.waitFor(() =>
      expect(
        second.querySelector('[data-testid="detail-collection-error"]'),
      ).not.toBeNull(),
    );
    expect(secondApi.refreshTaskMetadata).toHaveBeenCalledTimes(1);
    expect(
      second.querySelector('[data-testid="detail-collection-loading"]'),
    ).toBeNull();
    expect(
      second.querySelector('[data-testid="detail-collection-retry"]'),
    ).not.toBeNull();
  });

  it('keeps the collection list when a manual metadata refresh fails', async () => {
    const detail = collectionDetail();
    const failed = collectionDetail(
      taskMetadata({
        status: 'failed',
        pages: [{ episodeNumber: 1, title: '单 P', durationSeconds: 120 }],
        collection: sampleCollection(),
        errorCode: 'METADATA_FETCH_FAILED',
      }),
    );
    const api = panelApi(detail, {
      refreshTaskMetadata: async () => ({ ok: true as const, task: failed }),
    });
    api.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(detail)],
      skipped: [],
    });
    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: failed,
    }));
    const container = await openDetail(detail, api);
    container
      .querySelector<HTMLButtonElement>('[data-testid="metadata-refresh"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="metadata-status"]')?.textContent,
      ).toContain('信息获取失败'),
    );
    expect(
      container.querySelector(
        `[data-testid="detail-collection-episode-${EP3_BVID}-p1"]`,
      ),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="detail-collection-error"]'),
    ).toBeNull();
  });

  it('opens an existing collection task without calling creation', async () => {
    const detail = collectionDetail();
    const ep1Detail: PanelDetail = {
      ...SEVEN_PENDING,
      metadata: taskMetadata(),
      source: {
        bvid: EP1_BVID,
        episodeNumber: 1,
        durationSeconds: 65,
        title: '第一集标题',
      },
    };
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(detail), existingEp1Task()],
      skipped: [],
    });
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 'existing-ep1' ? ep1Detail : detail,
    }));
    const container = await openDetail(detail, api);
    container
      .querySelector<HTMLButtonElement>(
        `[data-testid="detail-collection-open-${EP1_BVID}-p1"]`,
      )
      ?.click();
    await vi.waitFor(() =>
      expect(api.getTask).toHaveBeenCalledWith('existing-ep1'),
    );
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('第一集标题'),
    );
    expect(api.createPart).not.toHaveBeenCalled();
    expect(api.createCollectionEpisodes).not.toHaveBeenCalled();
  });

  it('creates a single missing collection episode with its canonical URL and opens the new task', async () => {
    const detail = collectionDetail();
    type CreatePartResult = Awaited<
      ReturnType<ReturnType<typeof panelApi>['createPart']>
    >;
    let resolveCreate: ((value: CreatePartResult) => void) | undefined;
    const pendingCreate = new Promise<CreatePartResult>((resolve) => {
      resolveCreate = resolve;
    });
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(detail), existingEp1Task()],
      skipped: [],
    });
    api.createPart.mockImplementationOnce(() => pendingCreate);
    const ep4Detail: PanelDetail = {
      ...SEVEN_PENDING,
      metadata: taskMetadata(),
      source: {
        bvid: EP4_BVID,
        episodeNumber: 3,
        durationSeconds: 30,
        title: '第四集',
      },
    };
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 'new-ep4' ? ep4Detail : detail,
    }));
    const container = await openDetail(detail, api);
    container
      .querySelector<HTMLButtonElement>(
        `[data-testid="detail-collection-create-${EP4_BVID}-p3"]`,
      )
      ?.click();
    expect(api.createPart).toHaveBeenCalledWith(
      `https://www.bilibili.com/video/${EP4_BVID}?p=3`,
      3,
    );
    const busyButton = container.querySelector<HTMLButtonElement>(
      `[data-testid="detail-collection-create-${EP4_BVID}-p3"]`,
    )!;
    expect(busyButton.disabled).toBe(true);
    expect(busyButton.textContent).toBe('创建中…');
    expect(
      container.querySelector<HTMLButtonElement>(
        `[data-testid="detail-collection-open-${EP1_BVID}-p1"]`,
      )?.disabled,
    ).toBe(true);
    expect(
      container.querySelector<HTMLButtonElement>(
        `[data-testid="detail-collection-create-${EP3_BVID}-p1"]`,
      )?.disabled,
    ).toBe(true);
    expect(
      container.querySelector<HTMLButtonElement>(
        '[data-testid="detail-collection-batch-submit"]',
      )?.disabled,
    ).toBe(true);
    expect(api.getTask).not.toHaveBeenCalledWith('new-ep4');

    resolveCreate?.({
      ok: true,
      created: true,
      task: taskSummary({
        id: 'new-ep4',
        bvid: EP4_BVID,
        episodeNumber: 3,
        canonicalUrl: `https://www.bilibili.com/video/${EP4_BVID}?p=3`,
        title: '',
      }),
    });
    await vi.waitFor(() => expect(api.getTask).toHaveBeenCalledWith('new-ep4'));
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('第四集'),
    );
    expect(api.createCollectionEpisodes).not.toHaveBeenCalled();
  });

  it('opens the existing task returned by single collection creation with created=false', async () => {
    const detail = collectionDetail();
    const existingDetail: PanelDetail = {
      ...SEVEN_PENDING,
      metadata: taskMetadata(),
      source: {
        bvid: EP3_BVID,
        episodeNumber: 1,
        durationSeconds: 90,
        title: '第三集',
      },
    };
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(detail)],
      skipped: [],
    });
    api.createPart.mockResolvedValueOnce({
      ok: true,
      created: false,
      task: taskSummary({
        id: 'existing-ep3',
        bvid: EP3_BVID,
        episodeNumber: 1,
        canonicalUrl: `https://www.bilibili.com/video/${EP3_BVID}?p=1`,
        title: '第三集',
      }),
    });
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 'existing-ep3' ? existingDetail : detail,
    }));
    const container = await openDetail(detail, api);
    container
      .querySelector<HTMLButtonElement>(
        `[data-testid="detail-collection-create-${EP3_BVID}-p1"]`,
      )
      ?.click();
    await vi.waitFor(() =>
      expect(api.getTask).toHaveBeenCalledWith('existing-ep3'),
    );
    expect(api.createCollectionEpisodes).not.toHaveBeenCalled();
  });

  it('shows single collection creation failures in the error region and restores controls', async () => {
    const detail = collectionDetail();
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(detail)],
      skipped: [],
    });
    api.createPart.mockResolvedValueOnce({
      ok: false,
      code: 'TASK_DIRECTORY_FAILED',
      message: '写入失败',
    });
    const container = await openDetail(detail, api);
    const getCallsBefore = api.getTask.mock.calls.length;
    container
      .querySelector<HTMLButtonElement>(
        `[data-testid="detail-collection-create-${EP3_BVID}-p1"]`,
      )
      ?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-error"]')?.textContent,
      ).toContain('TASK_DIRECTORY_FAILED: 写入失败'),
    );
    expect(api.getTask.mock.calls.length).toBe(getCallsBefore);
    const restored = container.querySelector<HTMLButtonElement>(
      `[data-testid="detail-collection-create-${EP3_BVID}-p1"]`,
    )!;
    expect(restored.disabled).toBe(false);
    expect(restored.textContent).toBe('创建任务');
    expect(
      container.querySelector('[data-testid="task-detail-name"]')?.textContent,
    ).toBe('当前集');

    api.createPart.mockResolvedValueOnce({
      ok: false,
      code: 'ROOT_UNAVAILABLE',
      message: '任务根目录不可用',
    });
    restored.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector<HTMLElement>(
          '[data-testid="root-unavailable-recovery"]',
        )?.hidden,
      ).toBe(false),
    );
    expect(
      container.querySelector('[data-testid="task-detail-name"]')?.textContent,
    ).toBe('当前集');
  });

  it('disables creation for collection entries with a damaged page', async () => {
    const detail = collectionDetail(
      taskMetadata({
        pages: [{ episodeNumber: 1, title: '单 P', durationSeconds: 120 }],
        collection: {
          id: 77,
          title: '含损坏条目',
          sections: [
            {
              title: '分区',
              episodes: [
                {
                  bvid: EP1_BVID,
                  page: 1,
                  title: '正常集',
                  durationSeconds: 65,
                },
                {
                  bvid: EP4_BVID,
                  page: 0,
                  title: '损坏集',
                  durationSeconds: 30,
                },
              ],
            },
          ],
        },
      }),
    );
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(detail)],
      skipped: [],
    });
    const container = await openDetail(detail, api);
    const damaged = episodeRow(container, EP4_BVID, 0)!;
    expect(damaged).not.toBeNull();
    const create = damaged.querySelector<HTMLButtonElement>(
      `[data-testid="detail-collection-create-${EP4_BVID}-p0"]`,
    )!;
    expect(create.disabled).toBe(true);
    expect(
      damaged.querySelector(
        `[data-testid="detail-collection-checkbox-${EP4_BVID}-p0"]`,
      ),
    ).toBeNull();
    create.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.createPart).not.toHaveBeenCalled();
    expect(api.createCollectionEpisodes).not.toHaveBeenCalled();
  });

  it('disables the batch action when no collection entries are creatable', async () => {
    const detail = collectionDetail(
      taskMetadata({
        pages: [{ episodeNumber: 1, title: '单 P', durationSeconds: 120 }],
        collection: {
          id: 88,
          title: '全部已有',
          sections: [
            {
              title: '分区',
              episodes: [
                {
                  bvid: CURRENT_BVID,
                  page: 2,
                  title: '当前集',
                  durationSeconds: 125,
                },
                {
                  bvid: EP1_BVID,
                  page: 1,
                  title: '第一集',
                  durationSeconds: 65,
                },
              ],
            },
          ],
        },
      }),
    );
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(detail), existingEp1Task()],
      skipped: [],
    });
    const container = await openDetail(detail, api);
    expect(collectionCheckbox(container, CURRENT_BVID, 2)).toBeNull();
    expect(collectionCheckbox(container, EP1_BVID, 1)).toBeNull();
    expect(
      collectionButton(container, 'detail-collection-batch-submit')?.disabled,
    ).toBe(true);
    expect(
      collectionButton(container, 'detail-collection-batch-submit')
        ?.textContent,
    ).toBe('批量创建（0）');
  });

  it('batch creates selected episodes in display order with dedupe, results, and partial-failure retry', async () => {
    const detail = collectionDetail(
      taskMetadata({
        pages: [{ episodeNumber: 1, title: '单 P', durationSeconds: 120 }],
        collection: {
          id: 12345,
          title: '合集',
          sections: [
            {
              title: '第一分区',
              episodes: [
                {
                  bvid: EP1_BVID,
                  page: 1,
                  title: '第一集',
                  durationSeconds: 65,
                },
                {
                  bvid: CURRENT_BVID,
                  page: 2,
                  title: '当前集',
                  durationSeconds: 125,
                },
                {
                  bvid: EP4_BVID,
                  page: 3,
                  title: '第四集',
                  durationSeconds: 30,
                },
              ],
            },
            {
              title: '第二分区',
              episodes: [
                {
                  bvid: EP3_BVID,
                  page: 1,
                  title: '第三集',
                  durationSeconds: 90,
                },
                {
                  bvid: EP3_BVID,
                  page: 1,
                  title: '第三集重复',
                  durationSeconds: 90,
                },
              ],
            },
          ],
        },
      }),
    );
    type BatchResult = BatchCreateCollectionEpisodesResult;
    let resolveBatch: ((value: BatchResult) => void) | undefined;
    const pending = new Promise<BatchResult>((resolve) => {
      resolveBatch = resolve;
    });
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(detail), existingEp1Task()],
      skipped: [],
    });
    api.createCollectionEpisodes.mockImplementationOnce(() => pending);
    const container = await openDetail(detail, api);
    const ep3Boxes = Array.from(
      container.querySelectorAll<HTMLInputElement>(
        `[data-testid="detail-collection-checkbox-${EP3_BVID}-p1"]`,
      ),
    );
    expect(ep3Boxes).toHaveLength(2);
    ep3Boxes[0]!.checked = true;
    ep3Boxes[0]!.dispatchEvent(new Event('change', { bubbles: true }));
    expect(ep3Boxes[1]!.checked).toBe(true);
    const ep4Box = collectionCheckbox(container, EP4_BVID, 3)!;
    ep4Box.checked = true;
    ep4Box.dispatchEvent(new Event('change', { bubbles: true }));
    expect(
      container.querySelector(
        '[data-testid="detail-collection-selected-count"]',
      )?.textContent,
    ).toBe('已选 2 项');
    const batch = collectionButton(
      container,
      'detail-collection-batch-submit',
    )!;
    expect(batch.textContent).toBe('批量创建（2）');
    expect(batch.disabled).toBe(false);
    batch.click();
    expect(api.createCollectionEpisodes).toHaveBeenCalledWith([
      { bvid: EP4_BVID, page: 3 },
      { bvid: EP3_BVID, page: 1 },
    ]);
    expect(
      collectionButton(container, 'detail-collection-batch-submit')
        ?.textContent,
    ).toBe('提交中…');
    expect(
      collectionButton(container, 'detail-collection-batch-submit')?.disabled,
    ).toBe(true);
    expect(collectionCheckbox(container, EP4_BVID, 3)?.disabled).toBe(true);
    expect(collectionCheckbox(container, EP3_BVID, 1)?.disabled).toBe(true);
    expect(
      collectionButton(container, `detail-collection-create-${EP3_BVID}-p1`)
        ?.disabled,
    ).toBe(true);
    expect(
      collectionButton(container, `detail-collection-open-${EP1_BVID}-p1`)
        ?.disabled,
    ).toBe(true);

    const createdEp4 = collectionEpisodeTask('new-ep4', EP4_BVID, 3);
    resolveBatch?.({
      ok: true,
      results: [
        { bvid: EP4_BVID, page: 3, status: 'created', task: createdEp4 },
        {
          bvid: EP3_BVID,
          page: 1,
          status: 'failed',
          code: 'TASK_DIRECTORY_FAILED',
          message: '写入失败 <img src=x>',
        },
      ],
    });
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="detail-collection-results"]'),
      ).not.toBeNull(),
    );
    await vi.waitFor(() =>
      expect(
        collectionButton(container, `detail-collection-open-${EP4_BVID}-p3`),
      ).not.toBeNull(),
    );
    const resultItems = Array.from(
      container.querySelectorAll<HTMLElement>(
        '[data-testid^="detail-collection-result-"]',
      ),
    );
    expect(resultItems.map((node) => node.dataset.testid)).toEqual([
      `detail-collection-result-${EP4_BVID}-p3`,
      `detail-collection-result-${EP3_BVID}-p1`,
    ]);
    expect(resultItems[0]?.textContent).toBe(`${EP4_BVID} P3 已创建`);
    expect(resultItems[1]?.textContent).toBe(
      `${EP3_BVID} P1 创建失败: TASK_DIRECTORY_FAILED 写入失败 <img src=x>`,
    );
    expect(
      container.querySelector('[data-testid="detail-collection-results"] img'),
    ).toBeNull();
    expect(collectionCheckbox(container, EP4_BVID, 3)).toBeNull();
    expect(collectionCheckbox(container, EP3_BVID, 1)?.checked).toBe(true);
    expect(
      container.querySelector(
        '[data-testid="detail-collection-selected-count"]',
      )?.textContent,
    ).toBe('已选 1 项');
    expect(
      collectionButton(container, 'detail-collection-batch-submit')
        ?.textContent,
    ).toBe('批量创建（1）');
    expect(
      collectionButton(container, 'detail-collection-batch-submit')?.disabled,
    ).toBe(false);
    expect(api.listTasks.mock.calls.length).toBeGreaterThan(1);
    expect(container.querySelectorAll('[data-testid="task-item"]').length).toBe(
      3,
    );

    api.createCollectionEpisodes.mockResolvedValueOnce({
      ok: true,
      results: [
        {
          bvid: EP3_BVID,
          page: 1,
          status: 'reused',
          task: collectionEpisodeTask('existing-ep3', EP3_BVID, 1, '第三集'),
        },
      ],
    });
    collectionButton(container, 'detail-collection-batch-submit')?.click();
    expect(api.createCollectionEpisodes).toHaveBeenLastCalledWith([
      { bvid: EP3_BVID, page: 1 },
    ]);
    await vi.waitFor(() =>
      expect(
        container.querySelector(
          `[data-testid="detail-collection-result-${EP3_BVID}-p1"]`,
        )?.textContent,
      ).toBe(`${EP3_BVID} P1 已复用已有任务`),
    );
    expect(
      container.querySelector(
        '[data-testid="detail-collection-selected-count"]',
      )?.textContent,
    ).toBe('已选 0 项');
    expect(
      collectionButton(container, 'detail-collection-batch-submit')?.disabled,
    ).toBe(true);
    expect(
      collectionButton(container, `detail-collection-open-${EP3_BVID}-p1`),
    ).not.toBeNull();
  });

  it('keeps selection and restores controls when batch submission fails at top level or rejects', async () => {
    const detail = collectionDetail();
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(detail)],
      skipped: [],
    });
    api.createCollectionEpisodes.mockResolvedValueOnce({
      ok: false,
      code: 'ROOT_UNAVAILABLE',
      message: '任务根目录不可用',
    });
    const container = await openDetail(detail, api);
    const box = collectionCheckbox(container, EP3_BVID, 1)!;
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    collectionButton(container, 'detail-collection-batch-submit')?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-error"]')?.textContent,
      ).toContain('任务根目录不可用'),
    );
    expect(
      container.querySelector<HTMLElement>(
        '[data-testid="root-unavailable-recovery"]',
      )?.hidden,
    ).toBe(false);
    expect(collectionCheckbox(container, EP3_BVID, 1)?.checked).toBe(true);
    expect(
      collectionButton(container, 'detail-collection-batch-submit')?.disabled,
    ).toBe(false);
    expect(
      collectionButton(container, `detail-collection-create-${EP3_BVID}-p1`)
        ?.disabled,
    ).toBe(false);
    expect(
      container.querySelector('[data-testid="detail-collection-results"]'),
    ).toBeNull();

    api.createCollectionEpisodes.mockRejectedValueOnce(new Error('ipc crash'));
    collectionButton(container, 'detail-collection-batch-submit')?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-error"]')?.textContent,
      ).toBe('批量创建失败: ipc crash'),
    );
    expect(collectionCheckbox(container, EP3_BVID, 1)?.checked).toBe(true);
    expect(
      container.querySelector('[data-testid="detail-collection-results"]'),
    ).toBeNull();
    expect(
      collectionButton(container, 'detail-collection-batch-submit')?.disabled,
    ).toBe(false);
  });

  it('refreshes the list without overwriting the current task when a batch resolves after switching tasks', async () => {
    const detail = collectionDetail();
    const otherDetail = collectionDetail(
      taskMetadata({
        pages: [{ episodeNumber: 1, title: '另一个', durationSeconds: 30 }],
        collection: null,
      }),
      {
        source: {
          bvid: OTHER_BVID,
          episodeNumber: 1,
          durationSeconds: 30,
          title: '另一个任务',
        },
      },
    );
    type BatchResult = BatchCreateCollectionEpisodesResult;
    let resolveBatch: ((value: BatchResult) => void) | undefined;
    const pending = new Promise<BatchResult>((resolve) => {
      resolveBatch = resolve;
    });
    const ep3Task = collectionEpisodeTask('new-ep3', EP3_BVID, 1, '第三集');
    let currentTasks = [collectionTaskSummary(detail), otherTaskSummary()];
    const api = panelApi(detail);
    api.listTasks.mockImplementation(async () => ({
      tasks: currentTasks,
      skipped: [],
    }));
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 't2' ? otherDetail : detail,
    }));
    api.createCollectionEpisodes.mockImplementationOnce(() => pending);
    const container = await openDetail(detail, api);
    const box = collectionCheckbox(container, EP3_BVID, 1)!;
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    collectionButton(container, 'detail-collection-batch-submit')?.click();
    container
      .querySelectorAll<HTMLButtonElement>('[data-testid="task-item"]')[1]
      ?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('另一个任务'),
    );
    expect(collectionSection(container)).toBeNull();
    const listCallsBefore = api.listTasks.mock.calls.length;
    currentTasks = [collectionTaskSummary(detail), otherTaskSummary(), ep3Task];
    resolveBatch?.({
      ok: true,
      results: [{ bvid: EP3_BVID, page: 1, status: 'created', task: ep3Task }],
    });
    await vi.waitFor(() =>
      expect(api.listTasks.mock.calls.length).toBeGreaterThan(listCallsBefore),
    );
    await vi.waitFor(() =>
      expect(
        Array.from(
          container.querySelectorAll<HTMLButtonElement>(
            '[data-testid="task-item"]',
          ),
        ).map((button) => button.textContent),
      ).toContain('第三集'),
    );
    expect(
      container.querySelector('[data-testid="task-detail-name"]')?.textContent,
    ).toBe('另一个任务');
    expect(
      container.querySelector('[data-testid="detail-collection-results"]'),
    ).toBeNull();
    expect(
      container.querySelector('[data-testid="task-error"]')?.textContent ?? '',
    ).toBe('');
    expect(api.getTask).not.toHaveBeenCalledWith('new-ep3');

    container
      .querySelectorAll<HTMLButtonElement>('[data-testid="task-item"]')[0]
      ?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('当前集'),
    );
    expect(collectionSection(container)).not.toBeNull();
    expect(
      container.querySelector('[data-testid="detail-collection-results"]'),
    ).toBeNull();
    expect(
      container.querySelector(
        '[data-testid="detail-collection-selected-count"]',
      )?.textContent,
    ).toBe('已选 0 项');
  });

  it('keeps another task collection controls usable while a batch is pending on the previous task', async () => {
    const detail = collectionDetail();
    const secondDetail = collectionDetail(undefined, {
      source: {
        bvid: EP1_BVID,
        episodeNumber: 1,
        durationSeconds: 65,
        title: '第一集',
      },
    });
    const secondSummary = taskSummary({
      id: 't2',
      bvid: EP1_BVID,
      episodeNumber: 1,
      title: '第一集',
      canonicalUrl: `https://www.bilibili.com/video/${EP1_BVID}?p=1`,
      metadata: secondDetail.metadata,
    });
    type BatchResult = BatchCreateCollectionEpisodesResult;
    let resolveBatch: ((value: BatchResult) => void) | undefined;
    const pending = new Promise<BatchResult>((resolve) => {
      resolveBatch = resolve;
    });
    const created = collectionEpisodeTask('new-ep3', EP3_BVID, 1, '第三集');
    let currentTasks = [collectionTaskSummary(detail), secondSummary];
    const api = panelApi(detail);
    api.listTasks.mockImplementation(async () => ({
      tasks: currentTasks,
      skipped: [],
    }));
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 't2' ? secondDetail : detail,
    }));
    api.createCollectionEpisodes.mockImplementationOnce(() => pending);
    const container = await openDetail(detail, api);
    const box = collectionCheckbox(container, EP3_BVID, 1)!;
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    collectionButton(container, 'detail-collection-batch-submit')?.click();
    expect(
      collectionButton(container, 'detail-collection-batch-submit')
        ?.textContent,
    ).toBe('提交中…');
    container
      .querySelectorAll<HTMLButtonElement>('[data-testid="task-item"]')[1]
      ?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('第一集'),
    );
    expect(collectionCheckbox(container, EP3_BVID, 1)?.disabled).toBe(false);
    expect(
      collectionButton(container, `detail-collection-create-${EP3_BVID}-p1`)
        ?.disabled,
    ).toBe(false);
    expect(
      collectionButton(container, 'detail-collection-batch-submit')
        ?.textContent,
    ).toBe('批量创建（0）');

    const listCallsBefore = api.listTasks.mock.calls.length;
    currentTasks = [collectionTaskSummary(detail), secondSummary, created];
    resolveBatch?.({
      ok: true,
      results: [{ bvid: EP3_BVID, page: 1, status: 'created', task: created }],
    });
    await vi.waitFor(() =>
      expect(api.listTasks.mock.calls.length).toBeGreaterThan(listCallsBefore),
    );
    expect(
      container.querySelector('[data-testid="task-detail-name"]')?.textContent,
    ).toBe('第一集');
    expect(
      container.querySelector('[data-testid="detail-collection-results"]'),
    ).toBeNull();
  });

  it('keeps batch selection across polling rebuilds during submission without pruning', async () => {
    vi.useFakeTimers();
    const detail = runningDetail(collectionDetail());
    const ep3Task = collectionEpisodeTask('new-ep3', EP3_BVID, 1, '第三集');
    let currentTasks = [collectionTaskSummary(detail)];
    type BatchResult = BatchCreateCollectionEpisodesResult;
    let resolveBatch: ((value: BatchResult) => void) | undefined;
    const pending = new Promise<BatchResult>((resolve) => {
      resolveBatch = resolve;
    });
    const api = panelApi(detail);
    api.listTasks.mockImplementation(async () => ({
      tasks: currentTasks,
      skipped: [],
    }));
    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: detail,
    }));
    api.createCollectionEpisodes.mockImplementationOnce(() => pending);
    const { renderTaskPanel } =
      await import('../../src/renderer/task-panel.js');
    const container = document.getElementById('panel') as HTMLElement;
    renderTaskPanel(container, api);
    await vi.advanceTimersByTimeAsync(0);
    container
      .querySelector<HTMLButtonElement>('[data-testid="task-item"]')
      ?.click();
    await vi.advanceTimersByTimeAsync(0);
    for (const [bvid, page] of [
      [EP3_BVID, 1],
      [EP4_BVID, 3],
    ] as const) {
      const box = collectionCheckbox(container, bvid, page)!;
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    }
    collectionButton(container, 'detail-collection-batch-submit')?.click();
    expect(api.createCollectionEpisodes).toHaveBeenCalledWith([
      { bvid: EP3_BVID, page: 1 },
      { bvid: EP4_BVID, page: 3 },
    ]);
    expect(
      collectionButton(container, 'detail-collection-batch-submit')
        ?.textContent,
    ).toBe('提交中…');
    currentTasks = [collectionTaskSummary(detail), ep3Task];
    const getCallsBefore = api.getTask.mock.calls.length;
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(0);
    expect(api.getTask.mock.calls.length).toBeGreaterThan(getCallsBefore);
    expect(
      container.querySelector(
        '[data-testid="detail-collection-selected-count"]',
      )?.textContent,
    ).toBe('已选 2 项');
    expect(
      collectionButton(container, 'detail-collection-batch-submit')
        ?.textContent,
    ).toBe('提交中…');
    expect(
      collectionButton(container, 'detail-collection-batch-submit')?.disabled,
    ).toBe(true);
    expect(collectionCheckbox(container, EP4_BVID, 3)?.checked).toBe(true);
    expect(collectionCheckbox(container, EP4_BVID, 3)?.disabled).toBe(true);
    expect(
      collectionButton(container, `detail-collection-open-${EP3_BVID}-p1`)
        ?.disabled,
    ).toBe(true);

    resolveBatch?.({
      ok: true,
      results: [
        { bvid: EP3_BVID, page: 1, status: 'reused', task: ep3Task },
        {
          bvid: EP4_BVID,
          page: 3,
          status: 'created',
          task: collectionEpisodeTask('new-ep4', EP4_BVID, 3),
        },
      ],
    });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(
      container.querySelector(
        '[data-testid="detail-collection-selected-count"]',
      )?.textContent,
    ).toBe('已选 0 项');
    expect(
      container.querySelector('[data-testid="detail-collection-results"]'),
    ).not.toBeNull();
  });

  it('prunes selected collection entries that become existing after a list refresh', async () => {
    vi.useFakeTimers();
    const detail = runningDetail(collectionDetail());
    const ep3Task = collectionEpisodeTask('new-ep3', EP3_BVID, 1, '第三集');
    let currentTasks = [collectionTaskSummary(detail)];
    const api = panelApi(detail);
    api.listTasks.mockImplementation(async () => ({
      tasks: currentTasks,
      skipped: [],
    }));
    api.getTask.mockImplementation(async () => ({
      ok: true as const,
      task: detail,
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
    const box = collectionCheckbox(container, EP3_BVID, 1)!;
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    expect(
      container.querySelector(
        '[data-testid="detail-collection-selected-count"]',
      )?.textContent,
    ).toBe('已选 1 项');

    currentTasks = [collectionTaskSummary(detail), ep3Task];
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(collectionCheckbox(container, EP3_BVID, 1)).toBeNull();
    expect(
      collectionButton(container, `detail-collection-open-${EP3_BVID}-p1`),
    ).not.toBeNull();
    expect(
      container.querySelector(
        '[data-testid="detail-collection-selected-count"]',
      )?.textContent,
    ).toBe('已选 0 项');
    expect(
      collectionButton(container, 'detail-collection-batch-submit')?.disabled,
    ).toBe(true);
  });

  it('does not overwrite the new task when single collection creation resolves after switching tasks', async () => {
    const detail = collectionDetail();
    const otherDetail = collectionDetail(
      taskMetadata({
        pages: [{ episodeNumber: 1, title: '另一个', durationSeconds: 30 }],
        collection: null,
      }),
      {
        source: {
          bvid: OTHER_BVID,
          episodeNumber: 1,
          durationSeconds: 30,
          title: '另一个任务',
        },
      },
    );
    type CreatePartResult = Awaited<
      ReturnType<ReturnType<typeof panelApi>['createPart']>
    >;
    let resolveCreate: ((value: CreatePartResult) => void) | undefined;
    const pending = new Promise<CreatePartResult>((resolve) => {
      resolveCreate = resolve;
    });
    const created = taskSummary({
      id: 'new-ep4',
      bvid: EP4_BVID,
      episodeNumber: 3,
      canonicalUrl: `https://www.bilibili.com/video/${EP4_BVID}?p=3`,
      title: '第四集',
    });
    let currentTasks = [collectionTaskSummary(detail), otherTaskSummary()];
    const api = panelApi(detail);
    api.listTasks.mockImplementation(async () => ({
      tasks: currentTasks,
      skipped: [],
    }));
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 't2' ? otherDetail : detail,
    }));
    api.createPart.mockImplementationOnce(() => pending);
    const container = await openDetail(detail, api);
    collectionButton(
      container,
      `detail-collection-create-${EP4_BVID}-p3`,
    )?.click();
    expect(api.createPart).toHaveBeenCalledWith(
      `https://www.bilibili.com/video/${EP4_BVID}?p=3`,
      3,
    );
    container
      .querySelectorAll<HTMLButtonElement>('[data-testid="task-item"]')[1]
      ?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('另一个任务'),
    );
    const listCallsBefore = api.listTasks.mock.calls.length;
    currentTasks = [collectionTaskSummary(detail), otherTaskSummary(), created];
    resolveCreate?.({ ok: true, created: true, task: created });
    await vi.waitFor(() =>
      expect(api.listTasks.mock.calls.length).toBeGreaterThan(listCallsBefore),
    );
    await vi.waitFor(() =>
      expect(
        Array.from(
          container.querySelectorAll<HTMLButtonElement>(
            '[data-testid="task-item"]',
          ),
        ).map((button) => button.textContent),
      ).toContain('第四集'),
    );
    expect(
      container.querySelector('[data-testid="task-detail-name"]')?.textContent,
    ).toBe('另一个任务');
    expect(api.getTask).not.toHaveBeenCalledWith('new-ep4');
    expect(
      container.querySelector('[data-testid="task-error"]')?.textContent ?? '',
    ).toBe('');
  });

  it('does not show a late single collection creation failure on the new task', async () => {
    const detail = collectionDetail();
    const otherDetail = collectionDetail(
      taskMetadata({
        pages: [{ episodeNumber: 1, title: '另一个', durationSeconds: 30 }],
        collection: null,
      }),
      {
        source: {
          bvid: OTHER_BVID,
          episodeNumber: 1,
          durationSeconds: 30,
          title: '另一个任务',
        },
      },
    );
    type CreatePartResult = Awaited<
      ReturnType<ReturnType<typeof panelApi>['createPart']>
    >;
    let resolveCreate: ((value: CreatePartResult) => void) | undefined;
    const pending = new Promise<CreatePartResult>((resolve) => {
      resolveCreate = resolve;
    });
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(detail), otherTaskSummary()],
      skipped: [],
    });
    api.getTask.mockImplementation(async (taskId: string) => ({
      ok: true as const,
      task: taskId === 't2' ? otherDetail : detail,
    }));
    api.createPart.mockImplementationOnce(() => pending);
    const container = await openDetail(detail, api);
    collectionButton(
      container,
      `detail-collection-create-${EP3_BVID}-p1`,
    )?.click();
    container
      .querySelectorAll<HTMLButtonElement>('[data-testid="task-item"]')[1]
      ?.click();
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]')
          ?.textContent,
      ).toBe('另一个任务'),
    );
    resolveCreate?.({
      ok: false,
      code: 'TASK_DIRECTORY_FAILED',
      message: '写入失败',
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await Promise.resolve();
    expect(
      container.querySelector('[data-testid="task-detail-name"]')?.textContent,
    ).toBe('另一个任务');
    expect(
      container.querySelector('[data-testid="task-error"]')?.textContent ?? '',
    ).toBe('');
  });

  it('reconciles the list when single collection creation succeeds after the source task is deleted', async () => {
    const detail = collectionDetail();
    type CreatePartResult = Awaited<
      ReturnType<ReturnType<typeof panelApi>['createPart']>
    >;
    let resolveCreate: ((value: CreatePartResult) => void) | undefined;
    const pending = new Promise<CreatePartResult>((resolve) => {
      resolveCreate = resolve;
    });
    const created = taskSummary({
      id: 'new-ep4',
      bvid: EP4_BVID,
      episodeNumber: 3,
      canonicalUrl: `https://www.bilibili.com/video/${EP4_BVID}?p=3`,
      title: '第四集',
    });
    let currentTasks = [collectionTaskSummary(detail)];
    const api = panelApi(detail);
    api.listTasks.mockImplementation(async () => ({
      tasks: currentTasks,
      skipped: [],
    }));
    api.getTask.mockResolvedValue({ ok: true as const, task: detail });
    api.deleteTask.mockResolvedValueOnce({ ok: true as const });
    api.createPart.mockImplementationOnce(() => pending);
    const container = await openDetail(detail, api);
    collectionButton(
      container,
      `detail-collection-create-${EP4_BVID}-p3`,
    )?.click();
    expect(api.createPart).toHaveBeenCalledWith(
      `https://www.bilibili.com/video/${EP4_BVID}?p=3`,
      3,
    );
    container
      .querySelector<HTMLButtonElement>('[data-testid="task-delete"]')
      ?.click();
    container
      .querySelector<HTMLButtonElement>('[data-testid="task-delete-confirm"]')
      ?.click();
    await vi.waitFor(() => expect(api.deleteTask).toHaveBeenCalledWith('t1'));
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="task-detail-name"]'),
      ).toBeNull(),
    );

    currentTasks = [created];
    const listCallsBefore = api.listTasks.mock.calls.length;
    resolveCreate?.({ ok: true, created: true, task: created });
    await vi.waitFor(() =>
      expect(api.listTasks.mock.calls.length).toBeGreaterThan(listCallsBefore),
    );
    await vi.waitFor(() =>
      expect(
        Array.from(
          container.querySelectorAll<HTMLButtonElement>(
            '[data-testid="task-item"]',
          ),
        ).map((button) => button.textContent),
      ).toContain('第四集'),
    );
    expect(
      container.querySelector('[data-testid="task-error"]')?.textContent ?? '',
    ).toBe('');
  });

  it('toggles all creatable collection episodes per section with the section select-all control', async () => {
    const detail = collectionDetail();
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(detail)],
      skipped: [],
    });
    const container = await openDetail(detail, api);
    const firstSelectAll = collectionButton(
      container,
      'detail-collection-select-all-0',
    )!;
    const secondSelectAll = collectionButton(
      container,
      'detail-collection-select-all-1',
    )!;
    expect(firstSelectAll).not.toBeNull();
    expect(firstSelectAll.textContent).toBe('全选');
    expect(firstSelectAll.disabled).toBe(false);
    expect(secondSelectAll.textContent).toBe('全选');

    firstSelectAll.click();
    expect(collectionCheckbox(container, EP1_BVID, 1)?.checked).toBe(true);
    expect(collectionCheckbox(container, EP3_BVID, 1)?.checked).toBe(false);
    expect(
      container.querySelector(
        '[data-testid="detail-collection-selected-count"]',
      )?.textContent,
    ).toBe('已选 1 项');
    expect(
      collectionButton(container, 'detail-collection-batch-submit')
        ?.textContent,
    ).toBe('批量创建（1）');
    expect(firstSelectAll.textContent).toBe('取消全选');
    expect(secondSelectAll.textContent).toBe('全选');

    secondSelectAll.click();
    expect(collectionCheckbox(container, EP3_BVID, 1)?.checked).toBe(true);
    expect(collectionCheckbox(container, EP4_BVID, 3)?.checked).toBe(true);
    expect(
      container.querySelector(
        '[data-testid="detail-collection-selected-count"]',
      )?.textContent,
    ).toBe('已选 3 项');
    expect(firstSelectAll.textContent).toBe('取消全选');
    expect(secondSelectAll.textContent).toBe('取消全选');

    firstSelectAll.click();
    expect(collectionCheckbox(container, EP1_BVID, 1)?.checked).toBe(false);
    expect(collectionCheckbox(container, EP3_BVID, 1)?.checked).toBe(true);
    expect(
      container.querySelector(
        '[data-testid="detail-collection-selected-count"]',
      )?.textContent,
    ).toBe('已选 2 项');
    expect(firstSelectAll.textContent).toBe('全选');
    expect(secondSelectAll.textContent).toBe('取消全选');

    secondSelectAll.click();
    expect(collectionCheckbox(container, EP3_BVID, 1)?.checked).toBe(false);
    expect(collectionCheckbox(container, EP4_BVID, 3)?.checked).toBe(false);
    expect(
      container.querySelector(
        '[data-testid="detail-collection-selected-count"]',
      )?.textContent,
    ).toBe('已选 0 项');
    expect(
      collectionButton(container, 'detail-collection-batch-submit')?.disabled,
    ).toBe(true);
  });

  it('disables section select-all when no episodes are creatable or a batch is pending', async () => {
    const detail = collectionDetail();
    type BatchResult = BatchCreateCollectionEpisodesResult;
    let resolveBatch: ((value: BatchResult) => void) | undefined;
    const pending = new Promise<BatchResult>((resolve) => {
      resolveBatch = resolve;
    });
    const api = panelApi(detail);
    api.listTasks.mockResolvedValue({
      tasks: [collectionTaskSummary(detail), existingEp1Task()],
      skipped: [],
    });
    api.createCollectionEpisodes.mockImplementationOnce(() => pending);
    const container = await openDetail(detail, api);
    const firstSelectAll = collectionButton(
      container,
      'detail-collection-select-all-0',
    )!;
    const secondSelectAll = collectionButton(
      container,
      'detail-collection-select-all-1',
    )!;
    expect(firstSelectAll.disabled).toBe(true);
    expect(firstSelectAll.textContent).toBe('全选');
    expect(secondSelectAll.disabled).toBe(false);

    secondSelectAll.click();
    expect(secondSelectAll.textContent).toBe('取消全选');
    collectionButton(container, 'detail-collection-batch-submit')?.click();
    const firstPendingSelectAll = collectionButton(
      container,
      'detail-collection-select-all-0',
    )!;
    const secondPendingSelectAll = collectionButton(
      container,
      'detail-collection-select-all-1',
    )!;
    expect(firstPendingSelectAll.disabled).toBe(true);
    expect(secondPendingSelectAll.disabled).toBe(true);
    secondPendingSelectAll.click();
    expect(collectionCheckbox(container, EP3_BVID, 1)?.checked).toBe(true);
    expect(
      container.querySelector(
        '[data-testid="detail-collection-selected-count"]',
      )?.textContent,
    ).toBe('已选 2 项');

    resolveBatch?.({
      ok: true,
      results: [
        {
          bvid: EP3_BVID,
          page: 1,
          status: 'created',
          task: collectionEpisodeTask('new-ep3', EP3_BVID, 1),
        },
        {
          bvid: EP4_BVID,
          page: 3,
          status: 'created',
          task: collectionEpisodeTask('new-ep4', EP4_BVID, 3),
        },
      ],
    });
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-testid="detail-collection-results"]'),
      ).not.toBeNull(),
    );
  });
});
