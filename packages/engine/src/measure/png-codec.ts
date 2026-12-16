import fs from "node:fs";
import zlib from "node:zlib";

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export interface DecodedPng {
  width: number;
  height: number;
  rgba: Uint8Array;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Decode a non-interlaced PNG file (or Buffer) into an 8-bit RGBA `Uint8Array`.
 * Supports grayscale (0), RGB (2), indexed palette (3), grayscale+alpha (4), and RGBA (6),
 * for both 8-bit and 16-bit depth, using only Node's built-in `node:zlib`.
 */
export function decodePng(input: string | Buffer): DecodedPng {
  const data = typeof input === "string" ? fs.readFileSync(input) : input;
  if (data.length < 33 || !data.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error("Invalid PNG signature.");
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette: Buffer | null = null;
  let trns: Buffer | null = null;
  const idatChunks: Buffer[] = [];

  let offset = 8;
  while (offset + 12 <= data.length) {
    const length = data.readUInt32BE(offset);
    const type = data.subarray(offset + 4, offset + 8).toString("ascii");
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + length;
    if (chunkEnd + 4 > data.length) {
      throw new Error(`Truncated PNG chunk "${type}".`);
    }
    const chunkData = data.subarray(chunkStart, chunkEnd);

    if (type === "IHDR") {
      if (length < 13) throw new Error("Invalid PNG IHDR chunk length.");
      width = chunkData.readUInt32BE(0);
      height = chunkData.readUInt32BE(4);
      bitDepth = chunkData[8];
      colorType = chunkData[9];
      const compression = chunkData[10];
      const filter = chunkData[11];
      interlace = chunkData[12];
      if (compression !== 0 || filter !== 0) {
        throw new Error(`Unsupported PNG compression/filter (${compression}/${filter}).`);
      }
      if (interlace !== 0) {
        throw new Error("Interlaced (Adam7) PNGs are not supported.");
      }
    } else if (type === "PLTE") {
      palette = Buffer.from(chunkData);
    } else if (type === "tRNS") {
      trns = Buffer.from(chunkData);
    } else if (type === "IDAT") {
      idatChunks.push(chunkData);
    } else if (type === "IEND") {
      break;
    }

    offset = chunkEnd + 4;
  }

  if (width <= 0 || height <= 0 || idatChunks.length === 0) {
    throw new Error("PNG is missing IHDR dimensions or IDAT payload.");
  }
  if (bitDepth !== 8 && bitDepth !== 16) {
    throw new Error(`Unsupported PNG bit depth: ${bitDepth}`);
  }

  const channelsByType: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const channels = channelsByType[colorType];
  if (!channels) {
    throw new Error(`Unsupported PNG color type: ${colorType}`);
  }
  if (colorType === 3 && !palette) {
    throw new Error("Indexed PNG is missing PLTE chunk.");
  }

  const bytesPerSample = bitDepth === 16 ? 2 : 1;
  const bpp = channels * bytesPerSample;
  const stride = width * bpp;
  const inflated = zlib.inflateSync(Buffer.concat(idatChunks));
  if (inflated.length < height * (stride + 1)) {
    throw new Error(
      `PNG inflated buffer too small (${inflated.length} < ${height * (stride + 1)}).`,
    );
  }

  const recon = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const srcRow = y * (stride + 1);
    const filterType = inflated[srcRow];
    const dstRow = y * stride;
    const prevRow = (y - 1) * stride;

    for (let x = 0; x < stride; x++) {
      const raw = inflated[srcRow + 1 + x];
      const a = x >= bpp ? recon[dstRow + x - bpp] : 0;
      const b = y > 0 ? recon[prevRow + x] : 0;
      const c = x >= bpp && y > 0 ? recon[prevRow + x - bpp] : 0;

      let val: number;
      if (filterType === 0) val = raw;
      else if (filterType === 1) val = (raw + a) & 0xff;
      else if (filterType === 2) val = (raw + b) & 0xff;
      else if (filterType === 3) val = (raw + ((a + b) >>> 1)) & 0xff;
      else if (filterType === 4) val = (raw + paethPredictor(a, b, c)) & 0xff;
      else throw new Error(`Unsupported PNG scanline filter type: ${filterType}`);

      recon[dstRow + x] = val;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  const pixelCount = width * height;
  for (let i = 0; i < pixelCount; i++) {
    const src = i * bpp;
    const dst = i * 4;
    if (colorType === 6) {
      rgba[dst] = recon[src];
      rgba[dst + 1] = recon[src + bytesPerSample];
      rgba[dst + 2] = recon[src + 2 * bytesPerSample];
      rgba[dst + 3] = recon[src + 3 * bytesPerSample];
    } else if (colorType === 2) {
      rgba[dst] = recon[src];
      rgba[dst + 1] = recon[src + bytesPerSample];
      rgba[dst + 2] = recon[src + 2 * bytesPerSample];
      rgba[dst + 3] = 255;
    } else if (colorType === 0) {
      const v = recon[src];
      rgba[dst] = v;
      rgba[dst + 1] = v;
      rgba[dst + 2] = v;
      rgba[dst + 3] = 255;
    } else if (colorType === 4) {
      const v = recon[src];
      rgba[dst] = v;
      rgba[dst + 1] = v;
      rgba[dst + 2] = v;
      rgba[dst + 3] = recon[src + bytesPerSample];
    } else if (colorType === 3 && palette) {
      const idx = recon[src];
      const pOff = idx * 3;
      rgba[dst] = pOff + 2 < palette.length ? palette[pOff] : 0;
      rgba[dst + 1] = pOff + 2 < palette.length ? palette[pOff + 1] : 0;
      rgba[dst + 2] = pOff + 2 < palette.length ? palette[pOff + 2] : 0;
      rgba[dst + 3] = trns && idx < trns.length ? trns[idx] : 255;
    }
  }

  return { width, height, rgba };
}

function makeChunk(type: string, payload: Buffer): Buffer {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(payload.length, 0);
  const crcInput = Buffer.concat([typeBuf, payload]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, payload, crcBuf]);
}

/**
 * Encode an 8-bit RGBA `Uint8Array` into a valid PNG `Buffer` using pure Node `node:zlib`.
 */
export function encodeRgbaPng(rgba: Uint8Array, width: number, height: number): Buffer {
  if (width <= 0 || height <= 0) {
    throw new Error(`Invalid PNG encode dimensions: ${width}x${height}`);
  }
  const expected = width * height * 4;
  if (rgba.length < expected) {
    throw new Error(`RGBA buffer too short (${rgba.length} < ${expected}).`);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // Deflate
  ihdr[11] = 0; // Adaptive filtering
  ihdr[12] = 0; // No interlace

  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const dst = y * (stride + 1);
    raw[dst] = 0; // Filter type 0 (None)
    const srcStart = y * stride;
    raw.set(rgba.subarray(srcStart, srcStart + stride), dst + 1);
  }

  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    PNG_SIGNATURE,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * Convert an RGBA buffer into an 8-bit BT.601 luma grayscale `Buffer` (`width * height` bytes).
 */
export function rgbaToGrayBuffer(rgba: Uint8Array, width: number, height: number): Buffer {
  const count = width * height;
  const gray = Buffer.allocUnsafe(count);
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    gray[i] = Math.round(0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2]);
  }
  return gray;
}
