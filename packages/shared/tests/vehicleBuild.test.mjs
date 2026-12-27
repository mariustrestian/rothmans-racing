import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VEHICLE_CATALOG,
  VEHICLE_BUILD_SCHEMA_VERSION,
  createVehicleBuildFromLegacy,
  migrateVehicleBuild,
  resolveVehicleBuild,
  calculateMaximumFuelMassFlowKgS,
  validateVehicleBuild,
  installEnginePart,
} from '../dist/index.js';

const vehicle = VEHICLE_CATALOG[0];

test('legacy split state becomes a versioned build and resolves through one pipeline', () => {
  const legacy = createVehicleBuildFromLegacy(vehicle, {
    installedPartIds: ['turbo-stage-1', 'front-mount-intercooler'],
    ecu: { boostTargetBar: 1.2, launchControlEnabled: false },
    condition: {
      odometerKm: 120000, fuelL: 30, oil: 0.9, coolant: 0.95, tyres: 0.8,
      clutch: 0.9, engine: 0.92, fault: null, faultClock: 2, faultAt: 15,
    },
  });

  assert.equal(legacy.schemaVersion, VEHICLE_BUILD_SCHEMA_VERSION);
  assert.equal(legacy.vehicleId, vehicle.id);
  assert.deepEqual(legacy.installedComponents.map((item) => item.definitionId), [
    'turbo-stage-1', 'front-mount-intercooler',
  ]);
  assert.equal(legacy.engineSetup.ecu.boostTargetBar, 1.2);
  assert.equal(legacy.engineSetup.ecu.launchControlEnabled, false);

  const resolved = resolveVehicleBuild(vehicle, legacy, { applyCondition: true });
  assert.equal(resolved.vehicle.engine.induction, 'turbocharged');
  assert.equal(resolved.vehicle.engine.ecu.boostTargetBar, 1.2);
  assert.ok(resolved.addedMassKg > 0);
  assert.equal(resolved.installedParts.length, 2);
  assert.equal(resolved.vehicle.frontTires.treadHealth, 0.8);
});

test('unknown legacy part IDs are preserved as inactive orphans', () => {
  const migration = migrateVehicleBuild(vehicle, {
    installed: ['part-from-a-future-catalogue', 'weight-stage-1'],
  });

  assert.equal(migration.migrated, true);
  assert.deepEqual(migration.build.orphanedLegacyPartIds, ['part-from-a-future-catalogue']);
  assert.equal(migration.build.installedComponents[0].definitionId, 'weight-stage-1');
  assert.equal(migration.warnings.length, 1);
  assert.equal(validateVehicleBuild(migration.build, vehicle).filter((issue) => issue.severity === 'error').length, 0);
});

test('v1 build data round-trips without being reclassified as a legacy save', () => {
  const source = createVehicleBuildFromLegacy(vehicle, { installedPartIds: ['weight-stage-1'] });
  const migration = migrateVehicleBuild(vehicle, JSON.parse(JSON.stringify(source)));

  assert.equal(migration.migrated, false);
  assert.equal(migration.migratedFrom, VEHICLE_BUILD_SCHEMA_VERSION);
  assert.deepEqual(migration.build, source);
});

test('future schema versions are rejected rather than overwritten', () => {
  assert.throws(
    () => migrateVehicleBuild(vehicle, { schemaVersion: VEHICLE_BUILD_SCHEMA_VERSION + 1 }),
    /newer than supported/,
  );
});

test('resolver preserves the old un-tuned build snapshot mode', () => {
  const build = createVehicleBuildFromLegacy(vehicle, {
    installedPartIds: ['weight-stage-1'],
    transmission: { finalDriveRatio: 5.4 },
    chassis: { rideHeightMm: -25 },
  });
  const base = resolveVehicleBuild(vehicle, build, {
    applyTransmissionSetup: false,
    applyChassisSetup: false,
  });
  const tuned = resolveVehicleBuild(vehicle, build);

  assert.notEqual(base.vehicle.transmission.finalDriveRatio, 5.4);
  assert.equal(tuned.vehicle.transmission.finalDriveRatio, 5.4);
  assert.equal(tuned.vehicle.chassis.centerOfGravityHeightMm, (vehicle.chassis.centerOfGravityHeightMm ?? 520) - 25 * 1.5);
});

test('clutch capacity is resolved from installed hardware, not persisted as a tune value', () => {
  const build = createVehicleBuildFromLegacy(vehicle, {
    installedPartIds: ['clutch-race'],
    transmission: { clutchTorqueCapacityNm: 300 },
  });
  assert.equal(Object.hasOwn(build.transmissionSetup, 'clutchTorqueCapacityNm'), false);

  const resolved = resolveVehicleBuild(vehicle, build);
  const stock = resolveVehicleBuild(vehicle, createVehicleBuildFromLegacy(vehicle));
  assert.ok(resolved.vehicle.transmission.clutchTorqueCapacityNm > stock.vehicle.transmission.clutchTorqueCapacityNm);
});

test('build validation reports fitment conflicts before simulation resolution', () => {
  const build = createVehicleBuildFromLegacy(vehicle);
  build.installedComponents.push({
    definitionId: 'turbo-gtx2867r',
    instanceId: 'test:gtx2867r',
    slotId: 'induction',
  });

  const issues = validateVehicleBuild(build, vehicle);
  assert.ok(issues.some((issue) => issue.code === 'incompatible-build' && issue.severity === 'error'));
  assert.throws(() => resolveVehicleBuild(vehicle, build), /Cannot resolve VehicleBuild/);
});

test('component condition is initialized, persisted and restored with the canonical build', () => {
  const source = createVehicleBuildFromLegacy(vehicle);
  assert.deepEqual(source.componentConditions, {});
  source.componentConditions['legacy:weight-stage-1'] = {
    stressRatio: 0.72,
    wear: 0.15,
    damage: 0.04,
  };
  const migration = migrateVehicleBuild(vehicle, JSON.parse(JSON.stringify(source)));

  assert.equal(migration.migrated, false);
  assert.deepEqual(migration.build.componentConditions, source.componentConditions);
  assert.equal(validateVehicleBuild(migration.build, vehicle).filter((issue) => issue.severity === 'error').length, 0);
});

test('older v1 builds without component conditions migrate with an empty condition map', () => {
  const source = createVehicleBuildFromLegacy(vehicle);
  const { componentConditions: _ignored, ...oldV1 } = source;
  const migration = migrateVehicleBuild(vehicle, JSON.parse(JSON.stringify(oldV1)));

  assert.equal(migration.migrated, false);
  assert.deepEqual(migration.build.componentConditions, {});
});

test('invalid component condition values are rejected instead of silently normalized', () => {
  const source = createVehicleBuildFromLegacy(vehicle);
  source.componentConditions['legacy:turbo-stage-1'] = {
    stressRatio: 0.8,
    wear: 1.2,
    damage: 0,
  };
  assert.throws(
    () => migrateVehicleBuild(vehicle, JSON.parse(JSON.stringify(source))),
    /componentConditions contains an invalid component state/,
  );
});


test('physical slots allow independent intake duct and airbox upgrades', () => {
  const source = createVehicleBuildFromLegacy(vehicle, {
    installedPartIds: ['cold-air-intake', 'intake-ram-air'],
  });
  assert.deepEqual(source.installedComponents.map((item) => item.slotId).sort(), ['intake', 'intake-duct']);
  assert.equal(validateVehicleBuild(source, vehicle).filter((issue) => issue.severity === 'error').length, 0);

  const resolved = resolveVehicleBuild(vehicle, source);
  const single = resolveVehicleBuild(vehicle, createVehicleBuildFromLegacy(vehicle, {
    installedPartIds: ['cold-air-intake'],
  }));
  assert.ok(resolved.vehicle.engine.airPath.intakeCapacityKgS > single.vehicle.engine.airPath.intakeCapacityKgS);

  const replacedIds = installEnginePart(vehicle,
    source.installedComponents.map((item) => item.definitionId), 'cold-air-intake');
  assert.deepEqual(replacedIds.sort(), ['cold-air-intake', 'intake-ram-air']);
});


test('injector sets share one physical slot while pump hardware remains independent', () => {
  const base = createVehicleBuildFromLegacy(vehicle, { installedPartIds: ['injectors-1000cc', 'fuel-pump-450'] });
  assert.deepEqual(base.installedComponents.map((item) => item.slotId).sort(), ['fuel-pump', 'injectors']);
  assert.equal(validateVehicleBuild(base, vehicle).filter((issue) => issue.severity === 'error').length, 0);
  const replaced = installEnginePart(vehicle, ['injectors-1000cc', 'fuel-pump-450'], 'injectors-1600cc');
  assert.deepEqual(replaced.sort(), ['fuel-pump-450', 'injectors-1600cc']);
  const resolved = resolveVehicleBuild(vehicle, createVehicleBuildFromLegacy(vehicle, { installedPartIds: replaced }));
  assert.equal(resolved.vehicle.engine.fuelSystem.injectorFlowCcMin, 1_600);
  assert.equal(resolved.vehicle.engine.fuelSystem.pumpFlowLph, 450);
});

test('larger injector and pump upgrades replace only their own physical slots', () => {
  const ids = ['injectors-2000cc', 'fuel-pump-450', 'fuel-pressure-regulator-350'];
  const injectorUpgrade = installEnginePart(vehicle, ids, 'injectors-3000cc');
  assert.deepEqual(injectorUpgrade.sort(), ['fuel-pressure-regulator-350', 'fuel-pump-450', 'injectors-3000cc']);
  const pumpUpgrade = installEnginePart(vehicle, injectorUpgrade, 'fuel-pump-650');
  assert.deepEqual(pumpUpgrade.sort(), ['fuel-pressure-regulator-350', 'fuel-pump-650', 'injectors-3000cc']);
  const resolved = resolveVehicleBuild(vehicle, createVehicleBuildFromLegacy(vehicle, {
    installedPartIds: pumpUpgrade,
  })).vehicle.engine.fuelSystem;
  assert.equal(resolved.injectorFlowCcMin, 3_000);
  assert.equal(resolved.pumpFlowLph, 650);
  assert.equal(resolved.injectorDifferentialPressureKpa, 350);
});

test('fuel pressure regulators have one independent slot and scale injector flow by pressure', () => {
  const ids = ['injectors-1000cc', 'fuel-pump-450', 'fuel-pressure-regulator-350'];
  const build = createVehicleBuildFromLegacy(vehicle, { installedPartIds: ids });
  assert.deepEqual(build.installedComponents.map((item) => item.slotId).sort(),
    ['fuel-pressure-regulator', 'fuel-pump', 'injectors']);
  assert.equal(validateVehicleBuild(build, vehicle).filter((issue) => issue.severity === 'error').length, 0);
  const resolved = resolveVehicleBuild(vehicle, build).vehicle.engine.fuelSystem;
  assert.equal(resolved.injectorDifferentialPressureKpa, 350);
  assert.equal(resolved.injectorFlowCcMin, 1_000);
  assert.equal(resolved.pumpFlowLph, 450);
  const replacement = installEnginePart(vehicle, ids, 'fuel-pressure-regulator-400');
  assert.deepEqual(replacement.sort(), ['fuel-pressure-regulator-400', 'fuel-pump-450', 'injectors-1000cc']);
  const highPressureEngine = resolveVehicleBuild(vehicle, createVehicleBuildFromLegacy(vehicle, {
    installedPartIds: replacement,
  })).vehicle.engine;
  assert.equal(highPressureEngine.fuelSystem.injectorDifferentialPressureKpa, 400);
  const lowPressureEngine = resolveVehicleBuild(vehicle, createVehicleBuildFromLegacy(vehicle, {
    installedPartIds: ids,
  })).vehicle.engine;
  const lowPressurePeakFuelFlow = calculateMaximumFuelMassFlowKgS(lowPressureEngine, 6_000).massFlowKgS;
  const highPressurePeakFuelFlow = calculateMaximumFuelMassFlowKgS(highPressureEngine, 6_000).massFlowKgS;
  assert.ok(highPressurePeakFuelFlow > lowPressurePeakFuelFlow,
    'higher injector differential pressure must increase available injector flow when the pump is not limiting');
});



test('fuel pressure cannot bypass the independent pump delivery ceiling', () => {
  const ids = ['injectors-3000cc', 'fuel-pump-450', 'fuel-pressure-regulator-350'];
  const lowPressure = resolveVehicleBuild(vehicle, createVehicleBuildFromLegacy(vehicle, {
    installedPartIds: ids,
  })).vehicle.engine;
  const highPressure = resolveVehicleBuild(vehicle, createVehicleBuildFromLegacy(vehicle, {
    installedPartIds: [...ids.filter((id) => id !== 'fuel-pressure-regulator-350'), 'fuel-pressure-regulator-400'],
  })).vehicle.engine;
  const low = calculateMaximumFuelMassFlowKgS(lowPressure, 6_000);
  const high = calculateMaximumFuelMassFlowKgS(highPressure, 6_000);
  assert.equal(low.limitedByPump, true);
  assert.equal(high.limitedByPump, true);
  assert.equal(low.massFlowKgS, high.massFlowKgS);
  assert.ok(Math.abs(low.massFlowKgS - 450 / 3_600 * lowPressure.fuelSystem.fuelDensityKgL) < 1e-12);
});

test('throttle body, exhaust manifold, downpipe and catalyst stack in independent flow slots', () => {
  const ids = [
    'cold-air-intake', 'intake-throttle-body-70mm', 'intake-ram-air', 'intake-manifold-plenum',
    'exhaust-manifold-tubular', 'exhaust-downpipe-3in', 'exhaust-high-flow-cat', 'exhaust-76mm',
  ];
  const build = createVehicleBuildFromLegacy(vehicle, { installedPartIds: ids });
  const slots = build.installedComponents.map((item) => item.slotId).sort();
  assert.deepEqual(slots, [
    'exhaust', 'exhaust-catalyst', 'exhaust-downpipe', 'exhaust-manifold',
    'intake', 'intake-duct', 'intake-manifold', 'throttle-body',
  ]);
  assert.equal(validateVehicleBuild(build, vehicle).filter((issue) => issue.severity === 'error').length, 0);

  const stock = resolveVehicleBuild(vehicle, createVehicleBuildFromLegacy(vehicle)).vehicle.engine.airPath;
  const upgraded = resolveVehicleBuild(vehicle, build).vehicle.engine.airPath;
  assert.ok(upgraded.intakeCapacityKgS > stock.intakeCapacityKgS);
  assert.ok(upgraded.exhaustCapacityKgS > stock.exhaustCapacityKgS);

  const replaced = installEnginePart(vehicle, ids, 'exhaust-downpipe-3in');
  assert.deepEqual(replaced.sort(), ids.slice().sort());
});

test('intake duct, manifold and airbox occupy independent physical slots', () => {
  const ids = ['cold-air-intake', 'intake-ram-air', 'intake-manifold-plenum'];
  const build = createVehicleBuildFromLegacy(vehicle, { installedPartIds: ids });
  assert.deepEqual(
    build.installedComponents.map((item) => item.slotId).sort(),
    ['intake', 'intake-duct', 'intake-manifold'],
  );
  assert.equal(validateVehicleBuild(build, vehicle).filter((issue) => issue.severity === 'error').length, 0);
  const resolved = resolveVehicleBuild(vehicle, build);
  assert.ok(resolved.vehicle.engine.airPath.intakeCapacityKgS > 0);
  const replaced = installEnginePart(vehicle, ids, 'intake-manifold-plenum');
  assert.deepEqual(replaced.sort(), ids.slice().sort());
});
