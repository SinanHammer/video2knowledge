// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  renderLoginPanel,
  type LoginApi,
  type LoginState,
} from '../../src/renderer/login-panel.js';

function state(overrides: Partial<LoginState> = {}): LoginState {
  return {
    running: false,
    code: null,
    output: '',
    message: '',
    phase: 'idle',
    qrUrl: null,
    expiresAt: null,
    ...overrides,
  };
}

const QR_URL =
  'https://account.bilibili.com/h5/account-h5/auth/scan-web?qrcode_key=abc&navhide=1';

function createApi(overrides: Partial<LoginApi> = {}) {
  const api: LoginApi = {
    startBiliLogin: vi.fn(async () => ({
      ok: true as const,
      state: state({
        running: true,
        phase: 'starting',
        message: '正在启动登录流程……',
      }),
    })),
    stopBiliLogin: vi.fn(async () => ({
      ok: true as const,
      state: state({ message: '已取消登录。', phase: 'cancelled' }),
    })),
    refreshBiliLogin: vi.fn(async () => ({
      ok: true as const,
      state: state({
        running: true,
        phase: 'waiting',
        qrUrl: QR_URL,
        expiresAt: Date.now() + 180_000,
        message: '请使用手机哔哩哔哩客户端扫码登录。',
      }),
    })),
    getBiliLoginState: vi.fn(async () => ({
      ok: true as const,
      state: state(),
    })),
    checkBiliCredentials: vi.fn(async () => ({
      ok: true as const,
      configured: false,
    })),
    ...overrides,
  };
  return api;
}

function mount(api: LoginApi) {
  const container = document.createElement('div');
  container.id = 'root';
  document.body.append(container);
  renderLoginPanel(container, api);
  return container;
}

function button(container: HTMLElement, testId: string): HTMLButtonElement {
  const element = container.querySelector<HTMLButtonElement>(
    `[data-testid="${testId}"]`,
  );
  if (!element) {
    throw new Error(`missing ${testId}`);
  }
  return element;
}

function panel(container: HTMLElement): HTMLElement {
  const element = container.querySelector<HTMLElement>(
    '[data-testid="login-panel"]',
  );
  if (!element) {
    throw new Error('missing login panel');
  }
  return element;
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('renderer login panel', () => {
  beforeEach(() => {
    document.body.innerHTML = '<main id="root"></main>';
  });

  afterEach(() => {
    vi.useRealTimers();
    const holder = window as unknown as { __loginPanelCleanup?: () => void };
    holder.__loginPanelCleanup?.();
  });

  it('shows guidance when credentials are missing and when present', async () => {
    const container = mount(createApi());
    await flush();
    expect(panel(container).dataset.credentials).toBe('missing');
    expect(
      container.querySelector('[data-testid="login-status"]')?.textContent,
    ).toContain('尚未检测到登录凭据');

    const configured = mount(
      createApi({
        checkBiliCredentials: vi.fn(async () => ({
          ok: true as const,
          configured: true,
        })),
      }),
    );
    await flush();
    expect(panel(configured).dataset.credentials).toBe('configured');
    expect(
      configured.querySelector('[data-testid="login-status"]')?.textContent,
    ).toContain('已检测到登录凭据');
  });

  it('renders an inline SVG QR code (with quiet zone) for the login URL', async () => {
    const expiresAt = Date.now() + 180_000;
    const api = createApi({
      getBiliLoginState: vi.fn(async () => ({
        ok: true as const,
        state: state({
          running: true,
          phase: 'waiting',
          qrUrl: QR_URL,
          expiresAt,
          message: '请使用手机哔哩哔哩客户端扫码登录。',
        }),
      })),
    });
    const container = mount(api);
    await flush();
    const holder = container.querySelector<HTMLElement>(
      '[data-testid="login-qr"]',
    );
    const svg = holder?.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg?.querySelectorAll('path').length).toBeGreaterThan(0);
    // QR blank element (quiet zone) must exist and be white.
    const blank = svg?.querySelector('path[fill="#ffffff"]');
    expect(blank).not.toBeNull();
    expect(holder?.innerHTML).not.toContain('##');
    expect(
      container
        .querySelector('[data-testid="login-qr-card"]')
        ?.hasAttribute('hidden'),
    ).toBe(false);
    expect(
      container.querySelector('[data-testid="login-qr-countdown"]')
        ?.textContent,
    ).toMatch(/二维码有效期剩余 \d+ 秒/);
    expect(
      container.querySelector('[data-testid="login-status"]')?.textContent,
    ).toContain('扫码登录');
  });

  it('shows scanned, expired and refresh button per phase', async () => {
    let current = state({
      running: true,
      phase: 'waiting',
      qrUrl: QR_URL,
      expiresAt: Date.now() + 60_000,
    });
    const api = createApi({
      getBiliLoginState: vi.fn(async () => ({
        ok: true as const,
        state: current,
      })),
    });
    const container = mount(api);
    await flush();
    const refresh = button(container, 'login-refresh');
    expect(refresh.hidden).toBe(true);

    current = {
      ...current,
      phase: 'scanned',
      message: '已扫码，请在手机上确认登录。',
    };
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await flush();
    const stop = button(container, 'login-stop');
    expect(stop.hidden).toBe(false);
    expect(
      container.querySelector('[data-testid="login-qr-hint"]')?.textContent,
    ).toContain('确认');

    current = {
      ...current,
      phase: 'expired',
      message: '二维码已过期，请点击刷新二维码。',
    };
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await flush();
    expect(panel(container).dataset.phase).toBe('expired');
    expect(refresh.hidden).toBe(false);
    expect(refresh.disabled).toBe(false);
    expect(
      container.querySelector('[data-testid="login-status"]')?.textContent,
    ).toContain('二维码已过期');

    refresh.click();
    await flush();
    expect(api.refreshBiliLogin).toHaveBeenCalledTimes(1);
    expect(
      container.querySelector('[data-testid="login-qr"] svg'),
    ).not.toBeNull();
  });

  it('shows success, keeps manual log collapsed, and checks credentials', async () => {
    let current = state({
      running: true,
      phase: 'waiting',
      qrUrl: QR_URL,
      expiresAt: Date.now() + 60_000,
      output: '[排查] 轮询正常\n',
    });
    const check = vi.fn(async () => ({ ok: true as const, configured: true }));
    const api = createApi({
      getBiliLoginState: vi.fn(async () => ({
        ok: true as const,
        state: current,
      })),
      checkBiliCredentials: check,
    });
    const container = mount(api);
    await flush();
    check.mockClear();

    const log = container.querySelector<HTMLDetailsElement>(
      '[data-testid="login-log"]',
    );
    expect(log?.hidden).toBe(false);
    expect(log?.open).toBe(false);
    expect(log?.querySelector('pre')?.textContent).toBe('[排查] 轮询正常\n');

    current = state({
      running: false,
      code: 0,
      phase: 'succeeded',
      message: '登录成功，已写入 cookie.json。',
    });
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await flush();
    expect(panel(container).dataset.phase).toBe('succeeded');
    expect(container.querySelector('[data-testid="login-qr"] svg')).toBeNull();
    expect(
      container
        .querySelector('[data-testid="login-qr-card"]')
        ?.hasAttribute('hidden'),
    ).toBe(true);
    expect(
      container.querySelector('[data-testid="login-qr-countdown"]')
        ?.textContent,
    ).toBe('');
    expect(
      container.querySelector('[data-testid="login-qr-hint"]')?.textContent,
    ).toContain('登录成功');
    expect(
      container.querySelector('[data-testid="login-status"]')?.textContent,
    ).toContain('登录成功，已写入 cookie.json');
    expect(check).toHaveBeenCalledTimes(1);
    expect(panel(container).dataset.credentials).toBe('configured');
    expect(button(container, 'login-start').disabled).toBe(false);
  });

  it('shows start failure without staying disabled', async () => {
    const api = createApi({
      startBiliLogin: vi.fn(async () => ({
        ok: false as const,
        code: 'BILI_LOGIN_UNAVAILABLE',
        message: 'B 站登录不可用。',
      })),
    });
    const container = mount(api);
    await flush();
    button(container, 'login-start').click();
    await flush();
    expect(button(container, 'login-start').disabled).toBe(false);
    expect(
      container.querySelector('[data-testid="login-status"]')?.textContent,
    ).toContain('登录启动失败');
  });

  it('starts collapsed and toggles the login panel from the navigation entry', async () => {
    const container = mount(createApi());
    await flush();
    const entry = button(container, 'login-entry');
    const loginPanel = panel(container);
    expect(loginPanel.hidden).toBe(true);
    expect(entry.getAttribute('aria-expanded')).toBe('false');
    expect(entry.getAttribute('aria-controls')).toBe(loginPanel.id);

    entry.click();
    expect(loginPanel.hidden).toBe(false);
    expect(entry.getAttribute('aria-expanded')).toBe('true');
    expect(
      container.querySelector('[data-testid="login-qr-card"]'),
    ).not.toBeNull();
    expect(container.querySelector('[data-testid="login-log"]')).not.toBeNull();
    expect(button(container, 'login-start')).not.toBeNull();

    entry.click();
    expect(loginPanel.hidden).toBe(true);
    expect(entry.getAttribute('aria-expanded')).toBe('false');
  });

  it('notifies the open state change callback when the login panel toggles', async () => {
    const container = document.createElement('div');
    container.id = 'root';
    document.body.append(container);
    const onOpenChange = vi.fn();
    renderLoginPanel(container, createApi(), undefined, onOpenChange);
    await flush();
    const entry = button(container, 'login-entry');
    entry.click();
    entry.click();
    expect(onOpenChange.mock.calls.map((call) => call[0])).toEqual([
      true,
      false,
    ]);
  });

  it('marks the login entry when credentials cannot be checked', async () => {
    const container = mount(
      createApi({
        checkBiliCredentials: vi.fn(async () => ({
          ok: false as const,
          code: 'BILI_LOGIN_CHECK_FAILED',
          message: '无法检查登录状态。',
        })),
      }),
    );
    await flush();
    expect(
      container.querySelector('[data-testid="login-entry-status"]')
        ?.textContent,
    ).toBe('无法检查');
    expect(
      container
        .querySelector('[data-testid="login-entry-status"]')
        ?.getAttribute('aria-live'),
    ).toBe('polite');
  });
});
