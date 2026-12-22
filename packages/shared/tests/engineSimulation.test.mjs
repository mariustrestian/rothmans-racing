import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateEnginePoint,
  createEngineDynoCurve,
  buildVehicleWithParts,
  checkEnginePartCompatibility,
  installEnginePart,
  removeEnginePart,
  prototypeTurboCoupe,
  summarizeVehicle,
  validateVehicleSpec,
  applyEngineECUSettings,
  normalizeEngineECUSettings,
} from "../dist/index.js";

test("prototype vehicle passes the vehicle schema validation", () => {
  assert.doesNotThrow(() => validateVehicleSpec(prototypeTurboCoupe));
});

test("dyno curve returns finite, non-negative values over the engine range", () => {
  const curve = createEngineDynoCurve(prototypeTurboCoupe.engine, 250);
  assert.ok(curve.length > 10);
  assert.equal(curve[0].rpm, 1_000);
  assert.equal(curve.at(-1).rpm, prototypeTurboCoupe.engine.geometry.redlineRpm);

  for (const point of curve) {
    assert.ok(Number.isFinite(point.torqueNm) && point.torqueNm >= 0);
    assert.ok(Number.isFinite(point.powerHp) && point.powerHp >= 0);
    assert.ok(Number.isFinite(point.boostBar) && point.boostBar >= 0);
  }
});

test("power is derived consistently from torque and engine speed", () => {
  const point = calculateEnginePoint(prototypeTurboCoupe.engine, 4_500);
  const expectedKw = point.torqueNm * (point.rpm * 2 * Math.PI / 60) / 1_000;
  assert.ok(Math.abs(point.powerKw - expectedKw) < 0.000001);
});

test("vehicle summary exposes peak values and operating mass", () => {
  const summary = summarizeVehicle(prototypeTurboCoupe);
  assert.ok(summary.peakPower.powerHp > 0);
  assert.ok(summary.peakTorque.torqueNm > 0);
  assert.equal(summary.totalMassKg, 1_427);
});

test("invalid engine geometry is rejected", () => {
  const invalid = structuredClone(prototypeTurboCoupe);
  invalid.engine.geometry.redlineRpm = invalid.engine.geometry.idleRpm;
  assert.throws(() => validateVehicleSpec(invalid), /Redline RPM/);
});

test("boost and injector flow changes affect the calculated engine output", () => {
  const baseEngine = structuredClone(prototypeTurboCoupe.engine);
  const basePoint = calculateEnginePoint(baseEngine, 3_500);

  const reducedBoostEngine = structuredClone(baseEngine);
  reducedBoostEngine.turbocharger.maxBoostBar = 0.35;
  reducedBoostEngine.ecu.boostTargetBar = 0.35;
  const reducedBoostPoint = calculateEnginePoint(reducedBoostEngine, 3_500);

  const restrictedFuelEngine = structuredClone(baseEngine);
  restrictedFuelEngine.fuelSystem.injectorFlowCcMin = 180;
  const restrictedFuelPoint = calculateEnginePoint(restrictedFuelEngine, 3_500);

  assert.ok(reducedBoostPoint.torqueNm < basePoint.torqueNm);
  assert.ok(restrictedFuelPoint.torqueNm < basePoint.torqueNm);
  assert.equal(restrictedFuelPoint.limitReason, "fuel-system");
});


test("lower ambient pressure reduces engine output at altitude", () => {
  const seaLevelPoint = calculateEnginePoint(prototypeTurboCoupe.engine, 3_500, 25, 101_325);
  const altitudePoint = calculateEnginePoint(prototypeTurboCoupe.engine, 3_500, 25, 80_000);
  assert.ok(altitudePoint.torqueNm < seaLevelPoint.torqueNm);
});


test("engine parts apply real effects to the vehicle and dyno model", () => {
  const base = summarizeVehicle(prototypeTurboCoupe);
  let installed = [];
  installed = installEnginePart(prototypeTurboCoupe, installed, "turbo-gtx2867r");
  installed = installEnginePart(prototypeTurboCoupe, installed, "forged-bottom-end");
  installed = installEnginePart(prototypeTurboCoupe, installed, "injectors-750cc");
  const build = buildVehicleWithParts(prototypeTurboCoupe, installed);
  const modified = summarizeVehicle(build.vehicle);

  assert.equal(build.installedParts.length, 3);
  assert.equal(build.vehicle.engine.turbocharger.maxBoostBar, 1.25);
  assert.equal(build.vehicle.engine.maximumBMEPBar, 24);
  assert.equal(build.vehicle.engine.fuelSystem.injectorFlowCcMin, 750);
  assert.ok(modified.peakPower.powerHp > base.peakPower.powerHp);
  assert.ok(modified.totalMassKg > base.totalMassKg);
});

test("one part per category is enforced and removing a part restores the base build", () => {
  const withTurbo = installEnginePart(prototypeTurboCoupe, [], "turbo-gtx2867r");
  const withoutTurbo = removeEnginePart(withTurbo, "turbo-gtx2867r");
  const build = buildVehicleWithParts(prototypeTurboCoupe, withoutTurbo);
  assert.deepEqual(withoutTurbo, []);
  assert.equal(build.vehicle.engine.turbocharger.maxBoostBar, prototypeTurboCoupe.engine.turbocharger.maxBoostBar);
  assert.equal(build.addedMassKg, 0);
});

test("turbo-only components are rejected by naturally aspirated engines", () => {
  const naturallyAspirated = structuredClone(prototypeTurboCoupe);
  naturallyAspirated.engine.induction = "naturally-aspirated";
  delete naturallyAspirated.engine.turbocharger;
  const result = checkEnginePartCompatibility(naturallyAspirated, {
    id: "turbo-gtx2867r",
    name: "test turbo",
    manufacturer: "test",
    category: "turbocharger",
    description: "test",
    technicalEffect: "test",
    weightDeltaKg: 0,
    referencePriceCredits: 0,
    compatibility: { induction: ["turbocharged"] },
    effects: {},
  });
  assert.equal(result.compatible, false);
  assert.match(result.reason ?? "", /Requires turbocharged/);
});


test("ECU boost target is an active limit below the turbo hardware ceiling", () => {
  const baseEngine = structuredClone(prototypeTurboCoupe.engine);
  const basePoint = calculateEnginePoint(baseEngine, 4_000);
  const tunedEngine = applyEngineECUSettings(baseEngine, { ...baseEngine.ecu, boostTargetBar: 0.35 });
  const tunedPoint = calculateEnginePoint(tunedEngine, 4_000);
  assert.ok(tunedPoint.boostBar <= 0.35 + 1e-9);
  assert.ok(tunedPoint.torqueNm < basePoint.torqueNm);
});

test("ECU rev limiter caps the dyno curve below the mechanical redline", () => {
  const engine = structuredClone(prototypeTurboCoupe.engine);
  const tunedEngine = applyEngineECUSettings(engine, { ...engine.ecu, revLimiterRpm: 6_200, launchControlRpm: 4_000 });
  const curve = createEngineDynoCurve(tunedEngine, 250);
  assert.equal(curve.at(-1).rpm, 6_200);
  assert.equal(calculateEnginePoint(tunedEngine, 7_000).rpm, 6_200);
});

test("excessive high-load ignition advance increases knock risk and reduces torque", () => {
  const engine = structuredClone(prototypeTurboCoupe.engine);
  const safe = calculateEnginePoint(engine, 4_500);
  const advancedEngine = applyEngineECUSettings(engine, { ...engine.ecu, highLoadIgnitionAdvanceDeg: 36 });
  const advanced = calculateEnginePoint(advancedEngine, 4_500);
  assert.ok(advanced.knockRisk > safe.knockRisk);
  assert.ok(advanced.torqueNm < safe.torqueNm);
});

test("stored ECU values are clamped to the installed hardware limits", () => {
  const engine = structuredClone(prototypeTurboCoupe.engine);
  const normalized = normalizeEngineECUSettings(engine, {
    boostTargetBar: 4,
    targetLambda: 0.2,
    highLoadIgnitionAdvanceDeg: 90,
    revLimiterRpm: 9_000,
    launchControlEnabled: true,
    launchControlRpm: 9_000,
  });
  assert.equal(normalized.boostTargetBar, engine.turbocharger.maxBoostBar);
  assert.equal(normalized.targetLambda, 0.65);
  assert.equal(normalized.highLoadIgnitionAdvanceDeg, 40);
  assert.equal(normalized.revLimiterRpm, engine.geometry.redlineRpm);
  assert.ok(normalized.launchControlRpm < normalized.revLimiterRpm);
});
