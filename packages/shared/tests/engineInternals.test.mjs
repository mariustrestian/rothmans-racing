import test from "node:test";
import assert from "node:assert/strict";
import { prototypeTurboCoupe, validateVehicleSpec } from "../dist/index.js";

const provenance = {
  kind: "estimated",
  reference: "Unit-test estimate; not a manufacturer specification",
};

function component(instanceId) {
  return { instanceId };
}

function withInternals() {
  const vehicle = structuredClone(prototypeTurboCoupe);
  const cylinders = vehicle.engine.geometry.cylinders;
  vehicle.engine.internals = {
    block: component("block-1"),
    pistons: Array.from({ length: cylinders }, (_, index) => component(`piston-${index + 1}`)),
    connectingRods: Array.from({ length: cylinders }, (_, index) => component(`rod-${index + 1}`)),
    crankshaft: component("crankshaft-1"),
    mainBearings: Array.from({ length: 5 }, (_, index) => component(`main-bearing-${index + 1}`)),
    rodBearings: Array.from({ length: cylinders }, (_, index) => component(`rod-bearing-${index + 1}`)),
  };
  return vehicle;
}

test("engine internals allow explicit instance-level parts without inventing missing specifications", () => {
  const vehicle = withInternals();
  assert.doesNotThrow(() => validateVehicleSpec(vehicle));
});

test("engine internal physical values require field-level provenance", () => {
  const vehicle = withInternals();
  vehicle.engine.internals.pistons[0].massKg = { value: 0.42, provenance };
  assert.doesNotThrow(() => validateVehicleSpec(vehicle));

  vehicle.engine.internals.pistons[0].massKg = { value: 0.42, provenance: { kind: "estimated", reference: " " } };
  assert.throws(() => validateVehicleSpec(vehicle), /non-empty reference/);
});

test("engine internals require one piston, rod and rod-bearing set per cylinder", () => {
  const vehicle = withInternals();
  vehicle.engine.internals.pistons.pop();
  assert.throws(() => validateVehicleSpec(vehicle), /exactly one piston per cylinder/);

  const another = withInternals();
  another.engine.internals.connectingRods.pop();
  assert.throws(() => validateVehicleSpec(another), /exactly one connecting rod per cylinder/);
});

test("engine internal instance IDs must be unique and physical masses positive", () => {
  const vehicle = withInternals();
  vehicle.engine.internals.crankshaft.instanceId = "block-1";
  assert.throws(() => validateVehicleSpec(vehicle), /Duplicate engine component instanceId/);

  const another = withInternals();
  another.engine.internals.block.massKg = { value: 0, provenance };
  assert.throws(() => validateVehicleSpec(another), /mass must be a finite number greater than zero/);
});

test("engine component geometry validates signed piston crown-volume deltas", () => {
  const vehicle = withInternals();
  vehicle.engine.internals.pistons[0].crownVolumeDeltaCc = { value: -3.2, provenance };
  assert.doesNotThrow(() => validateVehicleSpec(vehicle));

  vehicle.engine.internals.pistons[0].crownVolumeDeltaCc = { value: 80, provenance };
  assert.throws(() => validateVehicleSpec(vehicle), /between -50 and 50 cc/);
});
