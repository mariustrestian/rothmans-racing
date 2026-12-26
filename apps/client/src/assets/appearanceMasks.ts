/**
 * Appearance masks of the side-view PNGs, built from `appearanceCalibration.ts`.
 * Points are returned at twice the source scale (`MASK_AT` converts them back).
 */
import { CALIBRATION } from "./appearanceCalibration";

export type Point = [number, number];

export interface CarMask {
  /** Glass regions may be filled polygons, thin traced edges, or isolated detail points. */
  windows: Point[][];
  /** Lamps, handles, mirrors and black trim: polygons, line segments, or detail points. */
  keep: Point[][];
  /** Rear end of the deck or roof, where a spoiler sits. */
  spoiler: Point;
  /** Middle of the bonnet, where an air intake sits. */
  hood: Point;
  tilt: [number, number];
  arch?: number;
  /** Brightness ramp below which dark pixels stay unpainted. */
  dark?: [number, number];
}

export const MASK_AT = 0.5;

const scaled = ([x, y]: Point): Point => [x / MASK_AT, y / MASK_AT];

export function getCarMask(vehicleId: string): CarMask | undefined {
  const traced = CALIBRATION[vehicleId];
  if (!traced) return undefined;
  return {
    windows: traced.windows.map((polygon) => polygon.map(scaled)),
    keep: traced.keep.map((polygon) => polygon.map(scaled)),
    spoiler: scaled(traced.spoiler),
    hood: scaled(traced.hood),
    tilt: traced.tilt,
    ...(traced.arch ? { arch: traced.arch } : {}),
    ...(traced.dark ? { dark: traced.dark } : {}),
  };
}
