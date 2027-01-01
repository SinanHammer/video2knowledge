import { describe, expect, it } from 'vitest';
import type { AppSettings } from '../../src/shared/settings-schema.js';

describe('AppSettings interface', () => {
  it('contains all required fields with correct types', () => {
    const settings: AppSettings = {
      schemaVersion: 1,
      taskRootPath: '/test/path',
      browserEntries: [
        { id: 'deepseek', label: 'DeepSeek', url: 'https://chat.deepseek.com' },
        { id: 'yuanbao', label: '元宝', url: 'https://yuanbao.tencent.com' },
      ],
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
    };

    expect(settings.schemaVersion).toBe(1);
    expect(typeof settings.taskRootPath).toBe('string');
    expect(Array.isArray(settings.browserEntries)).toBe(true);
    expect(typeof settings.autoDeleteVideo).toBe('boolean');
    expect(typeof settings.autoDeleteSubtitles).toBe('boolean');
    expect(typeof settings.autoDeletePackage).toBe('boolean');
    expect(typeof settings.autoDeleteFinalNote).toBe('boolean');
    expect(typeof settings.videoQualityId).toBe('number');
    expect(['auto', 'zh', 'en', 'ja', 'ko']).toContain(
      settings.defaultSubtitleLanguage,
    );
    expect(typeof settings.proxy).toBe('string');
    expect(typeof settings.ffmpegPath).toBe('string');
    expect(typeof settings.bili23Command).toBe('string');
    expect(
      settings.stageTimeoutMs === undefined ||
        typeof settings.stageTimeoutMs === 'number',
    ).toBe(true);
    expect(typeof settings.customUserAgent).toBe('string');
    expect(typeof settings.asrPythonPath).toBe('string');
    expect(typeof settings.asrModel).toBe('string');
    expect(typeof settings.asrLanguage).toBe('string');
    expect(typeof settings.persistUiState).toBe('boolean');
    expect(typeof settings.sidebarCollapsed).toBe('boolean');
    expect(
      settings.windowBounds === null ||
        (typeof settings.windowBounds === 'object' &&
          settings.windowBounds !== null),
    ).toBe(true);
  });

  it('windowBounds has correct structure when present', () => {
    const settings: AppSettings = {
      schemaVersion: 1,
      taskRootPath: '/test/path',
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
      windowBounds: { x: 100, y: 100, width: 800, height: 600 },
    };

    expect(settings.windowBounds).not.toBeNull();
    if (settings.windowBounds) {
      expect(typeof settings.windowBounds.x).toBe('number');
      expect(typeof settings.windowBounds.y).toBe('number');
      expect(typeof settings.windowBounds.width).toBe('number');
      expect(typeof settings.windowBounds.height).toBe('number');
    }
  });
});
