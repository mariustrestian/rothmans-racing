import { VEHICLE_CATALOG } from "@rothmans/shared";

import { getVehicleStorageKey } from "./selectedVehicle";
import { updatePersistedVehicleBuild } from "./vehicleBuildStorage";

const DONE_KEY = "rothmans-racing:launch-revs:v1";

/**
 * Launch revs did next to nothing before, so saved calibrations carry the old,
 * low factory figure. Move them to the new one once.
 */
export function refreshLaunchRevs(): void {
  try {
    if (window.localStorage.getItem(DONE_KEY)) return;
    for (const { id, engine } of VEHICLE_CATALOG) {
      const launchControlRpm = engine.ecu.launchControlRpm;
      updatePersistedVehicleBuild(id, (build) => { build.engineSetup.ecu.launchControlRpm = launchControlRpm; });
      const key = getVehicleStorageKey("ecu", id);
      const raw = window.localStorage.getItem(key);
      if (raw) window.localStorage.setItem(key, JSON.stringify({ ...JSON.parse(raw), launchControlRpm }));
    }
    window.localStorage.setItem(DONE_KEY, "1");
  } catch (error) {
    console.warn("[Rothmans Racing] Could not refresh launch revs:", error);
  }
}
