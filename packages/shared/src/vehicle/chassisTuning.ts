import type { VehicleSpec } from "./types.js";
import { validateVehicleSpec } from "./validation.js";

export const CHASSIS_LIMITS = { minPressureKpa: 120, maxPressureKpa: 280, maxRideHeightMm: 40 } as const;
const DEFAULT_CG_HEIGHT_MM = 520;

export interface ChassisTuningSettings {
  frontPressureKpa: number;
  rearPressureKpa: number;
  /** Change from factory ride height; negative is lower. */
  rideHeightMm: number;
}

export function getDefaultChassisTuning(vehicle: VehicleSpec): ChassisTuningSettings {
  return { frontPressureKpa: vehicle.frontTires.pressureKpa, rearPressureKpa: vehicle.rearTires.pressureKpa, rideHeightMm: 0 };
}

export function normalizeChassisTuning(
  vehicle: VehicleSpec,
  settings: Partial<ChassisTuningSettings> | null | undefined,
): ChassisTuningSettings {
  const defaults = getDefaultChassisTuning(vehicle);
  const { minPressureKpa: min, maxPressureKpa: max, maxRideHeightMm: ride } = CHASSIS_LIMITS;
  const pick = (value: number | undefined, fallback: number, low: number, high: number): number =>
    Number.isFinite(value) ? Math.min(high, Math.max(low, value!)) : fallback;
  return {
    frontPressureKpa: pick(settings?.frontPressureKpa, defaults.frontPressureKpa, min, max),
    rearPressureKpa: pick(settings?.rearPressureKpa, defaults.rearPressureKpa, min, max),
    rideHeightMm: pick(settings?.rideHeightMm, 0, -ride, ride),
  };
}

/**
 * Ride height moves the centre of gravity (weight transfer) and changes drag.
 * Tyre pressure changes grip (see the tyre model) and rolling resistance.
 * Apply once, to a factory chassis: factory settings leave the car unchanged.
 */
export function applyChassisTuning(vehicle: VehicleSpec, settings: ChassisTuningSettings): VehicleSpec {
  const tuned = normalizeChassisTuning(vehicle, settings);
  const factory = vehicle.frontTires.pressureKpa + vehicle.rearTires.pressureKpa;
  const updated: VehicleSpec = {
    ...vehicle,
    chassis: {
      ...vehicle.chassis,
      centerOfGravityHeightMm: (vehicle.chassis.centerOfGravityHeightMm ?? DEFAULT_CG_HEIGHT_MM) + tuned.rideHeightMm,
      dragCoefficient: vehicle.chassis.dragCoefficient * (1 + tuned.rideHeightMm * 0.001),
      rollingResistanceCoefficient: vehicle.chassis.rollingResistanceCoefficient
        * Math.sqrt(factory / (tuned.frontPressureKpa + tuned.rearPressureKpa)),
    },
    frontTires: { ...vehicle.frontTires, pressureKpa: tuned.frontPressureKpa },
    rearTires: { ...vehicle.rearTires, pressureKpa: tuned.rearPressureKpa },
  };
  validateVehicleSpec(updated);
  return updated;
}
