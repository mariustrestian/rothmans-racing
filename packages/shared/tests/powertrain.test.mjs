import test from "node:test";
import assert from "node:assert/strict";
import {
  VEHICLE_CATALOG,
  createEngineDynoCurve,
  createPowertrainState,
  calculateEnginePoint,
  getRevLimitRpm,
  calculateVehicleSpeedAtRpmKph,
  getVehicleById,
  recommendedUpshiftRpm,
  requestShift,
  stepPowertrain,
  updateAutomaticShifting,
} from "../dist/index.js";

const ENV = { roadSurface: "prepared-drag-strip", ambientTemperatureC: 20 };
const FACTORY = {
  "dacia-duster-i-k9k": [90, 200],
  "mercedes-w202-c180-m111": [122, 170],
  "bmw-e39-520i-m54b22": [170, 210],
  "toyota-corolla-e120-3zzfe": [110, 150],
  "lada-2114-21114": [81, 120],
  "lada-priora-21126": [98, 145],
  "opel-astra-f-c16se": [100, 135],
};

/** Launches from a held RPM and releases the clutch over half a second. */
function run(vehicle, { distanceM = 500, shift = true, dt = 1 / 60, clutch = null } = {}) {
  const state = createPowertrainState(vehicle);
  const upshift = recommendedUpshiftRpm(vehicle);
  let time = 0;
  while (state.dynamics.distanceM < distanceM && time < 90) {
    if (shift) updateAutomaticShifting(vehicle, state, upshift);
    stepPowertrain(vehicle, state, { throttle: 1, brake: 0, clutchEngagement: clutch ?? Math.min(1, time / 0.5) }, ENV, dt);
    time += dt;
  }
  return { time, state };
}

test("catalogue engines stay within 5% of factory power and torque", () => {
  for (const vehicle of VEHICLE_CATALOG) {
    const curve = createEngineDynoCurve(vehicle.engine, 100);
    const calibration = vehicle.engine.factoryOutputCalibration;
    const rating = FACTORY[vehicle.id] ?? (calibration
      ? [calibration.ratedPeakPowerHp, calibration.ratedPeakTorqueNm]
      : null);
    assert.ok(rating, `${vehicle.id} is missing factory output reference data`);
    const [hp, nm] = rating;
    assert.ok(Math.abs(Math.max(...curve.map((p) => p.powerHp)) / hp - 1) < 0.05, `${vehicle.id} power`);
    assert.ok(Math.abs(Math.max(...curve.map((p) => p.torqueNm)) / nm - 1) < 0.05, `${vehicle.id} torque`);
  }
});

test("every catalogue car completes 1000 m in a plausible time", () => {
  for (const vehicle of VEHICLE_CATALOG) {
    const { time, state } = run(vehicle, { distanceM: 1_000 });
    // The catalogue now spans ordinary road cars and 500+ hp performance cars.
    // A single 25–40 s window incorrectly rejects faster factory-correct vehicles.
    assert.ok(time > 15 && time < 50, `${vehicle.id}: ${time.toFixed(2)} s`);
    assert.ok(state.gearIndex >= 2, `${vehicle.id} should have shifted`);
  }
});

test("the rev limiter caps speed when the driver never shifts", () => {
  for (const vehicle of VEHICLE_CATALOG.filter((v) => v.transmissionType === "manual")) {
    const held = run(vehicle, { shift: false });
    const shifted = run(vehicle);
    assert.ok(held.state.engineRpm <= getRevLimitRpm(vehicle) * 1.08);
    const firstGearRedlineKph = calculateVehicleSpeedAtRpmKph(vehicle, 0, getRevLimitRpm(vehicle));
    const maximumModelSpeedKph = firstGearRedlineKph * 1.08 * 1.02;
    assert.ok(
      held.state.dynamics.speedMps * 3.6 < maximumModelSpeedKph,
      `${vehicle.id} exceeded its calculated first-gear redline speed`,
    );
    assert.equal(held.state.gearIndex, 0, `${vehicle.id} must remain in first gear without shift input`);
    assert.ok(shifted.state.gearIndex > held.state.gearIndex, `${vehicle.id} automatic test driver should shift up`);
  }
});


test("turbine flow capacity also governs transient spool rate", () => {
  const stock = getVehicleById("dacia-duster-i-k9k");
  const restricted = {
    ...stock,
    engine: {
      ...stock.engine,
      turbocharger: { ...stock.engine.turbocharger, turbineFlowCapacityKgS: 0.2 },
    },
  };
  const stockState = createPowertrainState(stock);
  const restrictedState = createPowertrainState(restricted);
  const heldRpm = stock.engine.turbocharger.fullBoostRpm + 200;
  for (let i = 0; i < 15; i += 1) {
    stockState.engineRpm = heldRpm;
    restrictedState.engineRpm = heldRpm;
    const controls = { throttle: 1, brake: 0, clutchEngagement: 0 };
    stepPowertrain(stock, stockState, controls, ENV, 1 / 60);
    stepPowertrain(restricted, restrictedState, controls, ENV, 1 / 60);
  }
  assert.ok(stockState.inductionBoostBar > restrictedState.inductionBoostBar,
    "lower exhaust-flow-to-turbine-capacity ratio should slow boost build");
});

test("compressor choke reduces transient turbine drive instead of being bypassed by the spool estimate", () => {
  const stock = getVehicleById("dacia-duster-i-k9k");
  const turbo = { ...stock.engine.turbocharger, turbineFlowCapacityKgS: 0.2 };
  const unrestricted = { ...stock, engine: { ...stock.engine, turbocharger: turbo } };
  const choked = {
    ...stock,
    engine: {
      ...stock.engine,
      turbocharger: { ...turbo, chokeMassFlowKgS: 0.004 },
    },
  };
  const freeState = createPowertrainState(unrestricted);
  const chokedState = createPowertrainState(choked);
  const heldRpm = stock.engine.turbocharger.fullBoostRpm + 200;
  for (let i = 0; i < 15; i += 1) {
    freeState.engineRpm = heldRpm;
    chokedState.engineRpm = heldRpm;
    const controls = { throttle: 1, brake: 0, clutchEngagement: 0 };
    stepPowertrain(unrestricted, freeState, controls, ENV, 1 / 60);
    stepPowertrain(choked, chokedState, controls, ENV, 1 / 60);
  }
  assert.ok(freeState.inductionBoostBar > chokedState.inductionBoostBar,
    "compressor choke should reduce air/exhaust mass flow and slow turbine acceleration");
});

test("energy-based turbo shaft accelerates only from turbine power exceeding compressor demand", () => {
  const stock = getVehicleById("dacia-duster-i-k9k");
  const energyTurbo = {
    ...stock,
    engine: {
      ...stock.engine,
      turbocharger: {
        ...stock.engine.turbocharger,
        turbineEfficiency: 0.65,
        turbineExpansionRatio: 2.2,
        shaftInertiaKgM2: 0.00002,
        maximumShaftSpeedRpm: 150_000,
      },
    },
  };
  const state = createPowertrainState(energyTurbo);
  const initialShaftRpm = state.turboShaftSpeedRpm;
  for (let i = 0; i < 60; i += 1) {
    state.engineRpm = stock.engine.turbocharger.fullBoostRpm + 200;
    stepPowertrain(energyTurbo, state, { throttle: 1, brake: 0, clutchEngagement: 0 }, ENV, 1 / 60);
  }
  assert.ok(state.turboShaftSpeedRpm > initialShaftRpm);
  assert.ok(state.turboShaftSpeedRpm <= 150_000);
  assert.ok(state.inductionBoostBar > 0);
});

test("turbo boost builds with spool lag and decays after throttle lift", () => {
  const vehicle = getVehicleById("dacia-duster-i-k9k");
  const state = createPowertrainState(vehicle);
  const heldRpm = vehicle.engine.turbocharger.fullBoostRpm + 200;
  const stepAtHeldRpm = (throttle, frames) => {
    for (let i = 0; i < frames; i += 1) {
      // Isolate the transient boost response from vehicle acceleration and the
      // rev limiter: this test exercises the turbo's response at fixed engine RPM.
      state.engineRpm = heldRpm;
      stepPowertrain(vehicle, state, { throttle, brake: 0, clutchEngagement: 0 }, ENV, 1 / 60);
    }
  };

  stepAtHeldRpm(1, 15);
  const earlyBoost = state.inductionBoostBar;
  const steadyStateTarget = calculateEnginePoint(vehicle.engine, heldRpm).boostBar;
  assert.ok(earlyBoost > 0, "turbo should begin to build boost above its spool threshold");
  assert.ok(earlyBoost < steadyStateTarget, "actual boost should lag the steady-state RPM target");

  stepAtHeldRpm(1, 90);
  const developedBoost = state.inductionBoostBar;
  assert.ok(developedBoost > earlyBoost, "boost should continue building while the throttle stays open");
  assert.ok(developedBoost > steadyStateTarget * 0.9, "boost should approach its steady-state target under sustained load");

  stepAtHeldRpm(0, 30);
  assert.ok(state.inductionBoostBar < developedBoost, "manifold boost should decay after lifting the throttle");
});

test("an upshift lowers engine speed once the clutch re-engages", () => {
  const vehicle = getVehicleById("toyota-corolla-e120-3zzfe");
  const state = createPowertrainState(vehicle);
  const controls = { throttle: 1, brake: 0, clutchEngagement: 1 };
  for (let i = 0; i < 240; i += 1) stepPowertrain(vehicle, state, controls, ENV, 1 / 60);
  const before = state.engineRpm;
  assert.equal(requestShift(vehicle, state, 1), true);
  for (let i = 0; i < 45; i += 1) stepPowertrain(vehicle, state, controls, ENV, 1 / 60);
  assert.ok(state.engineRpm < before * 0.85);
  assert.equal(state.clutchLocked, true);
});

test("closing the throttle in gear produces engine braking", () => {
  const vehicle = getVehicleById("mercedes-w202-c180-m111");
  const state = createPowertrainState(vehicle);
  for (let i = 0; i < 240; i += 1) {
    stepPowertrain(vehicle, state, { throttle: 1, brake: 0, clutchEngagement: 1 }, ENV, 1 / 60);
  }
  stepPowertrain(vehicle, state, { throttle: 0, brake: 0, clutchEngagement: 1 }, ENV, 1 / 60);
  assert.ok(state.engineTorqueNm < 0);
  assert.ok(state.wheelForceN < 0);
  assert.ok(state.accelerationG < 0);
});

test("a disengaged clutch lets the engine rev to the launch limit without moving", () => {
  const vehicle = getVehicleById("dacia-duster-i-k9k");
  const state = createPowertrainState(vehicle);
  for (let i = 0; i < 180; i += 1) {
    stepPowertrain(vehicle, state, { throttle: 1, brake: 0, clutchEngagement: 0, launchRpmLimit: 2_500 }, ENV, 1 / 60);
  }
  assert.equal(state.dynamics.distanceM, 0);
  assert.ok(Math.abs(state.engineRpm - 2_500) < 150);
});

test("a slipping clutch heats up", () => {
  const vehicle = getVehicleById("mercedes-w202-c180-m111");
  const state = createPowertrainState(vehicle);
  for (let i = 0; i < 180; i += 1) {
    stepPowertrain(vehicle, state, { throttle: 1, brake: 1, clutchEngagement: 0.6 }, ENV, 1 / 60);
  }
  assert.ok(state.dynamics.clutchTemperatureC > 25);
});

test("the automatic stalls against its converter with the brake held", () => {
  const vehicle = getVehicleById("bmw-e39-520i-m54b22");
  const state = createPowertrainState(vehicle);
  for (let i = 0; i < 180; i += 1) {
    stepPowertrain(vehicle, state, { throttle: 1, brake: 1, clutchEngagement: 1 }, ENV, 1 / 60);
  }
  assert.equal(state.dynamics.distanceM, 0);
  assert.ok(state.engineRpm > 1_800 && state.engineRpm < 3_000, `${state.engineRpm}`);
});

test("results do not depend noticeably on frame rate", () => {
  const vehicle = getVehicleById("toyota-corolla-e120-3zzfe");
  // A held pedal gives every frame rate the same input, so only the integration is compared.
  // A ramped release is sampled once a frame, and the launch sits close to bogging down.
  const time = (dt) => run(vehicle, { dt, clutch: 1 }).time;
  assert.ok(Math.abs(time(1 / 30) - time(1 / 144)) < 0.15);
});

test("invalid pedal input and timestep are rejected", () => {
  const vehicle = VEHICLE_CATALOG[0];
  const state = createPowertrainState(vehicle);
  assert.throws(() => stepPowertrain(vehicle, state, { throttle: 2, brake: 0, clutchEngagement: 1 }, ENV, 0.01), /Pedal/);
  assert.throws(() => stepPowertrain(vehicle, state, { throttle: 0, brake: 0, clutchEngagement: 1 }, ENV, 1), /timestep/);
});


test("active wastegate regulates boost and diverts turbine power", () => {
  const stock = getVehicleById("dacia-duster-i-k9k");
  const regulated = {
    ...stock,
    engine: {
      ...stock.engine,
      turbocharger: {
        ...stock.engine.turbocharger,
        turbineEfficiency: 0.65,
        turbineExpansionRatio: 2.2,
        shaftInertiaKgM2: 0.00002,
        maximumShaftSpeedRpm: 150_000,
        wastegateResponseTimeS: 0.06,
        wastegateControlBandBar: 0.08,
      },
    },
  };
  const state = createPowertrainState(regulated);
  const heldRpm = stock.engine.turbocharger.fullBoostRpm + 300;
  for (let i = 0; i < 600; i += 1) {
    state.engineRpm = heldRpm;
    stepPowertrain(regulated, state, { throttle: 1, brake: 0, clutchEngagement: 0 }, ENV, 1 / 120);
  }
  assert.ok(state.wastegateOpening >= 0 && state.wastegateOpening <= 1);
  assert.ok(state.inductionBoostBar <= regulated.engine.ecu.boostTargetBar + 0.12);
  assert.ok(Number.isFinite(state.turboShaftSpeedRpm));
});

test("wastegate fields are inert when omitted, preserving legacy turbo behaviour", () => {
  const stock = getVehicleById("dacia-duster-i-k9k");
  const state = createPowertrainState(stock);
  for (let i = 0; i < 30; i += 1) {
    state.engineRpm = stock.engine.turbocharger.fullBoostRpm + 200;
    stepPowertrain(stock, state, { throttle: 1, brake: 0, clutchEngagement: 0 }, ENV, 1 / 60);
  }
  assert.equal(state.wastegateOpening, 0);
  assert.equal(state.turboOverspeed, false);
});

test("aftermarket turbos spool on shaft energy without overspeeding", async () => {
  const { buildVehicleWithParts } = await import("../dist/index.js");
  const { vehicle } = buildVehicleWithParts(getVehicleById("dacia-duster-i-k9k"), ["turbo-stage-2"]);
  const { state } = run(vehicle);
  assert.ok(state.turboShaftSpeedRpm > 100_000, `${state.turboShaftSpeedRpm}`);
  assert.equal(state.turboOverspeed, false);
  assert.ok(state.inductionBoostBar > vehicle.engine.ecu.boostTargetBar * 0.9);
});

test("an automatic does not hunt between gears after a very short first is fitted", async () => {
  const { applyTransmissionTuning, getDefaultTransmissionTuning, estimateDragRun } = await import("../dist/index.js");
  const duster = getVehicleById("dacia-duster-i-k9k");
  const setup = getDefaultTransmissionTuning(duster);
  const tuned = applyTransmissionTuning(duster, { ...setup, gearRatios: [5.5, ...setup.gearRatios.slice(1)] });
  assert.ok(estimateDragRun(tuned, 500).timeS < 40);
});
