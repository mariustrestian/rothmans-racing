import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../dist/index.js";

const fixed = (value) => () => value;
const start = () => S.newCareer("toyota-corolla-e120-3zzfe");
/** Wins every event up to and including the given one. */
function winUntil(state, eventId, random = fixed(0.4)) {
  for (const event of S.EVENTS) {
    const outcome = S.applyEventResult(state, event.id, 1, random);
    assert.ok(outcome, `${event.id} should be open`);
    if (event.id === eventId) return outcome;
  }
}

test("four leagues each end in a one-on-one boss race with real cars and parts", () => {
  assert.equal(S.LEAGUES.length, 4);
  for (const league of S.LEAGUES) {
    const events = S.leagueEvents(league.id);
    const bosses = events.filter((event) => event.bossId);
    assert.deepEqual(bosses.map((event) => event.distanceM), [500, 1000]);
    assert.deepEqual(events.slice(-2), bosses);
    assert.ok(bosses.every((event) => event.rivals.length === 1));
    assert.equal(S.getDriver(bosses[0].rivals[0]), S.getDriver(S.getBoss(bosses[0].bossId).driverId));
  }
  for (const driver of S.DRIVERS) {
    const vehicle = S.buildDriverVehicle(driver);
    assert.doesNotThrow(() => S.validateVehicleSpec(vehicle), driver.id);
  }
  assert.ok(S.EVENTS.every((event) => event.bossId || event.rivals.length === 2 || event.rivals.length === 3));
});

test("drivers are simulated independently and ranked by their own times", () => {
  for (const eventId of ["l1-first", "l1-four"]) {
    let seed = 3;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const grid = S.getCareerEvent(eventId).rivals.map((id) => {
      const driver = S.getDriver(id);
      const vehicle = S.buildDriverVehicle(driver);
      return { id, vehicle, plan: S.createDriverPlan(vehicle, driver.personality, driver.skill, random),
        state: S.createPowertrainState(vehicle), finishS: null };
    });
    for (let t = -1; t < 60; t += 1 / 60) {
      for (const car of grid) {
        if (car.finishS !== null) continue;
        S.updateAutomaticShifting(car.vehicle, car.state, car.plan.upshiftRpm);
        S.stepPowertrain(car.vehicle, car.state, S.driverControls(car.plan, car.state, t),
          { roadSurface: "prepared-drag-strip", ambientTemperatureC: 20 }, 1 / 60);
        // Like the race scene, take off the time spent past the line, or cars in one frame tie.
        const { distanceM, speedMps } = car.state.dynamics;
        if (distanceM >= 500) car.finishS = t - (distanceM - 500) / speedMps;
      }
    }
    assert.equal(new Set(grid.map((car) => car.state)).size, grid.length);
    assert.ok(grid.every((car) => car.finishS > 15 && car.finishS < 45), eventId);
    assert.equal(new Set(grid.map((car) => car.finishS)).size, grid.length);
    const ranked = S.rankRacers(grid.map((car) => ({ id: car.id, inRace: true, result: { finishS: car.finishS, foul: false } })));
    assert.deepEqual(ranked.map((racer) => racer.result.finishS), grid.map((car) => car.finishS).sort((a, b) => a - b));
  }
});

test("prizes follow the finishing place and only good places unlock the next event", () => {
  const state = start();
  const third = S.applyEventResult(state, "l1-first", 3);
  assert.equal(third.cleared, false);
  assert.equal(third.rewardRc, 385);
  assert.equal(S.applyEventResult(state, "l1-parking", 1), null, "locked events cannot be raced");
  const second = S.applyEventResult(state, "l1-first", 2);
  assert.equal(second.cleared, true);
  assert.equal(second.rewardRc, 715);
  assert.equal(S.applyEventResult(state, "l1-first", null).rewardRc, 0);
  assert.ok(S.isEventOpen(state, S.getCareerEvent("l1-parking")));
  assert.equal(S.applyEventResult(state, "l1-parking", 4).rewardRc, Math.round(1300 * 0.15));
});

test("a boss opens the next league and rolls its tokens only once", () => {
  const state = start();
  winUntil(state, "l1-champ");
  assert.equal(S.applyEventResult(state, "l1-boss", 2).newBossId, null);
  assert.equal(S.isLeagueOpen(state, "city"), false);
  assert.equal(S.applyEventResult(state, "l1-boss2", 1), null, "1000 m opens after 500 m");
  assert.equal(S.applyEventResult(state, "l1-boss", 1, fixed(0.4)).newBossId, null, "one leg is not enough");
  assert.equal(S.isLeagueOpen(state, "city"), false);
  assert.equal(S.applyEventResult(state, "l1-boss2", 1, fixed(0.4)).newBossId, "zheka");
  assert.equal(S.isLeagueOpen(state, "city"), true);
  const reward = structuredClone(state.bossRewards.zheka);
  assert.deepEqual([...reward.tokens].sort(), ["car", "money", "service", "upgrade"]);
  assert.ok(reward.moneyRc >= 2000 && reward.moneyRc <= 4000);
  const rematch = S.applyEventResult(state, "l1-boss", 1, fixed(0.9));
  assert.equal(rematch.newBossId, null);
  assert.equal(rematch.rewardRc, 2000);
  assert.deepEqual(state.bossRewards.zheka, reward);
});

test("token positions are random", () => {
  const orders = new Set();
  for (let seed = 1; seed < 40; seed += 1) {
    const state = start();
    let value = seed * 7919;
    winUntil(state, "l1-boss2", () => (value = (value * 16807) % 2147483647) / 2147483647);
    orders.add(state.bossRewards.zheka.tokens.join());
  }
  assert.ok(orders.size > 8, String(orders.size));
});

test("exactly two tokens can be opened, and a reload neither reshuffles nor repeats them", () => {
  const state = start();
  winUntil(state, "l1-boss2");
  const order = [...state.bossRewards.zheka.tokens];
  assert.ok(S.claimToken(state, "zheka", 0));
  const reloaded = S.parseCareer(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(reloaded.bossRewards.zheka.tokens, order);
  assert.equal(S.pendingBossReward(reloaded), "zheka");
  assert.equal(S.claimToken(reloaded, "zheka", 0), null, "the same token twice");
  assert.ok(S.claimToken(reloaded, "zheka", 1));
  const credits = reloaded.credits;
  for (let index = 0; index < 4; index += 1) assert.equal(S.claimToken(reloaded, "zheka", index), null);
  assert.equal(reloaded.credits, credits);
  assert.equal(S.pendingBossReward(S.parseCareer(JSON.parse(JSON.stringify(reloaded)))), null);
});

function beatenWith(kind, carId = "toyota-corolla-e120-3zzfe") {
  const state = S.newCareer(carId);
  winUntil(state, "l1-boss2");
  const result = S.claimToken(state, "zheka", state.bossRewards.zheka.tokens.indexOf(kind));
  return { state, result };
}

test("the money token pays the amount fixed at victory", () => {
  const state = start();
  winUntil(state, "l1-boss2");
  const before = state.credits;
  S.claimToken(state, "zheka", state.bossRewards.zheka.tokens.indexOf("money"));
  assert.equal(state.credits - before, state.bossRewards.zheka.moneyRc);
});

test("a service voucher restores any owned car and is spent only on success", () => {
  const { state } = beatenWith("service");
  const car = state.cars["toyota-corolla-e120-3zzfe"];
  Object.assign(car.condition, { fuelL: 1, oil: 0.1, tyres: 0.4, clutch: 0.5, engine: 0.6, coolant: 0.2, faults: [{ id: "gearbox", severity: 2, races: 4 }] });
  assert.equal(S.useServiceVoucher(state, "bmw-e39-520i-m54b22"), false);
  assert.equal(S.useServiceVoucher(state, "toyota-corolla-e120-3zzfe"), true);
  assert.equal(S.needsService("toyota-corolla-e120-3zzfe", car.condition), false);
  assert.equal(state.vouchers.service, 0);
  assert.equal(S.useServiceVoucher(state, "toyota-corolla-e120-3zzfe"), false);
});

test("an upgrade voucher fits one compatible part and nothing else", () => {
  const { state } = beatenWith("upgrade");
  const id = "toyota-corolla-e120-3zzfe";
  assert.equal(S.useUpgradeVoucher(state, id, "turbo-stage-1"), false, "needs a factory turbo");
  assert.equal(S.useUpgradeVoucher(state, id, "no-such-part"), false);
  assert.equal(state.vouchers.upgrade, 1);
  const credits = state.credits;
  assert.equal(S.useUpgradeVoucher(state, id, "turbo-kit-race"), true);
  assert.deepEqual(state.cars[id].installed, ["turbo-kit-race"]);
  assert.equal(state.credits, credits);
  assert.equal(S.useUpgradeVoucher(state, id, "cold-air-intake"), false);
});

test("the boss car arrives with every part it raced with", () => {
  const { state, result } = beatenWith("car");
  assert.equal(result.vehicleId, "lada-2114-21114");
  const car = state.cars[result.vehicleId];
  assert.deepEqual(car.installed, S.getDriver("boss-zheka").parts);
  assert.equal(car.boss, "zheka");
  assert.deepEqual(S.parseCareer(JSON.parse(JSON.stringify(state))).cars[result.vehicleId].installed, car.installed);
});

test("an already owned boss model is paid out instead of duplicated", () => {
  const { state, result } = beatenWith("car", "lada-2114-21114");
  assert.equal(result.vehicleId, undefined);
  assert.equal(result.rc, S.bossCarValue("zheka"));
  assert.deepEqual(state.cars["lada-2114-21114"].installed, []);
});

test("old saves keep cars, parts and money, and get no boss rewards", () => {
  const old = {
    credits: 4321, completedRaces: 20, wins: 12, draws: 1, losses: 7, wonEventIds: ["yard", "night", "city", "ring", "club", "final"],
    cars: { "bmw-e39-520i-m54b22": { owned: ["cold-air-intake"], installed: ["cold-air-intake"], condition: { fuelL: 12, oil: 0.5 } } },
  };
  const state = S.parseCareer(old);
  assert.equal(state.credits, 4321);
  assert.deepEqual(state.cars["bmw-e39-520i-m54b22"].installed, ["cold-air-intake"]);
  assert.equal(state.cars["bmw-e39-520i-m54b22"].condition.oil, 0.5);
  assert.equal(state.wins, 12);
  assert.ok(state.wonEventIds.includes("final") && state.wonEventIds.includes("l1-champ"));
  assert.deepEqual(state.bossRewards, {});
  assert.deepEqual(state.vouchers, { service: 0, upgrade: 0 });
  assert.ok(S.isEventOpen(state, S.getCareerEvent("l1-boss")));
  assert.equal(S.isLeagueOpen(state, "city"), false);
});

test("damaged data is rejected or neutralised", () => {
  assert.equal(S.parseCareer(null), null);
  assert.equal(S.parseCareer({ cars: { nope: {} } }), null);
  const state = S.parseCareer({
    cars: { "lada-priora-21126": { installed: ["x", "sport-exhaust", "sport-exhaust"], boss: "nobody" } },
    credits: -5, vouchers: { service: "9", upgrade: 1.5 }, bossRewards: { zheka: { tokens: ["money", "money"] }, ghost: {} },
  });
  assert.equal(state.credits, 0);
  assert.deepEqual(state.cars["lada-priora-21126"].installed, ["sport-exhaust"]);
  assert.equal(state.cars["lada-priora-21126"].boss, undefined);
  assert.deepEqual(state.vouchers, { service: 0, upgrade: 0 });
  assert.equal(S.claimToken(state, "zheka", 3), null);
  assert.equal(state.bossRewards.ghost, undefined);
});

test("an impossible part list does not lose the save", () => {
  const state = S.parseCareer({ credits: 70, cars: { "bmw-e39-520i-m54b22": { installed: ["turbo-kit-race", "turbo-stage-2", "sport-exhaust"] } } });
  assert.equal(state.credits, 70);
  const installed = state.cars["bmw-e39-520i-m54b22"].installed;
  assert.doesNotThrow(() => S.buildVehicleWithParts(S.getVehicleById("bmw-e39-520i-m54b22"), installed));
});

test("only the three least powerful cars are offered to start with", () => {
  assert.deepEqual(S.starterVehicles().map((car) => car.id),
    ["dacia-1310-14", "lada-vaz-2106-16", "lada-2114-21114"]);
  // The order of the catalogue does not matter.
  assert.deepEqual(S.starterVehicles([...S.VEHICLE_CATALOG].reverse()), S.starterVehicles());
});

const places = (eventId, car, driving) => {
  const event = S.getCareerEvent(eventId);
  const times = S.balancedGrid(eventId, car).map(({ driver, vehicle }) => S.simulateRun(vehicle,
    S.createDriverPlan(vehicle, driver.personality, driver.skill, () => 0.5), event.distanceM));
  return 1 + times.filter((time) => time < driving(car, event.distanceM)).length;
};
/** A late start, a weak launch, a slow clutch and early shifts. */
const clumsy = (car, distance) => {
  const plan = S.createDriverPlan(car, "steady", 0.4, () => 0.5);
  return S.simulateRun(car, { ...plan, reactionS: 1, launchRpm: 1800, releaseS: 0.9, upshiftRpm: plan.upshiftRpm * 0.93, throttle: 1 }, distance);
};

test("every stock car clears the four opening races even when driven clumsily", () => {
  for (const car of S.VEHICLE_CATALOG) {
    for (const event of S.EVENTS.slice(0, 4)) assert.ok(places(event.id, car, clumsy) <= 2, `${car.id} ${event.id}`);
  }
});

test("rivals grow with the player's car and close in as the career goes on", () => {
  const stock = S.getVehicleById("toyota-corolla-e120-3zzfe");
  const tuned = S.buildVehicleWithParts(stock, ["turbo-kit-street", "tyres-sport", "clutch-sport"]).vehicle;
  const power = (eventId, car) => S.summarizeVehicle(S.balancedGrid(eventId, car)[0].vehicle).peakPower.powerHp;
  assert.ok(power("l1-first", tuned) > power("l1-first", stock) * 1.15);
  assert.ok(S.difficultyMargin(S.getCareerEvent("l1-first")) > S.difficultyMargin(S.getCareerEvent("c-sprint")));
  assert.ok(S.difficultyMargin(S.getCareerEvent("c-sprint")) > S.difficultyMargin(S.getCareerEvent("e-boss")));
  // Upgrades still pay off: the stock car is nowhere in the final, the fully built one wins it.
  assert.equal(places("e-boss", stock, S.referenceTime), 2);
  const full = ["cold-air-intake", "sport-exhaust", "tyres-drag", "weight-stage-2", "turbo-kit-race", "front-mount-intercooler",
    "forged-race-internals", "clutch-race", "sequential-gearbox", "ported-cylinder-head", "nitrous-shot-150"]
    .reduce((list, id) => S.installEnginePart(stock, list, id), []);
  assert.equal(places("e-boss", S.buildVehicleWithParts(stock, full).vehicle, S.referenceTime), 1);
});

test("beating Foma in the finale gives the W202 back as he built it", () => {
  const state = start();
  winUntil(state, "e-boss");
  assert.equal(state.cars[S.HERO_CAR_ID], undefined);
  assert.equal(S.applyEventResult(state, "e-boss2", 1, fixed(0.4)).newBossId, S.FINAL_BOSS_ID);
  const car = state.cars[S.HERO_CAR_ID];
  assert.equal(car.boss, S.FINAL_BOSS_ID);
  assert.deepEqual(car.installed, S.getDriver("boss-rothman").parts);
});

test("no grid has two rivals under one name", () => {
  for (const event of S.EVENTS) {
    const names = event.rivals.map((id) => S.getDriver(id).name);
    assert.equal(new Set(names).size, names.length, event.id);
  }
  assert.doesNotThrow(() => S.buildDriverVehicle(S.HERO_DRIVER));
});