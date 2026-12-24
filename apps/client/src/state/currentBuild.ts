import { applyCondition, applyTransmissionTuning, buildVehicleWithParts, getVehicleById } from "@rothmans/shared";
import type { GarageRule, VehicleSpec } from "@rothmans/shared";
import { loadCareer, loadInstalledPartIds } from "./career";
import { loadEngineECUSettings } from "./ecuStorage";
import { getSelectedVehicle } from "./selectedVehicle";
import { loadTransmissionTuning } from "./transmissionStorage";

/** The selected car with its fitted parts and ECU, before gearbox settings and wear. */
export function loadBuiltVehicle(): VehicleSpec {
  const base = getSelectedVehicle();
  const vehicle = buildVehicleWithParts(base, loadInstalledPartIds(base.id)).vehicle;
  vehicle.engine.ecu = loadEngineECUSettings(vehicle.engine);
  return vehicle;
}

export function loadCurrentVehicle(): VehicleSpec {
  const vehicle = loadBuiltVehicle();
  // Clutch capacity comes from the fitted clutch, not from a saved slider value.
  const tuned = applyTransmissionTuning(vehicle, {
    ...loadTransmissionTuning(vehicle),
    clutchTorqueCapacityNm: vehicle.transmission.clutchTorqueCapacityNm,
  });
  const condition = loadCareer()?.cars[tuned.id]?.condition;
  return condition ? applyCondition(tuned, condition) : tuned;
}

/**
 * The car for a friendly network race. Wear is ignored, so nobody is punished for playing.
 * "stock" is the factory car, "own" adds the player's parts and calibration.
 */
export function buildForFriendRace(vehicleId: string, garage: GarageRule): VehicleSpec {
  const base = structuredClone(getVehicleById(vehicleId)!);
  if (garage === "stock") {
    base.engine.ecu = { ...base.engine.ecu, launchControlEnabled: true };
    return base;
  }
  const vehicle = buildVehicleWithParts(base, loadInstalledPartIds(vehicleId)).vehicle;
  vehicle.engine.ecu = loadEngineECUSettings(vehicle.engine, vehicleId);
  return applyTransmissionTuning(vehicle, {
    ...loadTransmissionTuning(vehicle),
    clutchTorqueCapacityNm: vehicle.transmission.clutchTorqueCapacityNm,
  });
}
