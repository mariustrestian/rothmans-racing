import assert from "node:assert/strict";
import test from "node:test";
import { RaceSession, normalizeStake, payoutFor, rankRacers, splitPot, readSnapshot, sanitizePilotName } from "../dist/index.js";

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
  session.setRules("b", { distanceM: 1000, stakeRc: 500 });
  assert.equal(session.view().distanceM, 500);
  session.setRules("a", { distanceM: 1000, stakeRc: 500 });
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

test("stakes stay between 100 and 5000 RC and zero means friendly", () => {
  assert.deepEqual([0, -5, 50, 750, 90_000, "500"].map(normalizeStake), [0, 0, 100, 750, 5000, 0]);
});

test("the winner takes the pot even when a pilot walks out", () => {
  const session = twoReady();
  session.setRules("a", { distanceM: 500, stakeRc: 1000 });
  session.setReady("a", true);
  session.setReady("b", true);
  session.start();
  session.remove("a");
  session.report("b", { finishS: 20 });
  assert.equal(payoutFor(session.view(), "b"), 2000);
});

test("stakes are refunded when nobody finishes", () => {
  const session = twoReady();
  session.setRules("a", { distanceM: 500, stakeRc: 300 });
  session.setReady("a", true);
  session.setReady("b", true);
  session.start();
  session.end();
  assert.equal(payoutFor(session.view(), "a"), 300);
  assert.equal(payoutFor(session.view(), "b"), 300);
});

test("balanced mode shares the pot by place and leaves the last pilot with nothing", () => {
  assert.deepEqual(splitPot(2000, 2, 2, "balanced"), [2000, 0]);
  assert.deepEqual(splitPot(3000, 3, 3, "balanced"), [2000, 1000, 0]);
  assert.deepEqual(splitPot(4000, 4, 4, "balanced"), [2001, 1333, 666, 0]);
  // Two of four did not finish: the whole pot is still paid out, 3:2.
  assert.deepEqual(splitPot(4000, 4, 2, "balanced"), [2400, 1600]);
  assert.deepEqual(splitPot(4000, 4, 4, "winner"), [4000, 0, 0, 0]);
});

test("a balanced money race pays second place", () => {
  const session = twoReady();
  session.add("c", "Третий", "toyota-corolla-e120-3zzfe");
  session.setRules("a", { distanceM: 500, stakeRc: 900, payoutMode: "balanced" });
  for (const id of ["a", "b", "c"]) session.setReady(id, true);
  session.start();
  session.report("a", { finishS: 22 });
  session.report("b", { finishS: 20 });
  session.report("c", { finishS: 25 });
  assert.deepEqual(["b", "a", "c"].map((id) => payoutFor(session.view(), id)), [1800, 900, 0]);
});

test("impossible times do not win the pot", () => {
  const room = new RaceSession();
  room.add("a", "A"); room.add("b", "B");
  room.setRules("a", { stakeRc: 5000 });
  room.setReady("a", true); room.setReady("b", true);
  room.start();
  room.report("a", { finishS: 0 }, 40);
  room.report("b", { finishS: 20 }, 40);
  assert.equal(payoutFor(room.view(), "a"), 0);
  assert.equal(payoutFor(room.view(), "b"), 10000);
});

test("a time longer than the race has run is rejected", () => {
  const room = new RaceSession();
  room.add("a", "A"); room.add("b", "B");
  room.setReady("a", true); room.setReady("b", true);
  room.start();
  room.report("a", { finishS: 14 }, 5);
  assert.equal(room.view().players[0].result.finishS, null);
});

test("two tabs of one save cannot race for money, but can for fun", () => {
  const session = new RaceSession();
  session.add("a", "A", "bmw-e39-520i-m54b22", undefined, undefined, "save-1");
  session.add("b", "B", "bmw-e39-520i-m54b22", undefined, undefined, "save-1");
  const ready = () => { session.setReady("a", true); session.setReady("b", true); return session.canStart(); };
  assert.equal(ready(), true);
  session.setRules("a", { distanceM: 500, stakeRc: 500 });
  assert.equal(ready(), false);
  assert.equal(session.view().sharedSave, true);
  session.remove("b");
  assert.equal(session.view().sharedSave, false);
});

test("new rules after a money race do not change its payout", () => {
  const session = new RaceSession();
  session.add("a", "A", "bmw-e39-520i-m54b22");
  session.add("b", "B", "bmw-e39-520i-m54b22");
  session.setRules("a", { distanceM: 500, stakeRc: 1000 });
  session.setReady("a", true);
  session.setReady("b", true);
  session.start();
  session.report("a", { finishS: 14 }, 60);
  session.report("b", { finishS: 15 }, 60);
  session.setRules("a", { distanceM: 500, stakeRc: 0 });
  assert.equal(payoutFor(session.view(), "a"), 2000);
});
