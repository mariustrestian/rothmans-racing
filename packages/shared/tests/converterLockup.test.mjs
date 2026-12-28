import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../dist/index.js";

test("the converter lock-up takes up slip without jerking the revs down", () => {
  const base = S.VEHICLE_CATALOG.find((vehicle) => vehicle.id === "mercedes-s500-w140-m119");
  for (const finalDrive of [0.85, 1, 1.2]) {
    const vehicle = { ...base, transmission: { ...base.transmission,
      finalDriveRatio: base.transmission.finalDriveRatio * finalDrive } };
    const state = S.createPowertrainState(vehicle, 20);
    let previous = null;
    let sinceShiftS = 9;
    for (let i = 0; i < 60 * 40 && state.dynamics.distanceM < 1_000; i += 1) {
      S.stepPowertrain(vehicle, state, { throttle: 1, brake: 0, clutchEngagement: 1 },
        { roadSurface: "prepared-drag-strip", ambientTemperatureC: 20 }, 1 / 60);
      S.updateAutomaticShifting(vehicle, state, S.recommendedUpshiftRpm(vehicle));
      sinceShiftS = state.shiftRemainingS > 0 ? 0 : sinceShiftS + 1 / 60;
      if (previous !== null && sinceShiftS > 0.5) {
        assert.ok(previous - state.engineRpm < 60,
          `revs fell from ${Math.round(previous)} to ${Math.round(state.engineRpm)} in one frame`);
      }
      previous = state.engineRpm;
    }
  }
});
