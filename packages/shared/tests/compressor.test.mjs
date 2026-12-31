import assert from "node:assert/strict";
import test from "node:test";
import { calculateEnginePoint, getVehicleById } from "../dist/index.js";

const engine = getVehicleById("volkswagen-passat-b5-18t-aeb").engine;
const choked = (kgS) => ({ ...engine, turbocharger: { ...engine.turbocharger, chokeMassFlowKgS: kgS } });

test("a compressor with room to spare changes nothing", () => {
  assert.deepEqual(calculateEnginePoint(choked(5), 5_000), calculateEnginePoint(engine, 5_000));
});

test("a choked compressor caps air mass and torque", () => {
  const point = calculateEnginePoint(choked(0.05), 5_000);
  assert.ok(Math.abs(point.airMassFlowKgS - 0.05) < 1e-9);
  assert.ok(point.torqueNm < calculateEnginePoint(engine, 5_000).torqueNm);
});

test("a choke flow must be positive", () => {
  assert.throws(() => calculateEnginePoint(choked(0), 3_000));
});
