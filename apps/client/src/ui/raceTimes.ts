import { estimateDragRun } from "@rothmans/shared";
import type { VehicleSpec } from "@rothmans/shared";
import { formatNumber, h } from "./dom";
import { stat } from "./widgets";

const DISTANCES = [500, 1000] as const;

/** Estimated run times for both race distances, compared with the factory settings. */
export function raceTimes(factory: VehicleSpec, current: () => VehicleSpec): { element: HTMLElement; update: () => void } {
  const factoryTimes = DISTANCES.map((distance) => estimateDragRun(factory, distance).timeS);
  const element = h("dl", { class: "stats" });
  const show = (): void => {
    const vehicle = current();
    element.replaceChildren(...DISTANCES.map((distance, index) => {
      const time = estimateDragRun(vehicle, distance).timeS;
      const delta = time - factoryTimes[index]!;
      const sign = delta > 0.005 ? "+" : delta < -0.005 ? "−" : "±";
      return stat(`${distance} м`, formatNumber(time, 2), "с", `${sign}${formatNumber(Math.abs(delta), 2)} с к заводским`);
    }));
  };
  let pending = 0;
  show();
  return {
    element,
    // Each update drives whole runs, so wait for the slider to rest.
    update: () => {
      window.clearTimeout(pending);
      pending = window.setTimeout(show, 250);
    },
  };
}
