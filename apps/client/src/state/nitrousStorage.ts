import { clampNitrousPressure } from "@rothmans/shared";
import { getVehicleStorageKey } from "./selectedVehicle";

export function loadNitrousPressure(vehicleId: string): number {
  try {
    const raw = window.localStorage.getItem(getVehicleStorageKey("nitrous", vehicleId));
    return clampNitrousPressure(raw === null ? undefined : Number(raw));
  } catch {
    return clampNitrousPressure(undefined);
  }
}

export function saveNitrousPressure(vehicleId: string, bar: number): void {
  try {
    window.localStorage.setItem(getVehicleStorageKey("nitrous", vehicleId), String(clampNitrousPressure(bar)));
  } catch (error) {
    console.warn("[Rothmans Racing] Could not save nitrous pressure:", error);
  }
}
