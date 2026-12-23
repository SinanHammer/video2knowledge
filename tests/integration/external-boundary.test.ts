import { mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SettingsStore } from '../../src/pipeline/settings-store.js';
import { TaskStore } from '../../src/pipeline/task-store.js';

describe('task orchestration seed', () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'video2knowledge-seed-'),
    );
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('creates only a local seven-stage task record', async () => {
    const taskRoot = path.join(directory, 'tasks');
    const settings = new SettingsStore(path.join(directory, 'settings.json'));
    await settings.saveTaskRoot(taskRoot);
    const tasks = new TaskStore(taskRoot);
    const { createLocalTask } =
      await import('../../src/main/task-orchestration-seed.js');

    const result = await createLocalTask(tasks, {
      input: 'BV12345678901',
      now: new Date('2026-12-23T05:00:00.000Z'),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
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
  });

  it('does not import external process or network capabilities', async () => {
    const files = [
      'src/main/task-orchestration-seed.ts',
      'src/pipeline/settings-store.ts',
      'src/pipeline/task-store.ts',
      'src/pipeline/canonical-url.ts',
    ];
    const sources = await Promise.all(
      files.map((file) => readFile(path.resolve(process.cwd(), file), 'utf8')),
    );

    for (const source of sources) {
      expect(source).not.toMatch(/node:child_process/);
      expect(source).not.toMatch(/node:net/);
      expect(source).not.toMatch(/\bfetch\s*\(/);
      expect(source).not.toMatch(/bili23/);
    }
  });
});
