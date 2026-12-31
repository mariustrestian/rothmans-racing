import {
  createPowertrainState,
  recommendedUpshiftRpm,
  stepPowertrain,
  updateAutomaticShifting,
  type PowertrainEnvironment,
} from "./powertrain.js";
import type { VehicleSpec } from "./types.js";

export interface DragRunEstimate {
  timeS: number;
  zeroTo100S: number | null;
  trapKph: number;
  peakCoolantC: number;
  peakOilC: number;
}

const STEP_S = 1 / 60;

/**
 * Ways a good driver leaves the line. A single fixed launch made the estimate
 * jump by half a second on a tiny change of torque, so a weaker tune could look
 * faster; the best of several runs is far steadier.
 */
const LAUNCHES = [
  // The race screen lets the clutch up this fast, so a player can match it.
  { clutchPerS: 2, easeOnSpin: false },
  { clutchPerS: 1, easeOnSpin: false },
  { clutchPerS: 0.7, easeOnSpin: true },
] as const;

/** The best clean automatic-driver pass on a prepared strip, used to compare builds. */
export function estimateDragRun(vehicle: VehicleSpec, distanceM = 500): DragRunEstimate {
  return LAUNCHES.map((launch) => simulateDragRun(vehicle, distanceM, launch))
    .reduce((best, run) => run.timeS < best.timeS ? run : best);
}

function simulateDragRun(
  vehicle: VehicleSpec,
  distanceM: number,
  launch: (typeof LAUNCHES)[number],
): DragRunEstimate {
  const environment: PowertrainEnvironment = { roadSurface: "prepared-drag-strip", ambientTemperatureC: 20 };
  const state = createPowertrainState(vehicle, 20);
  const upshiftRpm = recommendedUpshiftRpm(vehicle);
  const launchRpmLimit = vehicle.engine.ecu.launchControlRpm;
  for (let i = 0; i < 120; i += 1) {
    stepPowertrain(vehicle, state, { throttle: 1, brake: 1, clutchEngagement: 0, launchRpmLimit }, environment, STEP_S);
  }
  let time = 0;
  let clutch = 0;
  let zeroTo100S: number | null = null;
  let peakCoolantC = state.thermal.coolantTemperatureC;
  let peakOilC = state.thermal.oilTemperatureC;
  while (state.dynamics.distanceM < distanceM && time < 90) {
    updateAutomaticShifting(vehicle, state, upshiftRpm);
    clutch = Math.min(1, clutch + STEP_S * launch.clutchPerS);
    const throttle = launch.easeOnSpin ? Math.min(1, Math.max(0.3, 1 - (state.wheelSlipMps - 0.8) / 3)) : 1;
    stepPowertrain(vehicle, state,
      { throttle, brake: 0, clutchEngagement: clutch, nitrous: state.gearIndex >= 1 }, environment, STEP_S);
    time += STEP_S;
    peakCoolantC = Math.max(peakCoolantC, state.thermal.coolantTemperatureC);
    peakOilC = Math.max(peakOilC, state.thermal.oilTemperatureC);
    if (zeroTo100S === null && state.dynamics.speedMps >= 100 / 3.6) zeroTo100S = time;
  }
  const speed = state.dynamics.speedMps;
  const overshoot = speed > 0 ? Math.max(0, state.dynamics.distanceM - distanceM) / speed : 0;
  return { timeS: time - overshoot, zeroTo100S, trapKph: speed * 3.6, peakCoolantC, peakOilC };
}
