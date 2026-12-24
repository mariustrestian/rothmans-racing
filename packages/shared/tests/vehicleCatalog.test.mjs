import test from 'node:test';
import assert from 'node:assert/strict';
import { ENGINE_PART_CATALOG, VEHICLE_CATALOG, installEnginePart, validateVehicleSpec } from '../dist/index.js';

test('production vehicles are present and pass schema validation', () => {
  assert.deepEqual(VEHICLE_CATALOG.map((vehicle) => vehicle.id), [
    'dacia-duster-i-k9k',
    'mercedes-w202-c180-m111',
    'bmw-e39-520i-m54b22',
    'toyota-corolla-e120-3zzfe',
    'lada-2114-21114',
    'lada-priora-21126',
    'opel-astra-f-c16se',
  ]);
  for (const vehicle of VEHICLE_CATALOG) assert.doesNotThrow(() => validateVehicleSpec(vehicle));
});

test('vehicle catalog preserves requested engine and gearbox configurations', () => {
  const [duster, mercedes, bmw, toyota] = VEHICLE_CATALOG;
  assert.equal(duster.engine.geometry.displacementCc, 1461);
  assert.equal(duster.engine.induction, 'turbocharged');
  assert.equal(mercedes.engine.id, 'mercedes-m111-e18');
  assert.equal(mercedes.transmissionType, 'manual');
  assert.equal(bmw.engine.geometry.cylinders, 6);
  assert.equal(bmw.transmissionType, 'automatic');
  assert.equal(toyota.engine.id, 'toyota-3zz-fe');
  assert.equal(toyota.transmissionType, 'manual');
});

test('the new cars accept the same upgrades as the Corolla', () => {
  const fits = (id) => {
    const vehicle = VEHICLE_CATALOG.find((car) => car.id === id);
    return ENGINE_PART_CATALOG.filter((part) => {
      try { installEnginePart(vehicle, [], part.id); return true; } catch { return false; }
    }).map((part) => part.id);
  };
  const reference = fits('toyota-corolla-e120-3zzfe');
  assert.ok(reference.length > 0);
  for (const id of ['lada-2114-21114', 'lada-priora-21126', 'opel-astra-f-c16se']) {
    assert.deepEqual(fits(id), reference, id);
  }
});
