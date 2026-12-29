import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../dist/index.js";

const fixed = (value) => () => value;
const start = () => S.newCareer("toyota-corolla-e120-3zzfe");
/** Seeded random numbers. */
const seeded = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** Wins every event up to and including the given one. */
function winUntil(state, eventId, random = fixed(0.4)) {
  for (const event of S.EVENTS) {
    const outcome = S.applyEventResult(state, event.id, 1, random);
    assert.ok(outcome, `${event.id} should be open`);
    if (event.id === eventId) return outcome;
  }
}

test("the Northern Ten: races before each boss, then 500 and 1000 m one on one", () => {
  assert.deepEqual(S.LEAGUES.map((league) => league.title), ["Сосик", "Килат", "Лилия", "Серый", "Кагор",
    "Кристиан", "Винчестер", "Гослинг", "Дракула", "Фома"]);
  assert.deepEqual(S.LEAGUES.map((league) => S.leagueEvents(league.id).filter((e) => !e.bossId).length),
    [3, 3, 4, 4, 5, 5, 6, 7, 8, 10]);
  const ordinary = S.EVENTS.filter((event) => !event.bossId);
  const share = ordinary.filter((event) => event.distanceM === 1000).length / ordinary.length;
  assert.ok(share >= 0.3 && share <= 0.4, String(share));
  for (const league of S.LEAGUES) {
    const bosses = S.leagueEvents(league.id).filter((event) => event.bossId);
    assert.deepEqual(bosses.map((event) => event.distanceM), [500, 1000]);
    assert.deepEqual(S.leagueEvents(league.id).slice(-2), bosses);
  }
  for (const driver of [...S.DRIVERS, S.HERO_DRIVER, S.PROLOGUE_RIVAL]) {
    // Every listed part must really fit.
    assert.doesNotThrow(() => S.validateVehicleSpec(S.buildDriverVehicle(driver)), driver.id);
  }
});

test("bosses get faster up the ladder, and the hero's W202 beats the Astra it lost to", () => {
  const time = (driver, distance) => S.referenceTime(S.buildDriverVehicle(driver), distance);
  for (const distance of [500, 1000]) {
    const times = S.DRIVERS.map((driver) => time(driver, distance));
    times.slice(1).forEach((value, i) => assert.ok(value < times[i], `${S.DRIVERS[i + 1].id} ${distance}`));
    assert.ok(time(S.HERO_DRIVER, distance) < time(S.PROLOGUE_RIVAL, distance));
  }
});

test("an ordinary race draws three different names and cars, never a boss", () => {
  const player = S.getVehicleById("dacia-1310-14");
  const bosses = new Set(S.DRIVERS.map((driver) => driver.name));
  const seen = new Set();
  for (let seed = 1; seed <= 8; seed += 1) {
    const grid = S.balancedGrid("kagor-1", player, seeded(seed * 991));
    assert.equal(grid.length, 3);
    assert.equal(new Set(grid.map((entry) => entry.driver.name)).size, 3);
    assert.equal(new Set([player.id, ...grid.map((entry) => entry.vehicle.id)]).size, 4);
    for (const { driver } of grid) {
      assert.ok(S.BOT_NAMES.includes(driver.name) && !bosses.has(driver.name), driver.name);
      seen.add(driver.name);
    }
  }
  assert.ok(seen.size > 8);
});

test("random rivals beat a badly started car and keep up with a tuned one", () => {
  const stock = S.getVehicleById("lada-vaz-2106-16");
  const tuned = S.buildVehicleWithParts(stock, ["turbo-kit-street", "tyres-sport", "clutch-sport"]).vehicle;
  for (const car of [stock, tuned]) {
    const lateStart = S.simulateRun(car,
      { ...S.createDriverPlan(car, "technical", 1, () => 0.5), reactionS: 0.9 }, 500);
    for (let seed = 1; seed <= 4; seed += 1) {
      const times = S.balancedGrid("sosik-1", car, seeded(seed * 77))
        .map(({ vehicle, plan }) => S.simulateRun(vehicle, plan, 500));
      assert.ok(Math.min(...times) < lateStart, `${Math.min(...times)} ${lateStart}`);
    }
  }
  assert.deepEqual(S.balancedGrid("foma-boss500", stock)[0].vehicle, S.balancedGrid("foma-boss500", tuned)[0].vehicle);
});

test("ordinary rivals get faster along the ladder, so a stock car falls behind", () => {
  for (const distance of [500, 1000]) {
    const paces = S.EVENTS.filter((e) => !e.bossId && e.distanceM === distance).map((e) => S.stagePace(e));
    paces.slice(1).forEach((pace, i) => assert.ok(pace <= paces[i] + 1e-9, `${distance} ${i}`));
  }
  const stock = S.getVehicleById("dacia-1310-14");
  const event = S.getCareerEvent("seryi-1");
  assert.ok(S.rivalPace(event, stock) < S.referenceTime(stock, event.distanceM) - 2);
});

test("only first place clears; others get 20 %, a repeat win half", () => {
  const state = start();
  const { prize } = S.getCareerEvent("sosik-1");
  const second = S.applyEventResult(state, "sosik-1", 2);
  assert.equal(second.cleared, false);
  assert.equal(second.rewardRc, prize * 0.2);
  assert.equal(S.applyEventResult(state, "sosik-2", 1), null, "locked events cannot be raced");
  assert.equal(S.applyEventResult(state, "sosik-1", null).rewardRc, 0);
  assert.equal(S.applyEventResult(state, "sosik-1", 1).rewardRc, prize);
  assert.ok(S.isEventOpen(state, S.getCareerEvent("sosik-2")));
  assert.equal(S.applyEventResult(state, "sosik-1", 1).rewardRc, prize * 0.5);
  assert.equal(S.applyEventResult(state, "sosik-1", 3).rewardRc, prize * 0.5 * 0.2);
});

test("a boss opens the next step and rolls its tokens only once", () => {
  const state = start();
  winUntil(state, "sosik-3");
  assert.equal(S.applyEventResult(state, "sosik-boss500", 2).rewardRc, 0, "no consolation against a boss");
  assert.equal(S.applyEventResult(state, "sosik-boss1000", 1), null, "1000 m opens after 500 m");
  assert.equal(S.applyEventResult(state, "sosik-boss500", 1, fixed(0.4)).newBossId, null, "one leg is not enough");
  assert.equal(S.isLeagueOpen(state, "kilat"), false);
  assert.equal(S.applyEventResult(state, "sosik-boss1000", 1, fixed(0.4)).newBossId, "sosik");
  assert.equal(S.isLeagueOpen(state, "kilat"), true);
  const reward = structuredClone(state.bossRewards.sosik);
  assert.deepEqual([...reward.tokens].sort(), ["car", "money", "service", "upgrade"]);
  assert.ok(reward.moneyRc >= 2000 && reward.moneyRc <= 3000);
  const rematch = S.applyEventResult(state, "sosik-boss500", 1, fixed(0.9));
  assert.equal(rematch.newBossId, null);
  assert.equal(rematch.rewardRc, S.getCareerEvent("sosik-boss500").prize / 2);
  assert.deepEqual(state.bossRewards.sosik, reward);
});

test("token positions are random", () => {
  const orders = new Set();
  for (let seed = 1; seed < 40; seed += 1) {
    const state = start();
    let value = seed * 7919;
    winUntil(state, "sosik-boss1000", () => (value = (value * 16807) % 2147483647) / 2147483647);
    orders.add(state.bossRewards.sosik.tokens.join());
  }
  assert.ok(orders.size > 8, String(orders.size));
});

test("exactly two tokens can be opened, and a reload neither reshuffles nor repeats them", () => {
  const state = start();
  winUntil(state, "sosik-boss1000");
  const order = [...state.bossRewards.sosik.tokens];
  assert.ok(S.claimToken(state, "sosik", 0));
  const reloaded = S.parseCareer(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(reloaded.bossRewards.sosik.tokens, order);
  assert.equal(S.pendingBossReward(reloaded), "sosik");
  assert.equal(S.claimToken(reloaded, "sosik", 0), null, "the same token twice");
  assert.ok(S.claimToken(reloaded, "sosik", 1));
  const credits = reloaded.credits;
  for (let index = 0; index < 4; index += 1) assert.equal(S.claimToken(reloaded, "sosik", index), null);
  assert.equal(reloaded.credits, credits);
  assert.equal(S.pendingBossReward(S.parseCareer(JSON.parse(JSON.stringify(reloaded)))), null);
});

function beatenWith(kind, carId = "toyota-corolla-e120-3zzfe") {
  const state = S.newCareer(carId);
  winUntil(state, "sosik-boss1000");
  const result = S.claimToken(state, "sosik", state.bossRewards.sosik.tokens.indexOf(kind));
  return { state, result };
}

test("the money token pays the amount fixed at victory", () => {
  const state = start();
  winUntil(state, "sosik-boss1000");
  const before = state.credits;
  S.claimToken(state, "sosik", state.bossRewards.sosik.tokens.indexOf("money"));
  assert.equal(state.credits - before, state.bossRewards.sosik.moneyRc);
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
  assert.equal(result.vehicleId, "lada-vaz-2106-16");
  const car = state.cars[result.vehicleId];
  assert.deepEqual(car.installed, S.getDriver("boss-sosik").parts);
  assert.equal(car.boss, "sosik");
  assert.deepEqual(S.parseCareer(JSON.parse(JSON.stringify(state))).cars[result.vehicleId].installed, car.installed);
});

test("an already owned boss model is paid out instead of duplicated", () => {
  const { state, result } = beatenWith("car", "lada-vaz-2106-16");
  assert.equal(result.vehicleId, undefined);
  assert.equal(result.rc, S.bossCarValue("sosik"));
  assert.deepEqual(state.cars["lada-vaz-2106-16"].installed, []);
});

test("damaged data is rejected or neutralised", () => {
  assert.equal(S.parseCareer(null), null);
  assert.equal(S.parseCareer({ cars: { nope: {} } }), null);
  const state = S.parseCareer({
    cars: { "lada-priora-21126": { installed: ["x", "sport-exhaust", "sport-exhaust"], boss: "nobody" } },
    credits: -5, vouchers: { service: "9", upgrade: 1.5 }, bossRewards: { sosik: { tokens: ["money", "money"] }, ghost: {} },
  });
  assert.equal(state.credits, 0);
  assert.deepEqual(state.cars["lada-priora-21126"].installed, ["sport-exhaust"]);
  assert.equal(state.cars["lada-priora-21126"].boss, undefined);
  assert.deepEqual(state.vouchers, { service: 0, upgrade: 0 });
  assert.equal(S.claimToken(state, "sosik", 3), null);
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

test("beating Foma in the finale gives the W202 back as he built it", () => {
  const state = start();
  winUntil(state, "foma-boss500");
  assert.equal(state.cars[S.HERO_CAR_ID], undefined);
  assert.equal(S.applyEventResult(state, "foma-boss1000", 1, fixed(0.4)).newBossId, S.FINAL_BOSS_ID);
  const car = state.cars[S.HERO_CAR_ID];
  assert.equal(car.boss, S.FINAL_BOSS_ID);
  assert.equal(car.look.paint, "black");
  assert.deepEqual(car.installed, S.getDriver("boss-foma").parts);
  assert.deepEqual(S.parseCareer(JSON.parse(JSON.stringify(state))).cars[S.HERO_CAR_ID].installed, car.installed);
});

test("the unique quad turbo cannot be had with a voucher", () => {
  const state = S.newCareer(S.HERO_CAR_ID);
  state.vouchers.upgrade = 1;
  assert.equal(S.useUpgradeVoucher(state, S.HERO_CAR_ID, "rothman-quad-turbo"), false);
});
