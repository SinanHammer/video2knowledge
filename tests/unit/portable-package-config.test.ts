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
    expect(packager.extraResource).toEqual(
      expect.arrayContaining([
        'resources/processing-rules',
        'resources/icon.ico',
      ]),
    );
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
});
