import assert from "node:assert/strict";
import test from "node:test";
import {
  VEHICLE_CATALOG, applyCondition, createCarCondition, estimateDragRun, wearAfterRun,
} from "../dist/index.js";

const mercedes = VEHICLE_CATALOG[1];
const clean = { distanceM: 500, limiterS: 0, wheelspinS: 0, nitrousS: 0, throttleShifts: 0, maxClutchTemperatureC: 40 };
const random = () => 0.5;
const fresh = () => createCarCondition(100_000, 40, random);

test("a run adds mileage, burns fuel and wears consumables", () => {
  const { condition } = wearAfterRun(mercedes, fresh(), clean, random);
  assert.equal(condition.odometerKm, 100_005);
  assert.equal(condition.fuelL, 37.5);
  for (const key of ["oil", "coolant", "tyres", "clutch", "engine"]) assert.ok(condition[key] < 1, key);
});

test("shifting with the throttle held wears the clutch much faster", () => {
  const gentle = wearAfterRun(mercedes, fresh(), clean, random).condition.clutch;
  const rough = wearAfterRun(mercedes, fresh(), { ...clean, throttleShifts: 4 }, random).condition.clutch;
  assert.ok(1 - rough > (1 - gentle) * 10);
});

test("breakdowns arrive every 10 to 20 gentle races", () => {
  for (const roll of [0, 0.5, 0.999]) {
    let condition = createCarCondition(0, 60, () => roll);
    let races = 0;
    while (!condition.fault) {
      condition = wearAfterRun(mercedes, condition, clean, () => roll).condition;
      races += 1;
    }
    assert.ok(races >= 10 && races <= 20, String(races));
  }
});

test("worn parts and faults make the car slower without altering the original", () => {
  const stock = estimateDragRun(applyCondition(mercedes, fresh())).timeS;
  for (const change of [{ engine: 0.3 }, { tyres: 0 }, { fault: "misfire" }, { fault: "puncture" }, { coolant: 0.1 }]) {
    const time = estimateDragRun(applyCondition(mercedes, { ...fresh(), ...change })).timeS;
    assert.ok(time > stock + 0.05, `${JSON.stringify(change)}: ${time} vs ${stock}`);
  }
  assert.equal(mercedes.engine.condition.health, 1);
});


test("turbo overspeed and overboost add engine wear", () => {
  const turbo = VEHICLE_CATALOG.find((vehicle) => vehicle.engine.turbocharger);
  assert.ok(turbo, "catalogue should contain a turbocharged car");
  const baseline = wearAfterRun(turbo, fresh(), clean, random).condition.engine;
  const abused = wearAfterRun(turbo, fresh(), {
    ...clean, turboOverspeedS: 2, turboOverboostS: 3,
  }, random).condition.engine;
  assert.ok(abused < baseline);
});

test("severe turbo overspeed makes boost-leak more likely", () => {
  const turbo = VEHICLE_CATALOG.find((vehicle) => vehicle.engine.turbocharger);
  assert.ok(turbo, "catalogue should contain a turbocharged car");
  const before = { ...fresh(), faultClock: 9, faultAt: 10 };
  const { condition } = wearAfterRun(turbo, before, {
    ...clean, turboOverspeedS: 20,
  }, () => 0.999);
  assert.equal(condition.fault, "boost-leak");
});

test("a knocking calibration wears the engine and a stock one does not", async () => {
  const { knockDamageSeverity, applyEngineECUSettings } = await import("../dist/index.js");
  for (const vehicle of VEHICLE_CATALOG) assert.equal(knockDamageSeverity(vehicle.engine), 0, vehicle.id);
  const car = VEHICLE_CATALOG.find((vehicle) => vehicle.id === "mitsubishi-lancer-evo-viii-4g63");
  const lean = applyEngineECUSettings(car.engine, { ...car.engine.ecu, targetLambda: 1.1 });
  const advanced = applyEngineECUSettings(car.engine, { ...car.engine.ecu, highLoadIgnitionAdvanceDeg: 34 });
  assert.ok(knockDamageSeverity(lean) > 0);
  assert.ok(knockDamageSeverity(advanced) > 0);
  const safe = wearAfterRun(car, fresh(), clean, () => 0.5).condition.engine;
  const knocking = wearAfterRun(car, fresh(), { ...clean, knockS: 10 }, () => 0.5).condition.engine;
  assert.ok(knocking < safe);
});
