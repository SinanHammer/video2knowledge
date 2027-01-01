import {
  createDirectTask,
  probePartsSingleEvent,
} from '../helpers/direct-create.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SettingsStore } from '../../src/pipeline/settings-store.js';
import { TaskStore } from '../../src/pipeline/task-store.js';
import { TaskOrchestration } from '../../src/main/task-orchestration.js';
import {
  getDownloadError,
  type Bili23JobRequest,
  type Bili23WorkerEvent,
} from '../../src/shared/download-contracts.js';
import { getEvidenceError } from '../../src/shared/evidence-contracts.js';
import {
  parseSrt,
  buildEvidence,
} from '../../src/pipeline/subtitle-processor.js';
import {
  buildPackage,
  computeEvidenceFingerprint,
} from '../../src/pipeline/evidence-package.js';
import type { TaskRecord } from '../../src/shared/task-schema.js';

let directory: string;
let taskRoot: string;
let tasks: TaskStore;

import { createHash } from 'node:crypto';
function sha256Of(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

const SRT_A =
  '1\n00:00:00,000 --> 00:00:03,000\n第一条中文\n\n2\n00:00:04,000 --> 00:00:06,000\n第二条中文\n';
const SRT_B =
  '1\n00:00:00,000 --> 00:00:03,000\n第一条中文已改名\n\n2\n00:00:04,000 --> 00:00:06,000\n第二条中文\n';

function stageOf(task: TaskRecord, name: string) {
  const stage = task.stages.find((entry) => entry.name === name);
  if (!stage) throw new Error(`missing stage ${name}`);
  return stage;
}

function environmentDone(): Bili23WorkerEvent {
  return {
    jobId: 'job',
    kind: 'done',
    ok: true,
    outcome: {
      kind: 'run-stage',
      stage: 'environment',
      message: 'bili23 3.0.0',
      metadata: null,
      artifacts: [],
    },
  };
}

function linkDone(title = '测试视频'): Bili23WorkerEvent {
  return {
    jobId: 'job',
    kind: 'done',
    ok: true,
    outcome: {
      kind: 'run-stage',
      stage: 'link',
      message: null,
      metadata: {
        title,
        videoTitle: title,
        uploader: 'UP主',
        durationSeconds: 120,
        bvid: 'BV12345678901',
        episodeNumber: 1,
      },
      artifacts: [],
    },
  };
}

async function materialFiles(
  taskDir: string,
  attemptDirName: string,
  hasSubtitle: boolean,
): Promise<{
  artifacts: Array<{
    fileName: string;
    kind: 'video' | 'subtitle' | 'metadata';
    sizeBytes: number;
    sha256: string;
  }>;
}> {
  const dir = path.join(taskDir, 'source', attemptDirName);
  await fs.mkdir(dir, { recursive: true });
  const entries = [
    { fileName: 'video.mp4', kind: 'video' as const, content: 'VIDEO-BYTES' },
    ...(hasSubtitle
      ? [
          {
            fileName: 'zh.human.srt',
            kind: 'subtitle' as const,
            content: SRT_A,
          },
        ]
      : []),
  ];
  const artifacts = [];
  for (const entry of entries) {
    const target = path.join(dir, entry.fileName);
    const existing = await fs
      .readFile(target)
      .then((data) => data.toString('utf8'))
      .catch(() => null);
    if (existing !== entry.content) {
      await fs.writeFile(target, entry.content);
    }
    const data = await fs.readFile(target);
    artifacts.push({
      fileName: entry.fileName,
      kind: entry.kind,
      sizeBytes: data.length,
      sha256: sha256Of(data),
    });
  }
  return { artifacts };
}

async function materialDone(
  taskDir?: string,
  attemptDirName?: string,
  hasSubtitle = false,
): Promise<Bili23WorkerEvent> {
  const artifacts =
    taskDir && attemptDirName
      ? (await materialFiles(taskDir, attemptDirName, hasSubtitle)).artifacts
      : hasSubtitle
        ? [
            {
              fileName: 'video.mp4',
              kind: 'video' as const,
              sizeBytes: 10,
              sha256: 'a'.repeat(64),
            },
            {
              fileName: 'zh.human.srt',
              kind: 'subtitle' as const,
              sizeBytes: SRT_A.length,
              sha256: 'b'.repeat(64),
            },
          ]
        : [
            {
              fileName: 'video.mp4',
              kind: 'video' as const,
              sizeBytes: 10,
              sha256: 'a'.repeat(64),
            },
          ];
  return {
    jobId: 'job',
    kind: 'done',
    ok: true,
    outcome: {
      kind: 'run-stage',
      stage: 'material',
      message: null,
      metadata: null,
      artifacts,
    },
  };
}

function subtitleDone(
  srt: string,
  relativePath = 'zh.human.srt',
): Bili23WorkerEvent {
  return {
    jobId: 'job',
    kind: 'done',
    ok: true,
    outcome: {
      kind: 'run-stage',
      stage: 'subtitle',
      message: null,
      metadata: null,
      artifacts: [],
      subtitle: {
        path: `source/attempt-001/${relativePath}`,
        relativePath,
        language: 'zh',
        subtitleType: 'human',
        cueCount: 2,
        coveredSeconds: 6,
        sha256: sha256Of(srt),
        sizeBytes: Buffer.byteLength(srt, 'utf8'),
      },
    },
  };
}

function failure(code: string): Bili23WorkerEvent {
  const error = getDownloadError(code) ??
    getEvidenceError(code) ?? {
      code,
      needsUser: false,
      message: code,
      retryAction: '重试。',
    };
  return { jobId: 'job', kind: 'done', ok: false, error, artifacts: [] };
}

async function buildPackageOutcome(
  task: TaskRecord,
  srt: string,
  dir: string,
  subtitlePath?: string,
  request?: Bili23JobRequest,
): Promise<Bili23WorkerEvent> {
  const chosen =
    subtitlePath ?? task.subtitle.path ?? 'source/attempt-001/zh.human.srt';
  const data = await fs.readFile(path.join(dir, chosen));
  const parsed = parseSrt(
    data.toString('utf8'),
    task.source.episodeNumber,
    'human',
  );
  if (!parsed.ok) return failure('SUBTITLE_INVALID_FORMAT');
  const chunks = buildEvidence(parsed.value.cues);
  const relative = path.relative(
    path.join(dir, 'source', 'attempt-001'),
    path.join(dir, chosen),
  );
  const selection = {
    candidate: {
      relativePath: relative.split(path.sep).join('/'),
      fileName: path.basename(chosen),
      registered: true,
      language: task.subtitle.language,
      subtitleType: 'human' as const,
      sha256: 'd'.repeat(64),
      sizeBytes: data.length,
    },
    path: path.join(dir, chosen),
  };
  const evidenceSha256 = computeEvidenceFingerprint({
    task,
    selection,
    cues: parsed.value.cues,
    chunks,
  });
  const stagingDir = path.join(dir, 'package-next-4242');
  const stagedGeneratedAt =
    request?.kind === 'run-stage' && request.stage === 'package'
      ? (request.packageGeneratedAt ?? new Date().toISOString())
      : new Date().toISOString();
  const built = await buildPackage({
    taskDir: dir,
    stagingDir,
    task,
    selection,
    cues: parsed.value.cues,
    chunks,
    evidenceSha256,
    packageRevision: task.package.revision + 1,
    generatedAt: stagedGeneratedAt ?? new Date().toISOString(),
  });
  if (!built.ok) return failure(built.error.code);
  return {
    jobId: 'job',
    kind: 'done',
    ok: true,
    outcome: {
      kind: 'run-stage',
      stage: 'package',
      message: null,
      metadata: null,
      artifacts: [],
      package: {
        stagingDir,
        evidenceSha256,
        revision: task.package.revision + 1,
        generatedAt: stagedGeneratedAt,
        files: built.value.files,
      },
    },
  };
}

beforeEach(async () => {
  directory = await fs.mkdtemp(
    path.join(process.env.TEMP ?? '/tmp', 'v2k-pkgflow-'),
  );
  taskRoot = path.join(directory, 'tasks');
  const settings = new SettingsStore(path.join(directory, 'settings.json'));
  await settings.saveTaskRoot(taskRoot);
  tasks = new TaskStore(taskRoot);
});

afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true });
});

describe('subtitle and package orchestration flow', () => {
  it('runs the five-stage chain and commits first package without a version notice', async () => {
    const requests: Bili23JobRequest[] = [];
    const orchestration = new TaskOrchestration({
      taskStore: tasks,
      runJob: async (request) => {
        requests.push(request);
        if (request.kind !== 'run-stage') {
          return (
            probePartsSingleEvent(request) ?? failure('STAGE_NOT_AVAILABLE')
          );
        }
        const taskId = request.jobId.split(':')[0]!;
        const taskDir = request.taskRootDir;
        if (request.stage === 'environment') return environmentDone();
        if (request.stage === 'link') return linkDone();
        if (request.stage === 'material') {
          await fs.mkdir(path.join(taskDir, 'source', request.attemptDirName), {
            recursive: true,
          });
          await fs.writeFile(
            path.join(
              taskDir,
              'source',
              request.attemptDirName,
              'zh.human.srt',
            ),
            SRT_A,
          );
          return materialDone(
            request.taskRootDir,
            request.attemptDirName,
            true,
          );
        }
        if (request.stage === 'subtitle') return subtitleDone(SRT_A);
        const current = (await tasks.getTask(taskId))!;
        const result = await buildPackageOutcome(
          current,
          SRT_A,
          request.taskRootDir,
          undefined,
          request,
        );
        return result;
      },
    });
    const created = await createDirectTask(orchestration, 'BV12345678901');
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await orchestration.settle();
    const stored = (await tasks.getTask(created.task.id))!;
    expect(
      requests
        .filter((r) => r.kind === 'run-stage')
        .map((r) => (r.kind === 'run-stage' ? r.stage : r.kind)),
    ).toEqual(['environment', 'link', 'material', 'subtitle', 'package']);
    expect(stageOf(stored, 'package')).toMatchObject({
      status: 'succeeded',
      code: null,
    });
    expect(stageOf(stored, 'manual').status).toBe('needs_user');
    expect(stageOf(stored, 'manual').code).toBeNull();
    expect(stored.result.status).toBe('awaiting_result');
    expect(stored.package.revision).toBe(1);
    expect(stored.package.evidenceSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.paths.package).toBe('package');
    const taskDir = path.join(taskRoot, created.task.id);
    const entries = await fs.readdir(path.join(taskDir, 'package'));
    expect(entries.sort()).toEqual([
      'README.md',
      'SKILL.md',
      'checklist.md',
      'evidence',
      'evidence.json',
      'instructions.md',
      'output-template.md',
      'references',
      'scripts',
      'source.json',
    ]);
  });

  it('keeps revision, generatedAt, final note and result unchanged on same fingerprint', async () => {
    const orchestration = new TaskOrchestration({
      taskStore: tasks,
      runJob: async (request) => {
        if (request.kind !== 'run-stage') {
          return (
            probePartsSingleEvent(request) ?? failure('STAGE_NOT_AVAILABLE')
          );
        }
        const taskId = request.jobId.split(':')[0]!;
        const taskDir = request.taskRootDir;
        if (request.stage === 'environment') return environmentDone();
        if (request.stage === 'link') return linkDone();
        if (request.stage === 'material') {
          await fs.mkdir(path.join(taskDir, 'source', request.attemptDirName), {
            recursive: true,
          });
          await fs.writeFile(
            path.join(
              taskDir,
              'source',
              request.attemptDirName,
              'zh.human.srt',
            ),
            SRT_A,
          );
          return materialDone(
            request.taskRootDir,
            request.attemptDirName,
            true,
          );
        }
        if (request.stage === 'subtitle') return subtitleDone(SRT_A);
        const current = (await tasks.getTask(taskId))!;
        return buildPackageOutcome(current, SRT_A, taskDir, undefined, request);
      },
    });

    // Seed a real first package so the idempotency test can start from a committed package.
    const seed = await createDirectTask(orchestration, 'BV12345678901');
    if (!seed.ok) return;
    await orchestration.settle();

    const taskDir = path.join(taskRoot, seed.task.id);
    await fs.mkdir(path.join(taskDir, 'notes'), { recursive: true });
    await fs.writeFile(path.join(taskDir, 'notes', 'final.md'), '最终笔记');
    const before = (await tasks.getTask(seed.task.id))!;
    before.paths.finalNote = 'notes/final.md';
    before.result = {
      status: 'validated',
      userResultPath: 'notes/final.md',
      validation: { ok: true },
    };
    before.package.generatedAt = '2026-12-24T01:02:03.000Z';
    await tasks.updateTask(before);

    const regenerated = await orchestration.retryStage(seed.task.id, 'package');
    expect(regenerated.ok).toBe(true);
    await orchestration.settle();
    const after = (await tasks.getTask(seed.task.id))!;
    expect(after.package.revision).toBe(before.package.revision);
    expect(after.package.generatedAt).toBe(before.package.generatedAt);
    expect(after.package.evidenceSha256).toBe(before.package.evidenceSha256);
    expect(after.paths.finalNote).toBe('notes/final.md');
    expect(after.result.status).toBe('validated');
    expect(
      await fs.readFile(path.join(taskDir, 'notes', 'final.md'), 'utf8'),
    ).toBe('最终笔记');
    expect(await fs.readdir(taskDir)).not.toContain('package-next-4242');
    expect(stageOf(after, 'package').status).toBe('succeeded');
  });

  it('archives final note and invalidates stale result on changed fingerprint', async () => {
    const orchestration = new TaskOrchestration({
      taskStore: tasks,
      runJob: async (request) => {
        if (request.kind !== 'run-stage') {
          return (
            probePartsSingleEvent(request) ?? failure('STAGE_NOT_AVAILABLE')
          );
        }
        const taskId = request.jobId.split(':')[0]!;
        const taskDir = request.taskRootDir;
        if (request.stage === 'environment') return environmentDone();
        if (request.stage === 'link') return linkDone();
        if (request.stage === 'material') {
          await fs.mkdir(path.join(taskDir, 'source', request.attemptDirName), {
            recursive: true,
          });
          await fs.writeFile(
            path.join(
              taskDir,
              'source',
              request.attemptDirName,
              'zh.human.srt',
            ),
            SRT_A,
          );
          return materialDone(
            request.taskRootDir,
            request.attemptDirName,
            true,
          );
        }
        if (request.stage === 'subtitle') return subtitleDone(SRT_A);
        const current = (await tasks.getTask(taskId))!;
        const srt = current.package.revision === 0 ? SRT_A : SRT_B;
        if (srt === SRT_B) {
          await fs.writeFile(
            path.join(taskDir, 'source', 'attempt-001', 'zh.human.srt'),
            SRT_B,
          );
        }
        return buildPackageOutcome(current, srt, taskDir, undefined, request);
      },
    });
    const created = await createDirectTask(orchestration, 'BV12345678901');
    if (!created.ok) return;
    await orchestration.settle();
    const taskDir = path.join(taskRoot, created.task.id);
    await fs.mkdir(path.join(taskDir, 'notes'), { recursive: true });
    await fs.writeFile(path.join(taskDir, 'notes', 'final.md'), '旧笔记');
    const before = (await tasks.getTask(created.task.id))!;
    before.paths.finalNote = 'notes/final.md';
    before.result = {
      status: 'validated',
      userResultPath: 'notes/final.md',
      validation: { ok: true },
    };
    await tasks.updateTask(before);

    const changed = await orchestration.retryStage(created.task.id, 'package');
    expect(changed.ok).toBe(true);
    await orchestration.settle();
    const after = (await tasks.getTask(created.task.id))!;
    expect(after.package.revision).toBe(before.package.revision + 1);
    expect(after.package.evidenceSha256).not.toBe(
      before.package.evidenceSha256,
    );
    expect(after.paths.finalNote).toBeNull();
    expect(after.result.status).toBe('awaiting_result');
    expect(after.result.userResultPath).toBeNull();
    expect(after.result.validation).toBeNull();
    expect(stageOf(after, 'manual').status).toBe('needs_user');
    expect(stageOf(after, 'manual').code).toBe('EVIDENCE_VERSION_CHANGED');
    expect(stageOf(after, 'result').status).toBe('pending');
    expect(stageOf(after, 'result').code).toBe('EVIDENCE_VERSION_CHANGED');
    await expect(
      fs.access(path.join(taskDir, 'notes', 'final.md')),
    ).rejects.toThrow();
    const archiveDir = path.join(taskDir, 'archive');
    const folders = await fs.readdir(archiveDir);
    expect(folders).toHaveLength(1);
    expect(
      await fs.readFile(path.join(archiveDir, folders[0]!, 'final.md'), 'utf8'),
    ).toBe('旧笔记');
  });

  it('keeps old package and final note when archive fails', async () => {
    const orchestration = new TaskOrchestration({
      taskStore: tasks,
      archiveNote: async () => false,
      runJob: async (request) => {
        if (request.kind !== 'run-stage') {
          return (
            probePartsSingleEvent(request) ?? failure('STAGE_NOT_AVAILABLE')
          );
        }
        const taskId = request.jobId.split(':')[0]!;
        const taskDir = request.taskRootDir;
        if (request.stage === 'environment') return environmentDone();
        if (request.stage === 'link') return linkDone('测试视频-修订');
        if (request.stage === 'material') {
          await fs.mkdir(path.join(taskDir, 'source', request.attemptDirName), {
            recursive: true,
          });
          await fs.writeFile(
            path.join(
              taskDir,
              'source',
              request.attemptDirName,
              'zh.human.srt',
            ),
            SRT_A,
          );
          return materialDone(
            request.taskRootDir,
            request.attemptDirName,
            true,
          );
        }
        if (request.stage === 'subtitle') return subtitleDone(SRT_A);
        const current = (await tasks.getTask(taskId))!;
        if (current.package.revision === 0) {
          return buildPackageOutcome(
            current,
            SRT_A,
            taskDir,
            undefined,
            request,
          );
        }
        await fs.writeFile(
          path.join(taskDir, 'source', 'attempt-001', 'zh.human.srt'),
          SRT_B,
        );
        return buildPackageOutcome(current, SRT_B, taskDir);
      },
    });
    const created = await createDirectTask(orchestration, 'BV12345678901');
    if (!created.ok) return;
    await orchestration.settle();
    const taskDir = path.join(taskRoot, created.task.id);
    const blocker = path.join(taskDir, 'archive', 'blocker');
    await fs.mkdir(blocker, { recursive: true });
    await fs.writeFile(path.join(blocker, 'final.md'), '旧笔记');
    const before = (await tasks.getTask(created.task.id))!;
    before.paths.finalNote = 'archive/blocker/final.md';
    await tasks.updateTask(before);
    const oldEvidence = await fs.readFile(
      path.join(taskDir, 'package', 'evidence.json'),
      'utf8',
    );

    const retried = await orchestration.retryStage(created.task.id, 'package');
    expect(retried.ok).toBe(true);
    await orchestration.settle();
    const after = (await tasks.getTask(created.task.id))!;
    expect(stageOf(after, 'package').status).toBe('failed');
    expect(stageOf(after, 'package').code).toBe('PACKAGE_ARCHIVE_FAILED');
    expect(after.package.revision).toBe(before.package.revision);
    expect(await fs.readFile(path.join(blocker, 'final.md'), 'utf8')).toBe(
      '旧笔记',
    );
    expect(
      await fs.readFile(path.join(taskDir, 'package', 'evidence.json'), 'utf8'),
    ).toBe(oldEvidence);
  });

  it('validates subtitleLanguage whitelist and passes it to the subtitle job', async () => {
    const requests: Bili23JobRequest[] = [];
    const orchestration = new TaskOrchestration({
      taskStore: tasks,
      runJob: async (request) => {
        requests.push(request);
        if (request.kind !== 'run-stage') {
          return (
            probePartsSingleEvent(request) ?? failure('STAGE_NOT_AVAILABLE')
          );
        }
        if (request.stage === 'environment') return environmentDone();
        if (request.stage === 'link') return linkDone();
        if (request.stage === 'material') {
          await fs.mkdir(
            path.join(request.taskRootDir, 'source', request.attemptDirName),
            { recursive: true },
          );
          await fs.writeFile(
            path.join(
              request.taskRootDir,
              'source',
              request.attemptDirName,
              'zh.human.srt',
            ),
            SRT_A,
          );
          return materialDone(
            request.taskRootDir,
            request.attemptDirName,
            false,
          );
        }
        if (request.stage === 'subtitle') {
          return request.subtitleLanguage === 'en'
            ? subtitleDone(SRT_A)
            : failure('SUBTITLE_NO_AVAILABLE');
        }
        return failure('SUBTITLE_NO_AVAILABLE');
      },
    });
    const created = await createDirectTask(orchestration, 'BV12345678901');
    if (!created.ok) return;
    await orchestration.settle();
    expect(
      stageOf((await tasks.getTask(created.task.id))!, 'subtitle').status,
    ).toBe('needs_user');

    const invalid = await orchestration.retryStage(
      created.task.id,
      'subtitle',
      {
        subtitleLanguage: 'fr',
      },
    );
    expect(invalid).toMatchObject({
      ok: false,
      code: 'INVALID_SUBTITLE_LANGUAGE',
    });

    const valid = await orchestration.retryStage(created.task.id, 'subtitle', {
      subtitleLanguage: 'en',
    });
    expect(valid.ok).toBe(true);
    await orchestration.settle();
    const stored = (await tasks.getTask(created.task.id))!;
    expect(stored.subtitlePreferredLanguage).toBe('en');
    const subtitleRequests = requests.filter(
      (r): r is Extract<Bili23JobRequest, { kind: 'run-stage' }> =>
        r.kind === 'run-stage' && r.stage === 'subtitle',
    );
    expect(subtitleRequests.at(-1)?.subtitleLanguage).toBe('en');
  });

  it('treats mismatched outcome.kind/stage as WORKER_CRASHED', async () => {
    const orchestration = new TaskOrchestration({
      taskStore: tasks,
      runJob: async (request) => {
        if (request.kind !== 'run-stage') {
          return (
            probePartsSingleEvent(request) ?? failure('STAGE_NOT_AVAILABLE')
          );
        }
        if (request.stage === 'environment') return environmentDone();
        return environmentDone();
      },
    });
    const created = await createDirectTask(orchestration, 'BV12345678901');
    if (!created.ok) return;
    await orchestration.settle();
    const stored = (await tasks.getTask(created.task.id))!;
    expect(stageOf(stored, 'link').status).toBe('failed');
    expect(stageOf(stored, 'link').code).toBe('WORKER_CRASHED');
    expect(stageOf(stored, 'material').status).toBe('pending');
    expect(stageOf(stored, 'link').message).not.toMatch(/[A-Z]:\\/);
  });

  it('supersedes package artifacts and resets downstream stages on material retry without archiving', async () => {
    const title = '测试视频';
    const orchestration = new TaskOrchestration({
      taskStore: tasks,
      runJob: async (request) => {
        if (request.kind !== 'run-stage') {
          return (
            probePartsSingleEvent(request) ?? failure('STAGE_NOT_AVAILABLE')
          );
        }
        const taskId = request.jobId.split(':')[0]!;
        const taskDir = request.taskRootDir;
        if (request.stage === 'environment') return environmentDone();
        if (request.stage === 'link') return linkDone(title);
        if (request.stage === 'material') {
          const attempt = (await tasks.getTask(taskId))?.stages.find(
            (s) => s.name === 'material',
          )?.attempt;
          if (attempt && attempt > 1) {
            return materialDone(
              request.taskRootDir,
              request.attemptDirName,
              true,
            );
          }
          await fs.mkdir(path.join(taskDir, 'source', request.attemptDirName), {
            recursive: true,
          });
          await fs.writeFile(
            path.join(
              taskDir,
              'source',
              request.attemptDirName,
              'zh.human.srt',
            ),
            SRT_A,
          );
          return materialDone(
            request.taskRootDir,
            request.attemptDirName,
            true,
          );
        }
        if (request.stage === 'subtitle') {
          const attempt = (await tasks.getTask(taskId))?.stages.find(
            (s) => s.name === 'subtitle',
          )?.attempt;
          return attempt && attempt > 1
            ? failure('SUBTITLE_NO_AVAILABLE')
            : subtitleDone(SRT_A);
        }
        const current = (await tasks.getTask(taskId))!;
        return buildPackageOutcome(current, SRT_A, taskDir, undefined, request);
      },
    });
    const created = await createDirectTask(orchestration, 'BV12345678901');
    if (!created.ok) return;
    await orchestration.settle();
    const taskDir = path.join(taskRoot, created.task.id);
    await fs.mkdir(path.join(taskDir, 'notes'), { recursive: true });
    await fs.writeFile(path.join(taskDir, 'notes', 'final.md'), '旧笔记');
    const before = (await tasks.getTask(created.task.id))!;
    before.paths.finalNote = 'notes/final.md';
    stageOf(before, 'material').status = 'needs_user';
    await tasks.updateTask(before);
    expect(
      before.artifacts.filter(
        (a) => a.kind === 'package' && a.lifecycle === 'current',
      ).length,
    ).toBeGreaterThan(0);

    const retried = await orchestration.retryStage(created.task.id, 'material');
    expect(retried.ok).toBe(true);
    await orchestration.settle();
    const after = (await tasks.getTask(created.task.id))!;
    expect(
      after.artifacts.filter(
        (a) => a.kind === 'package' && a.lifecycle === 'current',
      ),
    ).toEqual([]);
    expect(stageOf(after, 'subtitle').status).toBe('needs_user');
    expect(stageOf(after, 'package').status).toBe('pending');
    expect(after.paths.finalNote).toBe('notes/final.md');
    expect(
      await fs.readFile(path.join(taskDir, 'notes', 'final.md'), 'utf8'),
    ).toBe('旧笔记');
  });

  it('dispatches only one job under concurrent retry requests', async () => {
    let pending: ((event: Bili23WorkerEvent) => void) | null = null;
    let dispatched = 0;
    let firstArrived: (() => void) | null = null;
    const arrived = new Promise<void>((resolve) => {
      firstArrived = resolve;
    });
    const orchestration = new TaskOrchestration({
      taskStore: tasks,
      runJob: (request) => {
        const probeParts = probePartsSingleEvent(request);
        if (probeParts) {
          return Promise.resolve(probeParts);
        }
        dispatched += 1;
        if (request.kind === 'run-stage' && request.stage === 'environment') {
          firstArrived?.();
          return new Promise<Bili23WorkerEvent>((resolve) => {
            pending = resolve;
          });
        }
        return Promise.resolve(failure('SUBTITLE_NO_AVAILABLE'));
      },
    });
    const created = await createDirectTask(orchestration, 'BV12345678901');
    if (!created.ok) return;
    await arrived;
    expect(dispatched).toBe(1);

    const second = await orchestration.retryStage(
      created.task.id,
      'environment',
    );
    expect(second).toMatchObject({ ok: false, code: 'STAGE_BUSY' });
    expect(dispatched).toBe(1);
    pending!(environmentDone());
    await orchestration.settle();
  });

  it('returns PACKAGE_WRITE_FAILED with rollback when swap fails', async () => {
    let sabotage = false;
    const orchestration = new TaskOrchestration({
      taskStore: tasks,
      swapPackage: (_taskDir, _packageDir, stagingDir, rename) => {
        if (sabotage && path.basename(stagingDir) === 'package-next-4242') {
          return false;
        }
        rename(stagingDir, _packageDir);
        return true;
      },
      runJob: async (request) => {
        if (request.kind !== 'run-stage') {
          return (
            probePartsSingleEvent(request) ?? failure('STAGE_NOT_AVAILABLE')
          );
        }
        const taskId = request.jobId.split(':')[0]!;
        const taskDir = request.taskRootDir;
        if (request.stage === 'environment') return environmentDone();
        if (request.stage === 'link') return linkDone();
        if (request.stage === 'material') {
          await fs.mkdir(path.join(taskDir, 'source', request.attemptDirName), {
            recursive: true,
          });
          await fs.writeFile(
            path.join(
              taskDir,
              'source',
              request.attemptDirName,
              'zh.human.srt',
            ),
            SRT_A,
          );
          return materialDone(
            request.taskRootDir,
            request.attemptDirName,
            true,
          );
        }
        if (request.stage === 'subtitle') return subtitleDone(SRT_A);
        const current = (await tasks.getTask(taskId))!;
        if (current.package.revision === 0) {
          const staged = await buildPackageOutcome(
            current,
            SRT_A,
            taskDir,
            undefined,
            request,
          );
          sabotage = true;
          return staged;
        }
        return buildPackageOutcome(current, SRT_B, taskDir, undefined, request);
      },
    });
    const created = await createDirectTask(orchestration, 'BV12345678901');
    if (!created.ok) return;
    await orchestration.settle();
    sabotage = false;
    const retried = await orchestration.retryStage(created.task.id, 'package');
    expect(retried.ok).toBe(true);
    await orchestration.settle();
    const after = (await tasks.getTask(created.task.id))!;
    expect(stageOf(after, 'package').status).toBe('failed');
    expect(stageOf(after, 'package').code).toBe('PACKAGE_WRITE_FAILED');
    expect(after.package.revision).toBe(0);
    await expect(
      fs.readFile(
        path.join(taskRoot, created.task.id, 'package', 'evidence.json'),
        'utf8',
      ),
    ).rejects.toThrow();
    expect(
      (await fs.readdir(path.join(taskRoot, created.task.id))).some((entry) =>
        entry.startsWith('package-old-'),
      ),
    ).toBe(false);
  });

  it('reuses the current source attempt directory on subtitle and package retries', async () => {
    const attempts: string[] = [];
    let subtitleRuns = 0;
    const orchestration = new TaskOrchestration({
      taskStore: tasks,
      runJob: async (request) => {
        if (request.kind !== 'run-stage') {
          return (
            probePartsSingleEvent(request) ?? failure('STAGE_NOT_AVAILABLE')
          );
        }
        const taskId = request.jobId.split(':')[0]!;
        const taskDir = request.taskRootDir;
        if (request.stage === 'environment') return environmentDone();
        if (request.stage === 'link') return linkDone();
        if (request.stage === 'material') {
          await fs.mkdir(path.join(taskDir, 'source', request.attemptDirName), {
            recursive: true,
          });
          await fs.writeFile(
            path.join(
              taskDir,
              'source',
              request.attemptDirName,
              'en.human.srt',
            ),
            SRT_A,
          );
          return materialDone(
            request.taskRootDir,
            request.attemptDirName,
            true,
          );
        }
        attempts.push(`${request.stage}:${request.attemptDirName}`);
        if (request.stage === 'subtitle') {
          subtitleRuns += 1;
          if (subtitleRuns === 1) return failure('SUBTITLE_NO_AVAILABLE');
          return subtitleDone(SRT_A, 'en.human.srt');
        }
        return buildPackageOutcome(
          (await tasks.getTask(taskId))!,
          SRT_A,
          taskDir,
          'source/attempt-001/en.human.srt',
          request,
        );
      },
    });
    const created = await createDirectTask(orchestration, 'BV12345678901');
    if (!created.ok) return;
    await orchestration.settle();
    const current = (await tasks.getTask(created.task.id))!;
    expect(stageOf(current, 'subtitle').status).toBe('needs_user');
    const retriedLanguage = await orchestration.retryStage(
      created.task.id,
      'subtitle',
      { subtitleLanguage: 'en' },
    );
    expect(retriedLanguage.ok).toBe(true);
    await orchestration.settle();
    const retriedPackage = await orchestration.retryStage(
      created.task.id,
      'package',
    );
    expect(retriedPackage.ok).toBe(true);
    await orchestration.settle();
    expect(attempts).toEqual([
      'subtitle:attempt-001',
      'subtitle:attempt-001',
      'package:attempt-001',
      'package:attempt-001',
    ]);
    const stored = (await tasks.getTask(created.task.id))!;
    const currentSubtitleArtifacts = stored.artifacts.filter(
      (entry) => entry.kind === 'subtitle' && entry.lifecycle === 'current',
    );
    expect(
      new Set(currentSubtitleArtifacts.map((entry) => entry.path)).size,
    ).toBe(currentSubtitleArtifacts.length);
    expect(stageOf(stored, 'package').status).toBe('succeeded');
  });

  it('detects tampered package contents on same-fingerprint regeneration', async () => {
    const orchestration = new TaskOrchestration({
      taskStore: tasks,
      runJob: async (request) => {
        if (request.kind !== 'run-stage') {
          return (
            probePartsSingleEvent(request) ?? failure('STAGE_NOT_AVAILABLE')
          );
        }
        const taskId = request.jobId.split(':')[0]!;
        const taskDir = request.taskRootDir;
        if (request.stage === 'environment') return environmentDone();
        if (request.stage === 'link') return linkDone();
        if (request.stage === 'material') {
          await fs.mkdir(path.join(taskDir, 'source', request.attemptDirName), {
            recursive: true,
          });
          await fs.writeFile(
            path.join(
              taskDir,
              'source',
              request.attemptDirName,
              'zh.human.srt',
            ),
            SRT_A,
          );
          return materialDone(
            request.taskRootDir,
            request.attemptDirName,
            true,
          );
        }
        if (request.stage === 'subtitle') return subtitleDone(SRT_A);
        return buildPackageOutcome(
          (await tasks.getTask(taskId))!,
          SRT_A,
          taskDir,
          undefined,
          request,
        );
      },
    });
    const created = await createDirectTask(orchestration, 'BV12345678901');
    if (!created.ok) return;
    await orchestration.settle();
    const taskDir = path.join(taskRoot, created.task.id);
    await fs.writeFile(
      path.join(taskDir, 'package', 'README.md'),
      'tampered\n',
    );
    const regenerated = await orchestration.retryStage(
      created.task.id,
      'package',
    );
    expect(regenerated.ok).toBe(true);
    await orchestration.settle();
    const after = (await tasks.getTask(created.task.id))!;
    expect(after.package.revision).toBe(1);
    expect(
      await fs.readFile(path.join(taskDir, 'package', 'README.md'), 'utf8'),
    ).not.toBe('tampered\n');
  });

  it('rejects malformed package outcome payload as WORKER_CRASHED', async () => {
    const orchestration = new TaskOrchestration({
      taskStore: tasks,
      runJob: async (request) => {
        if (request.kind !== 'run-stage') {
          return (
            probePartsSingleEvent(request) ?? failure('STAGE_NOT_AVAILABLE')
          );
        }
        const taskDir = request.taskRootDir;
        if (request.stage === 'environment') return environmentDone();
        if (request.stage === 'link') return linkDone();
        if (request.stage === 'material') {
          await fs.mkdir(path.join(taskDir, 'source', request.attemptDirName), {
            recursive: true,
          });
          return materialDone(
            request.taskRootDir,
            request.attemptDirName,
            true,
          );
        }
        if (request.stage === 'subtitle') return subtitleDone(SRT_A);
        return {
          jobId: 'job',
          kind: 'done',
          ok: true,
          outcome: {
            kind: 'run-stage',
            stage: 'package',
            message: null,
            metadata: null,
            artifacts: [],
          },
        } as unknown as Bili23WorkerEvent;
      },
    });
    const created = await createDirectTask(orchestration, 'BV12345678901');
    if (!created.ok) return;
    await orchestration.settle();
    const stored = (await tasks.getTask(created.task.id))!;
    expect(stageOf(stored, 'package')).toMatchObject({
      status: 'failed',
      code: 'WORKER_CRASHED',
    });
    expect(stored.paths.package).toBeNull();
  });
});
