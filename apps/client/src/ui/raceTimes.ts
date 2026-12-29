import type { VehicleSpec } from "@rothmans/shared";
import { formatNumber, h } from "./dom";
import { stat } from "./widgets";

const DISTANCES = [500, 1000] as const;

type Reply = { id: number; times: number[] | null };
let worker: Worker | null = null;
let lastId = 0;
const waiting = new Map<number, (times: number[] | null) => void>();

/** Runs take about 0.1 s each on a desktop, so they are driven in a worker. */
function timesOf(vehicle: VehicleSpec): Promise<number[] | null> {
  if (!worker) {
    worker = new Worker(new URL("../workers/specTimes.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<Reply>): void => {
      waiting.get(event.data.id)?.(event.data.times);
      waiting.delete(event.data.id);
    };
  }
  const id = ++lastId;
  worker.postMessage({ id, vehicle, distances: DISTANCES });
  return new Promise((resolve) => waiting.set(id, resolve));
}

/** Estimated run times for both race distances, compared with the factory settings. */
export function raceTimes(factory: VehicleSpec, current: () => VehicleSpec): { element: HTMLElement; update: () => void } {
  const element = h("dl", { class: "stats" }, ...DISTANCES.map((distance) => stat(`${distance} м`, "…", "с")));
  const factoryTimes = timesOf(factory);
  let latest = 0;
  const show = async (): Promise<void> => {
    const request = ++latest;
    const [base, times] = await Promise.all([factoryTimes, timesOf(current())]);
    // A newer setting is already on its way.
    if (request !== latest || !base || !times) return;
    element.replaceChildren(...DISTANCES.map((distance, index) => {
      const delta = times[index]! - base[index]!;
      const sign = delta > 0.005 ? "+" : delta < -0.005 ? "−" : "±";
      return stat(`${distance} м`, formatNumber(times[index]!, 2), "с", `${sign}${formatNumber(Math.abs(delta), 2)} с к заводским`);
    }));
  };
  let pending = 0;
  void show();
  return {
    element,
    // Each update drives whole runs, so wait for the slider to rest.
    update: () => {
      window.clearTimeout(pending);
      pending = window.setTimeout(() => void show(), 250);
    },
  };
}
