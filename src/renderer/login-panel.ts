import QRCode from 'qrcode';

export type LoginPhase =
  | 'idle'
  | 'starting'
  | 'waiting'
  | 'scanned'
  | 'expired'
  | 'succeeded'
  | 'failed'
  | 'cancelled';

export interface LoginState {
  running: boolean;
  code: number | null;
  output: string;
  message: string;
  phase?: LoginPhase;
  qrUrl?: string | null;
  expiresAt?: number | null;
}

export interface LoginCredentialsState {
  configured: boolean;
}

export interface LoginApi {
  startBiliLogin(): Promise<
    | { ok: true; state: LoginState }
    | { ok: false; code: string; message: string }
  >;
  stopBiliLogin(): Promise<{ ok: true; state: LoginState }>;
  refreshBiliLogin?: () => Promise<
    | { ok: true; state: LoginState }
    | { ok: false; code: string; message: string }
  >;
  getBiliLoginState(): Promise<{ ok: true; state: LoginState }>;
  checkBiliCredentials(): Promise<
    | { ok: true; configured: boolean }
    | { ok: false; code: string; message: string }
  >;
}

const LOGIN_POLL_MS = 1000;
const QR_OPTIONS = {
  type: 'svg' as const,
  margin: 4,
  errorCorrectionLevel: 'M' as const,
  width: 220,
};

function phaseOf(state: LoginState): LoginPhase {
  if (state.phase) {
    return state.phase;
  }
  if (state.running) {
    return 'starting';
  }
  if (state.code === 0) {
    return 'succeeded';
  }
  if (state.code === null) {
    return 'cancelled';
  }
  return state.code === undefined ? 'idle' : 'failed';
}

function phaseLabel(phase: LoginPhase): string {
  switch (phase) {
    case 'starting':
      return '正在启动登录流程……';
    case 'waiting':
      return '请使用手机哔哩哔哩客户端扫码登录';
    case 'scanned':
      return '已扫码，请在手机上确认登录';
    case 'expired':
      return '二维码已过期，请点击「刷新二维码」';
    case 'succeeded':
      return '登录成功';
    case 'failed':
      return '登录失败';
    case 'cancelled':
      return '已取消登录';
    default:
      return '未启动登录';
  }
}

let loginPanelSequence = 0;

export function renderLoginPanel(
  container: HTMLElement,
  api: LoginApi,
  onCredentialsChanged?: (configured: boolean) => void,
  onOpenChange?: (open: boolean) => void,
): void {
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let countdownTimer: ReturnType<typeof setInterval> | null = null;
  let closed = false;
  let currentState: LoginState | null = null;
  let renderedQrUrl: string | null = null;
  let renderedQrSvg = '';
  let qrPaintToken = 0;
  let credentialsCheckedForSuccess = false;
  let credentialsConfigured: boolean | null = null;
  let credentialsCheckFailed = false;

  const entryButton = document.createElement('button');
  entryButton.type = 'button';
  entryButton.className = 'login-entry';
  entryButton.dataset.testid = 'login-entry';
  entryButton.setAttribute('aria-expanded', 'false');
  const entryDot = document.createElement('span');
  entryDot.className = 'login-entry-dot';
  entryDot.setAttribute('aria-hidden', 'true');
  const entryLabel = document.createElement('span');
  entryLabel.className = 'login-entry-label';
  entryLabel.textContent = '登录 B 站';
  const entryStatus = document.createElement('span');
  entryStatus.className = 'login-entry-status';
  entryStatus.dataset.testid = 'login-entry-status';
  entryStatus.setAttribute('aria-live', 'polite');
  entryStatus.textContent = '检查中';

  const section = document.createElement('section');
  section.id = `login-panel-${(loginPanelSequence += 1)}`;
  section.className = 'login-panel';
  section.dataset.testid = 'login-panel';
  section.hidden = true;
  entryButton.setAttribute('aria-controls', section.id);
  entryButton.append(entryDot, entryLabel, entryStatus);
  container.dataset.loginOpen = 'false';

  entryButton.addEventListener('click', () => {
    const expanded = entryButton.getAttribute('aria-expanded') === 'true';
    const next = !expanded;
    entryButton.setAttribute('aria-expanded', next ? 'true' : 'false');
    section.hidden = !next;
    container.dataset.loginOpen = next ? 'true' : 'false';
    onOpenChange?.(next);
  });

  const syncEntryStatus = (): void => {
    if (currentState?.running) {
      const runningPhase = phaseOf(currentState);
      entryStatus.textContent =
        runningPhase === 'starting'
          ? '启动中'
          : runningPhase === 'waiting'
            ? '等待扫码'
            : runningPhase === 'scanned'
              ? '待确认'
              : runningPhase === 'expired'
                ? '已过期'
                : phaseLabel(runningPhase);
      return;
    }
    if (credentialsCheckFailed) {
      entryStatus.textContent = '无法检查';
    } else if (credentialsConfigured === null) {
      entryStatus.textContent = '检查中';
    } else {
      entryStatus.textContent = credentialsConfigured ? '已登录' : '未登录';
    }
  };

  const heading = document.createElement('h2');
  heading.textContent = 'B 站登录';

  const status = document.createElement('p');
  status.dataset.testid = 'login-status';
  status.setAttribute('role', 'status');
  status.textContent = '未检查登录状态';

  const qrCard = document.createElement('div');
  qrCard.className = 'login-qr-card';
  qrCard.dataset.testid = 'login-qr-card';
  qrCard.hidden = true;
  const qrHolder = document.createElement('div');
  qrHolder.className = 'login-qr';
  qrHolder.dataset.testid = 'login-qr';
  qrHolder.setAttribute('role', 'img');
  qrHolder.setAttribute('aria-label', 'B 站登录二维码');
  const countdown = document.createElement('p');
  countdown.className = 'login-qr-countdown';
  countdown.dataset.testid = 'login-qr-countdown';
  const qrHint = document.createElement('p');
  qrHint.className = 'login-qr-hint';
  qrHint.dataset.testid = 'login-qr-hint';
  qrCard.append(qrHolder, countdown, qrHint);

  const actions = document.createElement('div');
  actions.className = 'login-actions';
  const startButton = document.createElement('button');
  startButton.type = 'button';
  startButton.dataset.testid = 'login-start';
  startButton.className = 'primary';
  startButton.textContent = '登录 B 站';
  const stopButton = document.createElement('button');
  stopButton.type = 'button';
  stopButton.dataset.testid = 'login-stop';
  stopButton.textContent = '取消登录';
  stopButton.hidden = true;
  const refreshButton = document.createElement('button');
  refreshButton.type = 'button';
  refreshButton.dataset.testid = 'login-refresh';
  refreshButton.textContent = '刷新二维码';
  refreshButton.hidden = true;
  const checkButton = document.createElement('button');
  checkButton.type = 'button';
  checkButton.dataset.testid = 'login-check';
  checkButton.textContent = '检查登录状态';
  actions.append(startButton, stopButton, refreshButton, checkButton);

  const logDetails = document.createElement('details');
  logDetails.className = 'login-log';
  logDetails.dataset.testid = 'login-log';
  logDetails.hidden = true;
  const logSummary = document.createElement('summary');
  logSummary.textContent = '排障日志';
  const output = document.createElement('pre');
  output.className = 'login-output';
  output.dataset.testid = 'login-output';
  logDetails.append(logSummary, output);

  const stopPolling = (): void => {
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  const stopCountdown = (): void => {
    if (countdownTimer !== null) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  };

  const updateCountdown = (): void => {
    const expiresAt = currentState?.expiresAt ?? null;
    if (expiresAt === null) {
      countdown.textContent = '';
      return;
    }
    const remaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
    countdown.textContent = `二维码有效期剩余 ${remaining} 秒`;
    if (remaining === 0) {
      stopCountdown();
    }
  };

  const paintQr = (url: string | null): void => {
    if (url === null) {
      qrPaintToken += 1;
      qrCard.hidden = true;
      qrHolder.replaceChildren();
      renderedQrUrl = null;
      renderedQrSvg = '';
      return;
    }
    qrCard.hidden = false;
    if (url === renderedQrUrl) {
      if (renderedQrSvg && qrHolder.innerHTML !== renderedQrSvg) {
        qrHolder.innerHTML = renderedQrSvg;
      }
      return;
    }
    renderedQrUrl = url;
    const token = ++qrPaintToken;
    void QRCode.toString(url, QR_OPTIONS)
      .then((svg) => {
        if (closed || token !== qrPaintToken || renderedQrUrl !== url) {
          return;
        }
        renderedQrSvg = svg;
        qrHolder.innerHTML = svg;
      })
      .catch(() => {
        if (closed || token !== qrPaintToken) {
          return;
        }
        renderedQrSvg = '';
        qrHolder.textContent = '二维码渲染失败，请刷新重试。';
      });
  };

  const layout = (): void => {
    const state = currentState;
    if (!state) {
      return;
    }
    const phase = phaseOf(state);
    section.dataset.phase = phase;
    section.dataset.running = state.running ? 'true' : 'false';
    container.dataset.running = state.running ? 'true' : 'false';
    syncEntryStatus();
    startButton.disabled = state.running;
    stopButton.hidden = !state.running;
    const showQr =
      Boolean(state.qrUrl) &&
      phase !== 'succeeded' &&
      phase !== 'failed' &&
      phase !== 'cancelled';
    paintQr(showQr ? (state.qrUrl as string) : null);
    qrCard.dataset.phase = phase;
    refreshButton.hidden = phase !== 'expired';
    refreshButton.disabled = phase !== 'expired';
    if (phase === 'succeeded') {
      qrCard.hidden = true;
      stopCountdown();
      qrHint.textContent = '扫码登录成功，已写入登录凭据。';
      countdown.textContent = '';
    } else {
      qrHint.textContent =
        phase === 'scanned'
          ? '已扫码，请在手机上点击确认'
          : '请使用手机哔哩哔哩客户端扫描二维码';
      if (state.qrUrl) {
        stopCountdown();
        updateCountdown();
        if (phase === 'waiting' || phase === 'scanned') {
          countdownTimer = setInterval(updateCountdown, 1000);
        }
      } else {
        stopCountdown();
        countdown.textContent = '';
      }
    }
    if (state.running && phase !== 'scanned' && phase !== 'waiting') {
      // starting: no qr yet
    }
    const hasLog = state.output.trim().length > 0;
    logDetails.hidden = !hasLog;
    output.textContent = state.output;
    if (state.message) {
      status.textContent = state.message;
    } else {
      status.textContent = phaseLabel(phase);
    }
    if (state.running) {
      startPolling();
    } else {
      stopPolling();
      stopCountdown();
      if (
        state.code === 0 &&
        phase === 'succeeded' &&
        !credentialsCheckedForSuccess
      ) {
        credentialsCheckedForSuccess = true;
        void refreshCredentials(true);
      }
    }
  };

  const renderState = (state: LoginState): void => {
    const previous = currentState;
    currentState = state;
    if (
      previous?.qrUrl === state.qrUrl &&
      previous?.expiresAt === state.expiresAt &&
      previous?.phase === state.phase &&
      previous?.running === state.running &&
      previous?.message === state.message &&
      previous?.output === state.output &&
      previous?.code === state.code
    ) {
      // countdown is already ticking for the same QR
      return;
    }
    layout();
  };

  const refreshCredentials = async (preserveStatus = false): Promise<void> => {
    credentialsCheckFailed = false;
    const result = await api.checkBiliCredentials();
    if (closed) {
      return;
    }
    if (!result.ok) {
      credentialsConfigured = null;
      credentialsCheckFailed = true;
      syncEntryStatus();
      return;
    }
    const configured = result.configured;
    if (!preserveStatus) {
      status.textContent = configured
        ? '已检测到登录凭据，环境检查可以重试。'
        : '尚未检测到登录凭据，请完成上方二维码扫码登录。';
    }
    checkButton.disabled = false;
    credentialsConfigured = configured;
    section.dataset.credentials = configured ? 'configured' : 'missing';
    container.dataset.credentials = configured ? 'configured' : 'missing';
    syncEntryStatus();
    onCredentialsChanged?.(configured);
  };

  const startPolling = (): void => {
    if (pollTimer !== null || closed) {
      return;
    }
    pollTimer = setInterval(() => {
      void api.getBiliLoginState().then((result) => {
        if (closed || !result.ok) {
          return;
        }
        renderState(result.state);
      });
    }, LOGIN_POLL_MS);
  };

  startButton.addEventListener('click', () => {
    if (startButton.disabled) {
      return;
    }
    credentialsCheckedForSuccess = false;
    startButton.disabled = true;
    void api
      .startBiliLogin()
      .then((result) => {
        if (closed) {
          return;
        }
        if (result.ok) {
          renderState(result.state);
          return;
        }
        startButton.disabled = false;
        status.textContent = `登录启动失败：${result.message}`;
      })
      .catch((error: unknown) => {
        if (closed) {
          return;
        }
        startButton.disabled = false;
        status.textContent = `登录启动失败：${(error as Error).message}`;
      });
  });

  stopButton.addEventListener('click', () => {
    void api.stopBiliLogin().then((result) => {
      if (closed) {
        return;
      }
      renderState(result.state);
    });
  });

  refreshButton.addEventListener('click', () => {
    if (typeof api.refreshBiliLogin !== 'function') {
      return;
    }
    refreshButton.disabled = true;
    void api
      .refreshBiliLogin()
      .then((result) => {
        if (closed) {
          return;
        }
        if (result.ok) {
          renderState(result.state);
          return;
        }
        refreshButton.disabled = false;
        status.textContent = `刷新二维码失败：${result.message}`;
      })
      .catch((error: unknown) => {
        if (closed) {
          return;
        }
        refreshButton.disabled = false;
        status.textContent = `刷新二维码失败：${(error as Error).message}`;
      });
  });

  checkButton.addEventListener('click', () => {
    checkButton.disabled = true;
    void refreshCredentials().finally(() => {
      if (!closed) {
        checkButton.disabled = false;
      }
    });
  });

  section.append(heading, status, qrCard, actions, logDetails);
  container.append(entryButton, section);

  const cleanup = (): void => {
    closed = true;
    stopPolling();
    stopCountdown();
  };
  const holder = window as unknown as { __loginPanelCleanup?: () => void };
  holder.__loginPanelCleanup?.();
  holder.__loginPanelCleanup = cleanup;

  void api.getBiliLoginState().then((result) => {
    if (closed || !result.ok) {
      return;
    }
    renderState(result.state);
  });
  void refreshCredentials().catch(() => {
    if (!closed) {
      credentialsConfigured = null;
      credentialsCheckFailed = true;
      syncEntryStatus();
      status.textContent = '无法检查登录状态。';
      checkButton.disabled = false;
    }
  });
}
