import assert from "node:assert/strict";
import test from "node:test";
import { VEHICLE_CATALOG, estimateDragRun } from "../dist/index.js";

test("spare clutch capacity adds no drive force", () => {
  for (const car of VEHICLE_CATALOG) {
    const strong = structuredClone(car);
    strong.transmission.clutchTorqueCapacityNm = 2_000;
    const gain = estimateDragRun(car, 500).timeS - estimateDragRun(strong, 500).timeS;
    assert.ok(gain < 0.6, `${car.id}: a 2000 Nm clutch gained ${gain.toFixed(2)} s`);
  }
});
