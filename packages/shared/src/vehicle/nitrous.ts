import type { VehicleSpec } from "./types.js";

/** Bottle pressure the kits are rated at, and the range a player may set. */
export const NITROUS_PRESSURE_BAR = { min: 45, rated: 65, max: 85, step: 5 } as const;

export const clampNitrousPressure = (bar: unknown): number =>
  typeof bar === "number" && Number.isFinite(bar)
    ? Math.min(NITROUS_PRESSURE_BAR.max, Math.max(NITROUS_PRESSURE_BAR.min, bar))
    : NITROUS_PRESSURE_BAR.rated;

/** How hard the shot hits compared with the kit's rating. */
export const nitrousStrength = (vehicle: VehicleSpec): number =>
  (vehicle.nitrous?.pressureBar ?? NITROUS_PRESSURE_BAR.rated) / NITROUS_PRESSURE_BAR.rated;

/**
 * More pressure pushes the same bottle out faster: power rises and spray time falls
 * by the same factor. Expects a kit on its rated figures.
 */
export function applyNitrousPressure(vehicle: VehicleSpec, bar: number): VehicleSpec {
  if (!vehicle.nitrous) return vehicle;
  const pressureBar = clampNitrousPressure(bar);
  const strength = pressureBar / NITROUS_PRESSURE_BAR.rated;
  return {
    ...vehicle,
    nitrous: {
      powerKw: vehicle.nitrous.powerKw * strength,
      durationS: vehicle.nitrous.durationS / strength,
      pressureBar,
    },
  };
}
