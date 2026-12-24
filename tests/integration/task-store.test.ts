import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TaskStore } from '../../src/pipeline/task-store.js';

describe('TaskStore', () => {
  let taskRoot: string;
  let store: TaskStore;

  beforeEach(async () => {
    taskRoot = await mkdtemp(path.join(tmpdir(), 'video2knowledge-tasks-'));
    store = new TaskStore(taskRoot);
  });

  afterEach(async () => {
    await rm(taskRoot, { recursive: true, force: true });
  });

  it('creates a seven-stage record in the canonical task directory', async () => {
    const result = await store.createTask(
      'BV12345678901',
      new Date('2026-12-23T04:00:00.000Z'),
    );

    expect(result).toEqual(
      expect.objectContaining({ ok: true, created: true }),
    );
    if (!result.ok) {
      return;
    }

    const taskDirectory = path.join(taskRoot, result.task.id);
    expect(await readdir(taskRoot)).toEqual([result.task.id]);
    expect(result.task.dedupeKey).toBe(
      'https://www.bilibili.com/video/BV12345678901?p=1',
    );
    expect(result.task.stages.map((stage) => stage.name)).toEqual([
      'environment',
      'link',
      'material',
      'subtitle',
      'package',
      'manual',
      'result',
    ]);
    expect(
      result.task.stages.every((stage) => stage.status === 'pending'),
    ).toBe(true);

    const saved = JSON.parse(
      await readFile(path.join(taskDirectory, 'task.json'), 'utf8'),
    ) as { schemaVersion: number; stages: unknown[] };
    expect(saved.schemaVersion).toBe(1);
    expect(saved.stages).toHaveLength(7);
  });

  it('returns an existing task for the same canonical URL', async () => {
    const first = await store.createTask(
      'BV12345678901',
      new Date('2026-12-23T04:00:00.000Z'),
    );
    const second = await store.createTask(
      'https://www.bilibili.com/video/BV12345678901?p=1',
      new Date('2026-12-23T04:01:00.000Z'),
    );

    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) {
      return;
    }
    expect(second.created).toBe(false);
    expect(second.task.id).toBe(first.task.id);
    expect(await readdir(taskRoot)).toHaveLength(1);
  });

  it('lists valid tasks ordered by creation time', async () => {
    await store.createTask('BV12345678901', new Date('2026-01-01T00:00:00Z'));
    await store.createTask('BV12345678902', new Date('2026-01-03T00:00:00Z'));
    await store.createTask('BV12345678903', new Date('2026-01-02T00:00:00Z'));

    const result = await store.listTasks();

    expect(result.tasks.map((task) => task.bvid)).toEqual([
      'BV12345678902',
      'BV12345678903',
      'BV12345678901',
    ]);
    expect(result.skipped).toEqual([]);
  });

  it('skips corrupt tasks without modifying their files', async () => {
    const valid = await store.createTask(
      'BV12345678901',
      new Date('2026-01-01T00:00:00Z'),
    );
    expect(valid.ok).toBe(true);
    const corruptDirectory = path.join(taskRoot, 'corrupt-task');
    await mkdir(corruptDirectory);
    await writeFile(
      path.join(corruptDirectory, 'task.json'),
      '{ broken',
      'utf8',
    );

    const result = await store.listTasks();

    expect(result.tasks).toHaveLength(1);
    expect(result.skipped[0]?.reason).toBe('corrupt');
    expect(
      await readFile(path.join(corruptDirectory, 'task.json'), 'utf8'),
    ).toBe('{ broken');
    expect(await readdir(corruptDirectory)).toEqual(['task.json']);
  });

  it('excludes future task versions without modifying their files', async () => {
    const directory = path.join(taskRoot, 'future-task');
    await mkdir(directory);
    await writeFile(
      path.join(directory, 'task.json'),
      JSON.stringify({ schemaVersion: 2 }),
      'utf8',
    );

    const result = await store.listTasks();

    expect(result.tasks).toHaveLength(0);
    expect(result.skipped[0]?.reason).toBe('future-version');
    expect(await readFile(path.join(directory, 'task.json'), 'utf8')).toBe(
      JSON.stringify({ schemaVersion: 2 }),
    );
    expect(await readdir(directory)).toEqual(['task.json']);
  });

  it('returns ROOT_UNAVAILABLE when the configured task root is unavailable', async () => {
    const unavailableStore = new TaskStore(() => {
      throw new Error('任务根目录不可写');
    });

    const result = await unavailableStore.createTask('BV12345678901');

    expect(result).toEqual({
      ok: false,
      code: 'ROOT_UNAVAILABLE',
      message: '任务根目录不可写',
    });
    expect(await readdir(taskRoot)).toEqual([]);
  });

  it('throws RootUnavailableError when the task root is missing on listTasks', async () => {
    await rm(taskRoot, { recursive: true, force: true });
    await expect(store.listTasks()).rejects.toMatchObject({
      name: 'RootUnavailableError',
      code: 'ROOT_UNAVAILABLE',
    });
  });

  it('throws RootUnavailableError when the provider fails on listTasks', async () => {
    const unavailableStore = new TaskStore(() => {
      throw new Error('task root offline');
    });
    await expect(unavailableStore.listTasks()).rejects.toMatchObject({
      name: 'RootUnavailableError',
      code: 'ROOT_UNAVAILABLE',
    });
  });

  it('keeps the original error message in createTask when the root disappears', async () => {
    await rm(taskRoot, { recursive: true, force: true });
    const result = await store.createTask('BV12345678901');
    expect(result).toMatchObject({ ok: false, code: 'ROOT_UNAVAILABLE' });
    if (!result.ok) {
      expect(result.message).not.toBe('');
      expect(result.message).not.toMatch(/task root offline/);
    }
    await expect(readdir(taskRoot)).rejects.toThrow();
  });

  it('preserves schemaVersion 1 and passes through unknown extension fields on update', async () => {
    const created = await store.createTask('BV12345678901');
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }

    const taskFile = path.join(taskRoot, created.task.id, 'task.json');
    const saved = JSON.parse(await readFile(taskFile, 'utf8')) as Record<
      string,
      unknown
    >;
    saved.subtitlePreferredLanguage = 'en';
    saved.subtitleTracks = [{ language: 'zh', subtitleType: 'human' }];
    await writeFile(taskFile, JSON.stringify(saved), 'utf8');

    const loaded = await store.getTask(created.task.id);
    expect(loaded).not.toBeNull();
    expect(loaded?.schemaVersion).toBe(1);
    expect(
      (loaded as unknown as Record<string, unknown>).subtitlePreferredLanguage,
    ).toBe('en');
    expect(
      (loaded as unknown as Record<string, unknown>).subtitleTracks,
    ).toEqual([{ language: 'zh', subtitleType: 'human' }]);

    loaded!.updatedAt = '2026-12-24T00:00:00.000Z';
    await store.updateTask(loaded!);
    const afterUpdate = JSON.parse(await readFile(taskFile, 'utf8')) as Record<
      string,
      unknown
    >;
    expect(afterUpdate.schemaVersion).toBe(1);
    expect(afterUpdate.subtitlePreferredLanguage).toBe('en');
    expect(afterUpdate.subtitleTracks).toEqual([
      { language: 'zh', subtitleType: 'human' },
    ]);
  });

  it('round-trips stage timeline fields and partial artifacts across restart (W3)', async () => {
    const created = await store.createTask('BV12345678901');
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    const task = created.task;
    task.stages = task.stages.map((stage) =>
      stage.name === 'material'
        ? {
            ...stage,
            status: 'failed' as const,
            attempt: 2,
            code: 'DOWNLOAD_CANCELLED' as const,
            startedAt: '2026-12-24T01:00:00.000Z',
            finishedAt: '2026-12-24T01:00:05.000Z',
          }
        : stage,
    );
    task.artifacts = [
      {
        kind: 'video',
        path: 'source/attempt-002/video.mp4',
        sizeBytes: 12,
        sha256: 'a'.repeat(64),
        lifecycle: 'partial' as const,
      },
    ];
    await store.updateTask(task);

    // A fresh store instance simulates an application restart.
    const restarted = new TaskStore(taskRoot);
    const loaded = await restarted.getTask(task.id);
    expect(loaded).not.toBeNull();
    const material = loaded!.stages.find((stage) => stage.name === 'material')!;
    expect(material.attempt).toBe(2);
    expect(material.startedAt).toBe('2026-12-24T01:00:00.000Z');
    expect(material.finishedAt).toBe('2026-12-24T01:00:05.000Z');
    expect(material.code).toBe('DOWNLOAD_CANCELLED');
    expect(loaded!.artifacts[0]).toMatchObject({
      path: 'source/attempt-002/video.mp4',
      lifecycle: 'partial',
    });
  });
});
