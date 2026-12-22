import type { TransmissionTuningSettings, VehicleSpec } from "./types.js";
import { validateVehicleSpec } from "./validation.js";

const MIN_GEAR_RATIO = 0.5;
const MAX_GEAR_RATIO = 5.5;
const MIN_GEAR_GAP = 0.05;
const MIN_FINAL_DRIVE = 2;
const MAX_FINAL_DRIVE = 6;
const MIN_CLUTCH_CAPACITY_NM = 150;
const MAX_CLUTCH_CAPACITY_NM = 2_000;

export function getDefaultTransmissionTuning(vehicle: VehicleSpec): TransmissionTuningSettings {
  return {
    gearRatios: [...vehicle.transmission.gearRatios],
    finalDriveRatio: vehicle.transmission.finalDriveRatio,
    clutchTorqueCapacityNm: vehicle.transmission.clutchTorqueCapacityNm,
  };
}

/**
 * Sanitizes locally stored/user-edited settings. Ratios remain descending and
 * hardware/health fields are intentionally not player-editable here.
 */
export function normalizeTransmissionTuning(
  vehicle: VehicleSpec,
  settings: Partial<TransmissionTuningSettings> | null | undefined,
): TransmissionTuningSettings {
  const defaults = getDefaultTransmissionTuning(vehicle);
  if (!settings) return defaults;

  const candidateRatios = Array.isArray(settings.gearRatios) && settings.gearRatios.length === defaults.gearRatios.length
    ? settings.gearRatios
    : null;
  const ratiosAreValid = candidateRatios !== null
    && candidateRatios.every((ratio) => Number.isFinite(ratio) && ratio >= MIN_GEAR_RATIO && ratio <= MAX_GEAR_RATIO)
    && candidateRatios.every((ratio, index) => index === 0 || candidateRatios[index - 1] - ratio >= MIN_GEAR_GAP);
  const ratios = ratiosAreValid ? [...candidateRatios!] : [...defaults.gearRatios];

  const finalDrive = Number.isFinite(settings.finalDriveRatio)
    ? Math.min(MAX_FINAL_DRIVE, Math.max(MIN_FINAL_DRIVE, settings.finalDriveRatio!))
    : defaults.finalDriveRatio;
  const clutchCapacity = Number.isFinite(settings.clutchTorqueCapacityNm)
    ? Math.min(MAX_CLUTCH_CAPACITY_NM, Math.max(MIN_CLUTCH_CAPACITY_NM, settings.clutchTorqueCapacityNm!))
    : defaults.clutchTorqueCapacityNm;

  return {
    gearRatios: [...ratios],
    finalDriveRatio: finalDrive,
    clutchTorqueCapacityNm: clutchCapacity,
  };
}

export function applyTransmissionTuning(
  vehicle: VehicleSpec,
  settings: TransmissionTuningSettings,
): VehicleSpec {
  const normalized = normalizeTransmissionTuning(vehicle, settings);
  const updated: VehicleSpec = {
    ...vehicle,
    transmission: {
      ...vehicle.transmission,
      gearRatios: [...normalized.gearRatios],
      finalDriveRatio: normalized.finalDriveRatio,
      clutchTorqueCapacityNm: normalized.clutchTorqueCapacityNm,
    },
  };
  validateVehicleSpec(updated);
  return updated;
}
