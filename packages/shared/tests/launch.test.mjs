import assert from "node:assert/strict";
import test from "node:test";
import { createPowertrainState, estimateDragRun, getVehicleById, stepPowertrain } from "../dist/index.js";

/** 500 m time with launch control set to a share of the redline. */
function timeAt(id, share) {
  const car = structuredClone(getVehicleById(id));
  car.engine.ecu.launchControlRpm = Math.round(car.engine.geometry.redlineRpm * share);
  return estimateDragRun(car, 500).timeS;
}

test("too many launch revs cost a powerful car time and too few cost a weak one", () => {
  assert.ok(timeAt("nissan-skyline-r34-25gt-turbo-rb25det", 0.4) < timeAt("nissan-skyline-r34-25gt-turbo-rb25det", 0.9) - 0.1);
  assert.ok(timeAt("lada-2114-21114", 0.8) < timeAt("lada-2114-21114", 0.3) - 0.3);
});

test("launch control holds its revs after the start until the clutch catches up", () => {
  const car = getVehicleById("lada-2114-21114");
  const state = createPowertrainState(car);
  const environment = { roadSurface: "prepared-drag-strip", ambientTemperatureC: 20 };
  const step = (controls, frames) => {
    for (let i = 0; i < frames; i += 1) stepPowertrain(car, state, controls, environment, 1 / 60);
  };
  step({ throttle: 1, brake: 1, clutchEngagement: 0, launchRpmLimit: 3500 }, 120);
  step({ throttle: 1, brake: 0, clutchEngagement: 0 }, 60);
  assert.ok(state.engineRpm < 3700, `revs ran away: ${state.engineRpm}`);
  step({ throttle: 1, brake: 0, clutchEngagement: 1 }, 600);
  assert.equal(state.launchHoldRpm, undefined);
});
