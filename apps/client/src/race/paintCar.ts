/** Draws a player's cosmetic setup over a side-view PNG on a canvas. The files are never changed. */
import { findLookOption, type Look, type LookSlot } from "@rothmans/shared";
import { getCarMask, MASK_AT, type CarMask, type Point } from "../assets/appearanceMasks";
import { CALIBRATION } from "../assets/appearanceCalibration";
import { vehicleSpriteUrl } from "../assets/vehicleSprites";
import { getWheelGeometry, type WheelGeometry } from "../assets/wheelGeometry";
import { h } from "../ui/dom";

/** How far the body sits down, in sprite pixels. */
const SOURCE_ALPHA_CUTOFF = 248;
const SOURCE_ALPHA_FULL = 255;
const DROP_PX: Record<string, number> = { stock: 0, low: 5, slammed: 10 };
const REFERENCE_TYRE_RADIUS = 47;
const wheelStyleScale = (wheels: WheelGeometry): number => wheels.tyreRadius / REFERENCE_TYRE_RADIUS;
/** Cars photographed with a fixed factory wing are tagged in their appearance profile. */
export const FACTORY_WING: ReadonlySet<string> = new Set(
  Object.entries(CALIBRATION).filter(([, calibration]) => calibration.factoryWing).map(([id]) => id),
);
const TINT_ALPHA: Record<string, number> = { light: 0.3, medium: 0.55, dark: 0.85 };

const colorOf = (look: Look, slot: LookSlot): string | undefined => findLookOption(slot, look[slot])?.color;
export const dropPx = (look: Look, tyreRadius = REFERENCE_TYRE_RADIUS): number =>
  (DROP_PX[look.drop] ?? 0) * (tyreRadius / REFERENCE_TYRE_RADIUS);
export const neonColor = (look: Look): string | undefined => colorOf(look, "neon");
export const lookKey = (look: Look): string => Object.values(look).join(".");
const isStock = (look: Look): boolean => Object.values(look).every((value) => value === "stock");

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  return [element, element.getContext("2d", { willReadFrequently: true })!];
}

function path(context: CanvasRenderingContext2D, polygons: Point[][]): void {
  context.beginPath();
  for (const polygon of polygons) {
    polygon.forEach(([x, y], i) => {
      if (i === 0) context.moveTo(x * MASK_AT, y * MASK_AT);
      else context.lineTo(x * MASK_AT, y * MASK_AT);
    });
    context.closePath();
  }
}

/** Calibration contains filled polygons as well as thin trim lines and isolated detail points. */
function drawMaskShapes(context: CanvasRenderingContext2D, shapes: Point[][], lineWidth: number): void {
  for (const shape of shapes) {
    if (shape.length >= 3) {
      path(context, [shape]);
      context.fill();
      continue;
    }
    if (shape.length === 0) continue;
    context.save();
    context.lineWidth = lineWidth;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = context.fillStyle;
    if (shape.length === 2) {
      context.beginPath();
      context.moveTo(shape[0]![0] * MASK_AT, shape[0]![1] * MASK_AT);
      context.lineTo(shape[1]![0] * MASK_AT, shape[1]![1] * MASK_AT);
      context.stroke();
    } else {
      context.beginPath();
      context.arc(shape[0]![0] * MASK_AT, shape[0]![1] * MASK_AT, lineWidth / 2, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }
}

/** Opaque where the car has paint. */
export function buildPaintMask(source: CanvasImageSource & { width: number; height: number },
  mask: CarMask, wheels: WheelGeometry, alphaCutoff = SOURCE_ALPHA_CUTOFF): HTMLCanvasElement {
  const { width, height } = source;
  const [element, c] = canvas(width, height);
  const cutoff = Math.max(0, Math.min(SOURCE_ALPHA_FULL - 1, Math.round(alphaCutoff)));
  c.drawImage(source, 0, 0);
  // Most source PNGs include a semi-transparent floor shadow around the car. Keep only
  // the near-opaque silhouette, and leave black trim and arches their own colour.
  const image = c.getImageData(0, 0, width, height);
  const data = image.data;
  const ramp = (value: number, from: number, to: number): number => {
    const linear = Math.max(0, Math.min(1, (value - from) / Math.max(1, to - from)));
    return linear * linear * (3 - 2 * linear);
  };
  for (let index = 3; index < data.length; index += 4) {
    const alpha = data[index]!;
    let coverage = ramp(alpha, cutoff, SOURCE_ALPHA_FULL);
    if (mask.dark) {
      coverage *= ramp(Math.max(data[index - 3]!, data[index - 2]!, data[index - 1]!), ...mask.dark);
    }
    data[index] = Math.round(alpha * coverage);
  }
  c.putImageData(image, 0, 0);
  c.globalCompositeOperation = "destination-out";
  const detailWidth = Math.max(1.5, Math.min(3.5, width / 256));
  drawMaskShapes(c, mask.windows, detailWidth);
  drawMaskShapes(c, mask.keep, detailWidth * 1.2);
  for (const wheel of [wheels.rear, wheels.front]) {
    c.beginPath();
    c.arc(wheel.x, wheel.y, Math.max(wheels.tyreRadius + 2, wheels.tyreRadius * (mask.arch ?? 1)), 0, Math.PI * 2);
    c.fill();
  }
  return element;
}

const hex = (color: string): number[] => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));

/** Recolours the panels, keeping the photo's shading and reflections. Returns the body colour. */
function repaint(c: CanvasRenderingContext2D, mask: HTMLCanvasElement, color: string | undefined, matte: boolean): string {
  const { width, height } = c.canvas;
  const image = c.getImageData(0, 0, width, height);
  const inside = mask.getContext("2d")!.getImageData(0, 0, width, height).data;
  const data = image.data;
  const light = (i: number): number => data[i]! * 0.3 + data[i + 1]! * 0.59 + data[i + 2]! * 0.11;
  const samples: number[] = [];
  for (let i = 0; i < data.length; i += 16) if (inside[i + 3]! > 200 && data[i + 3]! > 200) samples.push(i);
  samples.sort((a, b) => light(a) - light(b));
  const median = samples[Math.floor(samples.length / 2)] ?? 0;
  const factory = `#${[0, 1, 2].map((k) => data[median + k]!.toString(16).padStart(2, "0")).join("")}`;
  if (!color && !matte) return factory;

  const reference = light(median);
  const target = color ? hex(color) : hex(factory);
  const shine = matte ? 0.22 : 0.85;
  for (let i = 0; i < data.length; i += 4) {
    const strength = inside[i + 3]! / 255;
    if (strength === 0 || data[i + 3] === 0) continue;
    const value = light(i);
    const shadow = value < reference ? 1 - (reference - value) / Math.max(reference, 60) * (matte ? 0.4 : 0.65) : 1;
    const highlight = value > reference ? (value - reference) / Math.max(1, 255 - reference) * shine : 0;
    for (let k = 0; k < 3; k += 1) {
      const painted = target[k]! * shadow + (255 - target[k]!) * highlight;
      data[i + k] = data[i + k]! + (painted - data[i + k]!) * strength;
    }
  }
  c.putImageData(image, 0, 0);
  return color ?? factory;
}

function drawDecal(c: CanvasRenderingContext2D, look: Look, mask: HTMLCanvasElement, wheels: WheelGeometry): void {
  if (look.decal === "stock") return;
  const { width, height } = c.canvas;
  const [layer, d] = canvas(width, height);
  const color = colorOf(look, "decalColor") ?? "#f2f2ee";
  const { rear, front, tyreRadius: tyre } = wheels;
  const middle = (rear.y + front.y) / 2 - tyre * 0.85;
  const scale = wheelStyleScale(wheels);
  d.fillStyle = color;
  if (look.decal === "stripe") d.fillRect(0, middle - 5 * scale, width, 10 * scale);
  if (look.decal === "double") {
    d.fillRect(0, middle - 8 * scale, width, 5 * scale);
    d.fillRect(0, middle + 2 * scale, width, 5 * scale);
  }
  if (look.decal === "number") {
    const x = rear.x + (front.x - rear.x) * 0.58;
    d.beginPath();
    d.arc(x, middle, tyre * 0.6, 0, Math.PI * 2);
    d.fill();
    d.fillStyle = color === "#f2f2ee" || color === "#e3b412" ? "#111114" : "#fff";
    d.font = `bold ${Math.round(tyre * 0.8)}px system-ui, sans-serif`;
    d.textAlign = "center";
    d.textBaseline = "middle";
    d.fillText("27", x, middle + 2 * scale);
  }
  if (look.decal === "flames") {
    const x = front.x - tyre * 0.6;
    d.beginPath();
    d.moveTo(x, middle - 20 * scale);
    for (const [dx, dy] of [[-60, -12], [-30, -6], [-150, -3], [-60, 4], [-115, 14], [-45, 11], [-80, 24], [0, 20]] as const) {
      d.lineTo(x + dx * scale, middle + dy * scale);
    }
    d.fill();
  }
  d.globalCompositeOperation = "destination-in";
  d.drawImage(mask, 0, 0);
  c.drawImage(layer, 0, 0);
}

function drawAero(c: CanvasRenderingContext2D, look: Look, mask: CarMask, color: string, wheels: WheelGeometry): void {
  const scale = wheelStyleScale(wheels);
  let tilt = 0;
  let rise = 1;
  const shape = (x: number, y: number, points: Point[], fill: string): void => {
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    c.beginPath();
    points.forEach(([dx, dy], i) => {
      const px = x + (dx * cos - dy * sin) * scale;
      const py = y + (dx * sin + dy * cos * (dy < 0 ? rise : 1)) * scale;
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    });
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = "rgba(0,0,0,0.55)";
    c.lineWidth = Math.max(0.8, scale);
    c.stroke();
  };
  const [sx, sy] = [mask.spoiler[0] * MASK_AT, mask.spoiler[1] * MASK_AT];
  tilt = mask.tilt[0];
  // Tall roofs reach the top of the PNG: flatten the spoiler rather than cut it off.
  rise = Math.min(1, Math.max(0.2, (sy - 2) / (38 * scale)));
  if (look.spoiler === "lip") shape(sx, sy, [[-7, -5], [2, -6], [26, -1], [24, 2], [-3, 2]], color);
  if (look.spoiler === "sport") {
    shape(sx, sy, [[4, 1], [8, -11], [14, -11], [15, 1]], "#141416");
    shape(sx, sy, [[-10, -17], [34, -12], [33, -8], [-6, -10]], color);
  }
  if (look.spoiler === "wing") {
    shape(sx, sy, [[10, 1], [6, -27], [13, -27], [19, 1]], "#141416");
    shape(sx, sy, [[-9, -33], [38, -29], [37, -24], [-6, -26]], color);
    shape(sx, sy, [[-13, -37], [-6, -37], [-4, -20], [-11, -21]], "#141416");
  }
  const [hx, hy] = [mask.hood[0] * MASK_AT, mask.hood[1] * MASK_AT];
  tilt = mask.tilt[1];
  rise = 1;
  if (look.intake === "scoop") {
    shape(hx, hy, [[-30, 1], [8, -9], [22, -8], [24, 3]], color);
    shape(hx, hy, [[19, -7], [23, -6], [23, 1], [19, 1]], "#08080a");
  }
  if (look.intake === "shaker") {
    shape(hx, hy, [[-10, 3], [-12, -9], [10, -10], [14, 3]], "#1b1b1f");
    shape(hx, hy, [[-20, -21], [16, -22], [23, -16], [21, -8], [-16, -9]], color);
    shape(hx, hy, [[17, -19], [21, -15], [20, -10], [17, -11]], "#08080a");
  }
}

function drawWheels(c: CanvasRenderingContext2D, look: Look, wheels: WheelGeometry): void {
  if (look.wheels === "stock") return;
  const metal = colorOf(look, "rimColor") ?? "#c3c7cc";
  const r = 33;
  const scale = wheels.rimRadius / r;
  const spokes = (count: number, inner: number, outer: number, twin = 0): void => {
    for (let i = 0; i < count; i += 1) {
      for (const shift of twin ? [-twin, twin] : [0]) {
        const angle = i / count * Math.PI * 2;
        c.beginPath();
        c.moveTo(Math.cos(angle + shift * 0.4) * 5, Math.sin(angle + shift * 0.4) * 5);
        c.lineTo(Math.cos(angle + shift - outer) * (r - 3), Math.sin(angle + shift - outer) * (r - 3));
        c.lineTo(Math.cos(angle + shift + outer) * (r - 3), Math.sin(angle + shift + outer) * (r - 3));
        c.lineTo(Math.cos(angle + shift * 0.4 + inner) * 7, Math.sin(angle + shift * 0.4 + inner) * 7);
        c.closePath();
        c.fill();
      }
    }
  };
  const disc = (radius: number, fill: string): void => {
    c.beginPath();
    c.arc(0, 0, radius, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
  };
  for (const wheel of [wheels.rear, wheels.front]) {
    c.save();
    c.translate(wheel.x, wheel.y);
    c.scale(scale, scale);
    disc(r + 1, "#0d0d0f");
    disc(r - 3, "#3a3d42");
    disc(r * 0.55, "#17181b");
    c.lineWidth = 3.5;
    c.strokeStyle = metal;
    c.beginPath();
    c.arc(0, 0, r - 2, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = metal;
    if (look.wheels === "five") spokes(5, 0.6, 0.17);
    if (look.wheels === "multi") spokes(14, 0.2, 0.045);
    if (look.wheels === "split") spokes(5, 0.3, 0.06, 0.17);
    if (look.wheels === "dish") {
      disc(r * 0.7, "#0d0d0f");
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, 0, r * 0.7, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = metal;
      spokes(6, 0.5, 0.19);
      disc(r * 0.7 - 1, "rgba(0,0,0,0.18)");
    }
    disc(7, metal);
    disc(3, "#222226");
    c.restore();
  }
}

/** The dressed-up car with the wheels still in place; lowering and neon are applied by the caller. */
export function dressCar(source: CanvasImageSource & { width: number; height: number }, vehicleId: string,
  look: Look): HTMLCanvasElement {
  const [element, c] = canvas(source.width, source.height);
  c.drawImage(source, 0, 0);
  const mask = getCarMask(vehicleId);
  const wheels = getWheelGeometry(vehicleId, source.width, source.height);
  if (!mask || !wheels || isStock(look)) return element;

  const painted = buildPaintMask(source, mask, wheels);
  const color = repaint(c, painted, colorOf(look, "paint"), look.finish === "matte");
  drawDecal(c, look, painted, wheels);
  const tint = TINT_ALPHA[look.tint];
  if (tint) {
    const [layer, t] = canvas(source.width, source.height);
    t.fillStyle = `rgba(4,7,10,${tint})`;
    const detailWidth = Math.max(1.5, Math.min(3.5, source.width / 256));
    drawMaskShapes(t, mask.windows, detailWidth);
    t.globalCompositeOperation = "destination-out";
    drawMaskShapes(t, mask.keep, detailWidth * 1.2);
    c.globalCompositeOperation = "source-atop";
    c.drawImage(layer, 0, 0);
    c.globalCompositeOperation = "source-over";
  }
  drawAero(c, FACTORY_WING.has(vehicleId) ? { ...look, spoiler: "stock" } : look, mask, color, wheels);
  drawWheels(c, look, wheels);
  return element;
}

/** A still picture for menus: neon on the road, wheels, and the body at its ride height. */
function stillCar(source: HTMLImageElement, vehicleId: string, look: Look): HTMLCanvasElement {
  const dressed = dressCar(source, vehicleId, look);
  const geometry = getWheelGeometry(vehicleId, source.width, source.height);
  // An unsupported/un-calibrated ID must never receive guessed wheel positions.
  if (!geometry) return dressed;
  const { rear, front, tyreRadius: tyre } = geometry;
  const [element, c] = canvas(source.width, source.height);
  const neon = neonColor(look);
  if (neon) {
    c.save();
    const contactY = Math.max(rear.y, front.y) + tyre;
    c.translate((rear.x + front.x) / 2, contactY - tyre * 0.1);
    c.scale((front.x - rear.x) * 0.7, tyre * 0.34);
    const glow = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    glow.addColorStop(0, neon);
    glow.addColorStop(1, `${neon}00`);
    c.fillStyle = glow;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }
  const wheels = (): void => {
    for (const wheel of [rear, front]) {
      c.save();
      c.beginPath();
      c.arc(wheel.x, wheel.y, tyre + 1.5, 0, Math.PI * 2);
      c.clip();
      c.drawImage(dressed, 0, 0);
      c.restore();
    }
  };
  wheels();
  const [body, b] = canvas(source.width, source.height);
  b.drawImage(dressed, 0, 0);
  b.globalCompositeOperation = "destination-out";
  for (const wheel of [rear, front]) {
    b.beginPath();
    b.arc(wheel.x, wheel.y, tyre + 1.5, 0, Math.PI * 2);
    b.fill();
    // Below the axle there is only tyre and its shadow: cut wider, or a lowered
    // body drags a second rim of the photographed wheel down with it.
    b.beginPath();
    b.arc(wheel.x, wheel.y, tyre * 1.18, 0, Math.PI);
    b.fill();
  }
  c.drawImage(body, 0, dropPx(look, tyre));
  return element;
}

const images = new Map<string, Promise<HTMLImageElement>>();
const stills = new Map<string, string>();

function load(url: string): Promise<HTMLImageElement> {
  let pending = images.get(url);
  if (!pending) {
    pending = new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = url;
    });
    images.set(url, pending);
  }
  return pending;
}

/** An `<img>` of a car as its owner dressed it. */
export function carImage(vehicleId: string, look: Look, attributes: Record<string, string> = {}): HTMLImageElement {
  const url = vehicleSpriteUrl(vehicleId);
  const key = `${vehicleId}:${lookKey(look)}`;
  const image = h("img", { alt: "", ...attributes, src: isStock(look) ? url : stills.get(key) ?? url }) as HTMLImageElement;
  if (!isStock(look) && !stills.has(key)) {
    void load(url).then((source) => {
      if (stills.size > 80) stills.clear();
      const data = stills.get(key) ?? stillCar(source, vehicleId, look).toDataURL();
      stills.set(key, data);
      image.src = data;
    }).catch(() => undefined);
  }
  return image;
}
