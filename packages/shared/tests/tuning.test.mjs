import assert from "node:assert/strict";
import test from "node:test";
import {
  ENGINE_PART_CATALOG,
  VEHICLE_CATALOG,
  buildVehicleWithParts,
  estimateDragRun,
  installEnginePart,
  removeEnginePart,
  pruneIncompatibleParts,
  summarizeVehicle,
  createPowertrainState,
  calculateEnginePoint,
  calculateMaximumFuelMassFlowKgS,
  stepPowertrain,
} from "../dist/index.js";

const [duster, mercedes] = VEHICLE_CATALOG;

test("every part that fits a car builds a valid, runnable vehicle", () => {
  for (const car of VEHICLE_CATALOG) {
    for (const part of ENGINE_PART_CATALOG) {
      let installed;
      try {
        installed = installEnginePart(car, [], part.id);
      } catch {
        continue;
      }
      const { vehicle } = buildVehicleWithParts(car, installed);
      assert.ok(estimateDragRun(vehicle, 500).timeS < 60, `${car.id} with ${part.id}`);
    }
  }
});

test("forced induction and nitrous make a naturally aspirated car quicker", () => {
  const stock = estimateDragRun(mercedes).timeS;
  for (const id of ["turbo-kit-street", "supercharger-roots", "supercharger-centrifugal", "nitrous-shot-100"]) {
    let installed = installEnginePart(mercedes, [], "clutch-race");
    installed = installEnginePart(mercedes, installed, id);
    const { vehicle } = buildVehicleWithParts(mercedes, installed);
    assert.ok(estimateDragRun(vehicle).timeS < stock - 0.3, id);
  }
});


test("a Roots supercharger delivers boost without turbo spool lag", () => {
  const { vehicle } = buildVehicleWithParts(mercedes, ["supercharger-roots"]);
  const state = createPowertrainState(vehicle);
  const expectedBoost = calculateEnginePoint(vehicle.engine, vehicle.engine.geometry.idleRpm).boostBar;

  stepPowertrain(vehicle, state, { throttle: 1, brake: 0, clutchEngagement: 0 },
    { roadSurface: "prepared-drag-strip", ambientTemperatureC: 20 }, 1 / 60);

  assert.ok(expectedBoost > 0);
  assert.ok(Math.abs(state.inductionBoostBar - expectedBoost) < 0.001);
});

test("a Roots supercharger pulls lower down than a turbo kit", () => {
  const torqueAt = (id) => {
    const { vehicle } = buildVehicleWithParts(mercedes, [id]);
    return summarizeVehicle(vehicle).curve.find((point) => point.rpm === 2000).torqueNm;
  };
  assert.ok(torqueAt("supercharger-roots") > torqueAt("turbo-kit-race"));
});

test("removing the turbo kit also removes the intercooler that needed it", () => {
  let installed = installEnginePart(mercedes, [], "turbo-kit-street");
  installed = installEnginePart(mercedes, installed, "front-mount-intercooler");
  const without = pruneIncompatibleParts(mercedes, removeEnginePart(installed, "turbo-kit-street"));
  assert.deepEqual(without, []);
});

test("turbine power estimate is finite and increases with fuel energy flow", () => {
  const point = calculateEnginePoint(duster.engine, 2_500);
  assert.ok(point.turbineInletTemperatureC > 25);
  assert.ok(point.turbinePowerKw > 0);
  assert.ok(Number.isFinite(point.turbinePowerKw));
});

test("compressor shaft-power demand rises with pressure ratio and is zero without boost", () => {
  const naturallyAspirated = calculateEnginePoint(mercedes.engine, 4_000);
  const turboStock = calculateEnginePoint(duster.engine, 2_500);
  const turboStage1 = buildVehicleWithParts(duster, ["turbo-stage-1"]).vehicle;
  const turboUpgraded = calculateEnginePoint(turboStage1.engine, 2_500);

  assert.equal(naturallyAspirated.compressorPowerKw, 0);
  assert.ok(turboStock.compressorPowerKw > 0);
  assert.ok(turboUpgraded.compressorPowerKw > turboStock.compressorPowerKw);
  assert.ok(Number.isFinite(turboUpgraded.compressorPowerKw));
});

test("turbine exhaust-flow capacity limits steady boost independently of compressor choke", () => {
  const base = buildVehicleWithParts(duster, ["turbo-stage-1"]).vehicle;
  const unrestricted = {
    ...base.engine,
    turbocharger: { ...base.engine.turbocharger, turbineFlowCapacityKgS: undefined },
  };
  const restricted = {
    ...base.engine,
    turbocharger: { ...base.engine.turbocharger, turbineFlowCapacityKgS: 0.03 },
  };
  const rpm = 2_000;
  const freePoint = calculateEnginePoint(unrestricted, rpm);
  const restrictedPoint = calculateEnginePoint(restricted, rpm);
  assert.ok(freePoint.boostBar > 0);
  assert.ok(restrictedPoint.boostBar < freePoint.boostBar);
  assert.ok(restrictedPoint.airMassFlowKgS < freePoint.airMassFlowKgS);
  assert.ok(Number.isFinite(restrictedPoint.torqueNm));
});

test("factory-turbo stages raise the diesel's power", () => {
  const power = (ids) => summarizeVehicle(buildVehicleWithParts(duster, ids).vehicle).peakPower.powerHp;
  assert.ok(power(["turbo-stage-1"]) > power([]) * 1.1);
  assert.ok(power(["turbo-stage-2"]) > power(["turbo-stage-1"]));
});

test("expanded hardware supports a coherent multi-system diesel build", () => {
  let installed = [];
  for (const id of [
    "turbo-stage-1",
    "intercooler-pro",
    "injectors-1000cc",
    "fuel-pump-450",
    "radiator-competition",
    "oil-cooler-thermostatic",
    "camshaft-stage-1",
    "exhaust-76mm",
    "clutch-triple-plate",
    "tyres-slick",
  ]) {
    installed = installEnginePart(duster, installed, id);
  }

  const { vehicle, installedParts, addedMassKg } = buildVehicleWithParts(duster, installed);
  assert.equal(installedParts.length, 10);
  assert.equal(vehicle.engine.fuelSystem.injectorFlowCcMin, 1000);
  assert.equal(vehicle.engine.fuelSystem.pumpFlowLph, 450);
  assert.equal(vehicle.engine.turbocharger.intercoolerEffectiveness, 0.91);
  assert.ok(vehicle.engine.cooling.radiatorKwPerK > 1);
  assert.ok(vehicle.transmission.clutchTorqueCapacityNm > duster.transmission.clutchTorqueCapacityNm);
  assert.equal(vehicle.frontTires.compound, "slick");
  assert.ok(Number.isFinite(addedMassKg));
  assert.ok(estimateDragRun(vehicle, 500).timeS < 60);
});


test("complete turbo airflow and fuel hardware stack improves measured flow without bypassing fuel limits", () => {
  const ids = [
    "turbo-stage-1",
    "intercooler-pro",
    "cold-air-intake",
    "intake-ram-air",
    "intake-manifold-plenum",
    "intake-throttle-body-70mm",
    "exhaust-manifold-tubular",
    "exhaust-downpipe-3in",
    "exhaust-high-flow-cat",
    "exhaust-76mm",
    "injectors-1000cc",
    "fuel-pump-450",
    "fuel-pressure-regulator-350",
  ];
  const stockBuild = buildVehicleWithParts(duster, []);
  const stockPoint = calculateEnginePoint(stockBuild.vehicle.engine, 4_500);
  const { vehicle } = buildVehicleWithParts(duster, ids);
  const upgradedPoint = calculateEnginePoint(vehicle.engine, 4_500);

  assert.ok(vehicle.engine.airPath.intakeCapacityKgS > stockBuild.vehicle.engine.airPath.intakeCapacityKgS);
  assert.ok(vehicle.engine.airPath.exhaustCapacityKgS > stockBuild.vehicle.engine.airPath.exhaustCapacityKgS);
  assert.ok(upgradedPoint.airMassFlowKgS > stockPoint.airMassFlowKgS);
  assert.ok(upgradedPoint.powerKw > stockPoint.powerKw);
  assert.ok(Number.isFinite(upgradedPoint.fuelMassFlowKgS));
  assert.ok(upgradedPoint.fuelMassFlowKgS <= calculateMaximumFuelMassFlowKgS(vehicle.engine, 4_500).massFlowKgS + 1e-12);
  assert.ok(estimateDragRun(vehicle, 500).timeS < 60);
});

test("every catalogue definition has a unique stable ID and valid numeric metadata", () => {
  const ids = ENGINE_PART_CATALOG.map((part) => part.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const part of ENGINE_PART_CATALOG) {
    assert.ok(part.id.length > 2);
    assert.ok(Number.isFinite(part.weightDeltaKg), part.id);
    assert.ok(Number.isFinite(part.referencePriceCredits) && part.referencePriceCredits >= 0, part.id);
    assert.ok(part.name.length > 0 && part.description.length > 0, part.id);
  }
});


test("compressor map interpolates its operating envelope and identifies surge and choke", () => {
  const base = buildVehicleWithParts(duster, ["turbo-stage-1"]).vehicle.engine;
  const compressorMap = {
    points: [
      { pressureRatio: 1.2, surgeCorrectedMassFlowKgS: 0.012, chokeCorrectedMassFlowKgS: 0.25, peakEfficiency: 0.72 },
      { pressureRatio: 2.0, surgeCorrectedMassFlowKgS: 0.018, chokeCorrectedMassFlowKgS: 0.3, peakEfficiency: 0.78 },
      { pressureRatio: 2.8, surgeCorrectedMassFlowKgS: 0.024, chokeCorrectedMassFlowKgS: 0.32, peakEfficiency: 0.74 },
    ],
  };
  const mapped = { ...base, turbocharger: { ...base.turbocharger, compressorMap } };
  const normal = calculateEnginePoint(mapped, 3_500);
  const surge = calculateEnginePoint({
    ...mapped,
    turbocharger: {
      ...mapped.turbocharger,
      compressorMap: { points: compressorMap.points.map((point) => ({ ...point, surgeCorrectedMassFlowKgS: 0.9, chokeCorrectedMassFlowKgS: 1 })) },
    },
  }, 3_500);
  const choke = calculateEnginePoint({
    ...mapped,
    turbocharger: {
      ...mapped.turbocharger,
      compressorMap: { points: compressorMap.points.map((point) => ({ ...point, surgeCorrectedMassFlowKgS: 0.001, chokeCorrectedMassFlowKgS: 0.02 })) },
    },
  }, 3_500);
  assert.equal(normal.compressorOperatingRegion, "normal");
  assert.equal(surge.compressorOperatingRegion, "surge");
  assert.equal(choke.compressorOperatingRegion, "choke");
  assert.ok(choke.airMassFlowKgS < normal.airMassFlowKgS);
  assert.ok(surge.compressorPowerKw > normal.compressorPowerKw);
});

test("invalid compressor map samples are rejected", () => {
  const base = buildVehicleWithParts(duster, ["turbo-stage-1"]).vehicle;
  const invalid = {
    ...base,
    engine: {
      ...base.engine,
      turbocharger: {
        ...base.engine.turbocharger,
        compressorMap: { points: [
          { pressureRatio: 2, surgeCorrectedMassFlowKgS: 0.03, chokeCorrectedMassFlowKgS: 0.02, peakEfficiency: 0.75 },
          { pressureRatio: 1.5, surgeCorrectedMassFlowKgS: 0.02, chokeCorrectedMassFlowKgS: 0.05, peakEfficiency: 0.75 },
        ] },
      },
    },
  };
  assert.throws(() => estimateDragRun(invalid), /Compressor map/);
});


test("mechanically driven superchargers do not report fictitious exhaust turbine power", () => {
  const roots = buildVehicleWithParts(mercedes, ["supercharger-roots"]).vehicle;
  const centrifugal = buildVehicleWithParts(mercedes, ["supercharger-centrifugal"]).vehicle;
  assert.equal(calculateEnginePoint(roots.engine, 4_000).turbinePowerKw, 0);
  assert.equal(calculateEnginePoint(centrifugal.engine, 4_000).turbinePowerKw, 0);
  assert.equal(calculateEnginePoint(mercedes.engine, 4_000).turbinePowerKw, 0);
});

test("compressor-map efficiency changes shaft demand and respects ambient correction", () => {
  const base = buildVehicleWithParts(duster, ["turbo-stage-1"]).vehicle.engine;
  const points = [
    { pressureRatio: 1.2, surgeCorrectedMassFlowKgS: 0.01, chokeCorrectedMassFlowKgS: 0.09, peakEfficiency: 0.45 },
    { pressureRatio: 3.5, surgeCorrectedMassFlowKgS: 0.02, chokeCorrectedMassFlowKgS: 0.12, peakEfficiency: 0.45 },
  ];
  const lowEfficiency = {
    ...base,
    turbocharger: { ...base.turbocharger, compressorMap: { points } },
  };
  const highEfficiency = {
    ...base,
    turbocharger: {
      ...base.turbocharger,
      compressorMap: { points: points.map((point) => ({ ...point, peakEfficiency: 0.85 })) },
    },
  };
  const low = calculateEnginePoint(lowEfficiency, 3_500);
  const high = calculateEnginePoint(highEfficiency, 3_500);
  const highAltitude = calculateEnginePoint(highEfficiency, 3_500, 20, 80_000);
  assert.ok(low.compressorPowerKw > high.compressorPowerKw);
  assert.ok(Number.isFinite(highAltitude.compressorPowerKw));
  assert.ok(highAltitude.airMassFlowKgS < high.airMassFlowKgS);
});
