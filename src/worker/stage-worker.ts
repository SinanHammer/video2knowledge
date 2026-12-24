import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { Bili23Client } from '../external/bili23-client.js';
import {
  getDownloadError,
  type Bili23JobRequest,
  type Bili23JobOutcome,
  type Bili23WorkerEvent,
  type DownloadArtifactManifestEntry,
  type DownloadErrorInfo,
} from '../shared/download-contracts.js';
import type {
  DownloadOutcome,
  ParseLinkOutcome,
  ProbeEnvironmentOutcome,
  VerifyArtifactsOutcome,
} from '../external/bili23-client.js';

export interface StageWorkerPort {
  on(_event: 'message', _listener: (message: unknown) => void): unknown;
  on(_event: 'close', _listener: () => void): unknown;
  start?(): void;
  postMessage(_message: Bili23WorkerEvent): void;
}

export interface StageWorkerClient {
  probeEnvironment(): Promise<ProbeEnvironmentOutcome>;
  parseLink(source: string, episodeNumber: number): Promise<ParseLinkOutcome>;
  downloadEpisode(params: {
    source: string;
    outputDir: string;
    episodeNumber: number;
  }): Promise<DownloadOutcome>;
  snapshotAttemptDir(dir: string): Promise<string[]>;
  verifyArtifacts(
    dir: string,
    beforeNames: string[],
  ): Promise<VerifyArtifactsOutcome>;
  killChild?(): void;
}

export interface StageWorkerDeps {
  port: StageWorkerPort;
  client: StageWorkerClient;
  exit?: (code: number) => void;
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

export function startStageWorker(deps: StageWorkerDeps): void {
  const exit = deps.exit ?? ((code: number) => process.exit(code));
  const post = (event: Bili23WorkerEvent) => {
    deps.port.postMessage(event);
  };
  let finished = false;

  deps.port.on('message', (raw: unknown) => {
    void handle(raw);
  });
  deps.port.on('close', () => {
    finished = true;
    deps.client.killChild?.();
  });
  deps.port.start?.();

  async function handle(raw: unknown): Promise<void> {
    if (finished || !isRecord(raw) || typeof raw.jobId !== 'string') {
      return;
    }
    const jobId = raw.jobId;
    if (raw.kind === 'probe-short-link') {
      const request: Extract<Bili23JobRequest, { kind: 'probe-short-link' }> = {
        jobId,
        kind: 'probe-short-link',
        source: String(raw.source ?? ''),
        episodeNumber: Number(raw.episodeNumber) || 1,
      };
      const parsed = await deps.client.parseLink(
        request.source,
        request.episodeNumber,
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

    if (
      raw.kind !== 'run-stage' ||
      (raw.stage !== 'environment' &&
        raw.stage !== 'link' &&
        raw.stage !== 'material')
    ) {
      finished = true;
      post(failureEvent(jobId, getDownloadError('STAGE_NOT_AVAILABLE')!));
      exit(0);
      return;
    }

    const stage = raw.stage;
    const canonicalUrl = String(raw.canonicalUrl ?? '');
    const taskRootDir = String(raw.taskRootDir ?? '');
    const attemptDirName = String(raw.attemptDirName ?? 'attempt-001');
    const episodeNumber = Number(raw.episodeNumber) || 1;

    if (stage === 'environment') {
      const probed = await deps.client.probeEnvironment();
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
      const parsed = await deps.client.parseLink(canonicalUrl, episodeNumber);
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
    const downloaded = await deps.client.downloadEpisode({
      source: canonicalUrl,
      outputDir: attemptDir,
      episodeNumber,
    });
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

const utilityParentPort = (
  process as unknown as { parentPort?: StageWorkerPort }
).parentPort;
if (utilityParentPort) {
  startStageWorker({
    port: utilityParentPort,
    client: new Bili23Client(),
  });
}
