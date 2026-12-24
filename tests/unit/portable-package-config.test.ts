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
});
