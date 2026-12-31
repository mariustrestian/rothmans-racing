import { getDefaultChassisTuning, normalizeChassisTuning } from "@rothmans/shared";
import type { ChassisTuningSettings, VehicleSpec } from "@rothmans/shared";

import { getVehicleStorageKey } from "./selectedVehicle";
import { readPersistedVehicleBuild, updatePersistedVehicleBuild } from "./vehicleBuildStorage";

export function loadChassisTuning(vehicle: VehicleSpec): ChassisTuningSettings {
  try {
    const persisted = readPersistedVehicleBuild(vehicle);
    if (persisted) return normalizeChassisTuning(vehicle, persisted.chassisSetup);
  } catch (error) {
    console.warn("[Rothmans Racing] Could not read canonical chassis setup:", error);
  }
  try {
    const raw = window.localStorage.getItem(getVehicleStorageKey("chassis", vehicle.id));
    return normalizeChassisTuning(vehicle, raw ? JSON.parse(raw) as Partial<ChassisTuningSettings> : null);
  } catch {
    return getDefaultChassisTuning(vehicle);
  }
}

export function saveChassisTuning(vehicle: VehicleSpec, settings: ChassisTuningSettings): void {
  try {
    updatePersistedVehicleBuild(vehicle.id, (build) => {
      build.chassisSetup = { ...settings };
    });
    window.localStorage.setItem(getVehicleStorageKey("chassis", vehicle.id), JSON.stringify(settings));
  } catch (error) {
    console.warn("[Rothmans Racing] Could not save chassis setup:", error);
  }
}
