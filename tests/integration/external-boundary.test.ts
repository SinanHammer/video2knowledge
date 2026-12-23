import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SettingsStore } from '../../src/pipeline/settings-store.js';
import { TaskStore } from '../../src/pipeline/task-store.js';
import { TaskOrchestration } from '../../src/main/task-orchestration.js';
import { getDownloadError } from '../../src/shared/download-contracts.js';

describe('external boundary', () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'video2knowledge-boundary-'),
    );
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('creates only a local seven-stage task record and runs jobs only after creation returned', async () => {
    const taskRoot = path.join(directory, 'tasks');
    const settings = new SettingsStore(path.join(directory, 'settings.json'));
    await settings.saveTaskRoot(taskRoot);
    const tasks = new TaskStore(taskRoot);
    const observations: Array<{ kind: string; recordExisted: boolean }> = [];
    const orchestration = new TaskOrchestration({
      taskStore: tasks,
      runJob: async (request) => {
        const listed = await tasks.listTasks();
        const canonical =
          request.kind === 'run-stage' ? request.canonicalUrl : '';
        observations.push({
          kind: request.kind,
          recordExisted: listed.tasks.some(
            (entry) => entry.canonicalUrl === canonical,
          ),
        });
        return {
          jobId: request.jobId,
          kind: 'done',
          ok: false,
          error: getDownloadError('NETWORK_ERROR')!,
          artifacts: [],
        };
      },
    });

    const result = await orchestration.createLocalTask('BV12345678901');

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

    await orchestration.settle();
    expect(observations.length).toBeGreaterThan(0);
    expect(observations.every((entry) => entry.recordExisted)).toBe(true);
  });

  it('does not import external process or network capabilities in storage and canonical layers', async () => {
    const files = [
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

  it('keeps task orchestration free of direct CLI and process imports (design D2/D4)', async () => {
    const source = await readFile(
      path.resolve(process.cwd(), 'src/main/task-orchestration.ts'),
      'utf8',
    );

    expect(source).not.toMatch(/node:child_process/);
    expect(source).not.toMatch(/node:net/);
    expect(source).not.toMatch(/\bfetch\s*\(/);
    expect(source).not.toMatch(/bili23/);
    expect(source).not.toMatch(/\.\.\/external\//);
  });

  it('never imports src/external from the main layer (design D2 dependency direction)', async () => {
    const mainDirectory = path.resolve(process.cwd(), 'src/main');
    const entries = await readdir(mainDirectory);
    const sources = await Promise.all(
      entries
        .filter((entry) => entry.endsWith('.ts'))
        .map((entry) => readFile(path.join(mainDirectory, entry), 'utf8')),
    );

    for (const source of sources) {
      expect(source).not.toMatch(/from '\.\.\/external\//);
      expect(source).not.toMatch(/src\/external/);
      expect(source).not.toMatch(/node:child_process/);
    }
  });
});
