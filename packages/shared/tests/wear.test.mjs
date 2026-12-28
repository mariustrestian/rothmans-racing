import assert from "node:assert/strict";
import test from "node:test";
import {
  VEHICLE_CATALOG, applyCondition, createCarCondition, dueFault, estimateDragRun, repairCost, repairFault,
  runawayChance, wearAfterRun, isDiesel,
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

/** Races until something breaks, repairing each time, over many breakdowns. */
function racesPerBreakdown(run) {
  let seed = 7;
  const roll = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
  let condition = createCarCondition(0, 60, roll);
  let broken = 0;
  for (let race = 0; race < 600; race += 1) {
    const result = wearAfterRun(mercedes, condition, run, roll);
    condition = result.condition;
    Object.assign(condition, { oil: 1, coolant: 1, tyres: 1, clutch: 1, engine: 1 });
    if (result.newFault) {
      broken += 1;
      repairFault(condition, result.newFault);
    }
  }
  return 600 / broken;
}

test("gentle driving breaks something now and then, rough driving much more often", () => {
  const gentle = racesPerBreakdown(clean);
  const rough = racesPerBreakdown({ ...clean, limiterS: 3, wheelspinS: 4, throttleShifts: 3 });
  assert.ok(gentle >= 4 && gentle <= 9, `gentle: ${gentle}`);
  assert.ok(rough < gentle / 2, `rough: ${rough}`);
});

test("a system pushed over its limit breaks during the run, not before", () => {
  const before = fresh();
  before.stress.tyres = before.limits.tyres - 0.1;
  assert.equal(dueFault(mercedes, before, { ...clean, distanceM: 10 }, random), null);
  assert.equal(dueFault(mercedes, before, { ...clean, distanceM: 100, wheelspinS: 8 }, random), "puncture");
  assert.equal(wearAfterRun(mercedes, before, { ...clean, brokeInRace: "puncture" }, random).newFault, "puncture");
});

test("a fault left unrepaired turns serious, slower and dearer", () => {
  let condition = { ...fresh(), faults: [{ id: "misfire", severity: 1, races: 0 }] };
  const light = estimateDragRun(applyCondition(mercedes, condition)).timeS;
  const lightCost = repairCost(condition.faults[0]);
  let worsened = [];
  for (let race = 0; race < 3; race += 1) ({ condition, worsened } = wearAfterRun(mercedes, condition, clean, random));
  assert.deepEqual(worsened, ["misfire"]);
  assert.equal(condition.faults[0].severity, 2);
  assert.ok(repairCost(condition.faults[0]) > lightCost * 2);
  assert.ok(estimateDragRun(applyCondition(mercedes, { ...fresh(), faults: condition.faults })).timeS > light);
});

test("only turbodiesels run away, and a leaking turbo makes it likelier", () => {
  const diesel = VEHICLE_CATALOG.find(isDiesel);
  assert.ok(diesel, "catalogue should contain a diesel");
  assert.equal(runawayChance(mercedes, fresh()), 0);
  const healthy = runawayChance(diesel, fresh());
  assert.ok(healthy > 0 && healthy < 0.1);
  assert.ok(runawayChance(diesel, { ...fresh(), faults: [{ id: "turbo-seal", severity: 2, races: 3 }] }) > healthy * 5);
});

test("a runaway that is not stopped destroys the engine", () => {
  const diesel = VEHICLE_CATALOG.find(isDiesel);
  const saved = wearAfterRun(diesel, fresh(), { ...clean, runawayStopped: true }, random).condition;
  assert.deepEqual(saved.faults.map((f) => f.id), ["turbo-seal"]);
  const blown = wearAfterRun(diesel, fresh(), { ...clean, engineBlown: true }, random).condition;
  assert.ok(blown.faults.some((f) => f.id === "blown-engine"));
  repairFault(blown, "blown-engine");
  assert.equal(blown.engine, 1);
  assert.deepEqual(blown.faults, []);
});

test("worn parts and faults make the car slower without altering the original", () => {
  const stock = estimateDragRun(applyCondition(mercedes, fresh())).timeS;
  for (const change of [{ engine: 0.3 }, { tyres: 0 }, { faults: [{ id: "misfire", severity: 1, races: 0 }] },
    { faults: [{ id: "puncture", severity: 1, races: 0 }] }, { coolant: 0.1 }]) {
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

test("severe turbo overspeed breaks the turbo side", () => {
  const turbo = VEHICLE_CATALOG.find((vehicle) => vehicle.engine.turbocharger && !isDiesel(vehicle));
  assert.ok(turbo, "catalogue should contain a turbocharged car");
  const before = fresh();
  before.stress.turbo = 0.5;
  const { condition } = wearAfterRun(turbo, before, { ...clean, turboOverspeedS: 20 }, () => 0);
  assert.deepEqual(condition.faults.map((f) => f.id), ["boost-leak"]);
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
