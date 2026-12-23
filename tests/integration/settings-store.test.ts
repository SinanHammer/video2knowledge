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

  it('preserves unknown settings fields', async () => {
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
      expect(result.value.futureField).toEqual({ keep: true });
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
});
