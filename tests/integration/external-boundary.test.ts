import { createDirectTask } from '../helpers/direct-create.js';
import { probePartsSingleEvent } from '../helpers/direct-create.js';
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
        const probeParts = probePartsSingleEvent(request);
        if (probeParts) {
          observations.push({
            kind: 'probe-parts',
            recordExisted: listed.tasks.length > 0,
          });
          return probeParts;
        }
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

    const result = await createDirectTask(orchestration, 'BV12345678901');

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
    expect(observations[0]).toEqual({
      kind: 'probe-parts',
      recordExisted: false,
    });
    const stageObserved = observations.filter(
      (entry) => entry.kind !== 'probe-parts',
    );
    expect(stageObserved.length).toBeGreaterThan(0);
    expect(stageObserved.every((entry) => entry.recordExisted)).toBe(true);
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
      // Check for actual imports/usage of bili23, not just the string in config field names
      expect(source).not.toMatch(/import\s+.*\s+from\s+['"]bili23/);
      expect(source).not.toMatch(/require\s*\(\s*['"]bili23/);
      expect(source).not.toMatch(/\bbili23\s*\(/);
    }
  });

  it('keeps subtitle and evidence package modules free of process and credential access', async () => {
    const files = [
      'src/pipeline/subtitle-processor.ts',
      'src/pipeline/evidence-package.ts',
      'src/shared/evidence-contracts.ts',
    ];
    const sources = await Promise.all(
      files.map((file) => readFile(path.resolve(process.cwd(), file), 'utf8')),
    );

    for (const source of sources) {
      expect(source).not.toMatch(/node:child_process/);
      expect(source).not.toMatch(/node:net/);
      expect(source).not.toMatch(/\bfetch\s*\(/);
      expect(source).not.toMatch(/cookie/i);
    }
  });

  it('keeps result modules free of process, network and credential access and treats user notes as plain text', async () => {
    const files = [
      'src/shared/result-contracts.ts',
      'src/pipeline/result-processor.ts',
    ];
    const sources = await Promise.all(
      files.map((file) => readFile(path.resolve(process.cwd(), file), 'utf8')),
    );

    for (const source of sources) {
      expect(source).not.toMatch(/node:child_process/);
      expect(source).not.toMatch(/node:net/);
      expect(source).not.toMatch(/\bfetch\s*\(/);
      expect(source).not.toMatch(/cookie/i);
      expect(source).not.toMatch(/dangerouslySetInnerHTML|innerHTML\s*=/);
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

  it('keeps the task lock module free of process, network and credential access', async () => {
    const source = await readFile(
      path.resolve(process.cwd(), 'src/main/task-lock.ts'),
      'utf8',
    );

    expect(source).not.toMatch(/node:child_process/);
    expect(source).not.toMatch(/node:net/);
    expect(source).not.toMatch(/\bfetch\s*\(/);
    expect(source).not.toMatch(/cookie/i);
    expect(source).not.toMatch(/bili23/);
  });

  it('does not execute untrusted subtitle or note content in recovery paths', async () => {
    const files = [
      'src/main/task-orchestration.ts',
      'src/main/task-lock.ts',
      'src/main/ipc.ts',
    ];
    const sources = await Promise.all(
      files.map((file) => readFile(path.resolve(process.cwd(), file), 'utf8')),
    );

    for (const source of sources) {
      expect(source).not.toMatch(/\beval\s*\(|new Function\s*\(/);
      expect(source).not.toMatch(/dangerouslySetInnerHTML|innerHTML\s*=/);
    }
  });

  it('keeps the login HTTP client as the only bili login network exit and never in main', async () => {
    const httpClient = await readFile(
      path.resolve(process.cwd(), 'src/external/bili-login-client.ts'),
      'utf8',
    );
    expect(httpClient).toMatch(/node:https/);
    expect(httpClient).toMatch(/passport\.bilibili\.com/);
    expect(httpClient).toMatch(/Referer/);
    const worker = await readFile(
      path.resolve(process.cwd(), 'src/worker/bili23-login-worker.ts'),
      'utf8',
    );
    expect(worker).toMatch(/\.\.\/external\/bili-login-client\.js/);
    expect(worker).not.toMatch(/login['"]?,?\s*['"]qr/);
    const mainDirectory = path.resolve(process.cwd(), 'src/main');
    const entries = await readdir(mainDirectory);
    for (const entry of entries.filter((name) => name.endsWith('.ts'))) {
      const source = await readFile(path.join(mainDirectory, entry), 'utf8');
      expect(source, entry).not.toMatch(
        /node:https|node:http'|passport\.bilibili\.com/,
      );
    }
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

  it('probes a b23.tv short link before any task directory exists and creates the task on success (spec local-task-workspace: Short link probe precedes the record)', async () => {
    const taskRoot = path.join(directory, 'tasks');
    const settings = new SettingsStore(path.join(directory, 'settings.json'));
    await settings.saveTaskRoot(taskRoot);
    const tasks = new TaskStore(taskRoot);
    const probes: string[] = [];
    const orchestration = new TaskOrchestration({
      taskStore: tasks,
      runJob: async (request) => {
        if (request.kind === 'probe-short-link') {
          probes.push(request.source);
          expect(request.episodeSpecified).toBe(true);
          expect(await readdir(taskRoot)).toEqual([]);
          return {
            jobId: request.jobId,
            kind: 'done',
            ok: true,
            outcome: {
              kind: 'probe-short-link',
              bvid: 'BV98765432109',
              episodeNumber: 2,
            },
          };
        }
        return {
          jobId: request.jobId,
          kind: 'done',
          ok: false,
          error: getDownloadError('NETWORK_ERROR')!,
          artifacts: [],
        };
      },
    });

    const result = await createDirectTask(
      orchestration,
      'https://b23.tv/abc123?p=2',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(probes).toEqual(['https://b23.tv/abc123?p=2']);
    expect(result.task.dedupeKey).toBe(
      'https://www.bilibili.com/video/BV98765432109?p=2',
    );
    expect(result.task.source.input).toBe('https://b23.tv/abc123?p=2');
    await orchestration.settle();
  });

  it('returns mapped probe errors without creating a task directory (spec local-task-workspace: Short link probe failure)', async () => {
    const taskRoot = path.join(directory, 'tasks');
    const settings = new SettingsStore(path.join(directory, 'settings.json'));
    await settings.saveTaskRoot(taskRoot);
    const tasks = new TaskStore(taskRoot);
    const orchestration = new TaskOrchestration({
      taskStore: tasks,
      runJob: async (request) => ({
        jobId: request.jobId,
        kind: 'done',
        ok: false,
        error: getDownloadError('LINK_PARSE_FAILED')!,
        artifacts: [],
      }),
    });

    const result = await createDirectTask(
      orchestration,
      'https://b23.tv/abc123',
    );
    expect(result).toEqual({
      ok: false,
      code: 'LINK_PARSE_FAILED',
      message: getDownloadError('LINK_PARSE_FAILED')!.message,
    });
    expect(await readdir(taskRoot)).toEqual([]);
  });
});
