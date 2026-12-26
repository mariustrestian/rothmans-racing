import { normalizeEngineECUSettings } from "@rothmans/shared";
import type { EngineECUSettings, EngineSpec } from "@rothmans/shared";

import { getVehicleStorageKey, loadSelectedVehicleId } from "./selectedVehicle";
import { updatePersistedVehicleBuild } from "./vehicleBuildStorage";

export function loadEngineECUSettings(engine: EngineSpec, vehicleId?: string): EngineECUSettings {
  // Launch control starts enabled so holding "Старт" keeps sensible revs.
  const defaults = { ...engine.ecu, launchControlEnabled: true };
  try {
    const raw = window.localStorage.getItem(getVehicleStorageKey("ecu", vehicleId));
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return defaults;
    }
    return normalizeEngineECUSettings(engine, parsed as Partial<EngineECUSettings>);
  } catch (error) {
    console.warn("[Rothmans Racing] Could not load ECU calibration:", error);
    return defaults;
  }
}

export function saveEngineECUSettings(settings: EngineECUSettings, vehicleId = loadSelectedVehicleId()): void {
  try {
    window.localStorage.setItem(getVehicleStorageKey("ecu", vehicleId), JSON.stringify(settings));
    updatePersistedVehicleBuild(vehicleId, (build) => {
      build.engineSetup.ecu = { ...settings };
    });
  } catch (error) {
    console.warn("[Rothmans Racing] Could not save ECU calibration:", error);
  }
}
