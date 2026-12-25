import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const vehicleSource = readFileSync(resolve(root, "apps/client/src/assets/vehicleSprites.ts"), "utf8");
const wheelSource = readFileSync(resolve(root, "apps/client/src/assets/wheelGeometry.ts"), "utf8");
const maskSource = readFileSync(resolve(root, "apps/client/src/assets/appearanceMasks.ts"), "utf8");

function objectBody(source, marker) {
  const markerIndex = source.indexOf(marker);
  if (markerIndex < 0) throw new Error("Missing declaration: " + marker);
  const open = source.indexOf("{", markerIndex);
  if (open < 0) throw new Error("Missing object body: " + marker);
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    else if (source[index] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, index);
    }
  }
  throw new Error("Unclosed object: " + marker);
}

function topLevelKeys(source, marker) {
  const body = objectBody(source, marker);
  return [...body.matchAll(/^  "([^"]+)":/gm)].map((match) => match[1]);
}

function assertSameSet(label, expected, actual) {
  const missing = expected.filter((id) => !actual.includes(id));
  const extra = actual.filter((id) => !expected.includes(id));
  if (missing.length || extra.length) {
    throw new Error(label + ": missing=[" + missing.join(", ") + "], extra=[" + extra.join(", ") + "]");
  }
}

const vehicleIds = topLevelKeys(vehicleSource, "export const VEHICLE_SPRITE_ASSETS");
if (vehicleIds.length !== 30 || new Set(vehicleIds).size !== 30) {
  throw new Error("Expected 30 unique vehicle sprites, found " + vehicleIds.length);
}

const fixedWheels = topLevelKeys(wheelSource, "export const WHEEL_GEOMETRY");
const normalizedWheels = topLevelKeys(wheelSource, "const ADDITIONAL_WHEEL_LAYOUTS");
assertSameSet("Wheel geometry coverage", vehicleIds, [...fixedWheels, ...normalizedWheels]);

const tracedMasks = topLevelKeys(maskSource, "export const CAR_MASKS");
const additionalProfiles = topLevelKeys(maskSource, "const ADDITIONAL_MASK_PROFILES");
const additionalMasks = topLevelKeys(maskSource, "const ADDITIONAL_MASK_GEOMETRY");
const additionalPaintHulls = topLevelKeys(maskSource, "const ADDITIONAL_PAINT_HULLS");
assertSameSet("Mask profile coverage", vehicleIds, [...tracedMasks, ...additionalProfiles]);
assertSameSet("Per-vehicle glass/anchor coverage", additionalProfiles, additionalMasks);
const additionalProfileBody = objectBody(maskSource, "const ADDITIONAL_MASK_GEOMETRY");
const profileNumbers = [...additionalProfileBody.matchAll(/(?<![A-Za-z0-9_])(?:0?\.\d+|1(?:\.0+)?)(?![A-Za-z0-9_])/g)]
  .map((match) => Number(match[0]));
if (profileNumbers.some((value) => !Number.isFinite(value) || value < 0 || value > 1)) {
  throw new Error("Glass, keep-out or styling anchor coordinate outside normalized 0..1 range");
}

assertSameSet("Per-vehicle paint hull coverage", additionalProfiles, additionalPaintHulls);
const hullBody = objectBody(maskSource, "const ADDITIONAL_PAINT_HULLS");
const hullRows = [...hullBody.matchAll(/^  "([^"]+)": \\[\\[(.*?)\\]\\],?$/gm)];
assertSameSet("Parsed paint hull coverage", additionalPaintHulls, hullRows.map((match) => match[1]));
const pairPattern = /\\[\\s*(-?(?:\\d+\\.?\\d*|\\.\\d+))\\s*,\\s*(-?(?:\\d+\\.?\\d*|\\.\\d+))\\s*\\]/g;
for (const [, vehicleId, polygonText] of hullRows) {
  const points = [...polygonText.matchAll(pairPattern)].map((match) => [Number(match[1]), Number(match[2])]);
  if (points.length < 6) throw new Error(vehicleId + ": paint hull needs at least six vertices");
  for (const [x, y] of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) {
      throw new Error(vehicleId + ": paint hull coordinate outside normalized 0..1 range: " + x + "," + y);
    }
  }
  let twiceArea = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const following = points[(index + 1) % points.length];
    twiceArea += current[0] * following[1] - following[0] * current[1];
  }
  if (Math.abs(twiceArea) < 0.0001) throw new Error(vehicleId + ": paint hull polygon has zero/negligible area");
}


const imageFiles = new Map(
  [...vehicleSource.matchAll(/^  "([^"]+)": \{[\s\S]*?file: "([^"]+\.png)"/gm)]
    .map((match) => [match[1], match[2]]),
);
if (imageFiles.size !== vehicleIds.length) {
  throw new Error("Expected an asset path for each vehicle; found " + imageFiles.size + "/" + vehicleIds.length);
}

function dimensions(relativePath) {
  const path = resolve(root, "apps/client/public/assets/vehicles/racing", relativePath);
  const bytes = readFileSync(path);
  if (bytes.toString("hex", 0, 8) !== "89504e470d0a1a0a") throw new Error(relativePath + ": invalid PNG signature");
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

const layoutBody = objectBody(wheelSource, "const ADDITIONAL_WHEEL_LAYOUTS");
const layouts = new Map([...layoutBody.matchAll(/^  "([^"]+)": \[([^\]]+)\],?$/gm)]
  .map((match) => [match[1], match[2].split(",").map((part) => Number(part.trim()))]));

const fixedBody = objectBody(wheelSource, "export const WHEEL_GEOMETRY");
const fixed = new Map([...fixedBody.matchAll(/^  "([^"]+)": \{ rear: \{ x: ([\d.]+), y: ([\d.]+) \}, front: \{ x: ([\d.]+), y: ([\d.]+) \}, tyreRadius: ([\d.]+), rimRadius: ([\d.]+) \},?$/gm)]
  .map((match) => [match[1], match.slice(2).map(Number)]));

const errors = [];
for (const id of vehicleIds) {
  const imageSize = dimensions(imageFiles.get(id));
  const width = imageSize.width;
  const height = imageSize.height;
  let rearX, rearY, frontX, frontY, tyreRadius, rimRadius;
  if (fixed.has(id)) {
    [rearX, rearY, frontX, frontY, tyreRadius, rimRadius] = fixed.get(id);
  } else {
    const values = layouts.get(id);
    if (!values || values.length !== 5 || values.some((value) => !Number.isFinite(value))) {
      errors.push(id + ": missing/invalid normalized wheel tuple");
      continue;
    }
    const [rx, fx, y, tyre, rim] = values;
    rearX = rx * width;
    frontX = fx * width;
    rearY = frontY = y * height;
    tyreRadius = tyre * height;
    rimRadius = rim * height;
  }
  const values = [rearX, rearY, frontX, frontY, tyreRadius, rimRadius];
  if (values.some((value) => !Number.isFinite(value))) errors.push(id + ": non-finite wheel geometry");
  if (!(rearX < frontX)) errors.push(id + ": rear axle must be left of front axle");
  if (!(tyreRadius > rimRadius && rimRadius > 0)) errors.push(id + ": invalid tyre/rim radii");
  for (const [label, x, y] of [["rear", rearX, rearY], ["front", frontX, frontY]]) {
    if (x - tyreRadius < 0 || x + tyreRadius > width || y - tyreRadius < 0 || y + tyreRadius > height) {
      errors.push(id + ": " + label + " tyre extends outside " + width + "x" + height + " source image");
    }
  }
}

if (errors.length) {
  console.error(errors.map((error) => "FAIL " + error).join("\n"));
  process.exitCode = 1;
} else {
  console.log("PASS: " + vehicleIds.length + " vehicles have complete wheel/mask profiles, " + hullRows.length + " valid paint hull polygons and per-vehicle glass/anchor calibration. All tyre circles fit their source PNG bounds.");
}
