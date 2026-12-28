import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../dist/index.js";

const car = S.buildVehicleWithParts(S.getVehicleById("bmw-e36-325i-m50b25"), ["nitrous-shot-100"]).vehicle;

test("bottle pressure trades spray time for power", () => {
  const low = S.applyNitrousPressure(car, 45);
  const high = S.applyNitrousPressure(car, 85);
  assert.ok(low.nitrous.powerKw < car.nitrous.powerKw && low.nitrous.durationS > car.nitrous.durationS);
  assert.ok(high.nitrous.powerKw > car.nitrous.powerKw && high.nitrous.durationS < car.nitrous.durationS);
  for (const tuned of [low, high]) {
    assert.ok(Math.abs(tuned.nitrous.powerKw * tuned.nitrous.durationS
      - car.nitrous.powerKw * car.nitrous.durationS) < 1e-6);
  }
  assert.equal(S.applyNitrousPressure(car, 500).nitrous.pressureBar, 85);
});
