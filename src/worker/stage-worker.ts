import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { Bili23Client } from '../external/bili23-client.js';
import {
  BiliLinkClient,
  type InspectVideoPartsOutcome,
  type ParseVideoLinkOutcome,
  type ProbeShortLinkOutcome,
} from '../external/bili-link-client.js';
import { BiliLoginError } from '../external/bili-login-client.js';
import { BiliMaterialClient } from '../external/bili-material-client.js';
import {
  BiliMetadataClient,
  type BiliMetadataFetchOutcome,
} from '../external/bili-metadata-client.js';
import {
  buildPackage,
  computeEvidenceFingerprint,
  resolveDefaultSkillResourcesDir,
  verifyPackage,
} from '../pipeline/evidence-package.js';
import {
  buildEvidence,
  discoverSubtitles,
  parseSrt,
  resolveSelection,
  selectSubtitle,
} from '../pipeline/subtitle-processor.js';
import { getDownloadError } from '../shared/download-contracts.js';
import { getEvidenceError } from '../shared/evidence-contracts.js';
import type {
  Bili23JobRequest,
  Bili23JobOutcome,
  Bili23SetupLogEvent,
  Bili23WorkerEvent,
  DownloadArtifactManifestEntry,
  DownloadErrorInfo,
  PipelineStageName,
} from '../shared/download-contracts.js';
import type { TaskRecord } from '../shared/task-schema.js';
import type {
  ProbeEnvironmentOutcome,
  VerifyArtifactsOutcome,
} from '../external/bili23-client.js';
import type { MaterialDownloadOutcome } from '../external/bili-material-client.js';

export interface StageWorkerPort {
  on(_event: 'message', _listener: (message: unknown) => void): unknown;
  on(_event: 'close', _listener: () => void): unknown;
  start?(): void;
  postMessage(_message: Bili23WorkerEvent | Bili23SetupLogEvent): void;
}

export interface StageWorkerSettings {
  videoQualityId?: number;
  command?: string;
  proxy?: string;
  customUserAgent?: string;
  ffmpegPath?: string;
}

export interface StageWorkerClient {
  probeEnvironment(
    settings?: StageWorkerSettings,
  ): Promise<ProbeEnvironmentOutcome>;
  parseVideoLink(
    source: string,
    episodeNumber: number,
  ): Promise<ParseVideoLinkOutcome>;
  probeShortLink(
    source: string,
    episodeNumber: number,
    episodeSpecified?: boolean,
  ): Promise<ProbeShortLinkOutcome>;
  inspectVideoParts(bvid: string): Promise<InspectVideoPartsOutcome>;
  inspectShortLink(source: string): Promise<InspectVideoPartsOutcome>;
  downloadEpisode(
    params: {
      source: string;
      outputDir: string;
      episodeNumber: number;
    },
    settings?: StageWorkerSettings,
  ): Promise<MaterialDownloadOutcome>;
  snapshotAttemptDir(dir: string): Promise<string[]>;
  verifyArtifacts(
    dir: string,
    beforeNames: string[],
  ): Promise<VerifyArtifactsOutcome>;
  fetchVideoMetadata(bvid: string): Promise<BiliMetadataFetchOutcome>;
  killChild?(): void;
}

export interface StageWorkerDeps {
  port: StageWorkerPort;
  client: StageWorkerClient;
  exit?: (code: number) => void;
  skillResourcesDir?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function failureEvent(
  jobId: string,
  error: DownloadErrorInfo,
  artifacts: DownloadArtifactManifestEntry[] = [],
): Bili23WorkerEvent {
  return { jobId, kind: 'done', ok: false, error, artifacts };
}

interface AsrCaptionJobParams {
  jobId: string;
  taskRootDir: string;
  attemptDirName: string;
  videoPath: string;
  pythonPath: string;
  scriptPath: string;
  outDir: string;
  language: string;
  model: string;
  timeoutMs: number;
}

interface AsrCancelState {
  cancelled: boolean;
}

interface AsrSetupJobParams {
  jobId: string;
  venvDir: string;
  /** Explicit interpreter. Authoritative: the script fails hard instead of
   *  silently falling back to another Python when this is set and unusable. */
  pythonPath?: string | undefined;
  scriptPath: string;
  model: string;
  timeoutMs: number;
}

function runAsrCaptionJob(
  params: AsrCaptionJobParams,
  registerCancel?: (kill: () => void) => void,
  cancelState: AsrCancelState = { cancelled: false },
): Promise<Bili23WorkerEvent> {
  return new Promise((resolve) => {
    let child: ReturnType<typeof spawn> | null = null;
    const killChild = () => {
      try {
        child?.kill();
      } catch {
        // Ignore kill failures; the timeout or port-close path is authoritative.
      }
    };
    registerCancel?.(killChild);

    const args = [
      params.scriptPath,
      '--video',
      params.videoPath,
      '--out-dir',
      params.outDir,
      '--language',
      params.language,
      '--asr-backend',
      'funasr',
      '--model',
      params.model,
    ];
    try {
      child = spawn(params.pythonPath, args, {
        windowsHide: true,
        env: {
          ...process.env,
          PYTHONIOENCODING: 'utf-8',
          FUNASR_MODELSCOPE_LOCAL_ONLY: '1',
        },
      });
    } catch {
      resolve(failureEvent(params.jobId, getEvidenceError('ASR_FAILED')!));
      return;
    }
    let settled = false;
    let finishing = false;
    let timedOut = false;
    const settle = (event: Bili23WorkerEvent) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve(event);
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killChild();
      settle(failureEvent(params.jobId, getEvidenceError('ASR_TIMEOUT')!));
    }, params.timeoutMs);

    const finish = (code: unknown) => {
      // Node emits both 'exit' and 'close' for a normal child exit; finalize
      // the output file exactly once.
      if (timedOut || settled || finishing) {
        return;
      }
      finishing = true;
      // The timeout bounds the Python child, not local file finalization.
      clearTimeout(timer);
      if (cancelState.cancelled || code !== 0) {
        settle(failureEvent(params.jobId, getEvidenceError('ASR_FAILED')!));
        return;
      }
      void finalizeAsrCaption(params, cancelState)
        .then(settle)
        .catch(() => {
          settle(failureEvent(params.jobId, getEvidenceError('ASR_FAILED')!));
        });
    };

    child.stdout?.on('data', () => undefined);
    child.stderr?.on('data', () => undefined);
    child.on('error', () => {
      if (!timedOut) {
        settle(failureEvent(params.jobId, getEvidenceError('ASR_FAILED')!));
      }
    });
    child.on('close', finish);
    child.on('exit', finish);
  });
}

const ASR_SETUP_TIMEOUT_MS = 30 * 60_000;

interface AsrSetupCancelState {
  cancelled: boolean;
}

function runAsrSetupJob(
  params: AsrSetupJobParams,
  post: (event: Bili23WorkerEvent | Bili23SetupLogEvent) => void,
  registerCancel?: (kill: () => void) => void,
  cancelState: AsrSetupCancelState = { cancelled: false },
): Promise<Bili23WorkerEvent> {
  return new Promise((resolve) => {
    let child: ReturnType<typeof spawn> | null = null;
    let settled = false;
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lineBuffer = '';

    // The script itself is pure stdlib; any interpreter that can launch it is
    // enough to let it decide (exit 3) whether Python 3.10+ is available. An
    // explicit --python override is authoritative and used as the launcher.
    const candidates: string[][] = params.pythonPath
      ? [[params.pythonPath]]
      : process.platform === 'win32'
        ? [['python'], ['py'], ['python3']]
        : [['python3'], ['python']];
    let candidateIndex = 0;

    const settle = (event: Bili23WorkerEvent) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      resolve(event);
    };
    const killChild = () => {
      try {
        child?.kill();
      } catch {
        // Ignore kill failures; the timeout or port-close path is authoritative.
      }
    };
    registerCancel?.(killChild);

    const emitLine = (rawLine: string) => {
      const line = rawLine.replace(/\r$/, '');
      if (line !== '') {
        post({ jobId: params.jobId, kind: 'log', line });
      }
    };

    const nextCandidate = () => {
      candidateIndex += 1;
      if (cancelState.cancelled) {
        settle(
          failureEvent(params.jobId, getDownloadError('DOWNLOAD_CANCELLED')!),
        );
        return;
      }
      if (candidateIndex >= candidates.length) {
        settle(
          failureEvent(params.jobId, getEvidenceError('FATAL_NO_PYTHON')!),
        );
        return;
      }
      launch();
    };

    const launch = () => {
      const candidate = candidates[candidateIndex]!;
      const [command, ...prefixArgs] = candidate;
      const args = [
        ...prefixArgs,
        params.scriptPath,
        '--venv-dir',
        params.venvDir,
        ...(params.pythonPath ? ['--python', params.pythonPath] : []),
        '--model',
        params.model,
      ];
      let current: ReturnType<typeof spawn>;
      try {
        current = spawn(command!, args, {
          windowsHide: true,
          env: {
            ...process.env,
            PYTHONIOENCODING: 'utf-8',
          },
        });
      } catch {
        nextCandidate();
        return;
      }
      child = current;
      lineBuffer = '';
      let spawnFailed = false;
      let finished = false;

      const onClose = (code: unknown) => {
        if (spawnFailed || finished || settled || timedOut) {
          return;
        }
        finished = true;
        if (lineBuffer !== '') {
          emitLine(lineBuffer);
          lineBuffer = '';
        }
        if (cancelState.cancelled) {
          settle(
            failureEvent(params.jobId, getDownloadError('DOWNLOAD_CANCELLED')!),
          );
          return;
        }
        if (code === 0) {
          const outcome: Bili23JobOutcome = { kind: 'asr-setup' };
          settle({ jobId: params.jobId, kind: 'done', ok: true, outcome });
          return;
        }
        if (code === 3) {
          settle(
            failureEvent(params.jobId, getEvidenceError('FATAL_NO_PYTHON')!),
          );
          return;
        }
        settle(
          failureEvent(params.jobId, getEvidenceError('FATAL_INSTALL_FAILED')!),
        );
      };

      current.stdout?.on('data', (chunk: Buffer | string) => {
        lineBuffer += chunk.toString();
        let newlineIndex = lineBuffer.indexOf('\n');
        while (newlineIndex >= 0) {
          emitLine(lineBuffer.slice(0, newlineIndex));
          lineBuffer = lineBuffer.slice(newlineIndex + 1);
          newlineIndex = lineBuffer.indexOf('\n');
        }
      });
      current.stderr?.on('data', () => undefined);
      current.on('error', () => {
        if (settled || finished || spawnFailed) {
          return;
        }
        // Spawn-level failure (interpreter not found): try the next launcher
        // before concluding that no Python is available.
        spawnFailed = true;
        if (child === current) {
          child = null;
        }
        nextCandidate();
      });
      current.on('close', onClose);
    };

    timer = setTimeout(() => {
      timedOut = true;
      killChild();
      settle(
        failureEvent(params.jobId, getEvidenceError('FATAL_INSTALL_FAILED')!),
      );
    }, params.timeoutMs);

    launch();
  });
}

async function removeAsrTempFiles(attemptDir: string): Promise<void> {
  try {
    const entries = await fsPromises.readdir(attemptDir);
    await Promise.all(
      entries
        .filter((name) => name.startsWith('funasr-zh.srt.tmp-'))
        .map((name) =>
          fsPromises
            .rm(path.join(attemptDir, name), { force: true })
            .catch(() => undefined),
        ),
    );
  } catch {
    // Best-effort cleanup only.
  }
}

async function finalizeAsrCaption(
  params: AsrCaptionJobParams,
  cancelState: AsrCancelState = { cancelled: false },
): Promise<Bili23WorkerEvent> {
  const attemptDir = path.resolve(
    params.taskRootDir,
    'source',
    params.attemptDirName,
  );
  const failure = async (code: string): Promise<Bili23WorkerEvent> => {
    await removeAsrTempFiles(attemptDir);
    return failureEvent(params.jobId, getEvidenceError(code)!);
  };
  const sourcePath = path.join(params.outDir, 'subtitles.srt');
  let content: string;
  try {
    content = await fsPromises.readFile(sourcePath, 'utf8');
  } catch {
    return failure('ASR_FAILED');
  }
  const parsed = parseSrt(content, 1, 'ai');
  if (!parsed.ok || parsed.value.cues.length === 0) {
    return failure('SUBTITLE_INVALID_FORMAT');
  }
  const targetPath = path.join(attemptDir, 'funasr-zh.srt');
  const data = Buffer.from(content, 'utf8');
  const tmpPath = path.join(attemptDir, `funasr-zh.srt.tmp-${process.pid}`);
  if (cancelState.cancelled) {
    return failure('ASR_FAILED');
  }
  await removeAsrTempFiles(attemptDir);
  try {
    await fsPromises.writeFile(tmpPath, data);
    if (cancelState.cancelled) {
      await fsPromises.rm(tmpPath, { force: true }).catch(() => undefined);
      return failure('ASR_FAILED');
    }
    await fsPromises.rename(tmpPath, targetPath);
  } catch {
    await fsPromises.rm(tmpPath, { force: true }).catch(() => undefined);
    return failure('ASR_FAILED');
  }
  if (cancelState.cancelled) {
    await fsPromises.rm(targetPath, { force: true }).catch(() => undefined);
    return failure('ASR_FAILED');
  }
  const artifact: DownloadArtifactManifestEntry = {
    fileName: 'funasr-zh.srt',
    kind: 'subtitle',
    sizeBytes: data.length,
    sha256: createHash('sha256').update(data).digest('hex'),
  };
  const outcome: Bili23JobOutcome = {
    kind: 'asr-caption',
    artifacts: [artifact],
  };
  return { jobId: params.jobId, kind: 'done', ok: true, outcome };
}

function probePartsFailureCode(error: unknown): string {
  if (
    error instanceof BiliLoginError &&
    (error.code === 'BILI_LOGIN_NETWORK' ||
      error.code === 'BILI_LOGIN_PROXY_FAILED')
  ) {
    return 'NETWORK_ERROR';
  }
  return 'LINK_PARSE_FAILED';
}

export function startStageWorker(deps: StageWorkerDeps): void {
  const exit = deps.exit ?? ((code: number) => process.exit(code));
  const post = (event: Bili23WorkerEvent | Bili23SetupLogEvent) => {
    deps.port.postMessage(event);
  };
  let finished = false;
  let killAsrChild: (() => void) | null = null;
  let cancelActiveAsr: (() => void) | null = null;

  deps.port.on('message', (raw: unknown) => {
    // Same contract as the login worker: unwrap Electron's `{ data, ports }`
    // utilityProcess envelopes while accepting raw payloads from tests/ports.
    const message =
      raw !== null &&
      typeof raw === 'object' &&
      'data' in raw &&
      !('kind' in raw) &&
      !('jobId' in raw)
        ? (raw as { data: unknown }).data
        : raw;
    void handle(message).catch((error: unknown) => {
      if (finished) {
        return;
      }
      finished = true;
      const jobId =
        isRecord(message) && typeof message.jobId === 'string'
          ? message.jobId
          : 'unknown';
      const metadataJob =
        isRecord(message) && message.kind === 'fetch-metadata';
      const probePartsJob = isRecord(message) && message.kind === 'probe-parts';
      const asrJob = isRecord(message) && message.kind === 'asr-caption';
      const asrSetupJob = isRecord(message) && message.kind === 'asr-setup';
      const failure = metadataJob
        ? getDownloadError('METADATA_FETCH_FAILED')!
        : probePartsJob
          ? getDownloadError(probePartsFailureCode(error))!
          : asrJob
            ? getEvidenceError('ASR_FAILED')!
            : asrSetupJob
              ? getEvidenceError('FATAL_INSTALL_FAILED')!
              : getEvidenceError('SUBTITLE_UNREADABLE')!;
      post(failureEvent(jobId, failure));
      exit(0);
    });
  });
  deps.port.on('close', () => {
    finished = true;
    cancelActiveAsr?.();
    killAsrChild?.();
    deps.client.killChild?.();
  });
  deps.port.start?.();

  async function handle(raw: unknown): Promise<void> {
    if (finished || !isRecord(raw) || typeof raw.jobId !== 'string') {
      return;
    }
    const jobId = raw.jobId;
    if (raw.kind === 'cancel') {
      cancelActiveAsr?.();
      return;
    }
    if (raw.kind === 'probe-short-link') {
      const request: Extract<Bili23JobRequest, { kind: 'probe-short-link' }> = {
        jobId,
        kind: 'probe-short-link',
        source: String(raw.source ?? ''),
        episodeNumber: Number(raw.episodeNumber) || 1,
        episodeSpecified: raw.episodeSpecified !== false,
      };
      const parsed = await deps.client.probeShortLink(
        request.source,
        request.episodeNumber,
        request.episodeSpecified,
      );
      if (!parsed.ok) {
        finished = true;
        post(failureEvent(jobId, parsed.error));
        exit(0);
        return;
      }
      const outcome: Bili23JobOutcome = {
        kind: 'probe-short-link',
        bvid: parsed.bvid,
        episodeNumber: parsed.episodeNumber,
      };
      finished = true;
      post({ jobId, kind: 'done', ok: true, outcome });
      exit(0);
      return;
    }

    if (raw.kind === 'probe-parts') {
      try {
        const sourceType =
          raw.sourceType === 'bvid'
            ? 'bvid'
            : raw.sourceType === 'short-link'
              ? 'short-link'
              : null;
        if (sourceType === null) {
          throw new Error('invalid probe-parts sourceType');
        }
        const inspected =
          sourceType === 'bvid'
            ? await deps.client.inspectVideoParts(String(raw.bvid ?? ''))
            : await deps.client.inspectShortLink(String(raw.source ?? ''));
        if (!inspected.ok) {
          finished = true;
          post(failureEvent(jobId, inspected.error));
          exit(0);
          return;
        }
        const outcome: Bili23JobOutcome =
          inspected.mode === 'parts'
            ? {
                kind: 'probe-parts',
                mode: 'parts',
                bvid: inspected.bvid,
                videoTitle: inspected.videoTitle,
                pages: inspected.pages,
              }
            : {
                kind: 'probe-parts',
                mode: inspected.mode,
                bvid: inspected.bvid,
                episodeNumber: inspected.episodeNumber,
              };
        finished = true;
        post({ jobId, kind: 'done', ok: true, outcome });
        exit(0);
        return;
      } catch (error) {
        finished = true;
        post(
          failureEvent(jobId, getDownloadError(probePartsFailureCode(error))!),
        );
        exit(0);
        return;
      }
    }

    if (raw.kind === 'fetch-metadata') {
      let fetched: BiliMetadataFetchOutcome;
      try {
        fetched = await deps.client.fetchVideoMetadata(String(raw.bvid ?? ''));
      } catch {
        finished = true;
        post(failureEvent(jobId, getDownloadError('METADATA_FETCH_FAILED')!));
        exit(0);
        return;
      }
      if (!fetched.ok) {
        finished = true;
        post(failureEvent(jobId, getDownloadError('METADATA_FETCH_FAILED')!));
        exit(0);
        return;
      }
      const outcome: Bili23JobOutcome = {
        kind: 'fetch-metadata',
        metadata: fetched.metadata,
      };
      finished = true;
      post({ jobId, kind: 'done', ok: true, outcome });
      exit(0);
      return;
    }

    if (raw.kind === 'asr-caption') {
      const taskRootDir = String(raw.taskRootDir ?? '');
      const attemptDirName = String(raw.attemptDirName ?? '');
      if (
        !taskRootDir ||
        !/^attempt-\d{3}$/.test(attemptDirName) ||
        typeof raw.videoPath !== 'string' ||
        typeof raw.pythonPath !== 'string' ||
        typeof raw.scriptPath !== 'string' ||
        typeof raw.outDir !== 'string'
      ) {
        finished = true;
        post(failureEvent(jobId, getEvidenceError('ASR_FAILED')!));
        exit(0);
        return;
      }
      const cancelState: AsrCancelState = { cancelled: false };
      let killPython: (() => void) | null = null;
      cancelActiveAsr = () => {
        cancelState.cancelled = true;
        killPython?.();
      };
      const asrResult = await runAsrCaptionJob(
        {
          jobId,
          taskRootDir,
          attemptDirName,
          videoPath: raw.videoPath,
          pythonPath: raw.pythonPath,
          scriptPath: raw.scriptPath,
          outDir: raw.outDir,
          language: String(raw.language ?? 'zh'),
          model: String(raw.model ?? 'iic/SenseVoiceSmall'),
          timeoutMs:
            typeof raw.timeoutMs === 'number' ? raw.timeoutMs : 600_000,
        },
        (kill) => {
          killPython = kill;
          killAsrChild = kill;
        },
        cancelState,
      );
      cancelActiveAsr = null;
      killAsrChild = null;
      finished = true;
      post(asrResult);
      exit(0);
      return;
    }
    if (raw.kind === 'asr-setup') {
      const venvDir = typeof raw.venvDir === 'string' ? raw.venvDir : '';
      const scriptPath =
        typeof raw.scriptPath === 'string' ? raw.scriptPath : '';
      if (!venvDir || !scriptPath) {
        finished = true;
        post(failureEvent(jobId, getEvidenceError('FATAL_INSTALL_FAILED')!));
        exit(0);
        return;
      }
      const cancelState: AsrSetupCancelState = { cancelled: false };
      let killPython: (() => void) | null = null;
      cancelActiveAsr = () => {
        cancelState.cancelled = true;
        killPython?.();
      };
      const setupResult = await runAsrSetupJob(
        {
          jobId,
          venvDir,
          pythonPath:
            typeof raw.pythonPath === 'string' && raw.pythonPath !== ''
              ? raw.pythonPath
              : undefined,
          scriptPath,
          model:
            typeof raw.model === 'string' && raw.model !== ''
              ? raw.model
              : 'iic/SenseVoiceSmall',
          timeoutMs:
            typeof raw.timeoutMs === 'number'
              ? raw.timeoutMs
              : ASR_SETUP_TIMEOUT_MS,
        },
        post,
        (kill) => {
          killPython = kill;
          killAsrChild = kill;
        },
        cancelState,
      );
      cancelActiveAsr = null;
      killAsrChild = null;
      finished = true;
      post(setupResult);
      exit(0);
      return;
    }
    if (
      raw.kind !== 'run-stage' ||
      !(
        [
          'environment',
          'link',
          'material',
          'subtitle',
          'package',
        ] as readonly string[]
      ).includes(String(raw.stage))
    ) {
      finished = true;
      post(failureEvent(jobId, getDownloadError('STAGE_NOT_AVAILABLE')!));
      exit(0);
      return;
    }

    const stage = raw.stage as PipelineStageName;
    const canonicalUrl = String(raw.canonicalUrl ?? '');
    const taskRootDir = String(raw.taskRootDir ?? '');
    const attemptDirName = String(raw.attemptDirName ?? 'attempt-001');
    const episodeNumber = Number(raw.episodeNumber) || 1;
    const subtitleLanguage = String(raw.subtitleLanguage ?? 'auto');
    const subtitleTracks = Array.isArray(raw.subtitleTracks)
      ? (raw.subtitleTracks as Array<{
          language?: string | null;
          type?: string | null;
          subtitleType?: string | null;
        }>)
      : [];
    const packageRevision =
      typeof raw.packageRevision === 'number' ? raw.packageRevision : undefined;
    const packageGeneratedAt =
      typeof raw.packageGeneratedAt === 'string'
        ? raw.packageGeneratedAt
        : undefined;
    const workerSettings: StageWorkerSettings | undefined = isRecord(
      raw.settings,
    )
      ? (raw.settings as StageWorkerSettings)
      : undefined;

    try {
      return await runJob();
    } catch {
      finished = true;
      const info = getEvidenceError('SUBTITLE_UNREADABLE')!;
      post(failureEvent(jobId, info));
      exit(0);
      return;
    }

    async function runJob(): Promise<void> {
      if (stage === 'subtitle') {
        const task: TaskRecord = JSON.parse(
          await fsPromises.readFile(
            path.join(taskRootDir, 'task.json'),
            'utf8',
          ),
        );
        const discovered = await discoverSubtitles({
          taskDir: taskRootDir,
          attemptDirName,
          task,
          subtitleTracks,
        });
        const selected = discovered.ok
          ? selectSubtitle(discovered.value, subtitleLanguage)
          : discovered;
        if (!selected.ok) {
          finished = true;
          post(failureEvent(jobId, selected.error));
          exit(0);
          return;
        }
        const selection = resolveSelection(
          taskRootDir,
          attemptDirName,
          selected.value,
        );
        const data = await fsPromises.readFile(selection.path);
        const parsed = parseSrt(
          data.toString('utf8'),
          episodeNumber,
          selected.value.subtitleType,
        );
        if (!parsed.ok) {
          finished = true;
          post(failureEvent(jobId, parsed.error));
          exit(0);
          return;
        }
        const outcome: Bili23JobOutcome = {
          kind: 'run-stage',
          stage: 'subtitle',
          message: null,
          metadata: null,
          artifacts: [],
          subtitle: {
            path: path
              .relative(taskRootDir, selection.path)
              .split(path.sep)
              .join('/'),
            relativePath: selected.value.relativePath,
            language: selected.value.language,
            subtitleType: selected.value.subtitleType,
            cueCount: parsed.value.cues.length,
            coveredSeconds: parsed.value.coveredSeconds,
            sha256: selected.value.sha256,
            sizeBytes: selected.value.sizeBytes,
          },
        };
        finished = true;
        post({ jobId, kind: 'done', ok: true, outcome });
        exit(0);
        return;
      }

      if (stage === 'package') {
        let task: TaskRecord;
        try {
          task = JSON.parse(
            await fsPromises.readFile(
              path.join(taskRootDir, 'task.json'),
              'utf8',
            ),
          ) as TaskRecord;
        } catch {
          finished = true;
          post(failureEvent(jobId, getEvidenceError('SUBTITLE_UNREADABLE')!));
          exit(0);
          return;
        }
        const subtitlePath = task.subtitle.path;
        if (!subtitlePath) {
          finished = true;
          post(failureEvent(jobId, getEvidenceError('SUBTITLE_NO_AVAILABLE')!));
          exit(0);
          return;
        }
        const attemptDir = path.resolve(taskRootDir, 'source', attemptDirName);
        const absoluteSubtitle = path.resolve(taskRootDir, subtitlePath);
        const relativeToAttempt = path.relative(attemptDir, absoluteSubtitle);
        if (
          relativeToAttempt.startsWith('..') ||
          path.isAbsolute(relativeToAttempt) ||
          relativeToAttempt === ''
        ) {
          finished = true;
          post(failureEvent(jobId, getEvidenceError('SUBTITLE_UNREADABLE')!));
          exit(0);
          return;
        }
        let data: Buffer;
        try {
          data = await fsPromises.readFile(absoluteSubtitle);
        } catch {
          finished = true;
          post(failureEvent(jobId, getEvidenceError('SUBTITLE_UNREADABLE')!));
          exit(0);
          return;
        }
        const subtitleType = task.subtitle.subtitleType as
          'human' | 'ai' | 'specified' | null;
        const parsed = parseSrt(
          data.toString('utf8'),
          episodeNumber,
          subtitleType,
        );
        if (!parsed.ok) {
          finished = true;
          post(failureEvent(jobId, parsed.error));
          exit(0);
          return;
        }
        const chunks = buildEvidence(parsed.value.cues);
        const selection = {
          candidate: {
            relativePath: relativeToAttempt.split(path.sep).join('/'),
            fileName: path.basename(absoluteSubtitle),
            registered: true,
            language: task.subtitle.language,
            subtitleType,
            sha256: createHash('sha256').update(data).digest('hex'),
            sizeBytes: data.length,
          },
          path: absoluteSubtitle,
        };
        const evidenceSha256 = computeEvidenceFingerprint({
          task,
          selection,
          cues: parsed.value.cues,
          chunks,
        });
        const revision = packageRevision ?? task.package.revision + 1;
        const generatedAt =
          packageGeneratedAt ??
          task.package.generatedAt ??
          new Date().toISOString();
        const stagingDir = path.join(
          taskRootDir,
          `package-next-${process.pid}`,
        );
        const built = await buildPackage({
          taskDir: taskRootDir,
          stagingDir,
          task,
          selection,
          cues: parsed.value.cues,
          chunks,
          evidenceSha256,
          packageRevision: revision,
          generatedAt,
          ...(deps.skillResourcesDir !== undefined
            ? { skillResourcesDir: deps.skillResourcesDir }
            : {}),
        });
        if (!built.ok) {
          finished = true;
          post(failureEvent(jobId, built.error));
          exit(0);
          return;
        }
        const verifiedStaging = await verifyPackage(
          stagingDir,
          chunks,
          built.value.files,
        );
        if (!verifiedStaging.ok) {
          finished = true;
          post(failureEvent(jobId, verifiedStaging.error));
          exit(0);
          return;
        }
        const outcome: Bili23JobOutcome = {
          kind: 'run-stage',
          stage: 'package',
          message: null,
          metadata: null,
          artifacts: [],
          package: {
            stagingDir,
            evidenceSha256,
            revision,
            files: built.value.files,
            generatedAt,
          },
        };
        finished = true;
        post({ jobId, kind: 'done', ok: true, outcome });
        exit(0);
        return;
      }

      if (stage === 'environment') {
        const probed = await deps.client.probeEnvironment(workerSettings);
        if (!probed.ok) {
          finished = true;
          post(failureEvent(jobId, probed.error));
          exit(0);
          return;
        }
        if (!probed.cookieConfigured) {
          finished = true;
          post(failureEvent(jobId, getDownloadError('CREDENTIALS_MISSING')!));
          exit(0);
          return;
        }
        const outcome: Bili23JobOutcome = {
          kind: 'run-stage',
          stage: 'environment',
          message: `bili23 ${probed.version}`,
          metadata: null,
          artifacts: [],
        };
        finished = true;
        post({ jobId, kind: 'done', ok: true, outcome });
        exit(0);
        return;
      }

      if (stage === 'link') {
        const parsed = await deps.client.parseVideoLink(
          canonicalUrl,
          episodeNumber,
        );
        if (!parsed.ok) {
          finished = true;
          post(failureEvent(jobId, parsed.error));
          exit(0);
          return;
        }
        const outcome: Bili23JobOutcome = {
          kind: 'run-stage',
          stage: 'link',
          message: null,
          metadata: {
            title: parsed.title,
            videoTitle: parsed.videoTitle,
            uploader: parsed.uploader,
            durationSeconds: parsed.durationSeconds,
            bvid: parsed.bvid,
            episodeNumber: parsed.episodeNumber,
          },
          artifacts: [],
        };
        finished = true;
        post({ jobId, kind: 'done', ok: true, outcome });
        exit(0);
        return;
      }

      const attemptDir = path.join(taskRootDir, 'source', attemptDirName);
      await fsPromises.mkdir(attemptDir, { recursive: true });
      const before = await deps.client.snapshotAttemptDir(attemptDir);
      const downloaded = await deps.client.downloadEpisode(
        {
          source: canonicalUrl,
          outputDir: attemptDir,
          episodeNumber,
        },
        workerSettings,
      );
      const verified = await deps.client.verifyArtifacts(attemptDir, before);
      if (!downloaded.ok) {
        finished = true;
        post(failureEvent(jobId, downloaded.error, []));
        exit(0);
        return;
      }
      if (!verified.ok) {
        finished = true;
        post(failureEvent(jobId, verified.error, verified.files));
        exit(0);
        return;
      }
      const outcome: Bili23JobOutcome = {
        kind: 'run-stage',
        stage: 'material',
        message: null,
        metadata: null,
        artifacts: verified.files,
      };
      finished = true;
      post({ jobId, kind: 'done', ok: true, outcome });
      exit(0);
    }
  }
}

const utilityParentPort = (
  process as unknown as { parentPort?: StageWorkerPort }
).parentPort;
if (utilityParentPort) {
  const bili23 = new Bili23Client();
  const link = new BiliLinkClient();
  const material = new BiliMaterialClient({
    resolveConfigPath: () => bili23.resolveConfigPath(),
  });
  const metadata = new BiliMetadataClient();
  const bili23WithSettings = (settings?: StageWorkerSettings) =>
    settings?.videoQualityId === undefined && settings?.command === undefined
      ? bili23
      : new Bili23Client({
          ...(settings.videoQualityId !== undefined
            ? { videoQualityId: settings.videoQualityId }
            : {}),
          ...(settings.command !== undefined
            ? { bili23Command: settings.command }
            : {}),
        });
  const materialWithSettings = (settings?: StageWorkerSettings) =>
    settings?.proxy === undefined &&
    settings?.customUserAgent === undefined &&
    settings?.ffmpegPath === undefined
      ? material
      : new BiliMaterialClient({
          resolveConfigPath: () => bili23.resolveConfigPath(),
          ...(settings.proxy !== undefined ? { proxy: settings.proxy } : {}),
          ...(settings.customUserAgent !== undefined
            ? { customUserAgent: settings.customUserAgent }
            : {}),
          ...(settings.ffmpegPath !== undefined
            ? { ffmpegPath: settings.ffmpegPath }
            : {}),
        });
  startStageWorker({
    port: utilityParentPort,
    skillResourcesDir: resolveDefaultSkillResourcesDir(),
    client: {
      probeEnvironment: (settings) =>
        bili23WithSettings(settings).probeEnvironment(),
      parseVideoLink: (source, episodeNumber) =>
        link.parseVideoLink(source, episodeNumber),
      probeShortLink: (source, episodeNumber, episodeSpecified) =>
        link.probeShortLink(source, episodeNumber, episodeSpecified),
      inspectVideoParts: (bvid) => link.inspectVideoParts(bvid),
      inspectShortLink: (source) => link.inspectShortLink(source),
      downloadEpisode: (params, settings) =>
        materialWithSettings(settings).downloadEpisode(params),
      snapshotAttemptDir: (dir) => bili23.snapshotAttemptDir(dir),
      verifyArtifacts: (dir, before) => bili23.verifyArtifacts(dir, before),
      fetchVideoMetadata: (bvid) => metadata.fetchVideoMetadata(bvid),
      killChild: () => {
        bili23.killChild();
        material.killChild();
      },
    },
  });
}
