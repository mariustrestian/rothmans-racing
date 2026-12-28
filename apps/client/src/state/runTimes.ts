export interface RunTimes {
  time: number;
  time1000?: number;
  /** Peak temperatures over 1000 m, only worked out for cooling parts. */
  coolantC?: number;
  oilC?: number;
}

export interface RunJob {
  key: string; vehicleId: string; partIds: string[];
  /** Also drive 1000 m, for temperatures and the longer time. */
  cooling: boolean;
  nitrousBar?: number;
}

const done = new Map<string, RunTimes>();
let queue: RunJob[] = [];
let busy: RunJob | null = null;
let worker: Worker | null = null;
let listener: () => void = () => undefined;

export const runKey = (vehicleId: string, partIds: readonly string[], cooling: boolean): string =>
  `${vehicleId}|${[...partIds].sort().join()}|${cooling ? "c" : ""}`;

export const knownRun = (key: string): RunTimes | undefined => done.get(key);

function next(): void {
  if (busy) return;
  const job = queue.shift();
  if (!job) return;
  if (done.has(job.key)) { next(); return; }
  if (!worker) {
    worker = new Worker(new URL("../workers/runTimes.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<{ key: string; times: RunTimes | null }>): void => {
      busy = null;
      if (event.data.times) done.set(event.data.key, event.data.times);
      listener();
      next();
    };
  }
  busy = job;
  worker.postMessage(job);
}

/**
 * Replaces whatever was waiting with the runs the screen needs now, in order.
 * `onResult` is called each time one of them arrives.
 */
export function requestRuns(jobs: RunJob[], onResult: () => void): void {
  listener = onResult;
  queue = jobs.filter((job) => !done.has(job.key) && job.key !== busy?.key);
  next();
}
