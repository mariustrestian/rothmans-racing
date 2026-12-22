import test from "node:test";
import assert from "node:assert/strict";
import {
  applyTransmissionTuning,
  calculateDrivelineState,
  calculateEngineRpmAtSpeed,
  calculateGearSpeedTable,
  calculatePostShiftRpm,
  calculateTireRadiusM,
  calculateVehicleSpeedAtRpmKph,
  getDefaultTransmissionTuning,
  normalizeTransmissionTuning,
  prototypeTurboCoupe,
} from "../dist/index.js";

test("tire radius is calculated from width, aspect ratio and rim diameter", () => {
  const radius = calculateTireRadiusM(prototypeTurboCoupe.rearTires);
  const expected = (17 * 25.4 + 2 * (245 * 0.40)) / 2_000;
  assert.ok(Math.abs(radius - expected) < 1e-12);
});

test("locked driveline speed and RPM calculations are inverse operations", () => {
  const speed = calculateVehicleSpeedAtRpmKph(prototypeTurboCoupe, 0, 4_500);
  const rpm = calculateEngineRpmAtSpeed(prototypeTurboCoupe, 0, speed);
  assert.ok(Math.abs(rpm - 4_500) < 1e-8);
});

test("an upshift lowers engine RPM in proportion to the next gear ratio", () => {
  const rpmAfterShift = calculatePostShiftRpm(prototypeTurboCoupe, 0, 1, 6_500);
  const expected = 6_500 * (2.05 / 3.10);
  assert.ok(Math.abs(rpmAfterShift - expected) < 1e-9);
  assert.ok(rpmAfterShift < 6_500);
});

test("gear speed table is generated for every forward gear", () => {
  const rows = calculateGearSpeedTable(prototypeTurboCoupe);
  assert.equal(rows.length, prototypeTurboCoupe.transmission.gearRatios.length);
  assert.equal(rows[0].gearNumber, 1);
  assert.equal(rows.at(-1).gearNumber, 5);
  assert.ok(rows[0].speedAtRpmLimitKph < rows.at(-1).speedAtRpmLimitKph);
});

test("neutral and fully disengaged clutch transmit no drive torque", () => {
  const neutral = calculateDrivelineState(prototypeTurboCoupe, {
    engineRpm: 4_500, engineTorqueNm: 300, gearIndex: null,
    clutchEngagement: 1, vehicleSpeedKph: 0,
  });
  const pedalDown = calculateDrivelineState(prototypeTurboCoupe, {
    engineRpm: 4_500, engineTorqueNm: 300, gearIndex: 0,
    clutchEngagement: 0, vehicleSpeedKph: 0,
  });
  assert.equal(neutral.wheelTractiveForceN, 0);
  assert.equal(pedalDown.wheelTractiveForceN, 0);
  assert.equal(pedalDown.clutchTorqueTransmittedNm, 0);
});

test("lower gears multiply wheel torque more strongly than higher gears", () => {
  const first = calculateDrivelineState(prototypeTurboCoupe, {
    engineRpm: 4_000, engineTorqueNm: 250, gearIndex: 0,
    clutchEngagement: 1, vehicleSpeedKph: 0,
  });
  const second = calculateDrivelineState(prototypeTurboCoupe, {
    engineRpm: 4_000, engineTorqueNm: 250, gearIndex: 1,
    clutchEngagement: 1, vehicleSpeedKph: 0,
  });
  assert.ok(first.gearboxOutputTorqueNm > second.gearboxOutputTorqueNm);
  assert.ok(first.wheelTractiveForceN > second.wheelTractiveForceN);
});

test("clutch capacity limits transmitted torque and estimates slip heat rate", () => {
  const state = calculateDrivelineState(prototypeTurboCoupe, {
    engineRpm: 4_500, engineTorqueNm: 500, gearIndex: 0,
    clutchEngagement: 1, vehicleSpeedKph: 0,
  });
  assert.equal(state.clutchCapacityLimited, true);
  assert.equal(state.clutchTorqueTransmittedNm, 420 * 0.98);
  assert.ok(state.clutchSlipRpm > 0);
  assert.ok(state.clutchSlipPowerKw > 0);
});

test("partial clutch engagement scales torque capacity", () => {
  const half = calculateDrivelineState(prototypeTurboCoupe, {
    engineRpm: 3_000, engineTorqueNm: 300, gearIndex: 0,
    clutchEngagement: 0.5, vehicleSpeedKph: 0,
  });
  assert.equal(half.clutchTorqueTransmittedNm, 420 * 0.98 * 0.5);
  assert.equal(half.clutchCapacityLimited, true);
});

test("transmission tuning keeps ratios descending and applies to vehicle copy", () => {
  const defaults = getDefaultTransmissionTuning(prototypeTurboCoupe);
  const normalized = normalizeTransmissionTuning(prototypeTurboCoupe, {
    ...defaults,
    gearRatios: [3.2, 2.1, 1.5, 1.05, 0.82],
    finalDriveRatio: 4.1,
    clutchTorqueCapacityNm: 600,
  });
  const tuned = applyTransmissionTuning(prototypeTurboCoupe, normalized);
  assert.deepEqual(tuned.transmission.gearRatios, [3.2, 2.1, 1.5, 1.05, 0.82]);
  assert.equal(tuned.transmission.finalDriveRatio, 4.1);
  assert.equal(tuned.transmission.clutchTorqueCapacityNm, 600);
  assert.equal(prototypeTurboCoupe.transmission.finalDriveRatio, 3.9);
});

test("invalid stored ratio stacks fall back to factory ratios", () => {
  const defaults = getDefaultTransmissionTuning(prototypeTurboCoupe);
  const normalized = normalizeTransmissionTuning(prototypeTurboCoupe, {
    ...defaults,
    gearRatios: [1.1, 1.2, 1.3, 1.4, 1.5],
  });
  assert.deepEqual(normalized.gearRatios, defaults.gearRatios);
});
