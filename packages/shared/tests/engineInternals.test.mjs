import test from "node:test";
import assert from "node:assert/strict";
import {
  applyEngineECUSettings,
  calculateEnginePoint,
  createEngineDynoCurve,
  createPowertrainState,
  getRevLimitRpm,
  getEngineRotationalInertiaKgM2,
  calculateConnectingRodLoadAtCrankAngle,
  calculateEngineMechanicalLoads,
  updateEngineComponentConditions,
  updateEngineComponentConditionsFromExposure,
  VEHICLE_CATALOG,
  stepPowertrain,
  normalizeEngineECUSettings,
  prototypeTurboCoupe,
  resolveEngineMechanicalLimits,
  validateVehicleSpec,
} from "../dist/index.js";

const provenance = {
  kind: "estimated",
  reference: "Unit-test estimate; not a manufacturer specification",
};

function component(instanceId) {
  return { instanceId };
}

function withInternals() {
  const vehicle = structuredClone(prototypeTurboCoupe);
  const cylinders = vehicle.engine.geometry.cylinders;
  vehicle.engine.internals = {
    block: component("block-1"),
    pistons: Array.from({ length: cylinders }, (_, index) => component(`piston-${index + 1}`)),
    connectingRods: Array.from({ length: cylinders }, (_, index) => component(`rod-${index + 1}`)),
    crankshaft: component("crankshaft-1"),
    mainBearings: Array.from({ length: 5 }, (_, index) => component(`main-bearing-${index + 1}`)),
    rodBearings: Array.from({ length: cylinders }, (_, index) => component(`rod-bearing-${index + 1}`)),
  };
  return vehicle;
}

test("engine internals allow explicit instance-level parts without inventing missing specifications", () => {
  const vehicle = withInternals();
  assert.doesNotThrow(() => validateVehicleSpec(vehicle));
});

test("engine internal physical values require field-level provenance", () => {
  const vehicle = withInternals();
  vehicle.engine.internals.pistons[0].massKg = { value: 0.42, provenance };
  assert.doesNotThrow(() => validateVehicleSpec(vehicle));

  vehicle.engine.internals.pistons[0].massKg = { value: 0.42, provenance: { kind: "estimated", reference: " " } };
  assert.throws(() => validateVehicleSpec(vehicle), /non-empty reference/);
});

test("engine internals require one piston, rod and rod-bearing set per cylinder", () => {
  const vehicle = withInternals();
  vehicle.engine.internals.pistons.pop();
  assert.throws(() => validateVehicleSpec(vehicle), /exactly one piston per cylinder/);

  const another = withInternals();
  another.engine.internals.connectingRods.pop();
  assert.throws(() => validateVehicleSpec(another), /exactly one connecting rod per cylinder/);
});

test("engine internal instance IDs must be unique and physical masses positive", () => {
  const vehicle = withInternals();
  vehicle.engine.internals.crankshaft.instanceId = "block-1";
  assert.throws(() => validateVehicleSpec(vehicle), /Duplicate engine component instanceId/);

  const another = withInternals();
  another.engine.internals.block.massKg = { value: 0, provenance };
  assert.throws(() => validateVehicleSpec(another), /mass must be a finite number greater than zero/);
});

test("engine component geometry validates signed piston crown-volume deltas", () => {
  const vehicle = withInternals();
  vehicle.engine.internals.pistons[0].crownVolumeDeltaCc = { value: -3.2, provenance };
  assert.doesNotThrow(() => validateVehicleSpec(vehicle));

  vehicle.engine.internals.pistons[0].crownVolumeDeltaCc = { value: 80, provenance };
  assert.throws(() => validateVehicleSpec(vehicle), /between -50 and 50 cc/);
});

test("the lowest component BMEP rating becomes the active engine mechanical limit", () => {
  const vehicle = withInternals();
  vehicle.engine.maximumBMEPBar = 40;
  vehicle.engine.internals.block.maximumBMEPBar = { value: 18, provenance };
  vehicle.engine.internals.pistons[1].maximumBMEPBar = { value: 16, provenance };
  vehicle.engine.internals.connectingRods[0].maximumBMEPBar = { value: 17, provenance };

  const limits = resolveEngineMechanicalLimits(vehicle.engine);
  assert.equal(limits.maximumBMEPBar, 16);
  assert.deepEqual(limits.limitingComponentIds, ["piston-2"]);
});

test("component BMEP limits reduce calculated torque and identify the limiting hardware", () => {
  const vehicle = structuredClone(prototypeTurboCoupe);
  vehicle.engine.maximumBMEPBar = 40;
  const unrestricted = calculateEnginePoint(vehicle.engine, 4_500);

  const cylinders = vehicle.engine.geometry.cylinders;
  vehicle.engine.internals = {
    block: component("block-1"),
    pistons: Array.from({ length: cylinders }, (_, index) => component(`piston-${index + 1}`)),
    connectingRods: Array.from({ length: cylinders }, (_, index) => component(`rod-${index + 1}`)),
    crankshaft: component("crankshaft-1"),
    mainBearings: Array.from({ length: 5 }, (_, index) => component(`main-bearing-${index + 1}`)),
    rodBearings: Array.from({ length: cylinders }, (_, index) => component(`rod-bearing-${index + 1}`)),
  };
  vehicle.engine.internals.connectingRods[0].maximumBMEPBar = { value: 8, provenance };
  const restricted = calculateEnginePoint(vehicle.engine, 4_500);

  assert.ok(restricted.torqueNm < unrestricted.torqueNm);
  assert.equal(restricted.limitReason, "mechanical");
  assert.deepEqual(restricted.mechanicalLimitComponentIds, ["rod-1"]);
});

test("equal component BMEP limits report all limiting instances in stable order", () => {
  const vehicle = withInternals();
  vehicle.engine.maximumBMEPBar = 35;
  vehicle.engine.internals.block.maximumBMEPBar = { value: 18, provenance };
  vehicle.engine.internals.pistons[2].maximumBMEPBar = { value: 18, provenance };
  vehicle.engine.internals.rodBearings[0].maximumBMEPBar = { value: 18, provenance };

  const limits = resolveEngineMechanicalLimits(vehicle.engine);
  assert.equal(limits.maximumBMEPBar, 18);
  assert.deepEqual(limits.limitingComponentIds, ["block-1", "piston-3", "rod-bearing-1"]);
});

test("factory dyno calibration cannot raise torque above component mechanical capacity", () => {
  const vehicle = withInternals();
  vehicle.engine.maximumBMEPBar = 30;
  vehicle.engine.internals.connectingRods[0].maximumBMEPBar = { value: 8, provenance };
  vehicle.engine.factoryOutputCalibration = {
    ratedPeakPowerHp: 250,
    ratedPeakTorqueNm: 300,
    torqueScale: 2,
    rpmExponent: 0,
    referenceRpm: 1_000,
    peakTorqueRpm: 3_000,
    uncalibratedPeakTorqueNm: 200,
  };

  const point = calculateEnginePoint(vehicle.engine, 4_500);
  assert.ok(Math.abs(point.torqueNm - point.mechanicalLimitTorqueNm) < 1e-8);
  assert.equal(point.limitReason, "mechanical");
  assert.deepEqual(point.mechanicalLimitComponentIds, ["rod-1"]);
  assert.ok(point.powerKw < 300);
});

test("the lowest internal maximum RPM becomes the active mechanical redline", () => {
  const vehicle = withInternals();
  vehicle.engine.internals.block.maximumRpm = { value: 6_400, provenance };
  vehicle.engine.internals.pistons[1].maximumRpm = { value: 5_800, provenance };
  vehicle.engine.internals.connectingRods[0].maximumRpm = { value: 6_000, provenance };

  const limits = resolveEngineMechanicalLimits(vehicle.engine);
  assert.equal(limits.maximumRpm, 5_800);
  assert.deepEqual(limits.rpmLimitComponentIds, ["piston-2"]);
});

test("ECU normalization cannot exceed an internal component RPM rating", () => {
  const vehicle = withInternals();
  vehicle.engine.internals.connectingRods[0].maximumRpm = { value: 5_900, provenance };

  const normalized = normalizeEngineECUSettings(vehicle.engine, {
    ...vehicle.engine.ecu,
    revLimiterRpm: 9_000,
    launchControlRpm: 8_000,
  });
  assert.equal(normalized.revLimiterRpm, 5_900);
  assert.ok(normalized.launchControlRpm < normalized.revLimiterRpm);

  const applied = applyEngineECUSettings(vehicle.engine, normalized);
  assert.equal(applied.ecu.revLimiterRpm, 5_900);
});

test("the dyno and transient powertrain both obey internal component RPM limits", () => {
  const vehicle = withInternals();
  vehicle.engine.internals.connectingRods[0].maximumRpm = { value: 5_700, provenance };
  vehicle.engine = applyEngineECUSettings(vehicle.engine, {
    ...vehicle.engine.ecu,
    revLimiterRpm: 9_000,
  });

  const point = calculateEnginePoint(vehicle.engine, 8_000);
  assert.equal(point.rpm, 5_700);
  assert.equal(point.limitReason, "mechanical");
  assert.deepEqual(point.mechanicalRpmLimitComponentIds, ["rod-1"]);
  assert.equal(getRevLimitRpm(vehicle), 5_700);
  assert.equal(createEngineDynoCurve(vehicle.engine, 100).at(-1).rpm, 5_700);
});

test("engine validation rejects an ECU limiter above internal component RPM capacity", () => {
  const vehicle = withInternals();
  vehicle.engine.internals.pistons[0].maximumRpm = { value: 5_500, provenance };
  assert.throws(
    () => validateVehicleSpec(vehicle),
    /cannot exceed the lowest mechanical component RPM limit/,
  );
});

test("engine validation rejects an internal RPM limit too close to idle", () => {
  const vehicle = withInternals();
  vehicle.engine.internals.block.maximumRpm = {
    value: vehicle.engine.geometry.idleRpm + 300,
    provenance,
  };
  assert.throws(
    () => validateVehicleSpec(vehicle),
    /at least 500 RPM above idle/,
  );
});

test("the transient engine integrator never exceeds a fitted component RPM ceiling", () => {
  const vehicle = withInternals();
  vehicle.engine.internals.connectingRods[0].maximumRpm = { value: 3_000, provenance };
  vehicle.engine = applyEngineECUSettings(vehicle.engine, {
    ...vehicle.engine.ecu,
    revLimiterRpm: 9_000,
  });

  const state = createPowertrainState(vehicle);
  const controls = { throttle: 1, brake: 0, clutchEngagement: 0 };
  const environment = { roadSurface: "prepared-drag-strip", ambientTemperatureC: 20 };
  for (let frame = 0; frame < 360; frame += 1) {
    stepPowertrain(vehicle, state, controls, environment, 1 / 60);
  }

  assert.ok(state.engineRpm <= 3_000 + 1e-9, `engine oversped to ${state.engineRpm} RPM`);
});

test("detailed rotating assembly inertia replaces rather than double-counts the legacy aggregate", () => {
  const vehicle = withInternals();
  vehicle.engine.rotationalInertiaKgM2 = 0.9;
  vehicle.engine.internals.crankshaft.rotationalInertiaKgM2 = { value: 0.08, provenance };
  vehicle.engine.flywheelAndAccessoriesInertiaKgM2 = { value: 0.06, provenance };
  vehicle.engine.internals.pistons.forEach((piston) => {
    piston.massKg = { value: 0.45, provenance };
  });
  vehicle.engine.internals.connectingRods.forEach((rod) => {
    rod.massKg = { value: 0.62, provenance };
    rod.rotatingMassKg = { value: 0.34, provenance };
    rod.reciprocatingMassKg = { value: 0.28, provenance };
    rod.centerToCenterLengthMm = { value: 140, provenance };
  });

  const detailed = getEngineRotationalInertiaKgM2(vehicle.engine);
  assert.ok(detailed > 0.14 && detailed < 0.20, `unexpected detailed inertia: ${detailed}`);
  assert.ok(detailed < vehicle.engine.rotationalInertiaKgM2);
});

test("incomplete detailed rotating assembly falls back to legacy aggregate inertia", () => {
  const vehicle = withInternals();
  vehicle.engine.rotationalInertiaKgM2 = 0.23;
  vehicle.engine.internals.crankshaft.rotationalInertiaKgM2 = { value: 0.08, provenance };
  assert.equal(getEngineRotationalInertiaKgM2(vehicle.engine), 0.23);
});

test("connecting rod mass split cannot exceed total rod mass", () => {
  const vehicle = withInternals();
  const rod = vehicle.engine.internals.connectingRods[0];
  rod.massKg = { value: 0.5, provenance };
  rod.rotatingMassKg = { value: 0.3, provenance };
  rod.reciprocatingMassKg = { value: 0.25, provenance };
  assert.throws(() => validateVehicleSpec(vehicle), /cannot exceed total rod mass/);
});

test("connecting rod end masses must account for its complete measured mass", () => {
  const vehicle = withInternals();
  const rod = vehicle.engine.internals.connectingRods[0];
  rod.massKg = { value: 0.62, provenance };
  rod.rotatingMassKg = { value: 0.22, provenance };
  rod.reciprocatingMassKg = { value: 0.18, provenance };
  assert.throws(() => validateVehicleSpec(vehicle), /must account for the total rod mass within 2%/);
});

test("crankshaft stroke data must agree with installed engine geometry", () => {
  const vehicle = withInternals();
  vehicle.engine.internals.crankshaft.strokeMm = { value: vehicle.engine.geometry.strokeMm + 1, provenance };
  assert.throws(() => validateVehicleSpec(vehicle), /must match the installed engine geometry/);
});

test("greater detailed reciprocating mass produces greater equivalent crankshaft inertia", () => {
  const light = withInternals();
  const heavy = withInternals();

  for (const vehicle of [light, heavy]) {
    vehicle.engine.internals.crankshaft.rotationalInertiaKgM2 = { value: 0.04, provenance };
    vehicle.engine.flywheelAndAccessoriesInertiaKgM2 = { value: 0.02, provenance };
  }

  light.engine.internals.pistons.forEach((piston) => {
    piston.massKg = { value: 0.15, provenance };
  });
  light.engine.internals.connectingRods.forEach((rod) => {
    rod.massKg = { value: 0.3, provenance };
    rod.rotatingMassKg = { value: 0.15, provenance };
    rod.reciprocatingMassKg = { value: 0.15, provenance };
    rod.centerToCenterLengthMm = { value: 140, provenance };
  });

  heavy.engine.internals.pistons.forEach((piston) => {
    piston.massKg = { value: 0.8, provenance };
  });
  heavy.engine.internals.connectingRods.forEach((rod) => {
    rod.massKg = { value: 1.6, provenance };
    rod.rotatingMassKg = { value: 0.8, provenance };
    rod.reciprocatingMassKg = { value: 0.8, provenance };
    rod.centerToCenterLengthMm = { value: 140, provenance };
  });

  const lightInertia = getEngineRotationalInertiaKgM2(light.engine);
  const heavyInertia = getEngineRotationalInertiaKgM2(heavy.engine);

  assert.ok(lightInertia > 0);
  assert.ok(
    heavyInertia > lightInertia,
    `light assembly inertia is ${lightInertia.toFixed(5)} kg·m²; heavy assembly inertia is ${heavyInertia.toFixed(5)} kg·m²`,
  );
});


function configureReciprocatingMasses(vehicle) {
  vehicle.engine.internals.pistons.forEach((piston) => {
    piston.massKg = { value: 0.45, provenance };
  });
  vehicle.engine.internals.connectingRods.forEach((rod) => {
    rod.massKg = { value: 0.62, provenance };
    rod.rotatingMassKg = { value: 0.34, provenance };
    rod.reciprocatingMassKg = { value: 0.28, provenance };
    rod.centerToCenterLengthMm = { value: 140, provenance };
  });
}

test("connecting-rod load calculation reports unavailable when reciprocating data is incomplete", () => {
  const vehicle = withInternals();
  const result = calculateEngineMechanicalLoads(vehicle.engine, 6_000);
  assert.equal(result.available, false);
  assert.ok(result.missingComponentIds.length > 0);
  assert.equal(result.cylinders.length, 0);
});

test("inertial connecting-rod tensile load scales with the square of engine speed", () => {
  const vehicle = withInternals();
  configureReciprocatingMasses(vehicle);
  const low = calculateEngineMechanicalLoads(vehicle.engine, 3_000);
  const high = calculateEngineMechanicalLoads(vehicle.engine, 6_000);

  assert.equal(low.available, true);
  assert.equal(high.available, true);
  const lowPeak = Math.max(...low.cylinders.map((cylinder) => cylinder.peakTensileLoadN));
  const highPeak = Math.max(...high.cylinders.map((cylinder) => cylinder.peakTensileLoadN));
  assert.ok(lowPeak > 0);
  assert.ok(Math.abs(highPeak / lowPeak - 4) < 0.02);
  assert.equal(high.gasPressureIncluded, false);
});

test("explicit cylinder pressure adds compressive rod and piston-pin load", () => {
  const vehicle = withInternals();
  configureReciprocatingMasses(vehicle);
  const noPressure = calculateConnectingRodLoadAtCrankAngle(vehicle.engine, 4_000, 0, 90, 0);
  const fired = calculateConnectingRodLoadAtCrankAngle(vehicle.engine, 4_000, 0, 90, 8);

  assert.ok(fired.gasForceN > 0);
  assert.ok(fired.rodAxialForceN > noPressure.rodAxialForceN);
  assert.ok(fired.compressionLoadN > noPressure.compressionLoadN);
});

test("connecting-rod and piston load ratings produce per-component utilization diagnostics", () => {
  const vehicle = withInternals();
  configureReciprocatingMasses(vehicle);
  const baseline = calculateEngineMechanicalLoads(vehicle.engine, 6_000);
  assert.equal(baseline.available, true);
  const first = baseline.cylinders[0];
  vehicle.engine.internals.connectingRods[0].maximumTensileLoadN = {
    value: first.peakTensileLoadN / 2,
    provenance,
  };
  vehicle.engine.internals.connectingRods[0].maximumCompressiveLoadN = {
    value: first.peakCompressiveLoadN * 2,
    provenance,
  };
  vehicle.engine.internals.pistons[0].maximumAxialLoadN = {
    value: first.peakAxialLoadN / 2,
    provenance,
  };

  const rated = calculateEngineMechanicalLoads(vehicle.engine, 6_000);
  assert.equal(rated.available, true);
  assert.ok(rated.cylinders[0].tensileUtilization > 1);
  assert.ok(rated.cylinders[0].pistonAxialUtilization > 1);
  assert.ok(rated.exceededComponentIds.includes("rod-1"));
  assert.ok(rated.exceededComponentIds.includes("piston-1"));
});


test("component condition records load stress separately from wear and damage", () => {
  const vehicle = withInternals();
  configureReciprocatingMasses(vehicle);
  const baseline = calculateEngineMechanicalLoads(vehicle.engine, 6_000);
  assert.equal(baseline.available, true);

  const rod = vehicle.engine.internals.connectingRods[0];
  const piston = vehicle.engine.internals.pistons[0];
  rod.maximumTensileLoadN = { value: baseline.cylinders[0].peakTensileLoadN / 2, provenance };
  rod.wearRatePerHourAtRatedLoad = { value: 0.02, provenance };
  rod.overloadDamageRatePerSecond = { value: 0.01, provenance };
  piston.maximumAxialLoadN = { value: baseline.cylinders[0].peakAxialLoadN / 2, provenance };
  piston.wearRatePerHourAtRatedLoad = { value: 0.01, provenance };

  const loadSummary = calculateEngineMechanicalLoads(vehicle.engine, 6_000);
  const next = updateEngineComponentConditions({}, vehicle.engine, loadSummary, 2);
  assert.ok(next["rod-1"].stressRatio > 1);
  assert.ok(next["rod-1"].wear > 0);
  assert.ok(next["rod-1"].damage > 0);
  assert.ok(next["piston-1"].stressRatio > 1);
  assert.ok(next["piston-1"].wear > 0);
  assert.equal(next["piston-1"].damage, 0);
});

test("component conditions do not accumulate wear or damage without explicit model coefficients", () => {
  const vehicle = withInternals();
  configureReciprocatingMasses(vehicle);
  const baseline = calculateEngineMechanicalLoads(vehicle.engine, 6_000);
  assert.equal(baseline.available, true);
  const next = updateEngineComponentConditions({}, vehicle.engine, baseline, 30);
  assert.equal(Object.keys(next).length, vehicle.engine.geometry.cylinders * 2);
  for (const state of Object.values(next)) {
    assert.equal(state.stressRatio, null);
    assert.equal(state.wear, 0);
    assert.equal(state.damage, 0);
  }
});

test("component condition updates preserve accumulated wear and damage until repaired", () => {
  const vehicle = withInternals();
  configureReciprocatingMasses(vehicle);
  const baseline = calculateEngineMechanicalLoads(vehicle.engine, 6_000);
  assert.equal(baseline.available, true);
  const rod = vehicle.engine.internals.connectingRods[0];
  rod.maximumTensileLoadN = { value: baseline.cylinders[0].peakTensileLoadN / 2, provenance };
  rod.overloadDamageRatePerSecond = { value: 0.01, provenance };

  const previous = {
    "rod-1": { stressRatio: 0.8, wear: 0.4, damage: 0.3 },
  };
  const updated = updateEngineComponentConditions(
    previous,
    vehicle.engine,
    calculateEngineMechanicalLoads(vehicle.engine, 6_000),
    2,
  );
  assert.ok(updated["rod-1"].stressRatio > previous["rod-1"].stressRatio);
  assert.ok(updated["rod-1"].wear >= previous["rod-1"].wear);
  assert.ok(updated["rod-1"].damage > previous["rod-1"].damage);
});


test("actual-run RPM exposure accumulates component wear and overload damage", () => {
  const vehicle = withInternals();
  configureReciprocatingMasses(vehicle);
  const baseline = calculateEngineMechanicalLoads(vehicle.engine, 6_000);
  assert.equal(baseline.available, true);

  const rod = vehicle.engine.internals.connectingRods[0];
  const piston = vehicle.engine.internals.pistons[0];
  rod.maximumTensileLoadN = { value: baseline.cylinders[0].peakTensileLoadN / 2, provenance };
  rod.wearRatePerHourAtRatedLoad = { value: 0.02, provenance };
  rod.overloadDamageRatePerSecond = { value: 0.01, provenance };
  piston.maximumAxialLoadN = { value: baseline.cylinders[0].peakAxialLoadN / 2, provenance };
  piston.wearRatePerHourAtRatedLoad = { value: 0.01, provenance };

  const updated = updateEngineComponentConditionsFromExposure({}, vehicle.engine, [
    { rpm: 3_000, durationS: 2 },
    { rpm: 6_000, durationS: 3 },
  ]);
  assert.ok(updated["rod-1"].stressRatio > 1);
  assert.ok(updated["rod-1"].wear > 0);
  assert.ok(updated["rod-1"].damage > 0);
  assert.ok(updated["piston-1"].stressRatio > 1);
  assert.ok(updated["piston-1"].wear > 0);
});

test("empty or unavailable RPM exposure leaves existing component state unchanged", () => {
  const vehicle = withInternals();
  const previous = {
    "rod-1": { stressRatio: 0.85, wear: 0.2, damage: 0.1 },
  };
  assert.deepEqual(
    updateEngineComponentConditionsFromExposure(previous, vehicle.engine, []),
    previous,
  );
  assert.deepEqual(
    updateEngineComponentConditionsFromExposure(previous, prototypeTurboCoupe.engine, [
      { rpm: 4_000, durationS: 2 },
    ]),
    previous,
  );
});


test("every production catalogue engine has a complete sourced/estimated EngineInternalsSpec", () => {
  assert.equal(VEHICLE_CATALOG.length, 30);
  for (const vehicle of VEHICLE_CATALOG) {
    const engine = vehicle.engine;
    const internals = engine.internals;
    assert.ok(internals, `${engine.id} has no EngineInternalsSpec`);
    assert.equal(internals.pistons.length, engine.geometry.cylinders, engine.id);
    assert.equal(internals.connectingRods.length, engine.geometry.cylinders, engine.id);
    assert.equal(internals.rodBearings.length, engine.geometry.cylinders, engine.id);
    assert.ok(internals.mainBearings.length >= 2, engine.id);
    assert.ok(internals.pistons.every((piston) => piston.massKg?.provenance?.kind === "estimated"), engine.id);
    assert.ok(internals.connectingRods.every((rod) =>
      rod.massKg?.provenance?.kind === "estimated"
      && rod.rotatingMassKg?.provenance?.kind === "estimated"
      && rod.reciprocatingMassKg?.provenance?.kind === "estimated"
      && rod.centerToCenterLengthMm?.provenance), engine.id);
    assert.ok(internals.crankshaft.strokeMm, engine.id);
    assert.ok(internals.crankshaft.rotationalInertiaKgM2, engine.id);
    assert.ok(engine.flywheelAndAccessoriesInertiaKgM2, engine.id);
    assert.equal(calculateEngineMechanicalLoads(engine, engine.geometry.redlineRpm).available, true, engine.id);

    const detailed = getEngineRotationalInertiaKgM2(engine);
    const legacy = engine.rotationalInertiaKgM2 ?? 0.16;
    assert.ok(Math.abs(detailed - legacy) < 1e-8, `${engine.id}: ${detailed} vs ${legacy}`);
  }
});

test("published engine-specific dimensions retain their source provenance", () => {
  const byId = new Map(VEHICLE_CATALOG.map((vehicle) => [vehicle.engine.id, vehicle.engine]));
  const k9k = byId.get("renault-k9k-1.5-dci");
  assert.equal(k9k.internals.connectingRods[0].centerToCenterLengthMm.value, 133.75);
  assert.equal(k9k.internals.crankshaft.mainJournalDiameterMm.value, 48.0);
  assert.equal(k9k.internals.crankshaft.rodJournalDiameterMm.value, 43.97);
  assert.equal(k9k.internals.connectingRods[0].centerToCenterLengthMm.provenance.kind, "oem-service-manual");

  const toyota = byId.get("toyota-3zz-fe");
  assert.equal(toyota.internals.crankshaft.mainJournalDiameterMm.value, 47.994);
  assert.equal(toyota.internals.crankshaft.rodJournalDiameterMm.value, 43.996);
  assert.equal(toyota.internals.pistons[0].wristPinDiameterMm.value, 20.0085);

  const rb = byId.get("nissan-rb25det-neo-25-i6");
  assert.equal(rb.internals.connectingRods[0].centerToCenterLengthMm.value, 121.5);
  assert.equal(rb.internals.crankshaft.mainJournalDiameterMm.value, 55);
  assert.equal(rb.internals.crankshaft.rodJournalDiameterMm.value, 48);
  assert.equal(rb.internals.connectingRods[0].centerToCenterLengthMm.provenance.kind, "manufacturer-datasheet");
});

test("additional factory engine dimensions carry separate rod and crank source records", () => {
  const byId = new Map(VEHICLE_CATALOG.map((vehicle) => [vehicle.engine.id, vehicle.engine]));

  const m177 = byId.get("amg-m177-40-v8");
  assert.equal(m177.internals.crankshaft.mainJournalDiameterMm.value, 63.955);
  assert.equal(m177.internals.crankshaft.rodJournalDiameterMm.value, 51.955);
  assert.equal(m177.internals.mainBearings[0].oilClearanceMm.value, 0.034);

  const vr6 = byId.get("vw-baa-32-vr6");
  assert.equal(vr6.internals.mainBearings.length, 7);
  assert.equal(vr6.internals.crankshaft.mainJournalDiameterMm.value, 59.968);
  assert.equal(vr6.internals.crankshaft.rodJournalDiameterMm.value, 53.968);

  const lt1 = byId.get("gm-lt1-62-v8");
  assert.equal(lt1.internals.connectingRods[0].centerToCenterLengthMm.value, 154.8892);
  assert.equal(lt1.internals.pistons[0].wristPinDiameterMm.value, 23.95474);

  const m54 = byId.get("bmw-m54b22");
  assert.equal(m54.internals.connectingRods[0].bigEndBoreMm.provenance.reference,
    "BMW AG TIS, M54 connecting rods and bearings, technical data");

  const fourG63 = byId.get("mitsubishi-4g63-20-turbo");
  assert.match(fourG63.internals.crankshaft.mainJournalDiameterMm.provenance.reference, /Mitsubishi/);
  assert.match(fourG63.internals.connectingRods[0].centerToCenterLengthMm.provenance.reference, /TOMEI/);
});

test("all catalogue engines expose a structurally valid valve, spring, follower and head inventory", () => {
  for (const vehicle of VEHICLE_CATALOG) {
    const engine = vehicle.engine;
    const train = engine.valvetrain;
    const expected = engine.geometry.cylinders * engine.cylinderHead.valveCountPerCylinder;
    assert.ok(train, `${engine.id} has no valvetrain inventory`);
    assert.equal(train.valves.length, expected, engine.id);
    assert.equal(train.valveSprings.length, expected, engine.id);
    assert.equal(train.followers.length, expected, engine.id);
    assert.equal(new Set(train.valves.map((valve) => valve.instanceId)).size, expected, engine.id);
    assert.equal(new Set(train.valveSprings.map((spring) => spring.valveInstanceId)).size, expected, engine.id);
    assert.equal(new Set(train.followers.map((follower) => follower.valveInstanceId)).size, expected, engine.id);
    assert.ok(train.valves.every((valve) => valve.headDiameterMm === undefined && valve.stemDiameterMm === undefined),
      `${engine.id}: unsourced valve dimensions must remain unknown`);
    assert.ok(train.valveSprings.every((spring) => spring.seatPressureN === undefined
      && spring.openPressureN === undefined), `${engine.id}: do not invent spring ratings`);
  }
});

test("valvetrain validation rejects missing and duplicate valve hardware links", () => {
  const engine = structuredClone(VEHICLE_CATALOG[0].engine);
  engine.valvetrain.valveSprings.pop();
  assert.throws(() => validateVehicleSpec({ ...structuredClone(VEHICLE_CATALOG[0]), engine }), /one instance per physical valve/);

  const duplicate = structuredClone(VEHICLE_CATALOG[0].engine);
  duplicate.valvetrain.followers[1].valveInstanceId = duplicate.valvetrain.followers[0].valveInstanceId;
  assert.throws(() => validateVehicleSpec({ ...structuredClone(VEHICLE_CATALOG[0]), engine: duplicate }), /one unique existing valve/);
});
