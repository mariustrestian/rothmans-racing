import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../dist/index.js";

test("tyre and clutch wear stays with the set that was taken off", () => {
  const car = S.freshCar("bmw-m5-f90-s63b44t4");
  const tyres = S.ENGINE_PART_CATALOG.find((part) => part.category === "tyres").id;
  car.condition.tyres = 0.3;
  S.swapWear(car, [], [tyres]);
  car.condition.tyres = 1; // newly bought
  car.condition.tyres = 0.4; // raced on
  S.swapWear(car, [tyres], []);
  assert.equal(car.condition.tyres, 0.3);
  car.condition.tyres = 1; // stock replaced in service
  S.swapWear(car, [], [tyres]);
  assert.equal(car.condition.tyres, 0.4);
});

test("spare wear survives a save and drops broken numbers", () => {
  const state = S.newCareer("lada-vaz-2106-16");
  state.cars["lada-vaz-2106-16"].spareWear = { "tyres:stock": 0.25, "clutch:stock": 7 };
  const loaded = S.parseCareer(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(loaded.cars["lada-vaz-2106-16"].spareWear, { "tyres:stock": 0.25 });
});
