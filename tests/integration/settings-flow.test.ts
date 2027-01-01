// @vitest-environment jsdom
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsStore } from '../../src/pipeline/settings-store.js';
import type { AppSettings } from '../../src/shared/settings-schema.js';
import { createStageJobRunner } from '../../src/main/stage-job-runner.js';
import { TaskOrchestration } from '../../src/main/task-orchestration.js';
import { TaskStore } from '../../src/pipeline/task-store.js';
import {
  Bili23Client,
  type Bili23ClientOptions,
} from '../../src/external/bili23-client.js';
import { resolveVisibleWindowBounds } from '../../src/main/index.js';
import { renderFullPanel } from '../../src/renderer/settings-panel.js';

vi.mock('electron', () => ({
  app: {
    getPath: vi.fn(() => process.cwd()),
    getAppPath: vi.fn(() => process.cwd()),
    isPackaged: false,
    requestSingleInstanceLock: vi.fn(() => false),
    exit: vi.fn(),
    on: vi.fn(),
    whenReady: vi.fn(async () => undefined),
  },
  protocol: { registerSchemesAsPrivileged: vi.fn() },
  net: {},
  BaseWindow: vi.fn(),
  WebContentsView: vi.fn(),
  clipboard: {},
  dialog: {},
  ipcMain: {},
  screen: { getAllDisplays: vi.fn(() => []) },
  session: {},
  utilityProcess: {},
}));

const FIXTURE = path.resolve(
  process.cwd(),
  'tests/fixtures/bili23-fake/fake-bili23.mjs',
);

describe('settings enhancement integration flows', () => {
  let directory: string;
  let settingsPath: string;
  let store: SettingsStore;

  beforeEach(async () => {
    directory = await mkdtemp(
      path.join(tmpdir(), 'video2knowledge-settings-flow-'),
    );
    settingsPath = path.join(directory, 'settings.json');
    store = new SettingsStore(settingsPath);
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
    await rm(directory, { recursive: true, force: true });
  });

  it('5.1 first run: choose root, change quality to 720P, then probe environment with that quality', async () => {
    const taskRoot = path.join(directory, 'tasks');
    expect((await store.saveTaskRoot(taskRoot)).ok).toBe(true);
    const updated = await store.updateSettings({ videoQualityId: 74 });
    expect(updated.ok).toBe(true);

    const configDir = path.join(directory, 'bili23-config');
    await mkdir(configDir, { recursive: true });
    await writeFile(path.join(configDir, 'config.json'), '{}', 'utf8');
    const configPath = path.join(configDir, 'config.json');
    const argvFile = path.join(directory, 'argv.json');
    const spawnEnv = {
      ...process.env,
      FAKE_CONFIG_PATH: configPath,
      FAKE_ARGV_FILE: argvFile,
      FAKE_CONFIG_SET_NO_WRITE: '1',
    };
    const client = new Bili23Client({
      command: process.execPath,
      argsPrefix: [FIXTURE],
      spawnEnv,
      videoQualityId: 74,
    } satisfies Bili23ClientOptions);
    const result = await client.probeEnvironment();
    expect(result.ok).toBe(true);

    const config = JSON.parse(await readFile(configPath, 'utf8')) as Record<
      string,
      unknown
    >;
    expect(config).toEqual({});
    const argv = JSON.parse(await readFile(argvFile, 'utf8')) as string[];
    expect(argv).toEqual([
      '--no-color',
      'config',
      'set',
      'video_quality_id',
      '74',
    ]);
  });

  it('5.8 legacy settings upgrade adds all ten default fields without dropping legacy values', async () => {
    const taskRoot = path.join(directory, 'tasks');
    await mkdir(taskRoot, { recursive: true });
    const legacy = {
      schemaVersion: 1,
      taskRootPath: taskRoot,
      browserEntries: [
        { id: 'deepseek', label: 'DeepSeek', url: 'https://chat.deepseek.com' },
        { id: 'yuanbao', label: '元宝', url: 'https://yuanbao.tencent.com' },
      ],
      lastOpened: { entryId: null, openedAt: null },
      autoDeleteVideo: true,
      autoDeleteSubtitles: false,
      autoDeletePackage: false,
      autoDeleteFinalNote: false,
    };
    await writeFile(settingsPath, JSON.stringify(legacy), 'utf8');

    const loaded = await store.load();
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) {
      return;
    }
    expect(loaded.value).toEqual({
      ...legacy,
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
    });
  });

  it('5.2/5.3 download link injects proxy, UA, ffmpeg and quality into the right stages', async () => {
    const taskRoot = path.join(directory, 'tasks');
    await store.saveTaskRoot(taskRoot);
    await store.updateSettings({
      videoQualityId: 74,
      proxy: 'http://127.0.0.1:7890',
      customUserAgent: 'TestUA/1.0',
      ffmpegPath: 'D:\\tools\\ffmpeg.exe',
      defaultSubtitleLanguage: 'zh',
      bili23Command: 'custom-cli --no-color',
    });

    const taskStore = new TaskStore(async () => taskRoot);
    const created = await taskStore.createTask('BV12345678901');
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    const runJob = vi.fn(async (_job: unknown) => ({
      ok: true as const,
      outcome: { kind: 'noop' as const },
    }));
    const orchestration = new TaskOrchestration({
      taskStore,
      runJob: runJob as never,
      loadSettings: () => store.load(),
      readCommandSetting: (settings: AppSettings) => settings.bili23Command,
    });
    await orchestration.initialize();

    for (const stageName of ['environment', 'material', 'subtitle'] as const) {
      await (
        orchestration as unknown as {
          runStageJob: (id: string, stage: string) => Promise<boolean>;
        }
      ).runStageJob(created.task.id, stageName);
    }

    const jobs = runJob.mock.calls.map(
      ([job]) =>
        job as {
          stage: string;
          settings?: Record<string, unknown>;
          subtitleLanguage?: string;
        },
    );
    expect(jobs.find((job) => job.stage === 'environment')?.settings).toEqual({
      videoQualityId: 74,
      command: 'custom-cli --no-color',
    });
    expect(jobs.find((job) => job.stage === 'material')?.settings).toEqual({
      proxy: 'http://127.0.0.1:7890',
      customUserAgent: 'TestUA/1.0',
      ffmpegPath: 'D:\\tools\\ffmpeg.exe',
    });
    expect(jobs.find((job) => job.stage === 'subtitle')?.subtitleLanguage).toBe(
      'zh',
    );
  });

  it('5.4 stage timeout setting overrides the environment fallback', async () => {
    vi.stubEnv('VIDEO2KNOWLEDGE_STAGE_TIMEOUT_MS', '55000');
    const seenTimers: number[] = [];
    const child = {
      on: vi.fn((event: string) => {
        if (event === 'exit') {
          return { on: vi.fn() };
        }
        return undefined;
      }),
      kill: vi.fn(),
      postMessage: vi.fn(),
    };
    const runner = createStageJobRunner({
      fork: vi.fn(() => child),
      workerPath: 'worker.cjs',
      stageTimeoutMs: 10000,
      now: () => 0,
      setTimer: vi.fn((_fn: () => void, ms: number) => {
        seenTimers.push(ms);
        return 1 as unknown as ReturnType<typeof setTimeout>;
      }),
      clearTimer: vi.fn(),
    });
    void runner(
      {
        jobId: 'j1',
        kind: 'run-stage',
        stage: 'environment',
        taskRootDir: directory,
      } as never,
      {},
    );
    expect(seenTimers).toContain(10000);
    expect(seenTimers).not.toContain(55000);
  });

  it('5.5 window bounds round-trip and out-of-bounds fallback', async () => {
    const bounds = { x: 100, y: 50, width: 1280, height: 800 };
    await store.saveTaskRoot(path.join(directory, 'tasks'));
    expect((await store.updateSettings({ windowBounds: bounds })).ok).toBe(
      true,
    );
    const loaded = await store.load();
    expect(loaded.ok && loaded.value.windowBounds).toEqual(bounds);

    expect(
      resolveVisibleWindowBounds(bounds, [
        { workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
      ]),
    ).toEqual(bounds);
    expect(
      resolveVisibleWindowBounds({ x: 3000, y: 50, width: 1280, height: 800 }, [
        { workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
      ]),
    ).toBeUndefined();
  });

  it('5.6 default subtitle language persists and task-level field is rejected by updateSettings', async () => {
    await store.saveTaskRoot(path.join(directory, 'tasks'));
    expect(
      (await store.updateSettings({ defaultSubtitleLanguage: 'zh' })).ok,
    ).toBe(true);
    const loaded = await store.load();
    expect(loaded.ok && loaded.value.defaultSubtitleLanguage).toBe('zh');

    const bypassed = await store.updateSettings({
      subtitlePreferredLanguage: 'ja',
    } as never);
    expect(bypassed.ok).toBe(false);
    expect(bypassed.ok === false && bypassed.code).toBe(
      'INVALID_SETTING_VALUE',
    );
  });

  it('5.7 panel reset flows persist defaults to settings.json', async () => {
    const taskRoot = path.join(directory, 'tasks');
    await store.saveTaskRoot(taskRoot);
    await store.updateSettings({
      videoQualityId: 74,
      proxy: 'http://127.0.0.1:7890',
      persistUiState: false,
    });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const root = document.createElement('div');
    document.body.append(root);
    const status = await store.load();
    if (!status.ok) {
      throw new Error('settings missing');
    }
    const updateSettings = vi.fn((partial: Partial<AppSettings>) =>
      store.updateSettings(partial),
    );
    renderFullPanel(
      root,
      {
        getSettings: () => store.load(),
        chooseTaskRoot: async () => ({ ok: true }),
        repairCorrupt: async () => ({ ok: true }),
        archiveFutureVersion: async () => ({ ok: true }),
        setAutoDeleteVideo: async (enabled) =>
          store.setAutoDeleteVideo(enabled),
        setAutoDeleteSettings: async (partial) =>
          store.setAutoDeleteSettings(partial),
        updateSettings,
      },
      async () => undefined,
      status.value,
    );
    const select = root.querySelector<HTMLSelectElement>(
      '[data-testid="settings-video-quality"]',
    )!;
    select.value = '74';
    select.dispatchEvent(new Event('change'));
    await vi.waitFor(async () => {
      const beforeReset = await store.load();
      expect(beforeReset.ok && beforeReset.value.videoQualityId).toBe(74);
    });
    root
      .querySelector<HTMLButtonElement>('[data-testid="settings-reset-all"]')!
      .click();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({ videoQualityId: 80 }),
    );
    const results = await Promise.all(
      updateSettings.mock.results.map((r) => r.value),
    );
    expect(results.every((result) => result.ok)).toBe(true);
    await vi.waitFor(async () => {
      const reloaded = await store.load();
      expect(reloaded.ok && reloaded.value.proxy).toBe('');
      expect(reloaded.ok && reloaded.value.persistUiState).toBe(true);
      expect(reloaded.ok && reloaded.value.asrPythonPath).toBe('');
      expect(reloaded.ok && reloaded.value.asrModel).toBe('');
      expect(reloaded.ok && reloaded.value.asrLanguage).toBe('');
    });
    confirm.mockRestore();
    root.remove();
  });

  it('5.8 FunASR settings are accepted as strings and invalid values rejected', async () => {
    await store.saveTaskRoot(path.join(directory, 'tasks'));
    const saved = await store.updateSettings({
      asrPythonPath: 'D:\\funasr\\Scripts\\python.exe',
      asrModel: 'SenseVoiceSmall',
      asrLanguage: 'zh',
    });
    expect(saved.ok).toBe(true);
    const loaded = await store.load();
    expect(loaded.ok && loaded.value.asrPythonPath).toBe(
      'D:\\funasr\\Scripts\\python.exe',
    );
    expect(loaded.ok && loaded.value.asrModel).toBe('SenseVoiceSmall');
    expect(loaded.ok && loaded.value.asrLanguage).toBe('zh');

    const rejected = await store.updateSettings({
      asrModel: 123,
    } as unknown as Partial<AppSettings>);
    expect(rejected.ok).toBe(false);
    expect(rejected.ok === false && rejected.code).toBe(
      'INVALID_SETTING_VALUE',
    );
  });
});
