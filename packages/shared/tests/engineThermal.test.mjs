import assert from "node:assert/strict";
import test from "node:test";
import {
  createEngineThermalState, stepEngineThermal, thermalTorqueFactor, getVehicleById,
} from "../dist/index.js";

const engine = getVehicleById("bmw-m5-f90-s63b44t4").engine;

function soak(target, seconds, shaftPowerKw, speedMps) {
  let state = createEngineThermalState(target);
  for (let i = 0; i < seconds * 10; i += 1) {
    state = stepEngineThermal(target, state,
      { shaftPowerKw, rpm: 5_000, speedMps, ambientTemperatureC: 20, dtSeconds: 0.1 });
  }
  return state;
}

test("a single run at full power does not overheat a healthy engine", () => {
  const state = soak(engine, 30, 440, 40);
  assert.equal(thermalTorqueFactor(engine, state), 1);
});

test("a small radiator overheats under sustained load and loses torque", () => {
  const weak = { ...engine, cooling: { radiatorKwPerK: 1 } };
  const state = soak(weak, 120, 440, 10);
  assert.ok(state.coolantTemperatureC > soak(engine, 120, 440, 10).coolantTemperatureC);
  assert.ok(thermalTorqueFactor(weak, state) < 1);
});

test("heat thins the oil", () => {
  assert.ok(soak(engine, 120, 440, 10).oilPressureBar < soak(engine, 1, 0, 0).oilPressureBar);
});

test("road speed helps the radiator", () => {
  const weak = { ...engine, cooling: { radiatorKwPerK: 3 } };
  assert.ok(soak(weak, 120, 300, 30).coolantTemperatureC < soak(weak, 120, 300, 0).coolantTemperatureC);
});

test("cooling parts lower temperatures on a hard-run turbo build", async () => {
  const { buildVehicleWithParts, estimateDragRun } = await import("../dist/index.js");
  const base = getVehicleById("volkswagen-touareg-7l-32-v6");
  const run = (parts) => estimateDragRun(buildVehicleWithParts(base, parts).vehicle, 1000);
  const hot = run(["turbo-kit-race"]);
  const cooled = run(["turbo-kit-race", "radiator-aluminium", "oil-cooler"]);
  assert.ok(cooled.peakOilC < hot.peakOilC - 3);
  assert.ok(cooled.peakCoolantC <= hot.peakCoolantC);
});

test("bigger injectors do not enlarge the factory radiator", async () => {
  const { buildVehicleWithParts } = await import("../dist/index.js");
  const base = getVehicleById("lada-2114-21114");
  const radiator = (parts) => buildVehicleWithParts(base, parts).vehicle.engine.cooling.radiatorKwPerK;
  assert.equal(radiator(["injectors-750cc"]), radiator([]));
});
