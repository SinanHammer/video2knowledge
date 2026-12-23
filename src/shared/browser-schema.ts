import type { BrowserEntry } from './settings-schema.js';

export type BrowserErrorCode =
  | 'UNKNOWN_ENTRY'
  | 'INVALID_URL'
  | 'UNSUPPORTED_SCHEME'
  | 'INVALID_HOSTNAME'
  | 'PROFILE_CLEAR_FAILED'
  | 'SETTINGS_MISSING'
  | 'SETTINGS_CORRUPT'
  | 'SETTINGS_TOO_NEW'
  | 'ROOT_UNAVAILABLE'
  | 'SETTINGS_UNAVAILABLE'
  | 'BROWSER_UNAVAILABLE'
  | 'UNTRUSTED_SENDER';

export interface BrowserActiveState {
  entryId: string | null;
  custom: boolean;
  url: string;
  hostname: string;
  partitionKey: string;
  title: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  error: { code: string; message: string } | null;
}

export interface BrowserState {
  entries: BrowserEntry[];
  active: BrowserActiveState | null;
  lastError: { code: string; message: string } | null;
}

export type BrowserPolicyFailure = {
  ok: false;
  code: 'INVALID_URL' | 'UNSUPPORTED_SCHEME' | 'INVALID_HOSTNAME';
  message: string;
};

export type ParseHttpsUrlResult =
  | {
      ok: true;
      url: string;
      hostname: string;
      partitionKey: string;
    }
  | BrowserPolicyFailure;

const HOSTNAME_PATTERN =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;
const HTTPS_SCHEMES = new Set(['https:']);

export function isValidBrowserHostname(value: string): boolean {
  return HOSTNAME_PATTERN.test(value);
}

export function toPartitionKey(hostname: string): string {
  return `persist:v1:${hostname}`;
}

export function parseHttpsUrl(input: string): ParseHttpsUrlResult {
  const trimmed = typeof input === 'string' ? input.trim() : '';
  if (trimmed === '') {
    return {
      ok: false,
      code: 'INVALID_URL',
      message: '请输入 HTTPS 地址。',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      code: 'INVALID_URL',
      message: '无法解析该地址。',
    };
  }

  if (!HTTPS_SCHEMES.has(parsed.protocol)) {
    return {
      ok: false,
      code: 'UNSUPPORTED_SCHEME',
      message: '自定义地址只允许 HTTPS。',
    };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (parsed.username !== '' || parsed.password !== '') {
    return {
      ok: false,
      code: 'INVALID_URL',
      message: '地址不能包含用户名或密码。',
    };
  }
  if (!isValidBrowserHostname(hostname)) {
    return {
      ok: false,
      code: 'INVALID_URL',
      message: '地址的主机名无效。',
    };
  }

  return {
    ok: true,
    url: parsed.toString(),
    hostname,
    partitionKey: toPartitionKey(hostname),
  };
}

export function normalizeBrowserHostname(
  input: string,
): { ok: true; hostname: string } | BrowserPolicyFailure {
  const trimmed = typeof input === 'string' ? input.trim() : '';
  if (trimmed === '' || /[/?#@\s]/.test(trimmed) || /:\d*$/.test(trimmed)) {
    return {
      ok: false,
      code: 'INVALID_HOSTNAME',
      message: '主机名无效。',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(`https://${trimmed}`);
  } catch {
    return {
      ok: false,
      code: 'INVALID_HOSTNAME',
      message: '主机名无效。',
    };
  }

  // Reject explicit ports, userinfo, paths, or queries smuggled into the input.
  if (
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.port !== '' ||
    parsed.pathname !== '/' ||
    parsed.search !== '' ||
    parsed.hash !== ''
  ) {
    return {
      ok: false,
      code: 'INVALID_HOSTNAME',
      message: '主机名不能包含端口、路径或用户信息。',
    };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!isValidBrowserHostname(hostname)) {
    return {
      ok: false,
      code: 'INVALID_HOSTNAME',
      message: '主机名无效。',
    };
  }

  return { ok: true, hostname };
}

export function sanitizeRejectedUrl(input: string): string {
  try {
    const parsed = new URL(input);
    return `${parsed.protocol}//${parsed.hostname}`;
  } catch {
    return 'invalid-url';
  }
}
