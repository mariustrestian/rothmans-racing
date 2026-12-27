import assert from "node:assert/strict";
import test from "node:test";
import { VEHICLE_CATALOG, applyEngineECUSettings, summarizeVehicle } from "../dist/index.js";

test("enriching a diesel gives no free power and it never knocks", () => {
  const car = VEHICLE_CATALOG.find((item) => item.id === "dacia-duster-i-k9k");
  const power = (targetLambda) => {
    const engine = applyEngineECUSettings(car.engine, { ...car.engine.ecu, targetLambda });
    const { peakPower } = summarizeVehicle({ ...car, engine });
    assert.equal(peakPower.knockRisk, 0);
    return peakPower.powerHp;
  };
  assert.ok(Math.abs(power(0.9) - power(1.1)) < 0.5);
});
