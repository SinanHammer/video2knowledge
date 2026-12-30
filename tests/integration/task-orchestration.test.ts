import {
  createDirectTask,
  probePartsSingleEvent,
} from '../helpers/direct-create.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsStore } from '../../src/pipeline/settings-store.js';
import { TaskStore } from '../../src/pipeline/task-store.js';
import {
  buildPackage,
  computeEvidenceFingerprint,
} from '../../src/pipeline/evidence-package.js';
import {
  buildEvidence,
  parseSrt,
} from '../../src/pipeline/subtitle-processor.js';
import { TaskOrchestration } from '../../src/main/task-orchestration.js';
import type {
  Bili23JobRequest,
  Bili23WorkerEvent,
  BiliMetadataPayload,
  DownloadArtifactManifestEntry,
  DownloadErrorInfo,
} from '../../src/shared/download-contracts.js';
import { getDownloadError } from '../../src/shared/download-contracts.js';
import type {
  TaskRecord,
  TaskVideoMetadata,
} from '../../src/shared/task-schema.js';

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
  vi.restoreAllMocks();
  await fs.rm(directory, { recursive: true, force: true });
});

function tick(ms = 2): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(
  predicate: () => boolean | Promise<boolean>,
  timeoutMs = 2000,
): Promise<void> {
  const start = Date.now();
  while (!(await predicate())) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('waitFor timed out');
    }
    await tick();
  }
}

async function createStoredTask(input = 'BV12345678901'): Promise<TaskRecord> {
  const result = await tasks.createTask(input);
  if (!result.ok) {
    throw new Error(`failed to create task: ${result.code}`);
  }
  return result.task;
}

function metadataPayload(
  overrides: Partial<BiliMetadataPayload> = {},
): BiliMetadataPayload {
  return {
    title: '元数据标题',
    tid: 230,
    tidV2: 2096,
    mainCategory: '人工智能',
    subCategory: 'AI学习',
    tags: ['科技猎手', '人工智能'],
    uploader: '测试UP',
    publishedAt: '2026-12-01T00:00:00.000Z',
    durationSeconds: 120,
    stats: { views: 100, likes: 10, danmaku: 5 },
    description: '这是简介',
    pages: [{ episodeNumber: 1, title: '正片', durationSeconds: 120 }],
    collection: null,
    ...overrides,
  };
}

const COLLECTION_FIXTURE = {
  id: 7,
  title: '连载合集',
  sections: [
    {
      title: '第一季',
      episodes: [
        {
          bvid: 'BV1CQt365EzW',
          page: 1,
          title: '第一集',
          durationSeconds: 100,
        },
      ],
    },
  ],
};

function metadataDone(
  overrides: Partial<BiliMetadataPayload> = {},
): Bili23WorkerEvent {
  return {
    jobId: 'job',
    kind: 'done',
    ok: true,
    outcome: { kind: 'fetch-metadata', metadata: metadataPayload(overrides) },
  };
}

function metadataDoneWithRawPayload(metadata: unknown): Bili23WorkerEvent {
  return {
    jobId: 'job',
    kind: 'done',
    ok: true,
    outcome: { kind: 'fetch-metadata', metadata },
  } as unknown as Bili23WorkerEvent;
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
        videoTitle: '测试视频',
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

function probePartsEvent(
  outcome: Record<string, unknown>,
  jobId = 'job',
): Bili23WorkerEvent {
  return {
    jobId,
    kind: 'done',
    ok: true,
    outcome: { kind: 'probe-parts', ...outcome },
  } as unknown as Bili23WorkerEvent;
}

function linkWithMetadata(
  title: string,
  videoTitle: string,
  bvid = 'BV12345678901',
  episodeNumber = 1,
): Bili23WorkerEvent {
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
        videoTitle,
        uploader: 'UP主',
        durationSeconds: 2400,
        bvid,
        episodeNumber,
      },
      artifacts: [],
    },
  };
}

function eventFor(request: Bili23JobRequest): Bili23WorkerEvent {
  const probeParts = probePartsSingleEvent(request);
  if (probeParts) {
    return probeParts;
  }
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

    const created = await createDirectTask(orchestration, 'BV12345678901');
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
        .filter((request) => request.kind !== 'fetch-metadata')
        .map((request) =>
          request.kind === 'run-stage' ? request.stage : request.kind,
        )
        .filter((stage) => stage !== 'subtitle' && stage !== 'package'),
    ).toEqual(['probe-parts', 'environment', 'link', 'material']);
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

    const created = await createDirectTask(orchestration, 'BV12345678901');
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

    const created = await createDirectTask(orchestration, 'BV12345678901');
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

    const created = await createDirectTask(orchestration, 'BV12345678901');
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

    const created = await createDirectTask(orchestration, 'BV12345678901');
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

  it('fails material on SUBTITLE_MISMATCH, stops the chain before subtitle/package, and leaves package untouched', async () => {
    const stagesRun: string[] = [];
    const orchestration = createOrchestration(async (request) => {
      if (request.kind === 'run-stage') {
        stagesRun.push(request.stage);
        if (request.stage === 'material') {
          return failure('SUBTITLE_MISMATCH');
        }
      }
      return eventFor(request);
    });

    const created = await createDirectTask(orchestration, 'BV12345678901');
    await orchestration.settle();
    if (!created.ok) {
      expect.unreachable('task creation must succeed');
    }
    const stored = await tasks.getTask(created.task.id);
    expect(stored).toBeDefined();
    if (!stored) {
      return;
    }
    expect(stageOf(stored, 'material').status).toBe('failed');
    expect(stageOf(stored, 'material').code).toBe('SUBTITLE_MISMATCH');
    expect(stageOf(stored, 'material').retryAction).toContain('重试下载阶段');
    expect(stagesRun).toEqual(['environment', 'link', 'material']);
    expect(stageOf(stored, 'subtitle').status).toBe('pending');
    expect(stageOf(stored, 'package').status).toBe('pending');
    expect(stored.package).toEqual({
      revision: 0,
      evidenceSha256: null,
      generatedAt: null,
    });
    expect(stored.paths.package).toBeNull();
    expect(
      stored.artifacts.some((artifact) => artifact.kind === 'package'),
    ).toBe(false);
    await expect(
      fs.stat(path.join(taskRoot, stored.id, 'package')),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('surfaces the worker diagnostic in the failed stage message', async () => {
    const orchestration = createOrchestration(async (request) => {
      if (request.kind === 'run-stage' && request.stage === 'material') {
        return {
          jobId: 'job',
          kind: 'done',
          ok: false,
          error: {
            ...getDownloadError('DOWNLOAD_FAILED')!,
            diagnostic: 'no allowed media stream URLs',
          },
          artifacts: [],
        };
      }
      return eventFor(request);
    });

    const created = await createDirectTask(orchestration, 'BV12345678901');
    await orchestration.settle();
    if (!created.ok) {
      expect.unreachable('task creation must succeed');
    }
    const stored = await tasks.getTask(created.task.id);
    expect(stored).toBeDefined();
    if (!stored) {
      return;
    }
    expect(stageOf(stored, 'material').status).toBe('failed');
    expect(stageOf(stored, 'material').code).toBe('DOWNLOAD_FAILED');
    expect(stageOf(stored, 'material').message).toBe(
      '下载失败。（no allowed media stream URLs）',
    );
  });

  it('keeps the generic message when the worker failure has no diagnostic', async () => {
    const orchestration = createOrchestration(async (request) => {
      if (request.kind === 'run-stage' && request.stage === 'material') {
        return failure('DOWNLOAD_FAILED');
      }
      return eventFor(request);
    });

    const created = await createDirectTask(orchestration, 'BV12345678901');
    await orchestration.settle();
    if (!created.ok) {
      expect.unreachable('task creation must succeed');
    }
    const stored = await tasks.getTask(created.task.id);
    expect(stored).toBeDefined();
    if (!stored) {
      return;
    }
    expect(stageOf(stored, 'material').message).toBe('下载失败。');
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
    const orchestration = createOrchestration((request) => {
      const probeParts = probePartsSingleEvent(request);
      if (probeParts) {
        return Promise.resolve(probeParts);
      }
      return new Promise<Bili23WorkerEvent>((resolve) => {
        pending.push({ request, resolve });
        firstJobArrived?.();
      });
    });

    const created = await createDirectTask(orchestration, 'BV12345678901');
    if (!created.ok) {
      return;
    }
    await arrived;

    const busy = await orchestration.retryStage(created.task.id, 'link');
    expect(busy).toMatchObject({ ok: false, code: 'STAGE_BUSY' });

    const other = await createDirectTask(orchestration, 'BV12345678902');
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
    const orchestration = createOrchestration(async (request) => {
      const probeParts = probePartsSingleEvent(request);
      if (probeParts) {
        return probeParts;
      }
      throw new Error('worker died');
    });
    const created = await createDirectTask(orchestration, 'BV12345678901');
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

  it('assigns a fresh attempt directory on material retry and cleans up old attempts on success (spec R3: Retry uses a fresh attempt directory)', async () => {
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
    // Old attempt-001 should be cleaned up on success
    expect(
      stored?.artifacts.find(
        (artifact) => artifact.path === 'source/attempt-001/half.mp4',
      ),
    ).toBeUndefined();
    // attempt-001 directory should be deleted
    const attempt001Path = path.join(taskDir, 'attempt-001');
    await expect(fs.stat(attempt001Path)).rejects.toThrow();
    // Current attempt-002 should exist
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
    // Old attempt-001 should be cleaned up on success
    const stored = await tasks.getTask(seeded.id);
    const attempt001Path = path.join(taskDir, 'attempt-001');
    await expect(fs.stat(attempt001Path)).rejects.toThrow();
    expect(stored && stored.paths.source).toBe('source/attempt-002');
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
          return probeDone('BV98765432109', 2);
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
                videoTitle: '测试视频',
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

      const created = await createDirectTask(
        orchestration,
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
        episodeNumber: 2,
        episodeSpecified: true,
      });
      expect(
        requests
          .slice(1)
          .filter((request) => request.kind !== 'fetch-metadata')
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

    it('uses the explicit episode resolved by probe-parts when the short link has no p', async () => {
      const requests: Bili23JobRequest[] = [];
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        if (request.kind === 'probe-parts') {
          return {
            jobId: request.jobId,
            kind: 'done',
            ok: true,
            outcome: {
              kind: 'probe-parts',
              mode: 'explicit',
              bvid: 'BV98765432109',
              episodeNumber: 3,
            },
          };
        }
        return eventFor(request);
      });
      const created = await createDirectTask(
        orchestration,
        'https://b23.tv/abc123',
      );
      await orchestration.settle();
      expect(created.ok).toBe(true);
      if (!created.ok) {
        return;
      }
      expect(requests[0]).toMatchObject({
        kind: 'probe-parts',
        sourceType: 'short-link',
        source: 'https://b23.tv/abc123',
      });
      expect(requests[0]).not.toHaveProperty('episodeSpecified');
      expect(created.task.dedupeKey).toBe(
        'https://www.bilibili.com/video/BV98765432109?p=3',
      );
      expect(created.task.source.episodeNumber).toBe(3);
      expect(created.task.source.input).toBe('https://b23.tv/abc123');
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
        const result = await createDirectTask(
          orchestration,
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
        createDirectTask(orchestration, 'https://b23.tv/abc123?p=0'),
      ).resolves.toMatchObject({ ok: false, code: 'INVALID_EPISODE' });
      expect(await fs.readdir(taskRoot)).toEqual([]);
    });

    it('rejects multiple p parameters on a short link with INVALID_EPISODE (W3)', async () => {
      const orchestration = createOrchestration(async () => {
        throw new Error('probe must not run for invalid p');
      });
      await expect(
        createDirectTask(orchestration, 'https://b23.tv/abc123?p=1&p=2'),
      ).resolves.toMatchObject({ ok: false, code: 'INVALID_EPISODE' });
      expect(await fs.readdir(taskRoot)).toEqual([]);
    });

    it('runs the pre-create probe even while a stage job holds the single-flight lane (design D8)', async () => {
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
        if (request.kind === 'probe-parts') {
          return Promise.resolve({
            jobId: request.jobId,
            kind: 'done',
            ok: true,
            outcome: {
              kind: 'probe-parts',
              mode: 'single',
              bvid:
                request.sourceType === 'bvid' ? request.bvid : 'BV98765432109',
              episodeNumber: 1,
            },
          });
        }
        jobArrived?.();
        return held;
      });

      const created = await createDirectTask(orchestration, 'BV12345678901');
      await arrived;
      expect(requests.map((request) => request.kind)).toEqual([
        'probe-parts',
        'run-stage',
      ]);

      const second = await createDirectTask(
        orchestration,
        'https://b23.tv/abc123',
      );
      expect(second.ok).toBe(true);
      if (second.ok) {
        expect(second.task.dedupeKey).toBe(
          'https://www.bilibili.com/video/BV98765432109?p=1',
        );
      }
      expect(requests.map((request) => request.kind)).toEqual([
        'probe-parts',
        'run-stage',
        'probe-parts',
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

    it('probes a BV or full URL without p but skips probing when p is explicit', async () => {
      const requests: Bili23JobRequest[] = [];
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        return eventFor(request);
      });

      await createDirectTask(orchestration, 'BV12345678901');
      await createDirectTask(
        orchestration,
        'https://www.bilibili.com/video/BV12345678902?p=2',
      );
      await orchestration.settle();
      const probes = requests.filter(
        (request) =>
          request.kind === 'probe-parts' || request.kind === 'probe-short-link',
      );
      expect(probes).toHaveLength(1);
      expect(probes[0]).toMatchObject({
        kind: 'probe-parts',
        sourceType: 'bvid',
        bvid: 'BV12345678901',
      });
      expect(
        (await tasks.listTasks()).tasks.some(
          (task) =>
            task.canonicalUrl ===
            'https://www.bilibili.com/video/BV12345678902?p=2',
        ),
      ).toBe(true);
    });
  });

  describe('part selection probing', () => {
    it('probes no-p BV, full URL and short link and creates single-P tasks with p=1', async () => {
      const cases = [
        {
          input: 'BV12345678901',
          expected: {
            kind: 'probe-parts',
            sourceType: 'bvid',
            bvid: 'BV12345678901',
          },
          bvid: 'BV12345678901',
        },
        {
          input: 'https://www.bilibili.com/video/BV12345678902',
          expected: {
            kind: 'probe-parts',
            sourceType: 'bvid',
            bvid: 'BV12345678902',
          },
          bvid: 'BV12345678902',
        },
        {
          input: 'https://b23.tv/abc123',
          expected: {
            kind: 'probe-parts',
            sourceType: 'short-link',
            source: 'https://b23.tv/abc123',
          },
          bvid: 'BV12345678903',
        },
      ];
      for (const testCase of cases) {
        const before = (await tasks.listTasks()).tasks.length;
        const probes: Bili23JobRequest[] = [];
        const orchestration = createOrchestration(async (request) => {
          if (request.kind === 'probe-parts') {
            probes.push(request);
            expect((await tasks.listTasks()).tasks.length).toBe(before);
            return {
              jobId: request.jobId,
              kind: 'done',
              ok: true,
              outcome: {
                kind: 'probe-parts',
                mode: 'single',
                bvid: testCase.bvid,
                episodeNumber: 1,
              },
            };
          }
          return eventFor(request);
        });

        const created = await createDirectTask(orchestration, testCase.input);
        expect(created.ok).toBe(true);
        if (!created.ok) {
          continue;
        }
        expect(probes).toHaveLength(1);
        expect(probes[0]).toMatchObject(testCase.expected);
        expect(created.task.dedupeKey).toBe(
          `https://www.bilibili.com/video/${testCase.bvid}?p=1`,
        );
        expect(created.task.source).toMatchObject({
          input: testCase.input,
          bvid: testCase.bvid,
          episodeNumber: 1,
        });
        await orchestration.settle();
      }
    });

    it('returns a multi-part selection without creating a task or starting the chain', async () => {
      const selection = {
        bvid: 'BV12345678901',
        videoTitle: '多 P 视频',
        pages: [
          { episodeNumber: 1, title: '第一讲', durationSeconds: 100 },
          { episodeNumber: 2, title: '第二讲', durationSeconds: 200 },
        ],
      };
      for (const input of [
        'BV12345678901',
        'https://www.bilibili.com/video/BV12345678901',
        'https://b23.tv/abc123',
      ]) {
        const requests: Bili23JobRequest[] = [];
        const orchestration = createOrchestration(async (request) => {
          requests.push(request);
          if (request.kind !== 'probe-parts') {
            throw new Error('unexpected job after selection');
          }
          return probePartsEvent(
            {
              mode: 'parts',
              bvid: selection.bvid,
              videoTitle: selection.videoTitle,
              pages: selection.pages,
            },
            request.jobId,
          );
        });

        const result = await orchestration.createLocalTask(input);
        expect(result).toEqual({ ok: true, selection });
        expect(await fs.readdir(taskRoot)).toEqual([]);
        expect(requests).toHaveLength(1);
        await orchestration.settle();
        expect(requests).toHaveLength(1);
      }
    });

    it('returns ROOT_UNAVAILABLE before probing when the task root is unavailable', async () => {
      await fs.rm(taskRoot, { recursive: true, force: true });
      let calls = 0;
      const orchestration = createOrchestration(async () => {
        calls += 1;
        throw new Error('probe must not run');
      });
      const expected = {
        ok: false,
        code: 'ROOT_UNAVAILABLE',
        message: getDownloadError('ROOT_UNAVAILABLE')!.message,
      };

      await expect(
        orchestration.createLocalTask('BV12345678901'),
      ).resolves.toEqual(expected);
      await expect(
        orchestration.createLocalTask('https://b23.tv/abc123'),
      ).resolves.toEqual(expected);
      await expect(
        orchestration.createLocalTaskPart('BV12345678901', 2),
      ).resolves.toEqual(expected);
      expect(calls).toBe(0);
      await expect(fs.stat(taskRoot)).rejects.toMatchObject({ code: 'ENOENT' });
    });

    it('maps probe failures and crashes without creating tasks or retrying', async () => {
      for (const input of ['BV12345678901', 'https://b23.tv/abc123']) {
        for (const code of [
          'NETWORK_ERROR',
          'LINK_PARSE_FAILED',
          'WORKER_TIMEOUT',
        ]) {
          let calls = 0;
          const orchestration = createOrchestration(async (request) => {
            calls += 1;
            return { ...failure(code), jobId: request.jobId };
          });
          const errorMessage = getDownloadError(code)!;
          const result = await createDirectTask(orchestration, input);
          await orchestration.settle();
          expect(result).toEqual({
            ok: false,
            code: errorMessage.code,
            message: errorMessage.message,
          });
          expect(calls).toBe(1);
          expect(await fs.readdir(taskRoot)).toEqual([]);
        }
      }

      let crashedCalls = 0;
      const crashed = createOrchestration(async () => {
        crashedCalls += 1;
        throw new Error('worker died during probe');
      });
      await expect(createDirectTask(crashed, 'BV12345678901')).resolves.toEqual(
        {
          ok: false,
          code: 'WORKER_CRASHED',
          message: getDownloadError('WORKER_CRASHED')!.message,
        },
      );
      expect(crashedCalls).toBe(1);
      expect(await fs.readdir(taskRoot)).toEqual([]);
    });

    it('rejects malformed probe-parts outcomes with LINK_PARSE_FAILED and creates no task', async () => {
      const page = {
        episodeNumber: 1,
        title: '第一讲',
        durationSeconds: 100,
      };
      const invalidOutcomes: Array<Record<string, unknown>> = [
        { kind: 'probe-short-link', bvid: 'BV12345678901', episodeNumber: 1 },
        { mode: 'single', bvid: 'bad', episodeNumber: 1 },
        { mode: 'single', bvid: 'BV99999999999', episodeNumber: 1 },
        { mode: 'single', bvid: 'BV12345678901', episodeNumber: 0 },
        { mode: 'single', bvid: 'BV12345678901', episodeNumber: 1.5 },
        { mode: 'explicit', bvid: 'BV12345678901' },
        { mode: 'other', bvid: 'BV12345678901', episodeNumber: 1 },
        {
          mode: 'parts',
          bvid: 'BV12345678901',
          videoTitle: '   ',
          pages: [page],
        },
        { mode: 'parts', bvid: 'BV12345678901', pages: [page] },
        {
          mode: 'parts',
          bvid: 'BV12345678901',
          videoTitle: '多 P 视频',
          pages: [],
        },
        {
          mode: 'parts',
          bvid: 'BV12345678901',
          videoTitle: '多 P 视频',
          pages: [
            { ...page, episodeNumber: 2 },
            { ...page, episodeNumber: 1 },
          ],
        },
        {
          mode: 'parts',
          bvid: 'BV12345678901',
          videoTitle: '多 P 视频',
          pages: [page, page],
        },
        {
          mode: 'parts',
          bvid: 'BV12345678901',
          videoTitle: '多 P 视频',
          pages: [{ ...page, episodeNumber: 0 }],
        },
        {
          mode: 'parts',
          bvid: 'BV12345678901',
          videoTitle: '多 P 视频',
          pages: [{ ...page, title: '  ' }],
        },
        {
          mode: 'parts',
          bvid: 'BV12345678901',
          videoTitle: '多 P 视频',
          pages: [{ ...page, durationSeconds: 0 }],
        },
        {
          mode: 'parts',
          bvid: 'BV12345678901',
          videoTitle: '多 P 视频',
          pages: [{ ...page, durationSeconds: null }],
        },
        {
          mode: 'parts',
          bvid: 'BV12345678901',
          videoTitle: '多 P 视频',
          pages: [null],
        },
      ];

      for (const [index, outcome] of invalidOutcomes.entries()) {
        const orchestration = createOrchestration(
          async (request) =>
            ({
              jobId: request.jobId,
              kind: 'done',
              ok: true,
              outcome: { kind: 'probe-parts', ...outcome },
            }) as unknown as Bili23WorkerEvent,
        );
        const result = await createDirectTask(orchestration, 'BV12345678901');
        expect(result, `invalid outcome #${index}`).toEqual({
          ok: false,
          code: 'LINK_PARSE_FAILED',
          message: getDownloadError('LINK_PARSE_FAILED')!.message,
        });
        expect(await fs.readdir(taskRoot)).toEqual([]);
      }
    });
  });

  describe('part creation', () => {
    it('creates a non-short-link part locally with original input, target p and starts the chain', async () => {
      for (const [input, episodeNumber] of [
        ['BV12345678901', 2],
        ['https://www.bilibili.com/video/BV12345678901?p=1', 3],
      ] as const) {
        const requests: Bili23JobRequest[] = [];
        const orchestration = createOrchestration(async (request) => {
          requests.push(request);
          return eventFor(request);
        });
        const created = await orchestration.createLocalTaskPart(
          input,
          episodeNumber,
        );
        expect(created.ok).toBe(true);
        if (!created.ok) {
          continue;
        }
        expect(created.created).toBe(true);
        const canonicalUrl = `https://www.bilibili.com/video/BV12345678901?p=${episodeNumber}`;
        expect(created.task.dedupeKey).toBe(canonicalUrl);
        expect(created.task.source).toMatchObject({
          input,
          canonicalUrl,
          bvid: 'BV12345678901',
          episodeNumber,
        });
        await orchestration.settle();
        expect(
          requests.some(
            (request) =>
              request.kind === 'probe-parts' ||
              request.kind === 'probe-short-link',
          ),
        ).toBe(false);
        expect(
          requests
            .filter((request) => request.kind === 'run-stage')
            .map((request) =>
              request.kind === 'run-stage' ? request.stage : '',
            ),
        ).toContain('environment');
      }
    });

    it('rejects invalid episode numbers without probing or creating', async () => {
      let calls = 0;
      const orchestration = createOrchestration(async () => {
        calls += 1;
        throw new Error('must not run');
      });
      for (const episodeNumber of [
        0,
        -1,
        1.5,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.MAX_SAFE_INTEGER + 1,
      ]) {
        await expect(
          orchestration.createLocalTaskPart('BV12345678901', episodeNumber),
        ).resolves.toEqual({
          ok: false,
          code: 'INVALID_EPISODE',
          message: '分 P 序号必须是大于 0 的整数。',
        });
      }
      expect(calls).toBe(0);
      expect(await fs.readdir(taskRoot)).toEqual([]);
    });

    it('reuses an existing part task without modifying task.json or source.input', async () => {
      const orchestration = createOrchestration(async (request) =>
        eventFor(request),
      );
      const first = await orchestration.createLocalTaskPart('BV12345678901', 2);
      expect(first.ok).toBe(true);
      if (!first.ok) {
        return;
      }
      await orchestration.settle();
      const taskFile = path.join(taskRoot, first.task.id, 'task.json');
      const before = await fs.readFile(taskFile, 'utf8');

      const second = await orchestration.createLocalTaskPart(
        'https://www.bilibili.com/video/BV12345678901?p=1',
        2,
      );
      expect(second).toMatchObject({
        ok: true,
        created: false,
        task: { id: first.task.id },
      });
      expect(await fs.readFile(taskFile, 'utf8')).toBe(before);
      expect((await tasks.getTask(first.task.id))?.source.input).toBe(
        'BV12345678901',
      );
      await orchestration.settle();
    });

    it('does not queue or rewrite a reused part task from createLocalTaskPart', async () => {
      const seeded = await tasks.createTask(
        'https://www.bilibili.com/video/BV12345678901?p=2',
      );
      if (!seeded.ok) {
        return;
      }
      const taskFile = path.join(taskRoot, seeded.task.id, 'task.json');
      const before = await fs.readFile(taskFile, 'utf8');
      const requests: Bili23JobRequest[] = [];
      const updateSpy = vi.spyOn(tasks, 'updateTask');
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        return eventFor(request);
      });

      const reused = await orchestration.createLocalTaskPart(
        'BV12345678901',
        2,
      );
      expect(reused).toMatchObject({
        ok: true,
        created: false,
        task: { id: seeded.task.id },
      });
      await tick(10);
      await orchestration.settle();

      expect(requests).toEqual([]);
      expect(updateSpy).not.toHaveBeenCalled();
      expect(await fs.readFile(taskFile, 'utf8')).toBe(before);
    });

    it('does not queue or rewrite a reused task from createLocalTask with explicit p', async () => {
      const input = 'https://www.bilibili.com/video/BV12345678902?p=2';
      const seeded = await tasks.createTask(input);
      if (!seeded.ok) {
        return;
      }
      const taskFile = path.join(taskRoot, seeded.task.id, 'task.json');
      const before = await fs.readFile(taskFile, 'utf8');
      const requests: Bili23JobRequest[] = [];
      const updateSpy = vi.spyOn(tasks, 'updateTask');
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        return eventFor(request);
      });

      const reused = await orchestration.createLocalTask(input);
      expect(reused).toMatchObject({
        ok: true,
        created: false,
        task: { id: seeded.task.id },
      });
      await tick(10);
      await orchestration.settle();

      expect(requests).toEqual([]);
      expect(updateSpy).not.toHaveBeenCalled();
      expect(await fs.readFile(taskFile, 'utf8')).toBe(before);
    });

    it('does not queue or rewrite a reused task from the form target-creation path', async () => {
      const seeded = await tasks.createTask(
        'https://www.bilibili.com/video/BV12345678903?p=1',
      );
      if (!seeded.ok) {
        return;
      }
      const taskFile = path.join(taskRoot, seeded.task.id, 'task.json');
      const before = await fs.readFile(taskFile, 'utf8');
      const requests: Bili23JobRequest[] = [];
      const updateSpy = vi.spyOn(tasks, 'updateTask');
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        const probeParts = probePartsSingleEvent(request);
        if (probeParts) {
          return probeParts;
        }
        return eventFor(request);
      });

      const reused = await createDirectTask(orchestration, 'BV12345678903');
      expect(reused).toMatchObject({
        ok: true,
        created: false,
        task: { id: seeded.task.id },
      });
      await tick(10);
      await orchestration.settle();

      expect(requests).toEqual([
        expect.objectContaining({
          kind: 'probe-parts',
          bvid: 'BV12345678903',
        }),
      ]);
      expect(updateSpy).not.toHaveBeenCalled();
      expect(await fs.readFile(taskFile, 'utf8')).toBe(before);
    });

    it('keeps an existing short-link part task record unchanged and unqueued on reuse', async () => {
      const originalInput = 'https://www.bilibili.com/video/BV98765432109?p=2';
      const seeded = await tasks.createTask(originalInput);
      if (!seeded.ok) {
        return;
      }
      const taskFile = path.join(taskRoot, seeded.task.id, 'task.json');
      const before = await fs.readFile(taskFile, 'utf8');
      const requests: Bili23JobRequest[] = [];
      const updateSpy = vi.spyOn(tasks, 'updateTask');
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        if (request.kind === 'probe-short-link') {
          return probeDone('BV98765432109', 2);
        }
        return eventFor(request);
      });

      const reused = await createDirectTask(
        orchestration,
        'https://b23.tv/second?p=2',
      );
      expect(reused).toMatchObject({
        ok: true,
        created: false,
        task: {
          id: seeded.task.id,
          source: { input: originalInput },
        },
      });
      await tick(10);
      await orchestration.settle();

      expect(requests).toEqual([
        expect.objectContaining({
          kind: 'probe-short-link',
          source: 'https://b23.tv/second?p=2',
          episodeSpecified: true,
        }),
      ]);
      expect(updateSpy).not.toHaveBeenCalled();
      expect(await fs.readFile(taskFile, 'utf8')).toBe(before);
      expect((await tasks.getTask(seeded.task.id))?.source.input).toBe(
        originalInput,
      );
    });

    it('resolves short-link part creation through probe-short-link with episodeSpecified true', async () => {
      const requests: Bili23JobRequest[] = [];
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        if (request.kind === 'probe-short-link') {
          return probeDone('BV98765432109', 2);
        }
        return eventFor(request);
      });
      const created = await orchestration.createLocalTaskPart(
        'https://b23.tv/abc123',
        2,
      );
      expect(created.ok).toBe(true);
      if (!created.ok) {
        return;
      }
      expect(created.created).toBe(true);
      expect(created.task.dedupeKey).toBe(
        'https://www.bilibili.com/video/BV98765432109?p=2',
      );
      expect(created.task.source).toMatchObject({
        input: 'https://b23.tv/abc123',
        bvid: 'BV98765432109',
        episodeNumber: 2,
      });
      expect(requests[0]).toMatchObject({
        kind: 'probe-short-link',
        source: 'https://b23.tv/abc123',
        episodeNumber: 2,
        episodeSpecified: true,
      });
      await orchestration.settle();
    });

    it('maps short-link part probe failures and malformed outcomes without creating a task', async () => {
      for (const code of [
        'LINK_PARSE_FAILED',
        'NETWORK_ERROR',
        'EPISODE_NOT_FOUND',
        'WORKER_TIMEOUT',
      ]) {
        const requests: Bili23JobRequest[] = [];
        const orchestration = createOrchestration(async (request) => {
          requests.push(request);
          return { ...failure(code), jobId: request.jobId };
        });
        const errorMessage = getDownloadError(code)!;
        await expect(
          orchestration.createLocalTaskPart('https://b23.tv/abc123', 2),
        ).resolves.toEqual({
          ok: false,
          code: errorMessage.code,
          message: errorMessage.message,
        });
        expect(requests).toHaveLength(1);
        expect(await fs.readdir(taskRoot)).toEqual([]);
      }

      const malformed = [
        probeDone('BV98765432109', 3),
        probePartsEvent({
          mode: 'single',
          bvid: 'BV98765432109',
          episodeNumber: 2,
        }),
        probeDone('bad', 2),
      ];
      for (const event of malformed) {
        const orchestration = createOrchestration(async () => event);
        await expect(
          orchestration.createLocalTaskPart('https://b23.tv/abc123', 2),
        ).resolves.toEqual({
          ok: false,
          code: 'LINK_PARSE_FAILED',
          message: getDownloadError('LINK_PARSE_FAILED')!.message,
        });
        expect(await fs.readdir(taskRoot)).toEqual([]);
      }
    });
  });

  describe('batch part creation', () => {
    it('creates missing parts in ascending order, reuses existing parts and queues only new tasks', async () => {
      const seeded = await tasks.createTask(
        'https://www.bilibili.com/video/BV12345678901?p=1',
      );
      if (!seeded.ok) {
        throw new Error('failed to seed P1 task');
      }
      const p1File = path.join(taskRoot, seeded.task.id, 'task.json');
      const p1Before = await fs.readFile(p1File, 'utf8');
      const requests: Bili23JobRequest[] = [];
      let active = 0;
      let maxActive = 0;
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        if (request.kind === 'run-stage') {
          active += 1;
          maxActive = Math.max(maxActive, active);
          await tick(1);
          active -= 1;
        }
        return eventFor(request);
      });

      const result = await orchestration.createLocalTaskParts(
        'BV12345678901',
        [5, 1, 2],
      );
      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }
      expect(result.results.map((entry) => entry.episodeNumber)).toEqual([
        1, 2, 5,
      ]);
      expect(result.results.map((entry) => entry.status)).toEqual([
        'reused',
        'created',
        'created',
      ]);
      const reused = result.results[0]!;
      expect(reused.status).not.toBe('failed');
      if (reused.status === 'failed') {
        return;
      }
      expect(reused.task.id).toBe(seeded.task.id);
      const createdIds: string[] = [];
      for (const entry of result.results) {
        expect(entry.status).not.toBe('failed');
        if (entry.status === 'failed') {
          return;
        }
        const canonicalUrl = `https://www.bilibili.com/video/BV12345678901?p=${entry.episodeNumber}`;
        expect(entry.task.dedupeKey).toBe(canonicalUrl);
        expect(entry.task.source.canonicalUrl).toBe(canonicalUrl);
        expect(entry.task.source.episodeNumber).toBe(entry.episodeNumber);
        if (entry.status === 'created') {
          expect(entry.task.source.input).toBe(canonicalUrl);
          createdIds.push(entry.task.id);
        }
      }
      expect(createdIds).toHaveLength(2);

      await orchestration.settle();
      expect(maxActive).toBe(1);
      const envJobs = requests.filter(
        (request) =>
          request.kind === 'run-stage' && request.stage === 'environment',
      );
      expect(
        envJobs.map((request) =>
          request.kind === 'run-stage' ? request.canonicalUrl : '',
        ),
      ).toEqual([
        'https://www.bilibili.com/video/BV12345678901?p=2',
        'https://www.bilibili.com/video/BV12345678901?p=5',
      ]);
      expect(await fs.readFile(p1File, 'utf8')).toBe(p1Before);
      const listed = await tasks.listTasks();
      expect(listed.tasks.map((task) => task.canonicalUrl).sort()).toEqual([
        'https://www.bilibili.com/video/BV12345678901?p=1',
        'https://www.bilibili.com/video/BV12345678901?p=2',
        'https://www.bilibili.com/video/BV12345678901?p=5',
      ]);
    });

    it('rejects invalid bvid and episode lists before touching the store or queue', async () => {
      const createSpy = vi.spyOn(tasks, 'createTask');
      let jobCalls = 0;
      const orchestration = createOrchestration(async () => {
        jobCalls += 1;
        throw new Error('must not run');
      });
      const invalidBvids: unknown[] = [
        '',
        '   ',
        'bad',
        'BV!',
        'BV12345678901?p=1',
        'https://www.bilibili.com/video/BV12345678901',
        123,
        null,
        undefined,
      ];
      for (const bvid of invalidBvids) {
        await expect(
          orchestration.createLocalTaskParts(bvid as string, [1]),
        ).resolves.toMatchObject({ ok: false, code: 'INVALID_BVID' });
      }
      const invalidEpisodes: unknown[] = [
        [],
        [2, 2],
        [1, 2, 1],
        [0],
        [-1],
        [1.5],
        [Number.NaN],
        [Number.POSITIVE_INFINITY],
        [Number.MAX_SAFE_INTEGER + 1],
        ['2'],
        null,
        undefined,
        2,
      ];
      for (const episodes of invalidEpisodes) {
        await expect(
          orchestration.createLocalTaskParts(
            'BV12345678901',
            episodes as number[],
          ),
        ).resolves.toMatchObject({ ok: false, code: 'INVALID_EPISODE' });
      }
      expect(createSpy).not.toHaveBeenCalled();
      expect(jobCalls).toBe(0);
      expect(await fs.readdir(taskRoot)).toEqual([]);
    });

    it('returns ROOT_UNAVAILABLE before creating any part when the task root is unavailable', async () => {
      await fs.rm(taskRoot, { recursive: true, force: true });
      const createSpy = vi.spyOn(tasks, 'createTask');
      let jobCalls = 0;
      const orchestration = createOrchestration(async () => {
        jobCalls += 1;
        throw new Error('must not run');
      });
      const expected = {
        ok: false,
        code: 'ROOT_UNAVAILABLE',
        message: getDownloadError('ROOT_UNAVAILABLE')!.message,
      };

      await expect(
        orchestration.createLocalTaskParts('BV12345678901', [1, 2]),
      ).resolves.toEqual(expected);
      expect(createSpy).not.toHaveBeenCalled();
      expect(jobCalls).toBe(0);
      await expect(fs.stat(taskRoot)).rejects.toMatchObject({ code: 'ENOENT' });
    });

    it('isolates per-part failures, preserves created tasks and retries only failed parts', async () => {
      const requests: Bili23JobRequest[] = [];
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        return eventFor(request);
      });
      const originalCreate = tasks.createTask.bind(tasks);
      const createSpy = vi
        .spyOn(tasks, 'createTask')
        .mockImplementation(async (input, now, target) => {
          if (target?.episodeNumber === 3) {
            return {
              ok: false,
              code: 'TASK_DIRECTORY_FAILED',
              message: 'write failed',
            };
          }
          if (target?.episodeNumber === 4) {
            throw new Error('disk exploded');
          }
          return originalCreate(input, now, target);
        });

      const first = await orchestration.createLocalTaskParts(
        'BV12345678901',
        [5, 3, 2, 4],
      );
      expect(first.ok).toBe(true);
      if (!first.ok) {
        return;
      }
      expect(
        first.results.map((entry) => [entry.episodeNumber, entry.status]),
      ).toEqual([
        [2, 'created'],
        [3, 'failed'],
        [4, 'failed'],
        [5, 'created'],
      ]);
      expect(first.results[1]).toMatchObject({
        episodeNumber: 3,
        status: 'failed',
        code: 'TASK_DIRECTORY_FAILED',
        message: 'write failed',
      });
      expect(first.results[2]).toMatchObject({
        episodeNumber: 4,
        status: 'failed',
        code: 'TASK_DIRECTORY_FAILED',
        message: 'disk exploded',
      });
      const created2 = first.results[0]!;
      const created5 = first.results[3]!;
      if (created2.status === 'failed' || created5.status === 'failed') {
        return;
      }
      await tick(10);
      await orchestration.settle();
      expect(
        requests.some(
          (request) =>
            request.kind === 'run-stage' &&
            request.canonicalUrl.includes('?p=3'),
        ),
      ).toBe(false);
      expect(
        requests.some(
          (request) =>
            request.kind === 'run-stage' &&
            request.canonicalUrl.includes('?p=4'),
        ),
      ).toBe(false);
      const listed = await tasks.listTasks();
      expect(listed.tasks.map((task) => task.canonicalUrl).sort()).toEqual([
        'https://www.bilibili.com/video/BV12345678901?p=2',
        'https://www.bilibili.com/video/BV12345678901?p=5',
      ]);

      createSpy.mockRestore();
      const requestsBeforeRetry = requests.length;
      const retry = await orchestration.createLocalTaskParts(
        'BV12345678901',
        [2, 3, 4, 5],
      );
      expect(retry.ok).toBe(true);
      if (!retry.ok) {
        return;
      }
      expect(
        retry.results.map((entry) => [entry.episodeNumber, entry.status]),
      ).toEqual([
        [2, 'reused'],
        [3, 'created'],
        [4, 'created'],
        [5, 'reused'],
      ]);
      const [retry2, , , retry5] = retry.results;
      if (retry2?.status === 'failed' || retry5?.status === 'failed') {
        return;
      }
      if (retry2 && retry5) {
        expect(retry2.task.id).toBe(created2.task.id);
        expect(retry5.task.id).toBe(created5.task.id);
      }
      await orchestration.settle();
      const retryEnvJobs = requests
        .slice(requestsBeforeRetry)
        .filter(
          (request) =>
            request.kind === 'run-stage' && request.stage === 'environment',
        )
        .map((request) =>
          request.kind === 'run-stage' ? request.canonicalUrl : '',
        );
      expect(retryEnvJobs).toEqual([
        'https://www.bilibili.com/video/BV12345678901?p=3',
        'https://www.bilibili.com/video/BV12345678901?p=4',
      ]);
      const listedAfterRetry = await tasks.listTasks();
      expect(listedAfterRetry.tasks).toHaveLength(4);
    });

    it('marks remaining parts ROOT_UNAVAILABLE when the root is lost midway and keeps earlier successes', async () => {
      const requests: Bili23JobRequest[] = [];
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        return eventFor(request);
      });
      const originalCreate = tasks.createTask.bind(tasks);
      let rootLost = false;
      const createSpy = vi
        .spyOn(tasks, 'createTask')
        .mockImplementation(async (input, now, target) => {
          if (rootLost) {
            return {
              ok: false,
              code: 'ROOT_UNAVAILABLE',
              message: 'root offline',
            };
          }
          const result = await originalCreate(input, now, target);
          if (target?.episodeNumber === 2) {
            rootLost = true;
          }
          return result;
        });

      const result = await orchestration.createLocalTaskParts(
        'BV12345678901',
        [2, 3, 5],
      );
      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }
      expect(
        result.results.map((entry) => [entry.episodeNumber, entry.status]),
      ).toEqual([
        [2, 'created'],
        [3, 'failed'],
        [5, 'failed'],
      ]);
      expect(result.results[1]).toMatchObject({
        episodeNumber: 3,
        status: 'failed',
        code: 'ROOT_UNAVAILABLE',
        message: 'root offline',
      });
      expect(result.results[2]).toMatchObject({
        episodeNumber: 5,
        status: 'failed',
        code: 'ROOT_UNAVAILABLE',
        message: 'root offline',
      });
      const created = result.results[0]!;
      if (created.status === 'failed') {
        return;
      }
      await tick(10);
      await orchestration.settle();
      const listed = await tasks.listTasks();
      expect(listed.tasks.map((task) => task.canonicalUrl)).toEqual([
        'https://www.bilibili.com/video/BV12345678901?p=2',
      ]);
      expect(
        await fs.readFile(
          path.join(taskRoot, created.task.id, 'task.json'),
          'utf8',
        ),
      ).toContain('BV12345678901');
      expect(
        requests.some(
          (request) =>
            request.kind === 'run-stage' &&
            (request.canonicalUrl.includes('?p=3') ||
              request.canonicalUrl.includes('?p=5')),
        ),
      ).toBe(false);
      createSpy.mockRestore();
    });

    it('reuses parts on repeated batch submission without rewriting task files or queueing again', async () => {
      const requests: Bili23JobRequest[] = [];
      const updateSpy = vi.spyOn(tasks, 'updateTask');
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        return eventFor(request);
      });
      const first = await orchestration.createLocalTaskParts(
        'BV12345678901',
        [2, 3],
      );
      expect(first.ok).toBe(true);
      if (!first.ok) {
        return;
      }
      await orchestration.settle();
      const firstTasks = first.results.map((entry) => {
        if (entry.status === 'failed') {
          throw new Error('unexpected failure');
        }
        return entry.task;
      });
      const taskFiles = firstTasks.map((task) =>
        path.join(taskRoot, task.id, 'task.json'),
      );
      const before = await Promise.all(
        taskFiles.map((file) => fs.readFile(file, 'utf8')),
      );
      const requestCount = requests.length;
      updateSpy.mockClear();

      const second = await orchestration.createLocalTaskParts(
        'BV12345678901',
        [3, 2],
      );
      expect(second.ok).toBe(true);
      if (!second.ok) {
        return;
      }
      expect(
        second.results.map((entry) => [entry.episodeNumber, entry.status]),
      ).toEqual([
        [2, 'reused'],
        [3, 'reused'],
      ]);
      const secondTasks = second.results.map((entry) => {
        if (entry.status === 'failed') {
          throw new Error('unexpected failure');
        }
        return entry.task;
      });
      expect(secondTasks.map((task) => task.id)).toEqual(
        firstTasks.map((task) => task.id),
      );
      await tick(10);
      await orchestration.settle();
      expect(requests).toHaveLength(requestCount);
      expect(updateSpy).not.toHaveBeenCalled();
      for (const [index, file] of taskFiles.entries()) {
        expect(await fs.readFile(file, 'utf8')).toBe(before[index]);
      }
      expect((await tasks.listTasks()).tasks).toHaveLength(2);
    });

    it('keeps concurrent single and batch submissions for the same parts idempotent', async () => {
      const requests: Bili23JobRequest[] = [];
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        return eventFor(request);
      });
      const startSpy = vi.spyOn(
        orchestration as unknown as {
          startChainWhenIdle: (...args: unknown[]) => void;
        },
        'startChainWhenIdle',
      );
      const [single, batchA, batchB] = await Promise.all([
        orchestration.createLocalTaskPart('BV12345678901', 2),
        orchestration.createLocalTaskParts('BV12345678901', [2, 3]),
        orchestration.createLocalTaskParts('BV12345678901', [2, 3]),
      ]);
      expect(single.ok).toBe(true);
      expect(batchA.ok).toBe(true);
      expect(batchB.ok).toBe(true);
      if (!single.ok || !batchA.ok || !batchB.ok) {
        return;
      }
      const entries: Array<[number, string, string]> = [
        [2, single.created ? 'created' : 'reused', single.task.id],
      ];
      for (const batch of [batchA, batchB]) {
        for (const entry of batch.results) {
          if (entry.status !== 'failed') {
            entries.push([entry.episodeNumber, entry.status, entry.task.id]);
          }
        }
      }
      const p2 = entries.filter(([episode]) => episode === 2);
      expect(p2).toHaveLength(3);
      expect(p2.filter(([, status]) => status === 'created')).toHaveLength(1);
      expect(p2.filter(([, status]) => status === 'reused')).toHaveLength(2);
      expect(new Set(p2.map(([, , id]) => id)).size).toBe(1);
      const p3 = entries.filter(([episode]) => episode === 3);
      expect(p3).toHaveLength(2);
      expect(p3.filter(([, status]) => status === 'created')).toHaveLength(1);
      expect(p3.filter(([, status]) => status === 'reused')).toHaveLength(1);
      expect(new Set(p3.map(([, , id]) => id)).size).toBe(1);
      await orchestration.settle();
      expect((await tasks.listTasks()).tasks).toHaveLength(2);
      expect(startSpy).toHaveBeenCalledTimes(2);
      const envJobs = requests.filter(
        (request) =>
          request.kind === 'run-stage' && request.stage === 'environment',
      );
      expect(envJobs).toHaveLength(2);
    });
  });

  describe('collection episode batch creation', () => {
    it('validates targets before touching the store or queue', async () => {
      const createSpy = vi.spyOn(tasks, 'createTask');
      let jobCalls = 0;
      const orchestration = createOrchestration(async () => {
        jobCalls += 1;
        throw new Error('must not run');
      });
      for (const targets of [null, undefined, 'bad', 2, {}, []]) {
        await expect(
          orchestration.createLocalTaskCollectionEpisodes(targets as never),
        ).resolves.toMatchObject({ ok: false, code: 'INVALID_BVID' });
      }
      const invalidEntries: Array<[unknown, string]> = [
        ['bad', 'INVALID_BVID'],
        [null, 'INVALID_BVID'],
        [123, 'INVALID_BVID'],
        [[], 'INVALID_BVID'],
        [{ bvid: 'bad', page: 1 }, 'INVALID_BVID'],
        [{ bvid: 'BV12345678901?p=1', page: 1 }, 'INVALID_BVID'],
        [{ bvid: undefined, page: 1 }, 'INVALID_BVID'],
        [{ page: 1 }, 'INVALID_BVID'],
        [{ bvid: 'BV12345678901', page: 0 }, 'INVALID_EPISODE'],
        [{ bvid: 'BV12345678901', page: -1 }, 'INVALID_EPISODE'],
        [{ bvid: 'BV12345678901', page: 1.5 }, 'INVALID_EPISODE'],
        [{ bvid: 'BV12345678901', page: Number.NaN }, 'INVALID_EPISODE'],
        [
          { bvid: 'BV12345678901', page: Number.POSITIVE_INFINITY },
          'INVALID_EPISODE',
        ],
        [
          { bvid: 'BV12345678901', page: Number.MAX_SAFE_INTEGER + 1 },
          'INVALID_EPISODE',
        ],
        [{ bvid: 'BV12345678901', page: '2' }, 'INVALID_EPISODE'],
        [{ bvid: 'BV12345678901' }, 'INVALID_EPISODE'],
      ];
      for (const [entry, code] of invalidEntries) {
        await expect(
          orchestration.createLocalTaskCollectionEpisodes([entry as never]),
        ).resolves.toMatchObject({ ok: false, code });
      }
      expect(createSpy).not.toHaveBeenCalled();
      expect(jobCalls).toBe(0);
      expect(await fs.readdir(taskRoot)).toEqual([]);
    });

    it('returns ROOT_UNAVAILABLE before creating any episode when the task root is unavailable', async () => {
      await fs.rm(taskRoot, { recursive: true, force: true });
      const createSpy = vi.spyOn(tasks, 'createTask');
      let jobCalls = 0;
      const orchestration = createOrchestration(async () => {
        jobCalls += 1;
        throw new Error('must not run');
      });
      await expect(
        orchestration.createLocalTaskCollectionEpisodes([
          { bvid: 'BV1CQt365EzW', page: 1 },
          { bvid: 'BV1kybV6DE47', page: 2 },
        ]),
      ).resolves.toEqual({
        ok: false,
        code: 'ROOT_UNAVAILABLE',
        message: getDownloadError('ROOT_UNAVAILABLE')!.message,
      });
      expect(createSpy).not.toHaveBeenCalled();
      expect(jobCalls).toBe(0);
      await expect(fs.stat(taskRoot)).rejects.toMatchObject({ code: 'ENOENT' });
    });

    it('dedupes by canonical URL in first-seen order, reuses existing episodes and queues only new tasks', async () => {
      const seeded = await tasks.createTask(
        'https://www.bilibili.com/video/BV1kybV6DE47?p=2',
      );
      if (!seeded.ok) {
        throw new Error('failed to seed collection episode');
      }
      const seededFile = path.join(taskRoot, seeded.task.id, 'task.json');
      const seededBefore = await fs.readFile(seededFile, 'utf8');
      const requests: Bili23JobRequest[] = [];
      let active = 0;
      let maxActive = 0;
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        if (request.kind === 'run-stage') {
          active += 1;
          maxActive = Math.max(maxActive, active);
          await tick(1);
          active -= 1;
        }
        return eventFor(request);
      });

      const result = await orchestration.createLocalTaskCollectionEpisodes([
        { bvid: 'BV1CQt365EzW', page: 1 },
        { bvid: 'BV1kybV6DE47', page: 2 },
        { bvid: 'BV1CQt365EzW', page: 1 },
        { bvid: 'BV1pb8o6yE8f', page: 3 },
        { bvid: 'BV1CQt365EzW', page: 2 },
      ]);
      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }
      expect(
        result.results.map((entry) => [entry.bvid, entry.page, entry.status]),
      ).toEqual([
        ['BV1CQt365EzW', 1, 'created'],
        ['BV1kybV6DE47', 2, 'reused'],
        ['BV1pb8o6yE8f', 3, 'created'],
        ['BV1CQt365EzW', 2, 'created'],
      ]);
      const reused = result.results[1]!;
      expect(reused.status).not.toBe('failed');
      if (reused.status === 'failed') {
        return;
      }
      expect(reused.task.id).toBe(seeded.task.id);
      for (const entry of result.results) {
        expect(entry.status).not.toBe('failed');
        if (entry.status === 'failed') {
          return;
        }
        const canonicalUrl = `https://www.bilibili.com/video/${entry.bvid}?p=${entry.page}`;
        expect(entry.task.dedupeKey).toBe(canonicalUrl);
        expect(entry.task.source.canonicalUrl).toBe(canonicalUrl);
        expect(entry.task.source.bvid).toBe(entry.bvid);
        expect(entry.task.source.episodeNumber).toBe(entry.page);
        if (entry.status === 'created') {
          expect(entry.task.source.input).toBe(canonicalUrl);
        }
      }
      await orchestration.settle();
      expect(maxActive).toBe(1);
      const envJobs = requests
        .filter(
          (request) =>
            request.kind === 'run-stage' && request.stage === 'environment',
        )
        .map((request) =>
          request.kind === 'run-stage' ? request.canonicalUrl : '',
        );
      expect([...envJobs].sort()).toEqual([
        'https://www.bilibili.com/video/BV1CQt365EzW?p=1',
        'https://www.bilibili.com/video/BV1CQt365EzW?p=2',
        'https://www.bilibili.com/video/BV1pb8o6yE8f?p=3',
      ]);
      expect(await fs.readFile(seededFile, 'utf8')).toBe(seededBefore);
      expect((await tasks.listTasks()).tasks).toHaveLength(4);
    });

    it('isolates per-item failures, maps root loss midway and keeps earlier successes', async () => {
      const requests: Bili23JobRequest[] = [];
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        return eventFor(request);
      });
      const originalCreate = tasks.createTask.bind(tasks);
      let rootLost = false;
      const createSpy = vi
        .spyOn(tasks, 'createTask')
        .mockImplementation(async (input, now, target) => {
          if (target?.episodeNumber === 4) {
            return {
              ok: false,
              code: 'TASK_DIRECTORY_FAILED',
              message: 'write failed',
            };
          }
          if (target?.episodeNumber === 5) {
            throw new Error('disk exploded');
          }
          if (rootLost) {
            return {
              ok: false,
              code: 'ROOT_UNAVAILABLE',
              message: 'root offline',
            };
          }
          const result = await originalCreate(input, now, target);
          if (target?.episodeNumber === 1 && target.bvid === 'BV1CQt365EzW') {
            rootLost = true;
          }
          return result;
        });

      const first = await orchestration.createLocalTaskCollectionEpisodes([
        { bvid: 'BV1CQt365EzW', page: 1 },
        { bvid: 'BV1kybV6DE47', page: 4 },
        { bvid: 'BV1pb8o6yE8f', page: 5 },
        { bvid: 'BV1Other000001', page: 6 },
        { bvid: 'BV1Valid000002', page: 7 },
      ]);
      expect(first.ok).toBe(true);
      if (!first.ok) {
        return;
      }
      expect(
        first.results.map((entry) => [entry.bvid, entry.page, entry.status]),
      ).toEqual([
        ['BV1CQt365EzW', 1, 'created'],
        ['BV1kybV6DE47', 4, 'failed'],
        ['BV1pb8o6yE8f', 5, 'failed'],
        ['BV1Other000001', 6, 'failed'],
        ['BV1Valid000002', 7, 'failed'],
      ]);
      expect(first.results[1]).toMatchObject({
        status: 'failed',
        code: 'TASK_DIRECTORY_FAILED',
        message: 'write failed',
      });
      expect(first.results[2]).toMatchObject({
        status: 'failed',
        code: 'TASK_DIRECTORY_FAILED',
        message: 'disk exploded',
      });
      expect(first.results[3]).toMatchObject({
        status: 'failed',
        code: 'ROOT_UNAVAILABLE',
        message: 'root offline',
      });
      expect(first.results[4]).toMatchObject({
        status: 'failed',
        code: 'ROOT_UNAVAILABLE',
        message: 'root offline',
      });
      await tick(10);
      await orchestration.settle();
      expect(
        requests.some(
          (request) =>
            request.kind === 'run-stage' &&
            (request.canonicalUrl.includes('?p=4') ||
              request.canonicalUrl.includes('?p=5') ||
              request.canonicalUrl.includes('?p=6') ||
              request.canonicalUrl.includes('?p=7')),
        ),
      ).toBe(false);
      expect((await tasks.listTasks()).tasks).toHaveLength(1);

      createSpy.mockRestore();
      const requestsBeforeRetry = requests.length;
      const retry = await orchestration.createLocalTaskCollectionEpisodes([
        { bvid: 'BV1CQt365EzW', page: 1 },
        { bvid: 'BV1kybV6DE47', page: 4 },
        { bvid: 'BV1Other000001', page: 6 },
      ]);
      expect(retry.ok).toBe(true);
      if (!retry.ok) {
        return;
      }
      expect(retry.results.map((entry) => entry.status)).toEqual([
        'reused',
        'created',
        'created',
      ]);
      await orchestration.settle();
      const retryEnvJobs = requests
        .slice(requestsBeforeRetry)
        .filter(
          (request) =>
            request.kind === 'run-stage' && request.stage === 'environment',
        )
        .map((request) =>
          request.kind === 'run-stage' ? request.canonicalUrl : '',
        );
      expect(retryEnvJobs).toEqual([
        'https://www.bilibili.com/video/BV1kybV6DE47?p=4',
        'https://www.bilibili.com/video/BV1Other000001?p=6',
      ]);
      expect((await tasks.listTasks()).tasks).toHaveLength(3);
    });

    it('reuses repeated and concurrent submissions without rewriting files or queueing again', async () => {
      const requests: Bili23JobRequest[] = [];
      const updateSpy = vi.spyOn(tasks, 'updateTask');
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        return eventFor(request);
      });
      const [batchA, batchB] = await Promise.all([
        orchestration.createLocalTaskCollectionEpisodes([
          { bvid: 'BV1CQt365EzW', page: 1 },
          { bvid: 'BV1kybV6DE47', page: 2 },
        ]),
        orchestration.createLocalTaskCollectionEpisodes([
          { bvid: 'BV1CQt365EzW', page: 1 },
          { bvid: 'BV1kybV6DE47', page: 2 },
        ]),
      ]);
      expect(batchA.ok && batchB.ok).toBe(true);
      if (!batchA.ok || !batchB.ok) {
        return;
      }
      const createdByKey = new Map<string, string>();
      for (const entry of [...batchA.results, ...batchB.results]) {
        if (entry.status === 'failed') {
          throw new Error('unexpected failure');
        }
        const key = `${entry.bvid}?p=${entry.page}`;
        if (entry.status === 'created') {
          expect(createdByKey.has(key)).toBe(false);
          createdByKey.set(key, entry.task.id);
        }
      }
      expect(createdByKey.size).toBe(2);
      for (const entry of [...batchA.results, ...batchB.results]) {
        if (entry.status === 'failed') {
          return;
        }
        const key = `${entry.bvid}?p=${entry.page}`;
        expect(entry.task.id).toBe(createdByKey.get(key));
      }
      await orchestration.settle();
      const firstTasks = batchA.results.map((entry) => {
        if (entry.status === 'failed') {
          throw new Error('unexpected failure');
        }
        return entry.task;
      });
      const taskFiles = firstTasks.map((task) =>
        path.join(taskRoot, task.id, 'task.json'),
      );
      const before = await Promise.all(
        taskFiles.map((file) => fs.readFile(file, 'utf8')),
      );
      const requestCount = requests.length;
      updateSpy.mockClear();

      const again = await orchestration.createLocalTaskCollectionEpisodes([
        { bvid: 'BV1kybV6DE47', page: 2 },
        { bvid: 'BV1CQt365EzW', page: 1 },
      ]);
      expect(again.ok).toBe(true);
      if (!again.ok) {
        return;
      }
      expect(again.results.map((entry) => entry.status)).toEqual([
        'reused',
        'reused',
      ]);
      await tick(10);
      await orchestration.settle();
      expect(requests).toHaveLength(requestCount);
      expect(updateSpy).not.toHaveBeenCalled();
      for (const [index, file] of taskFiles.entries()) {
        expect(await fs.readFile(file, 'utf8')).toBe(before[index]);
      }
      expect((await tasks.listTasks()).tasks).toHaveLength(2);
    });

    it('keeps concurrent single part and collection creation idempotent', async () => {
      const requests: Bili23JobRequest[] = [];
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        return eventFor(request);
      });
      const [single, collection] = await Promise.all([
        orchestration.createLocalTaskPart(
          'https://www.bilibili.com/video/BV1CQt365EzW?p=1',
          1,
        ),
        orchestration.createLocalTaskCollectionEpisodes([
          { bvid: 'BV1CQt365EzW', page: 1 },
        ]),
      ]);
      expect(single.ok).toBe(true);
      expect(collection.ok).toBe(true);
      if (!single.ok || !collection.ok) {
        return;
      }
      const entry = collection.results[0]!;
      if (entry.status === 'failed') {
        throw new Error('unexpected failure');
      }
      expect(entry.task.id).toBe(single.task.id);
      const statuses = [single.created ? 'created' : 'reused', entry.status];
      expect(statuses.filter((status) => status === 'created')).toHaveLength(1);
      expect(statuses).toContain('reused');
      await orchestration.settle();
      const envJobs = requests.filter(
        (request) =>
          request.kind === 'run-stage' && request.stage === 'environment',
      );
      expect(envJobs).toHaveLength(1);
      expect((await tasks.listTasks()).tasks).toHaveLength(1);
    });
  });

  describe('link titles and package compatibility', () => {
    it('writes source.title and source.videoTitle on link success', async () => {
      const orchestration = createOrchestration(async (request) => {
        if (request.kind === 'run-stage' && request.stage === 'link') {
          return linkWithMetadata('第二讲', '多 P 视频');
        }
        return eventFor(request);
      });
      const created = await createDirectTask(orchestration, 'BV12345678901');
      await orchestration.settle();
      if (!created.ok) {
        return;
      }
      const stored = await tasks.getTask(created.task.id);
      expect(stored?.source.title).toBe('第二讲');
      expect(stored?.source.videoTitle).toBe('多 P 视频');
    });

    it('does not write title or videoTitle when link fails', async () => {
      const orchestration = createOrchestration(async (request) => {
        if (request.kind === 'run-stage' && request.stage === 'link') {
          return failure('LINK_PARSE_FAILED');
        }
        return eventFor(request);
      });
      const created = await createDirectTask(orchestration, 'BV12345678901');
      await orchestration.settle();
      if (!created.ok) {
        return;
      }
      const stored = await tasks.getTask(created.task.id);
      expect(stored?.source.title).toBe('');
      expect(stored?.source.videoTitle).toBeUndefined();
      const raw = JSON.parse(
        await fs.readFile(
          path.join(taskRoot, created.task.id, 'task.json'),
          'utf8',
        ),
      ) as { source: Record<string, unknown> };
      expect('videoTitle' in raw.source).toBe(false);
    });

    it('keeps an existing disk title when an old task retries link and fills videoTitle', async () => {
      const base = await tasks.createTask('BV12345678901');
      if (!base.ok) {
        return;
      }
      const seeded = structuredClone(base.task);
      seeded.source.title = '已有分 P 标题';
      stageOf(seeded, 'environment').status = 'succeeded';
      const link = stageOf(seeded, 'link');
      link.status = 'failed';
      link.code = 'LINK_PARSE_FAILED';
      link.attempt = 1;
      await tasks.updateTask(seeded);

      const orchestration = createOrchestration(async (request) => {
        if (request.kind === 'run-stage' && request.stage === 'link') {
          return linkWithMetadata('新分 P 标题', '父视频标题');
        }
        return eventFor(request);
      });
      const retried = await orchestration.retryStage(seeded.id, 'link');
      expect(retried.ok).toBe(true);
      await orchestration.settle();
      const stored = await tasks.getTask(seeded.id);
      expect(stored?.source.title).toBe('已有分 P 标题');
      expect(stored?.source.videoTitle).toBe('父视频标题');
    });

    it('keeps source.videoTitle through metadata refresh and rename', async () => {
      const task = await createStoredTask();
      const seeded = structuredClone(task);
      seeded.source.title = '分 P 标题';
      seeded.source.videoTitle = '父视频标题';
      await tasks.updateTask(seeded);
      const orchestration = createOrchestration(async (request) => {
        if (request.kind === 'fetch-metadata') {
          return metadataDone({ title: '新元数据标题' });
        }
        return failure('WORKER_CRASHED');
      });

      await orchestration.refreshMetadata(task.id);
      await orchestration.renameTask(task.id, '新名称');
      const stored = await tasks.getTask(task.id);
      expect(stored?.source.title).toBe('分 P 标题');
      expect(stored?.source.videoTitle).toBe('父视频标题');
      expect(stored?.displayName).toBe('新名称');
    });

    it('verifyPackageIntegrity accepts missing or string source.videoTitle and rejects non-string', async () => {
      const task = await createStoredTask();
      const seeded = structuredClone(task);
      seeded.source.title = '分 P 标题';
      seeded.source.uploader = 'UP主';
      seeded.source.durationSeconds = 120;
      const parsed = parseSrt(
        '1\n00:00:00,000 --> 00:00:03,000\n第一条\n',
        1,
        'human',
      );
      if (!parsed.ok) {
        return;
      }
      const cues = parsed.value.cues;
      const chunks = buildEvidence(cues);
      const selection = {
        candidate: {
          relativePath: 'zh.human.srt',
          fileName: 'zh.human.srt',
          registered: false,
          language: 'zh' as const,
          subtitleType: 'human' as const,
          sha256: 'a'.repeat(64),
          sizeBytes: 10,
        },
        path: '/tmp/zh.human.srt',
      };
      const evidenceSha256 = computeEvidenceFingerprint({
        task: seeded,
        selection,
        cues,
        chunks,
      });
      const taskDir = path.join(taskRoot, seeded.id);
      const stagingDir = path.join(taskDir, 'package-next-test');
      const built = await buildPackage({
        taskDir,
        stagingDir,
        task: seeded,
        selection,
        cues,
        chunks,
        evidenceSha256,
        packageRevision: 1,
        generatedAt: '2026-12-24T00:00:00.000Z',
      });
      if (!built.ok) {
        return;
      }
      const packageDir = path.join(taskDir, 'package');
      await fs.rename(stagingDir, packageDir);
      seeded.package = {
        revision: 1,
        evidenceSha256,
        generatedAt: '2026-12-24T00:00:00.000Z',
      };
      seeded.artifacts = built.value.files.map((file) => ({
        path: `package/${file.fileName}`,
        kind: 'package' as const,
        sizeBytes: file.sizeBytes,
        sha256: file.sha256,
        lifecycle: 'current' as const,
      }));

      const orchestration = createOrchestration(async () => {
        throw new Error('no jobs expected');
      });
      const verify = (
        orchestration as unknown as {
          verifyPackageIntegrity(
            current: TaskRecord,
            currentDir: string,
          ): Promise<
            { ok: true; cueIds: string[] } | { ok: false; code: string }
          >;
        }
      ).verifyPackageIntegrity.bind(orchestration);
      const sourceFile = path.join(packageDir, 'source.json');
      const source = JSON.parse(
        await fs.readFile(sourceFile, 'utf8'),
      ) as Record<string, unknown>;

      expect(await verify(seeded, taskDir)).toMatchObject({ ok: true });

      async function writeSource(
        overrides: Record<string, unknown>,
      ): Promise<void> {
        const content = `${JSON.stringify({ ...source, ...overrides }, null, 2)}\n`;
        await fs.writeFile(sourceFile, content, 'utf8');
        const index = seeded.artifacts.findIndex(
          (artifact) => artifact.path === 'package/source.json',
        );
        seeded.artifacts[index] = {
          path: 'package/source.json',
          kind: 'package',
          sizeBytes: Buffer.byteLength(content, 'utf8'),
          sha256: createHash('sha256').update(content).digest('hex'),
          lifecycle: 'current',
        };
      }

      await writeSource({ videoTitle: '父视频标题' });
      expect(await verify(seeded, taskDir)).toMatchObject({ ok: true });

      await writeSource({ videoTitle: 123 });
      expect(await verify(seeded, taskDir)).toEqual({
        ok: false,
        code: 'PACKAGE_VERIFY_FAILED',
      });
    });
  });

  describe('task deletion', () => {
    it('rejects invalid ids and missing tasks', async () => {
      const orchestration = createOrchestration(async () =>
        failure('WORKER_CRASHED'),
      );
      await expect(orchestration.deleteTask('../task')).resolves.toMatchObject({
        ok: false,
        code: 'INVALID_TASK_ID',
      });
      await expect(
        orchestration.deleteTask('20261227T180000-BV1KSKwzJEEV-p1'),
      ).resolves.toMatchObject({ ok: false, code: 'TASK_NOT_FOUND' });
    });

    it('deletes the whole task directory and removes the task from the list', async () => {
      const task = await createStoredTask();
      const dir = path.join(taskRoot, task.id);
      await fs.mkdir(path.join(dir, 'source', 'attempt-001'), {
        recursive: true,
      });
      await fs.writeFile(
        path.join(dir, 'source', 'attempt-001', 'video.mp4'),
        'video',
      );
      await fs.writeFile(path.join(dir, 'notes.md'), 'notes');
      const orchestration = createOrchestration(async () =>
        failure('WORKER_CRASHED'),
      );

      await expect(orchestration.deleteTask(task.id)).resolves.toEqual({
        ok: true,
      });

      await expect(fs.stat(dir)).rejects.toMatchObject({ code: 'ENOENT' });
      expect((await tasks.listTasks()).tasks).toEqual([]);
    });

    it('returns TASK_NOT_FOUND when the directory record id does not match', async () => {
      const base = await createStoredTask();
      const mismatchId = '20261227T180000-BV1KSKwzJEEV-p9';
      const dir = path.join(taskRoot, mismatchId);
      await fs.mkdir(dir);
      const mismatched = { ...structuredClone(base), id: base.id };
      const taskFile = path.join(dir, 'task.json');
      await fs.writeFile(taskFile, JSON.stringify(mismatched), 'utf8');
      const orchestration = createOrchestration(async () =>
        failure('WORKER_CRASHED'),
      );

      await expect(orchestration.deleteTask(mismatchId)).resolves.toMatchObject(
        { ok: false, code: 'TASK_NOT_FOUND' },
      );

      expect(JSON.parse(await fs.readFile(taskFile, 'utf8')).id).toBe(base.id);
    });

    it('returns STAGE_BUSY when an occupied task lock exists', async () => {
      const task = await createStoredTask();
      const dir = path.join(taskRoot, task.id);
      const foreignPid = process.platform === 'win32' ? 4 : 1;
      await fs.writeFile(
        path.join(dir, 'task.lock'),
        JSON.stringify({
          schemaVersion: 1,
          taskId: task.id,
          ownerPid: foreignPid,
          stage: 'material',
          attemptId: 'attempt-001',
          startedAt: new Date().toISOString(),
        }),
        'utf8',
      );
      const orchestration = createOrchestration(async () =>
        failure('WORKER_CRASHED'),
      );

      await expect(orchestration.deleteTask(task.id)).resolves.toMatchObject({
        ok: false,
        code: 'STAGE_BUSY',
      });

      expect(await tasks.getTask(task.id)).toBeDefined();
      expect(await fs.readdir(dir)).toContain('task.json');
    });

    it('returns STAGE_BUSY while a stage chain is running and keeps the directory', async () => {
      let release: ((event: Bili23WorkerEvent) => void) | undefined;
      const held = new Promise<Bili23WorkerEvent>((resolve) => {
        release = resolve;
      });
      let arrived: (() => void) | undefined;
      const started = new Promise<void>((resolve) => {
        arrived = resolve;
      });
      const orchestration = createOrchestration((request) => {
        const probeParts = probePartsSingleEvent(request);
        if (probeParts) {
          return Promise.resolve(probeParts);
        }
        if (request.kind === 'run-stage') {
          arrived?.();
        }
        return held;
      });

      const created = await createDirectTask(orchestration, 'BV12345678901');
      if (!created.ok) {
        return;
      }
      await started;

      await expect(
        orchestration.deleteTask(created.task.id),
      ).resolves.toMatchObject({ ok: false, code: 'STAGE_BUSY' });
      expect(await fs.readdir(path.join(taskRoot, created.task.id))).toContain(
        'task.json',
      );

      release?.(failure('NETWORK_ERROR'));
      await orchestration.settle();
    });
  });

  describe('task renaming', () => {
    it('normalizes whitespace and does not change the id, directory or source title', async () => {
      const task = await createStoredTask();
      const seeded = structuredClone(task);
      seeded.source.title = '原始标题';
      await tasks.updateTask(seeded);
      const orchestration = createOrchestration(async () =>
        failure('WORKER_CRASHED'),
      );

      const result = await orchestration.renameTask(
        task.id,
        '  新   名称\t\nA  ',
      );

      expect(result).toMatchObject({
        ok: true,
        task: { displayName: '新 名称 A', id: task.id },
      });
      const stored = await tasks.getTask(task.id);
      expect(stored?.displayName).toBe('新 名称 A');
      expect(stored?.source.title).toBe('原始标题');
      expect(stored?.id).toBe(task.id);
      expect(await fs.readdir(taskRoot)).toContain(task.id);
    });

    it('accepts 200 Unicode code points and rejects overlong, non-string and missing requests', async () => {
      const task = await createStoredTask();
      const orchestration = createOrchestration(async () =>
        failure('WORKER_CRASHED'),
      );
      const okName = '😀'.repeat(200);

      const accepted = await orchestration.renameTask(task.id, okName);
      expect(accepted.ok).toBe(true);
      expect((await tasks.getTask(task.id))?.displayName).toBe(okName);

      for (const invalid of ['😀'.repeat(201), null, 123, undefined]) {
        await expect(
          orchestration.renameTask(task.id, invalid),
        ).resolves.toMatchObject({ ok: false, code: 'INVALID_DISPLAY_NAME' });
      }
      expect((await tasks.getTask(task.id))?.displayName).toBe(okName);

      await expect(
        orchestration.renameTask('20261227T180000-BV1KSKwzJEEV-p1', '有效'),
      ).resolves.toMatchObject({ ok: false, code: 'TASK_NOT_FOUND' });
      await expect(
        orchestration.renameTask('../task', '有效'),
      ).resolves.toMatchObject({ ok: false, code: 'INVALID_TASK_ID' });
    });

    it('removes displayName when saved empty or whitespace-only', async () => {
      const task = await createStoredTask();
      const orchestration = createOrchestration(async () =>
        failure('WORKER_CRASHED'),
      );
      await orchestration.renameTask(task.id, '自定义名称');

      const cleared = await orchestration.renameTask(task.id, '   \t\n');
      expect(cleared.ok).toBe(true);
      const stored = await tasks.getTask(task.id);
      expect(stored?.displayName).toBeUndefined();
      expect(stored && 'displayName' in stored).toBe(false);
      const raw = JSON.parse(
        await fs.readFile(path.join(taskRoot, task.id, 'task.json'), 'utf8'),
      ) as Record<string, unknown>;
      expect('displayName' in raw).toBe(false);
    });

    it('keeps a rename made during a running stage when the stage outcome writes back', async () => {
      const base = await createStoredTask();
      const seeded = structuredClone(base);
      stageOf(seeded, 'environment').status = 'succeeded';
      stageOf(seeded, 'link').status = 'succeeded';
      stageOf(seeded, 'material').status = 'pending';
      await tasks.updateTask(seeded);
      let release: ((event: Bili23WorkerEvent) => void) | undefined;
      const held = new Promise<Bili23WorkerEvent>((resolve) => {
        release = resolve;
      });
      let arrived: (() => void) | undefined;
      const started = new Promise<void>((resolve) => {
        arrived = resolve;
      });
      const orchestration = createOrchestration(async (request) => {
        if (request.kind === 'run-stage' && request.stage === 'material') {
          arrived?.();
          return held;
        }
        return eventFor(request);
      });

      const retried = await orchestration.retryStage(seeded.id, 'material');
      expect(retried.ok).toBe(true);
      await started;
      await expect(
        orchestration.renameTask(seeded.id, '运行中名称'),
      ).resolves.toMatchObject({
        ok: true,
        task: { displayName: '运行中名称' },
      });
      expect((await tasks.getTask(seeded.id))?.displayName).toBe('运行中名称');

      release?.(materialDone());
      await orchestration.settle();
      const stored = await tasks.getTask(seeded.id);
      expect(stored?.displayName).toBe('运行中名称');
      expect(stageOf(stored!, 'material').status).toBe('succeeded');
    });

    it('keeps a cleared displayName cleared when the stage outcome writes back', async () => {
      const base = await createStoredTask();
      const seeded = structuredClone(base);
      seeded.displayName = '旧名称';
      stageOf(seeded, 'environment').status = 'succeeded';
      stageOf(seeded, 'link').status = 'succeeded';
      stageOf(seeded, 'material').status = 'pending';
      await tasks.updateTask(seeded);
      let release: ((event: Bili23WorkerEvent) => void) | undefined;
      const held = new Promise<Bili23WorkerEvent>((resolve) => {
        release = resolve;
      });
      let arrived: (() => void) | undefined;
      const started = new Promise<void>((resolve) => {
        arrived = resolve;
      });
      const orchestration = createOrchestration(async (request) => {
        if (request.kind === 'run-stage' && request.stage === 'material') {
          arrived?.();
          return held;
        }
        return eventFor(request);
      });

      const retried = await orchestration.retryStage(seeded.id, 'material');
      expect(retried.ok).toBe(true);
      await started;
      await expect(
        orchestration.renameTask(seeded.id, '   '),
      ).resolves.toMatchObject({ ok: true });
      expect((await tasks.getTask(seeded.id))?.displayName).toBeUndefined();

      release?.(materialDone());
      await orchestration.settle();
      const stored = await tasks.getTask(seeded.id);
      expect(stored?.displayName).toBeUndefined();
      expect(stageOf(stored!, 'material').status).toBe('succeeded');
    });
  });

  describe('metadata refresh and backfill', () => {
    it('persists normalized metadata on manual refresh and fills an empty title', async () => {
      const task = await createStoredTask();
      const requests: Bili23JobRequest[] = [];
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        if (request.kind === 'fetch-metadata') {
          return metadataDone();
        }
        return failure('WORKER_CRASHED');
      });

      const result = await orchestration.refreshMetadata(task.id);

      expect(result.ok).toBe(true);
      expect(requests).toEqual([
        expect.objectContaining({
          kind: 'fetch-metadata',
          bvid: task.source.bvid,
        }),
      ]);
      const stored = await tasks.getTask(task.id);
      expect(stored?.metadata).toMatchObject({
        status: 'ok',
        errorCode: null,
        tid: 230,
        tidV2: 2096,
        mainCategory: '人工智能',
        subCategory: 'AI学习',
        tags: ['科技猎手', '人工智能'],
        uploader: '测试UP',
        publishedAt: '2026-12-01T00:00:00.000Z',
        durationSeconds: 120,
        stats: { views: 100, likes: 10, danmaku: 5 },
        description: '这是简介',
        pages: [{ episodeNumber: 1, title: '正片', durationSeconds: 120 }],
      });
      expect(stored?.metadata?.fetchedAt).toBe(stored?.metadata?.lastAttemptAt);
      expect(stored?.source.title).toBe('元数据标题');
      expect(stored?.stages).toEqual(task.stages);
      if (result.ok) {
        expect(result.task.metadata?.status).toBe('ok');
      }
    });

    it('does not overwrite an existing source title on metadata success', async () => {
      const task = await createStoredTask();
      const seeded = structuredClone(task);
      seeded.source.title = '已有标题';
      await tasks.updateTask(seeded);
      const orchestration = createOrchestration(async (request) =>
        request.kind === 'fetch-metadata'
          ? metadataDone({ title: '接口标题' })
          : failure('WORKER_CRASHED'),
      );

      await orchestration.refreshMetadata(task.id);

      expect((await tasks.getTask(task.id))?.source.title).toBe('已有标题');
    });

    it('does not backfill source.title or source.videoTitle from multi-part metadata', async () => {
      const task = await createStoredTask();
      const orchestration = createOrchestration(async (request) =>
        request.kind === 'fetch-metadata'
          ? metadataDone({
              title: '多 P 父标题',
              pages: [
                { episodeNumber: 1, title: '第一讲', durationSeconds: 100 },
                { episodeNumber: 2, title: '第二讲', durationSeconds: 200 },
              ],
            })
          : failure('WORKER_CRASHED'),
      );

      const result = await orchestration.refreshMetadata(task.id);

      expect(result).toMatchObject({ ok: true });
      const stored = await tasks.getTask(task.id);
      expect(stored?.metadata?.pages).toEqual([
        { episodeNumber: 1, title: '第一讲', durationSeconds: 100 },
        { episodeNumber: 2, title: '第二讲', durationSeconds: 200 },
      ]);
      expect(stored?.source.title).toBe('');
      expect(stored?.source.videoTitle).toBeUndefined();
    });

    it('keeps the link part title and parent title when multi-part backfill happens before link', async () => {
      const task = await createStoredTask();
      const orchestration = createOrchestration(async (request) => {
        if (request.kind === 'fetch-metadata') {
          return metadataDone({
            title: '多 P 父标题',
            pages: [
              { episodeNumber: 1, title: '第一讲', durationSeconds: 100 },
              { episodeNumber: 2, title: '第二讲', durationSeconds: 200 },
            ],
          });
        }
        if (request.kind === 'run-stage' && request.stage === 'link') {
          return linkWithMetadata('第二讲', '多 P 父标题');
        }
        return eventFor(request);
      });

      const backfill = await orchestration.refreshMetadata(task.id);
      expect(backfill).toMatchObject({ ok: true });
      const afterBackfill = await tasks.getTask(task.id);
      expect(afterBackfill?.source.title).toBe('');
      expect(afterBackfill?.source.videoTitle).toBeUndefined();

      await expect(orchestration.continueTask(task.id)).resolves.toMatchObject({
        ok: true,
      });
      await orchestration.settle();

      const stored = await tasks.getTask(task.id);
      expect(stored?.source.title).toBe('第二讲');
      expect(stored?.source.videoTitle).toBe('多 P 父标题');
      expect(stored?.metadata?.pages).toHaveLength(2);
    });

    it('keeps the link part title and parent title when multi-part metadata is fetched after link', async () => {
      const orchestration = createOrchestration(async (request) => {
        if (request.kind === 'fetch-metadata') {
          return metadataDone({
            title: '多 P 父标题',
            pages: [
              { episodeNumber: 1, title: '第一讲', durationSeconds: 100 },
              { episodeNumber: 2, title: '第二讲', durationSeconds: 200 },
            ],
          });
        }
        if (request.kind === 'run-stage' && request.stage === 'link') {
          return linkWithMetadata('第二讲', '多 P 父标题');
        }
        return eventFor(request);
      });

      const created = await createDirectTask(orchestration, 'BV12345678901');
      await orchestration.settle();
      if (!created.ok) {
        return;
      }

      const stored = await tasks.getTask(created.task.id);
      expect(stored?.source.title).toBe('第二讲');
      expect(stored?.source.videoTitle).toBe('多 P 父标题');
      expect(stored?.metadata?.pages).toEqual([
        { episodeNumber: 1, title: '第一讲', durationSeconds: 100 },
        { episodeNumber: 2, title: '第二讲', durationSeconds: 200 },
      ]);
    });

    it('clones pages when writing success metadata and when preserving them on failure', async () => {
      const task = await createStoredTask();
      const payloadPages = [
        { episodeNumber: 1, title: '第一讲', durationSeconds: 100 },
        { episodeNumber: 2, title: '第二讲', durationSeconds: 200 },
      ];
      let calls = 0;
      const orchestration = createOrchestration(async (request) => {
        if (request.kind !== 'fetch-metadata') {
          return failure('WORKER_CRASHED');
        }
        calls += 1;
        return calls === 1
          ? metadataDone({ pages: payloadPages })
          : failure('NETWORK_ERROR');
      });
      const originalPatch = tasks.patchTask.bind(tasks);
      const capturedPages: Array<TaskVideoMetadata['pages'] | undefined> = [];
      vi.spyOn(tasks, 'patchTask').mockImplementation((taskId, mutator) =>
        originalPatch(taskId, (current) => {
          const next = mutator(current) ?? current;
          capturedPages.push(next.metadata?.pages);
          return next;
        }),
      );

      await expect(
        orchestration.refreshMetadata(task.id),
      ).resolves.toMatchObject({ ok: true });
      expect(capturedPages[0]).toEqual(payloadPages);
      expect(capturedPages[0]).not.toBe(payloadPages);
      expect(capturedPages[0]?.[0]).not.toBe(payloadPages[0]);

      await tick(5);
      await expect(
        orchestration.refreshMetadata(task.id),
      ).resolves.toMatchObject({
        ok: false,
        code: 'METADATA_FETCH_FAILED',
      });
      expect(capturedPages[1]).toEqual(payloadPages);
      expect(capturedPages[1]).not.toBe(payloadPages);
      expect(capturedPages[1]?.[0]).not.toBe(payloadPages[0]);
      expect(capturedPages[1]).not.toBe(capturedPages[0]);
      expect((await tasks.getTask(task.id))?.metadata).toMatchObject({
        status: 'failed',
        pages: payloadPages,
      });
    });

    it('clones collection when writing success metadata and preserves it on failure', async () => {
      const task = await createStoredTask();
      const payloadCollection = {
        id: 7,
        title: '连载合集',
        sections: [
          {
            title: '第一季',
            episodes: [
              {
                bvid: 'BV1CQt365EzW',
                page: 1,
                title: '第一集',
                durationSeconds: 100,
              },
            ],
          },
        ],
      };
      let calls = 0;
      const orchestration = createOrchestration(async (request) => {
        if (request.kind !== 'fetch-metadata') {
          return failure('WORKER_CRASHED');
        }
        calls += 1;
        return calls === 1
          ? metadataDone({ collection: payloadCollection })
          : failure('NETWORK_ERROR');
      });
      const originalPatch = tasks.patchTask.bind(tasks);
      const captured: Array<TaskVideoMetadata['collection'] | undefined> = [];
      vi.spyOn(tasks, 'patchTask').mockImplementation((taskId, mutator) =>
        originalPatch(taskId, (current) => {
          const next = mutator(current) ?? current;
          captured.push(next.metadata?.collection);
          return next;
        }),
      );

      await expect(
        orchestration.refreshMetadata(task.id),
      ).resolves.toMatchObject({ ok: true });
      expect(captured[0]).toEqual(payloadCollection);
      expect(captured[0]).not.toBe(payloadCollection);
      expect(captured[0]?.sections[0]).not.toBe(payloadCollection.sections[0]);
      expect(captured[0]?.sections[0]?.episodes[0]).not.toBe(
        payloadCollection.sections[0]?.episodes[0],
      );

      await tick(5);
      await expect(
        orchestration.refreshMetadata(task.id),
      ).resolves.toMatchObject({
        ok: false,
        code: 'METADATA_FETCH_FAILED',
      });
      expect(captured[1]).toEqual(payloadCollection);
      expect(captured[1]).not.toBe(payloadCollection);
      expect(captured[1]).not.toBe(captured[0]);
      const stored = await tasks.getTask(task.id);
      expect(stored?.metadata).toMatchObject({
        status: 'failed',
        collection: payloadCollection,
      });
    });

    it('writes collection null for no-collection metadata and omits it on first failure', async () => {
      const noCollection = await createStoredTask();
      const orchestration = createOrchestration(async (request) =>
        request.kind === 'fetch-metadata'
          ? metadataDone()
          : failure('WORKER_CRASHED'),
      );
      await expect(
        orchestration.refreshMetadata(noCollection.id),
      ).resolves.toMatchObject({ ok: true });
      const storedOk = await tasks.getTask(noCollection.id);
      expect(storedOk?.metadata?.collection).toBeNull();
      expect('collection' in (storedOk?.metadata ?? {})).toBe(true);

      const failedTask = await createStoredTask('BV12345678902');
      const failing = createOrchestration(async (request) =>
        request.kind === 'fetch-metadata'
          ? failure('NETWORK_ERROR')
          : failure('WORKER_CRASHED'),
      );
      await expect(
        failing.refreshMetadata(failedTask.id),
      ).resolves.toMatchObject({ ok: false, code: 'METADATA_FETCH_FAILED' });
      const storedFailed = await tasks.getTask(failedTask.id);
      expect(storedFailed?.metadata?.status).toBe('failed');
      expect('collection' in (storedFailed?.metadata ?? {})).toBe(false);
    });

    it.each([
      ['missing collection', { collection: undefined }],
      ['non-object collection', { collection: 'bad' }],
      ['zero collection id', { collection: { ...COLLECTION_FIXTURE, id: 0 } }],
      [
        'blank collection title',
        { collection: { ...COLLECTION_FIXTURE, title: '  ' } },
      ],
      [
        'non-array sections',
        { collection: { ...COLLECTION_FIXTURE, sections: 'bad' } },
      ],
      [
        'empty sections',
        { collection: { ...COLLECTION_FIXTURE, sections: [] } },
      ],
      [
        'non-object section',
        { collection: { ...COLLECTION_FIXTURE, sections: ['bad'] } },
      ],
      [
        'blank section title',
        {
          collection: {
            ...COLLECTION_FIXTURE,
            sections: [{ ...COLLECTION_FIXTURE.sections[0], title: ' ' }],
          },
        },
      ],
      [
        'empty section episodes',
        {
          collection: {
            ...COLLECTION_FIXTURE,
            sections: [{ ...COLLECTION_FIXTURE.sections[0], episodes: [] }],
          },
        },
      ],
      [
        'invalid episode bvid',
        {
          collection: {
            ...COLLECTION_FIXTURE,
            sections: [
              {
                ...COLLECTION_FIXTURE.sections[0]!,
                episodes: [
                  {
                    ...COLLECTION_FIXTURE.sections[0]!.episodes[0]!,
                    bvid: 'bad',
                  },
                ],
              },
            ],
          },
        },
      ],
      [
        'invalid episode page',
        {
          collection: {
            ...COLLECTION_FIXTURE,
            sections: [
              {
                ...COLLECTION_FIXTURE.sections[0]!,
                episodes: [
                  {
                    ...COLLECTION_FIXTURE.sections[0]!.episodes[0]!,
                    page: 0,
                  },
                ],
              },
            ],
          },
        },
      ],
      [
        'blank episode title',
        {
          collection: {
            ...COLLECTION_FIXTURE,
            sections: [
              {
                ...COLLECTION_FIXTURE.sections[0]!,
                episodes: [
                  {
                    ...COLLECTION_FIXTURE.sections[0]!.episodes[0]!,
                    title: '  ',
                  },
                ],
              },
            ],
          },
        },
      ],
      [
        'zero episode duration',
        {
          collection: {
            ...COLLECTION_FIXTURE,
            sections: [
              {
                ...COLLECTION_FIXTURE.sections[0]!,
                episodes: [
                  {
                    ...COLLECTION_FIXTURE.sections[0]!.episodes[0]!,
                    durationSeconds: 0,
                  },
                ],
              },
            ],
          },
        },
      ],
    ])(
      'treats metadata payload with %s as METADATA_FETCH_FAILED',
      async (_label, collectionOverride) => {
        const task = await createStoredTask();
        const metadata: Record<string, unknown> = {
          ...metadataPayload(),
          ...collectionOverride,
        };
        if (collectionOverride.collection === undefined) {
          delete metadata.collection;
        }
        let fetchCount = 0;
        const orchestration = createOrchestration(async (request) => {
          if (request.kind === 'fetch-metadata') {
            fetchCount += 1;
            return metadataDoneWithRawPayload(metadata);
          }
          return failure('WORKER_CRASHED');
        });
        await expect(
          orchestration.refreshMetadata(task.id),
        ).resolves.toMatchObject({
          ok: false,
          code: 'METADATA_FETCH_FAILED',
        });
        expect(fetchCount).toBe(1);
        const stored = await tasks.getTask(task.id);
        expect(stored?.metadata?.status).toBe('failed');
        expect('collection' in (stored?.metadata ?? {})).toBe(false);
      },
    );

    it.each([
      ['missing pages', { pages: undefined }],
      ['non-array pages', { pages: 'bad' }],
      ['empty pages', { pages: [] }],
      ['non-object page entry', { pages: ['bad'] }],
      [
        'non-ascending pages',
        {
          pages: [
            { episodeNumber: 2, title: '第二讲', durationSeconds: 200 },
            { episodeNumber: 1, title: '第一讲', durationSeconds: 100 },
          ],
        },
      ],
      [
        'duplicate episode number',
        {
          pages: [
            { episodeNumber: 1, title: '第一讲', durationSeconds: 100 },
            { episodeNumber: 1, title: '第二讲', durationSeconds: 200 },
          ],
        },
      ],
      [
        'non-positive episode number',
        {
          pages: [{ episodeNumber: 0, title: '第一讲', durationSeconds: 100 }],
        },
      ],
      [
        'non-integer episode number',
        {
          pages: [
            { episodeNumber: 1.5, title: '第一讲', durationSeconds: 100 },
          ],
        },
      ],
      [
        'blank page title',
        { pages: [{ episodeNumber: 1, title: '   ', durationSeconds: 100 }] },
      ],
      [
        'non-string page title',
        { pages: [{ episodeNumber: 1, title: 7, durationSeconds: 100 }] },
      ],
      [
        'zero page duration',
        { pages: [{ episodeNumber: 1, title: '第一讲', durationSeconds: 0 }] },
      ],
      [
        'negative page duration',
        {
          pages: [{ episodeNumber: 1, title: '第一讲', durationSeconds: -1 }],
        },
      ],
      [
        'non-finite page duration',
        {
          pages: [
            { episodeNumber: 1, title: '第一讲', durationSeconds: Infinity },
          ],
        },
      ],
    ])(
      'treats metadata payload with %s as METADATA_FETCH_FAILED and preserves no pages',
      async (_label, pagesOverride) => {
        const task = await createStoredTask();
        const metadata: Record<string, unknown> = {
          ...metadataPayload(),
          ...pagesOverride,
        };
        if (pagesOverride.pages === undefined) {
          delete metadata.pages;
        }
        let fetchCount = 0;
        const orchestration = createOrchestration(async (request) => {
          if (request.kind === 'fetch-metadata') {
            fetchCount += 1;
            return metadataDoneWithRawPayload(metadata);
          }
          return failure('WORKER_CRASHED');
        });

        await expect(
          orchestration.refreshMetadata(task.id),
        ).resolves.toMatchObject({
          ok: false,
          code: 'METADATA_FETCH_FAILED',
        });
        expect(fetchCount).toBe(1);
        const stored = await tasks.getTask(task.id);
        expect(stored?.metadata).toMatchObject({
          status: 'failed',
          errorCode: 'METADATA_FETCH_FAILED',
          mainCategory: '未分类',
          tid: null,
        });
        expect(stored?.metadata?.pages).toBeUndefined();
        expect('pages' in (stored?.metadata ?? {})).toBe(false);
      },
    );

    it('persists a failed status on first failure without changing stages', async () => {
      const task = await createStoredTask();
      const orchestration = createOrchestration(async (request) =>
        request.kind === 'fetch-metadata'
          ? failure('NETWORK_ERROR')
          : failure('WORKER_CRASHED'),
      );

      await expect(
        orchestration.refreshMetadata(task.id),
      ).resolves.toMatchObject({ ok: false, code: 'METADATA_FETCH_FAILED' });

      const stored = await tasks.getTask(task.id);
      expect(stored?.metadata).toMatchObject({
        status: 'failed',
        fetchedAt: null,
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
      });
      expect(stored?.metadata?.pages).toBeUndefined();
      expect('pages' in (stored?.metadata ?? {})).toBe(false);
      expect(stored?.metadata?.lastAttemptAt).toBeTruthy();
      expect(stored?.stages).toEqual(task.stages);
    });

    it('preserves cached fields and fetchedAt when a manual refresh fails', async () => {
      const task = await createStoredTask();
      let calls = 0;
      const orchestration = createOrchestration(async (request) => {
        if (request.kind !== 'fetch-metadata') {
          return failure('WORKER_CRASHED');
        }
        calls += 1;
        return calls === 1 ? metadataDone() : failure('WORKER_TIMEOUT');
      });

      await expect(
        orchestration.refreshMetadata(task.id),
      ).resolves.toMatchObject({ ok: true });
      const first = (await tasks.getTask(task.id))?.metadata;
      expect(first?.status).toBe('ok');
      await tick(5);

      await expect(
        orchestration.refreshMetadata(task.id),
      ).resolves.toMatchObject({ ok: false, code: 'METADATA_FETCH_FAILED' });

      const stored = await tasks.getTask(task.id);
      expect(stored?.metadata?.status).toBe('failed');
      expect(stored?.metadata?.errorCode).toBe('METADATA_FETCH_FAILED');
      expect(stored?.metadata?.lastAttemptAt).not.toBe(first?.lastAttemptAt);
      expect(stored?.metadata?.fetchedAt).toBe(first?.fetchedAt);
      expect(stored?.metadata).toMatchObject({
        mainCategory: '人工智能',
        subCategory: 'AI学习',
        tags: ['科技猎手', '人工智能'],
        uploader: '测试UP',
        stats: { views: 100, likes: 10, danmaku: 5 },
        description: '这是简介',
        pages: [{ episodeNumber: 1, title: '正片', durationSeconds: 120 }],
      });
      expect(stored?.stages).toEqual(task.stages);
    });

    it.each([
      ['worker timeout', () => failure('WORKER_TIMEOUT')],
      ['worker crashed', () => failure('WORKER_CRASHED')],
      ['unexpected outcome', () => probeDone()],
      [
        'thrown runner',
        () => {
          throw new Error('runner exploded');
        },
      ],
    ])(
      'normalizes %s to METADATA_FETCH_FAILED',
      async (_label, metadataEvent) => {
        const task = await createStoredTask();
        const orchestration = createOrchestration(async (request) => {
          if (request.kind === 'fetch-metadata') {
            return metadataEvent();
          }
          return failure('WORKER_CRASHED');
        });

        await expect(
          orchestration.refreshMetadata(task.id),
        ).resolves.toMatchObject({
          ok: false,
          code: 'METADATA_FETCH_FAILED',
        });
        const stored = await tasks.getTask(task.id);
        expect(stored?.metadata?.status).toBe('failed');
        expect(stored?.metadata?.errorCode).toBe('METADATA_FETCH_FAILED');
      },
    );

    it('always starts a fresh fetch on manual refresh even after success', async () => {
      const task = await createStoredTask();
      let calls = 0;
      const orchestration = createOrchestration(async (request) => {
        if (request.kind !== 'fetch-metadata') {
          return failure('WORKER_CRASHED');
        }
        calls += 1;
        return metadataDone({ uploader: `UP-${calls}` });
      });

      await orchestration.refreshMetadata(task.id);
      await orchestration.refreshMetadata(task.id);

      expect(calls).toBe(2);
      expect((await tasks.getTask(task.id))?.metadata?.uploader).toBe('UP-2');
      await expect(
        orchestration.refreshMetadata('20261227T180000-BV1KSKwzJEEV-p1'),
      ).resolves.toMatchObject({ ok: false, code: 'TASK_NOT_FOUND' });
    });

    it('returns TASK_NOT_FOUND and does not recreate a task deleted during a manual fetch', async () => {
      const task = await createStoredTask();
      let release: ((event: Bili23WorkerEvent) => void) | undefined;
      const held = new Promise<Bili23WorkerEvent>((resolve) => {
        release = resolve;
      });
      let arrived: (() => void) | undefined;
      const started = new Promise<void>((resolve) => {
        arrived = resolve;
      });
      const orchestration = createOrchestration(async (request) => {
        if (request.kind === 'fetch-metadata') {
          arrived?.();
          return held;
        }
        return failure('WORKER_CRASHED');
      });

      const refreshing = orchestration.refreshMetadata(task.id);
      await started;
      await expect(orchestration.deleteTask(task.id)).resolves.toEqual({
        ok: true,
      });
      release?.(metadataDone());

      await expect(refreshing).resolves.toMatchObject({
        ok: false,
        code: 'TASK_NOT_FOUND',
      });
      await expect(fs.stat(path.join(taskRoot, task.id))).rejects.toMatchObject(
        { code: 'ENOENT' },
      );
      expect((await tasks.listTasks()).tasks).toEqual([]);
    });

    it('schedules only tasks without metadata and no active chain, one at a time in order', async () => {
      const a = await createStoredTask('BV12345678901');
      const b = await createStoredTask('BV12345678902');
      const c = await createStoredTask('BV12345678903');
      await tasks.patchTask(c.id, (current) => {
        current.metadata = {
          status: 'failed',
          fetchedAt: null,
          lastAttemptAt: '2026-12-27T10:00:00.000Z',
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
        return current;
      });
      const pending: Array<{
        request: Bili23JobRequest;
        resolve: (event: Bili23WorkerEvent) => void;
      }> = [];
      const orchestration = createOrchestration(
        (request) =>
          new Promise<Bili23WorkerEvent>((resolve) => {
            pending.push({ request, resolve });
          }),
      );
      const listed = await tasks.listTasks();
      const byId = new Map(
        listed.tasks.map((summary) => [summary.id, summary]),
      );
      const summaries = [a, b, c].map((task) => byId.get(task.id)!);

      expect(orchestration.scheduleMetadataBackfill(summaries)).toBeUndefined();
      await waitFor(() => pending.length === 1);
      expect(pending[0]?.request).toMatchObject({
        kind: 'fetch-metadata',
        bvid: 'BV12345678901',
      });
      await tick(5);
      expect(pending).toHaveLength(1);

      pending[0]!.resolve(metadataDone({ uploader: 'UP-A' }));
      await waitFor(() => pending.length === 2);
      expect(pending[1]?.request).toMatchObject({
        kind: 'fetch-metadata',
        bvid: 'BV12345678902',
      });
      expect(
        pending.some(
          (entry) =>
            entry.request.kind === 'fetch-metadata' &&
            entry.request.bvid === 'BV12345678903',
        ),
      ).toBe(false);

      pending[1]!.resolve(failure('NETWORK_ERROR'));
      await orchestration.settle();
      expect((await tasks.getTask(a.id))?.metadata?.status).toBe('ok');
      expect((await tasks.getTask(b.id))?.metadata?.status).toBe('failed');
      expect(pending).toHaveLength(2);

      orchestration.scheduleMetadataBackfill((await tasks.listTasks()).tasks);
      await orchestration.settle();
      expect(pending).toHaveLength(2);
    });

    it('does not enqueue metadata for a task whose stage chain is still active', async () => {
      let release: ((event: Bili23WorkerEvent) => void) | undefined;
      const held = new Promise<Bili23WorkerEvent>((resolve) => {
        release = resolve;
      });
      let arrived: (() => void) | undefined;
      const started = new Promise<void>((resolve) => {
        arrived = resolve;
      });
      const metadataRequests: Bili23JobRequest[] = [];
      const orchestration = createOrchestration((request) => {
        if (request.kind === 'fetch-metadata') {
          metadataRequests.push(request);
          return Promise.resolve(metadataDone());
        }
        if (request.kind === 'run-stage' && request.stage === 'environment') {
          arrived?.();
          return held;
        }
        return Promise.resolve(eventFor(request));
      });

      const created = await createDirectTask(orchestration, 'BV12345678901');
      if (!created.ok) {
        return;
      }
      await started;
      const listed = await tasks.listTasks();
      orchestration.scheduleMetadataBackfill(listed.tasks);
      await tick(5);
      expect(metadataRequests).toEqual([]);

      release?.(environmentDone());
      await orchestration.settle();
      expect(metadataRequests).toHaveLength(1);
      expect((await tasks.getTask(created.task.id))?.metadata?.status).toBe(
        'ok',
      );
    });

    it('queues metadata after link succeeds without blocking the material stage', async () => {
      const stageRequests: string[] = [];
      const metadataRequests: Bili23JobRequest[] = [];
      let release: ((event: Bili23WorkerEvent) => void) | undefined;
      const held = new Promise<Bili23WorkerEvent>((resolve) => {
        release = resolve;
      });
      let arrived: (() => void) | undefined;
      const metadataStarted = new Promise<void>((resolve) => {
        arrived = resolve;
      });
      const orchestration = createOrchestration((request) => {
        if (request.kind === 'fetch-metadata') {
          metadataRequests.push(request);
          arrived?.();
          return held;
        }
        if (request.kind === 'run-stage') {
          stageRequests.push(request.stage);
        }
        return Promise.resolve(eventFor(request));
      });

      const created = await createDirectTask(orchestration, 'BV12345678901');
      if (!created.ok) {
        return;
      }
      await metadataStarted;
      await waitFor(async () => {
        const stored = await tasks.getTask(created.task.id);
        return stored
          ? stageOf(stored, 'material').status === 'succeeded'
          : false;
      });
      expect(
        stageRequests.filter(
          (stage) => stage !== 'subtitle' && stage !== 'package',
        ),
      ).toEqual(['environment', 'link', 'material']);
      expect(metadataRequests).toHaveLength(1);

      release?.(metadataDone());
      await orchestration.settle();
      expect((await tasks.getTask(created.task.id))?.metadata?.status).toBe(
        'ok',
      );
    });

    it('manual refresh replaces a pending background item and inserts at the queue front', async () => {
      const a = await createStoredTask('BV12345678901');
      const b = await createStoredTask('BV12345678902');
      const c = await createStoredTask('BV12345678903');
      const pending: Array<{
        request: Bili23JobRequest;
        resolve: (event: Bili23WorkerEvent) => void;
      }> = [];
      const orchestration = createOrchestration(
        (request) =>
          new Promise<Bili23WorkerEvent>((resolve) => {
            pending.push({ request, resolve });
          }),
      );
      const listed = await tasks.listTasks();
      const byId = new Map(
        listed.tasks.map((summary) => [summary.id, summary]),
      );
      orchestration.scheduleMetadataBackfill(
        [a, b, c].map((task) => byId.get(task.id)!),
      );
      await waitFor(() => pending.length === 1);

      const manual = orchestration.refreshMetadata(c.id);
      await tick(10);
      pending[0]!.resolve(metadataDone({ uploader: 'A-bg' }));
      await waitFor(() => pending.length === 2);
      expect(pending[1]?.request).toMatchObject({
        kind: 'fetch-metadata',
        bvid: c.source.bvid,
      });
      pending[1]!.resolve(metadataDone({ uploader: 'C-manual' }));
      await waitFor(() => pending.length === 3);
      expect(pending[2]?.request).toMatchObject({
        kind: 'fetch-metadata',
        bvid: b.source.bvid,
      });
      pending[2]!.resolve(metadataDone({ uploader: 'B-bg' }));

      await expect(manual).resolves.toMatchObject({ ok: true });
      await orchestration.settle();
      expect(pending.map((entry) => entry.request)).toEqual([
        expect.objectContaining({
          kind: 'fetch-metadata',
          bvid: a.source.bvid,
        }),
        expect.objectContaining({
          kind: 'fetch-metadata',
          bvid: c.source.bvid,
        }),
        expect.objectContaining({
          kind: 'fetch-metadata',
          bvid: b.source.bvid,
        }),
      ]);
      expect((await tasks.getTask(c.id))?.metadata?.uploader).toBe('C-manual');
      expect((await tasks.getTask(b.id))?.metadata?.uploader).toBe('B-bg');
    });

    it('joins an in-flight fetch for the same task and reuses its result instead of refetching', async () => {
      const task = await createStoredTask();
      const pending: Array<{
        request: Bili23JobRequest;
        resolve: (event: Bili23WorkerEvent) => void;
      }> = [];
      const orchestration = createOrchestration(
        (request) =>
          new Promise<Bili23WorkerEvent>((resolve) => {
            pending.push({ request, resolve });
          }),
      );
      orchestration.scheduleMetadataBackfill((await tasks.listTasks()).tasks);
      await waitFor(() => pending.length === 1);

      let manualSettled = false;
      const manual = orchestration.refreshMetadata(task.id);
      void manual.then(() => {
        manualSettled = true;
      });
      await tick(10);
      expect(pending).toHaveLength(1);
      expect(manualSettled).toBe(false);

      pending[0]!.resolve(metadataDone({ uploader: 'BG' }));
      const manualResult = await manual;
      await orchestration.settle();
      expect(pending).toHaveLength(1);
      expect(manualResult).toMatchObject({
        ok: true,
        task: { metadata: { uploader: 'BG', status: 'ok' } },
      });
      expect((await tasks.getTask(task.id))?.metadata?.uploader).toBe('BG');
    });

    it('shares one in-flight fetch between concurrent manual refreshes of the same task', async () => {
      const task = await createStoredTask();
      const pending: Array<{
        request: Bili23JobRequest;
        resolve: (event: Bili23WorkerEvent) => void;
      }> = [];
      const orchestration = createOrchestration(
        (request) =>
          new Promise<Bili23WorkerEvent>((resolve) => {
            pending.push({ request, resolve });
          }),
      );

      const first = orchestration.refreshMetadata(task.id);
      await waitFor(() => pending.length === 1);
      const second = orchestration.refreshMetadata(task.id);
      await tick(10);
      expect(pending).toHaveLength(1);

      pending[0]!.resolve(metadataDone({ uploader: 'ONCE' }));
      const [firstResult, secondResult] = await Promise.all([first, second]);
      await orchestration.settle();

      expect(pending).toHaveLength(1);
      expect(firstResult).toMatchObject({
        ok: true,
        task: { metadata: { uploader: 'ONCE' } },
      });
      expect(secondResult).toMatchObject({
        ok: true,
        task: { metadata: { uploader: 'ONCE' } },
      });
      expect(secondResult).toBe(firstResult);
      expect((await tasks.getTask(task.id))?.metadata?.uploader).toBe('ONCE');
    });

    it('joins an already queued manual refresh instead of enqueueing a second fetch', async () => {
      const a = await createStoredTask('BV12345678901');
      const b = await createStoredTask('BV12345678902');
      const pending: Array<{
        request: Bili23JobRequest;
        resolve: (event: Bili23WorkerEvent) => void;
      }> = [];
      const orchestration = createOrchestration(
        (request) =>
          new Promise<Bili23WorkerEvent>((resolve) => {
            pending.push({ request, resolve });
          }),
      );

      const refreshA = orchestration.refreshMetadata(a.id);
      await waitFor(() => pending.length === 1);
      const firstB = orchestration.refreshMetadata(b.id);
      await tick(5);
      const secondB = orchestration.refreshMetadata(b.id);
      await tick(10);
      expect(pending).toHaveLength(1);

      pending[0]!.resolve(metadataDone({ uploader: 'A' }));
      await waitFor(() => pending.length === 2);
      expect(pending[1]?.request).toMatchObject({
        kind: 'fetch-metadata',
        bvid: b.source.bvid,
      });
      pending[1]!.resolve(metadataDone({ uploader: 'B-ONCE' }));
      const [resultA, firstBResult, secondBResult] = await Promise.all([
        refreshA,
        firstB,
        secondB,
      ]);
      await orchestration.settle();

      expect(pending).toHaveLength(2);
      expect(resultA).toMatchObject({ ok: true });
      expect(firstBResult).toMatchObject({
        ok: true,
        task: { metadata: { uploader: 'B-ONCE' } },
      });
      expect(secondBResult).toMatchObject({
        ok: true,
        task: { metadata: { uploader: 'B-ONCE' } },
      });
      expect(secondBResult).toBe(firstBResult);
    });

    it('starts a fresh fetch after a failed refresh when the user clicks again', async () => {
      const task = await createStoredTask();
      const pending: Array<{
        request: Bili23JobRequest;
        resolve: (event: Bili23WorkerEvent) => void;
      }> = [];
      const orchestration = createOrchestration(
        (request) =>
          new Promise<Bili23WorkerEvent>((resolve) => {
            pending.push({ request, resolve });
          }),
      );

      const first = orchestration.refreshMetadata(task.id);
      await waitFor(() => pending.length === 1);
      pending[0]!.resolve(failure('NETWORK_ERROR'));
      await expect(first).resolves.toMatchObject({
        ok: false,
        code: 'METADATA_FETCH_FAILED',
      });

      const second = orchestration.refreshMetadata(task.id);
      await waitFor(() => pending.length === 2);
      pending[1]!.resolve(metadataDone({ uploader: 'RETRY' }));
      await expect(second).resolves.toMatchObject({
        ok: true,
        task: { metadata: { uploader: 'RETRY', status: 'ok' } },
      });
      await orchestration.settle();
      expect(pending).toHaveLength(2);
    });

    it('returns the latest task to a joined waiter when a background item finds cached metadata early', async () => {
      const b = await createStoredTask('BV12345678902');
      await tasks.patchTask(b.id, (current) => {
        current.metadata = {
          status: 'ok',
          fetchedAt: '2026-12-27T10:00:00.000Z',
          lastAttemptAt: '2026-12-27T10:00:00.000Z',
          errorCode: null,
          tid: null,
          tidV2: null,
          mainCategory: '未分类',
          subCategory: null,
          tags: [],
          uploader: 'CACHED',
          publishedAt: null,
          durationSeconds: null,
          stats: null,
          description: null,
        };
        return current;
      });
      const requests: Bili23JobRequest[] = [];
      const orchestration = createOrchestration(async (request) => {
        requests.push(request);
        return metadataDone({ uploader: 'FETCHED' });
      });
      const originalGetTask = tasks.getTask.bind(tasks);
      let held = false;
      let releaseRead: (() => void) | undefined;
      const readGate = new Promise<void>((resolve) => {
        releaseRead = resolve;
      });
      let enteredGate: (() => void) | undefined;
      const gateEntered = new Promise<void>((resolve) => {
        enteredGate = resolve;
      });
      vi.spyOn(tasks, 'getTask').mockImplementation(async (taskId) => {
        if (taskId === b.id && !held) {
          held = true;
          enteredGate?.();
          await readGate;
        }
        return originalGetTask(taskId);
      });

      orchestration.scheduleMetadataBackfill([
        { id: b.id, metadata: undefined },
      ]);
      await gateEntered;
      const manual = orchestration.refreshMetadata(b.id);
      await tick(10);
      releaseRead?.();

      await expect(manual).resolves.toMatchObject({
        ok: true,
        task: { metadata: { uploader: 'CACHED' } },
      });
      await orchestration.settle();
      expect(requests).toEqual([]);
      expect((await originalGetTask(b.id))?.metadata?.uploader).toBe('CACHED');
    });

    it('records write failures as attempted so the same session does not refetch automatically', async () => {
      const task = await createStoredTask();
      const metadataRequests: Bili23JobRequest[] = [];
      const orchestration = createOrchestration(async (request) => {
        if (request.kind === 'fetch-metadata') {
          metadataRequests.push(request);
          return metadataDone();
        }
        return failure('WORKER_CRASHED');
      });
      const patchSpy = vi
        .spyOn(tasks, 'patchTask')
        .mockRejectedValueOnce(new Error('disk write failed'));

      orchestration.scheduleMetadataBackfill((await tasks.listTasks()).tasks);
      await orchestration.settle();
      expect(patchSpy).toHaveBeenCalledTimes(1);
      expect(metadataRequests).toHaveLength(1);
      expect((await tasks.getTask(task.id))?.metadata).toBeUndefined();

      orchestration.scheduleMetadataBackfill((await tasks.listTasks()).tasks);
      await orchestration.settle();
      expect(metadataRequests).toHaveLength(1);
    });
  });
});
