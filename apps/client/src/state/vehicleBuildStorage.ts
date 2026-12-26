import {
  getVehicleById,
  migrateVehicleBuild,
  validateVehicleBuild,
} from "@rothmans/shared";
import type { VehicleBuild, VehicleSpec } from "@rothmans/shared";

const keyFor = (vehicleId: string): string =>
  `rothmans-racing:vehicle-build:${vehicleId}:v1`;

/** Reads the canonical record, upgrading an older embedded schema when needed. */
export function readPersistedVehicleBuild(vehicle: VehicleSpec): VehicleBuild | null {
  const raw = window.localStorage.getItem(keyFor(vehicle.id));
  if (!raw) return null;

  const migration = migrateVehicleBuild(vehicle, JSON.parse(raw));
  if (migration.migrated) {
    savePersistedVehicleBuild(migration.build);
  }
  return migration.build;
}

/** Writes one complete build snapshot. The legacy stores remain compatibility mirrors during rollout. */
export function savePersistedVehicleBuild(build: VehicleBuild): boolean {
  const vehicle = getVehicleById(build.vehicleId);
  if (!vehicle) return false;
  const errors = validateVehicleBuild(build, vehicle).filter((issue) => issue.severity === "error");
  if (errors.length) {
    console.warn("[Rothmans Racing] Refusing to save an invalid vehicle build:", errors);
    return false;
  }

  try {
    window.localStorage.setItem(keyFor(build.vehicleId), JSON.stringify(build));
    return true;
  } catch (error) {
    console.warn("[Rothmans Racing] Could not save canonical vehicle build:", error);
    return false;
  }
}

/**
 * Applies a narrow update only when a canonical record already exists.
 * A missing record is left missing so the first read can migrate from legacy
 * stores without inventing defaults in a write-path.
 */
export function updatePersistedVehicleBuild(
  vehicleId: string,
  update: (build: VehicleBuild) => void,
): boolean {
  const vehicle = getVehicleById(vehicleId);
  if (!vehicle) return false;

  try {
    const raw = window.localStorage.getItem(keyFor(vehicleId));
    if (!raw) return false;
    const migration = migrateVehicleBuild(vehicle, JSON.parse(raw));
    const build = migration.build;
    update(build);
    return savePersistedVehicleBuild(build);
  } catch (error) {
    console.warn("[Rothmans Racing] Could not update canonical vehicle build:", error);
    return false;
  }
}

/** Forces the next read to rebuild from the still-supported legacy mirrors. */
export function invalidatePersistedVehicleBuild(vehicleId: string): void {
  try {
    window.localStorage.removeItem(keyFor(vehicleId));
  } catch (error) {
    console.warn("[Rothmans Racing] Could not invalidate canonical vehicle build:", error);
  }
}
