import assert from "node:assert/strict";
import test from "node:test";
import { RaceSession, rankRacers, readSnapshot, sanitizePilotName } from "../dist/index.js";

function twoReady() {
  const session = new RaceSession();
  session.add("a", "Марк", "bmw-e39-520i-m54b22");
  session.add("b", "Ion", "no-such-car");
  session.setReady("a", true);
  session.setReady("b", true);
  return session;
}

test("a race needs two pilots who are both ready", () => {
  const session = new RaceSession();
  session.add("a", "A", "bmw-e39-520i-m54b22");
  session.setReady("a", true);
  assert.equal(session.canStart(), false);
  assert.equal(twoReady().canStart(), true);
});

test("only the host changes the rules and it resets readiness", () => {
  const session = twoReady();
  session.setRules("b", { distanceM: 1000, garage: "own" });
  assert.equal(session.view().distanceM, 500);
  session.setRules("a", { distanceM: 1000, garage: "own" });
  assert.equal(session.view().distanceM, 1000);
  assert.equal(session.canStart(), false);
});

test("results are ranked by time and a false start comes last", () => {
  const session = twoReady();
  session.add("c", "C", "bmw-e39-520i-m54b22");
  session.setReady("c", true);
  session.start();
  session.report("a", { foul: true, finishS: 1 });
  session.report("b", { finishS: 21.5 });
  session.report("c", { finishS: null });
  assert.equal(session.view().phase, "results");
  assert.deepEqual(rankRacers(session.view().players).map((racer) => racer.id), ["b", "c", "a"]);
});

test("a pilot leaving does not stall the race and the host passes on", () => {
  const session = twoReady();
  session.start();
  session.report("b", { finishS: 20 });
  session.remove("a");
  assert.equal(session.view().phase, "results");
  assert.equal(session.view().hostId, "b");
});

test("bad input from a client is rejected", () => {
  assert.equal(sanitizePilotName("<img src=x>"), "img srcx");
  assert.equal(readSnapshot({ distanceM: Number.NaN }), null);
});
