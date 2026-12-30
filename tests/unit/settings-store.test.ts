import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SettingsStore } from '../../src/pipeline/settings-store.js';

describe('SettingsStore.updateSettings', () => {
  let directory: string;
  let settingsPath: string;
  let store: SettingsStore;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'video2knowledge-settings-'));
    settingsPath = path.join(directory, 'settings.json');
    store = new SettingsStore(settingsPath);
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('updates a single field and preserves others', async () => {
    await store.saveTaskRoot(path.join(directory, 'tasks'));

    const result = await store.updateSettings({ videoQualityId: 74 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.videoQualityId).toBe(74);
      expect(result.value.taskRootPath).toContain('tasks');
      expect(result.value.defaultSubtitleLanguage).toBe('auto');
    }

    const loaded = await store.load();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.value.videoQualityId).toBe(74);
    }
  });

  it('updates multiple fields at once', async () => {
    await store.saveTaskRoot(path.join(directory, 'tasks'));

    const result = await store.updateSettings({
      videoQualityId: 64,
      proxy: 'http://127.0.0.1:7890',
      persistUiState: false,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.videoQualityId).toBe(64);
      expect(result.value.proxy).toBe('http://127.0.0.1:7890');
      expect(result.value.persistUiState).toBe(false);
    }
  });

  it('rejects invalid type for videoQualityId', async () => {
    await store.saveTaskRoot(path.join(directory, 'tasks'));

    const result = await store.updateSettings({
      videoQualityId: '74' as unknown as number,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('INVALID_SETTING_VALUE');
    }
  });

  it('rejects invalid type for taskRootPath', async () => {
    await store.saveTaskRoot(path.join(directory, 'tasks'));

    const result = await store.updateSettings({
      taskRootPath: 123 as unknown as string,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('INVALID_SETTING_VALUE');
    }
  });

  it('rejects invalid defaultSubtitleLanguage value', async () => {
    await store.saveTaskRoot(path.join(directory, 'tasks'));

    const result = await store.updateSettings({
      defaultSubtitleLanguage: 'fr' as unknown as
        'auto' | 'zh' | 'en' | 'ja' | 'ko',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('INVALID_SETTING_VALUE');
    }
  });

  it('rejects stageTimeoutMs below minimum', async () => {
    await store.saveTaskRoot(path.join(directory, 'tasks'));

    const result = await store.updateSettings({ stageTimeoutMs: 3000 });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('INVALID_SETTING_VALUE');
    }
  });

  it('accepts valid stageTimeoutMs', async () => {
    await store.saveTaskRoot(path.join(directory, 'tasks'));

    const result = await store.updateSettings({ stageTimeoutMs: 120000 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.stageTimeoutMs).toBe(120000);
    }
  });

  it('handles concurrent updates without data corruption', async () => {
    await store.saveTaskRoot(path.join(directory, 'tasks'));

    // Fire concurrent updates - on Windows some may fail due to rename race,
    // but no update should corrupt the file
    const results = await Promise.allSettled([
      store.updateSettings({ videoQualityId: 74 }),
      store.updateSettings({ proxy: 'http://proxy1' }),
      store.updateSettings({ persistUiState: false }),
    ]);

    // At least one should succeed
    const fulfilled = results.filter(
      (r) => r.status === 'fulfilled' && r.value.ok,
    );
    expect(fulfilled.length).toBeGreaterThan(0);

    // Final state should be valid and loadable
    const loaded = await store.load();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      // The successful updates should be reflected
      expect(typeof loaded.value.videoQualityId).toBe('number');
      expect(typeof loaded.value.proxy).toBe('string');
      expect(typeof loaded.value.persistUiState).toBe('boolean');
    }
  });
});
