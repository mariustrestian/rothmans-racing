import {
  buildVehicleWithParts,
  createVehicleBuildFromLegacy,
  getEnginePart,
  getVehicleById,
  resolveVehicleBuild,
} from "@rothmans/shared";
import type { VehicleBuild, VehicleBuildResolutionOptions, VehicleSpec } from "@rothmans/shared";
import { loadCareer, loadInstalledPartIds } from "./career";
import { loadChassisTuning } from "./chassisStorage";
import { loadEngineECUSettings } from "./ecuStorage";
import { getSelectedVehicle } from "./selectedVehicle";
import { loadTransmissionTuning } from "./transmissionStorage";
import { readPersistedVehicleBuild, savePersistedVehicleBuild } from "./vehicleBuildStorage";

/**
 * Canonical v1 is read first. When absent, the legacy career and tuning stores
 * are converted once and the complete build is persisted for subsequent reads.
 */
function loadVehicleBuild(vehicle: VehicleSpec): VehicleBuild {
  let canonicalReadFailed = false;
  try {
    const persisted = readPersistedVehicleBuild(vehicle);
    if (persisted) return persisted;
  } catch (error) {
    // Never overwrite an unreadable or newer schema record with an older build.
    canonicalReadFailed = true;
    console.warn("[Rothmans Racing] Canonical build could not be read; using legacy state:", error);
  }

  const installedPartIds = loadInstalledPartIds(vehicle.id);
  const supportedPartIds = installedPartIds.filter((id) => getEnginePart(id));
  const partsVehicle = buildVehicleWithParts(vehicle, supportedPartIds).vehicle;
  const transmission = loadTransmissionTuning(partsVehicle);
  const migrated = createVehicleBuildFromLegacy(vehicle, {
    installedPartIds,
    ecu: loadEngineECUSettings(partsVehicle.engine, vehicle.id),
    // Clutch capacity is hardware-defined, not a persisted slider value.
    transmission: {
      ...transmission,
      clutchTorqueCapacityNm: partsVehicle.transmission.clutchTorqueCapacityNm,
    },
    chassis: loadChassisTuning(partsVehicle),
    condition: loadCareer()?.cars[vehicle.id]?.condition,
  });

  if (!canonicalReadFailed) savePersistedVehicleBuild(migrated);
  return migrated;
}

function resolve(
  vehicle: VehicleSpec,
  options: VehicleBuildResolutionOptions,
): VehicleSpec {
  return resolveVehicleBuild(vehicle, loadVehicleBuild(vehicle), options).vehicle;
}

/** The selected car with its fitted parts and ECU, before gearbox settings and wear. */
export function loadBuiltVehicle(): VehicleSpec {
  return resolve(getSelectedVehicle(), {
    applyTransmissionSetup: false,
    applyChassisSetup: false,
    applyCondition: false,
  });
}

export function loadCurrentVehicle(): VehicleSpec {
  return resolve(getSelectedVehicle(), {
    applyTransmissionSetup: true,
    applyChassisSetup: true,
    applyCondition: true,
  });
}

/** The car as built and tuned, without wear: what career rivals are matched against. */
export function loadBalanceVehicle(): VehicleSpec {
  return resolve(getSelectedVehicle(), {
    applyTransmissionSetup: true,
    applyChassisSetup: true,
    applyCondition: false,
  });
}

/** An owned car as it stands today: parts, calibration and wear. Used in network races. */
export function buildRaceCar(vehicleId: string): VehicleSpec {
  const base = getVehicleById(vehicleId);
  if (!base) throw new Error(`Unknown vehicle: ${vehicleId}`);
  return resolve(base, {
    applyTransmissionSetup: true,
    applyChassisSetup: true,
    applyCondition: true,
  });
}
