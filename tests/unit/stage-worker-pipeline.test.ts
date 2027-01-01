import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { startStageWorker } from '../../src/worker/stage-worker.js';
import type { TaskRecord } from '../../src/shared/task-schema.js';

interface FakePort {
  on(
    _event: 'message' | 'close',
    listener: ((message: unknown) => void) | (() => void),
  ): void;
  start(): void;
  postMessage(message: unknown): void;
  emitted: unknown[];
  deliver(message: unknown): void;
  close(): void;
}

function createFakePort(): FakePort {
  const listeners: Array<(message: unknown) => void> = [];
  const closeListeners: Array<() => void> = [];
  return {
    emitted: [],
    on(event, listener) {
      if (event === 'close') closeListeners.push(listener as () => void);
      else listeners.push(listener as (message: unknown) => void);
    },
    start() {},
    postMessage(message) {
      this.emitted.push(message);
    },
    deliver(message) {
      for (const listener of listeners) listener(message);
    },
    close() {
      for (const listener of closeListeners) listener();
    },
  };
}

function makeTask(): TaskRecord {
  return {
    schemaVersion: 1,
    id: '20261224T120000-BV1abc-p1',
    dedupeKey: 'https://www.bilibili.com/video/BV1abc?p=1',
    source: {
      input: 'BV1abc',
      canonicalUrl: 'https://www.bilibili.com/video/BV1abc?p=1',
      bvid: 'BV1abc',
      episodeNumber: 1,
      title: '测试视频',
      uploader: 'UP',
      durationSeconds: 1200,
    },
    paths: {
      root: 'tasks',
      source: 'source/attempt-001',
      package: null,
      notes: null,
      result: null,
      video: 'source/attempt-001/video.mp4',
      subtitle: null,
      finalNote: null,
    },
    subtitle: {
      path: null,
      language: null,
      subtitleType: null,
      cueCount: 0,
      coveredSeconds: 0,
    },
    package: { revision: 0, evidenceSha256: null, generatedAt: null },
    stages: [],
    artifacts: [],
    browser: { entryId: null, partitionKey: null, lastOpenedAt: null },
    result: { status: 'empty', userResultPath: null, validation: null },
    createdAt: '2026-12-24T00:00:00.000Z',
    updatedAt: '2026-12-24T00:00:00.000Z',
  };
}

const SRT =
  '1\n00:00:00,000 --> 00:00:03,000\n中文人工字幕\n\n2\n00:00:04,000 --> 00:00:06,000\n第二条\n';

async function runJob(request: unknown) {
  const port = createFakePort();
  const exits: number[] = [];
  startStageWorker({
    port: port as never,
    client: {} as never,
    exit: (code) => exits.push(code),
  });
  port.deliver(request);
  for (let i = 0; i < 200; i += 1) {
    if (port.emitted.length > 0 && exits.length > 0) break;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  return { port, exits };
}

describe('stage worker subtitle and package jobs', () => {
  it('discovers, selects and parses a subtitle, returning its summary', async () => {
    const root = await fs.mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'v2k-wsub-'),
    );
    try {
      const taskDir = path.join(root, 'T');
      await fs.mkdir(path.join(taskDir, 'source', 'attempt-001'), {
        recursive: true,
      });
      await fs.writeFile(
        path.join(taskDir, 'source', 'attempt-001', 'zh.human.srt'),
        SRT,
      );
      await fs.writeFile(
        path.join(taskDir, 'task.json'),
        JSON.stringify(makeTask()),
      );
      const { port, exits } = await runJob({
        jobId: 'sub-1',
        kind: 'run-stage',
        stage: 'subtitle',
        canonicalUrl: 'https://www.bilibili.com/video/BV1abc?p=1',
        taskRootDir: taskDir,
        attemptDirName: 'attempt-001',
        episodeNumber: 1,
        subtitleLanguage: 'auto',
      });
      expect(exits).toEqual([0]);
      expect(port.emitted[0]).toMatchObject({
        kind: 'done',
        ok: true,
        outcome: {
          kind: 'run-stage',
          stage: 'subtitle',
          subtitle: {
            relativePath: 'zh.human.srt',
            language: 'zh',
            subtitleType: 'human',
            cueCount: 2,
            coveredSeconds: 6,
          },
        },
      });
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('returns SUBTITLE_NO_TRACKS when no SRT candidate exists', async () => {
    const root = await fs.mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'v2k-wsub-'),
    );
    try {
      const taskDir = path.join(root, 'T');
      await fs.mkdir(path.join(taskDir, 'source', 'attempt-001'), {
        recursive: true,
      });
      await fs.writeFile(
        path.join(taskDir, 'task.json'),
        JSON.stringify(makeTask()),
      );
      const { port } = await runJob({
        jobId: 'sub-2',
        kind: 'run-stage',
        stage: 'subtitle',
        canonicalUrl: 'https://www.bilibili.com/video/BV1abc?p=1',
        taskRootDir: taskDir,
        attemptDirName: 'attempt-001',
        episodeNumber: 1,
      });
      expect(port.emitted[0]).toMatchObject({
        ok: false,
        error: { code: 'SUBTITLE_NO_TRACKS' },
      });
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('builds package staging without touching existing package/', async () => {
    const root = await fs.mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'v2k-wpkg-'),
    );
    try {
      const taskDir = path.join(root, 'T');
      await fs.mkdir(path.join(taskDir, 'source', 'attempt-001'), {
        recursive: true,
      });
      await fs.mkdir(path.join(taskDir, 'package'), { recursive: true });
      await fs.writeFile(path.join(taskDir, 'package', 'old.txt'), 'old');
      await fs.writeFile(
        path.join(taskDir, 'source', 'attempt-001', 'zh.human.srt'),
        SRT,
      );
      const task = makeTask();
      task.subtitle = {
        path: 'source/attempt-001/zh.human.srt',
        language: 'zh',
        subtitleType: 'human',
        cueCount: 2,
        coveredSeconds: 6,
      };
      await fs.writeFile(path.join(taskDir, 'task.json'), JSON.stringify(task));
      const { port, exits } = await runJob({
        jobId: 'pkg-1',
        kind: 'run-stage',
        stage: 'package',
        canonicalUrl: 'https://www.bilibili.com/video/BV1abc?p=1',
        taskRootDir: taskDir,
        attemptDirName: 'attempt-001',
        episodeNumber: 1,
      });
      expect(exits).toEqual([0]);
      const event = port.emitted[0] as {
        ok?: boolean;
        outcome?: {
          stage?: string;
          package?: {
            evidenceSha256: string;
            files: unknown[];
            stagingDir: string;
          };
        };
      };
      expect(event.ok).toBe(true);
      expect(event.outcome?.stage).toBe('package');
      expect(event.outcome?.package?.evidenceSha256).toMatch(/^[0-9a-f]{64}$/);
      const files = event.outcome!.package!.files as { fileName: string }[];
      expect(files).toHaveLength(21);
      expect(files.map((file) => file.fileName).sort()).toEqual(
        expect.arrayContaining([
          'README.md',
          'SKILL.md',
          'checklist.md',
          'evidence.json',
          'instructions.md',
          'output-template.md',
          'references/knowledge-compilation.md',
          'scripts/subtitle_scan.py',
          'source.json',
        ]),
      );
      expect(
        await fs.readFile(path.join(taskDir, 'package', 'old.txt'), 'utf8'),
      ).toBe('old');
      expect(
        await fs.readFile(
          path.join(event.outcome!.package!.stagingDir, 'evidence.json'),
          'utf8',
        ),
      ).toContain('T01-000001');
      expect(
        JSON.parse(
          await fs.readFile(
            path.join(event.outcome!.package!.stagingDir, 'source.json'),
            'utf8',
          ),
        ),
      ).toMatchObject({ rulesVersion: '1.2.0' });
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('returns SUBTITLE_INVALID_FORMAT for a malformed SRT and exits once', async () => {
    const root = await fs.mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'v2k-wsub-'),
    );
    try {
      const taskDir = path.join(root, 'T');
      await fs.mkdir(path.join(taskDir, 'source', 'attempt-001'), {
        recursive: true,
      });
      await fs.writeFile(
        path.join(taskDir, 'source', 'attempt-001', 'zh.human.srt'),
        '1\n00:00:00,000 -> 00:00:03,000\nbad\n',
      );
      await fs.writeFile(
        path.join(taskDir, 'task.json'),
        JSON.stringify(makeTask()),
      );
      const { port, exits } = await runJob({
        jobId: 'sub-bad',
        kind: 'run-stage',
        stage: 'subtitle',
        canonicalUrl: 'https://www.bilibili.com/video/BV1abc?p=1',
        taskRootDir: taskDir,
        attemptDirName: 'attempt-001',
        episodeNumber: 1,
      });
      expect(exits).toEqual([0]);
      expect(port.emitted).toHaveLength(1);
      expect(port.emitted[0]).toMatchObject({
        ok: false,
        error: { code: 'SUBTITLE_INVALID_FORMAT' },
      });
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('maps unreadable task.json to a stable error without crashing', async () => {
    const root = await fs.mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'v2k-wsub-'),
    );
    try {
      const taskDir = path.join(root, 'T');
      await fs.mkdir(path.join(taskDir, 'source', 'attempt-001'), {
        recursive: true,
      });
      await fs.writeFile(path.join(taskDir, 'task.json'), 'not-json');
      const { port, exits } = await runJob({
        jobId: 'sub-corrupt',
        kind: 'run-stage',
        stage: 'subtitle',
        canonicalUrl: 'https://www.bilibili.com/video/BV1abc?p=1',
        taskRootDir: taskDir,
        attemptDirName: 'attempt-001',
        episodeNumber: 1,
      });
      expect(exits).toEqual([0]);
      expect(port.emitted).toHaveLength(1);
      expect(port.emitted[0]).toMatchObject({
        ok: false,
        error: { code: 'SUBTITLE_UNREADABLE' },
      });
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});
