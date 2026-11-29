#!/usr/bin/env node
/*
 * Dependency-free PNG icon generator.
 * Draws a rounded blue tile with a white globe and a red "blocked" slash,
 * supersamples it, and writes 16/32/48/128 px PNGs.
 *
 * Run: node scripts/make-icons.js
 */
"use strict";

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const OUT_DIR = path.join(__dirname, "..", "icons");
const SIZES = [16, 32, 48, 128];
const SS = 4;

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }

  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

function insideRoundedRect(x, y, left, top, right, bottom, radius) {
  if (x < left || x > right || y < top || y > bottom) return false;
  const nearestX = Math.max(left + radius, Math.min(x, right - radius));
  const nearestY = Math.max(top + radius, Math.min(y, bottom - radius));
  const dx = x - nearestX;
  const dy = y - nearestY;
  return dx * dx + dy * dy <= radius * radius;
}

function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0
    ? 0
    : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSquared));
  const x = x1 + t * dx;
  const y = y1 + t * dy;
  return Math.hypot(px - x, py - y);
}

function drawMaster(size) {
  const width = size * SS;
  const height = size * SS;
  const data = Buffer.alloc(width * height * 4);

  const set = (x, y, r, g, b, a = 255) => {
    const index = (y * width + x) * 4;
    data[index] = r;
    data[index + 1] = g;
    data[index + 2] = b;
    data[index + 3] = a;
  };

  const blue = [29, 155, 240];
  const navy = [15, 20, 25];
  const red = [244, 33, 46];
  const white = [255, 255, 255];

  const tileLeft = width * 0.015;
  const tileTop = height * 0.015;
  const tileRight = width * 0.985;
  const tileBottom = height * 0.985;
  const tileRadius = width * 0.22;

  const cx = width * 0.5;
  const cy = height * 0.47;
  const radius = width * 0.31;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (insideRoundedRect(x, y, tileLeft, tileTop, tileRight, tileBottom, tileRadius)) {
        set(x, y, blue[0], blue[1], blue[2], 255);
      }
    }
  }

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      const distance = Math.hypot(dx, dy);

      if (distance <= radius) {
        set(x, y, white[0], white[1], white[2], 255);
      }

      if (distance < radius - width * 0.008) {
        const thin = width * 0.008;

        // Equator and two latitude lines.
        for (const offset of [-radius * 0.42, 0, radius * 0.42]) {
          if (Math.abs(dy - offset) <= thin) {
            set(x, y, blue[0], blue[1], blue[2], 255);
          }
        }

        // Central meridian and two elliptical meridians.
        if (Math.abs(dx) <= thin) {
          set(x, y, blue[0], blue[1], blue[2], 255);
        }
        for (const rx of [radius * 0.36, radius * 0.72]) {
          const value = (dx * dx) / (rx * rx) + (dy * dy) / (radius * radius);
          if (Math.abs(value - 1) * rx <= width * 0.011) {
            set(x, y, blue[0], blue[1], blue[2], 255);
          }
        }
      }
    }
  }

  // A red "no" slash with a navy gap so it reads at 16 px.
  const x1 = width * 0.76;
  const y1 = height * 0.24;
  const x2 = width * 0.24;
  const y2 = height * 0.76;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!insideRoundedRect(x, y, tileLeft, tileTop, tileRight, tileBottom, tileRadius)) continue;
      const distance = distanceToSegment(x, y, x1, y1, x2, y2);
      if (distance <= width * 0.065) {
        set(x, y, navy[0], navy[1], navy[2], 255);
      }
      if (distance <= width * 0.038) {
        set(x, y, red[0], red[1], red[2], 255);
      }
    }
  }

  return { width, height, data };
}

function downsample(master, size) {
  const out = Buffer.alloc(size * size * 4);
  const { width, data } = master;
  const block = SS;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let by = 0; by < block; by += 1) {
        for (let bx = 0; bx < block; bx += 1) {
          const index = ((y * block + by) * width + (x * block + bx)) * 4;
          const alpha = data[index + 3] / 255;
          r += data[index] * alpha;
          g += data[index + 1] * alpha;
          b += data[index + 2] * alpha;
          a += alpha;
        }
      }
      const index = (y * size + x) * 4;
      if (a === 0) {
        out[index] = 0;
        out[index + 1] = 0;
        out[index + 2] = 0;
        out[index + 3] = 0;
      } else {
        out[index] = Math.round(r / a);
        out[index + 1] = Math.round(g / a);
        out[index + 2] = Math.round(b / a);
        out[index + 3] = Math.round((a / (block * block)) * 255);
      }
    }
  }

  return out;
}

fs.mkdirSync(OUT_DIR, { recursive: true });

for (const size of SIZES) {
  const master = drawMaster(size);
  const rgba = downsample(master, size);
  const png = encodePng(size, size, rgba);
  const file = path.join(OUT_DIR, `icon${size}.png`);
  fs.writeFileSync(file, png);
  console.log(`wrote ${path.relative(process.cwd(), file)} (${png.length} bytes)`);
}
