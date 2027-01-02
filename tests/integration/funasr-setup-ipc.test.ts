import { describe, expect, it, vi } from 'vitest';
import { FunAsrSetupController } from '../../src/main/funasr-setup.js';
import { registerLocalIpc } from '../../src/main/ipc.js';
import {
  getDownloadError,
  type Bili23JobRequest,
  type Bili23WorkerEvent,
} from '../../src/shared/download-contracts.js';
import { getEvidenceError } from '../../src/shared/evidence-contracts.js';
import type { FunAsrSetupRunControls } from '../../src/main/funasr-setup.js';

type RegisteredHandler = (
  event: { senderFrame: { origin: string } | null },
  ...args: unknown[]
) => Promise<unknown>;

interface Harness {
  call: (channel: string, ...args: unknown[]) => Promise<unknown>;
  sent: Array<{ channel: string; payload: unknown }>;
  requests: Bili23JobRequest[];
  probeCalls: unknown[];
  controls: () => FunAsrSetupRunControls | undefined;
  setRunJob: (
    impl: (
      request: Bili23JobRequest,
      controls?: FunAsrSetupRunControls,
    ) => Promise<Bili23WorkerEvent>,
  ) => void;
  setProbe: (
    result:
      | { ok: true; pythonPath: string }
      | { ok: false; error: ReturnType<typeof getEvidenceError> },
  ) => void;
}

const LOCAL_EVENT = { senderFrame: { origin: 'app://video2knowledge' } };

function createHarness(overrides: { scriptPath?: string } = {}): Harness {
  const handlers = new Map<string, RegisteredHandler>();
  const ipcMain = {
    handle: (channel: string, listener: RegisteredHandler) => {
      handlers.set(channel, listener);
    },
  };
  const sent: Array<{ channel: string; payload: unknown }> = [];
  const requests: Bili23JobRequest[] = [];
  const probeCalls: unknown[] = [];
  let currentControls: FunAsrSetupRunControls | undefined;
  let runJobImpl: (
    request: Bili23JobRequest,
    controls?: FunAsrSetupRunControls,
  ) => Promise<Bili23WorkerEvent> = async (request) => ({
    jobId: request.jobId,
    kind: 'done',
    ok: true,
    outcome: { kind: 'asr-setup' },
  });
  let probeResult:
    | { ok: true; pythonPath: string }
    | { ok: false; error: ReturnType<typeof getEvidenceError> } = {
    ok: true,
    pythonPath: '/app/.venv-funasr/Scripts/python.exe',
  };

  const controller = new FunAsrSetupController({
    runJob: (request, controls) => {
      requests.push(request);
      currentControls = controls;
      return runJobImpl(request, controls);
    },
    probeEnvironment: async (settings) => {
      probeCalls.push(settings);
      return probeResult as never;
    },
    loadSettings: async () =>
      ({
        ok: true,
        value: { asrPythonPath: '', asrModel: '' },
      }) as never,
    scriptPath: overrides.scriptPath ?? '/app/scripts/setup_funasr.py',
    venvDir: '/app/.venv-funasr',
    sendEvent: (channel, payload) => {
      sent.push({ channel, payload });
    },
    createJobId: () => 'setup-job-1',
  });

  registerLocalIpc({
    ipcMain: ipcMain as never,
    settingsStore: {} as never,
    taskStore: {} as never,
    taskOrchestration: {} as never,
    funAsrSetup: controller,
    chooseDirectory: async () => ({ canceled: true, filePaths: [] }),
    allowedOrigins: ['app://video2knowledge'],
  });

  return {
    call: (channel, ...args) => {
      const handler = handlers.get(channel);
      if (!handler) {
        throw new Error(`missing handler: ${channel}`);
      }
      return handler(LOCAL_EVENT, ...args);
    },
    sent,
    requests,
    probeCalls,
    controls: () => currentControls,
    setRunJob: (impl) => {
      runJobImpl = impl;
    },
    setProbe: (result) => {
      probeResult = result;
    },
  };
}

async function waitFor(predicate: () => boolean, attempts = 100) {
  for (let i = 0; i < attempts; i += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

describe('funasr.setup IPC flow', () => {
  it('streams setup logs and re-probes the environment after success', async () => {
    const harness = createHarness();
    let release: ((event: Bili23WorkerEvent) => void) | undefined;
    harness.setRunJob(
      (request, controls) =>
        new Promise((resolve) => {
          controls?.onEvent?.({
            jobId: request.jobId,
            kind: 'log',
            line: '[setup-funasr] Creating virtual environment',
          });
          release = resolve;
        }),
    );

    await expect(harness.call('funasr.setup.start')).resolves.toEqual({
      ok: true,
      jobId: 'setup-job-1',
    });
    await waitFor(() => release !== undefined);
    expect(harness.requests[0]).toMatchObject({
      jobId: 'setup-job-1',
      kind: 'asr-setup',
      venvDir: '/app/.venv-funasr',
      scriptPath: '/app/scripts/setup_funasr.py',
      model: 'iic/SenseVoiceSmall',
    });
    expect(harness.sent[0]).toEqual({
      channel: 'funasr.setup.log',
      payload: {
        jobId: 'setup-job-1',
        kind: 'log',
        line: '[setup-funasr] Creating virtual environment',
      },
    });

    release!({
      jobId: 'setup-job-1',
      kind: 'done',
      ok: true,
      outcome: { kind: 'asr-setup' },
    });
    await waitFor(() =>
      harness.sent.some((item) => item.channel === 'funasr.setup.done'),
    );
    expect(
      harness.sent.find((item) => item.channel === 'funasr.setup.done')
        ?.payload,
    ).toEqual({
      jobId: 'setup-job-1',
      ok: true,
      environmentReady: true,
    });
    expect(harness.probeCalls).toHaveLength(1);
  });

  it('rejects a concurrent start with STAGE_BUSY while setup is running', async () => {
    const harness = createHarness();
    let release: ((event: Bili23WorkerEvent) => void) | undefined;
    harness.setRunJob(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );

    await expect(harness.call('funasr.setup.start')).resolves.toEqual({
      ok: true,
      jobId: 'setup-job-1',
    });
    await expect(harness.call('funasr.setup.start')).resolves.toEqual({
      ok: false,
      code: 'STAGE_BUSY',
      message: getDownloadError('STAGE_BUSY')!.message,
    });
    expect(harness.requests).toHaveLength(1);

    await waitFor(() => release !== undefined);
    release!({
      jobId: 'setup-job-1',
      kind: 'done',
      ok: true,
      outcome: { kind: 'asr-setup' },
    });
    await waitFor(() =>
      harness.sent.some((item) => item.channel === 'funasr.setup.done'),
    );
  });

  it('cancels a running setup and reports DOWNLOAD_CANCELLED', async () => {
    const harness = createHarness();
    const kill = vi.fn();
    let release: ((event: Bili23WorkerEvent) => void) | undefined;
    harness.setRunJob(
      (_request, controls) =>
        new Promise((resolve) => {
          controls?.onCancelReady?.(kill);
          release = resolve;
        }),
    );

    await expect(harness.call('funasr.setup.start')).resolves.toMatchObject({
      ok: true,
    });
    await waitFor(() => release !== undefined);
    await expect(
      harness.call('funasr.setup.cancel', 'setup-job-1'),
    ).resolves.toEqual({ ok: true });
    expect(kill).toHaveBeenCalledTimes(1);

    release!({
      jobId: 'setup-job-1',
      kind: 'done',
      ok: false,
      error: getDownloadError('DOWNLOAD_CANCELLED')!,
      artifacts: [],
    });
    await waitFor(() =>
      harness.sent.some((item) => item.channel === 'funasr.setup.done'),
    );
    expect(
      harness.sent.find((item) => item.channel === 'funasr.setup.done')
        ?.payload,
    ).toMatchObject({
      jobId: 'setup-job-1',
      ok: false,
      environmentReady: false,
      code: 'DOWNLOAD_CANCELLED',
    });
    expect(harness.probeCalls).toHaveLength(0);
    await expect(
      harness.call('funasr.setup.cancel', 'setup-job-1'),
    ).resolves.toMatchObject({ ok: false, code: 'STAGE_NOT_RUNNING' });
  });

  it('reports FATAL_NO_PYTHON without probing after exit code 3', async () => {
    const harness = createHarness();
    harness.setRunJob(async (request) => ({
      jobId: request.jobId,
      kind: 'done',
      ok: false,
      error: getEvidenceError('FATAL_NO_PYTHON')!,
      artifacts: [],
    }));

    await harness.call('funasr.setup.start');
    await waitFor(() =>
      harness.sent.some((item) => item.channel === 'funasr.setup.done'),
    );
    expect(
      harness.sent.find((item) => item.channel === 'funasr.setup.done')
        ?.payload,
    ).toMatchObject({
      ok: false,
      environmentReady: false,
      code: 'FATAL_NO_PYTHON',
      message: getEvidenceError('FATAL_NO_PYTHON')!.message,
    });
    expect(harness.probeCalls).toHaveLength(0);
  });

  it('reports not-ready when the post-success probe still fails', async () => {
    const harness = createHarness();
    harness.setProbe({
      ok: false,
      error: getEvidenceError('ASR_ENV_MISSING'),
    });

    await harness.call('funasr.setup.start');
    await waitFor(() =>
      harness.sent.some((item) => item.channel === 'funasr.setup.done'),
    );
    expect(
      harness.sent.find((item) => item.channel === 'funasr.setup.done')
        ?.payload,
    ).toMatchObject({
      ok: true,
      environmentReady: false,
      code: 'ASR_ENV_MISSING',
    });
  });

  it('validates the cancel job id argument', async () => {
    const harness = createHarness();
    await expect(harness.call('funasr.setup.cancel', 42)).resolves.toEqual({
      ok: false,
      code: 'INVALID_ARGUMENT',
      message: '安装任务 ID 无效。',
    });
  });
});
