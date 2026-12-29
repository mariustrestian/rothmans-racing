import type { EngineSpec, VehicleSpec } from "./types.js";
import { attachEngineInternals } from "./engineInternalsCatalog.js";
import { ADDITIONAL_VEHICLES } from "./additionalVehicleCatalog.js";
import { withTuningReserve } from "./tuningReserve.js";

function engine(o: {
  id: string; name: string; cc: number; bore: number; stroke: number; compression: number;
  idle: number; redline: number; bmep: number; peakRpm: number; ve: number; flow: number;
  duration: number; lift: number; injector: number; lambda: number; turbo?: number;
  boostStart?: number; boostFull?: number; inertia: number; density?: number; cylinders?: number; valves?: number;
}) {
  const dieselTurbo = o.turbo !== undefined;
  const spec: EngineSpec = {
    id: o.id, name: o.name,
    geometry: { architecture: "inline" as const, cylinders: o.cylinders ?? 4, displacementCc: o.cc,
      boreMm: o.bore, strokeMm: o.stroke, compressionRatio: o.compression,
      idleRpm: o.idle, redlineRpm: o.redline },
    induction: dieselTurbo ? "turbocharged" as const : "naturally-aspirated" as const,
    naturallyAspiratedBMEPBar: o.bmep, maximumBMEPBar: dieselTurbo ? 23 : 16,
    baseFrictionMepBar: dieselTurbo ? 1.05 : 0.9,
    peakVolumetricEfficiency: o.ve, peakVolumetricEfficiencyRpm: o.peakRpm,
    rotationalInertiaKgM2: o.inertia,
    cylinderHead: { maxFlowCfmPerCylinder: o.flow, valveCountPerCylinder: o.valves ?? 4 },
    camshaft: { intakeDurationAt050Deg: o.duration, exhaustDurationAt050Deg: o.duration - 4,
      lobeSeparationAngleDeg: 112, intakeValveLiftMm: o.lift, exhaustValveLiftMm: o.lift * 0.96 },
    ...(dieselTurbo ? { turbocharger: { maxBoostBar: o.turbo!, boostStartRpm: o.boostStart!,
      fullBoostRpm: o.boostFull!, compressorEfficiency: 0.68, intercoolerEffectiveness: 0.55 } } : {}),
    fuelSystem: { injectorCount: o.cylinders ?? 4, injectorFlowCcMin: o.injector, maxDutyCycle: 0.9,
      fuelDensityKgL: o.density ?? 0.745, stoichiometricAfr: dieselTurbo ? 14.5 : 14.7, targetLambda: o.lambda },
    ecu: { boostTargetBar: o.turbo ?? 0, targetLambda: o.lambda, highLoadIgnitionAdvanceDeg: dieselTurbo ? 12 : 26,
      revLimiterRpm: o.redline, launchControlEnabled: false, launchControlRpm: Math.round(o.redline * 0.75 / 100) * 100 },
    condition: { health: 1, oilTemperatureC: 95, coolantTemperatureC: 90 },
  };
  return attachEngineInternals(spec);
}

const tire = (width: number, aspect: number, rim: number) => ({ widthMm: width, aspectRatio: aspect,
  rimDiameterIn: rim, pressureKpa: 220, frictionCoefficient: 0.92, temperatureC: 25,
  treadHealth: 1, compound: "street" as const });

const FACTORY_VEHICLES: readonly VehicleSpec[] = [
  {
    id: "dacia-duster-i-k9k", displayName: "Dacia Duster I 1.5 dCi", modelYear: 2010, drivetrain: "fwd", transmissionType: "manual",
    chassis: { curbMassKg: 1140, driverMassKg: 75, wheelbaseMm: 2673, centerOfGravityHeightMm: 610,
      fuelMassKg: 50, frontWeightDistribution: 0.59, dragCoefficient: 0.42, frontalAreaM2: 2.45, rollingResistanceCoefficient: 0.015 },
    engine: engine({ id: "renault-k9k-1.5-dci", name: "1.5 dCi K9K Turbo Diesel", cc: 1461, bore: 76, stroke: 80.5,
      compression: 15.7, idle: 850, redline: 5000, inertia: 0.22, bmep: 8.3, peakRpm: 3500, ve: 1.02, flow: 170,
      duration: 205, lift: 7.2, injector: 280, lambda: 1.1, turbo: 1.25, boostStart: 1450, boostFull: 1900, density: 0.832, valves: 2 }),
    transmission: { gearRatios: [3.727, 2.048, 1.321, 0.971, 0.756], finalDriveRatio: 4.50, drivetrainEfficiency: 0.88,
      clutchTorqueCapacityNm: 260, clutchHealth: 1, transmissionHealth: 1 },
    frontTires: tire(215, 65, 16), rearTires: tire(215, 65, 16),
  },
  {
    id: "mercedes-w202-c180-m111", displayName: "Mercedes-Benz C 180 W202", modelYear: 1996, drivetrain: "rwd", transmissionType: "manual",
    chassis: { curbMassKg: 1275, driverMassKg: 75, wheelbaseMm: 2690, centerOfGravityHeightMm: 520,
      fuelMassKg: 45, frontWeightDistribution: 0.53, dragCoefficient: 0.30, frontalAreaM2: 2.05, rollingResistanceCoefficient: 0.013 },
    engine: engine({ id: "mercedes-m111-e18", name: "1.8 M111 E18 Naturally Aspirated", cc: 1799, bore: 85.3, stroke: 78.7,
      compression: 9.8, idle: 750, redline: 6200, inertia: 0.16, bmep: 13.8, peakRpm: 4300, ve: 0.91, flow: 132,
      duration: 238, lift: 9, injector: 240, lambda: 0.88 }),
    transmission: { gearRatios: [3.86, 2.18, 1.37, 1, 0.83], finalDriveRatio: 3.67, drivetrainEfficiency: 0.90,
      clutchTorqueCapacityNm: 260, clutchHealth: 1, transmissionHealth: 1 },
    frontTires: tire(195, 65, 15), rearTires: tire(195, 65, 15),
  },
  {
    id: "bmw-e39-520i-m54b22", displayName: "BMW 520i E39 2.2", modelYear: 2001, drivetrain: "rwd", transmissionType: "automatic",
    chassis: { curbMassKg: 1450, driverMassKg: 75, wheelbaseMm: 2830, centerOfGravityHeightMm: 535,
      fuelMassKg: 45, frontWeightDistribution: 0.51, dragCoefficient: 0.29, frontalAreaM2: 2.15, rollingResistanceCoefficient: 0.013 },
    engine: engine({ id: "bmw-m54b22", name: "2.2 M54B22 Naturally Aspirated", cc: 2171, bore: 80, stroke: 72,
      compression: 10.8, idle: 700, redline: 6500, inertia: 0.17, bmep: 12.1, peakRpm: 4500, ve: 0.96, flow: 155,
      duration: 245, lift: 9.7, injector: 250, lambda: 0.88, cylinders: 6 }),
    transmission: { gearRatios: [3.67, 2, 1.41, 1, 0.74], finalDriveRatio: 3.38, drivetrainEfficiency: 0.86,
      clutchTorqueCapacityNm: 300, clutchHealth: 1, transmissionHealth: 1,
      torqueConverter: { stallTorqueRatio: 1.9, pumpTorqueAt2000RpmNm: 160 } },
    frontTires: tire(225, 55, 16), rearTires: tire(225, 55, 16),
  },
  {
    id: "toyota-corolla-e120-3zzfe", displayName: "Toyota Corolla E120 1.6 Hatchback", modelYear: 2004, drivetrain: "fwd", transmissionType: "manual",
    chassis: { curbMassKg: 1130, driverMassKg: 75, wheelbaseMm: 2600, centerOfGravityHeightMm: 500,
      fuelMassKg: 40, frontWeightDistribution: 0.61, dragCoefficient: 0.30, frontalAreaM2: 2.02, rollingResistanceCoefficient: 0.013 },
    engine: engine({ id: "toyota-3zz-fe", name: "1.6 3ZZ-FE VVT-i Naturally Aspirated", cc: 1598, bore: 79, stroke: 81.5,
      compression: 10.5, idle: 700, redline: 6200, inertia: 0.13, bmep: 13.35, peakRpm: 4400, ve: 0.94, flow: 135,
      duration: 240, lift: 8.5, injector: 220, lambda: 0.88 }),
    transmission: { gearRatios: [3.545, 1.904, 1.310, 0.969, 0.815], finalDriveRatio: 4.31, drivetrainEfficiency: 0.88,
      clutchTorqueCapacityNm: 220, clutchHealth: 1, transmissionHealth: 1 },
    frontTires: tire(195, 60, 15), rearTires: tire(195, 60, 15),
  },
  {
    id: "lada-2114-21114", displayName: "Lada Samara 2114 1.6 8V", modelYear: 2008, drivetrain: "fwd", transmissionType: "manual",
    chassis: { curbMassKg: 943, driverMassKg: 75, wheelbaseMm: 2460, centerOfGravityHeightMm: 520,
      fuelMassKg: 32, frontWeightDistribution: 0.62, dragCoefficient: 0.43, frontalAreaM2: 1.91, rollingResistanceCoefficient: 0.014 },
    engine: engine({ id: "vaz-11183", name: "1.6 8V ВАЗ-11183 Naturally Aspirated", cc: 1596, bore: 82, stroke: 75.6,
      compression: 9.8, idle: 850, redline: 5800, inertia: 0.14, bmep: 14, peakRpm: 3400, ve: 0.88, flow: 110,
      duration: 244, lift: 8.2, injector: 200, lambda: 0.88, valves: 2 }),
    transmission: { gearRatios: [3.636, 1.95, 1.357, 0.941, 0.784], finalDriveRatio: 3.7, drivetrainEfficiency: 0.88,
      clutchTorqueCapacityNm: 190, clutchHealth: 1, transmissionHealth: 1 },
    frontTires: tire(185, 60, 14), rearTires: tire(185, 60, 14),
  },
  {
    id: "lada-priora-21126", displayName: "Lada Priora 1.6 16V", modelYear: 2011, drivetrain: "fwd", transmissionType: "manual",
    chassis: { curbMassKg: 1056, driverMassKg: 75, wheelbaseMm: 2492, centerOfGravityHeightMm: 520,
      fuelMassKg: 32, frontWeightDistribution: 0.62, dragCoefficient: 0.34, frontalAreaM2: 2.0, rollingResistanceCoefficient: 0.014 },
    engine: engine({ id: "vaz-21126", name: "1.6 16V ВАЗ-21126 Naturally Aspirated", cc: 1597, bore: 82, stroke: 75.6,
      compression: 11, idle: 800, redline: 6200, inertia: 0.13, bmep: 11.1, peakRpm: 4200, ve: 0.93, flow: 160,
      duration: 228, lift: 8.6, injector: 220, lambda: 0.88 }),
    transmission: { gearRatios: [3.636, 1.95, 1.357, 0.941, 0.784], finalDriveRatio: 3.7, drivetrainEfficiency: 0.88,
      clutchTorqueCapacityNm: 200, clutchHealth: 1, transmissionHealth: 1 },
    frontTires: tire(185, 65, 14), rearTires: tire(185, 65, 14),
  },
  {
    id: "opel-astra-f-c16se", displayName: "Opel Astra F Hatchback 1.6 Si", modelYear: 1993, drivetrain: "fwd", transmissionType: "manual",
    chassis: { curbMassKg: 975, driverMassKg: 75, wheelbaseMm: 2517, centerOfGravityHeightMm: 540,
      fuelMassKg: 40, frontWeightDistribution: 0.6, dragCoefficient: 0.32, frontalAreaM2: 2.02, rollingResistanceCoefficient: 0.014 },
    engine: engine({ id: "opel-c16se", name: "1.6 C16SE Naturally Aspirated", cc: 1598, bore: 79, stroke: 81.5,
      compression: 9.8, idle: 800, redline: 6200, inertia: 0.15, bmep: 10.6, peakRpm: 4200, ve: 0.91, flow: 160,
      duration: 236, lift: 8.5, injector: 220, lambda: 0.88, valves: 2 }),
    transmission: { gearRatios: [3.55, 1.96, 1.30, 0.95, 0.76], finalDriveRatio: 3.74, drivetrainEfficiency: 0.88,
      clutchTorqueCapacityNm: 200, clutchHealth: 1, transmissionHealth: 1 },
    frontTires: tire(175, 65, 14), rearTires: tire(175, 65, 14),
  },
  ...ADDITIONAL_VEHICLES,
];

export const VEHICLE_CATALOG: readonly VehicleSpec[] = FACTORY_VEHICLES.map(
  (vehicle) => ({ ...vehicle, engine: withTuningReserve(vehicle.engine) }),
);

export function getVehicleById(id: string): VehicleSpec | undefined {
  return VEHICLE_CATALOG.find((vehicle) => vehicle.id === id);
}
