/**
 * Additional 23 vehicles for Rothmans Racing.
 *
 * Factory figures (power/torque/engine geometry/kerb mass/selected gearbox data) are
 * taken from the cited manufacturer brochures, workshop data or model-specific
 * technical references listed in docs/VEHICLE_CATALOG_RESEARCH_NOTES.md.
 *
 * The stock dyno curves are calibrated to the supplied factory peak hp/Nm figures.
 * The exact peak figures are targets; intermediate RPM points remain modelled, not
 * measured OEM dyno data.
 *
 * MODEL ESTIMATES, NOT FACTORY DATA: BMEP calibration, VE, cylinder-head flow,
 * cam duration/lift, stock injector flow, rotational inertia, CG height,
 * front weight distribution, Cd/frontal area where not published, tyre friction,
 * clutch capacity, drivetrain efficiency and several gear/final-drive values marked
 * below. They still require validation against measured curves and vehicle tests.
 *
 * This module is intentionally separate from vehicleCatalog.ts so the new entries
 * can be reviewed and validated before merging them into VEHICLE_CATALOG.
 */
import type { VehicleSpec } from "./types.js";
import { attachEngineInternals } from "./engineInternalsCatalog.js";
import { calibrateEngineOutput } from "./engineSimulation.js";

type Architecture = "inline" | "v" | "boxer";
type Compressor = "turbo" | "roots" | "centrifugal";

interface EngineInput {
  id: string; name: string; architecture: Architecture; cylinders: number;
  cc: number; bore: number; stroke: number; compression: number;
  idle: number; redline: number; peakRpm: number;
  /** Calibrated model input, not a published OEM BMEP. */
  bmep: number; maxBmep: number; ve: number; flow: number;
  valves: number; duration: number; lift: number; injector: number;
  lambda?: number; inertia: number;
  /** Compression ignition: heavier fuel, lean running and no spark knock. */
  diesel?: boolean;
  boost?: { max: number; start: number; full: number; compressor?: Compressor };
}

interface VehicleInput extends Omit<VehicleSpec, "engine" | "frontTires" | "rearTires"> {
  engine: EngineInput;
  tankL: number;
  frontTyre: [number, number, number];
  rearTyre?: [number, number, number];
  factoryOutput: { peakPowerHp: number; peakTorqueNm: number };
}

function makeEngine(o: EngineInput): VehicleSpec["engine"] {
  const forced = o.boost !== undefined;
  const lambda = o.lambda ?? (o.diesel ? 1.1 : forced ? 0.84 : 0.88);
  const spec: VehicleSpec["engine"] = {
    id: o.id,
    name: o.name,
    geometry: {
      architecture: o.architecture,
      cylinders: o.cylinders,
      displacementCc: o.cc,
      boreMm: o.bore,
      strokeMm: o.stroke,
      compressionRatio: o.compression,
      idleRpm: o.idle,
      redlineRpm: o.redline,
    },
    induction: forced ? "turbocharged" : "naturally-aspirated",
    naturallyAspiratedBMEPBar: o.bmep,
    maximumBMEPBar: o.maxBmep,
    baseFrictionMepBar: o.diesel ? 1.05 : forced ? 1.0 : 0.85,
    peakVolumetricEfficiency: o.ve,
    // engineSimulation.ts shifts the VE apex by (cam duration - 222) * 32 RPM.
    // `peakRpm` here is the intended effective torque-peak region, so compensate for that offset.
    peakVolumetricEfficiencyRpm: o.peakRpm - (o.duration - 222) * 32,
    rotationalInertiaKgM2: o.inertia,
    volumetricEfficiencyWidthScale: 2.4,
    cylinderHead: { maxFlowCfmPerCylinder: o.flow, valveCountPerCylinder: o.valves },
    camshaft: {
      intakeDurationAt050Deg: o.duration,
      exhaustDurationAt050Deg: o.duration - 4,
      lobeSeparationAngleDeg: 112,
      intakeValveLiftMm: o.lift,
      exhaustValveLiftMm: o.lift * 0.96,
    },
    ...(o.boost ? {
      turbocharger: {
        maxBoostBar: o.boost.max,
        boostStartRpm: o.boost.start,
        fullBoostRpm: o.boost.full,
        compressorEfficiency: 0.72,
        intercoolerEffectiveness: 0.62,
        ...(o.boost.compressor ? { compressor: o.boost.compressor } : {}),
      },
    } : {}),
    fuelSystem: {
      injectorCount: o.cylinders,
      injectorFlowCcMin: o.injector,
      maxDutyCycle: 0.9,
      fuelDensityKgL: o.diesel ? 0.832 : 0.745,
      stoichiometricAfr: o.diesel ? 14.5 : 14.7,
      targetLambda: lambda,
    },
    ecu: {
      boostTargetBar: o.boost?.max ?? 0,
      targetLambda: lambda,
      highLoadIgnitionAdvanceDeg: o.diesel ? 12 : forced ? 18 : 25,
      revLimiterRpm: o.redline,
      launchControlEnabled: false,
      launchControlRpm: Math.round(o.redline * 0.75 / 100) * 100,
    },
    condition: { health: 1, oilTemperatureC: 95, coolantTemperatureC: 90 },
  };
  return attachEngineInternals(spec);
}

function tyre([widthMm, aspectRatio, rimDiameterIn]: [number, number, number]) {
  return {
    widthMm, aspectRatio, rimDiameterIn,
    pressureKpa: 230,
    frictionCoefficient: 0.94,
    temperatureC: 25,
    treadHealth: 1,
    compound: "street" as const,
  };
}

function makeVehicle(o: VehicleInput): VehicleSpec {
  const { engine: engineInput, tankL, frontTyre, rearTyre, factoryOutput, ...vehicle } = o;
  const calibratedEngine = makeEngine(engineInput);
  // DIN/kerb reference mass includes 90% of nominal tank capacity. Store that
  // reference fuel load separately and remove it from the no-fuel chassis mass.
  const referenceFuelMassKg = tankL * 0.9 * calibratedEngine.fuelSystem.fuelDensityKgL;
  return {
    ...vehicle,
    chassis: {
      ...vehicle.chassis,
      curbMassKg: vehicle.chassis.curbMassKg - referenceFuelMassKg,
      fuelMassKg: referenceFuelMassKg,
    },
    engine: calibrateEngineOutput(calibratedEngine, factoryOutput),
    frontTires: tyre(frontTyre),
    rearTires: tyre(rearTyre ?? frontTyre),
  };
}

export const ADDITIONAL_VEHICLES = [
  // 1. 2011 Mercedes-Benz SLS AMG. M159: 420 kW, 650 Nm; RWD, 7-speed DCT.
  // Factory ratios/final drive and DIN mass are published; cam/flow/ECU values are estimates.
  makeVehicle({
    id: "mercedes-sls-amg-m159", displayName: "Mercedes-Benz SLS AMG", modelYear: 2011,
    factoryOutput: { peakPowerHp: 563.2, peakTorqueNm: 650 },
    drivetrain: "rwd", transmissionType: "automatic", tankL: 85,
    chassis: { curbMassKg: 1620, driverMassKg: 75, wheelbaseMm: 2680, centerOfGravityHeightMm: 465,
      fuelMassKg: 0, frontWeightDistribution: 0.47, dragCoefficient: 0.36, frontalAreaM2: 2.05,
      rollingResistanceCoefficient: 0.012 },
    engine: { id: "amg-m159-62-v8", name: "6.2 AMG M159 naturally aspirated V8", architecture: "v", cylinders: 8,
      cc: 6208, bore: 102.2, stroke: 94.6, compression: 11.3, idle: 750, redline: 7200, peakRpm: 4750,
      bmep: 14.05, maxBmep: 17, ve: 0.98, flow: 230, valves: 4, duration: 248, lift: 11.3,
      injector: 500, inertia: 0.34 },
    transmission: { gearRatios: [3.40, 2.19, 1.63, 1.29, 1.03, 0.84, 0.72], finalDriveRatio: 3.67,
      drivetrainEfficiency: 0.91, clutchTorqueCapacityNm: 850, clutchHealth: 1, transmissionHealth: 1 },
    frontTyre: [265, 35, 19], rearTyre: [295, 30, 20],
  }),

  // 2. Mercedes-AMG GT 43 4-Door, M256 3.0 I6 turbo + EQ Boost.
  // DIN mass is 1965 kg; the 2040 kg EC figure includes a 75 kg driver (not stored in curbMassKg).
  // Source: Mercedes-Benz Media, 26.09.2018: https://media.mercedes-benz.at/news-mercedes-amg-gt-4-tuerer-coup?id=72965
  // The mild-hybrid 16 kW/250 Nm transient assist is NOT represented by the current VehicleSpec schema.
  makeVehicle({
    id: "mercedes-amg-gt43-m256", displayName: "Mercedes-AMG GT 43 4-Door", modelYear: 2021,
    factoryOutput: { peakPowerHp: 362, peakTorqueNm: 500 },
    drivetrain: "awd", transmissionType: "automatic", tankL: 66,
    chassis: { curbMassKg: 1965, driverMassKg: 75, wheelbaseMm: 2951, centerOfGravityHeightMm: 525,
      fuelMassKg: 0, frontWeightDistribution: 0.54, dragCoefficient: 0.32, frontalAreaM2: 2.35,
      rollingResistanceCoefficient: 0.012 },
    engine: { id: "mercedes-m256-30-i6", name: "3.0 M256 turbocharged inline-six with EQ Boost", architecture: "inline", cylinders: 6,
      cc: 2999, bore: 83, stroke: 92.4, compression: 10.5, idle: 700, redline: 6800, peakRpm: 2500,
      bmep: 10.1, maxBmep: 26, ve: 0.98, flow: 175, valves: 4, duration: 232, lift: 9.5,
      injector: 500, inertia: 0.22, boost: { max: 1.25, start: 1400, full: 2500 } },
    transmission: { gearRatios: [5.36, 3.25, 2.26, 1.64, 1.22, 1.00, 0.87, 0.72, 0.61], finalDriveRatio: 3.27,
      drivetrainEfficiency: 0.88, clutchTorqueCapacityNm: 700, clutchHealth: 1, transmissionHealth: 1 },
    frontTyre: [255, 45, 19], rearTyre: [285, 40, 19],
  }),

  // 3. Audi 100 C4 2.5 TDI (AAT), inline-five diesel: 115 hp / 265 Nm, FWD 5MT.
  // The id keeps its old engine code so existing saves still own the car. Gear ratios are estimates.
  makeVehicle({
    id: "audi-100-c4-23e-aar", displayName: "Audi 100 C4 2.5 TDI", modelYear: 1993,
    factoryOutput: { peakPowerHp: 115, peakTorqueNm: 265 },
    drivetrain: "fwd", transmissionType: "manual", tankL: 80,
    chassis: { curbMassKg: 1450, driverMassKg: 75, wheelbaseMm: 2687, centerOfGravityHeightMm: 545,
      fuelMassKg: 0, frontWeightDistribution: 0.61, dragCoefficient: 0.30, frontalAreaM2: 2.12,
      rollingResistanceCoefficient: 0.013 },
    engine: { id: "audi-aat-25-tdi", name: "2.5 TDI AAT turbocharged inline-five diesel", architecture: "inline", cylinders: 5,
      cc: 2460, bore: 81, stroke: 95.5, compression: 20, idle: 800, redline: 4600, peakRpm: 2400,
      bmep: 8.5, maxBmep: 23, ve: 1.0, flow: 150, valves: 2, duration: 205, lift: 8.0,
      injector: 320, inertia: 0.26, diesel: true, boost: { max: 0.90, start: 1500, full: 2200 } },
    transmission: { gearRatios: [3.78, 2.18, 1.30, 0.94, 0.79], finalDriveRatio: 3.70,
      drivetrainEfficiency: 0.88, clutchTorqueCapacityNm: 340, clutchHealth: 1, transmissionHealth: 1 },
    frontTyre: [195, 65, 15],
  }),

  // 4. BMW E36 325i sedan, early M50B25 (non-TU) / 189.4 hp, 245 Nm.
  // 1992 325i uses the Getrag 5-speed ratio set; ZF 4.20/2.49 belongs to later/different applications.
  makeVehicle({
    id: "bmw-e36-325i-m50b25", displayName: "BMW 325i E36", modelYear: 1992,
    factoryOutput: { peakPowerHp: 189.4, peakTorqueNm: 245 },
    drivetrain: "rwd", transmissionType: "manual", tankL: 65,
    chassis: { curbMassKg: 1295, driverMassKg: 75, wheelbaseMm: 2700, centerOfGravityHeightMm: 505,
      fuelMassKg: 0, frontWeightDistribution: 0.50, dragCoefficient: 0.32, frontalAreaM2: 1.95,
      rollingResistanceCoefficient: 0.012 },
    engine: { id: "bmw-m50b25", name: "2.5 M50B25 naturally aspirated inline-six", architecture: "inline", cylinders: 6,
      cc: 2494, bore: 84, stroke: 75, compression: 10.0, idle: 700, redline: 6500, peakRpm: 4200,
      bmep: 13.25, maxBmep: 17, ve: 0.94, flow: 155, valves: 4, duration: 240, lift: 9.7,
      injector: 250, inertia: 0.20 },
    transmission: { gearRatios: [4.23, 2.52, 1.66, 1.22, 1.00], finalDriveRatio: 3.15,
      drivetrainEfficiency: 0.90, clutchTorqueCapacityNm: 330, clutchHealth: 1, transmissionHealth: 1 },
    frontTyre: [205, 60, 15],
  }),

  // 5. Chevrolet Camaro 2SS coupe, 2016 LT1, 455 SAE hp / 455 lb-ft (617 Nm).
  // Manual MN6 ratios and 3.73 axle are used; the 2SS sprite does not identify transmission type.
  // Curb mass 1705 kg is a test-weight estimate (~3750 lb), not a published GM manual-transmission figure.
  makeVehicle({
    id: "chevrolet-camaro-2ss-lt1", displayName: "Chevrolet Camaro 2SS", modelYear: 2016,
    factoryOutput: { peakPowerHp: 455, peakTorqueNm: 617 },
    drivetrain: "rwd", transmissionType: "manual", tankL: 72,
    chassis: { curbMassKg: 1705, driverMassKg: 75, wheelbaseMm: 2811, centerOfGravityHeightMm: 500,
      fuelMassKg: 0, frontWeightDistribution: 0.54, dragCoefficient: 0.35, frontalAreaM2: 2.18,
      rollingResistanceCoefficient: 0.012 },
    engine: { id: "gm-lt1-62-v8", name: "6.2 LT1 naturally aspirated V8", architecture: "v", cylinders: 8,
      cc: 6162, bore: 103.25, stroke: 92, compression: 11.5, idle: 650, redline: 6500, peakRpm: 4400,
      bmep: 13.5, maxBmep: 17, ve: 0.96, flow: 220, valves: 2, duration: 230, lift: 13.0,
      injector: 550, inertia: 0.34 },
    transmission: { gearRatios: [2.66, 1.78, 1.30, 1.00, 0.74, 0.50], finalDriveRatio: 3.73,
      drivetrainEfficiency: 0.91, clutchTorqueCapacityNm: 750, clutchHealth: 1, transmissionHealth: 1 },
    frontTyre: [245, 40, 20], rearTyre: [275, 35, 20],
  }),

  // 6. Dacia 1310 1.4 (1996): 1397 cc OHV, 62.1 hp, 100 Nm, 940 kg.
  // The 1996 European sedan is a 5-speed manual. Type-365 ratios and 9:34 final drive are estimates;
  // injector flow below is only a game-model fuel-capacity proxy.
  makeVehicle({
    id: "dacia-1310-14", displayName: "Dacia 1310 1.4", modelYear: 1996,
    factoryOutput: { peakPowerHp: 62.1, peakTorqueNm: 100 },
    drivetrain: "fwd", transmissionType: "manual", tankL: 48,
    chassis: { curbMassKg: 940, driverMassKg: 75, wheelbaseMm: 2441, centerOfGravityHeightMm: 520,
      fuelMassKg: 0, frontWeightDistribution: 0.60, dragCoefficient: 0.45, frontalAreaM2: 1.78,
      rollingResistanceCoefficient: 0.015 },
    engine: { id: "dacia-102-14", name: "1.4 Dacia 102-series OHV naturally aspirated inline-four", architecture: "inline", cylinders: 4,
      cc: 1397, bore: 76, stroke: 77, compression: 9.0, idle: 850, redline: 5500, peakRpm: 3000,
      bmep: 9.8, maxBmep: 13, ve: 0.84, flow: 85, valves: 2, duration: 212, lift: 7.5,
      injector: 140, inertia: 0.13 },
    transmission: { gearRatios: [3.81, 2.23, 1.47, 0.97, 0.86], finalDriveRatio: 3.78,
      drivetrainEfficiency: 0.86, clutchTorqueCapacityNm: 150, clutchHealth: 1, transmissionHealth: 1 },
    frontTyre: [165, 70, 13],
  }),

  // 7. Mercedes-AMG G63 W463, 2019 M177 4.0 biturbo: 577 hp / 850 Nm (European spec).
  // US brochure reports 577 hp; 9G-Tronic ratios are sourced, but the OEM specification lists final drive as TBA. 3.27 is a placeholder estimate.
  makeVehicle({
    id: "mercedes-amg-g63-w463-m177", displayName: "Mercedes-AMG G 63", modelYear: 2019,
    factoryOutput: { peakPowerHp: 577, peakTorqueNm: 850 },
    drivetrain: "awd", transmissionType: "automatic", tankL: 100,
    chassis: { curbMassKg: 2485, driverMassKg: 75, wheelbaseMm: 2890, centerOfGravityHeightMm: 760,
      fuelMassKg: 0, frontWeightDistribution: 0.55, dragCoefficient: 0.54, frontalAreaM2: 3.10,
      rollingResistanceCoefficient: 0.018 },
    engine: { id: "amg-m177-40-v8", name: "4.0 AMG M177 biturbo V8", architecture: "v", cylinders: 8,
      cc: 3982, bore: 83, stroke: 92, compression: 8.6, idle: 700, redline: 7000, peakRpm: 3000,
      bmep: 13.15, maxBmep: 35, ve: 0.98, flow: 225, valves: 4, duration: 235, lift: 10.5,
      injector: 650, inertia: 0.36, boost: { max: 1.35, start: 1500, full: 2500 } },
    transmission: { gearRatios: [5.36, 3.25, 2.26, 1.64, 1.22, 1.00, 0.87, 0.72, 0.61], finalDriveRatio: 3.27,
      drivetrainEfficiency: 0.84, clutchTorqueCapacityNm: 1200, clutchHealth: 1, transmissionHealth: 1,
      torqueConverter: { stallTorqueRatio: 1.75, pumpTorqueAt2000RpmNm: 240 } },
    frontTyre: [275, 50, 20],
  }),

  // 8. Volkswagen Golf III GTI 16V ABF 2.0: 147.9 hp / 180 Nm, FWD, 5MT.
  makeVehicle({
    id: "volkswagen-golf-3-gti-16v-abf", displayName: "Volkswagen Golf III GTI 16V", modelYear: 1994,
    factoryOutput: { peakPowerHp: 147.9, peakTorqueNm: 180 },
    drivetrain: "fwd", transmissionType: "manual", tankL: 55,
    chassis: { curbMassKg: 1200, driverMassKg: 75, wheelbaseMm: 2475, centerOfGravityHeightMm: 500,
      fuelMassKg: 0, frontWeightDistribution: 0.62, dragCoefficient: 0.32, frontalAreaM2: 1.92,
      rollingResistanceCoefficient: 0.013 },
    engine: { id: "vw-abf-20-16v", name: "2.0 ABF 16V naturally aspirated inline-four", architecture: "inline", cylinders: 4,
      cc: 1984, bore: 82.5, stroke: 92.8, compression: 10.5, idle: 850, redline: 6800, peakRpm: 4800,
      bmep: 12.3, maxBmep: 16, ve: 0.94, flow: 150, valves: 4, duration: 244, lift: 10.0,
      injector: 240, inertia: 0.15 },
    transmission: { gearRatios: [3.455, 1.944, 1.286, 0.969, 0.805], finalDriveRatio: 3.667,
      drivetrainEfficiency: 0.88, clutchTorqueCapacityNm: 230, clutchHealth: 1, transmissionHealth: 1 },
    frontTyre: [205, 50, 15],
  }),

  // 9. Honda Civic EK4 VTi hatch, B16A2 157.8 hp / 153 Nm, 5MT.
  // Factory engine geometry/output/weight are sourced; gear ratios are representative S4C values.
  makeVehicle({
    id: "honda-civic-ek4-vti-b16a2", displayName: "Honda Civic EK4 VTi", modelYear: 1996,
    factoryOutput: { peakPowerHp: 157.8, peakTorqueNm: 153 },
    drivetrain: "fwd", transmissionType: "manual", tankL: 45,
    chassis: { curbMassKg: 1090, driverMassKg: 75, wheelbaseMm: 2620, centerOfGravityHeightMm: 470,
      fuelMassKg: 0, frontWeightDistribution: 0.63, dragCoefficient: 0.32, frontalAreaM2: 1.88,
      rollingResistanceCoefficient: 0.012 },
    engine: { id: "honda-b16a2-16v-vtec", name: "1.6 B16A2 VTEC naturally aspirated inline-four", architecture: "inline", cylinders: 4,
      cc: 1595, bore: 81, stroke: 77.4, compression: 10.2, idle: 800, redline: 8000, peakRpm: 7000,
      bmep: 12.75, maxBmep: 16, ve: 1.00, flow: 145, valves: 4, duration: 250, lift: 10.5,
      injector: 240, inertia: 0.13 },
    transmission: { gearRatios: [3.23, 2.105, 1.458, 1.107, 0.875], finalDriveRatio: 4.266,
      drivetrainEfficiency: 0.88, clutchTorqueCapacityNm: 220, clutchHealth: 1, transmissionHealth: 1 },
    frontTyre: [195, 55, 15],
  }),

  // 10. Lamborghini Huracán LP610-4: 601.7 hp / 560 Nm, 5.2 V10, AWD, 7-speed LDF.
  // 1422 kg is the published dry mass; 1530 kg here is a gameplay kerb-mass estimate.
  makeVehicle({
    id: "lamborghini-huracan-lp610-4", displayName: "Lamborghini Huracán LP610-4", modelYear: 2014,
    factoryOutput: { peakPowerHp: 601.7, peakTorqueNm: 560 },
    drivetrain: "awd", transmissionType: "automatic", tankL: 80,
    chassis: { curbMassKg: 1530, driverMassKg: 75, wheelbaseMm: 2620, centerOfGravityHeightMm: 445,
      fuelMassKg: 0, frontWeightDistribution: 0.42, dragCoefficient: 0.33, frontalAreaM2: 2.02,
      rollingResistanceCoefficient: 0.010 },
    engine: { id: "lamborghini-l539-52-v10", name: "5.2 L539 naturally aspirated V10", architecture: "v", cylinders: 10,
      cc: 5204, bore: 84.5, stroke: 92.8, compression: 12.7, idle: 900, redline: 8500, peakRpm: 6500,
      bmep: 14.45, maxBmep: 17, ve: 1.02, flow: 210, valves: 4, duration: 252, lift: 11.5,
      injector: 500, inertia: 0.30 },
    transmission: { gearRatios: [3.13, 2.59, 1.96, 1.24, 0.98, 0.85, 0.70], finalDriveRatio: 4.35,
      drivetrainEfficiency: 0.91, clutchTorqueCapacityNm: 900, clutchHealth: 1, transmissionHealth: 1 },
    frontTyre: [245, 30, 20], rearTyre: [305, 30, 20],
  }),

  // 11. Mitsubishi Lancer Evolution VIII GSR (JDM), 4G63 twin-scroll turbo: 276.2 hp / 392 Nm.
  // 6MT ratios and 4.583 final reduction are from the 2003 factory technical information.
  makeVehicle({
    id: "mitsubishi-lancer-evo-viii-4g63", displayName: "Mitsubishi Lancer Evolution VIII GSR", modelYear: 2003,
    factoryOutput: { peakPowerHp: 276.2, peakTorqueNm: 392 },
    drivetrain: "awd", transmissionType: "manual", tankL: 55,
    chassis: { curbMassKg: 1480, driverMassKg: 75, wheelbaseMm: 2625, centerOfGravityHeightMm: 510,
      fuelMassKg: 0, frontWeightDistribution: 0.58, dragCoefficient: 0.36, frontalAreaM2: 2.12,
      rollingResistanceCoefficient: 0.013 },
    engine: { id: "mitsubishi-4g63-20-turbo", name: "2.0 4G63 turbocharged inline-four", architecture: "inline", cylinders: 4,
      cc: 1997, bore: 85, stroke: 88, compression: 8.8, idle: 850, redline: 7500, peakRpm: 3500,
      bmep: 11.0, maxBmep: 30, ve: 0.98, flow: 170, valves: 4, duration: 238, lift: 9.5,
      injector: 560, inertia: 0.17, boost: { max: 1.65, start: 2600, full: 3500 } },
    transmission: { gearRatios: [2.909, 1.944, 1.434, 1.100, 0.868, 0.693], finalDriveRatio: 4.583,
      drivetrainEfficiency: 0.85, clutchTorqueCapacityNm: 500, clutchHealth: 1, transmissionHealth: 1 },
    frontTyre: [235, 45, 17],
  }),

  // 12. BMW M5 F90 2018, S63B44T4 4.4 biturbo: 591.8 hp / 750 Nm, M xDrive, 8AT.
  // DIN unladen mass is 1865 kg; the 1940 kg EU figure includes a 75 kg driver.
  // Source: BMW Group technical data 09/2018: https://www.press.bmwgroup.com/austria/article/attachment/T0291837DE/424438
  makeVehicle({
    id: "bmw-m5-f90-s63b44t4", displayName: "BMW M5 F90", modelYear: 2018,
    factoryOutput: { peakPowerHp: 591.8, peakTorqueNm: 750 },
    drivetrain: "awd", transmissionType: "automatic", tankL: 68,
    chassis: { curbMassKg: 1865, driverMassKg: 75, wheelbaseMm: 2982, centerOfGravityHeightMm: 535,
      fuelMassKg: 0, frontWeightDistribution: 0.53, dragCoefficient: 0.33, frontalAreaM2: 2.35,
      rollingResistanceCoefficient: 0.012 },
    engine: { id: "bmw-s63b44t4-44-v8", name: "4.4 S63B44T4 twin-turbo V8", architecture: "v", cylinders: 8,
      cc: 4395, bore: 89, stroke: 88.3, compression: 10.0, idle: 650, redline: 7200, peakRpm: 3500,
      bmep: 11.35, maxBmep: 32, ve: 0.98, flow: 230, valves: 4, duration: 238, lift: 10.8,
      injector: 650, inertia: 0.32, boost: { max: 1.25, start: 1500, full: 2500 } },
    transmission: { gearRatios: [5.00, 3.20, 2.143, 1.72, 1.313, 1.00, 0.823, 0.64], finalDriveRatio: 3.15,
      drivetrainEfficiency: 0.88, clutchTorqueCapacityNm: 1000, clutchHealth: 1, transmissionHealth: 1,
      torqueConverter: { stallTorqueRatio: 1.85, pumpTorqueAt2000RpmNm: 220 } },
    frontTyre: [275, 40, 19], rearTyre: [285, 40, 19],
  }),

  // 13. Renault Mégane III hatch 1.6 16V K4M 858: 108.5 hp / 151 Nm.
  // 2010 1.6 VVT 110 uses the six-speed TL4 030.
  // Sources: Renault 2011 brochure (TL4 030, six gears) and TL4 workshop ratio table.
  // https://xr793.com/wp-content/uploads/2022/12/2011-Renault-Megane-Hatch-ST-UK.pdf
  // https://www.scribd.com/document/787925344/TL4-Gearbox-Technical-Manual
  // Chassis estimates remain model estimates; gear ratios/final drive use the TL4 030 tooth counts.
  makeVehicle({
    id: "renault-megane-3-16-k4m", displayName: "Renault Mégane III 1.6 16V", modelYear: 2010,
    factoryOutput: { peakPowerHp: 108.5, peakTorqueNm: 151 },
    drivetrain: "fwd", transmissionType: "manual", tankL: 60,
    chassis: { curbMassKg: 1215, driverMassKg: 75, wheelbaseMm: 2640, centerOfGravityHeightMm: 510,
      fuelMassKg: 0, frontWeightDistribution: 0.61, dragCoefficient: 0.32, frontalAreaM2: 2.15,
      rollingResistanceCoefficient: 0.013 },
    engine: { id: "renault-k4m-858-16v", name: "1.6 K4M 858 naturally aspirated inline-four", architecture: "inline", cylinders: 4,
      cc: 1598, bore: 79.5, stroke: 80.5, compression: 9.7, idle: 750, redline: 6500, peakRpm: 4250,
      bmep: 12.75, maxBmep: 16, ve: 0.93, flow: 135, valves: 4, duration: 230, lift: 8.8,
      injector: 220, inertia: 0.14 },
    transmission: { gearRatios: [3.727, 2.105, 1.452, 1.114, 0.914, 0.732], finalDriveRatio: 4.4375,
      drivetrainEfficiency: 0.88, clutchTorqueCapacityNm: 220, clutchHealth: 1, transmissionHealth: 1 },
    frontTyre: [195, 65, 15],
  }),

  // 14. 2013 Shelby GT500, 5.8 Trinity supercharged V8: 662 SAE hp / 631 lb-ft (856 Nm).
  // Factory TR6060 ratios and 3.31 rear axle ratio.
  makeVehicle({
    id: "ford-shelby-gt500-2013-trinity", displayName: "Ford Mustang Shelby GT500", modelYear: 2013,
    factoryOutput: { peakPowerHp: 662, peakTorqueNm: 856 },
    drivetrain: "rwd", transmissionType: "manual", tankL: 60,
    chassis: { curbMassKg: 1756, driverMassKg: 75, wheelbaseMm: 2720, centerOfGravityHeightMm: 525,
      fuelMassKg: 0, frontWeightDistribution: 0.57, dragCoefficient: 0.37, frontalAreaM2: 2.20,
      rollingResistanceCoefficient: 0.012 },
    engine: { id: "ford-trinity-58-supercharged-v8", name: "5.8 Trinity Eaton TVS-supercharged V8", architecture: "v", cylinders: 8,
      cc: 5812, bore: 93.5, stroke: 105.8, compression: 9.0, idle: 700, redline: 7000, peakRpm: 4000,
      bmep: 10.7, maxBmep: 29, ve: 0.98, flow: 245, valves: 4, duration: 242, lift: 11.2,
      injector: 850, inertia: 0.40, boost: { max: 0.95, start: 1200, full: 3000, compressor: "roots" } },
    transmission: { gearRatios: [2.66, 1.82, 1.30, 1.00, 0.77, 0.50], finalDriveRatio: 3.31,
      drivetrainEfficiency: 0.91, clutchTorqueCapacityNm: 1100, clutchHealth: 1, transmissionHealth: 1 },
    frontTyre: [265, 40, 19], rearTyre: [285, 35, 20],
  }),

  // 15. Nissan Skyline R34 25GT Turbo coupe, RB25DET NEO: 276.2 hp / 363 Nm, RWD 5MT.
  // 2000 ER34 coupe 5MT: 280 PS, 363 Nm, 1410 kg, 86.0 x 71.7 mm, 9.0:1.
  // Nissan 2000 Skyline brochure, mechanical data (manual vs automatic variants):
  // https://yariksteel.ru/manual/skyline/R34GTT-Brochure.pdf#page=18
  // 1410 kg curb mass / 2665 mm wheelbase cross-check: https://carspector.com/car/nissan/020945/
  makeVehicle({
    id: "nissan-skyline-r34-25gt-turbo-rb25det", displayName: "Nissan Skyline R34 25GT Turbo", modelYear: 2000,
    factoryOutput: { peakPowerHp: 276.2, peakTorqueNm: 363 },
    drivetrain: "rwd", transmissionType: "manual", tankL: 65,
    chassis: { curbMassKg: 1410, driverMassKg: 75, wheelbaseMm: 2665, centerOfGravityHeightMm: 520,
      fuelMassKg: 0, frontWeightDistribution: 0.54, dragCoefficient: 0.33, frontalAreaM2: 1.98,
      rollingResistanceCoefficient: 0.012 },
    engine: { id: "nissan-rb25det-neo-25-i6", name: "2.5 RB25DET NEO turbocharged inline-six", architecture: "inline", cylinders: 6,
      cc: 2498, bore: 86, stroke: 71.7, compression: 9.0, idle: 750, redline: 7000, peakRpm: 3200,
      bmep: 10.85, maxBmep: 27, ve: 0.98, flow: 175, valves: 4, duration: 236, lift: 9.5,
      injector: 440, inertia: 0.22, boost: { max: 0.75, start: 2200, full: 3200 } },
    transmission: { gearRatios: [3.214, 1.925, 1.302, 1.00, 0.752], finalDriveRatio: 4.111,
      drivetrainEfficiency: 0.90, clutchTorqueCapacityNm: 450, clutchHealth: 1, transmissionHealth: 1 },
    frontTyre: [225, 45, 17],
  }),

  // 16. Škoda Octavia I (1U) 1.8T 147.9 hp, early AGU engine, FWD 5MT.
  // 02J 1.8-litre 110 kW application uses a 3.684 final drive; exact gearbox code remains VIN-specific.
  // https://workshop-manuals.biz/skoda/octavia-mk1/power_transmission/manual_gearbox_02j/technical_data/identification_of_the_gearbox/identification_characters_aggregate_assignment_ratios_capacities/
  makeVehicle({
    id: "skoda-octavia-1u-18t-agu", displayName: "Škoda Octavia I 1.8T", modelYear: 1999,
    factoryOutput: { peakPowerHp: 147.9, peakTorqueNm: 210 },
    drivetrain: "fwd", transmissionType: "manual", tankL: 55,
    chassis: { curbMassKg: 1240, driverMassKg: 75, wheelbaseMm: 2512, centerOfGravityHeightMm: 525,
      fuelMassKg: 0, frontWeightDistribution: 0.61, dragCoefficient: 0.31, frontalAreaM2: 2.12,
      rollingResistanceCoefficient: 0.013 },
    engine: { id: "vw-agu-18t-20v", name: "1.8 AGU 20V turbocharged inline-four", architecture: "inline", cylinders: 4,
      cc: 1781, bore: 81, stroke: 86.4, compression: 9.5, idle: 800, redline: 6800, peakRpm: 3000,
      bmep: 10.5, maxBmep: 25, ve: 0.96, flow: 150, valves: 5, duration: 228, lift: 9.0,
      injector: 320, inertia: 0.15, boost: { max: 0.60, start: 1700, full: 2800 } },
    transmission: { gearRatios: [3.30, 1.944, 1.308, 1.034, 0.838], finalDriveRatio: 3.684,
      drivetrainEfficiency: 0.88, clutchTorqueCapacityNm: 280, clutchHealth: 1, transmissionHealth: 1 },
    frontTyre: [205, 55, 16],
  }),

  // 17. Volkswagen Passat B5 1.9 TDI (AJM, pump-injector): 115 hp / 285 Nm, FWD 5MT.
  // The id keeps its old engine code so existing saves still own the car. Gear ratios are estimates.
  makeVehicle({
    id: "volkswagen-passat-b5-18t-aeb", displayName: "Volkswagen Passat B5 1.9 TDI", modelYear: 1999,
    factoryOutput: { peakPowerHp: 115, peakTorqueNm: 285 },
    drivetrain: "fwd", transmissionType: "manual", tankL: 62,
    chassis: { curbMassKg: 1390, driverMassKg: 75, wheelbaseMm: 2703, centerOfGravityHeightMm: 535,
      fuelMassKg: 0, frontWeightDistribution: 0.61, dragCoefficient: 0.27, frontalAreaM2: 2.18,
      rollingResistanceCoefficient: 0.013 },
    engine: { id: "vw-ajm-19-tdi", name: "1.9 TDI AJM turbocharged inline-four diesel", architecture: "inline", cylinders: 4,
      cc: 1896, bore: 79.5, stroke: 95.5, compression: 18, idle: 850, redline: 4800, peakRpm: 2400,
      bmep: 8.5, maxBmep: 25, ve: 1.02, flow: 150, valves: 2, duration: 205, lift: 8.0,
      injector: 360, inertia: 0.22, diesel: true, boost: { max: 1.15, start: 1400, full: 2000 } },
    transmission: { gearRatios: [3.78, 2.12, 1.36, 0.97, 0.76], finalDriveRatio: 3.45,
      drivetrainEfficiency: 0.88, clutchTorqueCapacityNm: 360, clutchHealth: 1, transmissionHealth: 1 },
    frontTyre: [195, 65, 15],
  }),

  // 18. Audi RS6 C7 Avant 4.0 TFSI, CRDB/CWUB: 552.3 hp / 700 Nm, quattro 8-speed tiptronic.
  // Audi's 2014 technical data lists 1935 kg unladen without driver.
  // Source: Audi RS6 C7 technical data: https://www.audi.de/dam/nemo/customer-area/more-information/predecessor-models/a6/pdf/rs6/Audi-RS6---4%2C0-TFSI-412-kW-AL551-8Q-Avant-2014.pdf
  // Official Audi data also provides engine geometry, gearbox ratios and final drive.
  makeVehicle({
    id: "audi-rs6-c7-40tfsi-v8", displayName: "Audi RS6 Avant C7", modelYear: 2014,
    factoryOutput: { peakPowerHp: 552.3, peakTorqueNm: 700 },
    drivetrain: "awd", transmissionType: "automatic", tankL: 75,
    chassis: { curbMassKg: 1935, driverMassKg: 75, wheelbaseMm: 2915, centerOfGravityHeightMm: 555,
      fuelMassKg: 0, frontWeightDistribution: 0.58, dragCoefficient: 0.35, frontalAreaM2: 2.35,
      rollingResistanceCoefficient: 0.012 },
    engine: { id: "audi-crdb-40tfsi-v8", name: "4.0 TFSI CRDB twin-turbo V8", architecture: "v", cylinders: 8,
      cc: 3993, bore: 84.5, stroke: 89, compression: 9.3, idle: 650, redline: 6800, peakRpm: 3600,
      bmep: 11.2, maxBmep: 34, ve: 0.98, flow: 225, valves: 4, duration: 238, lift: 10.5,
      injector: 650, inertia: 0.31, boost: { max: 1.20, start: 1500, full: 2500 } },
    transmission: { gearRatios: [4.714, 3.143, 2.106, 1.667, 1.285, 1.00, 0.839, 0.667], finalDriveRatio: 3.076,
      drivetrainEfficiency: 0.88, clutchTorqueCapacityNm: 1000, clutchHealth: 1, transmissionHealth: 1,
      torqueConverter: { stallTorqueRatio: 1.8, pumpTorqueAt2000RpmNm: 230 } },
    frontTyre: [275, 35, 20], rearTyre: [275, 35, 20],
  }),

  // 19. Renault Scénic III 1.5 dCi (K9K): 110 hp / 240 Nm, 6MT. Mass and ratios are estimates.
  // The id keeps its old engine code so existing saves still own the car.
  makeVehicle({
    id: "renault-scenic-3-16-k4m", displayName: "Renault Scénic III 1.5 dCi", modelYear: 2010,
    factoryOutput: { peakPowerHp: 110, peakTorqueNm: 240 },
    drivetrain: "fwd", transmissionType: "manual", tankL: 60,
    chassis: { curbMassKg: 1370, driverMassKg: 75, wheelbaseMm: 2702, centerOfGravityHeightMm: 570,
      fuelMassKg: 0, frontWeightDistribution: 0.61, dragCoefficient: 0.34, frontalAreaM2: 2.45,
      rollingResistanceCoefficient: 0.014 },
    engine: { id: "renault-k9k-110-scenic", name: "1.5 dCi K9K turbocharged inline-four diesel", architecture: "inline", cylinders: 4,
      cc: 1461, bore: 76, stroke: 80.5, compression: 15.2, idle: 850, redline: 5000, peakRpm: 2500,
      bmep: 8.5, maxBmep: 25, ve: 1.02, flow: 170, valves: 2, duration: 205, lift: 7.2,
      injector: 300, inertia: 0.20, diesel: true, boost: { max: 1.30, start: 1450, full: 1900 } },
    transmission: { gearRatios: [3.73, 1.95, 1.23, 0.88, 0.70, 0.58], finalDriveRatio: 4.13,
      drivetrainEfficiency: 0.87, clutchTorqueCapacityNm: 320, clutchHealth: 1, transmissionHealth: 1 },
    frontTyre: [205, 60, 16],
  }),

  // 20. Subaru Impreza WRX GD 2002, EJ205 boxer turbo: 215 hp / 292 Nm, AWD 5MT.
  // Factory manual data specifies ratios and distinct front/rear final reductions; this model has one final-drive field.
  makeVehicle({
    id: "subaru-impreza-wrx-gd-ej205", displayName: "Subaru Impreza WRX GD", modelYear: 2002,
    factoryOutput: { peakPowerHp: 215, peakTorqueNm: 292 },
    drivetrain: "awd", transmissionType: "manual", tankL: 60,
    chassis: { curbMassKg: 1390, driverMassKg: 75, wheelbaseMm: 2525, centerOfGravityHeightMm: 520,
      fuelMassKg: 0, frontWeightDistribution: 0.59, dragCoefficient: 0.34, frontalAreaM2: 2.05,
      rollingResistanceCoefficient: 0.013 },
    engine: { id: "subaru-ej205-20-boxer", name: "2.0 EJ205 intercooled turbo boxer-four", architecture: "boxer", cylinders: 4,
      cc: 1994, bore: 92, stroke: 75, compression: 8.0, idle: 750, redline: 7000, peakRpm: 3600,
      bmep: 11.4, maxBmep: 27, ve: 0.97, flow: 160, valves: 4, duration: 232, lift: 9.2,
      injector: 440, inertia: 0.17, boost: { max: 0.93, start: 2200, full: 3600 } },
    transmission: { gearRatios: [3.454, 1.95, 1.37, 0.97, 0.74], finalDriveRatio: 3.90,
      drivetrainEfficiency: 0.85, clutchTorqueCapacityNm: 380, clutchHealth: 1, transmissionHealth: 1 },
    frontTyre: [215, 45, 17],
  }),

  // 21. Volkswagen Touareg I 3.0 V6 TDI (BKS): 224 hp / 500 Nm, 6-speed Tiptronic AWD.
  // The id keeps its old engine code so existing saves still own the car.
  makeVehicle({
    id: "volkswagen-touareg-7l-32-v6", displayName: "Volkswagen Touareg I 3.0 TDI", modelYear: 2005,
    factoryOutput: { peakPowerHp: 224, peakTorqueNm: 500 },
    drivetrain: "awd", transmissionType: "automatic", tankL: 100,
    chassis: { curbMassKg: 2300, driverMassKg: 75, wheelbaseMm: 2855, centerOfGravityHeightMm: 690,
      fuelMassKg: 0, frontWeightDistribution: 0.57, dragCoefficient: 0.38, frontalAreaM2: 2.75,
      rollingResistanceCoefficient: 0.017 },
    engine: { id: "vw-bks-30-tdi", name: "3.0 V6 TDI BKS turbocharged diesel", architecture: "v", cylinders: 6,
      cc: 2967, bore: 83, stroke: 91.4, compression: 17, idle: 700, redline: 4800, peakRpm: 2200,
      bmep: 8.8, maxBmep: 27, ve: 1.02, flow: 165, valves: 4, duration: 208, lift: 8.5,
      injector: 420, inertia: 0.34, diesel: true, boost: { max: 1.40, start: 1300, full: 1900 } },
    transmission: { gearRatios: [4.15, 2.37, 1.56, 1.16, 0.86, 0.69], finalDriveRatio: 3.27,
      drivetrainEfficiency: 0.82, clutchTorqueCapacityNm: 700, clutchHealth: 1, transmissionHealth: 1,
      torqueConverter: { stallTorqueRatio: 1.9, pumpTorqueAt2000RpmNm: 300 } },
    frontTyre: [235, 65, 17],
  }),

  // 22. VAZ-2106 1.6 / VAZ-2106 engine: 1568 cc, 74.5 hp GOST, 116 Nm, 1045 kg.
  // The 21065-00 five-speed gearbox is selected; published ratios are included. The 2106 is carbureted: injector flow below is only a game-model fuel-capacity proxy.
  makeVehicle({
    id: "lada-vaz-2106-16", displayName: "VAZ-2106 1.6", modelYear: 1990,
    factoryOutput: { peakPowerHp: 74.5, peakTorqueNm: 116 },
    drivetrain: "rwd", transmissionType: "manual", tankL: 39,
    chassis: { curbMassKg: 1045, driverMassKg: 75, wheelbaseMm: 2424, centerOfGravityHeightMm: 535,
      fuelMassKg: 0, frontWeightDistribution: 0.52, dragCoefficient: 0.45, frontalAreaM2: 1.75,
      rollingResistanceCoefficient: 0.015 },
    engine: { id: "vaz-2106-16-ohv", name: "1.6 VAZ-2106 OHV naturally aspirated inline-four", architecture: "inline", cylinders: 4,
      cc: 1568, bore: 79, stroke: 80, compression: 8.5, idle: 850, redline: 5600, peakRpm: 3000,
      bmep: 10.2, maxBmep: 13, ve: 0.84, flow: 95, valves: 2, duration: 216, lift: 7.8,
      injector: 150, inertia: 0.14 },
    // Typical VAZ five-speed with the 3.9 main gear; an estimate, not a confirmed build sheet.
    transmission: { gearRatios: [3.667, 2.10, 1.361, 1.00, 0.819], finalDriveRatio: 3.90,
      drivetrainEfficiency: 0.87, clutchTorqueCapacityNm: 170, clutchHealth: 1, transmissionHealth: 1 },
    frontTyre: [175, 70, 13],
  }),

  // 23. Mercedes-Benz S 500 W140 facelift, M119.980 5.0 V8: 315.6 hp / 470 Nm, 5G-Tronic RWD.
  // Late-1996 facelift with 5G-Tronic. M119 geometry/compression/output/redline are checked
  // against the W140 S500 manual; mass, wheelbase and tank are cross-checked against the 5G-Tronic spec.
  // https://www.auto-data.net/en/mercedes-benz-s-class-w140-facelift-1994-s-500-v8-320hp-5g-tronic-44672
  // https://w140.ne.jp/Manual/w140_1995_S500_S600C.pdf
  // 722.6 S500 ratios and 2.82 main gear: https://www.mercedesman.ru/en/S-Class/W140/transmission/automatic-722-5/specifikacii-avtomaticheckoy-transmissii
  makeVehicle({
    id: "mercedes-s500-w140-m119", displayName: "Mercedes-Benz S 500 W140", modelYear: 1996,
    factoryOutput: { peakPowerHp: 315.6, peakTorqueNm: 470 },
    drivetrain: "rwd", transmissionType: "automatic", tankL: 100,
    chassis: { curbMassKg: 2000, driverMassKg: 75, wheelbaseMm: 3040, centerOfGravityHeightMm: 555,
      fuelMassKg: 0, frontWeightDistribution: 0.54, dragCoefficient: 0.31, frontalAreaM2: 2.35,
      rollingResistanceCoefficient: 0.013 },
    engine: { id: "mercedes-m119-50-v8", name: "5.0 M119.980 naturally aspirated V8", architecture: "v", cylinders: 8,
      cc: 4973, bore: 96.5, stroke: 85, compression: 10.0, idle: 600, redline: 6000, peakRpm: 3900,
      bmep: 12.8, maxBmep: 16, ve: 0.93, flow: 185, valves: 4, duration: 238, lift: 9.8,
      injector: 300, inertia: 0.31 },
    transmission: { gearRatios: [3.59, 2.19, 1.41, 1.00, 0.83], finalDriveRatio: 2.82,
      drivetrainEfficiency: 0.86, clutchTorqueCapacityNm: 650, clutchHealth: 1, transmissionHealth: 1,
      torqueConverter: { stallTorqueRatio: 1.85, pumpTorqueAt2000RpmNm: 190 } },
    frontTyre: [235, 60, 16],
  }),
] satisfies readonly VehicleSpec[];

