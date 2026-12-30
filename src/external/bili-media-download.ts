import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import { pipeline } from 'node:stream/promises';
import type { IncomingMessage } from 'node:http';

const MAX_REDIRECTS = 5;
const REQUEST_INACTIVITY_TIMEOUT_MS = 30_000;
const PROXY_CONNECT_TIMEOUT_MS = 10_000;

const ALLOWED_MEDIA_HOST_SUFFIXES = [
  '.bilivideo.com',
  '.bilivideo.cn',
  '.hdslb.com',
  '.bilibili.com',
  '.mountaintoys.cn',
];

export function isAllowedMediaUrl(candidate: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') {
    return false;
  }
  const hostname = parsed.hostname.toLowerCase();
  return ALLOWED_MEDIA_HOST_SUFFIXES.some(
    (suffix) => hostname === suffix.slice(1) || hostname.endsWith(suffix),
  );
}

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

interface OpenResponse {
  status: number;
  response: IncomingMessage;
  cleanup(): void;
}

export interface MediaDownloadOptions {
  headers: Record<string, string>;
  env?: NodeJS.ProcessEnv;
  proxy?: string;
}

export class BiliMediaDownloader {
  private readonly active = new Set<{ destroy(error?: Error): void }>();

  abortAll(): void {
    for (const request of [...this.active]) {
      try {
        request.destroy(new Error('download aborted'));
      } catch {
        // The request may have already completed.
      }
    }
    this.active.clear();
  }

  async download(
    url: string,
    destination: string,
    options: MediaDownloadOptions,
  ): Promise<void> {
    if (!isAllowedMediaUrl(url)) {
      throw new Error('media URL host is not allowed');
    }
    let currentUrl = url;
    for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
      const opened = await this.open(currentUrl, options);
      if (opened.status >= 300 && opened.status < 400) {
        const location = opened.response.headers.location;
        opened.response.resume();
        opened.cleanup();
        if (typeof location !== 'string' || location.length === 0) {
          throw new Error('media redirect missing location');
        }
        let next: string;
        try {
          next = new URL(location, currentUrl).toString();
        } catch {
          throw new Error('media redirect URL is invalid');
        }
        if (!isAllowedMediaUrl(next)) {
          throw new Error('media redirect host is not allowed');
        }
        currentUrl = next;
        continue;
      }
      if (opened.status !== 200 && opened.status !== 206) {
        opened.response.resume();
        opened.cleanup();
        throw new Error(`media server returned HTTP ${opened.status}`);
      }
      const file = fs.createWriteStream(destination);
      try {
        await pipeline(opened.response, file);
      } finally {
        opened.cleanup();
      }
      return;
    }
    throw new Error('media redirect limit exceeded');
  }

  private open(
    url: string,
    options: MediaDownloadOptions,
  ): Promise<OpenResponse> {
    const env = options.env ?? process.env;
    const target = new URL(url);
    const proxy = options.proxy ? new URL(options.proxy) : proxyUrlFromEnv(env);
    return new Promise((resolve, reject) => {
      const fail = (error: unknown) => reject(error);
      if (proxy) {
        this.connectTunnel(
          proxy,
          target.hostname,
          target.port === '' ? 443 : Number(target.port),
        )
          .then((socket) => {
            this.sendRequest(target, options.headers, socket, resolve, fail);
          })
          .catch(fail);
        return;
      }
      this.sendRequest(target, options.headers, null, resolve, fail);
    });
  }

  private sendRequest(
    target: URL,
    headers: Record<string, string>,
    tunnelSocket: import('node:stream').Duplex | null,
    resolve: (opened: OpenResponse) => void,
    reject: (error: unknown) => void,
  ): void {
    const request = https.request(
      {
        host: target.hostname,
        port: target.port === '' ? 443 : Number(target.port),
        path: `${target.pathname}${target.search}`,
        method: 'GET',
        headers,
        agent: false,
        ...(tunnelSocket
          ? {
              createConnection: () =>
                tls.connect({
                  socket: tunnelSocket,
                  servername: target.hostname,
                }),
            }
          : {}),
      },
      (response) => {
        resolve({
          status: response.statusCode ?? 0,
          response,
          cleanup,
        });
      },
    );
    const cleanup = () => {
      this.active.delete(activeRequest);
      request.destroy();
      if (tunnelSocket) {
        tunnelSocket.destroy();
      }
    };
    const activeRequest = {
      destroy: (error?: Error) => {
        if (error) {
          request.destroy(error);
        } else {
          request.destroy();
        }
        if (tunnelSocket) {
          tunnelSocket.destroy();
        }
      },
    };
    this.active.add(activeRequest);
    request.setTimeout(REQUEST_INACTIVITY_TIMEOUT_MS, () => {
      request.destroy(new Error('media download timed out'));
    });
    request.on('error', (error) => {
      this.active.delete(activeRequest);
      if (tunnelSocket) {
        tunnelSocket.destroy();
      }
      reject(error);
    });
    request.end();
  }

  private connectTunnel(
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
        request.destroy(new Error('HTTPS proxy CONNECT timed out'));
      });
      request.on('connect', (response, socket) => {
        if (response.statusCode !== 200) {
          socket.destroy();
          reject(
            new Error(`HTTPS proxy CONNECT failed: ${response.statusCode}`),
          );
          return;
        }
        resolve(socket);
      });
      request.on('error', reject);
      request.end();
    });
  }
}
