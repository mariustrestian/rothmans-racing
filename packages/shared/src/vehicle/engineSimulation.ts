import type {
  EngineSimulationPoint,
  EngineSpec,
} from "./types.js";
import { assertEngineSpecOnce } from "./validation.js";
import { resolveEngineMechanicalLimits, type EngineMechanicalLimits } from "./engineMechanicalLimits.js";

const AIR_GAS_CONSTANT = 287.05;
const AIR_HEAT_CAPACITY_RATIO = 1.4;
const STANDARD_AIR_DENSITY_KG_M3 = 1.184;
const STANDARD_PRESSURE_PA = 101_325;
const FUEL_LOWER_HEATING_VALUE_J_KG = 43_000_000;
const KILOWATTS_PER_MECHANICAL_HP = 0.745699872;
const WATTS_PER_MECHANICAL_HP = 745.699872;
const FACTORY_CALIBRATION_STEP_RPM = 25;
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
  if (turbo.compressor === "roots") return hardwareAndEcuLimit;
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
  const curveWidth = clamp(0.43 + durationOffset * 0.0025, 0.3, 0.58)
    * (engine.volumetricEfficiencyWidthScale ?? 1);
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

/**
 * Fuel the hardware can deliver at this RPM. Injector dead time takes a growing
 * share of each four-stroke cycle (120000 / rpm ms); the pump, when rated,
 * caps what reaches the rail whatever the injectors could spray.
 */
export function calculateMaximumFuelMassFlowKgS(
  engine: EngineSpec,
  rpm: number,
): { massFlowKgS: number; limitedByPump: boolean } {
  const fuel = engine.fuelSystem;
  const deadShare = (fuel.injectorDeadTimeMs ?? 0) * rpm / 120_000;
  const ratedPressureKpa = fuel.injectorRatedPressureKpa ?? 300;
  const differentialPressureKpa = fuel.injectorDifferentialPressureKpa ?? ratedPressureKpa;
  // Orifice flow is approximately proportional to the square root of pressure drop.
  const pressureFlowFactor = Math.sqrt(differentialPressureKpa / ratedPressureKpa);
  const effectiveInjectorFlowCcMin = fuel.injectorFlowCcMin * pressureFlowFactor;
  const injectorKgS = fuel.injectorCount * effectiveInjectorFlowCcMin / 1_000
    * fuel.fuelDensityKgL / 60 * Math.max(0, fuel.maxDutyCycle - deadShare);
  const pumpKgS = fuel.pumpFlowLph === undefined
    ? Number.POSITIVE_INFINITY
    : fuel.pumpFlowLph / 3_600 * fuel.fuelDensityKgL;
  return { massFlowKgS: Math.min(injectorKgS, pumpKgS), limitedByPump: pumpKgS < injectorKgS };
}

const INTAKE_LOSS = 0.05;
const EXHAUST_LOSS = 0.06;

function restrictionFactor(flowKgS: number, capacityKgS: number | undefined, loss: number): number {
  if (capacityKgS === undefined || flowKgS <= capacityKgS) return 1;
  return 1 / (1 + loss * ((flowKgS / capacityKgS) ** 2 - 1));
}

/**
 * Approximate exhaust-energy availability for transient turbo spool.
 * Exhaust mass is estimated from air plus target-lambda fuel flow; the ratio
 * to the configured turbine flow capacity is used only as a response-rate
 * multiplier, not as a thermodynamic turbine-power calculation.
 */
export function calculateTurbineSpoolFactor(
  engine: EngineSpec,
  rpm: number,
  throttle: number,
  ambientTemperatureC = 25,
  ambientPressurePa = STANDARD_PRESSURE_PA,
  mechanicalLimits?: EngineMechanicalLimits,
): number {
  const turbo = engine.turbocharger;
  if (!turbo || (turbo.compressor ?? "turbo") !== "turbo"
    || turbo.turbineFlowCapacityKgS === undefined) return 1;
  const safeThrottle = clamp(throttle, 0, 1);
  if (safeThrottle <= 0) return 0;

  // Use the same constrained airflow/fuelling result as the dyno model. This
  // makes compressor choke, intake/exhaust restrictions, head flow and fuel
  // delivery limits reduce the exhaust flow available to accelerate the turbo.
  // The full-load point is scaled by pedal position as a first-order estimate;
  // it is not a turbine enthalpy or shaft-power calculation.
  const limits = mechanicalLimits ?? resolveEngineMechanicalLimits(engine);
  const point = calculateValidatedEnginePoint(
    engine, limits, rpm, ambientTemperatureC, ambientPressurePa,
  );
  const estimatedExhaustFlowKgS = (point.airMassFlowKgS + point.fuelMassFlowKgS) * safeThrottle;
  return clamp(estimatedExhaustFlowKgS / turbo.turbineFlowCapacityKgS, 0, 1);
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
function calculateUncalibratedEnginePoint(
  engine: EngineSpec,
  mechanicalLimits: EngineMechanicalLimits,
  requestedRpm: number,
  ambientTemperatureC = 25,
  ambientPressurePa = STANDARD_PRESSURE_PA,
  boostOverrideBar?: number,
): EngineSimulationPoint {
  if (!Number.isFinite(requestedRpm)) throw new Error("RPM must be finite.");
  if (boostOverrideBar !== undefined && (!Number.isFinite(boostOverrideBar) || boostOverrideBar < 0)) {
    throw new RangeError("Boost override must be a finite non-negative pressure.");
  }
  if (!Number.isFinite(ambientTemperatureC) || ambientTemperatureC <= -273.15) {
    throw new Error("Ambient temperature must be above absolute zero.");
  }
  if (!Number.isFinite(ambientPressurePa) || ambientPressurePa <= 0) {
    throw new Error("Ambient pressure must be greater than zero.");
  }

  const effectiveRevLimit = Math.min(mechanicalLimits.maximumRpm, engine.ecu.revLimiterRpm);
  const rpm = clamp(requestedRpm, engine.geometry.idleRpm, effectiveRevLimit);
  const mechanicallyRpmLimited = requestedRpm > mechanicalLimits.maximumRpm
    && mechanicalLimits.maximumRpm <= engine.ecu.revLimiterRpm;
  const turbo = engine.turbocharger;
  const requestedBoostBar = turbo
    ? boostOverrideBar === undefined
      ? calculateBoostBar(engine, rpm)
      : clamp(boostOverrideBar, 0, Math.min(turbo.maxBoostBar, engine.ecu.boostTargetBar))
    : 0;
  // First-order turbine limit: exhaust mass is approximated as intake air plus fuel.
  // This is not a turbine map or an exhaust-energy/shaft-power solver.
  const estimatedVe = calculateVolumetricEfficiency(engine, rpm);
  const ambientDensity = ambientPressurePa / (AIR_GAS_CONSTANT * (ambientTemperatureC + 273.15));
  const requestedPressureRatio = (ambientPressurePa + requestedBoostBar * 100_000) / ambientPressurePa;
  const estimatedAirFlowKgS = engine.geometry.displacementCc / 1_000_000
    * rpm / 120 * estimatedVe * ambientDensity * requestedPressureRatio;
  const estimatedAfr = engine.fuelSystem.stoichiometricAfr * engine.ecu.targetLambda;
  const estimatedExhaustFlowKgS = estimatedAirFlowKgS * (1 + 1 / estimatedAfr);
  const turbineFlowFactor = turbo?.turbineFlowCapacityKgS === undefined
    ? 1
    : restrictionFactor(estimatedExhaustFlowKgS, turbo.turbineFlowCapacityKgS, EXHAUST_LOSS);
  const boostBar = requestedBoostBar * turbineFlowFactor;
  const manifoldPressurePa = ambientPressurePa + boostBar * 100_000;
  const pressureRatio = manifoldPressurePa / ambientPressurePa;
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
  const unrestrictedAirKgS = intakeVolumeFlowM3S * volumetricEfficiency * intakeAirDensity;
  // Pressure loss grows with the square of flow once a side is past its capacity.
  const airPathFactor = restrictionFactor(unrestrictedAirKgS, engine.airPath?.intakeCapacityKgS, INTAKE_LOSS)
    * restrictionFactor(unrestrictedAirKgS, engine.airPath?.exhaustCapacityKgS, EXHAUST_LOSS);
  // Compressor maps use corrected inlet mass flow, interpolated between
  // pressure-ratio samples. Outside the mapped envelope, choke caps delivered
  // flow and surge reduces effective efficiency rather than inventing extra air.
  const correctedFlowScale = Math.sqrt((ambientTemperatureC + 273.15) / 288.15)
    / (ambientPressurePa / STANDARD_PRESSURE_PA);
  const requestedCorrectedFlowKgS = unrestrictedAirKgS * airPathFactor * correctedFlowScale;
  const map = turbo?.compressorMap;
  let mapSurgeFlowKgS: number | undefined;
  let mapChokeFlowKgS: number | undefined;
  let mapPeakEfficiency: number | undefined;
  if (map && map.points.length > 0) {
    const samples = map.points;
    let lower = samples[0]!;
    let upper = samples[samples.length - 1]!;
    for (let i = 1; i < samples.length; i += 1) {
      if (pressureRatio <= samples[i]!.pressureRatio) {
        lower = samples[i - 1]!;
        upper = samples[i]!;
        break;
      }
    }
    const span = upper.pressureRatio - lower.pressureRatio;
    const t = span > 0 ? clamp((pressureRatio - lower.pressureRatio) / span, 0, 1) : 0;
    const interpolate = (a: number, b: number) => a + (b - a) * t;
    mapSurgeFlowKgS = interpolate(lower.surgeCorrectedMassFlowKgS, upper.surgeCorrectedMassFlowKgS);
    mapChokeFlowKgS = interpolate(lower.chokeCorrectedMassFlowKgS, upper.chokeCorrectedMassFlowKgS);
    mapPeakEfficiency = interpolate(lower.peakEfficiency, upper.peakEfficiency);
  }
  const choke = turbo?.chokeMassFlowKgS;
  const effectiveChokeFlowKgS = Math.min(
    choke === undefined ? Number.POSITIVE_INFINITY : choke * correctedFlowScale,
    mapChokeFlowKgS ?? Number.POSITIVE_INFINITY,
  );
  const chokeFactor = Number.isFinite(effectiveChokeFlowKgS)
    ? Math.min(1, effectiveChokeFlowKgS / Math.max(1e-9, requestedCorrectedFlowKgS))
    : 1;
  const airMassFlowKgS = unrestrictedAirKgS * airPathFactor * chokeFactor;
  const correctedAirMassFlowKgS = airMassFlowKgS * correctedFlowScale;
  const compressorOperatingRegion = mapSurgeFlowKgS !== undefined
    && correctedAirMassFlowKgS < mapSurgeFlowKgS ? "surge"
    : effectiveChokeFlowKgS < requestedCorrectedFlowKgS ? "choke" : "normal";
  const surgeEfficiencyFactor = compressorOperatingRegion === "surge"
    ? clamp(correctedAirMassFlowKgS / Math.max(1e-9, mapSurgeFlowKgS!), 0.55, 1)
    : 1;
  const effectiveCompressorEfficiency = Math.max(0.35, Math.min(
    turbo?.compressorEfficiency ?? 1,
    mapPeakEfficiency ?? turbo?.compressorEfficiency ?? 1,
  ) * surgeEfficiencyFactor);

  // Isentropic ideal-gas compressor work, corrected by the active map efficiency.
  const compressorSpecificWorkJkg = AIR_GAS_CONSTANT * (ambientTemperatureC + 273.15)
    * (Math.pow(pressureRatio, (AIR_HEAT_CAPACITY_RATIO - 1) / AIR_HEAT_CAPACITY_RATIO) - 1)
    / effectiveCompressorEfficiency;
  const compressorPowerKw = airMassFlowKgS * compressorSpecificWorkJkg / 1_000;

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
  const { massFlowKgS: maximumFuelMassFlowKgS, limitedByPump } = calculateMaximumFuelMassFlowKgS(engine, rpm);
  const fuelSystemFactor = requiredFuelMassFlowKgS > 0
    ? clamp(maximumFuelMassFlowKgS / requiredFuelMassFlowKgS, 0, 1)
    : 1;

  // Exhaust sensible energy is estimated from a configurable fraction of fuel
  // chemical power. This is a deliberately lumped estimate, not an exhaust
  // temperature sensor or a calibrated turbine map.
  const fuelMassFlowKgS = Math.min(requiredFuelMassFlowKgS, maximumFuelMassFlowKgS);
  const exhaustMassFlowKgS = airMassFlowKgS + fuelMassFlowKgS;
  const exhaustEnergyFraction = 0.25;
  const exhaustHeatCapacityJKgK = 1_150;
  const turbineInletTemperatureK = ambientTemperatureC + 273.15
    + (fuelMassFlowKgS * FUEL_LOWER_HEATING_VALUE_J_KG * exhaustEnergyFraction)
      / Math.max(1e-6, exhaustMassFlowKgS * exhaustHeatCapacityJKgK);
  const hasExhaustDrivenTurbo = turbo !== undefined && (turbo.compressor ?? "turbo") === "turbo";
  const turbineExpansionRatio = turbo?.turbineExpansionRatio ?? 2;
  const turbineEfficiency = turbo?.turbineEfficiency ?? 0.65;
  const turbineSpecificWorkJKg = exhaustHeatCapacityJKgK * turbineInletTemperatureK
    * (1 - Math.pow(1 / turbineExpansionRatio, 0.248)) * turbineEfficiency;
  // A Roots/centrifugal supercharger has no exhaust turbine. Keep its exhaust
  // temperature diagnostic separate, but never expose fictitious turbine power.
  const turbinePowerKw = hasExhaustDrivenTurbo
    ? exhaustMassFlowKgS * turbineSpecificWorkJKg / 1_000
    : 0;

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
    * oilTemperaturePenalty
    * airPathFactor
    * chokeFactor;
  const mechanicallyLimited = indicatedBMEPBar > mechanicalLimits.maximumBMEPBar;
  const cappedBMEPBar = Math.min(indicatedBMEPBar, mechanicalLimits.maximumBMEPBar);
  const netBMEPBar = Math.max(0, cappedBMEPBar - frictionMepBar);
  const displacementM3ForTorque = displacementM3;
  const grossTorqueNm = netBMEPBar * 100_000 * displacementM3ForTorque / (4 * Math.PI);
  const limitingFactor = Math.min(headFlowFactor, fuelSystemFactor);
  // First-pass high-load ignition model. It approximates a useful timing target
  // from boost, compression and charge temperature; it is not a per-cylinder
  // knock sensor or a substitute for a measured ignition map.
  const ignitionAdvanceDeg = engine.ecu.highLoadIgnitionAdvanceDeg;
  const genericOptimumDeg = (boost: number): number => clamp(
    28
      - boost * 4.8
      - (engine.geometry.compressionRatio - 9) * 1.1
      - Math.max(0, chargeTemperatureC - 35) * 0.06,
    10,
    32,
  );
  // A factory map sits FACTORY_MARGIN_DEG short of the best timing for its boost.
  const factory = engine.factoryMap;
  const extraBoostBar = factory ? engine.ecu.boostTargetBar - factory.boostBar : 0;
  const optimumAdvanceDeg = factory
    ? factory.advanceDeg + FACTORY_MARGIN_DEG - extraBoostBar * 5
    : genericOptimumDeg(boostBar);
  const timingDeltaDeg = ignitionAdvanceDeg - optimumAdvanceDeg;
  // A diesel has no spark knock and is meant to run lean.
  const diesel = engine.fuelSystem.fuelDensityKgL > 0.8;
  const knockRisk = diesel ? 0 : clamp(
    Math.max(0, timingDeltaDeg - 1.5) * 0.085
      + Math.max(0, chargeTemperatureC - 55) * 0.004
      // A lean mixture is far more dangerous under boost than in an atmospheric engine.
      + Math.max(0, engine.ecu.targetLambda - 0.90) * (0.18 + boostBar * 1.2)
      // Boost beyond the factory figure needs extra fuel to keep the charge cool.
      + (factory && extraBoostBar > 0
        ? Math.max(0, engine.ecu.targetLambda - (factory.lambda - extraBoostBar * 0.08)) * 1.5 : 0),
    0,
    1,
  );
  const efficiencyAt = (deltaDeg: number): number =>
    1 - Math.max(0, -deltaDeg) * 0.006 - Math.max(0, deltaDeg) * 0.0035;
  // With a factory map the factory settings keep exactly their rated output, and
  // timing and mixture are scored against them.
  const ignitionEfficiency = factory
    ? clamp(efficiencyAt(factory.advanceDeg - genericOptimumDeg(factory.boostBar)), 0.80, 1)
      * clamp(timingFactor(timingDeltaDeg), 0.80, 1 + TIMING_GAIN)
      * (diesel ? 1 : mixtureFactor(engine.ecu.targetLambda, factory.lambda))
    : clamp(efficiencyAt(timingDeltaDeg), 0.80, 1.02);
  const knockDerate = 1 - knockRisk * 0.20;
  const leanMixtureDerate = diesel ? 1 : 1 - Math.max(0, engine.ecu.targetLambda - 0.90) * 0.20;
  const torqueNm = grossTorqueNm * limitingFactor * ignitionEfficiency * knockDerate * leanMixtureDerate;
  // Convert the component BMEP ceiling to an output-torque ceiling using the
  // same modeled friction and derates. This remains active after factory curve
  // calibration, which is an empirical correction rather than extra hardware.
  const mechanicalLimitTorqueNm = Math.max(
    0,
    mechanicalLimits.maximumBMEPBar - frictionMepBar,
  ) * 100_000 * displacementM3ForTorque / (4 * Math.PI)
    * limitingFactor * ignitionEfficiency * knockDerate * leanMixtureDerate;
  const powerKw = torqueNm * (rpm * 2 * Math.PI / 60) / 1_000;

  let limitReason: EngineSimulationPoint["limitReason"] = null;
  if (mechanicallyLimited || mechanicallyRpmLimited) limitReason = "mechanical";
  else if (fuelSystemFactor < 0.999) limitReason = limitedByPump ? "fuel-pump" : "fuel-system";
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
    compressorPowerKw,
    compressorOperatingRegion,
    turbineInletTemperatureC: turbineInletTemperatureK - 273.15,
    turbinePowerKw,
    fuelMassFlowKgS,
    ignitionAdvanceDeg,
    ignitionEfficiency,
    knockRisk,
    targetLambda: engine.ecu.targetLambda,
    limitReason,
    mechanicalLimitTorqueNm,
    ...(mechanicallyLimited && mechanicalLimits.limitingComponentIds.length > 0
      ? { mechanicalLimitComponentIds: mechanicalLimits.limitingComponentIds }
      : {}),
    ...(mechanicallyRpmLimited && mechanicalLimits.rpmLimitComponentIds.length > 0
      ? { mechanicalRpmLimitComponentIds: mechanicalLimits.rpmLimitComponentIds }
      : {}),
  };
}


/**
 * Fits a fixed, smooth RPM-dependent correction to the first-principles estimate.
 * Only the supplied factory peak power and torque are authoritative; intermediate
 * points remain a modelled curve, not claimed OEM dyno data. The coefficients are
 * stored on the stock engine, so parts and ECU changes still affect output.
 */
export function calibrateEngineOutput(
  engine: EngineSpec,
  rating: { peakPowerHp: number; peakTorqueNm: number },
): EngineSpec {
  assertEngineSpecOnce(engine);
  if (!Number.isFinite(rating.peakPowerHp) || rating.peakPowerHp <= 0
    || !Number.isFinite(rating.peakTorqueNm) || rating.peakTorqueNm <= 0) {
    throw new RangeError("Factory peak power and torque must be finite positive values.");
  }

  const referenceRpm = 1_000;
  const limits = resolveEngineMechanicalLimits(engine);
  const effectiveRevLimit = Math.min(limits.maximumRpm, engine.ecu.revLimiterRpm);
  const startRpm = Math.ceil(engine.geometry.idleRpm / FACTORY_CALIBRATION_STEP_RPM) * FACTORY_CALIBRATION_STEP_RPM;
  const points: Array<{ rpm: number; torqueNm: number; angularSpeed: number }> = [];
  for (let rpm = startRpm; rpm < effectiveRevLimit; rpm += FACTORY_CALIBRATION_STEP_RPM) {
    const point = calculateUncalibratedEnginePoint(engine, limits, rpm);
    if (point.torqueNm > 0) {
      points.push({ rpm: point.rpm, torqueNm: point.torqueNm, angularSpeed: point.rpm * 2 * Math.PI / 60 });
    }
  }
  const finalPoint = calculateUncalibratedEnginePoint(engine, limits, effectiveRevLimit);
  if (finalPoint.torqueNm > 0) {
    points.push({ rpm: finalPoint.rpm, torqueNm: finalPoint.torqueNm, angularSpeed: finalPoint.rpm * 2 * Math.PI / 60 });
  }
  if (points.length < 2) throw new Error(`Cannot calibrate engine ${engine.id}: insufficient positive dyno points.`);

  // P/T = angular speed at the two curve maxima. Fit the exponent so this ratio
  // matches the supplied rating, then fit one scale factor to the torque maximum.
  const targetAngularSpeed = rating.peakPowerHp * WATTS_PER_MECHANICAL_HP / rating.peakTorqueNm;
  const ratioForExponent = (exponent: number): number => {
    let peakTorque = 0;
    let peakPower = 0;
    for (const point of points) {
      const weight = Math.exp(exponent * Math.log(point.rpm / referenceRpm));
      const weightedTorque = point.torqueNm * weight;
      peakTorque = Math.max(peakTorque, weightedTorque);
      peakPower = Math.max(peakPower, weightedTorque * point.angularSpeed);
    }
    return peakPower / peakTorque;
  };

  let lower = -32;
  let upper = 32;
  const lowerRatio = ratioForExponent(lower);
  const upperRatio = ratioForExponent(upper);
  if (targetAngularSpeed < lowerRatio - 1e-6 || targetAngularSpeed > upperRatio + 1e-6) {
    throw new RangeError(
      `Factory rating for ${engine.id} implies an impossible peak-power/torque RPM ratio for its rev range.`,
    );
  }
  for (let iteration = 0; iteration < 72; iteration += 1) {
    const middle = (lower + upper) / 2;
    if (ratioForExponent(middle) < targetAngularSpeed) lower = middle;
    else upper = middle;
  }
  const rpmExponent = (lower + upper) / 2;
  let peakWeightedTorque = 0;
  let peakTorqueRpm = startRpm;
  for (const point of points) {
    const weight = Math.exp(rpmExponent * Math.log(point.rpm / referenceRpm));
    if (point.torqueNm * weight > peakWeightedTorque) {
      peakWeightedTorque = point.torqueNm * weight;
      peakTorqueRpm = point.rpm;
    }
  }
  const uncalibratedPeakTorqueNm = Math.max(...points.map((point) => point.torqueNm));
  const torqueScale = rating.peakTorqueNm / peakWeightedTorque;

  return {
    ...engine,
    factoryOutputCalibration: {
      ratedPeakPowerHp: rating.peakPowerHp,
      ratedPeakTorqueNm: rating.peakTorqueNm,
      torqueScale,
      rpmExponent,
      referenceRpm,
      peakTorqueRpm,
      uncalibratedPeakTorqueNm,
    },
  };
}

const FACTORY_MARGIN_DEG = 4;
const TIMING_GAIN = 0.03;
const MIXTURE_GAIN = 0.012;

/** 1 at the factory timing, FACTORY_MARGIN_DEG short of the best. */
function timingFactor(deltaDeg: number): number {
  if (deltaDeg > 0) return 1 + TIMING_GAIN - deltaDeg * 0.0035;
  if (deltaDeg >= -FACTORY_MARGIN_DEG) return 1 + TIMING_GAIN * (1 - (deltaDeg / FACTORY_MARGIN_DEG) ** 2);
  return 1 + (deltaDeg + FACTORY_MARGIN_DEG) * 0.006;
}

/** Best power is a little richer than the factory's economy-minded mixture. */
function mixtureFactor(lambda: number, factoryLambda: number): number {
  const fromBest = (lambda - (factoryLambda - 0.03)) / 0.03;
  return 1 + MIXTURE_GAIN * Math.max(0, 1 - fromBest ** 2);
}

/**
 * How hard a calibration is on the engine, 0 (safe) to 1, from the worst knock risk
 * on the full-load curve. A diesel has no spark knock.
 */
export function knockDamageSeverity(engine: EngineSpec): number {
  if (engine.fuelSystem.fuelDensityKgL > 0.8) return 0;
  const risk = Math.max(...createEngineDynoCurve(engine, 500).map((point) => point.knockRisk));
  return Math.min(1, Math.max(0, (risk - 0.25) / 0.5));
}

/** Returns one dyno point with the engine's fixed factory-output curve calibration applied. */
export function calculateEnginePoint(
  engine: EngineSpec,
  requestedRpm: number,
  ambientTemperatureC = 25,
  ambientPressurePa = STANDARD_PRESSURE_PA,
  boostOverrideBar?: number,
): EngineSimulationPoint {
  assertEngineSpecOnce(engine);
  return calculateValidatedEnginePoint(
    engine, resolveEngineMechanicalLimits(engine), requestedRpm,
    ambientTemperatureC, ambientPressurePa, boostOverrideBar,
  );
}

/**
 * calculateEnginePoint for hot loops: the caller has already validated the engine
 * and resolved its limits, and does not change the engine while reusing them.
 */
export function calculateValidatedEnginePoint(
  engine: EngineSpec,
  mechanicalLimits: EngineMechanicalLimits,
  requestedRpm: number,
  ambientTemperatureC = 25,
  ambientPressurePa = STANDARD_PRESSURE_PA,
  boostOverrideBar?: number,
): EngineSimulationPoint {
  const point = calculateUncalibratedEnginePoint(
    engine, mechanicalLimits, requestedRpm, ambientTemperatureC, ambientPressurePa, boostOverrideBar,
  );
  const calibration = engine.factoryOutputCalibration;
  if (!calibration) return point;

  const multiplier = calibration.torqueScale
    * Math.exp(calibration.rpmExponent * Math.log(point.rpm / calibration.referenceRpm));
  let torqueNm = point.torqueNm * multiplier;
  // The exponent alone would leave almost no torque at low rpm. Below the torque
  // peak, hold a floor that follows the engine's own curve. It stays under the
  // rated peak, so neither factory rating changes.
  if (point.rpm < calibration.peakTorqueRpm) {
    const floorShare = clamp(0.45 + (point.rpm - 1_000) * 0.0002, 0.45, 0.85);
    torqueNm = Math.max(torqueNm, calibration.ratedPeakTorqueNm * floorShare
      * Math.min(1, point.torqueNm / calibration.uncalibratedPeakTorqueNm));
  }

  // Factory curve calibration must not manufacture mechanical capacity.
  // Clamp its corrected result to the torque ceiling derived from component
  // BMEP ratings and preserve the hardware IDs in the diagnostic point.
  const calibrationExceededMechanicalLimit = torqueNm > point.mechanicalLimitTorqueNm + 1e-9;
  if (calibrationExceededMechanicalLimit) torqueNm = point.mechanicalLimitTorqueNm;

  const powerKw = torqueNm * (point.rpm * 2 * Math.PI / 60) / 1_000;
  return {
    ...point,
    torqueNm,
    powerKw,
    powerHp: powerKw / KILOWATTS_PER_MECHANICAL_HP,
    ...(calibrationExceededMechanicalLimit ? {
      limitReason: "mechanical" as const,
      ...(mechanicalLimits.limitingComponentIds.length > 0
        ? { mechanicalLimitComponentIds: mechanicalLimits.limitingComponentIds }
        : {}),
    } : {}),
  };
}

export function createEngineDynoCurve(
  engine: EngineSpec,
  stepRpm = 25,
  ambientTemperatureC = 25,
  ambientPressurePa = STANDARD_PRESSURE_PA,
): EngineSimulationPoint[] {
  assertEngineSpecOnce(engine);
  if (!Number.isFinite(stepRpm) || stepRpm <= 0) throw new Error("Dyno RPM step must be greater than zero.");

  const curve: EngineSimulationPoint[] = [];
  const limits = resolveEngineMechanicalLimits(engine);
  const effectiveRevLimit = Math.min(limits.maximumRpm, engine.ecu.revLimiterRpm);
  const startRpm = Math.ceil(engine.geometry.idleRpm / stepRpm) * stepRpm;
  for (let rpm = startRpm; rpm < effectiveRevLimit; rpm += stepRpm) {
    curve.push(calculateValidatedEnginePoint(engine, limits, rpm, ambientTemperatureC, ambientPressurePa));
  }
  curve.push(calculateValidatedEnginePoint(engine, limits, effectiveRevLimit, ambientTemperatureC, ambientPressurePa));
  return curve;
}
