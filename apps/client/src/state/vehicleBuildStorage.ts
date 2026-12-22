import { getEnginePart } from "@rothmans/shared";
import { getVehicleStorageKey } from "./selectedVehicle";

export function loadInstalledPartIds(): string[] {
  try {
    const raw = window.localStorage.getItem(getVehicleStorageKey("build"));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((value): value is string => typeof value === "string" && getEnginePart(value) !== undefined))];
  } catch (error) {
    console.warn("[Rothmans Racing] Could not load vehicle build:", error);
    return [];
  }
}

export function saveInstalledPartIds(partIds: readonly string[]): void {
  try { window.localStorage.setItem(getVehicleStorageKey("build"), JSON.stringify(partIds)); }
  catch (error) { console.warn("[Rothmans Racing] Could not save vehicle build:", error); }
}
