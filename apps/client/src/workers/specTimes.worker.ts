/** Times one already built car off the main thread, for the gearbox and chassis screens. */
import { estimateDragRun } from "@rothmans/shared";
import type { VehicleSpec } from "@rothmans/shared";

self.onmessage = (event: MessageEvent<{ id: number; vehicle: VehicleSpec; distances: readonly number[] }>): void => {
  const { id, vehicle, distances } = event.data;
  try {
    self.postMessage({ id, times: distances.map((distance) => estimateDragRun(vehicle, distance).timeS) });
  } catch (error) {
    console.warn("[Rothmans Racing] Could not estimate a setup:", error);
    self.postMessage({ id, times: null });
  }
};
