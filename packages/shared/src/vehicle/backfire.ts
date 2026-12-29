/**
 * Exhaust pops and flames: which cars have them and the moments they fire.
 * Looks and sound only; nothing here changes how a car drives.
 */
import { getEnginePart } from "./partsCatalog.js";
import type { VehicleSpec } from "./types.js";

/** Engines that already pop as they leave the factory. */
const LOUD_FROM_FACTORY = new Set([
  "mitsubishi-4g63-20-turbo", "subaru-ej205-20-boxer", "nissan-rb25det-neo-25-i6", "gm-lt1-62-v8",
  "ford-trinity-58-supercharged-v8", "amg-m159-62-v8", "amg-m177-40-v8", "mercedes-m256-30-i6",
  "bmw-s63b44t4-44-v8", "audi-crdb-40tfsi-v8", "lamborghini-l539-52-v10",
]);

/** 0 = never pops, 1 = the wildest. Diesels and ordinary stock cars stay quiet. */
export function backfireLevel(vehicle: VehicleSpec, partIds: readonly string[]): number {
  if (vehicle.engine.fuelSystem.fuelDensityKgL > 0.8) return 0;
  const fitted = new Set(partIds.map((id) => getEnginePart(id)?.category));
  const level = (LOUD_FROM_FACTORY.has(vehicle.engine.id) ? 0.6 : 0)
    + (fitted.has("exhaust") ? 0.45 : 0)
    + (fitted.has("induction") && vehicle.engine.turbocharger ? 0.25 : 0)
    + (fitted.has("camshaft") ? 0.2 : 0);
  return Math.min(1, level);
}

export interface BackfireState {
  throttle: number;
  shifting: boolean;
  /** Seconds of popping left after lifting off. */
  burstS: number;
  /** Seconds until the next pop of a burst or on the limiter. */
  waitS: number;
}

export interface BackfireFrame {
  rpm: number;
  redlineRpm: number;
  throttle: number;
  shifting: boolean;
  /** On the rev limiter or held by launch control. */
  limiter: boolean;
}

export const createBackfireState = (): BackfireState => ({ throttle: 0, shifting: false, burstS: 0, waitS: 0 });

/** Advances one frame and returns the strength of a pop that fires now, or 0. */
export function stepBackfire(
  state: BackfireState, level: number, frame: BackfireFrame, dt: number, random: () => number = Math.random,
): number {
  const wasOn = state.throttle > 0.6;
  const lifted = wasOn && frame.throttle < 0.2 && frame.rpm > frame.redlineRpm * 0.5;
  const upshift = frame.shifting && !state.shifting && frame.rpm > frame.redlineRpm * 0.65
    && (wasOn || frame.throttle > 0.6);
  state.throttle = frame.throttle;
  state.shifting = frame.shifting;
  if (level <= 0) return 0;

  if (lifted) {
    state.burstS = 0.3 + 0.7 * level;
    state.waitS = 0.05;
  }
  // Back on the pedal: the unburnt fuel is gone.
  if (frame.throttle > 0.6) state.burstS = 0;
  if (upshift) return level;

  // A held pedal at idle revs has nothing to bang with.
  const onLimiter = frame.limiter && frame.throttle > 0.5 && frame.rpm > frame.redlineRpm * 0.4;
  state.waitS = Math.max(0, state.waitS - dt);
  const burst = state.burstS > 0;
  state.burstS = Math.max(0, state.burstS - dt);
  if ((!burst && !onLimiter) || state.waitS > 0) return 0;
  // Stronger setups pop more often.
  state.waitS = (0.07 + random() * 0.16) * (1.6 - 0.6 * level);
  return level * (0.45 + random() * 0.45);
}
