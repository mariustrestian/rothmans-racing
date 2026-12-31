import assert from "node:assert/strict";
import test from "node:test";
import { VEHICLE_CATALOG, applyEngineECUSettings, knockDamageSeverity, summarizeVehicle } from "../dist/index.js";

const car = (id) => VEHICLE_CATALOG.find((item) => item.id === id);
const tune = (vehicle, changes) => {
  const engine = applyEngineECUSettings(vehicle.engine, { ...vehicle.engine.ecu, ...changes });
  return { hp: summarizeVehicle({ ...vehicle, engine }).peakPower.powerHp, damage: knockDamageSeverity(engine) };
};

test("a careful tune of timing and mixture is rewarded", () => {
  const astra = car("opel-astra-f-c16se");
  const { ecu } = astra.engine;
  const stock = tune(astra, {}).hp;
  const tuned = tune(astra, {
    highLoadIgnitionAdvanceDeg: ecu.highLoadIgnitionAdvanceDeg + 4, targetLambda: ecu.targetLambda - 0.03,
  });
  assert.ok(tuned.hp > stock * 1.03 && tuned.hp < stock * 1.06);
  assert.equal(tuned.damage, 0);
  assert.ok(tune(astra, { highLoadIgnitionAdvanceDeg: ecu.highLoadIgnitionAdvanceDeg + 10 }).hp < stock);
});

test("extra boost pays only with matching timing and fuel", () => {
  const skoda = car("skoda-octavia-1u-18t-agu");
  const { ecu } = skoda.engine;
  const boostTargetBar = skoda.engine.turbocharger.maxBoostBar;
  const careless = tune(skoda, { boostTargetBar, highLoadIgnitionAdvanceDeg: 26, targetLambda: 0.9 });
  const careful = tune(skoda, {
    boostTargetBar, highLoadIgnitionAdvanceDeg: ecu.highLoadIgnitionAdvanceDeg + 3, targetLambda: 0.81,
  });
  assert.ok(careful.hp > tune(skoda, {}).hp * 1.1);
  assert.equal(careful.damage, 0);
  assert.ok(careless.damage > 0 && careless.hp < careful.hp);
});
