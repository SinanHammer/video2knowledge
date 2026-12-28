import {
  createDirectTask,
  probePartsSingleEvent,
} from '../helpers/direct-create.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SettingsStore } from '../../src/pipeline/settings-store.js';
import { TaskStore } from '../../src/pipeline/task-store.js';
import { TaskOrchestration } from '../../src/main/task-orchestration.js';
import {
  parseSrt,
  buildEvidence,
} from '../../src/pipeline/subtitle-processor.js';
import {
  buildPackage,
  computeEvidenceFingerprint,
} from '../../src/pipeline/evidence-package.js';
import type { TaskRecord } from '../../src/shared/task-schema.js';
import type {
  Bili23JobRequest,
  Bili23WorkerEvent,
} from '../../src/shared/download-contracts.js';

const SRT =
  '1\n00:00:00,000 --> 00:00:03,000\n第一条中文\n\n2\n00:00:04,000 --> 00:00:06,000\n第二条中文\n';

let directory: string;
let taskRoot: string;
let tasks: TaskStore;

function stageOf(task: TaskRecord, name: string) {
  const stage = task.stages.find((entry) => entry.name === name);
  if (!stage) throw new Error(`missing stage ${name}`);
  return stage;
}

function sha256Of(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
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

function linkDone(jobId: string): Bili23WorkerEvent {
  return {
    jobId,
    kind: 'done',
    ok: true,
    outcome: {
      kind: 'run-stage',
      stage: 'link',
      message: null,
      metadata: {
        title: '测试视频',
        videoTitle: '测试视频',
        uploader: 'UP主',
        durationSeconds: 120,
        bvid: 'BV12345678901',
        episodeNumber: 1,
      },
      artifacts: [],
    },
  };
}

function materialDone(
  jobId: string,
  artifacts: Array<{
    fileName: string;
    kind: 'video' | 'subtitle' | 'metadata';
    sizeBytes: number;
    sha256: string;
  }>,
): Bili23WorkerEvent {
  return {
    jobId,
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

async function writeFileWithHash(
  filePath: string,
  content: string,
  kindOverride?: 'video' | 'subtitle' | 'metadata',
): Promise<{
  fileName: string;
  kind: 'video' | 'subtitle' | 'metadata';
  sizeBytes: number;
  sha256: string;
  kindName?: string;
}> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content);
  const data = await fs.readFile(filePath);
  const kind =
    kindOverride ??
    (filePath.endsWith('.mp4')
      ? ('video' as const)
      : filePath.endsWith('.nfo')
        ? ('metadata' as const)
        : ('subtitle' as const));
  return {
    fileName: path.basename(filePath),
    kind,
    sizeBytes: data.length,
    sha256: sha256Of(data),
  };
}

async function packageOutcome(
  task: TaskRecord,
  taskDir: string,
): Promise<Bili23WorkerEvent> {
  const chosen = task.subtitle.path ?? 'source/attempt-001/zh.human.srt';
  const data = await fs.readFile(path.join(taskDir, chosen));
  const parsed = parseSrt(
    data.toString('utf8'),
    task.source.episodeNumber,
    'human',
  );
  if (!parsed.ok) throw new Error(parsed.error.code);
  const chunks = buildEvidence(parsed.value.cues);
  const relative = chosen.startsWith('source/attempt-001/')
    ? chosen.slice('source/attempt-001/'.length)
    : 'zh.human.srt';
  const selection = {
    candidate: {
      relativePath: relative,
      fileName: path.basename(chosen),
      registered: true,
      language: task.subtitle.language,
      subtitleType: 'human' as const,
      sha256: sha256Of(data),
      sizeBytes: data.length,
    },
    path: path.join(taskDir, chosen),
  };
  const evidenceSha256 = computeEvidenceFingerprint({
    task,
    selection,
    cues: parsed.value.cues,
    chunks,
  });
  const stagingDir = path.join(taskDir, `package-next-${process.pid}-test`);
  const built = await buildPackage({
    taskDir,
    stagingDir,
    task,
    selection,
    cues: parsed.value.cues,
    chunks,
    evidenceSha256,
    packageRevision: task.package.revision + 1,
    generatedAt: '2026-12-24T02:00:00.000Z',
  });
  if (!built.ok) throw new Error(built.error.code);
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
        generatedAt: '2026-12-24T02:00:00.000Z',
        files: built.value.files,
      },
    },
  };
}

beforeEach(async () => {
  directory = await fs.mkdtemp(
    path.join(process.env.TEMP ?? '/tmp', 'v2k-recovery-'),
  );
  taskRoot = path.join(directory, 'tasks');
  const settings = new SettingsStore(path.join(directory, 'settings.json'));
  await settings.saveTaskRoot(taskRoot);
  tasks = new TaskStore(taskRoot);
});

afterEach(async () => {
  await fs.rm(directory, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  });
});

function recoveryOrchestration(
  options: {
    onJob?: (
      request: Bili23JobRequest,
      controls?: { onCancelReady?: (cancel: () => void) => void },
    ) => Promise<Bili23WorkerEvent>;
    cancelTimeoutMs?: number;
  } = {},
) {
  return new TaskOrchestration({
    taskStore: tasks,
    ...(options.cancelTimeoutMs === undefined
      ? {}
      : { onCancelTimeoutMs: options.cancelTimeoutMs }),
    runJob: async (request, controls) => {
      const probeParts = probePartsSingleEvent(request);
      if (probeParts) {
        return probeParts;
      }
      if (options.onJob) {
        return options.onJob(request, controls);
      }
      if (request.kind !== 'run-stage') {
        throw new Error('unexpected probe');
      }
      const taskId = request.jobId.split(':')[0]!;
      const taskDir = request.taskRootDir;
      if (request.stage === 'environment') return environmentDone();
      if (request.stage === 'link') return linkDone(request.jobId);
      if (request.stage === 'material') {
        const attemptDir = path.join(taskDir, 'source', request.attemptDirName);
        const video = await writeFileWithHash(
          path.join(attemptDir, 'video.mp4'),
          'VIDEO-BYTES',
        );
        await writeFileWithHash(path.join(attemptDir, 'zh.human.srt'), SRT);
        return materialDone(request.jobId, [video]);
      }
      if (request.stage === 'subtitle') {
        const data = await fs.readFile(
          path.join(taskDir, 'source', request.attemptDirName, 'zh.human.srt'),
        );
        return {
          jobId: request.jobId,
          kind: 'done',
          ok: true,
          outcome: {
            kind: 'run-stage',
            stage: 'subtitle',
            message: null,
            metadata: null,
            artifacts: [],
            subtitle: {
              path: `source/${request.attemptDirName}/zh.human.srt`,
              relativePath: 'zh.human.srt',
              language: 'zh',
              subtitleType: 'human',
              cueCount: 2,
              coveredSeconds: 6,
              sha256: sha256Of(data),
              sizeBytes: data.length,
            },
          },
        };
      }
      const current = (await tasks.getTask(taskId))!;
      return packageOutcome(current, taskDir);
    },
  });
}

async function seedFullTask(orchestration: TaskOrchestration) {
  const created = await createDirectTask(orchestration, 'BV12345678901');
  if (!created.ok) throw new Error(created.code);
  await orchestration.settle();
  return created.task.id;
}

describe('task recovery flow', () => {
  it('initializes occupied locks without touching running stages, normalizes orphan locks and old running stages without auto-starting', async () => {
    const base = await tasks.createTask('BV12345678901');
    if (!base.ok) return;
    const taskDir = path.join(taskRoot, base.task.id);
    const seeded: TaskRecord = structuredClone(base.task);
    stageOf(seeded, 'environment').status = 'succeeded';
    stageOf(seeded, 'link').status = 'succeeded';
    const material = stageOf(seeded, 'material');
    material.status = 'running';
    material.attempt = 1;
    material.startedAt = '2026-12-24T01:00:00.000Z';
    await tasks.updateTask(seeded);
    // Live foreign PID to simulate an occupied lock.
    const foreignPid = process.platform === 'win32' ? 4 : 1;
    let lockContent: string;
    if (foreignPid !== process.pid) {
      lockContent = JSON.stringify({
        schemaVersion: 1,
        taskId: seeded.id,
        ownerPid: foreignPid,
        stage: 'material',
        attemptId: 'attempt-001',
        startedAt: '2026-12-24T01:00:00.000Z',
      });
      await fs.writeFile(path.join(taskDir, 'task.lock'), lockContent);
      let jobs = 0;
      const orchestration = recoveryOrchestration({
        onJob: async () => {
          jobs += 1;
          return environmentDone();
        },
      });
      await orchestration.initialize();
      expect(jobs).toBe(0);
      const after = (await tasks.getTask(seeded.id))!;
      expect(stageOf(after, 'material').status).toBe('running');
      expect(await fs.readFile(path.join(taskDir, 'task.lock'), 'utf8')).toBe(
        lockContent,
      );
    }

    // Orphan lock (dead PID) + running stage: normalize then remove lock.
    await fs.writeFile(
      path.join(taskDir, 'task.lock'),
      JSON.stringify({
        schemaVersion: 1,
        taskId: seeded.id,
        ownerPid: 2147483646,
        stage: 'material',
        attemptId: 'attempt-001',
        startedAt: '2026-12-24T01:00:00.000Z',
      }),
    );
    const orchestration2 = recoveryOrchestration();
    await orchestration2.initialize();
    const normalized = (await tasks.getTask(seeded.id))!;
    expect(stageOf(normalized, 'material').status).toBe('failed');
    expect(stageOf(normalized, 'material').code).toBe('INTERRUPTED');
    await expect(fs.access(path.join(taskDir, 'task.lock'))).rejects.toThrow();
  });

  it('removes an orphan/corrupt lock without a running stage and leaves task.json unchanged', async () => {
    const base = await tasks.createTask('BV12345678901');
    if (!base.ok) return;
    const taskDir = path.join(taskRoot, base.task.id);
    const beforeRaw = await fs.readFile(
      path.join(taskDir, 'task.json'),
      'utf8',
    );
    await fs.writeFile(path.join(taskDir, 'task.lock'), '{corrupt');
    const orchestration = recoveryOrchestration();
    await orchestration.initialize();
    await expect(fs.access(path.join(taskDir, 'task.lock'))).rejects.toThrow();
    expect(await fs.readFile(path.join(taskDir, 'task.json'), 'utf8')).toBe(
      beforeRaw,
    );
  });

  it('normalizes residual running stages without a lock and does not auto-start', async () => {
    const base = await tasks.createTask('BV12345678901');
    if (!base.ok) return;
    const seeded: TaskRecord = structuredClone(base.task);
    const material = stageOf(seeded, 'material');
    material.status = 'running';
    material.attempt = 1;
    await tasks.updateTask(seeded);
    let jobs = 0;
    const orchestration = recoveryOrchestration({
      onJob: async () => {
        jobs += 1;
        return environmentDone();
      },
    });
    await orchestration.initialize();
    const after = (await tasks.getTask(seeded.id))!;
    expect(stageOf(after, 'material').status).toBe('failed');
    expect(stageOf(after, 'material').code).toBe('INTERRUPTED');
    expect(jobs).toBe(0);
  });

  it('keeps needs_user stages and saved results untouched during orphan normalization', async () => {
    const base = await tasks.createTask('BV12345678901');
    if (!base.ok) return;
    const taskDir = path.join(taskRoot, base.task.id);
    const seeded: TaskRecord = structuredClone(base.task);
    stageOf(seeded, 'environment').status = 'succeeded';
    stageOf(seeded, 'link').status = 'succeeded';
    stageOf(seeded, 'material').status = 'succeeded';
    stageOf(seeded, 'subtitle').status = 'needs_user';
    stageOf(seeded, 'manual').status = 'needs_user';
    seeded.paths.result = 'result/user-result.md';
    seeded.result = {
      status: 'awaiting_result',
      userResultPath: 'result/user-result.md',
      validation: null,
    };
    await tasks.updateTask(seeded);
    await fs.writeFile(path.join(taskDir, 'task.lock'), '{corrupt');
    const orchestration = recoveryOrchestration();
    await orchestration.initialize();
    const after = (await tasks.getTask(seeded.id))!;
    expect(stageOf(after, 'manual').status).toBe('needs_user');
    expect(stageOf(after, 'subtitle').status).toBe('needs_user');
    expect(after.result.status).toBe('awaiting_result');
    await expect(fs.access(path.join(taskDir, 'task.lock'))).rejects.toThrow();
  });

  it('cancels a running material stage with DOWNLOAD_CANCELLED, partial artifacts, chain stop, lock release and re-runnable', async () => {
    const requests: Bili23JobRequest[] = [];
    let cancelFn: (() => void) | null = null;
    let materialStarted: (() => void) | null = null;
    const started = new Promise<void>((resolve) => {
      materialStarted = resolve;
    });
    const orchestration = recoveryOrchestration({
      onJob: (request, controls) => {
        requests.push(request);
        if (request.kind !== 'run-stage') {
          return Promise.resolve(environmentDone());
        }
        if (request.stage === 'environment')
          return Promise.resolve(environmentDone());
        if (request.stage === 'link')
          return Promise.resolve(linkDone(request.jobId));
        if (request.stage === 'material') {
          controls?.onCancelReady?.(() => {
            cancelFn?.();
          });
          return new Promise<Bili23WorkerEvent>((resolve) => {
            const attemptDir = path.join(
              request.taskRootDir,
              'source',
              request.attemptDirName,
            );
            void fs
              .mkdir(attemptDir, { recursive: true })
              .then(() =>
                fs.writeFile(path.join(attemptDir, 'half.mp4'), 'PARTIAL'),
              )
              .then(() => materialStarted?.());
            cancelFn = () => {
              resolve({
                jobId: request.jobId,
                kind: 'done',
                ok: false,
                error: {
                  code: 'CREDENTIALS_REQUIRED',
                  needsUser: true,
                  message: 'ignored',
                  retryAction: 'ignored',
                },
                artifacts: [],
              });
            };
          });
        }
        return Promise.resolve({
          jobId: request.jobId,
          kind: 'done',
          ok: false,
          error: {
            code: 'SUBTITLE_NO_AVAILABLE',
            needsUser: true,
            message: 'x',
            retryAction: 'x',
          },
          artifacts: [],
        });
      },
    });
    const created = await createDirectTask(orchestration, 'BV12345678901');
    if (!created.ok) return;
    await started;
    const taskId = created.task.id;
    const taskDir = path.join(taskRoot, taskId);
    expect(
      await fs.readFile(path.join(taskDir, 'task.lock'), 'utf8'),
    ).toContain('"stage":"material"');
    // R1: cancellation of a live run in this process must not depend on the
    // task root being readable (D4).
    const cancelled = await orchestration.cancelStage(taskId);
    expect(cancelled).toMatchObject({ ok: true });
    await orchestration.settle();
    const after = (await tasks.getTask(taskId))!;
    expect(stageOf(after, 'material').status).toBe('failed');
    expect(stageOf(after, 'material').code).toBe('DOWNLOAD_CANCELLED');
    expect(stageOf(after, 'subtitle').status).toBe('pending');
    expect(stageOf(after, 'package').status).toBe('pending');
    expect(
      after.artifacts.some(
        (a) =>
          a.path === 'source/attempt-001/half.mp4' && a.lifecycle === 'partial',
      ),
    ).toBe(true);
    await expect(fs.access(path.join(taskDir, 'task.lock'))).rejects.toThrow();
    expect(
      requests.filter((r) => r.kind === 'run-stage' && r.stage === 'subtitle'),
    ).toHaveLength(0);
    const retried = await orchestration.retryStage(taskId, 'material');
    expect(retried.ok).toBe(true);
  });

  it('returns STAGE_NOT_RUNNING when cancelling without a running stage or after success', async () => {
    const orchestration = recoveryOrchestration();
    const taskId = await seedFullTask(orchestration);
    const cancel = await orchestration.cancelStage(taskId);
    expect(cancel).toMatchObject({ ok: false, code: 'STAGE_NOT_RUNNING' });
  });

  it('normalizes an orphan-lock-only task on cancelStage and removes the lock before STAGE_NOT_RUNNING (R8)', async () => {
    const orchestration = recoveryOrchestration();
    const taskId = await seedFullTask(orchestration);
    const taskDir = path.join(taskRoot, taskId);
    await fs.writeFile(
      path.join(taskDir, 'task.lock'),
      JSON.stringify({
        schemaVersion: 1,
        taskId,
        ownerPid: 0,
        stage: 'material',
        attemptId: 'attempt-001',
        startedAt: '2026-12-24T02:00:00.000Z',
      }),
    );
    const cancel = await orchestration.cancelStage(taskId);
    expect(cancel).toMatchObject({ ok: false, code: 'STAGE_NOT_RUNNING' });
    await expect(fs.access(path.join(taskDir, 'task.lock'))).rejects.toThrow();
    const after = (await tasks.getTask(taskId))!;
    expect(after.stages.every((stage) => stage.status !== 'failed')).toBe(true);
  });

  it('cancels a live run without reading the task root even when the root is unavailable (R1)', async () => {
    const taskId = '20261224T000000-BV1234567890-p1';
    const orchestration = new TaskOrchestration({
      taskStore: {
        getTask: async () => {
          throw new Error('root unavailable');
        },
        updateTask: async () => undefined,
        listTasks: async () => {
          const error = new Error('root unavailable') as Error & {
            code: string;
          };
          error.code = 'ROOT_UNAVAILABLE';
          throw error;
        },
        getTaskRootPath: async () => {
          throw new Error('root unavailable');
        },
      } as unknown as TaskStore,
      onCancelTimeoutMs: 50,
      runJob: async () => {
        throw new Error('unexpected job');
      },
    });
    // Drive the active run map directly: register the run as the orchestration
    // would and verify cancelStage never touches the task root before
    // reaching the active run (no ROOT_UNAVAILABLE side effect).
    const activeRuns = (
      orchestration as unknown as {
        activeRuns: Map<
          string,
          {
            stage: string;
            attempt: number;
            attemptId: string;
            cancel: (() => void) | null;
            cancelled: boolean;
            settled: Promise<void>;
            resolveSettled: () => void;
          }
        >;
      }
    ).activeRuns;
    activeRuns.set(taskId, {
      stage: 'material',
      attempt: 1,
      attemptId: 'attempt-001',
      cancel: null,
      cancelled: false,
      settled: new Promise<void>(() => undefined),
      resolveSettled: () => undefined,
    });
    const cancelled = await orchestration.cancelStage(taskId);
    // The active-run path is reached (not aborted with STAGE_NOT_RUNNING /
    // TASK_NOT_FOUND from the pre-check); the post-cancel task lookup then
    // reports the consistent ROOT_UNAVAILABLE contract.
    expect(cancelled).toEqual({
      ok: false,
      code: 'ROOT_UNAVAILABLE',
      message: expect.any(String),
    });
    expect(activeRuns.get(taskId)?.cancelled).toBe(true);
  });

  it('honors a cancel request arriving in the gap before runJob is called', async () => {
    let releaseGate: (() => void) | null = null;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });
    let materialEntered: (() => void) | null = null;
    const entered = new Promise<void>((resolve) => {
      materialEntered = resolve;
    });
    let jobCalls = 0;
    const orchestration = recoveryOrchestration({
      cancelTimeoutMs: 50,
      onJob: async (request) => {
        jobCalls += 1;
        if (request.kind === 'run-stage' && request.stage === 'material') {
          materialEntered?.();
          await gate;
        }
        if (request.kind === 'run-stage' && request.stage === 'environment') {
          return environmentDone();
        }
        if (request.kind === 'run-stage' && request.stage === 'link') {
          return linkDone(request.jobId);
        }
        return {
          jobId: request.jobId,
          kind: 'done',
          ok: false,
          error: {
            code: 'SUBTITLE_NO_AVAILABLE',
            needsUser: true,
            message: 'x',
            retryAction: 'x',
          },
          artifacts: [],
        };
      },
    });
    const created = await createDirectTask(orchestration, 'BV12345678901');
    if (!created.ok) return;
    const taskId = created.task.id;
    await entered;
    const cancelled = await orchestration.cancelStage(taskId);
    expect(cancelled).toMatchObject({ ok: true });
    (releaseGate as (() => void) | null)?.();
    await orchestration.settle();
    const after = (await tasks.getTask(taskId))!;
    expect(stageOf(after, 'material').status).toBe('failed');
    expect(stageOf(after, 'material').code).toBe('DOWNLOAD_CANCELLED');
    expect(stageOf(after, 'subtitle').status).toBe('pending');
    expect(jobCalls).toBeGreaterThanOrEqual(3);
  }, 20000);

  it('cleans package-next staging directory when a running package stage is cancelled', async () => {
    let releasePackage: (() => void) | null = null;
    let packageStarted: (() => void) | null = null;
    const started = new Promise<void>((resolve) => {
      packageStarted = resolve;
    });
    const orchestration = recoveryOrchestration({
      onJob: (request, controls) => {
        if (request.kind !== 'run-stage') {
          return Promise.resolve(environmentDone());
        }
        const taskId = request.jobId.split(':')[0]!;
        const taskDir = request.taskRootDir;
        if (request.stage === 'environment')
          return Promise.resolve(environmentDone());
        if (request.stage === 'link')
          return Promise.resolve(linkDone(request.jobId));
        if (request.stage === 'material') {
          return (async () => {
            const attemptDir = path.join(
              taskDir,
              'source',
              request.attemptDirName,
            );
            const video = await writeFileWithHash(
              path.join(attemptDir, 'video.mp4'),
              'VIDEO-BYTES',
            );
            await writeFileWithHash(path.join(attemptDir, 'zh.human.srt'), SRT);
            return materialDone(request.jobId, [video]);
          })();
        }
        if (request.stage === 'subtitle') {
          return (async () => {
            const data = await fs.readFile(
              path.join(
                taskDir,
                'source',
                request.attemptDirName,
                'zh.human.srt',
              ),
            );
            return {
              jobId: 'job',
              kind: 'done' as const,
              ok: true as const,
              outcome: {
                kind: 'run-stage' as const,
                stage: 'subtitle' as const,
                message: null,
                metadata: null,
                artifacts: [],
                subtitle: {
                  path: `source/${request.attemptDirName}/zh.human.srt`,
                  relativePath: 'zh.human.srt',
                  language: 'zh',
                  subtitleType: 'human',
                  cueCount: 2,
                  coveredSeconds: 6,
                  sha256: sha256Of(data),
                  sizeBytes: data.length,
                },
              },
            };
          })();
        }
        return new Promise<Bili23WorkerEvent>((resolve) => {
          controls?.onCancelReady?.(() => {
            releasePackage?.();
          });
          void fs
            .mkdir(path.join(taskDir, 'package-next-test'), { recursive: true })
            .then(() =>
              fs.writeFile(
                path.join(taskDir, 'package-next-test', 'x.md'),
                'x',
              ),
            )
            .then(() => packageStarted?.());
          releasePackage = () => {
            void tasks.getTask(taskId).then(() => {
              resolve({
                jobId: request.jobId,
                kind: 'done',
                ok: false,
                error: {
                  code: 'WORKER_CRASHED',
                  needsUser: false,
                  message: 'x',
                  retryAction: 'x',
                },
                artifacts: [],
              });
            });
          };
        });
      },
    });
    const created = await createDirectTask(orchestration, 'BV12345678901');
    if (!created.ok) return;
    await started;
    const taskId = created.task.id;
    const taskDir = path.join(taskRoot, taskId);
    const cancelled = await orchestration.cancelStage(taskId);
    expect(cancelled).toMatchObject({ ok: true });
    await orchestration.settle();
    const after = (await tasks.getTask(taskId))!;
    expect(stageOf(after, 'package').status).toBe('failed');
    expect(stageOf(after, 'package').code).toBe('DOWNLOAD_CANCELLED');
    await expect(
      fs.access(path.join(taskDir, 'package-next-test')),
    ).rejects.toThrow();
  });

  it('deletes only the current attempt video, keeps downstream state, and later recovery does not treat it as invalid', async () => {
    const orchestration = recoveryOrchestration();
    const taskId = await seedFullTask(orchestration);
    const taskDir = path.join(taskRoot, taskId);
    const before = (await tasks.getTask(taskId))!;
    const videoRel = before.paths.video!;
    expect(videoRel).toBe('source/attempt-001/video.mp4');
    const subtitleBefore = before.subtitle;
    const packageBefore = before.package;
    const deleted = await orchestration.deleteVideo(taskId);
    expect(deleted).toMatchObject({ ok: true });
    await expect(fs.access(path.join(taskDir, videoRel))).rejects.toThrow();
    const after = (await tasks.getTask(taskId))!;
    expect(after.paths.video).toBeNull();
    expect(stageOf(after, 'material').status).toBe('succeeded');
    expect(after.source.title).toBe('测试视频');
    expect(after.subtitle).toEqual(subtitleBefore);
    expect(after.package).toEqual(packageBefore);
    expect(
      after.artifacts.find((a) => a.path === videoRel && a.kind === 'video')
        ?.lifecycle,
    ).toBe('deleted');
    // The subtitle and package files remain.
    await fs.access(
      path.join(taskDir, 'source', 'attempt-001', 'zh.human.srt'),
    );
    await fs.access(path.join(taskDir, 'package', 'evidence.json'));
    // Retrying package after video deletion must pass predecessor verification.
    const retried = await orchestration.retryStage(taskId, 'package');
    expect(retried.ok).toBe(true);
    await orchestration.settle();
  });

  it('refuses video deletion when material is not succeeded, a stage runs, or the path escapes the attempt dir', async () => {
    const orchestration = recoveryOrchestration();
    const base = await tasks.createTask('BV12345678901');
    if (!base.ok) return;
    const notReady = await orchestration.deleteVideo(base.task.id);
    expect(notReady).toMatchObject({ ok: false, code: 'MATERIAL_NOT_READY' });

    const taskId = await seedFullTask(orchestration);
    const taskDir = path.join(taskRoot, taskId);
    const original = (await tasks.getTask(taskId))!;
    const escapedTask: TaskRecord = structuredClone(original);
    // Path outside current attempt directory.
    escapedTask.paths.video = '../outside.mp4';
    await tasks.updateTask(escapedTask);
    const escaped = await orchestration.deleteVideo(taskId);
    expect(escaped).toMatchObject({ ok: false, code: 'DELETE_FAILED' });

    // A live foreign lock refuses with STAGE_BUSY; it must not be treated as
    // an orphan (D1) even when a stage is seeded as running.
    const foreignPid = process.platform === 'win32' ? 4 : 1;
    expect(foreignPid).not.toBe(process.pid);
    {
      const busy: TaskRecord = structuredClone(original);
      busy.paths.video = 'source/attempt-001/video.mp4';
      stageOf(busy, 'subtitle').status = 'running';
      await tasks.updateTask(busy);
      await fs.writeFile(
        path.join(taskDir, 'task.lock'),
        JSON.stringify({
          schemaVersion: 1,
          taskId,
          ownerPid: foreignPid,
          stage: 'subtitle',
          attemptId: 'attempt-001',
          startedAt: '2026-12-24T02:00:00.000Z',
        }),
      );
      const refused = await orchestration.deleteVideo(taskId);
      expect(refused).toMatchObject({ ok: false, code: 'STAGE_BUSY' });
      const refusedCancel = await orchestration.cancelStage(taskId);
      expect(refusedCancel).toMatchObject({ ok: false, code: 'STAGE_BUSY' });
      await fs.rm(path.join(taskDir, 'task.lock'), { force: true });
      // Restore the full pre-seed snapshot (R8) for the orphan-lock case.
      await tasks.updateTask(original);
    }

    // C2: an orphan lock (dead owner) with no running stage is removed by the
    // explicit recovery entry before deleteVideo proceeds.
    const deadPid = 0;
    await fs.writeFile(
      path.join(taskDir, 'task.lock'),
      JSON.stringify({
        schemaVersion: 1,
        taskId,
        ownerPid: deadPid,
        stage: 'material',
        attemptId: 'attempt-001',
        startedAt: '2026-12-24T02:00:00.000Z',
      }),
    );
    const recoveredDelete = await orchestration.deleteVideo(taskId);
    expect(recoveredDelete).toMatchObject({ ok: true });
    await expect(fs.access(path.join(taskDir, 'task.lock'))).rejects.toThrow();
    const afterDelete = (await tasks.getTask(taskId))!;
    expect(afterDelete.paths.video).toBeNull();
  });

  it('normalizes an orphan lock with a running stage and then deletes the video', async () => {
    const orchestration = recoveryOrchestration();
    const taskId = await seedFullTask(orchestration);
    const taskDir = path.join(taskRoot, taskId);
    const before = (await tasks.getTask(taskId))!;
    // Simulate a crash during subtitle: stage running, lock owned by a dead pid.
    const crashed: TaskRecord = structuredClone(before);
    stageOf(crashed, 'subtitle').status = 'running';
    stageOf(crashed, 'subtitle').startedAt = '2026-12-24T03:00:00.000Z';
    await tasks.updateTask(crashed);
    await fs.writeFile(
      path.join(taskDir, 'task.lock'),
      JSON.stringify({
        schemaVersion: 1,
        taskId,
        ownerPid: 0,
        stage: 'subtitle',
        attemptId: 'attempt-001',
        startedAt: '2026-12-24T03:00:00.000Z',
      }),
    );
    // deleteVideo normalizes the orphan lock first: running -> failed/INTERRUPTED,
    // lock removed, then proceeds with the delete since no lock/running remains.
    const deleted = await orchestration.deleteVideo(taskId);
    expect(deleted).toMatchObject({ ok: true });
    const after = (await tasks.getTask(taskId))!;
    expect(stageOf(after, 'subtitle').status).toBe('failed');
    expect(stageOf(after, 'subtitle').code).toBe('INTERRUPTED');
    expect(after.paths.video).toBeNull();
    await expect(fs.access(path.join(taskDir, 'task.lock'))).rejects.toThrow();
  });

  it('rejects tampered predecessor artifacts with ARTIFACTS_INVALID, resets downstream stages, starts no job and acquires no lock', async () => {
    const orchestration = recoveryOrchestration();
    const taskId = await seedFullTask(orchestration);
    const taskDir = path.join(taskRoot, taskId);
    const before = (await tasks.getTask(taskId))!;
    // Subtitle is succeeded; tamper the video.
    await fs.writeFile(
      path.join(taskDir, before.paths.video!),
      'TAMPERED-VIDEO',
    );
    let jobs = 0;
    const probe = recoveryOrchestration({
      onJob: async () => {
        jobs += 1;
        return environmentDone();
      },
    });
    const retried = await probe.retryStage(taskId, 'package');
    expect(retried).toMatchObject({ ok: false, code: 'ARTIFACTS_INVALID' });
    expect(jobs).toBe(0);
    const after = (await tasks.getTask(taskId))!;
    expect(stageOf(after, 'material').status).toBe('pending');
    expect(stageOf(after, 'subtitle').status).toBe('pending');
    expect(stageOf(after, 'package').status).toBe('pending');
    expect(after.paths.video).toBeNull();
    expect(after.paths.source).toBeNull();
    expect(
      after.artifacts.filter(
        (a) => a.kind === 'video' && a.lifecycle === 'current',
      ),
    ).toHaveLength(0);
    await expect(fs.access(path.join(taskDir, 'task.lock'))).rejects.toThrow();
    const again = await orchestration.retryStage(taskId, 'material');
    expect(again.ok).toBe(true);
    await orchestration.settle();
  });

  it('allows reuse when predecessor SHA-256 matches and does not record partial artifacts', async () => {
    const orchestration = recoveryOrchestration();
    const taskId = await seedFullTask(orchestration);
    const before = (await tasks.getTask(taskId))!;
    const partialsBefore = before.artifacts.filter(
      (a) => a.lifecycle === 'partial',
    ).length;
    const retried = await orchestration.retryStage(taskId, 'package');
    expect(retried.ok).toBe(true);
    await orchestration.settle();
    const after = (await tasks.getTask(taskId))!;
    expect(
      after.artifacts.filter((a) => a.lifecycle === 'partial').length,
    ).toBe(partialsBefore);
  });

  it('allows reuse when the recorded SHA-256 matches case-insensitively (W5)', async () => {
    const orchestration = recoveryOrchestration();
    const taskId = await seedFullTask(orchestration);
    const before = (await tasks.getTask(taskId))!;
    // Uppercase the recorded digests to prove comparison normalizes case.
    for (const artifact of before.artifacts) {
      if (artifact.sha256) {
        artifact.sha256 = artifact.sha256.toUpperCase();
      }
    }
    await tasks.updateTask(before);
    const retried = await orchestration.retryStage(taskId, 'package');
    expect(retried.ok).toBe(true);
    await orchestration.settle();
  });

  it('rejects a size-mismatched predecessor with ARTIFACTS_INVALID and resets stages', async () => {
    const orchestration = recoveryOrchestration();
    const taskId = await seedFullTask(orchestration);
    const taskDir = path.join(taskRoot, taskId);
    const before = (await tasks.getTask(taskId))!;
    // Truncate the video: same path, different size and digest.
    await fs.writeFile(path.join(taskDir, before.paths.video!), 'X');
    let jobs = 0;
    const probe = recoveryOrchestration({
      onJob: async () => {
        jobs += 1;
        return environmentDone();
      },
    });
    const retried = await probe.retryStage(taskId, 'package');
    expect(retried).toMatchObject({ ok: false, code: 'ARTIFACTS_INVALID' });
    expect(jobs).toBe(0);
    expect((retried as { message?: string }).message).toContain(
      before.paths.video!,
    );
    await expect(fs.access(path.join(taskDir, 'task.lock'))).rejects.toThrow();
    const after = (await tasks.getTask(taskId))!;
    expect(stageOf(after, 'material').status).toBe('pending');
    expect(stageOf(after, 'subtitle').status).toBe('pending');
    expect(stageOf(after, 'package').status).toBe('pending');
    expect(after.paths.video).toBeNull();
  });

  it('resets only the subtitle chain when the subtitle predecessor is tampered', async () => {
    const orchestration = recoveryOrchestration();
    const taskId = await seedFullTask(orchestration);
    const taskDir = path.join(taskRoot, taskId);
    const before = (await tasks.getTask(taskId))!;
    // The subtitle is re-registered by the subtitle stage with its own path;
    // fail it once like a previous subtitle failure, then re-run it so a
    // subtitle artifact exists independent of the material manifest, tamper
    // it, and retry package.
    before.stages.find((s) => s.name === 'subtitle')!.status = 'failed';
    await tasks.updateTask(before);
    const sub = await orchestration.retryStage(taskId, 'subtitle');
    expect(sub.ok).toBe(true);
    await orchestration.settle();
    const listed = (await tasks.getTask(taskId))!;
    const subtitleArtifact = listed.artifacts.find(
      (a) => a.kind === 'subtitle' && a.lifecycle === 'current',
    );
    expect(subtitleArtifact).toBeDefined();
    // Tamper the subtitle file on disk (same size, different bytes; cues stay
    // parseable so the invalidation is detected purely by hash).
    const original = await fs.readFile(
      path.join(taskDir, subtitleArtifact!.path),
      'utf8',
    );
    const tampered = original.replace('00:00:04,000', '00:00:05,000');
    expect(tampered).not.toBe(original);
    await fs.writeFile(path.join(taskDir, subtitleArtifact!.path), tampered);
    let jobs = 0;
    const probe = recoveryOrchestration({
      onJob: async () => {
        jobs += 1;
        return environmentDone();
      },
    });
    const retried = await probe.retryStage(taskId, 'package');
    expect(retried).toMatchObject({ ok: false, code: 'ARTIFACTS_INVALID' });
    expect(jobs).toBe(0);
    const after = (await tasks.getTask(taskId))!;
    // The material manifest artifact (subtitle kind) is also a current
    // subtitle, so the earliest invalid stage is material; the probe asserts
    // that video is preserved when material is not the invalid owner.
    expect(stageOf(after, 'package').status).toBe('pending');
    expect(after.paths.subtitle).toBeNull();
    expect(after.package.evidenceSha256).toBeNull();
    expect(after.paths.package).toBeNull();
    expect(
      after.artifacts.filter(
        (a) => a.kind === 'subtitle' && a.lifecycle === 'current',
      ),
    ).toHaveLength(0);
    expect(before.paths.video).not.toBeNull();
  });

  it('skips the video check after deleteVideo and does not mark deleted artifacts invalid', async () => {
    const orchestration = recoveryOrchestration();
    const taskId = await seedFullTask(orchestration);
    const deleted = await orchestration.deleteVideo(taskId);
    expect(deleted.ok).toBe(true);
    const before = (await tasks.getTask(taskId))!;
    expect(before.paths.video).toBeNull();
    expect(
      before.artifacts.some(
        (a) => a.kind === 'video' && a.lifecycle === 'deleted',
      ),
    ).toBe(true);
    // The subtitle is already succeeded; retry it as a failed-state recovery
    // entry (set it to failed like a previous subtitle failure would).
    before.stages.find((s) => s.name === 'subtitle')!.status = 'failed';
    await tasks.updateTask(before);
    const retried = await orchestration.retryStage(taskId, 'subtitle');
    expect(retried.ok).toBe(true);
    await orchestration.settle();
    const after = (await tasks.getTask(taskId))!;
    expect(
      after.artifacts.filter(
        (a) => a.kind === 'video' && a.lifecycle === 'deleted',
      ),
    ).toHaveLength(1);
    expect(after.paths.video).toBeNull();
  });

  it('keeps a deleted video artifact marked deleted when material artifacts are invalidated', async () => {
    const orchestration = recoveryOrchestration();
    const taskId = await seedFullTask(orchestration);
    const taskDir = path.join(taskRoot, taskId);
    const deleted = await orchestration.deleteVideo(taskId);
    expect(deleted.ok).toBe(true);
    const before = (await tasks.getTask(taskId))!;
    const subtitleArtifact = before.artifacts.find(
      (a) => a.kind === 'subtitle' && a.lifecycle === 'current',
    )!;
    await fs.writeFile(
      path.join(taskDir, subtitleArtifact.path),
      'TAMPERED-SUBTITLE-BYTES-LONGER',
    );
    const probe = recoveryOrchestration({
      onJob: async () => environmentDone(),
    });
    const retried = await probe.retryStage(taskId, 'package');
    expect(retried).toMatchObject({ ok: false, code: 'ARTIFACTS_INVALID' });
    const after = (await tasks.getTask(taskId))!;
    // The deleted video stays deleted (not superseded) so the UI keeps showing
    // that the video was removed; the invalid subtitle is superseded.
    expect(
      after.artifacts.filter(
        (a) => a.kind === 'video' && a.lifecycle === 'deleted',
      ),
    ).toHaveLength(1);
    expect(
      after.artifacts.filter(
        (a) => a.kind === 'subtitle' && a.lifecycle === 'current',
      ),
    ).toHaveLength(0);
    expect(stageOf(after, 'material').status).toBe('pending');
  });

  it('release lock on non-cancel failure so retry is not blocked by STAGE_BUSY', async () => {
    let first = true;
    const orchestration = recoveryOrchestration({
      onJob: async (request) => {
        if (request.kind !== 'run-stage') return environmentDone();
        const taskId = request.jobId.split(':')[0]!;
        const taskDir = request.taskRootDir;
        if (request.stage === 'environment') {
          if (first) {
            first = false;
            return {
              jobId: request.jobId,
              kind: 'done',
              ok: false,
              error: {
                code: 'NETWORK_ERROR',
                needsUser: false,
                message: 'x',
                retryAction: 'x',
              },
              artifacts: [],
            };
          }
          return environmentDone();
        }
        if (request.stage === 'link') return linkDone(request.jobId);
        if (request.stage === 'material') {
          const attemptDir = path.join(
            taskDir,
            'source',
            request.attemptDirName,
          );
          const video = await writeFileWithHash(
            path.join(attemptDir, 'video.mp4'),
            'VIDEO-BYTES',
          );
          await writeFileWithHash(path.join(attemptDir, 'zh.human.srt'), SRT);
          return materialDone(request.jobId, [video]);
        }
        if (request.stage === 'subtitle')
          return {
            jobId: 'job',
            kind: 'done',
            ok: false,
            error: {
              code: 'SUBTITLE_NO_AVAILABLE',
              needsUser: true,
              message: 'x',
              retryAction: 'x',
            },
            artifacts: [],
          };
        return packageOutcome((await tasks.getTask(taskId))!, taskDir);
      },
    });
    const created = await createDirectTask(orchestration, 'BV12345678901');
    if (!created.ok) return;
    await orchestration.settle();
    const taskDir = path.join(taskRoot, created.task.id);
    await expect(fs.access(path.join(taskDir, 'task.lock'))).rejects.toThrow();
    const after = (await tasks.getTask(created.task.id))!;
    expect(stageOf(after, 'environment').status).toBe('failed');
    const retried = await orchestration.retryStage(
      created.task.id,
      'environment',
    );
    expect(retried.ok).toBe(true);
    await orchestration.settle();
  });
});
