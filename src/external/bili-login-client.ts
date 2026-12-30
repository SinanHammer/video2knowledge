import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import type { IncomingHttpHeaders } from 'node:http';

export const BILI_LOGIN_GENERATE_URL =
  'https://passport.bilibili.com/x/passport-login/web/qrcode/generate';
export const BILI_LOGIN_POLL_URL =
  'https://passport.bilibili.com/x/passport-login/web/qrcode/poll';
export const BILI_LOGIN_RISK_CONTROL = 'BILI_LOGIN_RISK_CONTROL';

const BILI_LOGIN_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Referer: 'https://www.bilibili.com/',
  Accept: 'application/json',
};

const REQUEST_TIMEOUT_MS = 10_000;
const PROXY_CONNECT_TIMEOUT_MS = 10_000;
const COOKIE_FIELDS = [
  'SESSDATA',
  'bili_jct',
  'DedeUserID',
  'DedeUserID__ckMd5',
] as const;

export interface BiliLoginRequestOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  /** Treat 3xx as a normal response instead of an HTTP error (crossDomain ticket exchange). */
  acceptRedirectStatus?: boolean;
  /** Return the payload even when Bilibili reports a non-zero business code (nav -101 includes WBI keys). */
  skipBilibiliCodeCheck?: boolean;
  /** Explicit proxy URL (e.g., 'http://127.0.0.1:7890'). Overrides environment variables. */
  proxy?: string;
}

export interface BiliLoginHttpResponse {
  status: number;
  body: unknown;
  /** Raw `Set-Cookie` header values from the HTTP response, when present. */
  setCookie?: string[];
  /** Raw `Location` header value from a redirect response, when present. */
  location?: string;
}

export type BiliLoginRequest = (
  url: string,
  options: BiliLoginRequestOptions,
) => Promise<BiliLoginHttpResponse>;

export class BiliLoginError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'BiliLoginError';
    this.code = code;
  }
}

export interface GeneratedQrCode {
  url: string;
  qrcodeKey: string;
}

export type PollStatus = 'waiting' | 'scanned' | 'expired' | 'succeeded';

export interface PollResult {
  status: PollStatus;
  cookies: Record<string, string> | null;
}

export type LoginCookies = Record<string, string>;

function proxyUrlFromEnv(env: NodeJS.ProcessEnv): URL | null {
  const raw =
    env.HTTPS_PROXY ?? env.https_proxy ?? env.HTTP_PROXY ?? env.http_proxy;
  if (!raw) {
    return null;
  }
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

function parseJsonBody(body: unknown): unknown {
  if (typeof body === 'string') {
    try {
      return JSON.parse(body) as unknown;
    } catch {
      return null;
    }
  }
  return body;
}

function errorFromBilibiliPayload(payload: unknown): BiliLoginError | null {
  if (!payload || typeof payload !== 'object') {
    return null;
  }
  const record = payload as { code?: unknown; message?: unknown };
  if (typeof record.code === 'number' && record.code !== 0) {
    const message =
      typeof record.message === 'string' && record.message.length > 0
        ? record.message
        : `code ${record.code}`;
    return new BiliLoginError(
      'BILI_LOGIN_ERROR',
      `B 站登录接口返回错误：${message}`,
    );
  }
  return null;
}

function requestOnce(
  url: string,
  options: BiliLoginRequestOptions,
  tunnelSocket?: import('node:stream').Duplex,
): Promise<BiliLoginHttpResponse> {
  const target = new URL(url);
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const headers: Record<string, string> = {
    ...BILI_LOGIN_HEADERS,
    ...(options.headers ?? {}),
  };
  return new Promise((resolve, reject) => {
    const request = https.request(
      {
        host: target.hostname,
        port: target.port === '' ? 443 : Number(target.port),
        path: `${target.pathname}${target.search}`,
        method: 'GET',
        headers,
        ...(tunnelSocket
          ? {
              agent: false,
              createConnection: () =>
                tls.connect({
                  socket: tunnelSocket,
                  servername: target.hostname,
                }),
            }
          : {}),
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer | string) => {
          chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
        });
        response.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let parsed: unknown;
          try {
            parsed = JSON.parse(text) as unknown;
          } catch {
            parsed = null;
          }
          const setCookie = response.headers['set-cookie'];
          const locationHeader = response.headers.location;
          const location = Array.isArray(locationHeader)
            ? locationHeader[0]
            : locationHeader;
          resolve({
            status: response.statusCode ?? 0,
            body: parsed,
            ...(setCookie && setCookie.length > 0 ? { setCookie } : {}),
            ...(location && location.length > 0 ? { location } : {}),
          });
        });
        response.on('error', reject);
      },
    );
    request.setTimeout(timeoutMs, () => {
      request.destroy(new Error('B 站登录接口请求超时'));
    });
    request.on('error', reject);
    request.end();
  });
}

function connectTunnel(
  proxy: URL,
  targetHost: string,
  targetPort: number,
): Promise<import('node:stream').Duplex> {
  const isHttpsProxy = proxy.protocol === 'https:';
  const transport = isHttpsProxy ? https : http;
  const defaultPort = isHttpsProxy ? 443 : 80;
  const port = proxy.port === '' ? defaultPort : Number(proxy.port);
  return new Promise((resolve, reject) => {
    const request = transport.request({
      host: proxy.hostname,
      port,
      method: 'CONNECT',
      path: `${targetHost}:${targetPort}`,
      headers: { Host: `${targetHost}:${targetPort}` },
      ...(proxy.username
        ? {
            auth: `${decodeURIComponent(proxy.username)}:${decodeURIComponent(
              proxy.password,
            )}`,
          }
        : {}),
    });
    request.setTimeout(PROXY_CONNECT_TIMEOUT_MS, () => {
      request.destroy(new Error('HTTPS 代理连接超时'));
    });
    request.on('connect', (response, socket) => {
      if (response.statusCode !== 200) {
        socket.destroy();
        reject(
          new BiliLoginError(
            'BILI_LOGIN_PROXY_FAILED',
            `HTTPS 代理 CONNECT 失败：${response.statusCode ?? 0}`,
          ),
        );
        return;
      }
      resolve(socket);
    });
    request.on('error', (error) => {
      reject(
        new BiliLoginError(
          'BILI_LOGIN_NETWORK',
          `HTTPS 代理连接失败：${error.message}`,
        ),
      );
    });
    request.end();
  });
}

export async function requestJson(
  url: string,
  options: BiliLoginRequestOptions = {},
): Promise<BiliLoginHttpResponse> {
  const env = options.env ?? process.env;
  const target = new URL(url);
  const proxy = options.proxy ? new URL(options.proxy) : proxyUrlFromEnv(env);
  let response: BiliLoginHttpResponse;
  try {
    if (proxy && target.protocol === 'https:') {
      const socket = await connectTunnel(
        proxy,
        target.hostname,
        target.port === '' ? 443 : Number(target.port),
      );
      try {
        response = await requestOnce(url, options, socket);
      } finally {
        socket.destroy();
      }
    } else {
      response = await requestOnce(url, options);
    }
  } catch (error) {
    if (error instanceof BiliLoginError) {
      throw error;
    }
    throw new BiliLoginError(
      'BILI_LOGIN_NETWORK',
      `无法连接 B 站登录接口：${(error as Error).message}`,
    );
  }
  if (response.status === 412) {
    throw new BiliLoginError(
      BILI_LOGIN_RISK_CONTROL,
      'B 站拒绝了登录请求（HTTP 412），请稍后重试。',
    );
  }
  const isRedirect = response.status >= 300 && response.status < 400;
  if (
    (response.status < 200 || response.status >= 300) &&
    !(options.acceptRedirectStatus && isRedirect)
  ) {
    throw new BiliLoginError(
      'BILI_LOGIN_HTTP_ERROR',
      `B 站登录接口返回 HTTP ${response.status}。`,
    );
  }
  const payload = parseJsonBody(response.body);
  const bilibiliError = options.skipBilibiliCodeCheck
    ? null
    : errorFromBilibiliPayload(payload);
  if (bilibiliError) {
    throw bilibiliError;
  }
  return {
    status: response.status,
    body: payload,
    ...(response.setCookie && response.setCookie.length > 0
      ? { setCookie: response.setCookie }
      : {}),
    ...(response.location && response.location.length > 0
      ? { location: response.location }
      : {}),
  };
}

interface GeneratePayload {
  data?: {
    url?: unknown;
    qrcode_key?: unknown;
  };
}

export async function generateQrCode(
  deps: { request?: BiliLoginRequest; env?: NodeJS.ProcessEnv } = {},
): Promise<GeneratedQrCode> {
  const request = deps.request ?? requestJson;
  const query =
    '?source=main-fe-header&go_url=https%3A%2F%2Fwww.bilibili.com%2F&web_location=333.1007';
  const response = await request(`${BILI_LOGIN_GENERATE_URL}${query}`, {
    headers: BILI_LOGIN_HEADERS,
    timeoutMs: REQUEST_TIMEOUT_MS,
    ...(deps.env ? { env: deps.env } : {}),
  });
  if (response.status === 412) {
    throw new BiliLoginError(
      BILI_LOGIN_RISK_CONTROL,
      'B 站拒绝了登录请求（HTTP 412），请稍后重试。',
    );
  }
  const payload = (response.body ?? null) as GeneratePayload | null;
  const payloadError = errorFromBilibiliPayload(payload);
  if (payloadError) {
    throw payloadError;
  }
  const url = payload?.data?.url;
  const key = payload?.data?.qrcode_key;
  if (
    typeof url !== 'string' ||
    url.length === 0 ||
    typeof key !== 'string' ||
    key.length === 0
  ) {
    throw new BiliLoginError(
      'BILI_LOGIN_ERROR',
      'B 站登录接口未返回二维码地址。',
    );
  }
  return { url, qrcodeKey: key };
}

function parseCookieValue(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

const CROSS_DOMAIN_ALLOWED_HOSTS = new Set([
  'passport.bilibili.com',
  'passport.biligame.com',
]);

export function parseLoginCookies(callbackUrl: string): LoginCookies {
  let parsed: URL;
  try {
    parsed = new URL(callbackUrl);
  } catch {
    return {};
  }
  const cookies: LoginCookies = {};
  for (const field of COOKIE_FIELDS) {
    const value = parsed.searchParams.get(field);
    if (value !== null && value.length > 0) {
      cookies[field] = parseCookieValue(value);
    }
  }
  return cookies;
}

/**
 * Since 2026-08 Bilibili's WEB QR-login success response returns a one-time
 * `passport.biligame.com/.../crossDomain?ticket=...` link instead of a
 * callback URL carrying `SESSDATA=...`; the real cookies are delivered in the
 * `Set-Cookie` headers when that link is requested with a browser User-Agent.
 */
function parseSetCookieHeaders(setCookie: string[]): LoginCookies {
  const cookies: LoginCookies = {};
  for (const header of setCookie) {
    const first = header.split(';', 1)[0] ?? '';
    const separator = first.indexOf('=');
    if (separator <= 0) {
      continue;
    }
    const name = first.slice(0, separator).trim();
    const value = first.slice(separator + 1).trim();
    if (name === 'SESSDATA' && value.length > 0) {
      cookies.SESSDATA = parseCookieValue(value);
    } else if (name === 'bili_jct' && value.length > 0) {
      cookies.bili_jct = parseCookieValue(value);
    } else if (name === 'DedeUserID' && value.length > 0) {
      cookies.DedeUserID = parseCookieValue(value);
    } else if (name === 'DedeUserID__ckMd5' && value.length > 0) {
      cookies.DedeUserID__ckMd5 = parseCookieValue(value);
    }
  }
  return cookies;
}

function isAllowedCrossDomainUrl(callbackUrl: string): boolean {
  try {
    const parsed = new URL(callbackUrl);
    return (
      parsed.protocol === 'https:' &&
      CROSS_DOMAIN_ALLOWED_HOSTS.has(parsed.hostname)
    );
  } catch {
    return false;
  }
}

async function fetchCrossDomainCookies(
  callbackUrl: string,
  request: BiliLoginRequest,
  env: NodeJS.ProcessEnv | undefined,
): Promise<LoginCookies> {
  if (!isAllowedCrossDomainUrl(callbackUrl)) {
    return {};
  }
  const response = await request(callbackUrl, {
    headers: BILI_LOGIN_HEADERS,
    timeoutMs: REQUEST_TIMEOUT_MS,
    acceptRedirectStatus: true,
    ...(env ? { env } : {}),
  });
  if (response.status === 412) {
    throw new BiliLoginError(
      BILI_LOGIN_RISK_CONTROL,
      'B 站拒绝了登录请求（HTTP 412），请稍后重试。',
    );
  }
  // A valid ticket answers 302 to www.bilibili.com with the login cookies in
  // its own Set-Cookie headers; do not follow the redirect.
  if (response.status < 200 || response.status >= 400) {
    throw new BiliLoginError(
      'BILI_LOGIN_HTTP_ERROR',
      `B 站登录接口返回 HTTP ${response.status}。`,
    );
  }
  return parseSetCookieHeaders(response.setCookie ?? []);
}

interface PollPayload {
  data?: {
    code?: unknown;
    url?: unknown;
  };
}

export async function pollQrCode(
  qrcodeKey: string,
  deps: { request?: BiliLoginRequest; env?: NodeJS.ProcessEnv } = {},
): Promise<PollResult> {
  const request = deps.request ?? requestJson;
  const response = await request(
    `${BILI_LOGIN_POLL_URL}?qrcode_key=${encodeURIComponent(qrcodeKey)}`,
    {
      headers: BILI_LOGIN_HEADERS,
      timeoutMs: REQUEST_TIMEOUT_MS,
      ...(deps.env ? { env: deps.env } : {}),
    },
  );
  if (response.status === 412) {
    throw new BiliLoginError(
      BILI_LOGIN_RISK_CONTROL,
      'B 站拒绝了登录请求（HTTP 412），请稍后重试。',
    );
  }
  const payload = (response.body ?? null) as PollPayload | null;
  const payloadError = errorFromBilibiliPayload(payload);
  if (payloadError) {
    throw payloadError;
  }
  const data = payload?.data;
  const code = data?.code;
  if (typeof code !== 'number') {
    throw new BiliLoginError(
      'BILI_LOGIN_ERROR',
      'B 站登录接口返回了无法识别的响应。',
    );
  }
  if (code === 0) {
    const callbackUrl = typeof data?.url === 'string' ? data.url : '';
    const urlCookies = parseLoginCookies(callbackUrl);
    const cookies =
      'SESSDATA' in urlCookies
        ? urlCookies
        : await fetchCrossDomainCookies(callbackUrl, request, deps.env);
    return { status: 'succeeded', cookies };
  }
  if (code === 86090) {
    return { status: 'scanned', cookies: null };
  }
  if (code === 86038) {
    return { status: 'expired', cookies: null };
  }
  return { status: 'waiting', cookies: null };
}

export async function writeCookieFile(
  directory: string,
  cookies: LoginCookies,
): Promise<void> {
  if (typeof cookies.SESSDATA !== 'string' || cookies.SESSDATA.length === 0) {
    throw new BiliLoginError(
      'BILI_LOGIN_COOKIE_MISSING',
      '登录结果缺少 SESSDATA，未写入 cookie.json。',
    );
  }
  const filtered: Record<string, string> = {};
  for (const field of COOKIE_FIELDS) {
    const value = cookies[field];
    if (typeof value === 'string' && value.length > 0) {
      filtered[field] = value;
    }
  }
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  await fs.mkdir(directory, { recursive: true });
  const target = path.join(directory, 'cookie.json');
  const temp = `${target}.tmp`;
  await fs.writeFile(temp, JSON.stringify(filtered, null, 2), 'utf8');
  await fs.rename(temp, target);
}

export type { IncomingHttpHeaders };
