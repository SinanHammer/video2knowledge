import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const resourcesDir = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'resources',
);

const SIZES = [16, 32, 48, 256];
const BACKGROUND = [37, 99, 235, 255];
const FOREGROUND = [255, 255, 255, 255];

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(size, rgba) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * size * 4, (y + 1) * size * 4);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function isForeground(x, y, size) {
  const left = size * 0.3;
  const right = size * 0.72;
  const top = size * 0.24;
  const bottom = size * 0.76;
  const centerY = size / 2;
  const progress = (x - left) / (right - left);
  if (progress < 0 || progress > 1) return false;
  const halfHeight = ((right - x) / (right - left)) * ((bottom - top) / 2);
  return Math.abs(y - centerY) <= halfHeight;
}

function render(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const corner = Math.max(2, Math.floor(size * 0.18));
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = Math.min(x + 0.5, size - x - 0.5);
      const dy = Math.min(y + 0.5, size - y - 0.5);
      const inside =
        dx >= corner || dy >= corner
          ? true
          : (dx - corner) ** 2 + (dy - corner) ** 2 <= corner ** 2;
      const color = isForeground(x + 0.5, y + 0.5, size)
        ? FOREGROUND
        : BACKGROUND;
      const offset = (y * size + x) * 4;
      rgba[offset] = color[0];
      rgba[offset + 1] = color[1];
      rgba[offset + 2] = color[2];
      rgba[offset + 3] = inside ? color[3] : 0;
    }
  }
  return rgba;
}

function renderBmp(size) {
  const rgba = render(size);
  const rowSize = Math.ceil((size * 4) / 4) * 4;
  const pixelBytes = Buffer.alloc(rowSize * size);
  for (let y = 0; y < size; y += 1) {
    const targetRow = size - 1 - y;
    for (let x = 0; x < size; x += 1) {
      const src = (y * size + x) * 4;
      const dst = targetRow * rowSize + x * 4;
      pixelBytes[dst] = rgba[src + 2];
      pixelBytes[dst + 1] = rgba[src + 1];
      pixelBytes[dst + 2] = rgba[src];
      pixelBytes[dst + 3] = rgba[src + 3];
    }
  }
  const maskRowSize = Math.ceil(size / 32) * 4;
  const mask = Buffer.alloc(maskRowSize * size);
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  header.writeUInt32LE(0, 16);
  header.writeUInt32LE(pixelBytes.length + mask.length, 20);
  return Buffer.concat([header, pixelBytes, mask]);
}

function buildIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + images.length * 16;
  const directory = [];
  for (const { size, data } of images) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    directory.push(entry);
    offset += data.length;
  }
  return Buffer.concat([header, ...directory, ...images.map((i) => i.data)]);
}

mkdirSync(resourcesDir, { recursive: true });

const png256 = encodePng(256, render(256));
writeFileSync(join(resourcesDir, 'icon.png'), png256);

const images = SIZES.map((size) => ({
  size,
  data: size === 256 ? png256 : renderBmp(size),
}));
writeFileSync(join(resourcesDir, 'icon.ico'), buildIco(images));

console.log('Generated resources/icon.ico and resources/icon.png');
