import { normalizeEngineECUSettings } from "@rothmans/shared";
import type { EngineECUSettings, EngineSpec } from "@rothmans/shared";

import { getVehicleStorageKey } from "./selectedVehicle";

export function loadEngineECUSettings(engine: EngineSpec): EngineECUSettings {
  try {
    const raw = window.localStorage.getItem(getVehicleStorageKey("ecu"));
    if (!raw) return { ...engine.ecu };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ...engine.ecu };
    }
    return normalizeEngineECUSettings(engine, parsed as Partial<EngineECUSettings>);
  } catch (error) {
    console.warn("[Rothmans Racing] Could not load ECU calibration:", error);
    return { ...engine.ecu };
  }
}

export function saveEngineECUSettings(settings: EngineECUSettings): void {
  try {
    window.localStorage.setItem(getVehicleStorageKey("ecu"), JSON.stringify(settings));
  } catch (error) {
    console.warn("[Rothmans Racing] Could not save ECU calibration:", error);
  }
}
