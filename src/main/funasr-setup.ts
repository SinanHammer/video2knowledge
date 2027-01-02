import { randomUUID } from 'node:crypto';
import {
  getDownloadError,
  type Bili23JobRequest,
  type Bili23SetupLogEvent,
  type Bili23WorkerEvent,
  type FunAsrSetupDoneEvent,
  type FunAsrSetupStartResult,
} from '../shared/download-contracts.js';
import {
  getEvidenceError,
  type StageErrorInfo,
} from '../shared/evidence-contracts.js';
import type { SettingsLoadResult } from '../shared/settings-schema.js';

export interface FunAsrSetupRunControls {
  onCancelReady?: (cancel: () => void) => void;
  onEvent?: (event: Bili23SetupLogEvent) => void;
}

export interface FunAsrSetupDeps {
  runJob: (
    request: Bili23JobRequest,
    controls?: FunAsrSetupRunControls,
  ) => Promise<Bili23WorkerEvent>;
  probeEnvironment(settings: {
    asrPythonPath?: string;
    asrModel?: string;
    asrLanguage?: string;
  }): Promise<
    { ok: true; pythonPath: string } | { ok: false; error: StageErrorInfo }
  >;
  loadSettings: () => Promise<SettingsLoadResult>;
  scriptPath: string;
  venvDir: string;
  sendEvent(channel: string, payload: unknown): void;
  createJobId?: () => string;
}

interface ActiveSetup {
  jobId: string;
  cancel: (() => void) | null;
  cancelled: boolean;
}

export interface FunAsrSetupCancelResult {
  ok: boolean;
  code?: string;
  message?: string;
}

/**
 * Main-process orchestration for the one-click FunASR environment setup.
 * It never spawns processes itself: the worker owns the install subprocess and
 * streams progress lines back as side-channel events.
 */
export class FunAsrSetupController {
  private readonly deps: FunAsrSetupDeps;
  private active: ActiveSetup | null = null;

  constructor(deps: FunAsrSetupDeps) {
    this.deps = deps;
  }

  async start(): Promise<FunAsrSetupStartResult> {
    if (this.active !== null) {
      const info = getDownloadError('STAGE_BUSY')!;
      return { ok: false, code: info.code, message: info.message };
    }
    if (!this.deps.scriptPath) {
      return {
        ok: false,
        code: 'ASR_SETUP_UNAVAILABLE',
        message: '当前安装脚本缺失，无法一键安装 FunASR 环境。',
      };
    }
    const jobId = this.deps.createJobId?.() ?? `asr-setup-${randomUUID()}`;
    const active: ActiveSetup = { jobId, cancel: null, cancelled: false };
    this.active = active;

    const settingsLoad = await this.deps.loadSettings().catch(() => null);
    const settings = settingsLoad?.ok ? settingsLoad.value : null;
    const pythonPath = settings?.asrPythonPath?.trim() ?? '';
    const model = settings?.asrModel?.trim() || 'iic/SenseVoiceSmall';
    const request: Bili23JobRequest = {
      jobId,
      kind: 'asr-setup',
      venvDir: this.deps.venvDir,
      scriptPath: this.deps.scriptPath,
      model,
      ...(pythonPath !== '' ? { pythonPath } : {}),
    };

    void this.deps
      .runJob(request, {
        onEvent: (event) => {
          if (event.jobId !== jobId) {
            return;
          }
          this.deps.sendEvent('funasr.setup.log', {
            jobId,
            kind: 'log',
            line: event.line,
          } satisfies Bili23SetupLogEvent);
        },
        onCancelReady: (cancel) => {
          active.cancel = cancel;
          if (active.cancelled) {
            try {
              cancel();
            } catch {
              // The runner still settles the job after the kill fallback.
            }
          }
        },
      })
      .then((event) => this.finish(jobId, event))
      .catch(() =>
        this.finish(jobId, {
          jobId,
          kind: 'done',
          ok: false,
          error: getEvidenceError('FATAL_INSTALL_FAILED')!,
          artifacts: [],
        }),
      );

    return { ok: true, jobId };
  }

  cancel(jobId: string): FunAsrSetupCancelResult {
    const active = this.active;
    if (active === null || active.jobId !== jobId) {
      const info = getDownloadError('STAGE_NOT_RUNNING')!;
      return { ok: false, code: info.code, message: info.message };
    }
    active.cancelled = true;
    try {
      active.cancel?.();
    } catch {
      // The runner cancel fallback kills the worker if the message fails.
    }
    return { ok: true };
  }

  private async finish(jobId: string, event: Bili23WorkerEvent): Promise<void> {
    const active = this.active;
    if (active === null || active.jobId !== jobId) {
      return;
    }
    this.active = null;

    if (event.ok && event.outcome.kind === 'asr-setup') {
      const settingsLoad = await this.deps.loadSettings().catch(() => null);
      const settings = settingsLoad?.ok ? settingsLoad.value : null;
      const probed = await this.deps
        .probeEnvironment({
          ...(settings?.asrPythonPath !== undefined
            ? { asrPythonPath: settings.asrPythonPath }
            : {}),
        })
        .catch(() => ({
          ok: false as const,
          error: getEvidenceError('ASR_ENV_MISSING')!,
        }));
      const done: FunAsrSetupDoneEvent = {
        jobId,
        ok: true,
        environmentReady: probed.ok,
        ...(probed.ok
          ? {}
          : { code: probed.error.code, message: probed.error.message }),
      };
      this.deps.sendEvent('funasr.setup.done', done);
      return;
    }

    let code = 'FATAL_INSTALL_FAILED';
    let message: string | undefined;
    if (!event.ok) {
      code = event.error.code;
      const info = getEvidenceError(code) ?? getDownloadError(code);
      message = info?.message ?? event.error.message;
    }
    const done: FunAsrSetupDoneEvent = {
      jobId,
      ok: false,
      environmentReady: false,
      code,
      ...(message !== undefined ? { message } : {}),
    };
    this.deps.sendEvent('funasr.setup.done', done);
  }
}
