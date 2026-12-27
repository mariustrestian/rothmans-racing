import assert from "node:assert/strict";
import test from "node:test";
import { VEHICLE_CATALOG, estimateDragRun } from "../dist/index.js";

test("more torque never makes the estimate much slower", () => {
  for (const car of VEHICLE_CATALOG) {
    let previous = Number.POSITIVE_INFINITY;
    for (const torqueScale of [0.94, 1, 1.06, 1.12]) {
      const { timeS } = estimateDragRun({ ...car, torqueScale }, 500);
      assert.ok(timeS < previous + 0.3, `${car.id} x${torqueScale}: ${previous} -> ${timeS}`);
      previous = timeS;
    }
  }
});
