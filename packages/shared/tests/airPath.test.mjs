import assert from "node:assert/strict";
import test from "node:test";
import { buildVehicleWithParts, calculateEnginePoint, getVehicleById } from "../dist/index.js";

const car = getVehicleById("honda-civic-ek4-vti-b16a2");
const power = (ids, rpm = 7_000) => calculateEnginePoint(buildVehicleWithParts(car, ids).vehicle.engine, rpm).powerHp;

test("the factory air path does not restrict the factory engine", () => {
  assert.equal(power([]), calculateEnginePoint(car.engine, 7_000).powerHp);
});

test("a turbo kit breathes better through a freer intake and exhaust", () => {
  const kit = buildVehicleWithParts(car, ["turbo-kit-race"]).vehicle.engine;
  const open = { ...kit, airPath: undefined };
  assert.ok(calculateEnginePoint(kit, 7_000).airMassFlowKgS < calculateEnginePoint(open, 7_000).airMassFlowKgS);
  const flowing = buildVehicleWithParts(car, ["turbo-kit-race", "cold-air-intake", "sport-exhaust"]).vehicle.engine;
  assert.ok(flowing.airPath.exhaustCapacityKgS > kit.airPath.exhaustCapacityKgS);
  assert.ok(flowing.airPath.intakeCapacityKgS > kit.airPath.intakeCapacityKgS);
});
