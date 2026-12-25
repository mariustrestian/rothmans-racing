import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { resolve } from "node:path";

const root = process.cwd();
const registryPath = resolve(root, "apps/client/src/assets/vehicleSprites.ts");
const registry = readFileSync(registryPath, "utf8");
const files = [...registry.matchAll(/file:\s*"([^"]+\.png)"/g)].map((match) => match[1]);
if (files.length === 0) throw new Error("No vehicle PNG paths found in vehicleSprites.ts");

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function inspectPng(path) {
  const bytes = readFileSync(path);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!bytes.subarray(0, 8).equals(signature)) throw new Error(`${path}: invalid PNG signature`);

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat = [];
  for (let offset = 8; offset < bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString("ascii", offset + 4, offset + 8);
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    offset += 12 + length;
  }

  if (bitDepth !== 8 || colorType !== 6) {
    return { width, height, bitDepth, colorType, supported: false };
  }

  const bpp = 4;
  const stride = width * bpp;
  const raw = inflateSync(Buffer.concat(idat));
  const pixels = Buffer.alloc(stride * height);
  let sourceOffset = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[sourceOffset++];
    const rowOffset = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const value = raw[sourceOffset++];
      const left = x >= bpp ? pixels[rowOffset + x - bpp] : 0;
      const up = y > 0 ? pixels[rowOffset - stride + x] : 0;
      const upperLeft = y > 0 && x >= bpp ? pixels[rowOffset - stride + x - bpp] : 0;
      let predictor = 0;
      if (filter === 1) predictor = left;
      else if (filter === 2) predictor = up;
      else if (filter === 3) predictor = Math.floor((left + up) / 2);
      else if (filter === 4) predictor = paeth(left, up, upperLeft);
      else if (filter !== 0) throw new Error(`${path}: unsupported PNG filter ${filter}`);
      pixels[rowOffset + x] = (value + predictor) & 255;
    }
  }

  let transparent = 0;
  let translucent = 0;
  let opaque = 0;
  let soft = 0;
  let medium = 0;
  let hardEdge = 0;
  let solidMinX = width;
  let solidMinY = height;
  let solidMaxX = -1;
  let solidMaxY = -1;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = pixels[(y * width + x) * 4 + 3];
      if (alpha === 0) transparent += 1;
      else {
        if (alpha < 255) translucent += 1;
        else opaque += 1;
        if (alpha < 64) soft += 1;
        else if (alpha < 192) medium += 1;
        else if (alpha < 255) hardEdge += 1;
        if (alpha >= 250) {
          solidMinX = Math.min(solidMinX, x);
          solidMinY = Math.min(solidMinY, y);
          solidMaxX = Math.max(solidMaxX, x);
          solidMaxY = Math.max(solidMaxY, y);
        }
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
  }
  const total = width * height;
  return {
    width, height, bitDepth, colorType, supported: true,
    transparentPct: +(transparent / total * 100).toFixed(2),
    translucentPct: +(translucent / total * 100).toFixed(2),
    opaquePct: +(opaque / total * 100).toFixed(2),
    softAlphaPct: +(soft / total * 100).toFixed(2),
    mediumAlphaPct: +(medium / total * 100).toFixed(2),
    hardEdgePct: +(hardEdge / total * 100).toFixed(2),
    alphaBounds: maxX < 0 ? null : [minX, minY, maxX, maxY],
    nearOpaqueBounds: solidMaxX < 0 ? null : [solidMinX, solidMinY, solidMaxX, solidMaxY],
    fullFrameOpaque: transparent === 0 && translucent === 0,
  };
}

let failed = false;
for (const file of files) {
  const path = resolve(root, "apps/client/public/assets/vehicles/racing", file);
  const result = inspectPng(path);
  if (!result.supported) {
    failed = true;
    console.log(`UNSUPPORTED ${file}: ${result.width}x${result.height}, bitDepth=${result.bitDepth}, colorType=${result.colorType}`);
    continue;
  }
  const status = result.fullFrameOpaque ? "OPAQUE_FRAME" : result.transparentPct > 0 ? "HAS_TRANSPARENCY" : "NO_FULLY_TRANSPARENT_PIXELS";
  if (result.fullFrameOpaque) failed = true;
  console.log(`${status.padEnd(24)} ${file.padEnd(42)} ${result.width}x${result.height} transparent=${result.transparentPct}% translucent=${result.translucentPct}% alpha[1-63/64-191/192-254]=${result.softAlphaPct}/${result.mediumAlphaPct}/${result.hardEdgePct}% solidBounds=${result.nearOpaqueBounds?.join(",") ?? "none"} alphaBounds=${result.alphaBounds?.join(",") ?? "none"}`);
}
console.log(`\\nAudited ${files.length} vehicle sprites. ${failed ? "Review failed/unsupported assets before calibration." : "All assets contain transparency and passed the PNG format/alpha check."}`);
if (failed) process.exitCode = 1;
