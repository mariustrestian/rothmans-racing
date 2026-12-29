import test from "node:test";
import assert from "node:assert/strict";
import { backfireLevel, createBackfireState, getVehicleById, stepBackfire } from "../dist/index.js";

const car = (id) => getVehicleById(id);
const frame = (changes) => ({ rpm: 6_000, redlineRpm: 7_000, throttle: 1, shifting: false, limiter: false, ...changes });
const half = () => 0.5;

/** Pops over one second of the same frame. */
function pops(state, level, changes) {
  let count = 0;
  for (let i = 0; i < 60; i += 1) if (stepBackfire(state, level, frame(changes), 1 / 60, half) > 0) count += 1;
  return count;
}

test("diesels and ordinary stock cars never pop; exhaust and factory sports cars do", () => {
  assert.equal(backfireLevel(car("dacia-duster-i-k9k"), ["sport-exhaust"]), 0);
  assert.equal(backfireLevel(car("lada-vaz-2106-16"), []), 0);
  assert.ok(backfireLevel(car("lada-vaz-2106-16"), ["sport-exhaust"]) > 0);
  assert.ok(backfireLevel(car("mitsubishi-lancer-evo-viii-4g63"), []) > 0);
});

test("lifting off at high revs gives a short burst", () => {
  const state = createBackfireState();
  assert.equal(pops(state, 1, {}), 0);
  assert.ok(pops(state, 1, { throttle: 0 }) >= 3);
  assert.equal(pops(state, 1, { throttle: 0 }), 0);
});

test("a hard upshift bangs once and the limiter keeps popping", () => {
  const state = createBackfireState();
  stepBackfire(state, 0.8, frame({}), 1 / 60, half);
  assert.equal(pops(state, 0.8, { shifting: true }), 1);
  assert.ok(pops(createBackfireState(), 0.8, { limiter: true }) > 3);
  assert.equal(pops(createBackfireState(), 0.8, { limiter: true, rpm: 1_000 }), 0);
});

test("a quiet car stays quiet", () => {
  const state = createBackfireState();
  assert.equal(pops(state, 0, { limiter: true }) + pops(state, 0, { throttle: 0 }), 0);
});
