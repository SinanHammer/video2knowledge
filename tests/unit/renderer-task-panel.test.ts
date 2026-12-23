// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SettingsApi } from '../../src/renderer/settings-panel.js';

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
      createTask: vi.fn(),
      listTasks: vi.fn(async () => ({ tasks: [], skipped: [] })),
      getTask: vi.fn(),
    };
    const { renderApplication } = await import('../../src/renderer/app.js');

    await renderApplication(
      document.getElementById('root') as HTMLElement,
      api,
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
      getTask: vi.fn(async () => ({ ok: true, task })),
    };
    const { renderApplication } = await import('../../src/renderer/app.js');

    await renderApplication(
      document.getElementById('root') as HTMLElement,
      api,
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
      api,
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
});
