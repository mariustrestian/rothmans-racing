import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { transformSync } from "esbuild";

const root = process.cwd();
const assets = resolve(root, "apps/client/src/assets");
const source = readFileSync(resolve(assets, "appearanceCalibration.ts"), "utf8");
const { code } = transformSync(source, { loader: "ts", format: "esm" });
const { CALIBRATION } = await import("data:text/javascript," + encodeURIComponent(code));
const appearanceSource = readFileSync(resolve(root, "packages/shared/src/career/appearance.ts"), "utf8");
const { code: appearanceCode } = transformSync(appearanceSource, { loader: "ts", format: "esm" });
const { LOOK_SLOTS } = await import("data:text/javascript," + encodeURIComponent(appearanceCode));
const paintCarSource = readFileSync(resolve(root, "apps/client/src/race/paintCar.ts"), "utf8");
const raceVisualSource = readFileSync(resolve(root, "apps/client/src/race/carVisual.ts"), "utf8");
const garageSceneSource = readFileSync(resolve(root, "apps/client/src/scenes/GarageScene.ts"), "utf8");
const appearanceSceneSource = readFileSync(resolve(root, "apps/client/src/scenes/AppearanceScene.ts"), "utf8");
if (!paintCarSource.includes("function drawMaskShapes") ||
    !paintCarSource.includes("context.stroke()") || !paintCarSource.includes("context.arc(")) {
  throw new Error("appearance renderer must support polygon, line and point mask shapes");
}

const spriteSource = readFileSync(resolve(assets, "vehicleSprites.ts"), "utf8");
const spriteEntries = [...spriteSource.matchAll(/^  "([^"]+)": \{[\s\S]*?key: "([^"]+)",\s*file: "([^"]+\.png)"/gm)];
const sprites = new Map(spriteEntries.map((match) => [match[1], match[3]]));
const spriteTextureKeys = new Map(spriteEntries.map((match) => [match[1], match[2]]));
const vehicleInfoSource = readFileSync(resolve(assets, "vehicleInfo.ts"), "utf8");
const vehicleInfoIds = new Set([...vehicleInfoSource.matchAll(/^  "([^"]+)": \{/gm)].map((match) => match[1]));
const catalogSources = [
  readFileSync(resolve(root, "packages/shared/src/vehicle/vehicleCatalog.ts"), "utf8"),
  readFileSync(resolve(root, "packages/shared/src/vehicle/additionalVehicleCatalog.ts"), "utf8"),
];
const catalogIdEntries = catalogSources.flatMap((text) =>
  [...text.matchAll(/^    id: "([^"]+)"/gm)].map((match) => match[1]));
const catalogIds = new Set(catalogIdEntries);

function dimensions(file) {
  const bytes = readFileSync(resolve(root, "apps/client/public/assets/vehicles/racing", file));
  if (bytes.toString("hex", 0, 8) !== "89504e470d0a1a0a") throw new Error(file + ": invalid PNG signature");
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (width <= 0 || height <= 0) throw new Error(file + ": invalid PNG dimensions " + width + "x" + height);
  return [width, height];
}

const errors = [];
// The same cosmetic renderer must be used by both menu previews and live race cars.
// Fail early if a future refactor bypasses styling or removes runtime calibration guards.
if (!garageSceneSource.includes("carImage(")) errors.push("garage must render vehicles through carImage");
if (!appearanceSceneSource.includes("carImage(")) errors.push("appearance preview must render vehicles through carImage");
for (const [label, token] of [
  ["race renderer", "dressCar("],
  ["race renderer", "getWheelGeometry("],
  ["race renderer", "getCarMask(vehicleId)"],
  ["race renderer", "Racing sprite texture was not preloaded"],
  ["race renderer", "Missing appearance mask calibration"],
]) {
  if (!raceVisualSource.includes(token)) errors.push(label + " is missing required appearance integration: " + token);
}
const vehicleInfoEntries = [...vehicleInfoSource.matchAll(/^  "([^"]+)": \{([\s\S]*?)(?=^  "[^"]+": \{|^};)/gm)];
for (const [, vehicleId, body] of vehicleInfoEntries) {
  const factory = body.match(/factory:\s*"([^"]+)"/)?.[1] ?? "";
  if (!factory.includes("л.с.") || !factory.includes("Н·м") || factory.includes("hp")) {
    errors.push(vehicleId + ": factory power/torque label must use Russian units");
  }
}
for (const { slot, options } of LOOK_SLOTS) {
  for (const option of options) {
    if (option.id === "stock" || (["paint", "rimColor", "decalColor", "neon"].includes(slot) && option.color)) continue;
    const quotedOption = paintCarSource.includes('"'+option.id+'"') || paintCarSource.includes("'"+option.id+"'");
    const objectKey = new RegExp("\\b" + option.id + "\\s*:").test(paintCarSource);
    if (!quotedOption && !objectKey) {
      errors.push("look option has no renderer implementation: " + slot + ":" + option.id);
    }
  }
}
const calibrationIds = new Set(Object.keys(CALIBRATION));
const spriteFiles = new Map();
const spriteKeys = new Map();

if (sprites.size !== spriteEntries.length) errors.push("duplicate vehicle ID in sprite registry");
if (catalogIds.size !== catalogIdEntries.length) errors.push("duplicate vehicle ID in physical catalog");
if (vehicleInfoIds.size !== [...vehicleInfoSource.matchAll(/^  "([^"]+)": \{/gm)].length) {
  errors.push("duplicate vehicle ID in presentation registry");
}
if (spriteTextureKeys.size !== spriteEntries.length) errors.push("duplicate vehicle ID in Phaser texture registry");

for (const id of catalogIds) {
  if (!sprites.has(id)) errors.push(id + ": vehicle catalog entry without sprite");
  if (!vehicleInfoIds.has(id)) errors.push(id + ": vehicle catalog entry without presentation data");
  if (!calibrationIds.has(id)) errors.push(id + ": vehicle catalog entry without appearance calibration");
}
for (const id of sprites.keys()) {
  if (!catalogIds.has(id)) errors.push(id + ": sprite without vehicle catalog entry");
  if (!vehicleInfoIds.has(id)) errors.push(id + ": sprite without presentation data");
}
for (const id of vehicleInfoIds) {
  if (!catalogIds.has(id)) errors.push(id + ": presentation data without vehicle catalog entry");
}
for (const id of calibrationIds) {
  if (!sprites.has(id)) errors.push(id + ": calibration without sprite");
  if (!catalogIds.has(id)) errors.push(id + ": calibration without vehicle catalog entry");
}

for (const [id, file] of sprites) {
  if (spriteFiles.has(file)) errors.push(id + ": duplicate sprite file also used by " + spriteFiles.get(file));
  else spriteFiles.set(file, id);
  const assetKey = spriteTextureKeys.get(id);
  if (!assetKey) errors.push(id + ": missing Phaser texture key");
  else if (spriteKeys.has(assetKey)) errors.push(id + ": duplicate Phaser texture key also used by " + spriteKeys.get(assetKey));
  else spriteKeys.set(assetKey, id);

  const car = CALIBRATION[id];
  if (!car) { errors.push(id + ": not calibrated"); continue; }

  let width;
  let height;
  try {
    [width, height] = dimensions(file);
  } catch (error) {
    errors.push(id + ": " + error.message);
    continue;
  }

  const inside = (point) => Array.isArray(point) && point.length === 2 &&
    Number.isFinite(point[0]) && Number.isFinite(point[1]) &&
    point[0] >= 0 && point[0] <= width && point[1] >= 0 && point[1] <= height;
  const { rear, front, tyre, rim } = car.wheels ?? {};
  if (!Array.isArray(rear) || !Array.isArray(front) || !rear.every(Number.isFinite) || !front.every(Number.isFinite)) {
    errors.push(id + ": invalid wheel axle coordinates");
  } else if (!(rear[0] < front[0])) {
    errors.push(id + ": rear axle must be left of front axle");
  }
  if (!(Number.isFinite(tyre) && Number.isFinite(rim) && tyre > rim && rim > 0)) {
    errors.push(id + ": invalid tyre/rim radii");
  } else if (Array.isArray(rear) && Array.isArray(front)) {
    for (const [name, center] of [["rear", rear], ["front", front]]) {
      if (center.length !== 2 || !center.every(Number.isFinite)) {
        errors.push(id + ": invalid " + name + " wheel center");
      } else if (center[0] - tyre < 0 || center[0] + tyre > width ||
                 center[1] - tyre < 0 || center[1] + tyre > height) {
        errors.push(id + ": " + name + " tyre outside image");
      }
    }
  }

  if (!Array.isArray(car.windows) || !car.windows.length || !Array.isArray(car.keep) || !car.keep.length) {
    errors.push(id + ": missing glass or keep polygons");
  } else {
    for (const [kind, polygons] of [["windows", car.windows], ["keep", car.keep]]) {
      polygons.forEach((polygon, polygonIndex) => {
        const label = id + ": " + kind + "[" + polygonIndex + "]";
        if (!Array.isArray(polygon) || polygon.length < 1 || !polygon.every(inside)) {
          errors.push(label + ": shape has invalid points or lies outside the PNG");
          return;
        }
        const samePoint = (a, b) => Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7;
        if (polygon.length === 1) return;
        if (polygon.length === 2) {
          if (samePoint(polygon[0], polygon[1])) errors.push(label + ": zero-length line segment");
          return;
        }
        for (let i = 0; i < polygon.length; i++) {
          if (samePoint(polygon[i], polygon[(i + 1) % polygon.length])) {
            errors.push(label + ": consecutive duplicate points at edge " + i);
          }
        }

        let twiceArea = 0;
        for (let i = 0; i < polygon.length; i++) {
          const a = polygon[i];
          const b = polygon[(i + 1) % polygon.length];
          twiceArea += a[0] * b[1] - b[0] * a[1];
        }
        if (Math.abs(twiceArea) < 1e-4) errors.push(label + ": polygon has zero or near-zero area");

        const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        const onSegment = (a, b, p) =>
          Math.abs(cross(a, b, p)) < 1e-7 &&
          p[0] >= Math.min(a[0], b[0]) - 1e-7 && p[0] <= Math.max(a[0], b[0]) + 1e-7 &&
          p[1] >= Math.min(a[1], b[1]) - 1e-7 && p[1] <= Math.max(a[1], b[1]) + 1e-7;
        const intersects = (a, b, c, d) => {
          const abC = cross(a, b, c);
          const abD = cross(a, b, d);
          const cdA = cross(c, d, a);
          const cdB = cross(c, d, b);
          if (((abC > 1e-7 && abD < -1e-7) || (abC < -1e-7 && abD > 1e-7)) &&
              ((cdA > 1e-7 && cdB < -1e-7) || (cdA < -1e-7 && cdB > 1e-7))) return true;
          return (Math.abs(abC) < 1e-7 && onSegment(a, b, c)) ||
            (Math.abs(abD) < 1e-7 && onSegment(a, b, d)) ||
            (Math.abs(cdA) < 1e-7 && onSegment(c, d, a)) ||
            (Math.abs(cdB) < 1e-7 && onSegment(c, d, b));
        };
        for (let a = 0; a < polygon.length; a++) {
          const aNext = (a + 1) % polygon.length;
          for (let b = a + 1; b < polygon.length; b++) {
            const bNext = (b + 1) % polygon.length;
            if (a === b || aNext === b || bNext === a) continue;
            if (intersects(polygon[a], polygon[aNext], polygon[b], polygon[bNext])) {
              errors.push(label + ": self-intersection between edges " + a + " and " + b);
            }
          }
        }
      });
    }
  }

  if (!inside(car.spoiler) || !inside(car.hood)) errors.push(id + ": anchor outside image");
  if (!Array.isArray(car.tilt) || car.tilt.length !== 2 || !car.tilt.every(Number.isFinite)) {
    errors.push(id + ": invalid body tilt calibration");
  }
  if (car.factoryWing !== undefined && typeof car.factoryWing !== "boolean") {
    errors.push(id + ": invalid factory-wing metadata");
  }
  if (car.arch !== undefined && !(Number.isFinite(car.arch) && car.arch > 0)) {
    errors.push(id + ": invalid wheel-arch calibration");
  }
  if (car.dark !== undefined && !inside(car.dark)) errors.push(id + ": dark-trim sample outside image");
}

if (errors.length) {
  console.error(errors.map((error) => "FAIL " + error).join("\n"));
  process.exitCode = 1;
} else {
  const polygonCount = Object.values(CALIBRATION).reduce((total, car) => total + car.windows.length + car.keep.length, 0);
  console.log("PASS: " + catalogIds.size + " vehicle catalog entries, " + sprites.size +
    " sprites and " + polygonCount + " appearance polygons have valid registry coverage, wheel geometry, polygon topology and anchors.");
}
