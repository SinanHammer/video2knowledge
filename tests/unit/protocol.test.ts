import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const protocolMock = vi.hoisted(() => ({
  handle: vi.fn(),
  registerSchemesAsPrivileged: vi.fn(),
}));

vi.mock('electron', () => ({ protocol: protocolMock }));

describe('packaged renderer protocol', () => {
  let root: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    root = await mkdtemp(path.join(tmpdir(), 'video2knowledge-protocol-'));
    await mkdir(path.join(root, 'src', 'renderer'), { recursive: true });
    await writeFile(
      path.join(root, 'src', 'renderer', 'index.html'),
      '<html>ok</html>',
      'utf8',
    );
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('serves renderer files from the configured root and rejects traversal', async () => {
    const { configureRendererScheme, registerRendererProtocol } =
      await import('../../src/main/protocol.js');

    configureRendererScheme();
    expect(protocolMock.registerSchemesAsPrivileged).toHaveBeenCalledWith([
      expect.objectContaining({ scheme: 'app' }),
    ]);

    registerRendererProtocol(root);
    const handler = protocolMock.handle.mock.calls[0]?.[1] as (
      request: Request,
    ) => Promise<Response>;
    expect(protocolMock.handle.mock.calls[0]?.[0]).toBe('app');

    const ok = await handler(
      new Request('app://video2knowledge/src/renderer/index.html'),
    );
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe('<html>ok</html>');
    expect(ok.headers.get('content-type')).toContain('text/html');

    const traversal = await handler({
      url: 'app://video2knowledge/%2e%2e/%2e%2e/settings.json',
    } as unknown as Request);
    expect(traversal.status).toBe(403);

    const wrongHost = await handler(
      new Request('app://evil.example/src/renderer/index.html'),
    );
    expect(wrongHost.status).toBe(403);
  });
});
