import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

const projectDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const resourcesDir = join(projectDir, 'resources');
const rendererAssetsDir = join(projectDir, 'src', 'renderer', 'assets');
const SOURCE_PATH = join(resourcesDir, 'icon-source.png');
const ICO_SIZES = [16, 32, 48, 256];
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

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
    Buffer.from(PNG_SIGNATURE),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function paethPredictor(left, up, upLeft) {
  const estimate = left + up - upLeft;
  const leftDistance = Math.abs(estimate - left);
  const upDistance = Math.abs(estimate - up);
  const upLeftDistance = Math.abs(estimate - upLeft);
  if (leftDistance <= upDistance && leftDistance <= upLeftDistance) {
    return left;
  }
  return upDistance <= upLeftDistance ? up : upLeft;
}

function decodePng(buffer) {
  if (
    buffer.length < 8 ||
    !PNG_SIGNATURE.every((byte, index) => buffer[index] === byte)
  ) {
    throw new Error('Icon source is not a PNG file.');
  }
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const dataChunks = [];
  let offset = 8;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8] ?? 0;
      colorType = data[9] ?? 0;
      interlace = data[12] ?? 0;
    } else if (type === 'IDAT') {
      dataChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  if (
    width <= 0 ||
    height <= 0 ||
    width !== height ||
    bitDepth !== 8 ||
    colorType !== 6 ||
    interlace !== 0
  ) {
    throw new Error(
      'Icon source must be a non-interlaced 8-bit RGBA square PNG.',
    );
  }
  const stride = width * 4;
  const raw = inflateSync(Buffer.concat(dataChunks));
  if (raw.length !== (stride + 1) * height) {
    throw new Error('Icon source PNG has an unexpected data length.');
  }
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)] ?? 0;
    const sourceRow = y * (stride + 1) + 1;
    const targetRow = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const byte = raw[sourceRow + x] ?? 0;
      const left = x >= 4 ? (pixels[targetRow + x - 4] ?? 0) : 0;
      const up = y > 0 ? (pixels[targetRow - stride + x] ?? 0) : 0;
      const upLeft =
        y > 0 && x >= 4 ? (pixels[targetRow - stride + x - 4] ?? 0) : 0;
      let value;
      if (filter === 0) {
        value = byte;
      } else if (filter === 1) {
        value = byte + left;
      } else if (filter === 2) {
        value = byte + up;
      } else if (filter === 3) {
        value = byte + Math.floor((left + up) / 2);
      } else if (filter === 4) {
        value = byte + paethPredictor(left, up, upLeft);
      } else {
        throw new Error(`Unsupported PNG filter type ${filter}.`);
      }
      pixels[targetRow + x] = value & 0xff;
    }
  }
  return { size: width, rgba: pixels };
}

function resampleSquareRgba(source, targetSize) {
  const { size: sourceSize, rgba: sourceRgba } = source;
  const output = Buffer.alloc(targetSize * targetSize * 4);
  const scale = sourceSize / targetSize;
  for (let dy = 0; dy < targetSize; dy += 1) {
    const y0 = dy * scale;
    const y1 = (dy + 1) * scale;
    const syStart = Math.max(0, Math.floor(y0));
    const syEnd = Math.min(sourceSize, Math.ceil(y1));
    for (let dx = 0; dx < targetSize; dx += 1) {
      const x0 = dx * scale;
      const x1 = (dx + 1) * scale;
      const sxStart = Math.max(0, Math.floor(x0));
      const sxEnd = Math.min(sourceSize, Math.ceil(x1));
      let alphaSum = 0;
      let redSum = 0;
      let greenSum = 0;
      let blueSum = 0;
      for (let sy = syStart; sy < syEnd; sy += 1) {
        const weightY = Math.min(y1, sy + 1) - Math.max(y0, sy);
        if (weightY <= 0) continue;
        for (let sx = sxStart; sx < sxEnd; sx += 1) {
          const weightX = Math.min(x1, sx + 1) - Math.max(x0, sx);
          if (weightX <= 0) continue;
          const weight = weightX * weightY;
          const sourceOffset = (sy * sourceSize + sx) * 4;
          const alpha = (sourceRgba[sourceOffset + 3] ?? 0) / 255;
          alphaSum += weight * alpha;
          redSum += weight * alpha * (sourceRgba[sourceOffset] ?? 0);
          greenSum += weight * alpha * (sourceRgba[sourceOffset + 1] ?? 0);
          blueSum += weight * alpha * (sourceRgba[sourceOffset + 2] ?? 0);
        }
      }
      const targetOffset = (dy * targetSize + dx) * 4;
      const alpha = Math.round(Math.min(1, alphaSum) * 255);
      output[targetOffset + 3] = alpha;
      if (alphaSum > 0) {
        output[targetOffset] = Math.round(redSum / alphaSum);
        output[targetOffset + 1] = Math.round(greenSum / alphaSum);
        output[targetOffset + 2] = Math.round(blueSum / alphaSum);
      }
    }
  }
  return output;
}

function renderBmp(size, rgba) {
  const rowSize = Math.ceil((size * 4) / 4) * 4;
  const pixelBytes = Buffer.alloc(rowSize * size);
  for (let y = 0; y < size; y += 1) {
    const targetRow = size - 1 - y;
    for (let x = 0; x < size; x += 1) {
      const src = (y * size + x) * 4;
      const dst = targetRow * rowSize + x * 4;
      pixelBytes[dst] = rgba[src + 2] ?? 0;
      pixelBytes[dst + 1] = rgba[src + 1] ?? 0;
      pixelBytes[dst + 2] = rgba[src] ?? 0;
      pixelBytes[dst + 3] = rgba[src + 3] ?? 0;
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

const source = decodePng(readFileSync(SOURCE_PATH));
mkdirSync(resourcesDir, { recursive: true });
mkdirSync(rendererAssetsDir, { recursive: true });

const png256 = encodePng(256, resampleSquareRgba(source, 256));
writeFileSync(join(resourcesDir, 'icon.png'), png256);
writeFileSync(
  join(rendererAssetsDir, 'logo.png'),
  encodePng(128, resampleSquareRgba(source, 128)),
);

const images = ICO_SIZES.map((size) => ({
  size,
  data:
    size === 256 ? png256 : renderBmp(size, resampleSquareRgba(source, size)),
}));
writeFileSync(join(resourcesDir, 'icon.ico'), buildIco(images));

console.log(
  'Generated resources/icon.ico, resources/icon.png and src/renderer/assets/logo.png',
);
