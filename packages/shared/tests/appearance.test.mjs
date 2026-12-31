import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../dist/index.js";

const car = "toyota-corolla-e120-3zzfe";
const rich = () => Object.assign(S.newCareer(car), { credits: 10000 });

test("unknown looks fall back to stock", () => {
  assert.deepEqual(S.parseLook(undefined), S.stockLook());
  assert.deepEqual(S.parseLook({ paint: "nope", wheels: 5, extra: "x" }), S.stockLook());
});

test("an option is paid for once and then refits free", () => {
  const state = rich();
  const spoiler = S.findLookOption("spoiler", "wing");
  assert.ok(S.applyLook(state, car, "spoiler", "wing"));
  assert.ok(S.applyLook(state, car, "spoiler", "stock"));
  assert.ok(S.applyLook(state, car, "spoiler", "wing"));
  assert.equal(state.credits, 10000 - spoiler.price);
  assert.equal(state.cars[car].look.spoiler, "wing");
});

test("a setup is bought whole or not at all", () => {
  const state = Object.assign(rich(), { credits: 2000 });
  const look = { ...S.stockLook(), neon: S.LOOK_SLOTS.find((s) => s.slot === "neon").options[1].id, spoiler: "wing" };
  assert.equal(S.applyLooks(state, car, look), false);
  assert.equal(state.credits, 2000);
  assert.equal(state.cars[car].look, undefined);
});

test("the look and what was paid for survive a save", () => {
  const state = rich();
  S.applyLook(state, car, "drop", "low");
  const loaded = S.parseCareer(JSON.parse(JSON.stringify(state)));
  assert.equal(loaded.cars[car].look.drop, "low");
  assert.deepEqual(loaded.cars[car].paidLooks, ["drop:low"]);
});

test("online racers carry a sanitized look", () => {
  const session = new S.RaceSession();
  session.add("a", "A", car, { drop: "low", paint: "<script>" });
  assert.deepEqual(session.view().players[0].look, { ...S.stockLook(), drop: "low" });
  session.setCar("a", car, { tint: "dark" });
  assert.equal(session.view().players[0].look.tint, "dark");
});
