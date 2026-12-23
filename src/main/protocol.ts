import fs from 'node:fs/promises';
import path from 'node:path';
import { protocol } from 'electron';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

export function configureRendererScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'app',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
      },
    },
  ]);
}

export function registerRendererProtocol(rendererRoot: string): void {
  const root = path.resolve(rendererRoot);

  protocol.handle('app', async (request) => {
    let url: URL;
    try {
      const decodedRequestUrl = decodeURIComponent(request.url);
      if (decodedRequestUrl.includes('..')) {
        return new Response('Forbidden', { status: 403 });
      }
      url = new URL(request.url);
    } catch {
      return new Response('Bad Request', { status: 400 });
    }

    if (url.protocol !== 'app:' || url.hostname !== 'video2knowledge') {
      return new Response('Forbidden', { status: 403 });
    }

    let relativePath: string;
    try {
      relativePath = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    } catch {
      return new Response('Bad Request', { status: 400 });
    }

    if (path.isAbsolute(relativePath)) {
      return new Response('Forbidden', { status: 403 });
    }

    const resolved = path.resolve(root, relativePath);
    if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
      return new Response('Forbidden', { status: 403 });
    }

    try {
      const body = await fs.readFile(resolved);
      const extension = path.extname(resolved).toLowerCase();
      return new Response(body, {
        status: 200,
        headers: {
          'Content-Type': MIME_TYPES[extension] ?? 'application/octet-stream',
        },
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  });
}
