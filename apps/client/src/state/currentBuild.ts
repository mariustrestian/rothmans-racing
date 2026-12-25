import { applyChassisTuning, applyCondition, applyTransmissionTuning, buildVehicleWithParts, getVehicleById } from "@rothmans/shared";
import type { VehicleSpec } from "@rothmans/shared";
import { loadCareer, loadInstalledPartIds } from "./career";
import { loadChassisTuning } from "./chassisStorage";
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
  const set = applyChassisTuning(tuned, loadChassisTuning(tuned));
  const condition = loadCareer()?.cars[set.id]?.condition;
  return condition ? applyCondition(set, condition) : set;
}

/** The car as built and tuned, without wear: what career rivals are matched against. */
export function loadBalanceVehicle(): VehicleSpec {
  const vehicle = loadBuiltVehicle();
  const tuned = applyTransmissionTuning(vehicle, {
    ...loadTransmissionTuning(vehicle),
    clutchTorqueCapacityNm: vehicle.transmission.clutchTorqueCapacityNm,
  });
  return applyChassisTuning(tuned, loadChassisTuning(tuned));
}

/** An owned car as it stands today: parts, calibration and wear. Used in network races. */
export function buildRaceCar(vehicleId: string): VehicleSpec {
  const base = structuredClone(getVehicleById(vehicleId)!);
  const vehicle = buildVehicleWithParts(base, loadInstalledPartIds(vehicleId)).vehicle;
  vehicle.engine.ecu = loadEngineECUSettings(vehicle.engine, vehicleId);
  const tuned = applyTransmissionTuning(vehicle, {
    ...loadTransmissionTuning(vehicle),
    clutchTorqueCapacityNm: vehicle.transmission.clutchTorqueCapacityNm,
  });
  const set = applyChassisTuning(tuned, loadChassisTuning(tuned));
  const condition = loadCareer()?.cars[vehicleId]?.condition;
  return condition ? applyCondition(set, condition) : set;
}
