import test from 'node:test';
import assert from 'node:assert/strict';
import { VEHICLE_CATALOG, validateVehicleSpec } from '../dist/index.js';

test('first four production vehicles are present and pass schema validation', () => {
  assert.deepEqual(VEHICLE_CATALOG.map((vehicle) => vehicle.id), [
    'dacia-duster-i-k9k',
    'mercedes-w202-c180-m111',
    'bmw-e39-520i-m54b22',
    'toyota-corolla-e120-3zzfe',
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
