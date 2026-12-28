/** Drives the estimate runs for the parts screen off the main thread. */
import { applyNitrousPressure, buildVehicleWithParts, estimateDragRun, getVehicleById } from "@rothmans/shared";
import type { RunJob, RunTimes } from "../state/runTimes";

self.onmessage = (event: MessageEvent<RunJob>): void => {
  const { key, vehicleId, partIds, cooling, nitrousBar } = event.data;
  try {
    // Factory gearing and ECU base map, so parts are compared like for like.
    const built = buildVehicleWithParts(getVehicleById(vehicleId)!, partIds).vehicle;
    const vehicle = nitrousBar === undefined ? built : applyNitrousPressure(built, nitrousBar);
    const times: RunTimes = { time: estimateDragRun(vehicle, 500).timeS };
    if (cooling) {
      const long = estimateDragRun(vehicle, 1000);
      times.time1000 = long.timeS;
      times.coolantC = long.peakCoolantC;
      times.oilC = long.peakOilC;
    }
    self.postMessage({ key, times });
  } catch (error) {
    console.warn("[Rothmans Racing] Could not estimate a build:", error);
    self.postMessage({ key, times: null });
  }
};
