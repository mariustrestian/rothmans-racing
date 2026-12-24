import {
  getDefaultTransmissionTuning,
  normalizeTransmissionTuning,
} from "@rothmans/shared";
import type { TransmissionTuningSettings, VehicleSpec } from "@rothmans/shared";

import { getVehicleStorageKey } from "./selectedVehicle";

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

export function saveTransmissionTuning(settings: TransmissionTuningSettings): void {
  try {
    window.localStorage.setItem(getVehicleStorageKey("transmission"), JSON.stringify(settings));
  } catch (error) {
    console.warn("[Rothmans Racing] Could not save transmission setup:", error);
  }
}
