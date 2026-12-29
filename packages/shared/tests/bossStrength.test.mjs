import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../dist/index.js";

const STRONG = ["kristian", "winchester", "gosling", "dracula", "foma"];
const boss = (id) => S.getDriver(`boss-${id}`);
const run = (vehicle, driver, distance) =>
  S.simulateRun(vehicle, S.createDriverPlan(vehicle, driver.personality, driver.skill, () => 0.5), distance);

test("the last five bosses are far stronger than the first five", () => {
  for (const [id, limit] of [["kristian", 15.8], ["winchester", 15.1], ["gosling", 14.2], ["dracula", 13.5], ["foma", 12.9]]) {
    assert.ok(run(S.buildDriverVehicle(boss(id)), boss(id), 500) < limit, id);
  }
});

test("Foma can still be beaten: a fully worked Evo is quicker over both distances", () => {
  // Bought for 12 000 RC plus about 78 000 RC of parts, stock tuning, 0.6 s reaction.
  const parts = [
    "intercooler-compact", "cold-air-intake", "high-compression-pistons", "lithium-battery", "sequential-gearbox",
    "carbon-driveshaft", "polycarbonate-windows", "carbon-hood", "nitrous-shot-200", "carbon-seat", "weight-stage-3",
    "forged-wheels", "big-bore-kit", "fuel-pressure-regulator-400", "tyres-drag-pro", "forged-race-internals",
    "injectors-750cc", "sport-exhaust", "clutch-race", "cylinder-head-big-valve", "fuel-pump-340", "camshaft-stage-3",
  ];
  const base = S.getVehicleById("mitsubishi-lancer-evo-viii-4g63");
  const fitted = parts.reduce((ids, id) => S.installEnginePart(base, ids, id), []);
  const car = structuredClone(S.buildVehicleWithParts(base, fitted).vehicle);
  car.engine.ecu.launchControlEnabled = true;
  const foma = S.buildDriverVehicle(boss("foma"));
  for (const distance of [500, 1000]) {
    assert.ok(S.referenceTime(car, distance) < run(foma, boss("foma"), distance), String(distance));
  }
});

test("only the last five bosses carry a tune of their own", () => {
  assert.deepEqual(S.DRIVERS.filter((driver) => driver.tune).map((driver) => driver.id), STRONG.map((id) => `boss-${id}`));
});
