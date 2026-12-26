import assert from "node:assert/strict";
import test from "node:test";
import { VEHICLE_CATALOG, createPowertrainState, stepPowertrain } from "../dist/index.js";

const environment = { roadSurface: "dusty-asphalt", ambientTemperatureC: 20 };
const toyota = VEHICLE_CATALOG.find((car) => car.id === "toyota-corolla-e120-3zzfe");

function run(state, controls, frames, visit = () => {}) {
  for (let i = 0; i < frames; i += 1) {
    stepPowertrain(toyota, state, controls, environment, 1 / 60);
    visit();
  }
}

function stage() {
  const state = createPowertrainState(toyota);
  run(state, { throttle: 1, brake: 1, clutchEngagement: 0, launchRpmLimit: 4000 }, 180);
  return state;
}

const launch = { throttle: 1, brake: 0, clutchEngagement: 1 };

test("dumping the clutch spins the driven wheels, then they grip again", () => {
  const state = stage();
  assert.equal(state.wheelSlipMps, 0);
  let maxSlip = 0;
  run(state, launch, 360, () => { maxSlip = Math.max(maxSlip, state.wheelSlipMps); });
  assert.ok(maxSlip > 2, `expected wheelspin, got ${maxSlip} m/s`);
  assert.equal(state.wheelSlipMps, 0);
});

test("lifting off and pressing the clutch ends wheelspin", () => {
  const state = stage();
  run(state, launch, 30);
  assert.ok(state.wheelSlipMps > 0);
  run(state, { throttle: 0, brake: 0, clutchEngagement: 0 }, 90);
  assert.equal(state.wheelSlipMps, 0);
});
