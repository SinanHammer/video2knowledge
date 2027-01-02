import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function readIconSizes(ico: Buffer): number[] {
  const count = ico.readUInt16LE(4);
  const sizes: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const entryOffset = 6 + i * 16;
    const rawWidth = ico[entryOffset] ?? 0;
    sizes.push(rawWidth === 0 ? 256 : rawWidth);
  }
  return sizes;
}

describe('portable package identity and icons', () => {
  it('exposes the display name video2knowledge · 视频知识速览', async () => {
    const identity = await import('../../src/shared/app-identity.js');
    expect(identity.APP_DISPLAY_NAME).toBe('video2knowledge · 视频知识速览');
  });

  it('ships a multi-size ICO with 16/32/48/256 entries', async () => {
    const iconPath = join(projectRoot, 'resources', 'icon.ico');
    expect(existsSync(iconPath)).toBe(true);
    const ico = readFileSync(iconPath);
    expect([...ico.subarray(0, 4)]).toEqual([0, 0, 1, 0]);
    const sizes = readIconSizes(ico);
    expect(sizes).toEqual(expect.arrayContaining([16, 32, 48, 256]));
  });

  it('ships a 256x256 PNG preview icon', () => {
    const pngPath = join(projectRoot, 'resources', 'icon.png');
    expect(existsSync(pngPath)).toBe(true);
    const png = readFileSync(pngPath);
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(png.readUInt32BE(16)).toBe(256);
    expect(png.readUInt32BE(20)).toBe(256);
  });

  it('ships the logo source image and renderer brand logo', () => {
    const cases: [string, number][] = [
      ['resources/icon-source.png', 512],
      ['src/renderer/assets/logo.png', 128],
    ];
    for (const [relativePath, size] of cases) {
      const pngPath = join(projectRoot, ...relativePath.split('/'));
      expect(existsSync(pngPath), relativePath).toBe(true);
      const png = readFileSync(pngPath);
      expect([...png.subarray(0, 8)], relativePath).toEqual([
        137, 80, 78, 71, 13, 10, 26, 10,
      ]);
      expect(png.readUInt32BE(16), relativePath).toBe(size);
      expect(png.readUInt32BE(20), relativePath).toBe(size);
    }
  });

  it('configures Forge packager icon, product metadata, whitelist ignore and extra resources', async () => {
    const configUrl = new URL('../../forge.config.mjs', import.meta.url).href;
    const imported = (await import(/* @vite-ignore */ configUrl)) as {
      default: {
        packagerConfig: {
          name: string;
          asar: boolean;
          icon: string;
          extraResource: string[];
          win32metadata: Record<string, string>;
          ignore: (file: string) => boolean;
        };
      };
    };
    const packager = (imported.default as typeof imported.default)
      .packagerConfig;
    expect(packager.name).toBe('video2knowledge');
    expect(packager.asar).toBe(true);
    expect(packager.icon).toBe('resources/icon.ico');
    expect(packager.extraResource).toEqual([
      'resources/processing-rules',
      'resources/icon.ico',
      'scripts/asr_caption.py',
      'scripts/setup_models.sh',
      'scripts/setup_funasr.py',
    ]);
    expect(packager.win32metadata.ProductName).toBe(
      'video2knowledge · 视频知识速览',
    );
    expect(packager.win32metadata.FileDescription).toBe(
      'video2knowledge · 视频知识速览',
    );

    const ignored = packager.ignore;
    expect(ignored('/.vite/build/main.cjs')).toBe(false);
    expect(ignored('/package.json')).toBe(false);
    for (const path of [
      '/tests/a.test.ts',
      '/docs/prd.md',
      '/.viberigor/state/x.md',
      '/.agents/x',
      '/tools/x',
      '/scripts/forge.mjs',
      '/scripts/asr_caption.py',
      '/scripts/setup_models.sh',
      '/scripts/setup_funasr.py',
      '/src/main/index.ts',
      '/out/x',
      '/README.md',
      '/start-s5.log',
      '/package-lock.json',
      '/node_modules/x/index.js',
      '/node_modules/.package-lock.json',
    ]) {
      expect(ignored(path), path).toBe(true);
    }
  });

  it('keeps the package manifest free of productName and documents the portable package', () => {
    const pkg = JSON.parse(
      readFileSync(join(projectRoot, 'package.json'), 'utf8'),
    ) as { name: string; productName?: string; version: string };
    expect(pkg.name).toBe('video2knowledge');
    expect(pkg.productName).toBeUndefined();
    const readme = readFileSync(join(projectRoot, 'README.md'), 'utf8');
    expect(readme).toContain('video2knowledge · 视频知识速览');
    expect(readme).toContain('video2knowledge-win32-x64-0.1.3.zip');
    expect(readme).toContain('bili23-downloader');
    expect(readme).not.toContain('立项阶段');
  });

  it('resolves the cached Electron zip directory only for matching versions', async () => {
    const { mkdtempSync, mkdirSync, writeFileSync, rmSync } =
      await import('node:fs');
    const { tmpdir } = await import('node:os');
    const root = mkdtempSync(join(tmpdir(), 'v2k-electron-cache-'));
    try {
      const matching = join(root, 'hash-a');
      const stale = join(root, 'hash-b');
      mkdirSync(matching, { recursive: true });
      mkdirSync(stale, { recursive: true });
      writeFileSync(
        join(matching, 'electron-v45.8.2-win32-x64.zip'),
        'placeholder',
      );
      writeFileSync(join(stale, 'electron-v45.8.1-win32-x64.zip'), 'stale');
      const forgeUrl = new URL('../../scripts/forge.mjs', import.meta.url).href;
      const forge = (await import(/* @vite-ignore */ forgeUrl)) as {
        findElectronZipDir: (options?: {
          cacheRoot?: string;
          version?: string;
          platform?: string;
        }) => string | undefined;
        normalizeUserAgent: (environment: Record<string, string>) => string;
      };
      expect(
        forge.findElectronZipDir({
          cacheRoot: root,
          version: '45.8.2',
          platform: 'win32',
        }),
      ).toBe(matching);
      expect(
        forge.findElectronZipDir({
          cacheRoot: root,
          version: '45.8.9',
          platform: 'win32',
        }),
      ).toBeUndefined();
      expect(
        forge.findElectronZipDir({
          cacheRoot: root,
          version: '45.8.2',
          platform: 'darwin',
        }),
      ).toBeUndefined();
      expect(
        forge.findElectronZipDir({
          cacheRoot: join(root, 'missing'),
          version: '45.8.2',
          platform: 'win32',
        }),
      ).toBeUndefined();

      // A malformed inherited user agent must not make Forge exit before packaging.
      expect(
        forge.normalizeUserAgent({ npm_config_user_agent: 'npm/undefined' }),
      ).toMatch(/^npm\/10\.9\.9 node\//);
      expect(forge.normalizeUserAgent({})).toMatch(/^npm\/10\.9\.9 node\//);
      expect(
        forge.normalizeUserAgent({
          npm_config_user_agent: 'npm/10.9.9 node/22',
        }),
      ).toBe('npm/10.9.9 node/22');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('declares no runtime dependencies so excluding node_modules stays safe', () => {
    const pkg = JSON.parse(
      readFileSync(join(projectRoot, 'package.json'), 'utf8'),
    ) as { dependencies?: Record<string, string> };
    expect(Object.keys(pkg.dependencies ?? {})).toEqual([]);
  });
});
