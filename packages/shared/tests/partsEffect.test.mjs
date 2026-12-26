import assert from "node:assert/strict";
import test from "node:test";
import { ENGINE_PART_CATALOG, VEHICLE_CATALOG, buildVehicleWithParts, installEnginePart } from "../dist/index.js";

test("every part changes something physical on the cars it fits", () => {
  const unused = new Set(ENGINE_PART_CATALOG.map((part) => part.id));
  for (const base of VEHICLE_CATALOG) {
    const stock = buildVehicleWithParts(base, []).vehicle;
    for (const part of ENGINE_PART_CATALOG) {
      let ids;
      try { ids = installEnginePart(base, [], part.id); } catch { continue; }
      const built = buildVehicleWithParts(base, ids).vehicle;
      // The shop hides a pump no bigger than the factory one.
      if (part.category === "fuel-pump"
        && built.engine.fuelSystem.pumpFlowLph === stock.engine.fuelSystem.pumpFlowLph) continue;
      assert.notDeepEqual(built, stock, `${part.id} on ${base.id}`);
      unused.delete(part.id);
    }
  }
  // Stage turbos need a small factory turbo engine, which may not be in the catalogue.
  assert.deepEqual([...unused].filter((id) => !id.startsWith("turbo-stage")), []);
});
