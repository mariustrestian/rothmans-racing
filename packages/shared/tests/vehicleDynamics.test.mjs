import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateVehicleDynamics,
  createVehicleDynamicsRuntimeState,
  prototypeTurboCoupe,
  stepVehicleDynamics,
} from "../dist/index.js";

function makeInput(overrides = {}) {
  return {
    engineRpm: 4_500,
    engineTorqueNm: 300,
    gearIndex: 0,
    clutchEngagement: 1,
    vehicleSpeedKph: 0,
    throttle: 1,
    brakePedal: 0,
    roadSurface: "prepared-drag-strip",
    ambientTemperatureC: 25,
    ...overrides,
  };
}

test("vehicle dynamics returns a finite longitudinal force balance", () => {
  const result = calculateVehicleDynamics(prototypeTurboCoupe, makeInput());
  assert.ok(Number.isFinite(result.accelerationMps2));
  assert.ok(result.totalOperatingMassKg > 1_400);
  assert.ok(result.frontNormalLoadN > 0);
  assert.ok(result.rearNormalLoadN > 0);
  assert.ok(Math.abs(result.frontNormalLoadN + result.rearNormalLoadN
    - result.totalOperatingMassKg * 9.80665) < 1e-5);
});

test("rear-wheel drive load transfer increases rear axle normal load under acceleration", () => {
  const result = calculateVehicleDynamics(prototypeTurboCoupe, makeInput());
  assert.ok(result.longitudinalLoadTransferN > 0);
  assert.ok(result.rearNormalLoadN > result.staticRearLoadN);
  assert.ok(result.frontNormalLoadN < result.staticFrontLoadN);
});

test("prepared drag-strip surface provides more grip than dusty asphalt", () => {
  const prepared = calculateVehicleDynamics(prototypeTurboCoupe, makeInput({ roadSurface: "prepared-drag-strip" }));
  const dusty = calculateVehicleDynamics(prototypeTurboCoupe, makeInput({ roadSurface: "dusty-asphalt" }));
  assert.ok(prepared.drivenAxleGripLimitN > dusty.drivenAxleGripLimitN);
  assert.ok(prepared.appliedDriveForceN >= dusty.appliedDriveForceN);
});

test("traction limitation and wheelspin risk rise when requested force exceeds tyre grip", () => {
  const lowTorque = calculateVehicleDynamics(prototypeTurboCoupe, makeInput({ engineTorqueNm: 80 }));
  const highTorque = calculateVehicleDynamics(prototypeTurboCoupe, makeInput({ engineTorqueNm: 550 }));
  assert.equal(lowTorque.tractionLimited, false);
  assert.equal(highTorque.tractionLimited, true);
  assert.ok(highTorque.wheelSpinRisk > lowTorque.wheelSpinRisk);
  assert.ok(highTorque.appliedDriveForceN <= highTorque.drivenAxleGripLimitN + 1e-6);
});

test("higher road speed increases aerodynamic drag approximately with speed squared", () => {
  const at100 = calculateVehicleDynamics(prototypeTurboCoupe, makeInput({ vehicleSpeedKph: 100 }));
  const at200 = calculateVehicleDynamics(prototypeTurboCoupe, makeInput({ vehicleSpeedKph: 200 }));
  assert.ok(at200.aerodynamicDragN > at100.aerodynamicDragN * 3.9);
  assert.ok(at200.rollingResistanceN > 0);
});

test("a headwind increases aerodynamic drag while a tailwind reduces it", () => {
  const stillAir = calculateVehicleDynamics(prototypeTurboCoupe, makeInput({ vehicleSpeedKph: 100 }));
  const headwind = calculateVehicleDynamics(prototypeTurboCoupe, makeInput({ vehicleSpeedKph: 100, headwindMps: 8 }));
  const tailwind = calculateVehicleDynamics(prototypeTurboCoupe, makeInput({ vehicleSpeedKph: 100, headwindMps: -8 }));
  assert.ok(headwind.aerodynamicDragN > stillAir.aerodynamicDragN);
  assert.ok(tailwind.aerodynamicDragN < stillAir.aerodynamicDragN);
});

test("cold or worn tyres provide less grip than healthy tyres near operating temperature", () => {
  const warm = calculateVehicleDynamics(prototypeTurboCoupe, makeInput({
    frontTireTemperatureC: 38,
    rearTireTemperatureC: 62,
  }));
  const cold = calculateVehicleDynamics(prototypeTurboCoupe, makeInput({
    frontTireTemperatureC: -5,
    rearTireTemperatureC: -5,
  }));
  const wornVehicle = structuredClone(prototypeTurboCoupe);
  wornVehicle.rearTires.treadHealth = 0.1;
  const worn = calculateVehicleDynamics(wornVehicle, makeInput());
  assert.ok(warm.drivenAxleGripLimitN > cold.drivenAxleGripLimitN);
  assert.ok(warm.drivenAxleGripLimitN > worn.drivenAxleGripLimitN);
});

test("front-wheel-drive launch loses front-axle grip as acceleration transfers load rearward", () => {
  const fwdVehicle = structuredClone(prototypeTurboCoupe);
  fwdVehicle.drivetrain = "fwd";
  const fwd = calculateVehicleDynamics(fwdVehicle, makeInput());
  const rwd = calculateVehicleDynamics(prototypeTurboCoupe, makeInput());
  assert.ok(fwd.longitudinalLoadTransferN > 0);
  assert.ok(fwd.drivenAxleGripLimitN < rwd.drivenAxleGripLimitN);
});

test("disengaged clutch produces no drive force", () => {
  const result = calculateVehicleDynamics(prototypeTurboCoupe, makeInput({ clutchEngagement: 0 }));
  assert.equal(result.requestedDriveForceN, 0);
  assert.equal(result.appliedDriveForceN, 0);
});

test("braking reduces net acceleration", () => {
  const coasting = calculateVehicleDynamics(prototypeTurboCoupe, makeInput({ vehicleSpeedKph: 80, throttle: 0 }));
  const braking = calculateVehicleDynamics(prototypeTurboCoupe, makeInput({ vehicleSpeedKph: 80, throttle: 0, brakePedal: 0.5 }));
  assert.ok(braking.accelerationMps2 < coasting.accelerationMps2);
  assert.ok(braking.brakingForceN > 0);
});

test("runtime step integrates speed and distance and updates tyre temperature", () => {
  const initial = createVehicleDynamicsRuntimeState(prototypeTurboCoupe, 25);
  const step = stepVehicleDynamics(prototypeTurboCoupe, initial, {
    engineRpm: 4_500,
    engineTorqueNm: 550,
    gearIndex: 0,
    clutchEngagement: 1,
    throttle: 1,
    brakePedal: 0,
    roadSurface: "prepared-drag-strip",
    ambientTemperatureC: 25,
    dtSeconds: 0.1,
  });
  assert.ok(step.state.speedMps > 0);
  assert.ok(step.state.distanceM > 0);
  assert.ok(step.state.elapsedTimeS > initial.elapsedTimeS);
  assert.ok(step.state.rearTireTemperatureC >= initial.rearTireTemperatureC);
});

test("invalid throttle and oversized timestep are rejected", () => {
  assert.throws(() => calculateVehicleDynamics(prototypeTurboCoupe, makeInput({ throttle: 1.1 })), /Throttle/);
  const state = createVehicleDynamicsRuntimeState(prototypeTurboCoupe);
  assert.throws(() => stepVehicleDynamics(prototypeTurboCoupe, state, {
    engineRpm: 3_000, engineTorqueNm: 100, gearIndex: 0, clutchEngagement: 1,
    throttle: 0.5, brakePedal: 0, roadSurface: "clean-asphalt", ambientTemperatureC: 20,
    dtSeconds: 0.5,
  }), /0.25 seconds/);
});
