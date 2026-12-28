import assert from "node:assert/strict";
import test from "node:test";
import { VEHICLE_CATALOG, applyChassisTuning, estimateDragRun, getDefaultChassisTuning } from "../dist/index.js";

test("soft driven tyres help a powerful car off the line, but not without limit", () => {
  const car = VEHICLE_CATALOG.find((item) => item.id === "ford-shelby-gt500-2013-trinity");
  const factory = getDefaultChassisTuning(car);
  const time = (rearPressureKpa) =>
    estimateDragRun(applyChassisTuning(car, { ...factory, rearPressureKpa }), 500).timeS;
  const stock = time(factory.rearPressureKpa);
  assert.ok(time(factory.rearPressureKpa * 0.85) < stock - 0.1);
  assert.ok(time(120) > stock);
});
