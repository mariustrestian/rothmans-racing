import assert from "node:assert/strict";
import test from "node:test";
import { calculateEnginePoint, getVehicleById } from "../dist/index.js";

const engine = getVehicleById("toyota-corolla-e120-3zzfe").engine;
const withFuel = (patch) => ({ ...engine, fuelSystem: { ...engine.fuelSystem, ...patch } });

test("an ample pump and no dead time change nothing", () => {
  assert.deepEqual(
    calculateEnginePoint(withFuel({ pumpFlowLph: 1_000, injectorDeadTimeMs: 0 }), 5_000),
    calculateEnginePoint(engine, 5_000),
  );
});

test("a weak pump cuts torque and is reported as the limit", () => {
  const starved = calculateEnginePoint(withFuel({ pumpFlowLph: 10 }), 5_000);
  assert.ok(starved.torqueNm < calculateEnginePoint(engine, 5_000).torqueNm);
  assert.equal(starved.limitReason, "fuel-pump");
  assert.ok(Math.abs(starved.fuelMassFlowKgS - 10 / 3_600 * engine.fuelSystem.fuelDensityKgL) < 1e-9);
});

test("injector dead time takes more flow as RPM rises", () => {
  const small = { injectorFlowCcMin: 40 };
  const share = (rpm) => calculateEnginePoint(withFuel({ ...small, injectorDeadTimeMs: 1 }), rpm).fuelMassFlowKgS
    / calculateEnginePoint(withFuel(small), rpm).fuelMassFlowKgS;
  assert.ok(share(6_000) < share(3_000));
  assert.ok(share(3_000) < 1);
});

test("impossible fuel hardware values are rejected", () => {
  assert.throws(() => calculateEnginePoint(withFuel({ pumpFlowLph: 0 }), 3_000));
  assert.throws(() => calculateEnginePoint(withFuel({ injectorDeadTimeMs: -1 }), 3_000));
});
