import {
  buildVehicleWithParts,
  createVehicleBuildFromLegacy,
  getVehicleById,
  resolveVehicleBuild,
} from "@rothmans/shared";
import type { VehicleBuild, VehicleBuildResolutionOptions, VehicleSpec } from "@rothmans/shared";
import { loadCareer, loadInstalledPartIds } from "./career";
import { loadChassisTuning } from "./chassisStorage";
import { loadEngineECUSettings } from "./ecuStorage";
import { getSelectedVehicle } from "./selectedVehicle";
import { loadTransmissionTuning } from "./transmissionStorage";

/**
 * Transitional adapter: legacy localStorage namespaces remain writable by the
 * existing screens, but every runtime vehicle snapshot now passes through the
 * shared VehicleBuild resolver. This is the seam used by the next persistence
 * migration step; no consumer should compose part effects itself.
 */
function loadVehicleBuild(vehicle: VehicleSpec): VehicleBuild {
  const installedPartIds = loadInstalledPartIds(vehicle.id);
  const partsVehicle = buildVehicleWithParts(vehicle, installedPartIds).vehicle;
  const transmission = loadTransmissionTuning(partsVehicle);

  return createVehicleBuildFromLegacy(vehicle, {
    installedPartIds,
    ecu: loadEngineECUSettings(partsVehicle.engine, vehicle.id),
    // Clutch capacity is a property of the fitted clutch, never a stale slider.
    transmission: {
      ...transmission,
      clutchTorqueCapacityNm: partsVehicle.transmission.clutchTorqueCapacityNm,
    },
    chassis: loadChassisTuning(partsVehicle),
    condition: loadCareer()?.cars[vehicle.id]?.condition,
  });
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
