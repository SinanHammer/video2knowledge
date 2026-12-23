// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SettingsApi } from '../../src/renderer/settings-panel.js';

// Every legacy task-panel mock is completed with the browser preload API so
// `renderApplication` can always render the browser panel beside tasks.
function withBrowserApi<T extends Record<string, unknown>>(api: T) {
  return {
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
    setBrowserBounds: vi.fn(async () => ({ ok: true })),
    setBrowserVisible: vi.fn(async () => ({ ok: true })),
    onBrowserStateChanged: vi.fn(() => () => undefined),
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
      expect(document.body.textContent).toContain('environment'),
    );
    expect(document.body.textContent).toContain('result');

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
