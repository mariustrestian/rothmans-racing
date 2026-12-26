import {
  getDefaultTransmissionTuning,
  normalizeTransmissionTuning,
} from "@rothmans/shared";
import type { TransmissionTuningSettings, VehicleSpec } from "@rothmans/shared";

import { getVehicleStorageKey, loadSelectedVehicleId } from "./selectedVehicle";
import { updatePersistedVehicleBuild } from "./vehicleBuildStorage";

export function loadTransmissionTuning(vehicle: VehicleSpec): TransmissionTuningSettings {
  const defaults = getDefaultTransmissionTuning(vehicle);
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
    window.localStorage.setItem(getVehicleStorageKey("transmission", vehicleId), JSON.stringify(settings));
    updatePersistedVehicleBuild(vehicleId, (build) => {
      build.transmissionSetup = {
        gearRatios: [...settings.gearRatios],
        finalDriveRatio: settings.finalDriveRatio,
      };
    });
  } catch (error) {
    console.warn("[Rothmans Racing] Could not save transmission setup:", error);
  }
}
