import {
  requestJson,
  type BiliLoginHttpResponse,
  type BiliLoginRequestOptions,
} from './bili-login-client.js';

export const BILI_NAV_URL = 'https://api.bilibili.com/x/web-interface/nav';

const BILI_NAV_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Referer: 'https://www.bilibili.com/',
  Accept: 'application/json',
};

const NAV_TIMEOUT_MS = 10_000;

export interface WbiKeys {
  imgKey: string;
  subKey: string;
}

type WbiRequest = (
  url: string,
  options: BiliLoginRequestOptions,
) => Promise<BiliLoginHttpResponse>;

export async function fetchWbiKeys(
  deps: { request?: WbiRequest; env?: NodeJS.ProcessEnv } = {},
): Promise<WbiKeys | null> {
  const request = deps.request ?? requestJson;
  const response = await request(BILI_NAV_URL, {
    headers: BILI_NAV_HEADERS,
    timeoutMs: NAV_TIMEOUT_MS,
    skipBilibiliCodeCheck: true,
    ...(deps.env ? { env: deps.env } : {}),
  });
  return parseWbiKeys(response.body);
}

export function parseWbiKeys(payload: unknown): WbiKeys | null {
  if (!isRecord(payload)) {
    return null;
  }
  const data = payload.data;
  if (!isRecord(data)) {
    return null;
  }
  const wbi = data.wbi_img;
  if (!isRecord(wbi)) {
    return null;
  }
  const imgKey = keyFromUrl(wbi.img_url);
  const subKey = keyFromUrl(wbi.sub_url);
  if (imgKey === null || subKey === null) {
    return null;
  }
  return { imgKey, subKey };
}

function keyFromUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0) {
    return null;
  }
  const normalized = value.startsWith('//') ? `https:${value}` : value;
  let fileName: string;
  try {
    const pathname = new URL(normalized).pathname;
    fileName = pathname.slice(pathname.lastIndexOf('/') + 1);
  } catch {
    const withoutQuery = normalized.split(/[?#]/, 1)[0] ?? '';
    fileName = withoutQuery.slice(withoutQuery.lastIndexOf('/') + 1);
  }
  const dot = fileName.indexOf('.');
  const stem = dot >= 0 ? fileName.slice(0, dot) : fileName;
  return stem.length > 0 ? stem : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
