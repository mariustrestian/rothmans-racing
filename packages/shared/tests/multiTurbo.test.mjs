import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../dist/index.js";

const fit = (vehicle, ids) => ids.reduce((done, id) => {
  try { return S.installEnginePart(vehicle, done, id); } catch { return done; }
}, []);
const build = (vehicle, ids) => S.buildVehicleWithParts(vehicle, fit(vehicle, ids)).vehicle;
const power = (vehicle) => S.summarizeVehicle(vehicle).peakPower.powerHp;

test("twin and quad turbo kits add power and never lower factory boost", () => {
  for (const base of S.VEHICLE_CATALOG) {
    const stock = build(base, []);
    for (const id of ["twin-turbo-street", "twin-turbo-race", "quad-turbo"]) {
      if (fit(base, [id]).length === 0) continue;
      const built = build(base, [id]);
      assert.ok(power(built) > power(stock), `${id} on ${base.id}`);
      assert.ok(built.engine.ecu.boostTargetBar > (stock.engine.ecu.boostTargetBar || 0), `${id} on ${base.id}`);
    }
  }
});

test("quad turbo needs at least six cylinders and diesels get no petrol kits", () => {
  const byId = (id) => S.getVehicleById(id);
  assert.equal(fit(byId("lada-priora-21126"), ["quad-turbo"]).length, 0);
  assert.equal(fit(byId("chevrolet-camaro-2ss-lt1"), ["quad-turbo"]).length, 1);
  assert.equal(fit(byId("dacia-duster-i-k9k"), ["twin-turbo-street"]).length, 0);
});

test("engine, valvetrain and driveline parts change what they describe", () => {
  const base = S.getVehicleById("chevrolet-camaro-2ss-lt1");
  const stock = build(base, []);
  assert.ok(build(base, ["stroker-kit"]).engine.geometry.displacementCc > stock.engine.geometry.displacementCc);
  assert.equal(S.getRevLimitRpm(build(base, ["titanium-valvetrain"])), S.getRevLimitRpm(stock) + 1_000);
  assert.ok(build(base, ["drag-differential"]).transmission.tractionMultiplier > 1);
});
