import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SettingsStore } from '../../src/pipeline/settings-store.js';
import { TaskStore } from '../../src/pipeline/task-store.js';
import { TaskOrchestration } from '../../src/main/task-orchestration.js';
import type {
  Bili23JobRequest,
  Bili23WorkerEvent,
  DownloadArtifactManifestEntry,
  DownloadErrorInfo,
} from '../../src/shared/download-contracts.js';
import { getDownloadError } from '../../src/shared/download-contracts.js';
import type { TaskRecord } from '../../src/shared/task-schema.js';

let directory: string;
let taskRoot: string;
let tasks: TaskStore;

beforeEach(async () => {
  directory = await fs.mkdtemp(
    path.join(process.env.TEMP ?? '/tmp', 'video2knowledge-orch-'),
  );
  taskRoot = path.join(directory, 'tasks');
  const settings = new SettingsStore(path.join(directory, 'settings.json'));
  await settings.saveTaskRoot(taskRoot);
  tasks = new TaskStore(taskRoot);
});

afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true });
});

function tick(ms = 2): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function failure(
  code: string,
  artifacts: DownloadArtifactManifestEntry[] = [],
): Bili23WorkerEvent {
  const error =
    getDownloadError(code) ??
    ({
      code,
      needsUser: false,
      message: code,
      retryAction: '重试。',
    } as DownloadErrorInfo);
  return { jobId: 'job', kind: 'done', ok: false, error, artifacts };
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

function linkDone(): Bili23WorkerEvent {
  return {
    jobId: 'job',
    kind: 'done',
    ok: true,
    outcome: {
      kind: 'run-stage',
      stage: 'link',
      message: null,
      metadata: {
        title: '测试视频',
        uploader: 'UP主',
        durationSeconds: 2400,
        bvid: 'BV12345678901',
        episodeNumber: 1,
      },
      artifacts: [],
    },
  };
}

function materialDone(
  artifacts: DownloadArtifactManifestEntry[] = [
    {
      fileName: 'video.mp4',
      kind: 'video',
      sizeBytes: 10,
      sha256: 'a'.repeat(64),
    },
    {
      fileName: 'subtitle.srt',
      kind: 'subtitle',
      sizeBytes: 5,
      sha256: 'b'.repeat(64),
    },
  ],
): Bili23WorkerEvent {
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

function probeDone(
  bvid = 'BV12345678901',
  episodeNumber = 1,
): Bili23WorkerEvent {
  return {
    jobId: 'job',
    kind: 'done',
    ok: true,
    outcome: { kind: 'probe-short-link', bvid, episodeNumber },
  };
}

function eventFor(request: Bili23JobRequest): Bili23WorkerEvent {
  if (request.kind === 'probe-short-link') {
    return probeDone();
  }
  if (request.kind !== 'run-stage') {
    return failure('METADATA_FETCH_FAILED');
  }
  if (request.stage === 'environment') {
    return environmentDone();
  }
  if (request.stage === 'link') {
    return linkDone();
  }
  if (request.stage === 'material') {
    return materialDone();
  }
  return failure('SUBTITLE_NO_AVAILABLE');
}

function createOrchestration(
  runJob: (request: Bili23JobRequest) => Promise<Bili23WorkerEvent>,
) {
  return new TaskOrchestration({
    taskStore: tasks,
    runJob: async (request) => {
      const event = await runJob(request);
      if (
        event.ok &&
        event.outcome.kind === 'run-stage' &&
        event.outcome.stage === 'material' &&
        request.kind === 'run-stage'
      ) {
        // Materialize every declared artifact so predecessor hash verification
        // (task-recovery D6) can verify the seeded outputs on later retries.
        const attemptDir = path.join(
          request.taskRootDir,
          'source',
          request.attemptDirName,
        );
        await fs.mkdir(attemptDir, { recursive: true });
        const artifacts = await Promise.all(
          event.outcome.artifacts.map(async (artifact) => {
            const content = `${artifact.fileName}:${request.jobId}`;
            await fs.writeFile(
              path.join(attemptDir, artifact.fileName),
              content,
            );
            const data = await fs.readFile(
              path.join(attemptDir, artifact.fileName),
            );
            return {
              ...artifact,
              sizeBytes: data.length,
              sha256: createHash('sha256').update(data).digest('hex'),
            };
          }),
        );
        return {
          ...event,
          outcome: { ...event.outcome, artifacts },
        };
      }
      return event;
    },
  });
}

function stageOf(task: TaskRecord, name: string) {
  const stage = task.stages.find((entry) => entry.name === name);
  if (!stage) {
    throw new Error(`missing stage ${name}`);
  }
  return stage;
}

describe('task orchestration', () => {
  it('runs environment then link then material after creation and fills the record (spec R6 chain start; R2/R4 outcomes)', async () => {
    const requests: Bili23JobRequest[] = [];
    const orchestration = createOrchestration(async (request) => {
      requests.push(request);
      return eventFor(request);
    });

    const created = await orchestration.createLocalTask('BV12345678901');
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    expect(
      created.task.stages.every((stage) => stage.status === 'pending'),
    ).toBe(true);

    await orchestration.settle();
    const stored = await tasks.getTask(created.task.id);
    expect(stored).toBeDefined();
    if (!stored) {
      return;
    }
    expect(
      requests
        .map((request) =>
          request.kind === 'run-stage' ? request.stage : request.kind,
        )
        .filter((stage) => stage !== 'subtitle' && stage !== 'package'),
    ).toEqual(['environment', 'link', 'material']);
    expect(stageOf(stored, 'environment').status).toBe('succeeded');
    expect(stageOf(stored, 'environment').message).toBe('bili23 3.0.0');
    expect(stageOf(stored, 'link').status).toBe('succeeded');
    expect(stageOf(stored, 'material').status).toBe('succeeded');
    expect(stored.source.title).toBe('测试视频');
    expect(stored.source.uploader).toBe('UP主');
    expect(stored.source.durationSeconds).toBe(2400);
    expect(stored.paths.source).toBe('source/attempt-001');
    expect(stored.paths.video).toBe('source/attempt-001/video.mp4');
    expect(stored.paths.subtitle).toBeNull();
    expect(stored.artifacts.map((artifact) => artifact.lifecycle)).toEqual([
      'current',
      'current',
    ]);
    expect(stageOf(stored, 'environment').attempt).toBe(1);
    expect(stageOf(stored, 'environment').startedAt).not.toBeNull();
    expect(stageOf(stored, 'environment').finishedAt).not.toBeNull();
  });

  it('leaves metadata unwritten when the link stage fails (spec R2: Parse failure leaves metadata unwritten / W1)', async () => {
    const orchestration = createOrchestration(async (request) => {
      if (request.kind === 'run-stage' && request.stage === 'link') {
        return failure('LINK_PARSE_FAILED');
      }
      return eventFor(request);
    });

    const created = await orchestration.createLocalTask('BV12345678901');
    await orchestration.settle();
    if (!created.ok) {
      return;
    }
    const stored = await tasks.getTask(created.task.id);
    expect(stored).toBeDefined();
    if (!stored) {
      return;
    }
    expect(stageOf(stored, 'link').status).toBe('failed');
    expect(stageOf(stored, 'link').code).toBe('LINK_PARSE_FAILED');
    expect(stored.source.title).toBe('');
    expect(stored.source.uploader).toBe('');
    expect(stored.source.durationSeconds).toBeNull();
    expect(stageOf(stored, 'material').status).toBe('pending');
  });

  it('succeeds with paths.subtitle null when no subtitle is downloaded (spec R4: Subtitle absence still succeeds / W2)', async () => {
    const orchestration = createOrchestration(async (request) => {
      if (request.kind === 'run-stage' && request.stage === 'material') {
        return materialDone([
          {
            fileName: 'video.mp4',
            kind: 'video',
            sizeBytes: 10,
            sha256: 'a'.repeat(64),
          },
          {
            fileName: 'meta.nfo',
            kind: 'metadata',
            sizeBytes: 3,
            sha256: 'c'.repeat(64),
          },
        ]);
      }
      return eventFor(request);
    });

    const created = await orchestration.createLocalTask('BV12345678901');
    await orchestration.settle();
    if (!created.ok) {
      return;
    }
    const stored = await tasks.getTask(created.task.id);
    expect(stored?.paths.subtitle).toBeNull();
    expect(stored?.paths.video).toBe('source/attempt-001/video.mp4');
    expect(stageOf(stored!, 'material').status).toBe('succeeded');
  });

  it('skips stages that already succeeded and does not run their jobs again (spec R6 chain semantics)', async () => {
    const base = await tasks.createTask('BV12345678901');
    expect(base.ok).toBe(true);
    if (!base.ok) {
      return;
    }
    const seeded: TaskRecord = structuredClone(base.task);
    for (const name of ['environment', 'link']) {
      const stage = stageOf(seeded, name);
      stage.status = 'succeeded';
      stage.attempt = 1;
    }
    seeded.source.title = '测试视频';
    await tasks.updateTask(seeded);

    const stagesRun: string[] = [];
    const orchestration = createOrchestration(async (request) => {
      if (request.kind === 'run-stage') {
        stagesRun.push(request.stage);
      }
      return eventFor(request);
    });

    await orchestration.retryStage(seeded.id, 'material');
    await orchestration.settle();
    expect(
      stagesRun.filter((stage) => stage !== 'subtitle' && stage !== 'package'),
    ).toEqual(['material']);
  });

  it('stops the chain at a needs_user credential failure without starting material (spec R1/R6: needs_user 停链)', async () => {
    const stagesRun: string[] = [];
    const orchestration = createOrchestration(async (request) => {
      if (request.kind === 'run-stage') {
        stagesRun.push(request.stage);
        if (request.stage === 'link') {
          return failure('CREDENTIALS_REQUIRED');
        }
      }
      return environmentDone();
    });

    const created = await orchestration.createLocalTask('BV12345678901');
    await orchestration.settle();
    if (!created.ok) {
      return;
    }
    const stored = await tasks.getTask(created.task.id);
    expect(stored && stageOf(stored, 'link').status).toBe('needs_user');
    expect(stored && stageOf(stored, 'link').code).toBe('CREDENTIALS_REQUIRED');
    expect(stored && stageOf(stored, 'link').retryAction).toContain('login qr');
    expect(stagesRun).toEqual(['environment', 'link']);
    expect(stored && stageOf(stored, 'material').status).toBe('pending');
  });

  it('records partial artifacts and stops the chain when the video is missing (spec R4: Missing video fails the stage)', async () => {
    const orchestration = createOrchestration(async (request) => {
      if (request.kind === 'run-stage') {
        if (request.stage === 'environment') {
          return environmentDone();
        }
        if (request.stage === 'link') {
          return linkDone();
        }
        return failure('ARTIFACTS_MISSING', [
          {
            fileName: 'subtitle.srt',
            kind: 'subtitle',
            sizeBytes: 5,
            sha256: 'b'.repeat(64),
          },
        ]);
      }
      return environmentDone();
    });

    const created = await orchestration.createLocalTask('BV12345678901');
    await orchestration.settle();
    if (!created.ok) {
      return;
    }
    const stored = await tasks.getTask(created.task.id);
    expect(stored && stageOf(stored, 'material').status).toBe('failed');
    expect(stored && stageOf(stored, 'material').code).toBe(
      'ARTIFACTS_MISSING',
    );
    const partial = stored?.artifacts.filter(
      (artifact) => artifact.lifecycle === 'partial',
    );
    expect(partial?.map((artifact) => artifact.path)).toEqual([
      'source/attempt-001/subtitle.srt',
    ]);
  });

  it('continues the chain after a retried stage succeeds (spec R6: Chain continues after a recovered stage)', async () => {
    const base = await tasks.createTask('BV12345678901');
    if (!base.ok) {
      return;
    }
    const seeded: TaskRecord = structuredClone(base.task);
    const environmentStage = stageOf(seeded, 'environment');
    environmentStage.status = 'failed';
    environmentStage.code = 'NETWORK_ERROR';
    environmentStage.attempt = 1;
    await tasks.updateTask(seeded);

    const stagesRun: string[] = [];
    const orchestration = createOrchestration(async (request) => {
      if (request.kind === 'run-stage') {
        stagesRun.push(request.stage);
      }
      return eventFor(request);
    });

    const retried = await orchestration.retryStage(seeded.id, 'environment');
    expect(retried.ok).toBe(true);
    await orchestration.settle();
    expect(
      stagesRun.filter((stage) => stage !== 'subtitle' && stage !== 'package'),
    ).toEqual(['environment', 'link', 'material']);
    const stored = await tasks.getTask(seeded.id);
    expect(stored && stageOf(stored, 'material').status).toBe('succeeded');
  });

  it('accepts retry from needs_user after the credential becomes available (spec R6: Retry after external login)', async () => {
    const base = await tasks.createTask('BV12345678901');
    if (!base.ok) {
      return;
    }
    const seeded: TaskRecord = structuredClone(base.task);
    const environmentStage = stageOf(seeded, 'environment');
    environmentStage.status = 'needs_user';
    environmentStage.code = 'CREDENTIALS_MISSING';
    await tasks.updateTask(seeded);

    const orchestration = createOrchestration(async (request) =>
      eventFor(request),
    );

    const retried = await orchestration.retryStage(seeded.id, 'environment');
    expect(retried.ok).toBe(true);
    await orchestration.settle();
    const stored = await tasks.getTask(seeded.id);
    expect(stored && stageOf(stored, 'environment').status).toBe('succeeded');
  });

  it('rejects retry when a predecessor stage is not succeeded (spec R6: Retry blocked by unsuccessful predecessor)', async () => {
    const base = await tasks.createTask('BV12345678901');
    if (!base.ok) {
      return;
    }
    const seeded: TaskRecord = structuredClone(base.task);
    stageOf(seeded, 'link').status = 'failed';
    stageOf(seeded, 'link').code = 'LINK_PARSE_FAILED';
    await tasks.updateTask(seeded);

    const orchestration = createOrchestration(async () => {
      throw new Error('no job should start');
    });
    const retried = await orchestration.retryStage(seeded.id, 'material');
    expect(retried).toEqual({
      ok: false,
      code: 'STAGE_NOT_RETRYABLE',
      message: expect.any(String),
    });
  });

  it('rejects retry of a succeeded stage (design D4: refresh out of scope)', async () => {
    const base = await tasks.createTask('BV12345678901');
    if (!base.ok) {
      return;
    }
    const seeded: TaskRecord = structuredClone(base.task);
    stageOf(seeded, 'environment').status = 'succeeded';
    stageOf(seeded, 'link').status = 'succeeded';
    stageOf(seeded, 'material').status = 'succeeded';
    await tasks.updateTask(seeded);

    const orchestration = createOrchestration(async () => {
      throw new Error('no job should start');
    });
    const retried = await orchestration.retryStage(seeded.id, 'material');
    expect(retried).toMatchObject({ ok: false, code: 'STAGE_NOT_RETRYABLE' });
  });

  it('rejects retry of a stage outside the five-stage pipeline', async () => {
    const base = await tasks.createTask('BV12345678901');
    if (!base.ok) {
      return;
    }
    const orchestration = createOrchestration(async () => {
      throw new Error('no job should start');
    });
    const retried = await orchestration.retryStage(base.task.id, 'manual');
    expect(retried).toMatchObject({ ok: false, code: 'STAGE_NOT_AVAILABLE' });
  });

  it('refuses a second job while one is running and lets the lane work after release (spec R6: Concurrent jobs are refused)', async () => {
    interface Pending {
      request: Bili23JobRequest;
      resolve: (event: Bili23WorkerEvent) => void;
    }
    const pending: Pending[] = [];
    let firstJobArrived: (() => void) | null = null;
    const arrived = new Promise<void>((resolve) => {
      firstJobArrived = resolve;
    });
    const orchestration = createOrchestration(
      (request) =>
        new Promise<Bili23WorkerEvent>((resolve) => {
          pending.push({ request, resolve });
          firstJobArrived?.();
        }),
    );

    const created = await orchestration.createLocalTask('BV12345678901');
    if (!created.ok) {
      return;
    }
    await arrived;

    const busy = await orchestration.retryStage(created.task.id, 'link');
    expect(busy).toMatchObject({ ok: false, code: 'STAGE_BUSY' });

    const other = await orchestration.createLocalTask('BV12345678902');
    expect(other.ok).toBe(true);
    if (other.ok) {
      expect(
        other.task.stages.every((stage) => stage.status === 'pending'),
      ).toBe(true);
      await tick();
      const stillPending = await tasks.getTask(other.task.id);
      expect(
        stillPending &&
          stillPending.stages.every((stage) => stage.status === 'pending'),
      ).toBe(true);
      expect(
        pending.filter((entry) => entry.request.jobId.includes(other.task.id)),
      ).toEqual([]);
    }

    const drainAndSettle = async (): Promise<void> => {
      let done = false;
      const waiter = orchestration.settle().then(() => {
        done = true;
      });
      const start = Date.now();
      while (!done && Date.now() - start < 4000) {
        const next = pending.shift();
        if (next) {
          const event = eventFor(next.request);
          if (
            event.ok &&
            event.outcome.kind === 'run-stage' &&
            event.outcome.stage === 'package'
          ) {
            next.resolve(failure('SUBTITLE_NO_AVAILABLE'));
          } else {
            next.resolve(event);
          }
        }
        await tick();
      }
      await waiter;
    };

    await drainAndSettle();

    const first = await tasks.getTask(created.task.id);
    expect(first && stageOf(first, 'material').status).toBe('succeeded');

    const started = await orchestration.retryStage(
      other.ok ? other.task.id : '',
      'subtitle',
    );
    expect(started.ok).toBe(true);
    await drainAndSettle();
    const second = await tasks.getTask(other.ok ? other.task.id : '');
    expect(second && stageOf(second, 'material').status).toBe('succeeded');
  });

  it('fails the stage with WORKER_CRASHED and frees the lane (spec R6: Worker crash)', async () => {
    const base = await tasks.createTask('BV12345678901');
    if (!base.ok) {
      return;
    }
    let calls = 0;
    const orchestration = createOrchestration(async (request) => {
      calls += 1;
      if (calls === 1) {
        return failure('WORKER_CRASHED');
      }
      return eventFor(request);
    });

    const first = await orchestration.retryStage(base.task.id, 'environment');
    expect(first.ok).toBe(true);
    await orchestration.settle();
    const crashed = await tasks.getTask(base.task.id);
    expect(crashed && stageOf(crashed, 'environment').status).toBe('failed');
    expect(crashed && stageOf(crashed, 'environment').code).toBe(
      'WORKER_CRASHED',
    );

    const second = await orchestration.retryStage(base.task.id, 'environment');
    expect(second.ok).toBe(true);
    await orchestration.settle();
    const recovered = await tasks.getTask(base.task.id);
    expect(recovered && stageOf(recovered, 'material').status).toBe(
      'succeeded',
    );
  });

  it('treats a rejected job promise as WORKER_CRASHED (spec R6: worker exits without result)', async () => {
    const orchestration = createOrchestration(async () => {
      throw new Error('worker died');
    });
    const created = await orchestration.createLocalTask('BV12345678901');
    await orchestration.settle();
    if (!created.ok) {
      return;
    }
    const stored = await tasks.getTask(created.task.id);
    expect(stored && stageOf(stored, 'environment').status).toBe('failed');
    expect(stored && stageOf(stored, 'environment').code).toBe(
      'WORKER_CRASHED',
    );
  });

  it('normalizes residual running stages to INTERRUPTED on initialize without starting jobs (spec R6: Residual running on start)', async () => {
    const base = await tasks.createTask('BV12345678901');
    if (!base.ok) {
      return;
    }
    const seeded: TaskRecord = structuredClone(base.task);
    const materialStage = stageOf(seeded, 'material');
    materialStage.status = 'running';
    materialStage.startedAt = '2026-12-23T10:00:00.000Z';
    stageOf(seeded, 'environment').status = 'succeeded';
    stageOf(seeded, 'link').status = 'succeeded';
    await tasks.updateTask(seeded);

    let jobCalls = 0;
    const orchestration = createOrchestration(async (request) => {
      jobCalls += 1;
      return eventFor(request);
    });
    await orchestration.initialize();

    const stored = await tasks.getTask(base.task.id);
    expect(stored && stageOf(stored, 'material').status).toBe('failed');
    expect(stored && stageOf(stored, 'material').code).toBe('INTERRUPTED');
    expect(jobCalls).toBe(0);
  });

  it('assigns a fresh attempt directory on material retry without touching the old one (spec R3: Retry uses a fresh attempt directory)', async () => {
    const base = await tasks.createTask('BV12345678901');
    if (!base.ok) {
      return;
    }
    const taskDir = path.join(taskRoot, base.task.id, 'source');
    await fs.mkdir(path.join(taskDir, 'attempt-001'), { recursive: true });
    await fs.writeFile(path.join(taskDir, 'attempt-001', 'half.mp4'), 'HALF');
    const seeded: TaskRecord = structuredClone(base.task);
    stageOf(seeded, 'environment').status = 'succeeded';
    stageOf(seeded, 'link').status = 'succeeded';
    stageOf(seeded, 'material').status = 'failed';
    stageOf(seeded, 'material').code = 'NETWORK_ERROR';
    seeded.artifacts = [
      {
        path: 'source/attempt-001/half.mp4',
        kind: 'video',
        sizeBytes: 1,
        sha256: 'c'.repeat(64),
        lifecycle: 'partial',
      },
    ];
    await tasks.updateTask(seeded);

    const materialRequests: Bili23JobRequest[] = [];
    const orchestration = createOrchestration(async (request) => {
      if (request.kind === 'run-stage' && request.stage === 'material') {
        materialRequests.push(request);
      }
      return eventFor(request);
    });

    await orchestration.retryStage(seeded.id, 'material');
    await orchestration.settle();
    expect(materialRequests.length).toBe(1);
    const request = materialRequests[0];
    expect(request?.kind === 'run-stage' && request.attemptDirName).toBe(
      'attempt-002',
    );
    const stored = await tasks.getTask(seeded.id);
    expect(
      stored?.artifacts.find(
        (artifact) => artifact.path === 'source/attempt-001/half.mp4',
      )?.lifecycle,
    ).toBe('partial');
    expect(stored && stageOf(stored, 'material').status).toBe('succeeded');
    expect(stored && stageOf(stored, 'material').attempt).toBe(2);
    expect(stored && stored.paths.source).toBe('source/attempt-002');
  });

  it('assigns a fresh attempt directory on material retry even when task.json has no partial artifacts (WARNING #6: disk-derived attempt)', async () => {
    const base = await tasks.createTask('BV12345678901');
    if (!base.ok) {
      return;
    }
    const taskDir = path.join(taskRoot, base.task.id, 'source');
    await fs.mkdir(path.join(taskDir, 'attempt-001'), { recursive: true });
    await fs.writeFile(path.join(taskDir, 'attempt-001', 'half.mp4'), 'HALF');
    const seeded: TaskRecord = structuredClone(base.task);
    stageOf(seeded, 'environment').status = 'succeeded';
    stageOf(seeded, 'link').status = 'succeeded';
    stageOf(seeded, 'material').status = 'failed';
    stageOf(seeded, 'material').code = 'WORKER_CRASHED';
    await tasks.updateTask(seeded);

    const materialRequests: Bili23JobRequest[] = [];
    const orchestration = createOrchestration(async (request) => {
      if (request.kind === 'run-stage' && request.stage === 'material') {
        materialRequests.push(request);
      }
      return eventFor(request);
    });

    await orchestration.retryStage(seeded.id, 'material');
    await orchestration.settle();
    expect(materialRequests.length).toBe(1);
    expect(
      materialRequests[0]?.kind === 'run-stage' &&
        materialRequests[0].attemptDirName,
    ).toBe('attempt-002');
  });

  describe('short link probe', () => {
    it('probes b23.tv before creating a task and builds the canonical URL from the p query (spec local-task-workspace: Short link is expanded by the probe)', async () => {
      const requests: Bili23JobRequest[] = [];
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        if (request.kind === 'probe-short-link') {
          const listed = await tasks.listTasks();
          expect(listed.tasks).toEqual([]);
          expect(await fs.readdir(taskRoot)).toEqual([]);
          return probeDone('BV98765432109');
        }
        if (request.kind !== 'run-stage') {
          return failure('METADATA_FETCH_FAILED');
        }
        if (request.stage === 'link') {
          return {
            ...linkDone(),
            outcome: {
              kind: 'run-stage',
              stage: 'link',
              message: null,
              metadata: {
                title: '测试视频',
                uploader: 'UP主',
                durationSeconds: 2400,
                bvid: 'BV98765432109',
                episodeNumber: 2,
              },
              artifacts: [],
            },
          };
        }
        return eventFor(request);
      });

      const created = await orchestration.createLocalTask(
        'https://b23.tv/abc123?p=2',
      );
      await orchestration.settle();
      expect(created.ok).toBe(true);
      if (!created.ok) {
        return;
      }
      expect(requests[0]).toMatchObject({
        kind: 'probe-short-link',
        source: 'https://b23.tv/abc123?p=2',
      });
      expect(
        requests
          .slice(1)
          .map((request) =>
            request.kind === 'run-stage' ? request.stage : request.kind,
          )
          .filter((stage) => stage !== 'subtitle' && stage !== 'package'),
      ).toEqual(['environment', 'link', 'material']);
      expect(created.task.dedupeKey).toBe(
        'https://www.bilibili.com/video/BV98765432109?p=2',
      );
      const stored = await tasks.getTask(created.task.id);
      expect(stored?.source.input).toBe('https://b23.tv/abc123?p=2');
      expect(stored?.dedupeKey).toBe(
        'https://www.bilibili.com/video/BV98765432109?p=2',
      );
      expect(stored?.source.bvid).toBe('BV98765432109');
      expect(stored?.source.episodeNumber).toBe(2);
    });

    it('defaults short-link episode to 1 when p is absent (spec local-task-workspace: Short link is expanded by the probe)', async () => {
      const orchestration = createOrchestration(async (request) =>
        request.kind === 'probe-short-link'
          ? probeDone('BV98765432109', 3)
          : eventFor(request),
      );
      const created = await orchestration.createLocalTask(
        'https://b23.tv/abc123',
      );
      await orchestration.settle();
      expect(created.ok).toBe(true);
      if (!created.ok) {
        return;
      }
      expect(created.task.dedupeKey).toBe(
        'https://www.bilibili.com/video/BV98765432109?p=1',
      );
    });

    it('returns the mapped error and creates no task directory when the probe fails (spec local-task-workspace: Short link probe failure)', async () => {
      for (const code of [
        'LINK_PARSE_FAILED',
        'NETWORK_ERROR',
        'BILI23_NOT_FOUND',
      ]) {
        const errorMessage = getDownloadError(code)!;
        const orchestration = createOrchestration(async () => ({
          jobId: 'job',
          kind: 'done',
          ok: false,
          error: errorMessage,
          artifacts: [],
        }));
        const result = await orchestration.createLocalTask(
          'https://b23.tv/abc123',
        );
        await orchestration.settle();
        expect(result).toEqual({
          ok: false,
          code: errorMessage.code,
          message: errorMessage.message,
        });
        expect(await fs.readdir(taskRoot)).toEqual([]);
      }
    });

    it('rejects an invalid short-link p parameter with INVALID_EPISODE (W3)', async () => {
      const orchestration = createOrchestration(async () => {
        throw new Error('probe must not run for invalid p');
      });
      await expect(
        orchestration.createLocalTask('https://b23.tv/abc123?p=0'),
      ).resolves.toMatchObject({ ok: false, code: 'INVALID_EPISODE' });
      expect(await fs.readdir(taskRoot)).toEqual([]);
    });

    it('rejects multiple p parameters on a short link with INVALID_EPISODE (W3)', async () => {
      const orchestration = createOrchestration(async () => {
        throw new Error('probe must not run for invalid p');
      });
      await expect(
        orchestration.createLocalTask('https://b23.tv/abc123?p=1&p=2'),
      ).resolves.toMatchObject({ ok: false, code: 'INVALID_EPISODE' });
      expect(await fs.readdir(taskRoot)).toEqual([]);
    });

    it('runs the short-link probe even while a stage job holds the single-flight lane (design D8)', async () => {
      let release: ((event: Bili23WorkerEvent) => void) | undefined;
      const held = new Promise<Bili23WorkerEvent>((resolve) => {
        release = resolve;
      });
      let jobArrived: (() => void) | undefined;
      const arrived = new Promise<void>((resolve) => {
        jobArrived = resolve;
      });
      const requests: Bili23JobRequest[] = [];
      const orchestration = createOrchestration((request) => {
        requests.push(request);
        if (request.kind === 'probe-short-link') {
          return Promise.resolve(probeDone('BV98765432109'));
        }
        jobArrived?.();
        return held;
      });

      const created = await orchestration.createLocalTask('BV12345678901');
      await arrived;
      expect(requests.map((request) => request.kind)).toEqual(['run-stage']);

      const second = await orchestration.createLocalTask(
        'https://b23.tv/abc123',
      );
      expect(second.ok).toBe(true);
      if (second.ok) {
        expect(second.task.dedupeKey).toBe(
          'https://www.bilibili.com/video/BV98765432109?p=1',
        );
      }
      expect(requests.map((request) => request.kind)).toEqual([
        'run-stage',
        'probe-short-link',
      ]);
      expect((await fs.readdir(taskRoot)).sort()).toEqual(
        [
          created.ok ? created.task.id : '',
          second.ok ? second.task.id : '',
        ].sort(),
      );
      release?.(failure('NETWORK_ERROR'));
      await orchestration.settle();
    });

    it('does not probe for a BV identifier or a canonical URL (spec local-task-workspace: Creation call performs no external invocation)', async () => {
      const requests: Bili23JobRequest[] = [];
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        return eventFor(request);
      });

      await orchestration.createLocalTask('BV12345678901');
      await orchestration.createLocalTask(
        'https://www.bilibili.com/video/BV12345678902?p=2',
      );
      await orchestration.settle();
      expect(
        requests.some((request) => request.kind === 'probe-short-link'),
      ).toBe(false);
    });
  });
});
