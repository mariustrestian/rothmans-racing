import { applyTransmissionTuning, buildVehicleWithParts } from "@rothmans/shared";
import type { VehicleSpec } from "@rothmans/shared";
import { loadEngineECUSettings } from "./ecuStorage";
import { getSelectedVehicle } from "./selectedVehicle";
import { loadTransmissionTuning } from "./transmissionStorage";
import { loadInstalledPartIds } from "./vehicleBuildStorage";

/** The selected car with its fitted parts, ECU calibration and gearbox settings. */
export function loadCurrentVehicle(): VehicleSpec {
  const vehicle = buildVehicleWithParts(getSelectedVehicle(), loadInstalledPartIds()).vehicle;
  vehicle.engine.ecu = loadEngineECUSettings(vehicle.engine);
  return applyTransmissionTuning(vehicle, loadTransmissionTuning(vehicle));
}
