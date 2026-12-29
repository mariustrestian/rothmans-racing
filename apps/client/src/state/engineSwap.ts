import { invalidatePersistedVehicleBuild } from "./vehicleBuildStorage";
import { getVehicleStorageKey } from "./selectedVehicle";

/** Cars whose petrol engine was replaced by a diesel while keeping their save id. */
const DIESEL_SWAPS = [
  "audi-100-c4-23e-aar", "volkswagen-passat-b5-18t-aeb", "renault-scenic-3-16-k4m", "volkswagen-touareg-7l-32-v6",
];
const DONE_KEY = "rothmans-racing:diesel-swap:v1";

/** A petrol calibration must not end up on the diesel: drop it once. */
export function forgetPetrolTunes(): void {
  try {
    if (window.localStorage.getItem(DONE_KEY)) return;
    for (const id of DIESEL_SWAPS) {
      window.localStorage.removeItem(getVehicleStorageKey("ecu", id));
      invalidatePersistedVehicleBuild(id);
    }
    window.localStorage.setItem(DONE_KEY, "1");
  } catch (error) {
    console.warn("[Rothmans Racing] Could not reset calibrations after the engine swap:", error);
  }
}
