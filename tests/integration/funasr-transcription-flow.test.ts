import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SettingsStore } from '../../src/pipeline/settings-store.js';
import { TaskStore } from '../../src/pipeline/task-store.js';
import { TaskOrchestration } from '../../src/main/task-orchestration.js';
import {
  createDirectTask,
  probePartsSingleEvent,
} from '../helpers/direct-create.js';
import { getEvidenceError } from '../../src/shared/evidence-contracts.js';
import {
  parseSrt,
  buildEvidence,
  discoverSubtitles,
  selectSubtitle,
  resolveSelection,
} from '../../src/pipeline/subtitle-processor.js';
import {
  buildPackage,
  computeEvidenceFingerprint,
} from '../../src/pipeline/evidence-package.js';
import type {
  Bili23JobRequest,
  Bili23WorkerEvent,
} from '../../src/shared/download-contracts.js';
import type { TaskRecord } from '../../src/shared/task-schema.js';

const ASR_SRT =
  '1\n00:00:00,000 --> 00:00:03,000\n本地 FunASR 中文转写\n\n2\n00:00:04,000 --> 00:00:06,000\n第二句\n';

function sha256Of(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

function stageOf(task: TaskRecord, name: string) {
  const stage = task.stages.find((entry) => entry.name === name);
  if (!stage) throw new Error(`missing stage ${name}`);
  return stage;
}

function failEvent(code: string): Bili23WorkerEvent {
  const error = getEvidenceError(code) ?? {
    code,
    needsUser: true,
    message: code,
    retryAction: '重试。',
  };
  return { jobId: 'job', kind: 'done', ok: false, error, artifacts: [] };
}

async function buildFakePackage(
  task: TaskRecord,
  taskDir: string,
  srt: string,
  relativePath: string,
  request: Bili23JobRequest,
): Promise<Bili23WorkerEvent> {
  const parsed = parseSrt(srt, task.source.episodeNumber, 'ai');
  if (!parsed.ok) return failEvent(parsed.error.code);
  const chunks = buildEvidence(parsed.value.cues);
  const selection = {
    candidate: {
      relativePath,
      fileName: path.basename(relativePath),
      registered: true,
      language: 'zh',
      subtitleType: 'ai' as const,
      sha256: sha256Of(srt),
      sizeBytes: Buffer.byteLength(srt, 'utf8'),
    },
    path: path.join(taskDir, 'source', 'attempt-001', relativePath),
  };
  const evidenceSha256 = computeEvidenceFingerprint({
    task,
    selection,
    cues: parsed.value.cues,
    chunks,
  });
  const stagingDir = path.join(taskDir, 'package-next-4242');
  const generatedAt =
    request.kind === 'run-stage' && request.stage === 'package'
      ? (request.packageGeneratedAt ?? new Date().toISOString())
      : new Date().toISOString();
  const built = await buildPackage({
    taskDir,
    stagingDir,
    task,
    selection,
    cues: parsed.value.cues,
    chunks,
    evidenceSha256,
    packageRevision: task.package.revision + 1,
    generatedAt,
  });
  if (!built.ok) return failEvent(built.error.code);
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
        generatedAt,
        files: built.value.files,
      },
    },
  };
}

async function makeHarness(options: { cancelResolves?: boolean } = {}) {
  const directory = await fs.mkdtemp(
    path.join(process.env.TEMP ?? '/tmp', 'v2k-asrflow-'),
  );
  const taskRoot = path.join(directory, 'tasks');
  const settingsStore = new SettingsStore(
    path.join(directory, 'settings.json'),
  );
  await settingsStore.saveTaskRoot(taskRoot);
  const tasks = new TaskStore(taskRoot);
  const requests: Bili23JobRequest[] = [];
  let asrRequest: Bili23JobRequest | null = null;
  let asrCancelled = false;
  let resolveAsr: ((event: Bili23WorkerEvent) => void) | null = null;
  const asrDeferred = {
    promise: new Promise<Bili23WorkerEvent>((resolve) => {
      resolveAsr = resolve;
    }),
    resolve: (event: Bili23WorkerEvent) => resolveAsr?.(event),
  };

  const orchestration = new TaskOrchestration({
    taskStore: tasks,
    loadSettings: () => settingsStore.load(),
    asrClient: {
      scriptPath: path.join(directory, 'asr_caption.py'),
      probeEnvironment: async () => ({
        ok: true,
        pythonPath: path.join(directory, 'fake-python.exe'),
      }),
    },
    runJob: async (request, controls) => {
      requests.push(request);
      if (request.kind === 'asr-caption') {
        asrRequest = request;
        controls?.onCancelReady?.(() => {
          asrCancelled = true;
          if (options.cancelResolves !== false) {
            asrDeferred.resolve(failEvent('ASR_FAILED'));
          }
        });
        return asrDeferred.promise;
      }
      if (request.kind !== 'run-stage') {
        return probePartsSingleEvent(request) ?? failEvent('LINK_PARSE_FAILED');
      }
      const taskId = request.jobId.split(':')[0]!;
      const taskDir = request.taskRootDir;
      if (request.stage === 'environment') {
        return {
          jobId: request.jobId,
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
      if (request.stage === 'link') {
        return {
          jobId: request.jobId,
          kind: 'done',
          ok: true,
          outcome: {
            kind: 'run-stage',
            stage: 'link',
            message: null,
            metadata: {
              title: '测试视频',
              videoTitle: '测试视频',
              uploader: 'UP',
              durationSeconds: 120,
              bvid: 'BV12345678901',
              episodeNumber: 1,
            },
            artifacts: [],
          },
        };
      }
      if (request.stage === 'material') {
        const dir = path.join(taskDir, 'source', request.attemptDirName);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(path.join(dir, 'video.mp4'), 'VIDEO-BYTES');
        const data = await fs.readFile(path.join(dir, 'video.mp4'));
        return {
          jobId: request.jobId,
          kind: 'done',
          ok: true,
          outcome: {
            kind: 'run-stage',
            stage: 'material',
            message: null,
            metadata: null,
            artifacts: [
              {
                fileName: 'video.mp4',
                kind: 'video',
                sizeBytes: data.length,
                sha256: sha256Of(data),
              },
            ],
          },
        };
      }
      if (request.stage === 'subtitle') {
        const task = (await tasks.getTask(taskId))!;
        const discovered = await discoverSubtitles({
          taskDir,
          attemptDirName: request.attemptDirName,
          task,
          ...(request.subtitleTracks !== undefined
            ? { subtitleTracks: request.subtitleTracks }
            : {}),
        });
        const selected = discovered.ok
          ? selectSubtitle(discovered.value, request.subtitleLanguage ?? 'auto')
          : discovered;
        if (!selected.ok) {
          return {
            jobId: request.jobId,
            kind: 'done',
            ok: false,
            error: selected.error,
            artifacts: [],
          };
        }
        const selection = resolveSelection(
          taskDir,
          request.attemptDirName,
          selected.value,
        );
        const found = await fs.readFile(selection.path, 'utf8');
        const relativePath = `source/${request.attemptDirName}/${selected.value.relativePath}`;
        const parsed = parseSrt(
          found,
          task.source.episodeNumber,
          selected.value.subtitleType,
        );
        if (!parsed.ok) {
          return failEvent(parsed.error.code);
        }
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
              path: relativePath,
              relativePath: selected.value.relativePath,
              language: selected.value.language,
              subtitleType: selected.value.subtitleType,
              cueCount: parsed.value.cues.length,
              coveredSeconds: parsed.value.coveredSeconds,
              sha256: selected.value.sha256,
              sizeBytes: selected.value.sizeBytes,
            },
          },
        };
      }
      if (request.stage === 'package') {
        const task = (await tasks.getTask(taskId))!;
        const current = task.artifacts.find(
          (entry) => entry.kind === 'subtitle' && entry.lifecycle === 'current',
        );
        const srtPath = current
          ? path.join(taskDir, ...current.path.split('/'))
          : path.join(taskDir, 'source', 'attempt-001', 'funasr-zh.srt');
        const srt = await fs.readFile(srtPath, 'utf8');
        const relative = path.relative(
          path.join(taskDir, 'source', 'attempt-001'),
          srtPath,
        );
        return buildFakePackage(
          task,
          taskDir,
          srt,
          relative.split(path.sep).join('/'),
          request,
        );
      }
      return failEvent('STAGE_NOT_AVAILABLE');
    },
  });
  return {
    directory,
    taskRoot,
    settingsStore,
    tasks,
    requests,
    orchestration,
    cleanup: () => fs.rm(directory, { recursive: true, force: true }),
    asrDeferred,
    getAsrRequest: () => asrRequest,
    wasAsrCancelled: () => asrCancelled,
  };
}

describe('FunASR transcription orchestration', () => {
  let cleanup: () => Promise<void>;

  beforeEach(() => {
    cleanup = async () => undefined;
  });

  afterEach(async () => {
    await cleanup();
  });

  it('registers funasr-zh.srt as a current artifact and continues to package', async () => {
    const harness = await makeHarness();
    cleanup = harness.cleanup;
    const created = await createDirectTask(
      harness.orchestration,
      'BV12345678901',
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await harness.orchestration.settle();
    const before = (await harness.tasks.getTask(created.task.id))!;
    expect(stageOf(before, 'subtitle')).toMatchObject({
      status: 'needs_user',
      code: 'SUBTITLE_NO_TRACKS',
    });

    const resultPromise = harness.orchestration.transcribeWithAsr(
      created.task.id,
    );
    for (let i = 0; i < 100 && !harness.getAsrRequest(); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    const asrReq = harness.getAsrRequest();
    expect(asrReq).toMatchObject({
      kind: 'asr-caption',
      language: 'zh',
      model: 'iic/SenseVoiceSmall',
    });
    const asrAttemptDir =
      typeof before.paths.source === 'string'
        ? before.paths.source.split('/')[1]!
        : 'attempt-001';
    await fs.mkdir(
      path.join(harness.taskRoot, created.task.id, 'source', asrAttemptDir),
      { recursive: true },
    );
    await fs.writeFile(
      path.join(
        harness.taskRoot,
        created.task.id,
        'source',
        asrAttemptDir,
        'funasr-zh.srt',
      ),
      ASR_SRT,
      'utf8',
    );
    harness.asrDeferred.resolve({
      jobId: 'asr',
      kind: 'done',
      ok: true,
      outcome: {
        kind: 'asr-caption',
        artifacts: [
          {
            fileName: 'funasr-zh.srt',
            kind: 'subtitle',
            sha256: sha256Of(ASR_SRT),
            sizeBytes: Buffer.byteLength(ASR_SRT, 'utf8'),
          },
        ],
      },
    });
    const result = await resultPromise;
    expect(result.ok).toBe(true);
    await harness.orchestration.settle();
    const after = (await harness.tasks.getTask(created.task.id))!;
    expect(stageOf(after, 'subtitle').status).toBe('succeeded');
    expect(stageOf(after, 'package').status).toBe('succeeded');
    expect(after.artifacts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: `source/${asrAttemptDir}/funasr-zh.srt`,
          kind: 'subtitle',
          lifecycle: 'current',
          sha256: sha256Of(ASR_SRT),
        }),
      ]),
    );
    const packageEntries = await fs.readdir(
      path.join(harness.taskRoot, created.task.id, 'package'),
    );
    expect(packageEntries).toEqual(
      expect.arrayContaining([
        'README.md',
        'checklist.md',
        'evidence',
        'evidence.json',
        'instructions.md',
        'output-template.md',
        'source.json',
      ]),
    );
    const sourceJson = await fs.readFile(
      path.join(harness.taskRoot, created.task.id, 'package', 'source.json'),
      'utf8',
    );
    expect(sourceJson).toContain('funasr-zh.srt');
  });

  it('surfaces ASR_ENV_MISSING and keeps subtitle needs_user', async () => {
    const harness = await makeHarness();
    cleanup = harness.cleanup;
    (
      harness.orchestration as unknown as {
        asrClient: { probeEnvironment: () => Promise<unknown> };
      }
    ).asrClient.probeEnvironment = async () => ({
      ok: false,
      error: getEvidenceError('ASR_ENV_MISSING')!,
    });
    const created = await createDirectTask(
      harness.orchestration,
      'BV12345678901',
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await harness.orchestration.settle();

    const result = await harness.orchestration.transcribeWithAsr(
      created.task.id,
    );
    expect(result).toMatchObject({ ok: false, code: 'ASR_ENV_MISSING' });
    const after = (await harness.tasks.getTask(created.task.id))!;
    expect(stageOf(after, 'subtitle')).toMatchObject({
      status: 'needs_user',
      code: 'ASR_ENV_MISSING',
    });
  });

  it('maps WORKER_TIMEOUT from the ASR job to ASR_TIMEOUT', async () => {
    const harness = await makeHarness();
    cleanup = harness.cleanup;
    const created = await createDirectTask(
      harness.orchestration,
      'BV12345678901',
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await harness.orchestration.settle();

    const resultPromise = harness.orchestration.transcribeWithAsr(
      created.task.id,
    );
    for (let i = 0; i < 100 && !harness.getAsrRequest(); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    harness.asrDeferred.resolve(failEvent('WORKER_TIMEOUT'));
    const result = await resultPromise;
    expect(result).toMatchObject({ ok: false, code: 'ASR_TIMEOUT' });
    const after = (await harness.tasks.getTask(created.task.id))!;
    expect(stageOf(after, 'subtitle')).toMatchObject({
      status: 'needs_user',
      code: 'ASR_TIMEOUT',
    });
  });

  it('maps WORKER_CRASHED from the ASR job to ASR_FAILED without diagnostic leakage', async () => {
    const harness = await makeHarness();
    cleanup = harness.cleanup;
    const created = await createDirectTask(
      harness.orchestration,
      'BV12345678901',
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await harness.orchestration.settle();

    const resultPromise = harness.orchestration.transcribeWithAsr(
      created.task.id,
    );
    for (let i = 0; i < 100 && !harness.getAsrRequest(); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    harness.asrDeferred.resolve(failEvent('WORKER_CRASHED'));
    const result = await resultPromise;
    expect(result).toMatchObject({ ok: false, code: 'ASR_FAILED' });
    const after = (await harness.tasks.getTask(created.task.id))!;
    const subtitle = stageOf(after, 'subtitle');
    expect(subtitle).toMatchObject({
      status: 'needs_user',
      code: 'ASR_FAILED',
    });
    expect(JSON.stringify(subtitle)).not.toContain(process.env.TEMP ?? '/tmp');
    expect(
      harness.requests.some((request) => request.kind === 'asr-caption'),
    ).toBe(true);
  });

  it('returns ASR_VIDEO_MISSING without dispatching an ASR job when the video is gone', async () => {
    const harness = await makeHarness();
    cleanup = harness.cleanup;
    const created = await createDirectTask(
      harness.orchestration,
      'BV12345678901',
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await harness.orchestration.settle();
    const before = (await harness.tasks.getTask(created.task.id))!;
    for (const artifact of before.artifacts) {
      if (artifact.kind === 'video' && artifact.lifecycle === 'current') {
        artifact.lifecycle = 'deleted';
      }
    }
    before.paths.video = null;
    await harness.tasks.updateTask(before);

    const result = await harness.orchestration.transcribeWithAsr(
      created.task.id,
    );
    expect(result).toMatchObject({ ok: false, code: 'ASR_VIDEO_MISSING' });
    expect(
      harness.requests.some((request) => request.kind === 'asr-caption'),
    ).toBe(false);
    const after = (await harness.tasks.getTask(created.task.id))!;
    expect(stageOf(after, 'subtitle')).toMatchObject({
      status: 'needs_user',
      code: 'ASR_VIDEO_MISSING',
    });
  });

  it('returns STAGE_BUSY for a concurrent transcription request', async () => {
    const harness = await makeHarness();
    cleanup = harness.cleanup;
    const created = await createDirectTask(
      harness.orchestration,
      'BV12345678901',
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await harness.orchestration.settle();

    const first = harness.orchestration.transcribeWithAsr(created.task.id);
    for (let i = 0; i < 100 && !harness.getAsrRequest(); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    const second = await harness.orchestration.transcribeWithAsr(
      created.task.id,
    );
    expect(second).toMatchObject({ ok: false, code: 'STAGE_BUSY' });
    harness.asrDeferred.resolve(failEvent('ASR_FAILED'));
    const firstResult = await first;
    expect(firstResult).toMatchObject({ ok: false, code: 'ASR_FAILED' });
    // The lane is released after the failure so a later request is accepted.
    const third = await harness.orchestration.transcribeWithAsr(
      created.task.id,
    );
    expect(third).toMatchObject({ ok: false, code: 'ASR_FAILED' });
    expect(
      harness.requests.filter((request) => request.kind === 'asr-caption'),
    ).toHaveLength(2);
  });

  it('keeps manual .srt placement and retry usable after an ASR failure', async () => {
    const harness = await makeHarness();
    cleanup = harness.cleanup;
    const created = await createDirectTask(
      harness.orchestration,
      'BV12345678901',
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await harness.orchestration.settle();
    const before = (await harness.tasks.getTask(created.task.id))!;
    const attemptDir =
      typeof before.paths.source === 'string'
        ? before.paths.source.split('/')[1]!
        : `attempt-${String(stageOf(before, 'subtitle').attempt).padStart(3, '0')}`;

    const asrPromise = harness.orchestration.transcribeWithAsr(created.task.id);
    for (let i = 0; i < 100 && !harness.getAsrRequest(); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    harness.asrDeferred.resolve(failEvent('WORKER_CRASHED'));
    expect(await asrPromise).toMatchObject({ ok: false, code: 'ASR_FAILED' });
    const failed = (await harness.tasks.getTask(created.task.id))!;
    expect(stageOf(failed, 'subtitle')).toMatchObject({
      status: 'needs_user',
      code: 'ASR_FAILED',
    });

    const manualPath = path.join(
      harness.taskRoot,
      created.task.id,
      'source',
      attemptDir,
      'zh.human.srt',
    );
    await fs.mkdir(path.dirname(manualPath), { recursive: true });
    await fs.writeFile(manualPath, ASR_SRT, 'utf8');
    const retried = await harness.orchestration.retryStage(
      created.task.id,
      'subtitle',
    );
    expect(retried.ok).toBe(true);
    await harness.orchestration.settle();
    const after = (await harness.tasks.getTask(created.task.id))!;
    expect(stageOf(after, 'subtitle')).toMatchObject({
      status: 'succeeded',
      code: null,
    });
    expect(stageOf(after, 'package')).toMatchObject({
      status: 'succeeded',
      code: null,
    });
    expect(after.subtitle).toMatchObject({
      path: `source/${attemptDir}/zh.human.srt`,
      subtitleType: 'human',
      language: 'zh',
    });
    const packageEntries = await fs.readdir(
      path.join(harness.taskRoot, created.task.id, 'package'),
    );
    expect(packageEntries).toEqual(
      expect.arrayContaining([
        'README.md',
        'checklist.md',
        'evidence',
        'evidence.json',
        'instructions.md',
        'output-template.md',
        'source.json',
      ]),
    );
  });

  it('keeps transcription retryable after an invalid-format result', async () => {
    const harness = await makeHarness();
    cleanup = harness.cleanup;
    const created = await createDirectTask(
      harness.orchestration,
      'BV12345678901',
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await harness.orchestration.settle();

    const first = harness.orchestration.transcribeWithAsr(created.task.id);
    for (let i = 0; i < 100 && !harness.getAsrRequest(); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    harness.asrDeferred.resolve(failEvent('SUBTITLE_INVALID_FORMAT'));
    expect(await first).toMatchObject({
      ok: false,
      code: 'SUBTITLE_INVALID_FORMAT',
    });
    const failed = (await harness.tasks.getTask(created.task.id))!;
    expect(stageOf(failed, 'subtitle')).toMatchObject({
      status: 'needs_user',
      code: 'SUBTITLE_INVALID_FORMAT',
    });

    const second = await harness.orchestration.transcribeWithAsr(
      created.task.id,
    );
    const asrJobs = harness.requests.filter(
      (request) => request.kind === 'asr-caption',
    );
    expect(asrJobs).toHaveLength(2);
    expect(second).toMatchObject({ ok: false });
    expect(['ASR_FAILED', 'SUBTITLE_INVALID_FORMAT']).toContain(
      !second.ok ? second.code : '',
    );
  });

  it('cancels a running transcription and keeps subtitle needs_user with DOWNLOAD_CANCELLED', async () => {
    const harness = await makeHarness();
    cleanup = harness.cleanup;
    const created = await createDirectTask(
      harness.orchestration,
      'BV12345678901',
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await harness.orchestration.settle();

    const resultPromise = harness.orchestration.transcribeWithAsr(
      created.task.id,
    );
    for (let i = 0; i < 100 && !harness.getAsrRequest(); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    const cancelResult = await harness.orchestration.cancelStage(
      created.task.id,
    );
    expect(cancelResult.ok).toBe(true);
    expect(harness.wasAsrCancelled()).toBe(true);
    expect(await resultPromise).toMatchObject({
      ok: false,
      code: 'DOWNLOAD_CANCELLED',
    });
    const after = (await harness.tasks.getTask(created.task.id))!;
    expect(stageOf(after, 'subtitle')).toMatchObject({
      status: 'needs_user',
      code: 'DOWNLOAD_CANCELLED',
    });
    expect(
      after.artifacts.find((entry) => entry.path.endsWith('funasr-zh.srt')),
    ).toBeUndefined();
    await expect(
      fs.readdir(path.join(harness.taskRoot, created.task.id, 'package')),
    ).rejects.toThrow();
  });

  it('uses non-empty asrModel and asrLanguage settings in the worker request', async () => {
    const harness = await makeHarness();
    cleanup = harness.cleanup;
    await harness.settingsStore.updateSettings({
      asrModel: 'CustomSenseVoice',
      asrLanguage: 'ja',
    });
    const created = await createDirectTask(
      harness.orchestration,
      'BV12345678901',
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await harness.orchestration.settle();

    const resultPromise = harness.orchestration.transcribeWithAsr(
      created.task.id,
    );
    for (let i = 0; i < 100 && !harness.getAsrRequest(); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect(harness.getAsrRequest()).toMatchObject({
      kind: 'asr-caption',
      model: 'CustomSenseVoice',
      language: 'ja',
    });
    harness.asrDeferred.resolve(failEvent('ASR_FAILED'));
    await resultPromise;
  });

  it('removes an unregistered funasr-zh.srt written during the cancellation window', async () => {
    const harness = await makeHarness({ cancelResolves: false });
    cleanup = harness.cleanup;
    const created = await createDirectTask(
      harness.orchestration,
      'BV12345678901',
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await harness.orchestration.settle();
    const before = (await harness.tasks.getTask(created.task.id))!;
    const asrAttemptDir =
      typeof before.paths.source === 'string'
        ? before.paths.source.split('/')[1]!
        : 'attempt-001';
    const attemptPath = path.join(
      harness.taskRoot,
      created.task.id,
      'source',
      asrAttemptDir,
    );

    const resultPromise = harness.orchestration.transcribeWithAsr(
      created.task.id,
    );
    for (let i = 0; i < 100 && !harness.getAsrRequest(); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    const cancelResult = await harness.orchestration.cancelStage(
      created.task.id,
    );
    expect(cancelResult.ok).toBe(true);
    expect(harness.wasAsrCancelled()).toBe(true);
    await fs.mkdir(attemptPath, { recursive: true });
    await fs.writeFile(path.join(attemptPath, 'funasr-zh.srt'), ASR_SRT);
    await fs.writeFile(
      path.join(attemptPath, 'funasr-zh.srt.tmp-99999'),
      ASR_SRT,
    );
    harness.asrDeferred.resolve({
      jobId: 'asr',
      kind: 'done',
      ok: true,
      outcome: {
        kind: 'asr-caption',
        artifacts: [
          {
            fileName: 'funasr-zh.srt',
            kind: 'subtitle',
            sha256: sha256Of(ASR_SRT),
            sizeBytes: Buffer.byteLength(ASR_SRT, 'utf8'),
          },
        ],
      },
    });
    expect(await resultPromise).toMatchObject({
      ok: false,
      code: 'DOWNLOAD_CANCELLED',
    });
    await expect(
      fs.readFile(path.join(attemptPath, 'funasr-zh.srt'), 'utf8'),
    ).rejects.toThrow();
    await expect(
      fs.readFile(path.join(attemptPath, 'funasr-zh.srt.tmp-99999'), 'utf8'),
    ).rejects.toThrow();
    const after = (await harness.tasks.getTask(created.task.id))!;
    expect(stageOf(after, 'subtitle')).toMatchObject({
      status: 'needs_user',
      code: 'DOWNLOAD_CANCELLED',
    });
    expect(
      after.artifacts.find((entry) => entry.path.endsWith('funasr-zh.srt')),
    ).toBeUndefined();
    await expect(
      fs.readdir(path.join(harness.taskRoot, created.task.id, 'package')),
    ).rejects.toThrow();
  });

  it('selects funasr-zh.srt over a coexisting English SRT when SUBTITLE_NO_AVAILABLE', async () => {
    const harness = await makeHarness();
    cleanup = harness.cleanup;
    const created = await createDirectTask(
      harness.orchestration,
      'BV12345678901',
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await harness.orchestration.settle();
    const before = (await harness.tasks.getTask(created.task.id))!;
    const asrAttemptDir =
      typeof before.paths.source === 'string'
        ? before.paths.source.split('/')[1]!
        : 'attempt-001';
    const attemptPath = path.join(
      harness.taskRoot,
      created.task.id,
      'source',
      asrAttemptDir,
    );
    await fs.mkdir(attemptPath, { recursive: true });
    await fs.writeFile(
      path.join(attemptPath, 'en.srt'),
      '1\n00:00:00,000 --> 00:00:02,000\nEnglish subtitle\n',
      'utf8',
    );
    const subtitleStage = stageOf(before, 'subtitle');
    subtitleStage.status = 'needs_user';
    subtitleStage.code = 'SUBTITLE_NO_AVAILABLE';
    await harness.tasks.updateTask(before);

    const resultPromise = harness.orchestration.transcribeWithAsr(
      created.task.id,
    );
    for (let i = 0; i < 100 && !harness.getAsrRequest(); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    await fs.writeFile(
      path.join(attemptPath, 'funasr-zh.srt'),
      ASR_SRT,
      'utf8',
    );
    harness.asrDeferred.resolve({
      jobId: 'asr',
      kind: 'done',
      ok: true,
      outcome: {
        kind: 'asr-caption',
        artifacts: [
          {
            fileName: 'funasr-zh.srt',
            kind: 'subtitle',
            sha256: sha256Of(ASR_SRT),
            sizeBytes: Buffer.byteLength(ASR_SRT, 'utf8'),
          },
        ],
      },
    });
    expect(await resultPromise).toMatchObject({ ok: true });
    await harness.orchestration.settle();
    const after = (await harness.tasks.getTask(created.task.id))!;
    expect(stageOf(after, 'subtitle')).toMatchObject({
      status: 'succeeded',
      code: null,
    });
    expect(after.subtitle).toMatchObject({
      path: `source/${asrAttemptDir}/funasr-zh.srt`,
      language: 'zh',
      subtitleType: 'ai',
    });
    expect(stageOf(after, 'package').status).toBe('succeeded');
    expect(
      await fs.readFile(path.join(attemptPath, 'en.srt'), 'utf8'),
    ).toContain('English subtitle');
    const sourceJson = await fs.readFile(
      path.join(harness.taskRoot, created.task.id, 'package', 'source.json'),
      'utf8',
    );
    expect(sourceJson).toContain('funasr-zh.srt');
  });
});
