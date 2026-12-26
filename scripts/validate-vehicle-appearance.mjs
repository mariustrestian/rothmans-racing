import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { transformSync } from "esbuild";

const root = process.cwd();
const assets = resolve(root, "apps/client/src/assets");
const source = readFileSync(resolve(assets, "appearanceCalibration.ts"), "utf8");
const { code } = transformSync(source, { loader: "ts", format: "esm" });
const { CALIBRATION } = await import("data:text/javascript," + encodeURIComponent(code));

const sprites = new Map([...readFileSync(resolve(assets, "vehicleSprites.ts"), "utf8")
  .matchAll(/^  "([^"]+)": \{[\s\S]*?file: "([^"]+\.png)"/gm)].map((match) => [match[1], match[2]]));

function dimensions(file) {
  const bytes = readFileSync(resolve(root, "apps/client/public/assets/vehicles/racing", file));
  if (bytes.toString("hex", 0, 8) !== "89504e470d0a1a0a") throw new Error(file + ": invalid PNG signature");
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

const errors = [];
for (const id of Object.keys(CALIBRATION)) if (!sprites.has(id)) errors.push(id + ": calibration without sprite");
for (const [id, file] of sprites) {
  const car = CALIBRATION[id];
  if (!car) { errors.push(id + ": not calibrated"); continue; }
  const [width, height] = dimensions(file);
  const inside = ([x, y]) => Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= width && y >= 0 && y <= height;
  const { rear, front, tyre, rim } = car.wheels;
  if (!(rear[0] < front[0])) errors.push(id + ": rear axle must be left of front axle");
  if (!(tyre > rim && rim > 0)) errors.push(id + ": invalid tyre/rim radii");
  for (const [x, y] of [rear, front]) {
    if (x - tyre < 0 || x + tyre > width || y - tyre < 0 || y + tyre > height) errors.push(id + ": tyre outside image");
  }
  if (!car.windows.length || !car.keep.length) errors.push(id + ": missing glass or keep polygons");
  for (const polygon of [...car.windows, ...car.keep]) {
    if (polygon.length < 3 || !polygon.every(inside)) errors.push(id + ": invalid polygon " + JSON.stringify(polygon));
  }
  if (!inside(car.spoiler) || !inside(car.hood)) errors.push(id + ": anchor outside image");
}

if (errors.length) {
  console.error(errors.map((error) => "FAIL " + error).join("\n"));
  process.exitCode = 1;
} else {
  console.log("PASS: " + sprites.size + " vehicles have calibrated wheels, glass, keep areas and anchors inside their PNG.");
}
