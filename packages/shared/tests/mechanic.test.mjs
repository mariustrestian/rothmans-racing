import test from "node:test";
import assert from "node:assert/strict";
import {
  MECHANIC_RANKS, canRepairByHand, mechanicRank, newCareer, parseCareer, repairByHand,
} from "../dist/index.js";

const CAR = "lada-vaz-2106-16";
const win = () => 0;
const fail = () => 0.999;

function career(changes = {}) {
  const state = newCareer(CAR);
  Object.assign(state.cars[CAR].condition, changes);
  return state;
}

test("five ranks go from 20 % to 100 %", () => {
  assert.deepEqual(MECHANIC_RANKS.map((rank) => rank.chance), [0.2, 0.4, 0.6, 0.8, 1]);
  assert.equal(mechanicRank(99).level, 1);
  assert.equal(mechanicRank(100).level, 2);
  assert.equal(mechanicRank(10_000).level, 5);
});

test("only parts with 20-50 % life left can be repaired by hand", () => {
  for (const [life, allowed] of [[0.19, false], [0.2, true], [0.5, true], [0.51, false]]) {
    assert.equal(canRepairByHand(career({ clutch: life }), CAR, "clutch"), allowed, String(life));
  }
});

test("success restores the part, failure takes 20 % and gives less experience", () => {
  const good = career({ engine: 0.4 });
  assert.equal(repairByHand(good, CAR, "engine", win).xp, 25);
  assert.equal(good.cars[CAR].condition.engine, 1);

  const bad = career({ engine: 0.4 });
  assert.equal(repairByHand(bad, CAR, "engine", fail).xp, 10);
  assert.ok(Math.abs(bad.cars[CAR].condition.engine - 0.2) < 1e-9);
  assert.equal(bad.mechanicXp, 10);
});

test("a failed fix brings a light breakdown two races closer to serious; serious ones need the service", () => {
  const state = career({ faults: [{ id: "misfire", severity: 1, races: 0 }] });
  assert.equal(repairByHand(state, CAR, "fault:misfire", fail).worsened, false);
  assert.equal(state.cars[CAR].condition.faults[0].races, 2);
  assert.equal(repairByHand(state, CAR, "fault:misfire", fail).worsened, true);
  assert.equal(repairByHand(state, CAR, "fault:misfire", win), null);

  const fixed = career({ faults: [{ id: "misfire", severity: 1, races: 0 }] });
  repairByHand(fixed, CAR, "fault:misfire", win);
  assert.equal(fixed.cars[CAR].condition.faults.length, 0);
});

test("a blown engine cannot be repaired by hand", () => {
  const state = career({ faults: [{ id: "blown-engine", severity: 2, races: 0 }], engine: 0.05 });
  assert.equal(repairByHand(state, CAR, "fault:blown-engine", win), null);
  assert.equal(repairByHand(state, CAR, "engine", win), null);
});

test("experience is saved and old saves start at zero", () => {
  const state = career();
  state.mechanicXp = 260;
  assert.equal(parseCareer(JSON.parse(JSON.stringify(state))).mechanicXp, 260);
  delete state.mechanicXp;
  state.reputation = 500;
  assert.equal(parseCareer(state).mechanicXp, 0);
});
