import {
  createDirectTask,
  probePartsSingleEvent,
} from '../helpers/direct-create.js';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
import {
  buildFinalNote,
  getResultError,
  parseFinalNoteHeader,
} from '../../src/shared/result-contracts.js';
import type { TaskRecord } from '../../src/shared/task-schema.js';
import type {
  Bili23JobRequest,
  Bili23WorkerEvent,
} from '../../src/shared/download-contracts.js';

const SRT =
  '1\n00:00:00,000 --> 00:00:03,000\n第一条中文\n\n2\n00:00:04,000 --> 00:00:06,000\n第二条中文\n';
const SRT_CHANGED =
  '1\n00:00:00,000 --> 00:00:03,000\n第一条中文已更新\n\n2\n00:00:04,000 --> 00:00:06,000\n第二条中文\n';

let directory: string;
let taskRoot: string;
let tasks: TaskStore;
let orchestration: TaskOrchestration;
let currentSrt: string;

function stageOf(task: TaskRecord, name: string) {
  const stage = task.stages.find((entry) => entry.name === name);
  if (!stage) throw new Error(`missing stage ${name}`);
  return stage;
}

function sha256Of(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

async function atomicWrite(target: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(target), { recursive: true });
  const temp = `${target}.tmp-${process.pid}-${randomUUID().slice(0, 8)}`;
  await fs.writeFile(temp, content, 'utf8');
  await fs.rename(temp, target);
}

async function commitPackageThroughWorker(
  task: TaskRecord,
  taskDir: string,
  srt: string,
  request?: Bili23JobRequest,
): Promise<Bili23WorkerEvent> {
  const chosen = task.subtitle.path ?? 'source/attempt-001/zh.human.srt';
  const data = await fs.readFile(path.join(taskDir, chosen));
  const parsed = parseSrt(
    data.toString('utf8'),
    task.source.episodeNumber,
    'human',
  );
  if (!parsed.ok) {
    throw new Error(parsed.error.code);
  }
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
  const stagingDir = path.join(
    taskDir,
    `package-next-${process.pid}-${randomUUID().slice(0, 8)}`,
  );
  const generatedAt =
    request?.kind === 'run-stage' && request.stage === 'package'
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
  if (!built.ok) {
    throw new Error(built.error.code);
  }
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

async function seedReadyTask(): Promise<{
  taskId: string;
  taskDir: string;
  note: string;
}> {
  const created = await createDirectTask(orchestration, 'BV12345678901');
  expect(created.ok).toBe(true);
  if (!created.ok) throw new Error(created.code);
  await orchestration.settle();
  const taskDir = path.join(taskRoot, created.task.id);
  const task = (await tasks.getTask(created.task.id))!;
  const note = buildFinalNote(
    '# 笔记\n[T01-000001] 00:00:00',
    1,
    task.package.evidenceSha256!,
  );
  return { taskId: created.task.id, taskDir, note };
}

beforeEach(async () => {
  directory = await fs.mkdtemp(
    path.join(process.env.TEMP ?? '/tmp', 'v2k-resultflow-'),
  );
  taskRoot = path.join(directory, 'tasks');
  const settings = new SettingsStore(path.join(directory, 'settings.json'));
  await settings.saveTaskRoot(taskRoot);
  tasks = new TaskStore(taskRoot);
  currentSrt = SRT;
  orchestration = new TaskOrchestration({
    taskStore: tasks,
    runJob: async (request) => {
      if (request.kind !== 'run-stage') {
        const probeParts = probePartsSingleEvent(request);
        if (probeParts) {
          return probeParts;
        }
        throw new Error('unexpected probe job');
      }
      const taskId = request.jobId.split(':')[0]!;
      const taskDir = request.taskRootDir;
      if (request.stage === 'environment') {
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
      if (request.stage === 'link') {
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
              durationSeconds: 120,
              bvid: 'BV12345678901',
              episodeNumber: 1,
            },
            artifacts: [],
          },
        };
      }
      if (request.stage === 'material') {
        const attemptDir = path.join(taskDir, 'source', request.attemptDirName);
        await fs.mkdir(attemptDir, { recursive: true });
        await fs.writeFile(path.join(attemptDir, 'zh.human.srt'), currentSrt);
        const videoBytes = Buffer.from('VIDEO-BYTES');
        await fs.writeFile(path.join(attemptDir, 'video.mp4'), videoBytes);
        return {
          jobId: 'job',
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
                sizeBytes: videoBytes.length,
                sha256: sha256Of(videoBytes),
              },
            ],
          },
        };
      }
      if (request.stage === 'subtitle') {
        const attemptDir = request.attemptDirName ?? 'attempt-001';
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
              path: `source/${attemptDir}/zh.human.srt`,
              relativePath: 'zh.human.srt',
              language: 'zh',
              subtitleType: 'human',
              cueCount: 2,
              coveredSeconds: 6,
              sha256: sha256Of(currentSrt),
              sizeBytes: Buffer.byteLength(currentSrt),
            },
          },
        };
      }
      const current = (await tasks.getTask(taskId))!;
      return commitPackageThroughWorker(current, taskDir, currentSrt, request);
    },
  });
});

afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('result validation orchestration flow', () => {
  it('saves a draft without running or final note, and invalidates an old validated state', async () => {
    const { taskId, taskDir, note } = await seedReadyTask();
    await atomicWrite(path.join(taskDir, 'notes', 'final.md'), note);
    const before = (await tasks.getTask(taskId))!;
    before.paths.finalNote = 'notes/final.md';
    before.result = {
      status: 'validated',
      userResultPath: 'result/user-result.md',
      validation: { valid: true, packageRevision: 1, anchorCount: 1 },
    };
    before.artifacts.push({
      path: 'notes/final.md',
      kind: 'final-note',
      sizeBytes: Buffer.byteLength(note),
      sha256: sha256Of(note),
      lifecycle: 'current',
    });
    await tasks.updateTask(before);

    const saved = await orchestration.saveUserResult(taskId, '# 新草稿\n01:30');
    expect(saved.ok).toBe(true);
    const after = (await tasks.getTask(taskId))!;
    expect(after.stages.every((stage) => stage.status !== 'running')).toBe(
      true,
    );
    expect(stageOf(after, 'manual')).toMatchObject({ status: 'needs_user' });
    expect(stageOf(after, 'result')).toMatchObject({ status: 'needs_user' });
    expect(after.result).toMatchObject({
      status: 'awaiting_result',
      userResultPath: 'result/user-result.md',
      validation: null,
    });
    expect(after.paths.result).toBe('result/user-result.md');
    expect(after.paths.finalNote).toBeNull();
    expect(
      after.artifacts.filter(
        (entry) => entry.kind === 'final-note' && entry.lifecycle === 'current',
      ),
    ).toHaveLength(0);
    expect(
      after.artifacts.some(
        (entry) =>
          entry.kind === 'final-note' && entry.lifecycle === 'superseded',
      ),
    ).toBe(true);
    expect(
      await fs.readFile(path.join(taskDir, 'result', 'user-result.md'), 'utf8'),
    ).toBe('# 新草稿\n01:30');

    // Simulate a process restart: a fresh TaskStore / TaskOrchestration pair
    // must still expose the draft as userResultText without storing it inside
    // task.json.
    const rawTask = await fs.readFile(path.join(taskDir, 'task.json'), 'utf8');
    expect(rawTask).not.toContain('userResultText');
    const reloadedStore = new TaskStore(taskRoot);
    const reloaded = (await reloadedStore.getTask(taskId))!;
    expect(reloaded).not.toHaveProperty('userResultText');
    expect(reloaded.result.status).toBe('awaiting_result');
    const reloadedOrchestration = new TaskOrchestration({
      taskStore: reloadedStore,
      runJob: async () => {
        throw new Error('no worker job expected');
      },
    });
    const draftAfterRestart = await reloadedOrchestration.saveUserResult(
      taskId,
      '# 重启后草稿\n01:30',
    );
    expect(draftAfterRestart).toMatchObject({
      ok: true,
      userResultText: '# 重启后草稿\n01:30',
    });
    expect(
      await fs.readFile(path.join(taskDir, 'result', 'user-result.md'), 'utf8'),
    ).toBe('# 重启后草稿\n01:30');
    const archives = await fs.readdir(path.join(taskDir, 'archive'));
    expect(archives).toHaveLength(1);
    expect(
      await fs.readFile(
        path.join(taskDir, 'archive', archives[0]!, 'final.md'),
        'utf8',
      ),
    ).toBe(note);
  });

  it('reports validation errors on the result stage and retries successfully', async () => {
    const { taskId, taskDir } = await seedReadyTask();
    const invalid = await orchestration.validateAndComplete(
      taskId,
      '草稿没有锚点',
    );
    expect(invalid).toMatchObject({
      ok: false,
      code: 'NO_TIME_ANCHOR',
      message: getResultError('NO_TIME_ANCHOR')?.message,
    });
    let after = (await tasks.getTask(taskId))!;
    expect(stageOf(after, 'result')).toMatchObject({
      status: 'failed',
      code: 'NO_TIME_ANCHOR',
      message: getResultError('NO_TIME_ANCHOR')?.message,
      retryAction: getResultError('NO_TIME_ANCHOR')?.retryAction,
    });
    expect(stageOf(after, 'result').finishedAt).not.toBeNull();
    expect(stageOf(after, 'manual')).toMatchObject({
      status: 'needs_user',
      code: null,
    });
    expect(after.result).toMatchObject({
      status: 'invalid',
      userResultPath: 'result/user-result.md',
    });
    expect(after.result.validation).toMatchObject({
      valid: false,
      code: 'NO_TIME_ANCHOR',
      packageRevision: 1,
    });
    expect(after.paths.finalNote).toBeNull();
    expect(
      await fs.readFile(path.join(taskDir, 'result', 'user-result.md'), 'utf8'),
    ).toBe('草稿没有锚点');
    expect(after.artifacts.some((entry) => entry.kind === 'final-note')).toBe(
      false,
    );

    const validMarkdown = '# 修正后的笔记\n[T01-000001] 00:00:00';
    const success = await orchestration.validateAndComplete(
      taskId,
      validMarkdown,
    );
    expect(success).toMatchObject({
      ok: true,
      validation: { valid: true, packageRevision: 1, anchorCount: 2 },
    });
    after = (await tasks.getTask(taskId))!;
    expect(after.result.status).toBe('validated');
    expect(stageOf(after, 'result')).toMatchObject({
      status: 'succeeded',
      code: null,
    });
    expect(stageOf(after, 'manual')).toMatchObject({
      status: 'succeeded',
      code: null,
    });
    expect(after.paths.finalNote).toBe('notes/final.md');
    const finalNote = await fs.readFile(
      path.join(taskDir, 'notes', 'final.md'),
      'utf8',
    );
    expect(finalNote).toBe(
      buildFinalNote(validMarkdown, 1, after.package.evidenceSha256!),
    );
    expect(parseFinalNoteHeader(finalNote)).toEqual({
      packageRevision: 1,
      evidenceSha256: after.package.evidenceSha256,
    });
    const artifacts = after.artifacts.filter(
      (entry) => entry.kind === 'final-note' && entry.lifecycle === 'current',
    );
    expect(artifacts).toHaveLength(1);
    expect(artifacts[0]).toMatchObject({
      path: 'notes/final.md',
      sizeBytes: Buffer.byteLength(finalNote),
      sha256: sha256Of(finalNote),
    });
    expect(
      await fs.readFile(path.join(taskDir, 'result', 'user-result.md'), 'utf8'),
    ).toBe(validMarkdown);
    expect(after.stages.every((stage) => stage.status !== 'running')).toBe(
      true,
    );
  });

  it('archives an existing final note when re-validating the same package revision', async () => {
    const { taskId, taskDir, note } = await seedReadyTask();
    const first = await orchestration.validateAndComplete(taskId, note);
    expect(first.ok).toBe(true);
    const firstNote = await fs.readFile(
      path.join(taskDir, 'notes', 'final.md'),
      'utf8',
    );
    const firstArtifact = (await tasks.getTask(taskId))!.artifacts.find(
      (entry) => entry.kind === 'final-note' && entry.lifecycle === 'current',
    );
    expect(firstArtifact).toBeDefined();

    const second = await orchestration.validateAndComplete(
      taskId,
      '# 第二次笔记\n01:30',
    );
    expect(second.ok).toBe(true);
    const after = (await tasks.getTask(taskId))!;
    expect(after.result.status).toBe('validated');
    expect(after.paths.finalNote).toBe('notes/final.md');
    const current = after.artifacts.filter(
      (entry) => entry.kind === 'final-note' && entry.lifecycle === 'current',
    );
    expect(current).toHaveLength(1);
    const finalText = await fs.readFile(
      path.join(taskDir, 'notes', 'final.md'),
      'utf8',
    );
    expect(current[0]?.sha256).toBe(sha256Of(finalText));
    const archiveDir = path.join(taskDir, 'archive');
    const folders = await fs.readdir(archiveDir);
    const archived = await Promise.all(
      folders.map((folder) =>
        fs.readFile(path.join(archiveDir, folder, 'final.md'), 'utf8'),
      ),
    );
    expect(archived).toContain(firstNote);
    expect(
      after.artifacts.filter(
        (entry) => entry.kind === 'final-note' && entry.lifecycle === 'current',
      ),
    ).toHaveLength(1);
    expect(
      after.artifacts.some(
        (entry) =>
          entry.kind === 'final-note' &&
          entry.lifecycle === 'superseded' &&
          entry.sha256 === sha256Of(firstNote),
      ),
    ).toBe(true);
  });

  it('clears stale result stage startedAt on successful validation', async () => {
    const { taskId, note } = await seedReadyTask();
    const before = (await tasks.getTask(taskId))!;
    const resultStage = stageOf(before, 'result');
    resultStage.startedAt = '2026-12-24T00:00:00.000Z';
    await tasks.updateTask(before);
    const success = await orchestration.validateAndComplete(taskId, note);
    expect(success.ok).toBe(true);
    const after = (await tasks.getTask(taskId))!;
    expect(stageOf(after, 'result').status).toBe('succeeded');
    expect(stageOf(after, 'result').startedAt).toBeNull();
  });

  it('rolls back the archived note and draft when result/user-result.md write fails', async () => {
    const { taskId, taskDir, note } = await seedReadyTask();
    const valid = await orchestration.validateAndComplete(taskId, note);
    expect(valid.ok).toBe(true);
    await atomicWrite(path.join(taskDir, 'result', 'user-result.md'), '旧草稿');
    await atomicWrite(path.join(taskDir, 'notes', 'final.md'), '旧最终笔记');
    const original = (await tasks.getTask(taskId))!;
    original.paths.finalNote = 'notes/final.md';
    original.result.validation = {
      valid: true,
      packageRevision: 1,
      anchorCount: 1,
    };
    await tasks.updateTask(original);

    // Create a real pre-existing final note on disk so the failed
    // result/user-result.md write must restore it from its exact archive target.
    await atomicWrite(path.join(taskDir, 'notes', 'final.md'), '旧最终笔记');
    const originalRename = fs.rename.bind(fs);
    let failDraftRename = true;
    const renameSpy = vi
      .spyOn(fs, 'rename')
      .mockImplementation(async (from, to) => {
        if (
          failDraftRename &&
          String(to).replace(/\\/g, '/').endsWith('/result/user-result.md')
        ) {
          failDraftRename = false;
          throw new Error('simulated user result write failure');
        }
        return originalRename(from, to);
      });
    const failed = await orchestration.validateAndComplete(
      taskId,
      '新草稿 01:30',
    );
    expect(failed).toMatchObject({ ok: false, code: 'RESULT_WRITE_FAILED' });
    expect(renameSpy).toHaveBeenCalled();
    expect(
      await fs.readFile(path.join(taskDir, 'notes', 'final.md'), 'utf8'),
    ).toBe('旧最终笔记');
    expect(
      await fs.readFile(path.join(taskDir, 'result', 'user-result.md'), 'utf8'),
    ).toBe('旧草稿');
    const restored = (await tasks.getTask(taskId))!;
    expect(restored.paths.finalNote).toBe('notes/final.md');
    expect(restored.result.status).toBe('validated');
    expect(
      restored.artifacts.some(
        (entry) => entry.kind === 'final-note' && entry.lifecycle === 'current',
      ),
    ).toBe(true);
  });

  it('rejects a stale final note after package revision change without writing', async () => {
    const { taskId, taskDir, note } = await seedReadyTask();
    const first = await orchestration.validateAndComplete(taskId, note);
    expect(first.ok).toBe(true);
    currentSrt = SRT_CHANGED;
    await fs.writeFile(
      path.join(taskDir, 'source', 'attempt-001', 'zh.human.srt'),
      SRT_CHANGED,
    );
    // task-recovery D6: retrying package with a tampered predecessor is
    // rejected with ARTIFACTS_INVALID and resets material/subtitle/package;
    // recovery then restarts from material and re-runs the chain.
    const direct = await orchestration.retryStage(taskId, 'package');
    expect(direct).toMatchObject({ ok: false, code: 'ARTIFACTS_INVALID' });
    const regenerated = await orchestration.retryStage(taskId, 'material');
    expect(regenerated.ok).toBe(true);
    await orchestration.settle();
    await orchestration.settle();
    const updated = (await tasks.getTask(taskId))!;
    expect(updated.package.revision).toBe(2);
    expect(updated.paths.finalNote).toBeNull();
    expect(updated.result.status).toBe('awaiting_result');
    expect(
      updated.artifacts.some(
        (entry) =>
          entry.kind === 'final-note' && entry.lifecycle === 'superseded',
      ),
    ).toBe(true);

    const stale = await orchestration.validateAndComplete(taskId, note);
    expect(stale).toMatchObject({
      ok: false,
      code: 'PACKAGE_REVISION_CHANGED',
    });
    expect(
      await fs.readFile(path.join(taskDir, 'result', 'user-result.md'), 'utf8'),
    ).toBe(note);
    expect(fsSync.existsSync(path.join(taskDir, 'notes', 'final.md'))).toBe(
      false,
    );

    // Even when task.json and paths.finalNote no longer know about the on-disk
    // note, a note file whose header carries an old version must be rejected
    // before any write, including when that file exceeds the 1 MiB draft cap.
    await fs.mkdir(path.join(taskDir, 'notes'), { recursive: true });
    await fs.writeFile(
      path.join(taskDir, 'notes', 'final.md'),
      `${note}\n${'x'.repeat(1048577)}`,
    );
    const staleHeader = await orchestration.validateAndComplete(
      taskId,
      buildFinalNote('# 新笔记\n01:30', 2, updated.package.evidenceSha256!),
    );
    expect(staleHeader).toMatchObject({
      ok: false,
      code: 'PACKAGE_REVISION_CHANGED',
    });
    expect(
      await fs.readFile(path.join(taskDir, 'result', 'user-result.md'), 'utf8'),
    ).toBe(note);
    await fs.rm(path.join(taskDir, 'notes', 'final.md'));

    const fresh = await orchestration.validateAndComplete(
      taskId,
      buildFinalNote('# 新笔记\n01:30', 2, updated.package.evidenceSha256!),
    );
    expect(fresh).toMatchObject({
      ok: true,
      validation: { valid: true, packageRevision: 2 },
    });
  });

  it('detects corrupted evidence packages before writing', async () => {
    const { taskId, taskDir } = await seedReadyTask();
    await fs.writeFile(
      path.join(taskDir, 'package', 'evidence.json'),
      '{"schemaVersion":1,"cues":[],"chunks":[]}',
    );
    const outcome = await orchestration.validateAndComplete(
      taskId,
      '# 篡改包\n01:30',
    );
    expect(outcome).toMatchObject({
      ok: false,
      code: 'PACKAGE_VERIFY_FAILED',
      message: expect.stringContaining('重新生成任务包'),
    });
    expect(
      fsSync.existsSync(path.join(taskDir, 'result', 'user-result.md')),
    ).toBe(false);
  });

  it('rejects an old-rules package with regenerate guidance and accepts it after regeneration', async () => {
    const { taskId, taskDir } = await seedReadyTask();
    const before = (await tasks.getTask(taskId))!;
    const srtPath = path.join(taskDir, 'source', 'attempt-001', 'zh.human.srt');
    const srtData = await fs.readFile(srtPath);
    const parsed = parseSrt(srtData.toString('utf8'), 1, 'human');
    if (!parsed.ok) throw new Error(parsed.error.code);
    const chunks = buildEvidence(parsed.value.cues);
    const oldSha = computeEvidenceFingerprint({
      rulesVersion: '1.0.0',
      task: before,
      selection: {
        candidate: {
          relativePath: 'zh.human.srt',
          fileName: 'zh.human.srt',
          registered: true,
          language: before.subtitle.language,
          subtitleType: 'human',
          sha256: sha256Of(srtData),
          sizeBytes: srtData.length,
        },
        path: srtPath,
      },
      cues: parsed.value.cues,
      chunks,
    });
    before.package.evidenceSha256 = oldSha;
    await tasks.updateTask(before);
    const sourcePath = path.join(taskDir, 'package', 'source.json');
    const source = JSON.parse(await fs.readFile(sourcePath, 'utf8'));
    source.rulesVersion = '1.0.0';
    source.evidenceSha256 = oldSha;
    await fs.writeFile(sourcePath, JSON.stringify(source, null, 2), 'utf8');

    const rejected = await orchestration.validateAndComplete(
      taskId,
      '# 旧包结果\n01:30',
    );
    expect(rejected).toMatchObject({
      ok: false,
      code: 'PACKAGE_VERIFY_FAILED',
      message: expect.stringContaining('重新生成任务包'),
    });
    expect(
      fsSync.existsSync(path.join(taskDir, 'result', 'user-result.md')),
    ).toBe(false);

    const regenerated = await orchestration.retryStage(taskId, 'package');
    expect(regenerated.ok).toBe(true);
    await orchestration.settle();
    const after = (await tasks.getTask(taskId))!;
    expect(after.package.revision).toBe(2);
    const refreshedSource = JSON.parse(await fs.readFile(sourcePath, 'utf8'));
    expect(refreshedSource.rulesVersion).toBe('1.1.0');
    const accepted = await orchestration.validateAndComplete(
      taskId,
      buildFinalNote(
        '# 新包结果\n01:30',
        after.package.revision,
        after.package.evidenceSha256!,
      ),
    );
    expect(accepted).toMatchObject({
      ok: true,
      validation: { valid: true, packageRevision: 2 },
    });
  });

  it('rolls back the archived note and draft when notes/final.md write fails', async () => {
    const { taskId, taskDir, note } = await seedReadyTask();
    const valid = await orchestration.validateAndComplete(taskId, note);
    expect(valid.ok).toBe(true);
    await atomicWrite(path.join(taskDir, 'result', 'user-result.md'), '旧草稿');
    const original = (await tasks.getTask(taskId))!;
    await atomicWrite(path.join(taskDir, 'notes', 'final.md'), '旧最终笔记');
    original.paths.finalNote = 'notes/final.md';
    original.result.validation = {
      valid: true,
      packageRevision: 1,
      anchorCount: 1,
    };
    await tasks.updateTask(original);

    const originalRename = fs.rename.bind(fs);
    let failNextFinalNoteRename = true;
    const renameSpy = vi
      .spyOn(fs, 'rename')
      .mockImplementation(async (from, to) => {
        if (
          failNextFinalNoteRename &&
          String(to).replace(/\\/g, '/').endsWith('/notes/final.md')
        ) {
          failNextFinalNoteRename = false;
          throw new Error('simulated final note write failure');
        }
        return originalRename(from, to);
      });
    const failed = await orchestration.validateAndComplete(
      taskId,
      '新草稿 01:30',
    );
    expect(failed).toMatchObject({ ok: false, code: 'RESULT_WRITE_FAILED' });
    expect(renameSpy).toHaveBeenCalled();
    expect(
      await fs.readFile(path.join(taskDir, 'notes', 'final.md'), 'utf8'),
    ).toBe('旧最终笔记');
    expect(
      await fs.readFile(path.join(taskDir, 'result', 'user-result.md'), 'utf8'),
    ).toBe('旧草稿');
    const restored = (await tasks.getTask(taskId))!;
    expect(restored.paths.finalNote).toBe('notes/final.md');
    expect(restored.result.status).toBe('validated');
    expect(
      restored.artifacts.some(
        (entry) => entry.kind === 'final-note' && entry.lifecycle === 'current',
      ),
    ).toBe(true);
  });

  it('rolls back the archived note and draft when task.json write fails', async () => {
    const { taskId, taskDir, note } = await seedReadyTask();
    const valid = await orchestration.validateAndComplete(taskId, note);
    expect(valid.ok).toBe(true);
    const original = (await tasks.getTask(taskId))!;
    await atomicWrite(path.join(taskDir, 'notes', 'final.md'), '旧最终笔记');
    await atomicWrite(path.join(taskDir, 'result', 'user-result.md'), '旧草稿');
    original.paths.finalNote = 'notes/final.md';
    original.result.validation = {
      valid: true,
      packageRevision: 1,
      anchorCount: 1,
    };
    await tasks.updateTask(original);

    const updateSpy = vi
      .spyOn(tasks, 'updateTask')
      .mockRejectedValueOnce(new Error('simulated task.json failure'));
    const failed = await orchestration.validateAndComplete(
      taskId,
      '新草稿 01:30',
    );
    expect(failed).toMatchObject({
      ok: false,
      code: 'RESULT_WRITE_FAILED',
    });
    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(
      await fs.readFile(path.join(taskDir, 'notes', 'final.md'), 'utf8'),
    ).toBe('旧最终笔记');
    expect(
      await fs.readFile(path.join(taskDir, 'result', 'user-result.md'), 'utf8'),
    ).toBe('旧草稿');
    const restored = (await tasks.getTask(taskId))!;
    expect(restored.paths.finalNote).toBe('notes/final.md');
    expect(restored.result.status).toBe('validated');
  });

  it('rolls back the archived note when saveUserResult draft write fails', async () => {
    const { taskId, taskDir, note } = await seedReadyTask();
    const valid = await orchestration.validateAndComplete(taskId, note);
    expect(valid.ok).toBe(true);
    await atomicWrite(path.join(taskDir, 'result', 'user-result.md'), '旧草稿');
    const original = (await tasks.getTask(taskId))!;
    await atomicWrite(path.join(taskDir, 'notes', 'final.md'), '旧最终笔记');
    original.paths.finalNote = 'notes/final.md';
    original.result.status = 'validated';
    original.result.validation = {
      valid: true,
      packageRevision: 1,
      anchorCount: 1,
    };
    await tasks.updateTask(original);

    const originalRename = fs.rename.bind(fs);
    let failDraftRename = true;
    vi.spyOn(fs, 'rename').mockImplementation(async (from, to) => {
      if (
        failDraftRename &&
        String(to).replace(/\\/g, '/').endsWith('/result/user-result.md')
      ) {
        failDraftRename = false;
        throw new Error('simulated user result write failure');
      }
      return originalRename(from, to);
    });
    const failed = await orchestration.saveUserResult(taskId, '新草稿 01:30');
    expect(failed).toMatchObject({ ok: false, code: 'RESULT_WRITE_FAILED' });
    expect(
      await fs.readFile(path.join(taskDir, 'notes', 'final.md'), 'utf8'),
    ).toBe('旧最终笔记');
    expect(
      await fs.readFile(path.join(taskDir, 'result', 'user-result.md'), 'utf8'),
    ).toBe('旧草稿');
  });

  it('returns PACKAGE_ARCHIVE_FAILED without writing when archive fails', async () => {
    const { taskId, taskDir, note } = await seedReadyTask();
    await atomicWrite(path.join(taskDir, 'result', 'user-result.md'), '旧草稿');
    const before = (await tasks.getTask(taskId))!;
    await atomicWrite(path.join(taskDir, 'notes', 'final.md'), '旧最终笔记');
    before.paths.finalNote = 'notes/final.md';
    before.result.status = 'validated';
    await tasks.updateTask(before);

    const archiveNote = vi.fn(async () => false);
    const blocked = new TaskOrchestration({
      taskStore: tasks,
      archiveNote,
      runJob: async () => {
        throw new Error('no worker job expected');
      },
    });
    const outcome = await blocked.validateAndComplete(taskId, note);
    expect(outcome).toMatchObject({
      ok: false,
      code: 'PACKAGE_ARCHIVE_FAILED',
    });
    expect(archiveNote).toHaveBeenCalledTimes(1);
    expect(
      await fs.readFile(path.join(taskDir, 'result', 'user-result.md'), 'utf8'),
    ).toBe('旧草稿');
    expect(
      await fs.readFile(path.join(taskDir, 'notes', 'final.md'), 'utf8'),
    ).toBe('旧最终笔记');
  });

  it('refuses concurrent result operations with STAGE_BUSY', async () => {
    const { taskId } = await seedReadyTask();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const originalGetTask = TaskStore.prototype.getTask.bind(tasks);
    vi.spyOn(tasks, 'getTask').mockImplementationOnce(async (...args) => {
      await gate;
      return originalGetTask(...args);
    });
    const first = orchestration.saveUserResult(taskId, '# 并发\n01:30');
    const second = await orchestration.saveUserResult(
      taskId,
      '# 第二个\n01:30',
    );
    expect(second).toMatchObject({ ok: false, code: 'STAGE_BUSY' });
    release();
    await first;
  });

  it('auto-deletes each product type enabled in settings when validation succeeds', async () => {
    const { taskId, taskDir } = await seedReadyTask();
    const before = (await tasks.getTask(taskId))!;
    const videoAbs = path.join(
      taskDir,
      ...(before.paths.video ?? '').split('/'),
    );
    const subtitleAbs = path.join(
      taskDir,
      ...(before.paths.subtitle ?? '').split('/'),
    );
    const packageDir = path.join(taskDir, 'package');
    expect(fsSync.existsSync(videoAbs)).toBe(true);
    expect(fsSync.existsSync(subtitleAbs)).toBe(true);
    expect(fsSync.existsSync(packageDir)).toBe(true);

    const settings = new SettingsStore(
      path.join(directory, 'settings-autodelete-all.json'),
    );
    await settings.saveTaskRoot(taskRoot);
    await settings.setAutoDeleteSettings({
      autoDeleteVideo: true,
      autoDeleteSubtitles: true,
      autoDeletePackage: true,
      autoDeleteFinalNote: true,
    });
    const autoOrchestration = new TaskOrchestration({
      taskStore: tasks,
      runJob: async () => {
        throw new Error('no worker job expected during validation');
      },
      loadSettings: () => settings.load(),
    });

    const validMarkdown = '# 自动删除\n[T01-000001] 00:00:00';
    const success = await autoOrchestration.validateAndComplete(
      taskId,
      validMarkdown,
    );
    expect(success).toMatchObject({ ok: true, validation: { valid: true } });

    expect(fsSync.existsSync(videoAbs)).toBe(false);
    expect(fsSync.existsSync(subtitleAbs)).toBe(false);
    expect(fsSync.existsSync(packageDir)).toBe(false);
    expect(fsSync.existsSync(path.join(taskDir, 'notes', 'final.md'))).toBe(
      false,
    );

    const after = (await tasks.getTask(taskId))!;
    expect(after.paths.video).toBeNull();
    expect(after.paths.subtitle).toBeNull();
    expect(after.paths.package).toBeNull();
    expect(after.paths.finalNote).toBeNull();
    expect(after.subtitle.path).toBeNull();
    for (const kind of ['video', 'subtitle', 'package', 'final-note']) {
      expect(
        after.artifacts.some(
          (entry) => entry.kind === kind && entry.lifecycle === 'current',
        ),
      ).toBe(false);
    }
    // user draft is not an auto-delete target and survives completion
    expect(
      await fs.readFile(path.join(taskDir, 'result', 'user-result.md'), 'utf8'),
    ).toBe(validMarkdown);
  });

  it('keeps product types whose auto-delete switches stay disabled', async () => {
    const { taskId, taskDir } = await seedReadyTask();
    const before = (await tasks.getTask(taskId))!;
    const videoAbs = path.join(
      taskDir,
      ...(before.paths.video ?? '').split('/'),
    );
    const subtitleAbs = path.join(
      taskDir,
      ...(before.paths.subtitle ?? '').split('/'),
    );
    const packageDir = path.join(taskDir, 'package');

    const settings = new SettingsStore(
      path.join(directory, 'settings-autodelete-video-only.json'),
    );
    await settings.saveTaskRoot(taskRoot);
    await settings.setAutoDeleteSettings({ autoDeleteVideo: true });
    const autoOrchestration = new TaskOrchestration({
      taskStore: tasks,
      runJob: async () => {
        throw new Error('no worker job expected during validation');
      },
      loadSettings: () => settings.load(),
    });

    const success = await autoOrchestration.validateAndComplete(
      taskId,
      '# 只删视频\n[T01-000001] 00:00:00',
    );
    expect(success).toMatchObject({ ok: true, validation: { valid: true } });

    expect(fsSync.existsSync(videoAbs)).toBe(false);
    expect(fsSync.existsSync(subtitleAbs)).toBe(true);
    expect(fsSync.existsSync(packageDir)).toBe(true);
    expect(fsSync.existsSync(path.join(taskDir, 'notes', 'final.md'))).toBe(
      true,
    );

    const after = (await tasks.getTask(taskId))!;
    expect(after.paths.video).toBeNull();
    expect(after.paths.subtitle).toBe(before.paths.subtitle);
    expect(after.paths.package).toBe('package');
    expect(after.paths.finalNote).toBe('notes/final.md');
    expect(
      after.artifacts.some(
        (entry) => entry.kind === 'video' && entry.lifecycle === 'deleted',
      ),
    ).toBe(true);
    expect(
      after.artifacts.some(
        (entry) => entry.kind === 'subtitle' && entry.lifecycle === 'current',
      ),
    ).toBe(true);
    expect(
      after.artifacts.some(
        (entry) => entry.kind === 'package' && entry.lifecycle === 'current',
      ),
    ).toBe(true);
    expect(
      after.artifacts.some(
        (entry) => entry.kind === 'final-note' && entry.lifecycle === 'current',
      ),
    ).toBe(true);
  });
});
