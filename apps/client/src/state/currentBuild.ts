import { applyCondition, applyTransmissionTuning, buildVehicleWithParts } from "@rothmans/shared";
import type { VehicleSpec } from "@rothmans/shared";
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
