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
    ...overrides,
  };
}

function createApi(overrides: Partial<LoginApi> = {}) {
  const api: LoginApi = {
    startBiliLogin: vi.fn(async () => ({
      ok: true as const,
      state: state({ running: true, message: '正在启动 bili23 登录流程……' }),
    })),
    stopBiliLogin: vi.fn(async () => ({
      ok: true as const,
      state: state({ message: '已取消登录。' }),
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

describe('renderer login panel', () => {
  beforeEach(() => {
    document.body.innerHTML = '<main id="root"></main>';
  });

  afterEach(() => {
    vi.useRealTimers();
    const holder = window as unknown as { __loginPanelCleanup?: () => void };
    holder.__loginPanelCleanup?.();
  });

  it('shows guidance when credentials are missing', async () => {
    const container = mount(createApi());
    await Promise.resolve();
    await Promise.resolve();
    const status = container.querySelector('[data-testid="login-status"]');
    expect(status?.textContent).toContain('尚未检测到登录凭据');
    expect(
      container
        .querySelector('[data-testid="login-panel"]')
        ?.getAttribute('data-credentials'),
    ).toBe('missing');
  });

  it('reports configured credentials when cookie.json exists', async () => {
    const api = createApi({
      checkBiliCredentials: vi.fn(async () => ({
        ok: true as const,
        configured: true,
      })),
    });
    const container = mount(api);
    await Promise.resolve();
    await Promise.resolve();
    const status = container.querySelector('[data-testid="login-status"]');
    expect(status?.textContent).toContain('已检测到登录凭据');
    expect(
      container
        .querySelector('[data-testid="login-panel"]')
        ?.getAttribute('data-credentials'),
    ).toBe('configured');
  });

  it('starts login on button click and shows streaming output', async () => {
    const api = createApi({
      startBiliLogin: vi.fn(async () => ({
        ok: true as const,
        state: state({
          running: true,
          output: '扫码登录：https://example.com/qr',
          message: '正在启动 bili23 登录流程……',
        }),
      })),
    });
    const container = mount(api);
    await Promise.resolve();
    await Promise.resolve();

    button(container, 'login-start').click();
    await Promise.resolve();
    await Promise.resolve();

    expect(api.startBiliLogin).toHaveBeenCalledTimes(1);
    const output = container.querySelector<HTMLElement>(
      '[data-testid="login-output"]',
    );
    expect(output?.hidden).toBe(false);
    expect(output?.textContent).toBe('扫码登录：https://example.com/qr');
    expect(button(container, 'login-start').disabled).toBe(true);
    expect(button(container, 'login-stop').hidden).toBe(false);
  });

  it('stops login and restores start button', async () => {
    const api = createApi({
      startBiliLogin: vi.fn(async () => ({
        ok: true as const,
        state: state({ running: true }),
      })),
    });
    const container = mount(api);
    await Promise.resolve();
    await Promise.resolve();
    button(container, 'login-start').click();
    await Promise.resolve();
    await Promise.resolve();

    button(container, 'login-stop').click();
    await Promise.resolve();
    await Promise.resolve();

    expect(api.stopBiliLogin).toHaveBeenCalledTimes(1);
    expect(button(container, 'login-start').disabled).toBe(false);
    expect(button(container, 'login-stop').hidden).toBe(true);
  });

  it('polls login state while running and refreshes credentials on completion', async () => {
    vi.useFakeTimers();
    const check = vi.fn(async () => ({ ok: true as const, configured: true }));
    const api = createApi({
      startBiliLogin: vi.fn(async () => ({
        ok: true as const,
        state: state({ running: true, output: '二维码' }),
      })),
      getBiliLoginState: vi.fn(async () => ({
        ok: true as const,
        state: state({
          running: false,
          code: 0,
          message: '登录流程已结束，正在检查登录凭据……',
        }),
      })),
      checkBiliCredentials: check,
    });
    const container = mount(api);
    await vi.advanceTimersByTimeAsync(0);
    check.mockClear();

    button(container, 'login-start').click();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(0);

    expect(api.getBiliLoginState).toHaveBeenCalled();
    expect(check).toHaveBeenCalled();
    expect(
      container
        .querySelector('[data-testid="login-panel"]')
        ?.getAttribute('data-credentials'),
    ).toBe('configured');
  });

  it('reports start failures without staying disabled', async () => {
    const api = createApi({
      startBiliLogin: vi.fn(async () => ({
        ok: false as const,
        code: 'BILI_LOGIN_UNAVAILABLE',
        message: 'B 站登录不可用。',
      })),
    });
    const container = mount(api);
    await Promise.resolve();
    await Promise.resolve();

    button(container, 'login-start').click();
    await Promise.resolve();
    await Promise.resolve();

    expect(button(container, 'login-start').disabled).toBe(false);
    expect(
      container.querySelector('[data-testid="login-status"]')?.textContent,
    ).toContain('登录启动失败');
  });
});
