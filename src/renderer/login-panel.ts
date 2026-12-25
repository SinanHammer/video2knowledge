export interface LoginState {
  running: boolean;
  code: number | null;
  output: string;
  message: string;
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
  getBiliLoginState(): Promise<{ ok: true; state: LoginState }>;
  checkBiliCredentials(): Promise<
    | { ok: true; configured: boolean }
    | { ok: false; code: string; message: string }
  >;
}

const LOGIN_POLL_MS = 1000;

export function renderLoginPanel(
  container: HTMLElement,
  api: LoginApi,
  onCredentialsChanged?: (configured: boolean) => void,
): void {
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let closed = false;

  const section = document.createElement('section');
  section.className = 'login-panel';
  section.dataset.testid = 'login-panel';

  const heading = document.createElement('h2');
  heading.textContent = 'B 站登录';

  const status = document.createElement('p');
  status.dataset.testid = 'login-status';
  status.setAttribute('role', 'status');
  status.textContent = '未检查登录状态';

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
  refreshButton.textContent = '检查登录状态';
  actions.append(startButton, stopButton, refreshButton);

  const output = document.createElement('pre');
  output.className = 'login-output';
  output.dataset.testid = 'login-output';
  output.hidden = true;

  const stopPolling = (): void => {
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  const renderState = (state: LoginState): void => {
    section.dataset.running = state.running ? 'true' : 'false';
    startButton.disabled = state.running;
    stopButton.hidden = !state.running;
    output.hidden = state.output.trim().length === 0;
    output.textContent = state.output;
    if (state.message) {
      status.textContent = state.message;
    }
    if (state.running) {
      startPolling();
    } else {
      stopPolling();
      if (state.code === 0) {
        void refreshCredentials();
      }
    }
  };

  const refreshCredentials = async (): Promise<void> => {
    const result = await api.checkBiliCredentials();
    if (closed || !result.ok) {
      return;
    }
    const configured = result.configured;
    status.textContent = configured
      ? '已检测到登录凭据，环境检查可以重试。'
      : '尚未检测到登录凭据，请完成上方二维码扫码登录。';
    refreshButton.disabled = false;
    section.dataset.credentials = configured ? 'configured' : 'missing';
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
    refreshButton.disabled = true;
    void refreshCredentials().finally(() => {
      if (!closed) {
        refreshButton.disabled = false;
      }
    });
  });

  section.append(heading, status, actions, output);
  container.append(section);

  const cleanup = (): void => {
    closed = true;
    stopPolling();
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
      status.textContent = '无法检查登录状态。';
      refreshButton.disabled = false;
    }
  });
}
