/** Look of each race location. Visual only: grip and physics are the same everywhere. */
import type Phaser from "phaser";

type Kind = "blocks" | "towers" | "sheds" | "containers" | "factory" | "cranes" | "bridge" | "trees" | "hills"
  | "mountains" | "garages" | "castle" | "hangars" | "mesas" | "stands";
type Wall = "concrete" | "fence" | "tyres" | "guardrail" | "stone" | "panels";
type Surface = "plain" | "bays" | "curbs" | "cracks" | "glow" | "rubber";

export interface TrackTheme {
  sky: [number, number]; far: [Kind, number]; near: [Kind, number]; light: number;
  wall: Wall; wallColor: number; accent: number; road: number; dash: number; ground: number;
  surface: Surface; orb?: number; stars?: boolean;
}

const map = (sky: [number, number], far: [Kind, number], near: [Kind, number], light: number,
  wall: Wall, wallColor: number, accent: number, road: number, dash: number, ground: number,
  surface: Surface, extra: { orb?: number; stars?: boolean } = {}): TrackTheme =>
  ({ sky, far, near, light, wall, wallColor, accent, road, dash, ground, surface, ...extra });

const THEMES = {
  parking: map([0x0b1020, 0x2a2f45], ["blocks", 0x1b2033], ["sheds", 0x3a3f4a], 0xffb347,
    "fence", 0x55595f, 0xd9a21b, 0x2b2d31, 0xd8d8d0, 0x16171a, "bays", { stars: true }),
  warehouse: map([0x33465c, 0xc98f66], ["sheds", 0x3b414b], ["containers", 0x8a3b2c], 0xffe0a0,
    "concrete", 0x777a7d, 0xf2b705, 0x34353a, 0xe8e4d8, 0x222326, "cracks"),
  nightShift: map([0x0c0b12, 0x4a2a22], ["factory", 0x241a1c], ["factory", 0x3a2a27], 0xff7a3d,
    "panels", 0x4d3b33, 0xf2b705, 0x262222, 0xcbbfae, 0x161110, "cracks", { orb: 0xd8d0c0 }),
  district: map([0x5f87b5, 0xd9c7a8], ["blocks", 0x7d8494], ["trees", 0x4f6b45], 0xfff4cc,
    "concrete", 0xa7a8a4, 0xc8423a, 0x45474b, 0xf2efe8, 0x55603f, "curbs", { orb: 0xfff1b0 }),
  downtown: map([0x070719, 0x2b1650], ["towers", 0x17143a], ["towers", 0x241f4d], 0x3ff0e0,
    "panels", 0x1c1a33, 0xff2e93, 0x202028, 0xf2efe8, 0x0d0c18, "glow", { stars: true }),
  docks: map([0x4a5866, 0xb9aa9a], ["cranes", 0x3d4650], ["containers", 0x2f5f73], 0xffc862,
    "guardrail", 0x8b9096, 0xe0701f, 0x38383a, 0xd6d0c4, 0x2a2826, "cracks"),
  highway: map([0x3b6ea8, 0xf3b27a], ["mountains", 0x5d6f86], ["hills", 0x3f5a41], 0xfff1c2,
    "guardrail", 0x9aa0a6, 0xf2efe8, 0x383a3e, 0xf6d33c, 0x4a5a36, "plain", { orb: 0xffd27a }),
  embankment: map([0x241a4a, 0xe5736a], ["towers", 0x2c2350], ["bridge", 0x161230], 0xffd9a0,
    "stone", 0x6b6272, 0xffb347, 0x2a2830, 0xf2efe8, 0x1b2b48, "curbs", { orb: 0xffa070 }),
  privateTrack: map([0x6aa6d8, 0xd6ecf5], ["hills", 0x6f9a6a], ["trees", 0x2f5a37], 0xffffff,
    "tyres", 0x1d1e22, 0xd62f2f, 0x3b3d42, 0xffffff, 0x3f7a3a, "curbs", { orb: 0xfffbe0 }),
  turbo: map([0x05050a, 0x1d0a24], ["towers", 0x140c1e], ["garages", 0x26152f], 0xb45cff,
    "tyres", 0x17121c, 0x9b30ff, 0x19181d, 0x8f86a0, 0x0a080d, "rubber", { stars: true }),
  compressor: map([0x101418, 0x1f3a3a], ["factory", 0x16282a], ["garages", 0x223538], 0x4dffa8,
    "panels", 0x26383a, 0x4dffa8, 0x1d2224, 0x9ec7b8, 0x0c1213, "glow"),
  midnight: map([0x02020a, 0x131a3d], ["towers", 0x0d1030], ["stands", 0x1c2050], 0x7fa8ff,
    "concrete", 0x262b4a, 0xd4af37, 0x1b1c24, 0xd4af37, 0x07070f, "rubber", { orb: 0xe8ecff, stars: true }),
  castle: map([0x0d0208, 0x5a0f1c], ["mountains", 0x1d0710], ["castle", 0x0e0509], 0xff4040,
    "stone", 0x342a30, 0x9b1022, 0x1c171a, 0x8c6a6a, 0x0a0406, "cracks", { orb: 0xc8303a, stars: true }),
  airfield: map([0x7f93a6, 0xd5dde2], ["hills", 0x8a9690], ["hangars", 0x59636b], 0xffffff,
    "fence", 0x8d9398, 0xe8b21e, 0x4b4e52, 0xf6d33c, 0x6b7250, "rubber"),
  desert: map([0x3f7fc4, 0xf6d59a], ["mesas", 0xb06a45], ["mesas", 0x8a4a30], 0xfff0c0,
    "guardrail", 0xb9a58a, 0xc8502a, 0x4a4340, 0xf2e3c0, 0xc79a62, "cracks", { orb: 0xfff6c8 }),
  arena: map([0x04101c, 0x123a55], ["stands", 0x0c2236], ["stands", 0x1d2c3a], 0xffd36a,
    "panels", 0x2a333d, 0xd4af37, 0x23262b, 0xffffff, 0x0b1117, "rubber", { stars: true }),
  finale: map([0x14205a, 0xf08a5d], ["mountains", 0x1d2450], ["stands", 0x22386e], 0xffffff,
    "concrete", 0xe9e6dc, 0xc8102e, 0x25272c, 0xd4af37, 0x101a3a, "curbs", { orb: 0xffd08a }),
  finaleNight: map([0x03061a, 0x1c3f94], ["mountains", 0x0c1438], ["stands", 0x152a66], 0xffffff,
    "tyres", 0x101a3a, 0xc8102e, 0x1c1e24, 0xd4af37, 0x070b1c, "glow", { orb: 0xf2efe8, stars: true }),
} satisfies Record<string, TrackTheme>;

type MapName = keyof typeof THEMES;

/** Per step of the ladder: the two places of its ordinary races, then where the boss is raced. */
const BY_STEP: Record<string, [MapName, MapName, MapName]> = {
  sosik: ["parking", "warehouse", "parking"], kilat: ["district", "nightShift", "warehouse"],
  liliya: ["docks", "nightShift", "district"], seryi: ["highway", "district", "highway"],
  kagor: ["downtown", "embankment", "embankment"], kristian: ["highway", "airfield", "desert"],
  winchester: ["desert", "turbo", "compressor"], gosling: ["downtown", "midnight", "privateTrack"],
  dracula: ["midnight", "turbo", "castle"], foma: ["arena", "embankment", "finale"],
};

/** Online and prologue races have no event and use the city. */
export function trackTheme(eventId: string): TrackTheme {
  const [step, race = ""] = eventId.split("-");
  const places = BY_STEP[step!];
  if (!places) return THEMES.downtown;
  if (race === "boss500") return THEMES[places[2]];
  if (race === "boss1000") return THEMES[step === "foma" ? "finaleNight" : places[2]];
  return THEMES[places[Number(race) % 2]!];
}

/** Stable pseudo-random 0..1, so scenery does not flicker between frames. */
const noise = (i: number): number => {
  const v = Math.sin(i * 127.1) * 43758.5453;
  return v - Math.floor(v);
};

type G = Phaser.GameObjects.Graphics;

/** Sky and two parallax layers above the wall. `scrolledPx` is how far the road has moved. */
export function drawScenery(g: G, t: TrackTheme, width: number, horizon: number, scrolledPx: number): void {
  const [top0, bottom0] = t.sky;
  g.fillGradientStyle(top0, top0, bottom0, bottom0, 1).fillRect(0, 0, width, horizon);
  if (t.stars) {
    for (let i = 0; i < 60; i += 1) g.fillStyle(0xffffff, 0.2 + noise(i) * 0.5).fillCircle(noise(i + 3) * width, noise(i + 9) * horizon * 0.55, 1);
  }
  const size = Math.min(200, horizon * 0.6);
  if (t.orb !== undefined) {
    g.fillStyle(t.orb, 0.18).fillCircle(width * 0.78, horizon - size * 1.15, size * 0.24);
    g.fillStyle(t.orb, 1).fillCircle(width * 0.78, horizon - size * 1.15, size * 0.15);
  }
  const layer = ([kind, color]: [Kind, number], speed: number, scale: number, lit: boolean): void => {
    const spacing = speed < 0.2 ? 130 : 200;
    const shift = scrolledPx * speed;
    for (let i = Math.floor(shift / spacing) - 2; i * spacing - shift < width + spacing; i += 1) {
      const x = i * spacing - shift;
      const n = noise(i + speed * 100);
      const h = size * scale * (0.55 + 0.45 * n);
      const top = horizon - h;
      const box = (bx: number, by: number, w: number, bh: number, c = color, a = 1): void => { g.fillStyle(c, a).fillRect(bx, by, w, bh); };
      const tri = (x1: number, x2: number, x3: number, y: number, c = color): void => { g.fillStyle(c, 1).fillTriangle(x1, horizon, x2, y, x3, horizon); };
      switch (kind) {
        case "hills": tri(x - spacing * 0.6, x + spacing * 0.5, x + spacing * 1.6, horizon - h * 0.7); break;
        case "mountains":
          tri(x - spacing * 0.3, x + spacing * 0.5, x + spacing * 1.3, top);
          g.fillStyle(0xf2efe8, 0.8).fillTriangle(x + spacing * 0.34, top + h * 0.2, x + spacing * 0.5, top, x + spacing * 0.66, top + h * 0.2);
          break;
        case "mesas":
          box(x + spacing * 0.15, horizon - h * 0.7, spacing * 0.6, h * 0.7);
          tri(x, x + spacing * 0.15, x + spacing * 0.3, horizon - h * 0.7);
          tri(x + spacing * 0.6, x + spacing * 0.75, x + spacing * 0.9, horizon - h * 0.7);
          break;
        case "trees":
          for (let k = 0; k < 4; k += 1) {
            const tx = x + k * spacing / 4;
            const th = h * (0.45 + noise(i * 5 + k) * 0.4);
            box(tx + 18, horizon - th * 0.4, 6, th * 0.4);
            g.fillStyle(color, 1).fillCircle(tx + 21, horizon - th * 0.6, th * 0.27);
          }
          break;
        case "factory":
          box(x, horizon - h * 0.45, spacing * 0.9, h * 0.45);
          box(x + spacing * 0.2, top, 14, h);
          box(x + spacing * 0.2, top, 14, 5, t.light, 0.8);
          g.fillStyle(0xbbaaa0, 0.15).fillCircle(x + spacing * 0.2 + 18, top - 14, 14).fillCircle(x + spacing * 0.2 + 36, top - 24, 19);
          break;
        case "sheds":
          box(x, horizon - h * 0.6, spacing * 0.8, h * 0.6);
          g.fillStyle(color, 1).fillTriangle(x, horizon - h * 0.6, x + spacing * 0.4, horizon - h * 0.8, x + spacing * 0.8, horizon - h * 0.6);
          box(x + spacing * 0.9, top, 4, h);
          g.fillStyle(t.light, 0.12).fillTriangle(x + spacing * 0.9, top, x + spacing * 0.7, horizon, x + spacing * 1.1, horizon);
          g.fillStyle(t.light, 1).fillCircle(x + spacing * 0.9 + 2, top, 5);
          break;
        case "containers":
          for (let row = 0; row < 1 + Math.floor(noise(i + 5) * 3); row += 1) {
            const c = [color, 0x2f6d55, 0xc08a2e, 0x34507a][Math.floor(noise(i * 7 + row) * 4)]!;
            const y = horizon - (row + 1) * size * 0.2;
            box(x + row * 12, y, spacing * 0.7, size * 0.2 - 3, c);
            for (let rib = 12; rib < spacing * 0.7; rib += 14) box(x + row * 12 + rib, y + 3, 3, size * 0.2 - 9, 0x000000, 0.25);
          }
          break;
        case "cranes":
          box(x + spacing * 0.3, top - 20, 7, h + 20);
          box(x + spacing * 0.1, top - 20, spacing * 0.8, 6);
          box(x + spacing * 0.72, top - 14, 2, h * 0.5);
          box(x + spacing * 0.68, top - 14 + h * 0.5, 12, 8, t.light);
          break;
        case "bridge":
          box(x, horizon - size * 0.28, spacing + 1, 9);
          box(x + spacing * 0.45, horizon - size * 0.75, 10, size * 0.75);
          g.fillStyle(color, 1).fillTriangle(x + spacing * 0.45 + 5, horizon - size * 0.75, x, horizon - size * 0.27, x + 5, horizon - size * 0.27)
            .fillTriangle(x + spacing * 0.45 + 5, horizon - size * 0.75, x + spacing, horizon - size * 0.27, x + spacing - 5, horizon - size * 0.27);
          for (let k = 0; k < 6; k += 1) g.fillStyle(t.light, 0.9).fillCircle(x + k * spacing / 6, horizon - size * 0.3, 2);
          break;
        case "castle":
          box(x, horizon - h * 0.4, spacing + 1, h * 0.4);
          for (const [tx, th] of [[0.2, 1], [0.55, 0.7]] as const) {
            box(x + spacing * tx, horizon - h * th, 30, h * th);
            g.fillStyle(color, 1).fillTriangle(x + spacing * tx - 5, horizon - h * th, x + spacing * tx + 15, horizon - h * th - 34, x + spacing * tx + 35, horizon - h * th);
            box(x + spacing * tx + 12, horizon - h * th + 14, 6, 12, t.light, 0.8);
          }
          break;
        case "hangars":
          g.fillStyle(color, 1).fillCircle(x + spacing * 0.4, horizon - h * 0.05, h * 0.55);
          box(x + spacing * 0.4 - h * 0.35, horizon - h * 0.35, h * 0.7, h * 0.35, 0x1d2328);
          if (i % 3 === 0) { box(x + spacing * 0.92, top, 8, h); box(x + spacing * 0.92 - 12, top - 12, 32, 14, t.light, 0.7); }
          break;
        case "garages":
          box(x, horizon - h * 0.6, spacing - 8, h * 0.6);
          box(x + 14, horizon - h * 0.42, spacing - 36, h * 0.42, t.light, n > 0.4 ? 0.35 : 0.08);
          box(x, horizon - h * 0.6, spacing - 8, 3, t.light, 0.9);
          break;
        case "stands":
          for (let row = 0; row < 4; row += 1) {
            box(x, horizon - h * 0.15 * (row + 1), spacing, h * 0.15 - 2);
            for (let seat = 0; seat < 8; seat += 1) {
              g.fillStyle(t.light, noise(i * 40 + row * 9 + seat) * 0.6).fillCircle(x + (seat + 0.5) * spacing / 8, horizon - h * 0.15 * row - h * 0.09, 2);
            }
          }
          box(x, top - 10, 4, h + 10, 0x8a8f98);
          box(x - 10, top - 14, 24, 8, t.light);
          break;
        default: { // blocks and towers
          const w = spacing * (0.55 + 0.35 * noise(i + 7));
          const bh = kind === "blocks" ? h * 0.7 : h;
          box(x, horizon - bh, w, bh);
          if (!lit) break;
          for (let wy = horizon - bh + 8; wy < horizon - 10; wy += 16) {
            for (let wx = 7; wx < w - 8; wx += 14) {
              if (noise(wx + Math.floor((horizon - wy) / 16) * 53 + i * 31) > 0.68) box(x + wx, wy, 5, 7, t.light, 0.55);
            }
          }
        }
      }
    }
  };
  layer(t.far, 0.08, 1, false);
  layer(t.near, 0.3, 0.7, true);
}

/** Barrier, asphalt and roadside. `offsetPx` is the screen position of the start line. */
export function drawTrack(g: G, t: TrackTheme, width: number, height: number, roadTop: number, roadHeight: number,
  lanes: number, pxPerM: number, offsetPx: number): void {
  const wallTop = roadTop - 46;
  const box = (x: number, y: number, w: number, h: number, c: number, a = 1): void => { g.fillStyle(c, a).fillRect(x, y, w, h); };
  const repeat = (spacingM: number, draw: (x: number, i: number) => void): void => {
    const step = spacingM * pxPerM;
    for (let i = Math.floor(-offsetPx / step) - 1; offsetPx + i * step < width + step; i += 1) draw(offsetPx + i * step, i);
  };

  if (t.wall === "fence") {
    box(0, wallTop + 4, width, 3, t.wallColor);
    repeat(0.35, (x) => box(x, wallTop + 4, 2, 38, t.wallColor, 0.5));
    repeat(5, (x) => box(x, wallTop, 5, 46, t.wallColor));
  } else if (t.wall === "tyres") {
    box(0, wallTop + 6, width, 40, t.wallColor);
    repeat(0.8, (x, i) => {
      for (const y of [wallTop + 16, wallTop + 34]) {
        g.fillStyle(i % 6 === 0 ? t.accent : 0x4a4c52, 1).fillCircle(x, y, 10);
        g.fillStyle(t.wallColor, 1).fillCircle(x, y, 4);
      }
    });
  } else if (t.wall === "guardrail") {
    repeat(4, (x) => box(x, wallTop + 14, 6, 32, 0x5a5e63));
    box(0, wallTop + 14, width, 9, t.wallColor);
    box(0, wallTop + 28, width, 9, t.wallColor);
  } else {
    box(0, wallTop, width, 46, t.wallColor);
    if (t.wall === "stone") {
      repeat(2, (x, i) => { box(x, wallTop, 2, 22, 0x000000, 0.35); box(x + pxPerM, wallTop + 22, 2, 24, 0x000000, 0.35); if (i % 4 === 0) box(x, wallTop - 8, 14, 10, t.wallColor); });
      box(0, wallTop + 22, width, 2, 0x000000, 0.35);
    } else if (t.wall === "panels") {
      repeat(6, (x, i) => box(x + 8, wallTop + 12, pxPerM * 3, 18, i % 2 ? t.accent : t.light, 0.35));
    } else {
      repeat(10, (x) => box(x, wallTop, 5, 38, 0x000000, 0.3));
    }
  }
  box(0, roadTop - 8, width, 4, t.accent);

  box(0, roadTop, width, roadHeight, t.road);
  box(0, roadTop + roadHeight, width, height, t.ground);
  const lane = roadHeight / lanes;
  if (t.surface === "cracks") {
    repeat(3, (x, i) => box(x + noise(i) * 60, roadTop + noise(i + 41) * (roadHeight - 6), 18 + noise(i + 2) * 30, 2, 0x000000, 0.35));
  } else if (t.surface === "rubber") {
    for (let l = 0; l < lanes; l += 1) box(0, roadTop + lane * l + lane * 0.62, width, lane * 0.18, 0x000000, 0.28);
  } else if (t.surface === "glow") {
    box(0, roadTop, width, 4, t.light, 0.7);
    box(0, roadTop + roadHeight - 4, width, 4, t.light, 0.7);
    repeat(12, (x) => box(x, roadTop + 6, pxPerM * 1.2, roadHeight - 12, t.light, 0.05));
  } else if (t.surface === "curbs") {
    repeat(1.5, (x, i) => box(x, roadTop + roadHeight, pxPerM * 1.5 + 1, 10, i % 2 ? t.accent : 0xf2efe8));
  } else if (t.surface === "bays") {
    repeat(3, (x) => box(x, roadTop + roadHeight + 6, 4, 44, 0xd8d8d0, 0.5));
  }
  repeat(9, (x) => {
    for (let l = 1; l < lanes; l += 1) box(x, roadTop + lane * l - 2, pxPerM * 3, 4, t.dash, 0.45);
  });
}
