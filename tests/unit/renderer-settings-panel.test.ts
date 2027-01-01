// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AppSettings,
  SettingsApi,
} from '../../src/renderer/settings-panel.js';
import { renderFullPanel } from '../../src/renderer/settings-panel.js';

function makeSettings(overrides: Partial<AppSettings> = {}): AppSettings {
  return {
    schemaVersion: 1,
    taskRootPath: 'C:\\tasks',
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
    ...overrides,
  };
}

function makeApi(initial: AppSettings) {
  let current = initial;
  const api = {
    getSettings: vi.fn(async () => ({ ok: true as const, value: current })),
    updateSettings: vi.fn(async (partial: Partial<AppSettings>) => {
      current = { ...current, ...partial };
      return { ok: true as const, value: current };
    }),
    setAutoDeleteVideo: vi.fn(async (enabled: boolean) => {
      current = { ...current, autoDeleteVideo: enabled };
      return { ok: true as const, value: current };
    }),
    setAutoDeleteSettings: vi.fn(async (partial: Partial<AppSettings>) => {
      current = { ...current, ...partial };
      return { ok: true as const, value: current };
    }),
    chooseTaskRoot: vi.fn(async () => ({ ok: true })),
    repairCorrupt: vi.fn(async () => ({ ok: true })),
    archiveFutureVersion: vi.fn(async () => ({ ok: true })),
  };
  return {
    api: api as unknown as SettingsApi & typeof api,
    getCurrent: () => current,
  };
}

function query<T extends HTMLElement>(root: HTMLElement, testId: string): T {
  const el = root.querySelector<T>(`[data-testid="${testId}"]`);
  if (!el) {
    throw new Error(`Missing element: ${testId}`);
  }
  return el;
}

function change(el: HTMLInputElement | HTMLSelectElement, value: string): void {
  el.value = value;
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('settings panel: three-page form', () => {
  let root: HTMLElement;

  beforeEach(() => {
    root = document.createElement('div');
    document.body.append(root);
  });

  afterEach(() => {
    root.remove();
  });

  it('renders three tabs with defaults and helper hints', () => {
    const { api } = makeApi(makeSettings());
    renderFullPanel(
      root,
      api,
      vi.fn(async () => undefined),
      makeSettings(),
    );

    expect(query(root, 'settings-tab-general').textContent).toBe('常规');
    expect(query(root, 'settings-tab-advanced').textContent).toBe('进阶');
    expect(query(root, 'settings-tab-interface').textContent).toBe('界面');
    expect(root.textContent).toContain('默认：1080P (80)');
    expect(root.textContent).toContain('源画质（需大会员）');
    expect(root.textContent).toContain(
      '修改后需在环境检查页点击『重新检查环境』生效',
    );
  });

  it('auto-delete checkboxes reflect the loaded settings', () => {
    const loaded = makeSettings({
      autoDeleteVideo: true,
      autoDeleteSubtitles: false,
      autoDeletePackage: true,
      autoDeleteFinalNote: false,
    });
    const { api } = makeApi(loaded);
    renderFullPanel(
      root,
      api,
      vi.fn(async () => undefined),
      loaded,
    );

    expect(
      query<HTMLInputElement>(root, 'settings-auto-delete-video').checked,
    ).toBe(true);
    expect(
      query<HTMLInputElement>(root, 'settings-auto-delete-subtitles').checked,
    ).toBe(false);
    expect(
      query<HTMLInputElement>(root, 'settings-auto-delete-package').checked,
    ).toBe(true);
    expect(
      query<HTMLInputElement>(root, 'settings-auto-delete-final-note').checked,
    ).toBe(false);
  });

  it('saves video quality, subtitle language, and auto-delete via dedicated IPC', async () => {
    const { api, getCurrent } = makeApi(makeSettings());
    renderFullPanel(
      root,
      api,
      vi.fn(async () => undefined),
      makeSettings(),
    );

    change(query<HTMLSelectElement>(root, 'settings-video-quality'), '74');
    expect(api.updateSettings).toHaveBeenCalledWith({ videoQualityId: 74 });
    expect(getCurrent().videoQualityId).toBe(74);

    change(
      query<HTMLSelectElement>(root, 'settings-default-subtitle-language'),
      'zh',
    );
    expect(api.updateSettings).toHaveBeenCalledWith({
      defaultSubtitleLanguage: 'zh',
    });

    const autoDelete = {
      video: query<HTMLInputElement>(root, 'settings-auto-delete-video'),
      subtitles: query<HTMLInputElement>(
        root,
        'settings-auto-delete-subtitles',
      ),
      pkg: query<HTMLInputElement>(root, 'settings-auto-delete-package'),
      finalNote: query<HTMLInputElement>(
        root,
        'settings-auto-delete-final-note',
      ),
    };
    expect(autoDelete.video.checked).toBe(false);
    expect(autoDelete.pkg.checked).toBe(false);
    autoDelete.video.checked = true;
    autoDelete.video.dispatchEvent(new Event('change'));
    autoDelete.subtitles.checked = true;
    autoDelete.subtitles.dispatchEvent(new Event('change'));
    expect(api.setAutoDeleteSettings).toHaveBeenLastCalledWith({
      autoDeleteVideo: true,
      autoDeleteSubtitles: true,
      autoDeletePackage: false,
      autoDeleteFinalNote: false,
    });
    expect(api.updateSettings).not.toHaveBeenCalledWith(
      expect.objectContaining({ autoDeleteVideo: true }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(query(root, 'settings-save-status').textContent).toContain('已保存');
  });

  it('丢弃过期的自动删除保存响应，不让内存设置回退到旧快照', async () => {
    const { api: base } = makeApi(makeSettings());
    renderFullPanel(
      root,
      base,
      vi.fn(async () => undefined),
      makeSettings(),
    );

    const baseSettings = makeSettings();
    const pending: Array<{
      sent: Partial<AppSettings>;
      resolve: (value: unknown) => void;
    }> = [];
    base.setAutoDeleteSettings = vi.fn(
      (partial: Partial<AppSettings>) =>
        new Promise((resolve) => {
          // 记录发出的全量载荷，响应由测试按指定顺序手工返回。
          pending.push({ sent: { ...partial }, resolve });
        }),
    ) as unknown as typeof base.setAutoDeleteSettings;

    const video = query<HTMLInputElement>(root, 'settings-auto-delete-video');
    const subtitles = query<HTMLInputElement>(
      root,
      'settings-auto-delete-subtitles',
    );
    video.checked = true;
    video.dispatchEvent(new Event('change'));
    subtitles.checked = true;
    subtitles.dispatchEvent(new Event('change'));

    expect(pending).toHaveLength(2);
    const first = pending[0];
    const second = pending[1];
    if (!first || !second) {
      throw new Error('expected two pending auto-delete saves');
    }
    expect(first.sent.autoDeleteSubtitles).toBe(false);
    expect(second.sent.autoDeleteSubtitles).toBe(true);

    // 第二个请求先返回（面板应用），过期的第一个请求随后返回（面板应忽略）。
    second.resolve({
      ok: true,
      value: {
        ...baseSettings,
        autoDeleteVideo: true,
        autoDeleteSubtitles: true,
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    first.resolve({
      ok: true,
      value: {
        ...baseSettings,
        autoDeleteVideo: true,
        autoDeleteSubtitles: false,
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    // 切页再切回，按内存设置重建复选框；若过期响应被应用，subtitles 会回退为未勾选。
    query<HTMLElement>(root, 'settings-tab-advanced').click();
    query<HTMLElement>(root, 'settings-tab-general').click();
    expect(
      query<HTMLInputElement>(root, 'settings-auto-delete-video').checked,
    ).toBe(true);
    expect(
      query<HTMLInputElement>(root, 'settings-auto-delete-subtitles').checked,
    ).toBe(true);
  });

  it('自动删除保存失败时显示错误且不更新内存设置', async () => {
    const { api: base } = makeApi(makeSettings());
    const onReady = vi.fn(async () => undefined);
    renderFullPanel(root, base, onReady, makeSettings());

    base.setAutoDeleteSettings = vi.fn(async () => ({
      ok: false as const,
      code: 'E_TEST',
      message: 'boom',
    })) as unknown as typeof base.setAutoDeleteSettings;

    const video = query<HTMLInputElement>(root, 'settings-auto-delete-video');
    video.checked = true;
    video.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(query(root, 'settings-save-status').textContent).toContain(
      'E_TEST: boom',
    );
    expect(onReady).not.toHaveBeenCalled();

    // 内存设置未更新：切页再切回后，复选框恢复为上次保存的值（未勾选）。
    query<HTMLElement>(root, 'settings-tab-advanced').click();
    query<HTMLElement>(root, 'settings-tab-general').click();
    expect(
      query<HTMLInputElement>(root, 'settings-auto-delete-video').checked,
    ).toBe(false);
  });

  it('auto-delete checkboxes override the global input flex sizing and stack the default hint below', () => {
    const css = readFileSync(
      resolve(process.cwd(), 'src/renderer/styles.css'),
      'utf8',
    );
    expect(css).toMatch(
      /\.settings-check-group\s*\{[^}]*align-items:\s*flex-start/m,
    );
    expect(css).toMatch(
      /\.settings-check-group input\[type='checkbox'\]\s*\{[^}]*flex:\s*0 0 auto[^}]*margin:\s*0/m,
    );
    expect(css).toMatch(
      /\.settings-field-controls:has\(\.settings-check-group\)\s*\{[^}]*flex-direction:\s*column[^}]*align-items:\s*flex-start/m,
    );
  });

  it('validates proxy URL and stage timeout on the advanced page', () => {
    const { api, getCurrent } = makeApi(makeSettings());
    renderFullPanel(
      root,
      api,
      vi.fn(async () => undefined),
      makeSettings(),
      'advanced',
    );

    expect(root.textContent).toContain('仅对素材下载生效，其余请求直连');
    const proxy = query<HTMLInputElement>(root, 'settings-proxy');
    change(proxy, 'not-a-url');
    expect(api.updateSettings).not.toHaveBeenCalled();
    expect(query(root, 'settings-save-status').textContent).toContain(
      '代理格式无效',
    );
    expect(proxy.value).toBe('');

    change(proxy, 'http://127.0.0.1:7890');
    expect(api.updateSettings).toHaveBeenCalledWith({
      proxy: 'http://127.0.0.1:7890',
    });

    const timeout = query<HTMLInputElement>(root, 'settings-stage-timeout');
    change(timeout, '100');
    expect(query(root, 'settings-save-status').textContent).toContain(
      '阶段超时最小',
    );
    change(timeout, '10000');
    expect(api.updateSettings).toHaveBeenCalledWith({ stageTimeoutMs: 10000 });
    expect(getCurrent().stageTimeoutMs).toBe(10000);

    change(
      query<HTMLInputElement>(root, 'settings-ffmpeg-path'),
      'D:\\ffmpeg.exe',
    );
    change(
      query<HTMLInputElement>(root, 'settings-bili23-command'),
      'bili23 --no-color',
    );
    change(
      query<HTMLInputElement>(root, 'settings-custom-user-agent'),
      'TestAgent/1.0',
    );
    expect(api.updateSettings).toHaveBeenCalledWith({
      ffmpegPath: 'D:\\ffmpeg.exe',
    });
    expect(api.updateSettings).toHaveBeenCalledWith({
      bili23Command: 'bili23 --no-color',
    });
    expect(api.updateSettings).toHaveBeenCalledWith({
      customUserAgent: 'TestAgent/1.0',
    });
  });

  it('persists and resets FunASR advanced settings', async () => {
    const initial = makeSettings({
      asrPythonPath: 'D:\\venv\\Scripts\\python.exe',
      asrModel: 'SenseVoiceSmall',
      asrLanguage: 'zh',
    });
    const { api, getCurrent } = makeApi(initial);
    renderFullPanel(
      root,
      api,
      vi.fn(async () => undefined),
      initial,
      'advanced',
    );

    expect(
      query<HTMLInputElement>(root, 'settings-asr-python-path').value,
    ).toBe('D:\\venv\\Scripts\\python.exe');
    expect(query<HTMLInputElement>(root, 'settings-asr-model').value).toBe(
      'SenseVoiceSmall',
    );
    expect(query<HTMLInputElement>(root, 'settings-asr-language').value).toBe(
      'zh',
    );
    expect(root.textContent).toContain('iic/SenseVoiceSmall');
    expect(root.textContent).toContain('auto、zh、en、yue、ja、ko');
    expect(root.textContent).toContain('便携目录');

    change(
      query<HTMLInputElement>(root, 'settings-asr-python-path'),
      'D:\\other\\python.exe',
    );
    change(query<HTMLInputElement>(root, 'settings-asr-model'), 'FunASRModel');
    change(query<HTMLInputElement>(root, 'settings-asr-language'), 'en');
    expect(api.updateSettings).toHaveBeenCalledWith({
      asrPythonPath: 'D:\\other\\python.exe',
    });
    expect(api.updateSettings).toHaveBeenCalledWith({
      asrModel: 'FunASRModel',
    });
    expect(api.updateSettings).toHaveBeenCalledWith({ asrLanguage: 'en' });
    expect(getCurrent().asrLanguage).toBe('en');

    query<HTMLButtonElement>(root, 'settings-reset-page').click();
    expect(api.updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        asrPythonPath: '',
        asrModel: '',
        asrLanguage: '',
      }),
    );
  });

  it('disables UI child switches when persistUiState is off', async () => {
    const { api } = makeApi(makeSettings({ persistUiState: false }));
    renderFullPanel(
      root,
      api,
      vi.fn(async () => undefined),
      makeSettings({ persistUiState: false }),
      'interface',
    );

    expect(
      query<HTMLInputElement>(root, 'settings-sidebar-collapsed').disabled,
    ).toBe(true);
    expect(
      query<HTMLInputElement>(root, 'settings-window-bounds-enabled').disabled,
    ).toBe(true);
    expect(
      query<HTMLInputElement>(root, 'settings-persist-ui-state').checked,
    ).toBe(false);

    const persist = query<HTMLInputElement>(root, 'settings-persist-ui-state');
    persist.checked = true;
    persist.dispatchEvent(new Event('change'));
    expect(api.updateSettings).toHaveBeenCalledWith({ persistUiState: true });
    await vi.waitFor(() => {
      expect(
        query<HTMLInputElement>(root, 'settings-sidebar-collapsed').disabled,
      ).toBe(false);
    });
  });

  it('resets only the current page without touching other pages', async () => {
    const initial = makeSettings({
      videoQualityId: 74,
      defaultSubtitleLanguage: 'zh',
      proxy: 'http://127.0.0.1:7890',
      stageTimeoutMs: 12000,
    });
    const { api, getCurrent } = makeApi(initial);
    renderFullPanel(
      root,
      api,
      vi.fn(async () => undefined),
      initial,
      'general',
    );

    query<HTMLButtonElement>(root, 'settings-reset-page').click();
    expect(api.updateSettings).toHaveBeenCalledWith({
      videoQualityId: 80,
      defaultSubtitleLanguage: 'auto',
    });
    expect(getCurrent().proxy).toBe('http://127.0.0.1:7890');
    expect(getCurrent().stageTimeoutMs).toBe(12000);
    await vi.waitFor(() => {
      expect(
        query<HTMLSelectElement>(root, 'settings-video-quality').value,
      ).toBe('80');
    });
  });

  it('asks for confirmation before resetting all settings', () => {
    const initial = makeSettings({
      videoQualityId: 74,
      proxy: 'http://127.0.0.1:7890',
      persistUiState: false,
    });
    const { api } = makeApi(initial);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderFullPanel(
      root,
      api,
      vi.fn(async () => undefined),
      initial,
    );

    query<HTMLButtonElement>(root, 'settings-reset-all').click();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(api.updateSettings).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    query<HTMLButtonElement>(root, 'settings-reset-all').click();
    expect(api.updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({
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
      }),
    );
    confirm.mockRestore();
  });
});
