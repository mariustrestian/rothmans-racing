import {
  getDefaultTransmissionTuning,
  normalizeTransmissionTuning,
} from "@rothmans/shared";
import type { TransmissionTuningSettings, VehicleSpec } from "@rothmans/shared";

import { getVehicleStorageKey, loadSelectedVehicleId } from "./selectedVehicle";
import { readPersistedVehicleBuild, updatePersistedVehicleBuild } from "./vehicleBuildStorage";

export function loadTransmissionTuning(vehicle: VehicleSpec): TransmissionTuningSettings {
  const defaults = getDefaultTransmissionTuning(vehicle);
  try {
    const persisted = readPersistedVehicleBuild(vehicle);
    if (persisted) {
      return normalizeTransmissionTuning(vehicle, {
        ...persisted.transmissionSetup,
        clutchTorqueCapacityNm: vehicle.transmission.clutchTorqueCapacityNm,
      });
    }
  } catch (error) {
    console.warn("[Rothmans Racing] Could not read canonical transmission setup:", error);
  }
  try {
    const raw = window.localStorage.getItem(getVehicleStorageKey("transmission", vehicle.id));
    if (!raw) return defaults;
    return normalizeTransmissionTuning(
      vehicle,
      JSON.parse(raw) as Partial<TransmissionTuningSettings>,
    );
  } catch {
    return defaults;
  }
}

export function saveTransmissionTuning(settings: TransmissionTuningSettings, vehicleId = loadSelectedVehicleId()): void {
  try {
    updatePersistedVehicleBuild(vehicleId, (build) => {
      build.transmissionSetup = {
        gearRatios: [...settings.gearRatios],
        finalDriveRatio: settings.finalDriveRatio,
      };
    });
    window.localStorage.setItem(getVehicleStorageKey("transmission", vehicleId), JSON.stringify(settings));
  } catch (error) {
    console.warn("[Rothmans Racing] Could not save transmission setup:", error);
  }
}
