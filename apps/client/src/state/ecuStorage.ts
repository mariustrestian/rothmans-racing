import { getVehicleById, normalizeEngineECUSettings } from "@rothmans/shared";
import type { EngineECUSettings, EngineSpec } from "@rothmans/shared";

import { getVehicleStorageKey, loadSelectedVehicleId } from "./selectedVehicle";
import { readPersistedVehicleBuild, updatePersistedVehicleBuild } from "./vehicleBuildStorage";

export function loadEngineECUSettings(engine: EngineSpec, vehicleId?: string): EngineECUSettings {
  // Launch control starts enabled so holding "Старт" keeps sensible revs.
  const defaults = { ...engine.ecu, launchControlEnabled: true };
  const id = vehicleId ?? loadSelectedVehicleId();
  const base = getVehicleById(id);
  if (base) {
    try {
      const persisted = readPersistedVehicleBuild(base);
      if (persisted) return normalizeEngineECUSettings(engine, persisted.engineSetup.ecu);
    } catch (error) {
      console.warn("[Rothmans Racing] Could not read canonical ECU calibration:", error);
    }
  }
  try {
    const raw = window.localStorage.getItem(getVehicleStorageKey("ecu", id));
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
    updatePersistedVehicleBuild(vehicleId, (build) => {
      build.engineSetup.ecu = { ...settings };
    });
    window.localStorage.setItem(getVehicleStorageKey("ecu", vehicleId), JSON.stringify(settings));
  } catch (error) {
    console.warn("[Rothmans Racing] Could not save ECU calibration:", error);
  }
}
