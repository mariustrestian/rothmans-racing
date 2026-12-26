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

/** A clean automatic-driver pass on a prepared strip, used to compare builds. */
export function estimateDragRun(vehicle: VehicleSpec, distanceM = 500): DragRunEstimate {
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
    clutch = Math.min(1, clutch + STEP_S * 2);
    stepPowertrain(vehicle, state,
      { throttle: 1, brake: 0, clutchEngagement: clutch, nitrous: state.gearIndex >= 1 }, environment, STEP_S);
    time += STEP_S;
    peakCoolantC = Math.max(peakCoolantC, state.thermal.coolantTemperatureC);
    peakOilC = Math.max(peakOilC, state.thermal.oilTemperatureC);
    if (zeroTo100S === null && state.dynamics.speedMps >= 100 / 3.6) zeroTo100S = time;
  }
  const speed = state.dynamics.speedMps;
  const overshoot = speed > 0 ? Math.max(0, state.dynamics.distanceM - distanceM) / speed : 0;
  return { timeS: time - overshoot, zeroTo100S, trapKph: speed * 3.6, peakCoolantC, peakOilC };
}
