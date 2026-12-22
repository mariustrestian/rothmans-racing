import { VEHICLE_CATALOG, getVehicleById } from "@rothmans/shared";
import type { VehicleSpec } from "@rothmans/shared";

const KEY = "rothmans-racing:selected-vehicle:v1";
const DEFAULT_ID = VEHICLE_CATALOG[0]!.id;

export function loadSelectedVehicleId(): string {
  try {
    const id = window.localStorage.getItem(KEY);
    return id && getVehicleById(id) ? id : DEFAULT_ID;
  } catch { return DEFAULT_ID; }
}

export function saveSelectedVehicleId(id: string): void {
  if (!getVehicleById(id)) return;
  try { window.localStorage.setItem(KEY, id); } catch (error) {
    console.warn("[Rothmans Racing] Could not save selected vehicle:", error);
  }
}

export function getSelectedVehicle(): VehicleSpec {
  const vehicle = getVehicleById(loadSelectedVehicleId()) ?? VEHICLE_CATALOG[0]!;
  return JSON.parse(JSON.stringify(vehicle)) as VehicleSpec;
}

export function getVehicleStorageKey(namespace: string, vehicleId = loadSelectedVehicleId()): string {
  return `rothmans-racing:${namespace}:${vehicleId}:v1`;
}
