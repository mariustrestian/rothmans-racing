import type {
  EngineSimulationPoint,
  EngineSpec,
} from "./types.js";
import { validateEngineSpec } from "./validation.js";

const AIR_GAS_CONSTANT = 287.05;
const AIR_HEAT_CAPACITY_RATIO = 1.4;
const STANDARD_AIR_DENSITY_KG_M3 = 1.184;
const STANDARD_PRESSURE_PA = 101_325;
const FUEL_LOWER_HEATING_VALUE_J_KG = 43_000_000;
const KILOWATTS_PER_MECHANICAL_HP = 0.745699872;
const CFM_TO_M3_S = 0.00047194745;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function smoothStep(value: number): number {
  const x = clamp(value, 0, 1);
  return x * x * (3 - 2 * x);
}

function calculateBoostBar(engine: EngineSpec, rpm: number): number {
  const turbo = engine.turbocharger;
  if (engine.induction !== "turbocharged" || !turbo) return 0;

  const hardwareAndEcuLimit = Math.min(turbo.maxBoostBar, engine.ecu.boostTargetBar);
  if (turbo.compressor === "centrifugal") {
    return hardwareAndEcuLimit * clamp(rpm / engine.geometry.redlineRpm, 0, 1) ** 2;
  }
  const spoolProgress = (rpm - turbo.boostStartRpm) / (turbo.fullBoostRpm - turbo.boostStartRpm);
  return hardwareAndEcuLimit * smoothStep(spoolProgress);
}

function calculateChargeTemperatureK(
  ambientTemperatureC: number,
  pressureRatio: number,
  compressorEfficiency: number,
  intercoolerEffectiveness: number,
): number {
  const ambientK = ambientTemperatureC + 273.15;
  const exponent = (AIR_HEAT_CAPACITY_RATIO - 1) / AIR_HEAT_CAPACITY_RATIO;
  const idealTemperatureK = ambientK * Math.pow(pressureRatio, exponent);
  const compressorTemperatureK = ambientK + (idealTemperatureK - ambientK) / compressorEfficiency;
  return ambientK + (compressorTemperatureK - ambientK) * (1 - intercoolerEffectiveness);
}

function calculateVolumetricEfficiency(engine: EngineSpec, rpm: number): number {
  const cam = engine.camshaft;
  const averageDuration = (cam.intakeDurationAt050Deg + cam.exhaustDurationAt050Deg) / 2;
  const durationOffset = averageDuration - 220;
  const peakRpm = engine.peakVolumetricEfficiencyRpm
    + durationOffset * 32
    - (cam.lobeSeparationAngleDeg - 112) * 28;
  const curveWidth = clamp(0.43 + durationOffset * 0.0025, 0.3, 0.58);
  const safeRpm = Math.max(1, rpm);
  const normalizedRpm = Math.log(safeRpm / Math.max(1, peakRpm)) / curveWidth;
  const camShape = Math.exp(-0.5 * normalizedRpm * normalizedRpm);
  const headFlowFactor = clamp(engine.cylinderHead.maxFlowCfmPerCylinder / 140, 0.72, 1.18);
  // The cam-shaped curve alone understates usable low-speed torque on
  // production engines. Add a modest rising floor through the launch range,
  // then fade it out so the measured-shape approximation controls the midrange.
  const lowSpeedProgress = clamp(
    (rpm - engine.geometry.idleRpm) / Math.max(1, peakRpm * 0.7 - engine.geometry.idleRpm),
    0,
    1,
  );
  const lowRpmBreathingFloor = 0.58 + 0.42 * smoothStep(lowSpeedProgress);
  const correctionFade = 1 - smoothStep((rpm / peakRpm - 0.45) / 0.35);
  const lowRpmBreathing = camShape
    + Math.max(0, lowRpmBreathingFloor - camShape) * correctionFade;

  return clamp(engine.peakVolumetricEfficiency * lowRpmBreathing * headFlowFactor, 0.15, 1.35);
}

function calculateMaximumFuelMassFlowKgS(engine: EngineSpec): number {
  const fuel = engine.fuelSystem;
  const totalLitresPerMinute = fuel.injectorCount * fuel.injectorFlowCcMin / 1_000;
  return totalLitresPerMinute * fuel.fuelDensityKgL / 60 * fuel.maxDutyCycle;
}

function calculateFrictionMepBar(engine: EngineSpec, rpm: number): number {
  const rpmFraction = rpm / engine.geometry.redlineRpm;
  return engine.baseFrictionMepBar + 0.55 * rpmFraction * rpmFraction;
}

/** Crankshaft drag torque with the throttle closed (engine braking). */
export function calculateEngineFrictionTorqueNm(engine: EngineSpec, rpm: number): number {
  if (!Number.isFinite(rpm) || rpm < 0) throw new Error("RPM must be a non-negative number.");
  return calculateFrictionMepBar(engine, rpm) * 100_000
    * (engine.geometry.displacementCc / 1_000_000) / (4 * Math.PI);
}

/**
 * Returns an engineering approximation for one steady-state dyno point.
 * It uses four-stroke BMEP torque, a turbo pressure/temperature model,
 * approximate cylinder-head flow capacity and injector flow limits.
 * It is a game simulation model, not a CFD or combustion-kernel solver.
 */
export function calculateEnginePoint(
  engine: EngineSpec,
  requestedRpm: number,
  ambientTemperatureC = 25,
  ambientPressurePa = STANDARD_PRESSURE_PA,
): EngineSimulationPoint {
  validateEngineSpec(engine);
  if (!Number.isFinite(requestedRpm)) throw new Error("RPM must be finite.");
  if (!Number.isFinite(ambientTemperatureC) || ambientTemperatureC <= -273.15) {
    throw new Error("Ambient temperature must be above absolute zero.");
  }
  if (!Number.isFinite(ambientPressurePa) || ambientPressurePa <= 0) {
    throw new Error("Ambient pressure must be greater than zero.");
  }

  const effectiveRevLimit = Math.min(engine.geometry.redlineRpm, engine.ecu.revLimiterRpm);
  const rpm = clamp(requestedRpm, engine.geometry.idleRpm, effectiveRevLimit);
  const boostBar = calculateBoostBar(engine, rpm);
  const manifoldPressurePa = ambientPressurePa + boostBar * 100_000;
  const pressureRatio = manifoldPressurePa / ambientPressurePa;
  const turbo = engine.turbocharger;
  const chargeTemperatureK = turbo
    ? calculateChargeTemperatureK(
      ambientTemperatureC,
      pressureRatio,
      turbo.compressorEfficiency,
      turbo.intercoolerEffectiveness,
    )
    : ambientTemperatureC + 273.15;
  const chargeTemperatureC = chargeTemperatureK - 273.15;
  const intakeAirDensity = manifoldPressurePa / (AIR_GAS_CONSTANT * chargeTemperatureK);
  const volumetricEfficiency = calculateVolumetricEfficiency(engine, rpm);
  const displacementM3 = engine.geometry.displacementCc / 1_000_000;
  const intakeVolumeFlowM3S = displacementM3 * rpm / 120;
  const airMassFlowKgS = intakeVolumeFlowM3S * volumetricEfficiency * intakeAirDensity;

  // Flow-bench CFM is measured at a fixed pressure differential. The 0.8
  // utilization coefficient is a calibration constant for this first game model.
  const headFlowCapacityKgS = engine.cylinderHead.maxFlowCfmPerCylinder
    * engine.geometry.cylinders
    * CFM_TO_M3_S
    * STANDARD_AIR_DENSITY_KG_M3
    * 0.8;
  const headFlowFactor = airMassFlowKgS > 0
    ? clamp(headFlowCapacityKgS / airMassFlowKgS, 0, 1)
    : 1;

  const targetAfr = engine.fuelSystem.stoichiometricAfr * engine.ecu.targetLambda;
  const requiredFuelMassFlowKgS = airMassFlowKgS / targetAfr;
  const maximumFuelMassFlowKgS = calculateMaximumFuelMassFlowKgS(engine);
  const fuelSystemFactor = requiredFuelMassFlowKgS > 0
    ? clamp(maximumFuelMassFlowKgS / requiredFuelMassFlowKgS, 0, 1)
    : 1;

  // Superchargers take their drive power from the crankshaft.
  const driveLossBar = turbo?.compressor === "roots" ? 0.9 * boostBar
    : turbo?.compressor === "centrifugal" ? 0.6 * boostBar : 0;
  const frictionMepBar = calculateFrictionMepBar(engine, rpm) + driveLossBar;
  const oilTemperaturePenalty = engine.condition.oilTemperatureC > 125
    ? clamp(1 - (engine.condition.oilTemperatureC - 125) * 0.0015, 0.8, 1)
    : 1;
  const healthFactor = 0.85 + 0.15 * engine.condition.health;
  const indicatedBMEPBar = engine.naturallyAspiratedBMEPBar
    * (volumetricEfficiency / Math.max(0.1, engine.peakVolumetricEfficiency))
    * (manifoldPressurePa / STANDARD_PRESSURE_PA)
    * ((ambientTemperatureC + 273.15) / chargeTemperatureK)
    * healthFactor
    * oilTemperaturePenalty;
  const mechanicallyLimited = indicatedBMEPBar > engine.maximumBMEPBar;
  const cappedBMEPBar = Math.min(indicatedBMEPBar, engine.maximumBMEPBar);
  const netBMEPBar = Math.max(0, cappedBMEPBar - frictionMepBar);
  const displacementM3ForTorque = displacementM3;
  const grossTorqueNm = netBMEPBar * 100_000 * displacementM3ForTorque / (4 * Math.PI);
  const limitingFactor = Math.min(headFlowFactor, fuelSystemFactor);
  // First-pass high-load ignition model. It approximates a useful timing target
  // from boost, compression and charge temperature; it is not a per-cylinder
  // knock sensor or a substitute for a measured ignition map.
  const ignitionAdvanceDeg = engine.ecu.highLoadIgnitionAdvanceDeg;
  const optimumAdvanceDeg = clamp(
    28
      - boostBar * 4.8
      - (engine.geometry.compressionRatio - 9) * 1.1
      - Math.max(0, chargeTemperatureC - 35) * 0.06,
    10,
    32,
  );
  const timingDeltaDeg = ignitionAdvanceDeg - optimumAdvanceDeg;
  const knockRisk = clamp(
    Math.max(0, timingDeltaDeg - 1.5) * 0.085
      + Math.max(0, chargeTemperatureC - 55) * 0.004
      + Math.max(0, engine.ecu.targetLambda - 0.90) * 0.18,
    0,
    1,
  );
  const ignitionEfficiency = clamp(
    1 - Math.max(0, -timingDeltaDeg) * 0.006 - Math.max(0, timingDeltaDeg) * 0.0035,
    0.80,
    1.02,
  );
  const knockDerate = 1 - knockRisk * 0.20;
  const leanMixtureDerate = 1 - Math.max(0, engine.ecu.targetLambda - 0.90) * 0.20;
  const torqueNm = grossTorqueNm * limitingFactor * ignitionEfficiency * knockDerate * leanMixtureDerate;
  const powerKw = torqueNm * (rpm * 2 * Math.PI / 60) / 1_000;

  let limitReason: EngineSimulationPoint["limitReason"] = null;
  if (mechanicallyLimited) limitReason = "mechanical";
  else if (fuelSystemFactor < 0.999) limitReason = "fuel-system";
  else if (headFlowFactor < 0.999) limitReason = "cylinder-head";
  else if (knockRisk >= 0.4) limitReason = "knock";

  return {
    rpm,
    torqueNm,
    powerKw,
    powerHp: powerKw / KILOWATTS_PER_MECHANICAL_HP,
    boostBar,
    intakeAirTemperatureC: chargeTemperatureC,
    volumetricEfficiency,
    airMassFlowKgS,
    fuelMassFlowKgS: Math.min(requiredFuelMassFlowKgS, maximumFuelMassFlowKgS),
    ignitionAdvanceDeg,
    ignitionEfficiency,
    knockRisk,
    targetLambda: engine.ecu.targetLambda,
    limitReason,
  };
}

export function createEngineDynoCurve(
  engine: EngineSpec,
  stepRpm = 250,
  ambientTemperatureC = 25,
  ambientPressurePa = STANDARD_PRESSURE_PA,
): EngineSimulationPoint[] {
  validateEngineSpec(engine);
  if (!Number.isFinite(stepRpm) || stepRpm <= 0) throw new Error("Dyno RPM step must be greater than zero.");

  const curve: EngineSimulationPoint[] = [];
  const effectiveRevLimit = Math.min(engine.geometry.redlineRpm, engine.ecu.revLimiterRpm);
  const startRpm = Math.ceil(engine.geometry.idleRpm / stepRpm) * stepRpm;
  for (let rpm = startRpm; rpm < effectiveRevLimit; rpm += stepRpm) {
    curve.push(calculateEnginePoint(engine, rpm, ambientTemperatureC, ambientPressurePa));
  }
  curve.push(calculateEnginePoint(engine, effectiveRevLimit, ambientTemperatureC, ambientPressurePa));
  return curve;
}
