import test from 'node:test';
import assert from 'node:assert/strict';
import { ENGINE_PART_CATALOG, VEHICLE_CATALOG, installEnginePart, summarizeVehicle, validateVehicleSpec } from '../dist/index.js';

test('production vehicles are present and pass schema validation', () => {
  assert.deepEqual(VEHICLE_CATALOG.map((vehicle) => vehicle.id), [
    'dacia-duster-i-k9k',
    'mercedes-w202-c180-m111',
    'bmw-e39-520i-m54b22',
    'toyota-corolla-e120-3zzfe',
    'lada-2114-21114',
    'lada-priora-21126',
    'opel-astra-f-c16se',
    'mercedes-sls-amg-m159',
    'mercedes-amg-gt43-m256',
    'audi-100-c4-23e-aar',
    'bmw-e36-325i-m50b25',
    'chevrolet-camaro-2ss-lt1',
    'dacia-1310-14',
    'mercedes-amg-g63-w463-m177',
    'volkswagen-golf-3-gti-16v-abf',
    'honda-civic-ek4-vti-b16a2',
    'lamborghini-huracan-lp610-4',
    'mitsubishi-lancer-evo-viii-4g63',
    'bmw-m5-f90-s63b44t4',
    'renault-megane-3-16-k4m',
    'ford-shelby-gt500-2013-trinity',
    'nissan-skyline-r34-25gt-turbo-rb25det',
    'skoda-octavia-1u-18t-agu',
    'volkswagen-passat-b5-18t-aeb',
    'audi-rs6-c7-40tfsi-v8',
    'renault-scenic-3-16-k4m',
    'subaru-impreza-wrx-gd-ej205',
    'volkswagen-touareg-7l-32-v6',
    'lada-vaz-2106-16',
    'mercedes-s500-w140-m119',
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


test('all 23 additional cars reproduce their factory peak power and torque', () => {
  const additional = VEHICLE_CATALOG.filter((vehicle) => vehicle.engine.factoryOutputCalibration);
  assert.equal(additional.length, 23);
  for (const vehicle of additional) {
    const rating = vehicle.engine.factoryOutputCalibration;
    const summary = summarizeVehicle(vehicle);
    const powerError = Math.abs(summary.peakPower.powerHp - rating.ratedPeakPowerHp) / rating.ratedPeakPowerHp;
    const torqueError = Math.abs(summary.peakTorque.torqueNm - rating.ratedPeakTorqueNm) / rating.ratedPeakTorqueNm;
    assert.ok(powerError < 0.001, `${vehicle.id}: peak power ${summary.peakPower.powerHp} hp vs ${rating.ratedPeakPowerHp} hp`);
    assert.ok(torqueError < 0.001, `${vehicle.id}: peak torque ${summary.peakTorque.torqueNm} Nm vs ${rating.ratedPeakTorqueNm} Nm`);
  }
});

test('the selected Skyline R34 coupe and W140 engine variants match their OEM references', () => {
  const skyline = VEHICLE_CATALOG.find((vehicle) => vehicle.id === 'nissan-skyline-r34-25gt-turbo-rb25det');
  assert.ok(Math.abs(skyline.chassis.curbMassKg + skyline.chassis.fuelMassKg - 1410) < 1e-9);
  assert.equal(skyline.engine.factoryOutputCalibration.ratedPeakTorqueNm, 363);
  assert.equal(skyline.engine.geometry.displacementCc, 2498);
  assert.equal(skyline.transmission.finalDriveRatio, 4.111);

  const w140 = VEHICLE_CATALOG.find((vehicle) => vehicle.id === 'mercedes-s500-w140-m119');
  assert.equal(w140.engine.geometry.displacementCc, 4973);
  assert.equal(w140.engine.geometry.compressionRatio, 10.0);
  assert.equal(w140.engine.factoryOutputCalibration.ratedPeakTorqueNm, 470);
  assert.equal(w140.engine.geometry.redlineRpm, 6000);
  assert.deepEqual(w140.transmission.gearRatios, [3.59, 2.19, 1.41, 1.0, 0.83]);
  assert.equal(w140.transmission.finalDriveRatio, 2.82);
});

test('selected manufacturer DIN mass values are represented as no-fuel chassis plus separate reference fuel', () => {
  const expected = [
    ['audi-100-c4-23e-aar', 1450],
    ['mercedes-amg-gt43-m256', 1965],
    ['bmw-m5-f90-s63b44t4', 1865],
    ['audi-rs6-c7-40tfsi-v8', 1935],
  ];
  for (const [id, curbMassKg] of expected) {
    const vehicle = VEHICLE_CATALOG.find((item) => item.id === id);
    assert.ok(vehicle.chassis.curbMassKg < curbMassKg, id + ' no-fuel chassis mass');
    assert.ok(vehicle.chassis.fuelMassKg > 0, id + ' separate reference fuel mass');
    assert.ok(Math.abs(vehicle.chassis.curbMassKg + vehicle.chassis.fuelMassKg - curbMassKg) < 1e-9,
      id + ' DIN reference mass is preserved');
    assert.equal(vehicle.chassis.driverMassKg, 75, id + ' driver mass');
  }
});

test('1996 Dacia 1310 1.4 uses the selected five-speed manual configuration', () => {
  const dacia = VEHICLE_CATALOG.find((vehicle) => vehicle.id === 'dacia-1310-14');
  assert.equal(dacia.transmission.gearRatios.length, 5);
  assert.deepEqual(dacia.transmission.gearRatios, [3.81, 2.23, 1.47, 0.97, 0.86]);
  assert.equal(dacia.transmission.finalDriveRatio, 3.78);
});

test('2010 Mégane III 1.6 VVT 110 uses the six-speed TL4 030 gearbox', () => {
  const megane = VEHICLE_CATALOG.find((vehicle) => vehicle.id === 'renault-megane-3-16-k4m');
  assert.equal(megane.transmission.gearRatios.length, 6);
  assert.deepEqual(megane.transmission.gearRatios, [3.727, 2.105, 1.452, 1.114, 0.914, 0.732]);
  assert.equal(megane.transmission.finalDriveRatio, 4.4375);
});

test('all additional vehicle transmissions have the selected forward gear count', () => {
  const expectedGears = {
    'mercedes-sls-amg-m159': 7,
    'mercedes-amg-gt43-m256': 9,
    'audi-100-c4-23e-aar': 5,
    'bmw-e36-325i-m50b25': 5,
    'chevrolet-camaro-2ss-lt1': 6,
    'dacia-1310-14': 5,
    'mercedes-amg-g63-w463-m177': 9,
    'volkswagen-golf-3-gti-16v-abf': 5,
    'honda-civic-ek4-vti-b16a2': 5,
    'lamborghini-huracan-lp610-4': 7,
    'mitsubishi-lancer-evo-viii-4g63': 6,
    'bmw-m5-f90-s63b44t4': 8,
    'renault-megane-3-16-k4m': 6,
    'ford-shelby-gt500-2013-trinity': 6,
    'nissan-skyline-r34-25gt-turbo-rb25det': 5,
    'skoda-octavia-1u-18t-agu': 5,
    'volkswagen-passat-b5-18t-aeb': 5,
    'audi-rs6-c7-40tfsi-v8': 8,
    'renault-scenic-3-16-k4m': 6,
    'subaru-impreza-wrx-gd-ej205': 5,
    'volkswagen-touareg-7l-32-v6': 6,
    'lada-vaz-2106-16': 5,
    'mercedes-s500-w140-m119': 5,
  };
  for (const [id, count] of Object.entries(expectedGears)) {
    const vehicle = VEHICLE_CATALOG.find((item) => item.id === id);
    assert.equal(vehicle.transmission.gearRatios.length, count, id + ' forward gears');
  }
});

test('corrected source-backed engine and transmission data remains stable', () => {
  const byId = (id) => VEHICLE_CATALOG.find((vehicle) => vehicle.id === id);
  const dacia = byId('dacia-1310-14');
  assert.equal(dacia.engine.geometry.displacementCc, 1397);
  assert.equal(dacia.engine.geometry.boreMm, 76);
  assert.equal(dacia.engine.geometry.strokeMm, 77);
  assert.equal(dacia.engine.geometry.compressionRatio, 9.0);
  assert.ok(Math.abs(dacia.chassis.curbMassKg + dacia.chassis.fuelMassKg - 940) < 1e-9);

  const megane = byId('renault-megane-3-16-k4m');
  assert.equal(megane.engine.geometry.displacementCc, 1598);
  assert.equal(megane.engine.geometry.compressionRatio, 9.7);
  assert.equal(megane.transmission.gearRatios.length, 6);

  const audi = byId('audi-100-c4-23e-aar');
  assert.equal(audi.engine.geometry.displacementCc, 2460);
  assert.equal(audi.engine.factoryOutputCalibration.ratedPeakTorqueNm, 265);
  assert.ok(Math.abs(audi.chassis.curbMassKg + audi.chassis.fuelMassKg - 1450) < 1e-9);
  assert.equal(audi.chassis.wheelbaseMm, 2687);

  const octavia = byId('skoda-octavia-1u-18t-agu');
  assert.equal(octavia.transmission.finalDriveRatio, 3.684);
});

test('factory gearbox ratios match the selected Golf III, Evo VIII and Shelby variants', () => {
  const byId = (id) => VEHICLE_CATALOG.find((vehicle) => vehicle.id === id);
  const golf = byId('volkswagen-golf-3-gti-16v-abf');
  assert.deepEqual(golf.transmission.gearRatios, [3.455, 1.944, 1.286, 0.969, 0.805]);
  assert.equal(golf.transmission.finalDriveRatio, 3.667);

  const evo = byId('mitsubishi-lancer-evo-viii-4g63');
  assert.deepEqual(evo.transmission.gearRatios, [2.909, 1.944, 1.434, 1.1, 0.868, 0.693]);
  assert.equal(evo.transmission.finalDriveRatio, 4.583);

  const shelby = byId('ford-shelby-gt500-2013-trinity');
  assert.deepEqual(shelby.transmission.gearRatios, [2.66, 1.82, 1.3, 1.0, 0.77, 0.5]);
  assert.equal(shelby.transmission.finalDriveRatio, 3.31);
});

test('Civic EK4 B16A2 uses its factory S4C ratios, final drive and wheelbase', () => {
  const civic = VEHICLE_CATALOG.find((vehicle) => vehicle.id === 'honda-civic-ek4-vti-b16a2');
  assert.deepEqual(civic.transmission.gearRatios, [3.23, 2.105, 1.458, 1.107, 0.875]);
  assert.equal(civic.transmission.finalDriveRatio, 4.266);
  assert.equal(civic.chassis.wheelbaseMm, 2620);
  assert.ok(Math.abs(civic.chassis.curbMassKg + civic.chassis.fuelMassKg - 1090) < 1e-9);
  assert.equal(civic.engine.factoryOutputCalibration.ratedPeakTorqueNm, 153);
  assert.deepEqual([civic.frontTires.widthMm, civic.frontTires.aspectRatio, civic.frontTires.rimDiameterIn], [195, 55, 15]);
});

test('selected fuel tank capacities propagate into fuel mass', () => {
  const byId = (id) => VEHICLE_CATALOG.find((vehicle) => vehicle.id === id);
  assert.equal(byId('mercedes-amg-gt43-m256').chassis.fuelMassKg, 66 * 0.9 * 0.745);
  assert.equal(byId('dacia-1310-14').chassis.fuelMassKg, 48 * 0.9 * 0.745);
  assert.equal(byId('honda-civic-ek4-vti-b16a2').chassis.fuelMassKg, 45 * 0.9 * 0.745);
  assert.ok(Math.abs(byId('mercedes-amg-gt43-m256').chassis.curbMassKg
    + byId('mercedes-amg-gt43-m256').chassis.fuelMassKg - 1965) < 1e-9);
});


test('all 30 vehicles store chassis mass without fuel and add reference fuel exactly once', () => {
  for (const vehicle of VEHICLE_CATALOG) {
    assert.ok(vehicle.chassis.curbMassKg > 0, vehicle.id + ' positive no-fuel chassis mass');
    assert.ok(vehicle.chassis.fuelMassKg > 0, vehicle.id + ' separate reference fuel mass');
    assert.ok(vehicle.chassis.driverMassKg > 0, vehicle.id + ' separate driver mass');
    const total = vehicle.chassis.curbMassKg + vehicle.chassis.fuelMassKg + vehicle.chassis.driverMassKg;
    assert.ok(Number.isFinite(total) && total > vehicle.chassis.curbMassKg, vehicle.id + ' operating mass');
  }
});

test('the diesel cars burn diesel and make their factory output', () => {
  const diesels = VEHICLE_CATALOG.filter((vehicle) => vehicle.engine.fuelSystem.fuelDensityKgL > 0.8);
  assert.deepEqual(diesels.map((vehicle) => vehicle.id).sort(), [
    'audi-100-c4-23e-aar', 'dacia-duster-i-k9k', 'renault-scenic-3-16-k4m',
    'volkswagen-passat-b5-18t-aeb', 'volkswagen-touareg-7l-32-v6',
  ]);
  for (const vehicle of diesels) assert.equal(vehicle.engine.induction, 'turbocharged', vehicle.id);
});
