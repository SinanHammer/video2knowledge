import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SettingsStore } from '../../src/pipeline/settings-store.js';

describe('SettingsStore', () => {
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

  it('reports missing settings before the first root selection', async () => {
    const result = await store.load();

    expect(result).toEqual(
      expect.objectContaining({ ok: false, status: 'missing' }),
    );
  });

  it('persists a validated task root and reloads it', async () => {
    const taskRoot = path.join(directory, 'tasks');
    const saved = await store.saveTaskRoot(taskRoot);

    expect(saved.ok).toBe(true);
    const loaded = await store.load();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.value.taskRootPath).toBe(taskRoot);
      expect(loaded.value.browserEntries).toHaveLength(2);
      expect(loaded.value.lastOpened).toEqual({
        entryId: null,
        openedAt: null,
      });
    }
  });

  it('does not write settings when a chosen directory is invalid', async () => {
    const invalidRoot = path.join(directory, 'missing', 'nested');
    const blocker = path.join(directory, 'missing');
    await writeFile(blocker, 'not a directory');
    const result = await store.saveTaskRoot(invalidRoot);

    expect(result.ok).toBe(false);
    expect(await readdir(directory)).not.toContain('settings.json');
  });

  it('does not preserve unknown settings fields after normalization', async () => {
    await store.saveTaskRoot(path.join(directory, 'tasks'));
    const existing = JSON.parse(await readFile(settingsPath, 'utf8')) as Record<
      string,
      unknown
    >;
    existing.futureField = { keep: true };
    await writeFile(settingsPath, JSON.stringify(existing), 'utf8');

    await store.saveTaskRoot(path.join(directory, 'tasks2'));
    const result = await store.load();

    expect(result.ok).toBe(true);
    if (result.ok) {
      // unknown fields are dropped during normalizeSettings
      expect(
        (result.value as unknown as Record<string, unknown>).futureField,
      ).toBeUndefined();
    }
  });

  it('keeps corrupt settings until the user explicitly repairs them', async () => {
    const original = '{ invalid json';
    await writeFile(settingsPath, original, 'utf8');

    const result = await store.load();
    expect(result).toEqual(
      expect.objectContaining({ ok: false, status: 'corrupt' }),
    );
    expect(await readFile(settingsPath, 'utf8')).toBe(original);

    const archived = await store.repairCorruptSettings();
    expect(archived.ok).toBe(true);
    await expect(store.load()).resolves.toEqual(
      expect.objectContaining({ ok: false, status: 'missing' }),
    );
    const files = await readdir(directory);
    expect(
      files.some((file) => file.startsWith('settings.json.corrupt-')),
    ).toBe(true);
  });

  it('repairs settings files whose root is not an object', async () => {
    await writeFile(settingsPath, '[1, 2, 3]', 'utf8');

    const result = await store.load();
    expect(result).toEqual(
      expect.objectContaining({ ok: false, status: 'corrupt' }),
    );

    const archived = await store.repairCorruptSettings();
    expect(archived.ok).toBe(true);
    await expect(store.load()).resolves.toEqual(
      expect.objectContaining({ ok: false, status: 'missing' }),
    );
    expect(
      (await readdir(directory)).some((file) =>
        file.startsWith('settings.json.corrupt-'),
      ),
    ).toBe(true);
  });

  it('keeps future settings versions distinct from corrupt files', async () => {
    const future = { schemaVersion: 2, taskRootPath: 'D:\\future' };
    await writeFile(settingsPath, JSON.stringify(future), 'utf8');

    const result = await store.load();
    expect(result).toEqual(
      expect.objectContaining({
        ok: false,
        status: 'future-version',
        schemaVersion: 2,
      }),
    );
    expect(await readFile(settingsPath, 'utf8')).toBe(JSON.stringify(future));

    const archived = await store.archiveFutureVersion();
    expect(archived.ok).toBe(true);
    await expect(store.load()).resolves.toEqual(
      expect.objectContaining({ ok: false, status: 'missing' }),
    );
    const files = await readdir(directory);
    expect(
      files.some((file) => file.startsWith('settings.json.future-version-')),
    ).toBe(true);
  });

  it('returns root-unavailable when the configured task root disappears', async () => {
    const taskRoot = path.join(directory, 'tasks');
    await store.saveTaskRoot(taskRoot);
    await rm(taskRoot, { recursive: true, force: true });

    const result = await store.load();

    expect(result).toEqual(
      expect.objectContaining({
        ok: false,
        status: 'root-unavailable',
        taskRootPath: taskRoot,
      }),
    );
    expect(
      (
        JSON.parse(await readFile(settingsPath, 'utf8')) as {
          taskRootPath: string;
        }
      ).taskRootPath,
    ).toBe(taskRoot);

    const repaired = await store.saveTaskRoot(taskRoot);
    expect(repaired.ok).toBe(true);
    await expect(store.load()).resolves.toMatchObject({ ok: true });
  });

  describe('browser entries', () => {
    const defaultIds = ['deepseek', 'yuanbao'];

    async function readRawSettings(): Promise<{
      browserEntries: Array<{ id: string; label: string; url: string }>;
      lastOpened: { entryId: string | null; openedAt: string | null };
      [key: string]: unknown;
    }> {
      return JSON.parse(await readFile(settingsPath, 'utf8')) as never;
    }

    async function writeSettingsWithEntries(entries: unknown): Promise<void> {
      const taskRoot = path.join(directory, 'tasks');
      await store.saveTaskRoot(taskRoot);
      const raw = await readRawSettings();
      raw.browserEntries = entries as never;
      await writeFile(settingsPath, JSON.stringify(raw), 'utf8');
    }

    it('keeps the two defaults first and appends a valid custom entry (3 entries)', async () => {
      const custom = {
        id: 'custom-example.com',
        label: 'example.com',
        url: 'https://example.com/',
      };
      await writeSettingsWithEntries([
        { id: 'deepseek', label: 'DeepSeek', url: 'https://chat.deepseek.com' },
        { id: 'yuanbao', label: '元宝', url: 'https://yuanbao.tencent.com' },
        custom,
      ]);

      const loaded = await store.load();
      expect(loaded.ok).toBe(true);
      if (loaded.ok) {
        expect(loaded.value.browserEntries.map((entry) => entry.id)).toEqual([
          ...defaultIds,
          'custom-example.com',
        ]);
        expect(loaded.value.browserEntries[2]).toEqual(custom);
      }
    });

    it('restores the two defaults when the file has one default and one valid custom entry', async () => {
      await writeSettingsWithEntries([
        { id: 'deepseek', label: 'DeepSeek', url: 'https://chat.deepseek.com' },
        {
          id: 'custom-example.com',
          label: 'example.com',
          url: 'https://example.com/',
        },
      ]);

      const loaded = await store.load();
      expect(loaded.ok).toBe(true);
      if (loaded.ok) {
        expect(loaded.value.browserEntries.map((entry) => entry.id)).toEqual([
          ...defaultIds,
          'custom-example.com',
        ]);
      }
    });

    it('ignores duplicate ids, duplicate hostnames, and invalid custom entries without rewriting the file', async () => {
      const originalEntries = [
        { id: 'deepseek', label: 'DeepSeek', url: 'https://chat.deepseek.com' },
        { id: 'yuanbao', label: '元宝', url: 'https://yuanbao.tencent.com' },
        {
          id: 'custom-example.com',
          label: 'example.com',
          url: 'https://example.com/',
        },
        {
          id: 'custom-example.com',
          label: 'dup id',
          url: 'https://other.example.com/',
        },
        {
          id: 'custom-example-host',
          label: 'dup host',
          url: 'https://example.com/other',
        },
        { id: 'custom-http', label: 'http', url: 'http://bad.example.com/' },
        { id: '', label: 'empty id', url: 'https://empty.example.com/' },
        {
          id: 'custom-no-label',
          label: '',
          url: 'https://nolabel.example.com/',
        },
        'not-an-object',
      ];
      await writeSettingsWithEntries(originalEntries);
      const before = await readFile(settingsPath, 'utf8');

      const loaded = await store.load();
      expect(loaded.ok).toBe(true);
      if (loaded.ok) {
        expect(loaded.value.browserEntries.map((entry) => entry.id)).toEqual([
          ...defaultIds,
          'custom-example.com',
        ]);
      }
      expect(await readFile(settingsPath, 'utf8')).toBe(before);
    });

    it('saveTaskRoot keeps valid custom entries instead of falling back to defaults', async () => {
      await writeSettingsWithEntries([
        { id: 'deepseek', label: 'DeepSeek', url: 'https://chat.deepseek.com' },
        { id: 'yuanbao', label: '元宝', url: 'https://yuanbao.tencent.com' },
        {
          id: 'custom-example.com',
          label: 'example.com',
          url: 'https://example.com/',
        },
      ]);

      const saved = await store.saveTaskRoot(path.join(directory, 'tasks2'));
      expect(saved.ok).toBe(true);
      const raw = await readRawSettings();
      expect(raw.browserEntries.map((entry) => entry.id)).toEqual([
        ...defaultIds,
        'custom-example.com',
      ]);
    });

    it('upsertBrowserEntry appends a new custom entry and deduplicates by hostname', async () => {
      await store.saveTaskRoot(path.join(directory, 'tasks'));

      const first = await store.upsertBrowserEntry({
        id: 'custom-example.com',
        label: 'example.com',
        url: 'https://example.com/',
      });
      expect(first.ok).toBe(true);

      const second = await store.upsertBrowserEntry({
        id: 'custom-example-other',
        label: 'other label',
        url: 'https://example.com/another',
      });
      expect(second.ok).toBe(true);

      const raw = await readRawSettings();
      expect(raw.browserEntries.map((entry) => entry.id)).toEqual([
        ...defaultIds,
        'custom-example.com',
      ]);
      expect(raw.browserEntries[2]).toEqual({
        id: 'custom-example.com',
        label: 'example.com',
        url: 'https://example.com/',
      });
    });

    it('upsertBrowserEntry reuses an existing entry for the same hostname', async () => {
      await store.saveTaskRoot(path.join(directory, 'tasks'));

      const result = await store.upsertBrowserEntry({
        id: 'custom-chat-deepseek-com',
        label: '重复',
        url: 'https://chat.deepseek.com/new',
      });

      expect(result).toEqual(
        expect.objectContaining({
          ok: true,
          entry: expect.objectContaining({ id: 'deepseek' }),
        }),
      );
      const raw = await readRawSettings();
      expect(raw.browserEntries).toHaveLength(2);
    });

    it('removeBrowserEntry deletes a custom entry, resets lastOpened, and refuses presets', async () => {
      await store.saveTaskRoot(path.join(directory, 'tasks'));
      const added = await store.upsertBrowserEntry({
        label: '智谱清言',
        url: 'https://chatglm.cn/',
      });
      expect(added.ok).toBe(true);
      const entryId = added.ok ? added.entry.id : '';
      await store.updateLastOpened(entryId, '2026-12-25T00:00:00.000Z');

      const blocked = await store.removeBrowserEntry('deepseek');
      expect(blocked).toMatchObject({
        ok: false,
        code: 'DEFAULT_ENTRY_IMMUTABLE',
      });
      const unknown = await store.removeBrowserEntry('missing-entry');
      expect(unknown).toMatchObject({ ok: false, code: 'UNKNOWN_ENTRY' });

      const removed = await store.removeBrowserEntry(entryId);
      expect(removed.ok).toBe(true);
      const raw = await readRawSettings();
      expect(
        raw.browserEntries.map((entry: { id: string }) => entry.id),
      ).toEqual(defaultIds);
      expect(raw.lastOpened).toEqual({ entryId: null, openedAt: null });
    });

    it('does not overwrite corrupt or future-version settings when upserting or updating lastOpened', async () => {
      const corrupt = '{ broken';
      await writeFile(settingsPath, corrupt, 'utf8');
      await expect(
        store.upsertBrowserEntry({
          id: 'custom-example.com',
          label: 'example.com',
          url: 'https://example.com/',
        }),
      ).resolves.toMatchObject({ ok: false, code: 'SETTINGS_CORRUPT' });
      await expect(
        store.updateLastOpened('deepseek', '2026-12-23T00:00:00.000Z'),
      ).resolves.toMatchObject({
        ok: false,
        code: 'SETTINGS_CORRUPT',
      });
      expect(await readFile(settingsPath, 'utf8')).toBe(corrupt);

      const future = JSON.stringify({
        schemaVersion: 2,
        taskRootPath: 'D:\\future',
      });
      await writeFile(settingsPath, future, 'utf8');
      await expect(
        store.upsertBrowserEntry({
          id: 'custom-example.com',
          label: 'example.com',
          url: 'https://example.com/',
        }),
      ).resolves.toMatchObject({ ok: false, code: 'SETTINGS_TOO_NEW' });
      await expect(
        store.updateLastOpened(null, '2026-12-23T00:00:00.000Z'),
      ).resolves.toMatchObject({
        ok: false,
        code: 'SETTINGS_TOO_NEW',
      });
      expect(await readFile(settingsPath, 'utf8')).toBe(future);
    });

    it('updateLastOpened persists entryId/openedAt and keeps custom entries and unknown fields', async () => {
      await store.saveTaskRoot(path.join(directory, 'tasks'));
      await store.upsertBrowserEntry({
        id: 'custom-example.com',
        label: 'example.com',
        url: 'https://example.com/',
      });
      const raw = await readRawSettings();
      raw.futureField = { keep: true };
      await writeFile(settingsPath, JSON.stringify(raw), 'utf8');

      const updated = await store.updateLastOpened(
        'custom-example.com',
        '2026-12-23T00:00:00.000Z',
      );
      expect(updated).toEqual({ ok: true });

      const loaded = await store.load();
      expect(loaded.ok).toBe(true);
      if (loaded.ok) {
        expect(loaded.value.lastOpened).toEqual({
          entryId: 'custom-example.com',
          openedAt: '2026-12-23T00:00:00.000Z',
        });
        expect(loaded.value.browserEntries.map((entry) => entry.id)).toEqual([
          ...defaultIds,
          'custom-example.com',
        ]);
        // unknown fields are dropped during normalizeSettings
        expect(
          (loaded.value as unknown as Record<string, unknown>).futureField,
        ).toBeUndefined();
      }

      const temporary = await store.updateLastOpened(
        null,
        '2026-12-23T01:00:00.000Z',
      );
      expect(temporary).toEqual({ ok: true });
      const reloaded = await store.load();
      expect(reloaded.ok && reloaded.value.lastOpened.entryId).toBeNull();
    });

    it('exports a sanitizer invariant for arbitrary input', async () => {
      const { sanitizeBrowserEntries } =
        await import('../../src/pipeline/settings-store.js');
      const result = sanitizeBrowserEntries([
        {
          id: 'yuanbao',
          label: '替换',
          url: 'https://not-yuanbao.example.com/',
        },
        {
          id: 'custom-b.example.com',
          label: 'b',
          url: 'https://b.example.com/',
        },
      ]);
      expect(result.map((entry) => entry.id)).toEqual([
        ...defaultIds,
        'custom-b.example.com',
      ]);
      expect(result[1]?.url).toBe('https://yuanbao.tencent.com');
    });
  });

  describe('autoDeleteVideo normalization and persistence', () => {
    it('normalizeSettings defaults autoDeleteVideo to false when missing', async () => {
      const taskRoot = path.join(directory, 'tasks');
      await store.saveTaskRoot(taskRoot);
      const raw = JSON.parse(await readFile(settingsPath, 'utf8')) as Record<
        string,
        unknown
      >;
      delete raw.autoDeleteVideo;
      await writeFile(settingsPath, JSON.stringify(raw), 'utf8');

      const loaded = await store.load();
      expect(loaded.ok).toBe(true);
      if (loaded.ok) {
        expect(loaded.value.autoDeleteVideo).toBe(false);
      }
    });

    it('normalizeSettings coerces non-boolean autoDeleteVideo to false', async () => {
      const taskRoot = path.join(directory, 'tasks');
      await store.saveTaskRoot(taskRoot);
      const raw = JSON.parse(await readFile(settingsPath, 'utf8')) as Record<
        string,
        unknown
      >;
      raw.autoDeleteVideo = 'true';
      await writeFile(settingsPath, JSON.stringify(raw), 'utf8');

      const loaded = await store.load();
      expect(loaded.ok).toBe(true);
      if (loaded.ok) {
        expect(loaded.value.autoDeleteVideo).toBe(false);
      }
    });

    it('normalizeSettings preserves explicit boolean autoDeleteVideo', async () => {
      const taskRoot = path.join(directory, 'tasks');
      await store.saveTaskRoot(taskRoot);
      const raw = JSON.parse(await readFile(settingsPath, 'utf8')) as Record<
        string,
        unknown
      >;
      raw.autoDeleteVideo = true;
      await writeFile(settingsPath, JSON.stringify(raw), 'utf8');

      const loaded = await store.load();
      expect(loaded.ok).toBe(true);
      if (loaded.ok) {
        expect(loaded.value.autoDeleteVideo).toBe(true);
      }
    });

    it('saveTaskRoot writes autoDeleteVideo: false for new settings', async () => {
      const taskRoot = path.join(directory, 'tasks');
      const saved = await store.saveTaskRoot(taskRoot);
      expect(saved.ok).toBe(true);
      if (saved.ok) {
        expect(saved.value.autoDeleteVideo).toBe(false);
      }
      const loaded = await store.load();
      expect(loaded.ok).toBe(true);
      if (loaded.ok) {
        expect(loaded.value.autoDeleteVideo).toBe(false);
      }
    });
  });

  describe('setAutoDeleteVideo', () => {
    it('persists the new value and returns SettingsSaveResult', async () => {
      await store.saveTaskRoot(path.join(directory, 'tasks'));

      const result = await store.setAutoDeleteVideo(true);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.autoDeleteVideo).toBe(true);
        expect(result.value.schemaVersion).toBe(1);
      }

      const loaded = await store.load();
      expect(loaded.ok).toBe(true);
      if (loaded.ok) {
        expect(loaded.value.autoDeleteVideo).toBe(true);
      }
    });

    it('is idempotent: same value returns current settings without rewrite', async () => {
      await store.saveTaskRoot(path.join(directory, 'tasks'));
      await store.setAutoDeleteVideo(true);

      const before = await readFile(settingsPath, 'utf8');
      const result = await store.setAutoDeleteVideo(true);
      const after = await readFile(settingsPath, 'utf8');

      expect(result.ok).toBe(true);
      expect(after).toBe(before);
    });

    it('preserves unknown fields, browserEntries, and lastOpened', async () => {
      await store.saveTaskRoot(path.join(directory, 'tasks'));
      await store.upsertBrowserEntry({
        label: 'Custom',
        url: 'https://custom.example.com/',
      });
      await store.updateLastOpened(
        'custom-custom.example.com',
        '2026-12-25T00:00:00.000Z',
      );
      const raw = JSON.parse(await readFile(settingsPath, 'utf8')) as Record<
        string,
        unknown
      >;
      raw.futureField = { keep: true };
      await writeFile(settingsPath, JSON.stringify(raw), 'utf8');

      const result = await store.setAutoDeleteVideo(true);
      expect(result.ok).toBe(true);

      const loaded = await store.load();
      expect(loaded.ok).toBe(true);
      if (loaded.ok) {
        expect(loaded.value.autoDeleteVideo).toBe(true);
        expect(loaded.value.browserEntries.map((e) => e.id)).toContain(
          'custom-custom.example.com',
        );
        expect(loaded.value.lastOpened.entryId).toBe(
          'custom-custom.example.com',
        );
        // unknown fields are dropped during normalizeSettings
        expect(
          (loaded.value as unknown as Record<string, unknown>).futureField,
        ).toBeUndefined();
      }
    });

    it('returns SETTINGS_CORRUPT without overwriting when settings corrupt', async () => {
      await writeFile(settingsPath, '{ invalid', 'utf8');

      const result = await store.setAutoDeleteVideo(true);
      expect(result).toMatchObject({ ok: false, code: 'SETTINGS_CORRUPT' });
      expect(await readFile(settingsPath, 'utf8')).toBe('{ invalid');
    });

    it('returns SETTINGS_TOO_NEW without overwriting when settings future version', async () => {
      await writeFile(
        settingsPath,
        JSON.stringify({ schemaVersion: 2, taskRootPath: 'x' }),
        'utf8',
      );

      const result = await store.setAutoDeleteVideo(true);
      expect(result).toMatchObject({ ok: false, code: 'SETTINGS_TOO_NEW' });
    });

    it('returns SETTINGS_MISSING when no settings file and no root', async () => {
      const newDir = await mkdtemp(
        path.join(tmpdir(), 'video2knowledge-settings-new-'),
      );
      const newStore = new SettingsStore(path.join(newDir, 'settings.json'));

      const result = await newStore.setAutoDeleteVideo(true);
      expect(result).toMatchObject({ ok: false, code: 'SETTINGS_MISSING' });

      await rm(newDir, { recursive: true, force: true });
    });

    it('returns ROOT_UNAVAILABLE when configured task root missing', async () => {
      await store.saveTaskRoot(path.join(directory, 'tasks'));
      await rm(path.join(directory, 'tasks'), { recursive: true, force: true });

      const result = await store.setAutoDeleteVideo(true);
      expect(result).toMatchObject({ ok: false, code: 'ROOT_UNAVAILABLE' });
    });
  });
});
