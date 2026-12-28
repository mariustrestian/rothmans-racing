import assert from "node:assert/strict";
import test from "node:test";
import { VEHICLE_CATALOG, createCarCondition, explainWear, wearAfterRun } from "../dist/index.js";

const run = (extra = {}) => ({
  distanceM: 500, limiterS: 0, wheelspinS: 0, nitrousS: 0, throttleShifts: 0, maxClutchTemperatureC: 60, ...extra,
});

test("overheating wears the engine and the driver is told why", () => {
  const car = VEHICLE_CATALOG[0];
  const before = createCarCondition(0, 30, () => 0.5);
  const clean = wearAfterRun(car, before, run()).condition;
  const hot = wearAfterRun(car, before, run({ overheatS: 8 })).condition;
  assert.ok(hot.engine < clean.engine - 0.02);
  assert.deepEqual(explainWear(before, clean, run()), []);
  assert.deepEqual(explainWear(before, hot, run({ overheatS: 8 }))[0].causes, ["overheat"]);
});
