import type { TireSpec, VehicleSpec } from "./types.js";
import { tirePressureFactor } from "./vehicleDynamics.js";
import { validateVehicleSpec } from "./validation.js";

export const CHASSIS_LIMITS = { minPressureKpa: 120, maxPressureKpa: 280, maxRideHeightMm: 40 } as const;
const DEFAULT_CG_HEIGHT_MM = 520;
/** A driven tyre launches hardest this far below its factory pressure. */
const LAUNCH_SOFTENING = 0.18;
const LAUNCH_GRIP_GAIN = 0.06;

/**
 * Drag-strip practice: letting the driven tyres down lengthens their contact
 * patch for the launch, up to a point. Factory pressure leaves the tyre unchanged.
 */
function drivenTire(tire: TireSpec, pressureKpa: number): TireSpec {
  const softened = (tire.pressureKpa - pressureKpa) / (tire.pressureKpa * LAUNCH_SOFTENING);
  const gain = LAUNCH_GRIP_GAIN * Math.max(-1, softened > 0 ? softened * (2 - softened) : softened);
  // Replaces the general off-pressure penalty, which only suits cornering.
  const penalty = tirePressureFactor(tire.compound, tire.pressureKpa) / tirePressureFactor(tire.compound, pressureKpa);
  return { ...tire, pressureKpa, frictionCoefficient: tire.frictionCoefficient * penalty * (1 + gain) };
}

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
 * Soft driven tyres grip harder off the line; hard tyres roll more freely.
 * Apply once, to a factory chassis: factory settings leave the car unchanged.
 */
export function applyChassisTuning(vehicle: VehicleSpec, settings: ChassisTuningSettings): VehicleSpec {
  const tuned = normalizeChassisTuning(vehicle, settings);
  const factory = vehicle.frontTires.pressureKpa + vehicle.rearTires.pressureKpa;
  const updated: VehicleSpec = {
    ...vehicle,
    chassis: {
      ...vehicle.chassis,
      centerOfGravityHeightMm: (vehicle.chassis.centerOfGravityHeightMm ?? DEFAULT_CG_HEIGHT_MM) + tuned.rideHeightMm * 1.5,
      dragCoefficient: vehicle.chassis.dragCoefficient * (1 + tuned.rideHeightMm * 0.002),
      rollingResistanceCoefficient: vehicle.chassis.rollingResistanceCoefficient
        * (factory / (tuned.frontPressureKpa + tuned.rearPressureKpa)),
    },
    frontTires: vehicle.drivetrain === "rwd"
      ? { ...vehicle.frontTires, pressureKpa: tuned.frontPressureKpa }
      : drivenTire(vehicle.frontTires, tuned.frontPressureKpa),
    rearTires: vehicle.drivetrain === "fwd"
      ? { ...vehicle.rearTires, pressureKpa: tuned.rearPressureKpa }
      : drivenTire(vehicle.rearTires, tuned.rearPressureKpa),
  };
  validateVehicleSpec(updated);
  return updated;
}
