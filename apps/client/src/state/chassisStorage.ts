import { getDefaultChassisTuning, normalizeChassisTuning } from "@rothmans/shared";
import type { ChassisTuningSettings, VehicleSpec } from "@rothmans/shared";

import { getVehicleStorageKey } from "./selectedVehicle";

export function loadChassisTuning(vehicle: VehicleSpec): ChassisTuningSettings {
  try {
    const raw = window.localStorage.getItem(getVehicleStorageKey("chassis", vehicle.id));
    return normalizeChassisTuning(vehicle, raw ? JSON.parse(raw) as Partial<ChassisTuningSettings> : null);
  } catch {
    return getDefaultChassisTuning(vehicle);
  }
}

export function saveChassisTuning(vehicle: VehicleSpec, settings: ChassisTuningSettings): void {
  try {
    window.localStorage.setItem(getVehicleStorageKey("chassis", vehicle.id), JSON.stringify(settings));
  } catch (error) {
    console.warn("[Rothmans Racing] Could not save chassis setup:", error);
  }
}
