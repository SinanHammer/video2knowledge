import fsPromises, {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TaskStore } from '../../src/pipeline/task-store.js';
import type { TaskVideoMetadata } from '../../src/shared/task-schema.js';

describe('TaskStore', () => {
  let taskRoot: string;
  let store: TaskStore;

  beforeEach(async () => {
    taskRoot = await mkdtemp(path.join(tmpdir(), 'video2knowledge-tasks-'));
    store = new TaskStore(taskRoot);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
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

  it('checks root availability read-only without creating or modifying files', async () => {
    const before = await readdir(taskRoot);
    await expect(store.ensureTaskRootAvailable()).resolves.toBeUndefined();
    expect(await readdir(taskRoot)).toEqual(before);

    await rm(taskRoot, { recursive: true, force: true });
    await expect(store.ensureTaskRootAvailable()).rejects.toMatchObject({
      name: 'RootUnavailableError',
      code: 'ROOT_UNAVAILABLE',
    });
    await expect(readdir(taskRoot)).rejects.toThrow();

    const unavailableStore = new TaskStore(() => {
      throw new Error('task root offline');
    });
    await expect(
      unavailableStore.ensureTaskRootAvailable(),
    ).rejects.toMatchObject({
      name: 'RootUnavailableError',
      code: 'ROOT_UNAVAILABLE',
    });
  });

  it('createTask accepts a verified target reference, keeps the original input and dedupes by target canonical URL', async () => {
    const now = new Date('2026-12-23T04:00:00.000Z');
    const target = {
      canonicalUrl: 'https://www.bilibili.com/video/BV12345678901?p=2',
      bvid: 'BV12345678901',
      episodeNumber: 2,
    };
    const first = await store.createTask('BV12345678901', now, target);
    expect(first).toMatchObject({
      ok: true,
      created: true,
      task: {
        dedupeKey: target.canonicalUrl,
        source: {
          input: 'BV12345678901',
          canonicalUrl: target.canonicalUrl,
          bvid: 'BV12345678901',
          episodeNumber: 2,
        },
      },
    });
    if (!first.ok) {
      return;
    }
    expect(first.task.id).toContain('BV12345678901-p2');

    const taskFile = path.join(taskRoot, first.task.id, 'task.json');
    const before = await readFile(taskFile, 'utf8');
    const second = await store.createTask(
      'https://www.bilibili.com/video/BV12345678901?p=2',
      new Date('2026-12-23T04:01:00.000Z'),
      target,
    );
    expect(second).toMatchObject({
      ok: true,
      created: false,
      task: { id: first.task.id },
    });
    if (!second.ok) {
      return;
    }
    expect(second.task.source.input).toBe('BV12345678901');
    expect(await readdir(taskRoot)).toEqual([first.task.id]);
    expect(await readFile(taskFile, 'utf8')).toBe(before);

    const shortLink = await store.createTask(
      'https://b23.tv/abc123',
      now,
      target,
    );
    expect(shortLink).toMatchObject({
      ok: true,
      created: false,
      task: { id: first.task.id },
    });
    expect(await readFile(taskFile, 'utf8')).toBe(before);

    const invalidInput = await store.createTask('not-a-video', now, target);
    expect(invalidInput).toMatchObject({ ok: false });
  });

  it('createTask with a target reference writes original input for a new short-link task', async () => {
    const target = {
      canonicalUrl: 'https://www.bilibili.com/video/BV12345678902?p=3',
      bvid: 'BV12345678902',
      episodeNumber: 3,
    };
    const result = await store.createTask(
      'https://b23.tv/xyz789',
      new Date('2026-12-23T04:00:00.000Z'),
      target,
    );
    expect(result).toMatchObject({
      ok: true,
      created: true,
      task: {
        dedupeKey: target.canonicalUrl,
        source: {
          input: 'https://b23.tv/xyz789',
          canonicalUrl: target.canonicalUrl,
          bvid: 'BV12345678902',
          episodeNumber: 3,
        },
      },
    });
  });

  it('serializes concurrent createTask calls for the same canonical URL into one task', async () => {
    const now = new Date('2026-12-23T04:00:00.000Z');
    const results = await Promise.all(
      Array.from({ length: 5 }, () => store.createTask('BV12345678901', now)),
    );

    expect(results.every((result) => result.ok)).toBe(true);
    const created = results.filter((result) => result.ok && result.created);
    const reused = results.filter((result) => result.ok && !result.created);
    expect(created).toHaveLength(1);
    expect(reused).toHaveLength(4);
    const ids = new Set(
      results.map((result) => (result.ok ? result.task.id : 'failed')),
    );
    expect(ids.size).toBe(1);
    expect(await readdir(taskRoot)).toHaveLength(1);
  });

  it('allows concurrent creation of different canonical URLs', async () => {
    const now = new Date('2026-12-23T04:00:00.000Z');
    const results = await Promise.all([
      store.createTask('BV12345678901', now),
      store.createTask('BV12345678902', now),
      store.createTask('BV12345678903', now),
    ]);

    expect(results.map((result) => result.ok && result.created)).toEqual([
      true,
      true,
      true,
    ]);
    expect((await readdir(taskRoot)).length).toBe(3);
  });

  it('removes the newly created directory and returns failure when writing task.json fails', async () => {
    const now = new Date('2026-12-23T04:00:00.000Z');
    const originalRename = fsPromises.rename.bind(fsPromises);
    let failOnce = true;
    const renameSpy = vi
      .spyOn(fsPromises, 'rename')
      .mockImplementation(async (from, to) => {
        if (failOnce && String(to).replace(/\\/g, '/').endsWith('/task.json')) {
          failOnce = false;
          throw new Error('simulated task write failure');
        }
        return originalRename(from, to);
      });

    const failed = await store.createTask('BV12345678901', now);

    expect(failed).toMatchObject({
      ok: false,
      code: 'TASK_DIRECTORY_FAILED',
    });
    if (!failed.ok) {
      expect(failed.message).toContain('simulated task write failure');
    }
    expect(renameSpy).toHaveBeenCalled();
    expect(await readdir(taskRoot)).toEqual([]);
    expect((await store.listTasks()).skipped).toEqual([]);

    const retried = await store.createTask('BV12345678901', now);
    expect(retried).toMatchObject({ ok: true, created: true });
    expect(await readdir(taskRoot)).toHaveLength(1);
    renameSpy.mockRestore();
  });

  it('retries a transient Windows rename lock before writing task.json', async () => {
    const created = await store.createTask('BV12345678901');
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    const originalRename = fsPromises.rename.bind(fsPromises);
    let failuresLeft = 2;
    const renameSpy = vi
      .spyOn(fsPromises, 'rename')
      .mockImplementation(async (from, to) => {
        if (
          failuresLeft > 0 &&
          String(to).replace(/\\/g, '/').endsWith('/task.json')
        ) {
          failuresLeft -= 1;
          throw Object.assign(new Error('EPERM: operation not permitted'), {
            code: 'EPERM',
          });
        }
        return originalRename(from, to);
      });
    const updated = structuredClone(created.task);
    updated.stages[0]!.status = 'succeeded';

    await expect(store.updateTask(updated)).resolves.toBeUndefined();

    expect(renameSpy).toHaveBeenCalledTimes(3);
    expect((await store.getTask(created.task.id))?.stages[0]?.status).toBe(
      'succeeded',
    );
    renameSpy.mockRestore();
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

  it('patchTask re-reads the current record, deletes cleared fields and never recreates a missing task', async () => {
    const created = await store.createTask('BV12345678901');
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    const id = created.task.id;
    const taskFile = path.join(taskRoot, id, 'task.json');

    const renamed = await store.patchTask(id, (task) => {
      task.displayName = '新名称';
      task.updatedAt = '2026-12-27T11:00:00.000Z';
    });
    expect(renamed?.displayName).toBe('新名称');
    expect(
      (JSON.parse(await readFile(taskFile, 'utf8')) as Record<string, unknown>)
        .displayName,
    ).toBe('新名称');

    const cleared = await store.patchTask(id, (task) => {
      delete task.displayName;
    });
    expect(cleared?.displayName).toBeUndefined();
    const afterClear = JSON.parse(await readFile(taskFile, 'utf8')) as Record<
      string,
      unknown
    >;
    expect('displayName' in afterClear).toBe(false);

    const missingId = '20261227T180000-BV1KSKwzJEEV-p1';
    const missing = await store.patchTask(missingId, (task) => {
      task.displayName = '不应写入';
    });
    expect(missing).toBeUndefined();
    expect(await readdir(taskRoot)).toEqual([id]);
  });

  it('updateTask merges concurrent displayName, metadata and source.title with disk winning', async () => {
    const created = await store.createTask('BV12345678901');
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    const id = created.task.id;
    const stale = created.task;
    const metadata: TaskVideoMetadata = {
      status: 'failed',
      fetchedAt: null,
      lastAttemptAt: '2026-12-27T11:00:00.000Z',
      errorCode: 'METADATA_FETCH_FAILED',
      tid: null,
      tidV2: null,
      mainCategory: '未分类',
      subCategory: null,
      tags: [],
      uploader: null,
      publishedAt: null,
      durationSeconds: null,
      stats: null,
      description: null,
    };
    const successfulMetadata: TaskVideoMetadata = {
      ...metadata,
      status: 'ok',
      fetchedAt: '2026-12-27T10:00:00.000Z',
      errorCode: null,
      mainCategory: '人工智能',
      subCategory: 'AI学习',
    };

    const concurrent = await Promise.all([
      store.patchTask(id, (task) => {
        task.displayName = '并发名称';
        task.metadata = metadata;
      }),
      store.updateTask({
        ...stale,
        source: { ...stale.source, title: '补写标题' },
        stages: stale.stages.map((stage, index) =>
          index === 0 ? { ...stage, status: 'succeeded' as const } : stage,
        ),
      }),
    ]);
    expect(concurrent[0]?.displayName).toBe('并发名称');

    const taskFile = path.join(taskRoot, id, 'task.json');
    let raw = JSON.parse(await readFile(taskFile, 'utf8')) as {
      displayName?: string;
      metadata?: TaskVideoMetadata;
      source: { title: string };
      stages: Array<{ status: string }>;
    };
    expect(raw.displayName).toBe('并发名称');
    expect(raw.metadata?.status).toBe('failed');
    expect(raw.source.title).toBe('补写标题');
    expect(raw.stages[0]?.status).toBe('succeeded');

    await store.patchTask(id, (task) => {
      delete task.displayName;
    });
    await store.updateTask({
      ...stale,
      displayName: '旧自定义名称',
      metadata: successfulMetadata,
      source: { ...stale.source, title: '' },
    });
    raw = JSON.parse(await readFile(taskFile, 'utf8')) as typeof raw;
    expect('displayName' in raw).toBe(false);
    expect(raw.metadata?.status).toBe('failed');
    expect(raw.source.title).toBe('补写标题');

    await store.updateTask({
      ...stale,
      source: { ...stale.source, title: '另一个标题' },
    });
    raw = JSON.parse(await readFile(taskFile, 'utf8')) as typeof raw;
    expect(raw.source.title).toBe('补写标题');
  });

  it('updateTask merges source.videoTitle with disk non-empty winning and omits empty values', async () => {
    const created = await store.createTask('BV12345678901');
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    const id = created.task.id;
    const stale = created.task;
    const taskFile = path.join(taskRoot, id, 'task.json');
    type RawSource = { title: string; videoTitle?: string };
    const readSource = async (): Promise<RawSource> => {
      const raw = JSON.parse(await readFile(taskFile, 'utf8')) as {
        source: RawSource;
      };
      return raw.source;
    };

    await store.updateTask({
      ...stale,
      source: { ...stale.source, title: '   ', videoTitle: '父视频标题' },
    });
    expect((await readSource()).videoTitle).toBe('父视频标题');

    await store.updateTask({
      ...stale,
      source: { ...stale.source, title: '分 P 标题', videoTitle: '   ' },
    });
    let source = await readSource();
    expect(source.videoTitle).toBe('父视频标题');
    expect(source.title).toBe('分 P 标题');

    await store.updateTask({
      ...stale,
      source: { ...stale.source, title: '新标题', videoTitle: '另一个父标题' },
    });
    source = await readSource();
    expect(source.videoTitle).toBe('父视频标题');
    expect(source.title).toBe('分 P 标题');

    const second = await store.createTask('BV12345678902');
    expect(second.ok).toBe(true);
    if (!second.ok) {
      return;
    }
    const secondFile = path.join(taskRoot, second.task.id, 'task.json');
    await store.updateTask({
      ...second.task,
      source: { ...second.task.source, videoTitle: '   ' },
    });
    const secondRaw = JSON.parse(await readFile(secondFile, 'utf8')) as {
      source: RawSource;
    };
    expect('videoTitle' in secondRaw.source).toBe(false);
  });

  it('deleteTaskDirectory removes nested content and task.json last', async () => {
    const created = await store.createTask('BV12345678901');
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    const taskDirectory = path.join(taskRoot, created.task.id);
    await mkdir(path.join(taskDirectory, 'source', 'attempt-001'), {
      recursive: true,
    });
    await writeFile(
      path.join(taskDirectory, 'source', 'attempt-001', 'video.mp4'),
      'video',
      'utf8',
    );
    await writeFile(path.join(taskDirectory, 'notes.md'), 'notes', 'utf8');

    const deleted = await store.deleteTaskDirectory(created.task.id);

    expect(deleted).toEqual({ ok: true });
    expect(await readdir(taskRoot)).toEqual([]);
    await expect(stat(taskDirectory)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('deleteTaskDirectory rejects invalid ids and records whose id does not match the path', async () => {
    const invalid = await store.deleteTaskDirectory('../task');
    expect(invalid).toMatchObject({ ok: false, code: 'INVALID_TASK_ID' });

    const id = '20261227T180000-BV1KSKwzJEEV-p1';
    const directory = path.join(taskRoot, id);
    await mkdir(directory);
    const record = await store.createTask('BV12345678901');
    expect(record.ok).toBe(true);
    if (!record.ok) {
      return;
    }
    const mismatch = { ...record.task, id: '20261227T180000-BV1KSKwzJEEV-p2' };
    const taskFile = path.join(directory, 'task.json');
    await writeFile(taskFile, JSON.stringify(mismatch), 'utf8');

    const result = await store.deleteTaskDirectory(id);
    expect(result).toMatchObject({ ok: false, code: 'TASK_NOT_FOUND' });
    expect(JSON.parse(await readFile(taskFile, 'utf8')).id).toBe(mismatch.id);
  });

  it('deleteTaskDirectory keeps task.json readable when removal fails before it', async () => {
    const created = await store.createTask('BV12345678901');
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    const id = created.task.id;
    const taskDirectory = path.join(taskRoot, id);
    const taskFile = path.join(taskDirectory, 'task.json');
    const childFile = path.join(taskDirectory, 'blocked.txt');
    await writeFile(childFile, 'locked', 'utf8');
    const originalUnlink = fsPromises.unlink;
    vi.spyOn(fsPromises, 'unlink').mockImplementation(async (target) => {
      if (String(target) === childFile) {
        throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' });
      }
      return originalUnlink.call(fsPromises, target);
    });

    const result = await store.deleteTaskDirectory(id);

    expect(result).toMatchObject({ ok: false, code: 'DELETE_TASK_FAILED' });
    expect(JSON.parse(await readFile(taskFile, 'utf8')).id).toBe(id);
    expect(await readFile(childFile, 'utf8')).toBe('locked');
  });

  it('deleteTaskDirectory treats a remaining empty directory as success once task.json is gone', async () => {
    const created = await store.createTask('BV12345678901');
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    const id = created.task.id;
    const taskDirectory = path.join(taskRoot, id);
    vi.spyOn(fsPromises, 'rmdir').mockRejectedValue(
      Object.assign(new Error('EPERM'), { code: 'EPERM' }),
    );

    const result = await store.deleteTaskDirectory(id);

    expect(result).toEqual({ ok: true });
    expect(await readdir(taskDirectory)).toEqual([]);
  });
});
