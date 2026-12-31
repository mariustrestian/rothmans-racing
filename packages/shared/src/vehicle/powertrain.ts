/**
 * Transient powertrain layer: engine rotational inertia, slipping/locked clutch,
 * torque converter, rev limiter and shift interruption on top of the tyre/chassis
 * force balance from vehicleDynamics.
 *
 * Known limitations (engineering estimates, not measured data):
 * - engine, wheel and converter parameters are not calibrated against telemetry;
 * - wheelspin is one lumped slip speed for the driven axle with a constant
 *   kinetic grip factor, not a tyre slip-ratio curve; brake lock-up is not modelled;
 * - gearbox shaft inertia and differential behaviour are ignored; the optional energy-based turbo model is a lumped estimate, not a calibrated compressor/turbine speed-line map.
 */
import { calculateEngineFrictionTorqueNm, calculateTurbineSpoolFactor, calculateValidatedEnginePoint, createEngineDynoCurve } from "./engineSimulation.js";
import { getDrivenTireRadiusM } from "./transmissionSimulation.js";
import {
  createEngineThermalState, stepEngineThermal, thermalTorqueFactor, type EngineThermalState,
} from "./engineThermal.js";
import { assertVehicleSpecOnce } from "./validation.js";
import { resolveEngineMechanicalLimits, type EngineMechanicalLimits } from "./engineMechanicalLimits.js";
import type { EngineSpec, VehicleSpec } from "./types.js";
import {
  advanceTireTemperatures,
  calculateValidatedVehicleDynamics,
  createVehicleDynamicsRuntimeState,
  type RoadSurface,
  type VehicleDynamicsResult,
  type VehicleDynamicsRuntimeState,
} from "./vehicleDynamics.js";

const RPM_TO_RAD_S = Math.PI / 30;
const SUBSTEP_S = 1 / 240;
/** Share of the maximum shaft speed at which a turbo makes its full boost. */
const TURBO_DESIGN_SPEED_FRACTION = 0.85;
const DEFAULT_ENGINE_INERTIA_KG_M2 = 0.16;
/** Wheel, tyre and brake disc of one corner. */
const WHEEL_INERTIA_KG_M2 = 0.9;
/** Flywheel plus pressure plate: roughly 8 kg of steel. */
const CLUTCH_HEAT_CAPACITY_J_K = 4_000;
const CLUTCH_COOLING_PER_S = 0.02;
const CLUTCH_FADE_START_C = 250;
/** Sliding rubber grips a little less than rubber at the limit. */
const KINETIC_GRIP_FACTOR = 0.93;
/**
 * A tyre that is only just sliding still pulls well; one spinning wildly
 * smears and loses up to this much more, so too many revs on the line cost time.
 */
const DEEP_SPIN_GRIP_LOSS = 0.22;
const DEEP_SPIN_FROM_MPS = 2;
const DEEP_SPIN_FULL_MPS = 10;
/** Only the launch is punished: a rolling car keeps its pull through wheelspin. */
const DEEP_SPIN_ROAD_SPEED_MPS = 12;
const MAX_WHEEL_SLIP_MPS = 30;
const MANUAL_SHIFT_S = 0.15;
const AUTOMATIC_SHIFT_S = 0.25;
const CONVERTER_COUPLING_SPEED_RATIO = 0.85;
const CONVERTER_LOCKUP_SPEED_RATIO = 0.88;
/** How fast the lock-up clutch takes up converter slip; an instant grab jerked the revs down. */
const LOCKUP_TAKE_UP_RPM_PER_S = 1_200;

export interface PowertrainControls {
  /** A diesel burning its own oil: full power with no pedal and no rev limiter. */
  runaway?: boolean;
  /** 0..1 */
  throttle: number;
  /** 0..1 */
  brake: number;
  /** 0 = pedal fully pressed, 1 = fully released. Ignored by automatics. */
  clutchEngagement: number;
  /** Temporary lower rev limit used by launch control. */
  launchRpmLimit?: number;
  /** Opens the nitrous bottle, if one is fitted. */
  nitrous?: boolean;
}

export interface PowertrainEnvironment {
  roadSurface: RoadSurface;
  ambientTemperatureC: number;
  /** Local ambient absolute pressure; defaults to standard sea-level pressure. */
  ambientPressurePa?: number;
}

export interface PowertrainState {
  /** Launch control keeps holding these revs until the clutch has caught up with them. */
  launchHoldRpm?: number;
  dynamics: VehicleDynamicsRuntimeState;
  engineRpm: number;
  gearIndex: number;
  shiftRemainingS: number;
  clutchLocked: boolean;
  /** Net crankshaft torque; negative during engine braking. */
  engineTorqueNm: number;
  wheelForceN: number;
  accelerationG: number;
  wheelSpinRisk: number;
  /** Actual manifold boost after the induction system's transient response, in bar gauge. */
  inductionBoostBar: number;
  /** Turbocharger rotor speed; zero for legacy or mechanically driven induction. */
  turboShaftSpeedRpm: number;
  /** 0 = wastegate closed, 1 = fully bypassing the turbine. */
  wastegateOpening: number;
  /** Latched until rotor speed falls below 90% of its configured limit. */
  turboOverspeed: boolean;
  clutchEngagement: number;
  /** Driven tyre surface speed minus road speed; above zero while the tyres spin. */
  wheelSlipMps: number;
  nitrousRemainingS: number;
  nitrousActive: boolean;
  /** Coolant and oil temperatures and oil pressure during this run; never persisted. */
  thermal: EngineThermalState;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function createPowertrainState(vehicle: VehicleSpec, ambientTemperatureC = 20): PowertrainState {
  return {
    dynamics: createVehicleDynamicsRuntimeState(vehicle, ambientTemperatureC),
    engineRpm: vehicle.engine.geometry.idleRpm,
    gearIndex: 0,
    shiftRemainingS: 0,
    clutchLocked: false,
    engineTorqueNm: 0,
    wheelForceN: 0,
    accelerationG: 0,
    wheelSpinRisk: 0,
    inductionBoostBar: 0,
    turboShaftSpeedRpm: 0,
    wastegateOpening: 0,
    turboOverspeed: false,
    clutchEngagement: 0,
    wheelSlipMps: 0,
    nitrousRemainingS: vehicle.nitrous?.durationS ?? 0,
    nitrousActive: false,
    thermal: createEngineThermalState(vehicle.engine),
  };
}

/**
 * Crankshaft-referred equivalent engine inertia.
 *
 * Detailed mode is deliberately all-or-nothing: it replaces the legacy
 * aggregate rather than adding to it, preventing crankshaft double-counting.
 * Reciprocating inertia is the cycle-averaged slider-crank kinetic-energy
 * equivalent; rod big-end mass is treated as rotating at crank radius.
 */
export function getEngineRotationalInertiaKgM2(engine: EngineSpec): number {
  const internals = engine.internals;
  const complete = internals
    && internals.crankshaft.rotationalInertiaKgM2
    && engine.flywheelAndAccessoriesInertiaKgM2
    && internals.pistons.every((piston) => piston.massKg)
    && internals.connectingRods.every((rod) =>
      rod.rotatingMassKg && rod.reciprocatingMassKg && rod.centerToCenterLengthMm);
  if (!complete) return engine.rotationalInertiaKgM2 ?? DEFAULT_ENGINE_INERTIA_KG_M2;

  const crankRadiusM = (internals.crankshaft.strokeMm?.value
    ?? engine.geometry.strokeMm) / 2_000;
  const total = internals.crankshaft.rotationalInertiaKgM2!.value
    + engine.flywheelAndAccessoriesInertiaKgM2!.value;
  const sampleCount = 128;
  let componentInertia = total;
  for (let index = 0; index < internals.pistons.length; index += 1) {
    const piston = internals.pistons[index]!;
    const rod = internals.connectingRods[index]!;
    const rodLengthM = rod.centerToCenterLengthMm!.value / 1_000;
    let reciprocatingVelocityFactor = 0;
    for (let sample = 0; sample < sampleCount; sample += 1) {
      const theta = 2 * Math.PI * (sample + 0.5) / sampleCount;
      const sine = Math.sin(theta);
      const cosine = Math.cos(theta);
      const root = Math.sqrt(rodLengthM ** 2 - crankRadiusM ** 2 * sine ** 2);
      const dxDTheta = crankRadiusM * sine
        + crankRadiusM ** 2 * sine * cosine / root;
      reciprocatingVelocityFactor += dxDTheta ** 2 / sampleCount;
    }
    componentInertia += rod.rotatingMassKg!.value * crankRadiusM ** 2;
    componentInertia += (piston.massKg!.value + rod.reciprocatingMassKg!.value)
      * reciprocatingVelocityFactor;
  }
  return componentInertia;
}

export function getRevLimitRpm(vehicle: VehicleSpec): number {
  return Math.min(resolveEngineMechanicalLimits(vehicle.engine).maximumRpm, vehicle.engine.ecu.revLimiterRpm);
}

/** Engine speed implied by road speed in a given gear. */
export function getRoadRpm(vehicle: VehicleSpec, gearIndex: number, speedMps: number): number {
  const ratio = vehicle.transmission.gearRatios[gearIndex]! * vehicle.transmission.finalDriveRatio;
  return speedMps / getDrivenTireRadiusM(vehicle) * ratio / RPM_TO_RAD_S;
}

/** A simple upshift point slightly past peak power, kept below the limiter. */
export function recommendedUpshiftRpm(vehicle: VehicleSpec): number {
  const peak = createEngineDynoCurve(vehicle.engine, 100)
    .reduce((best, point) => (point.powerKw > best.powerKw ? point : best));
  return Math.min(peak.rpm * 1.12, getRevLimitRpm(vehicle) * 0.96);
}

/** Returns false when the gear does not exist or a downshift would over-rev. */
export function requestShift(vehicle: VehicleSpec, state: PowertrainState, direction: 1 | -1): boolean {
  const next = state.gearIndex + direction;
  if (next < 0 || next >= vehicle.transmission.gearRatios.length) return false;
  if (getRoadRpm(vehicle, next, state.dynamics.speedMps) > getRevLimitRpm(vehicle) * 1.02) return false;
  state.gearIndex = next;
  state.shiftRemainingS = (vehicle.transmissionType === "automatic" ? AUTOMATIC_SHIFT_S : MANUAL_SHIFT_S)
    * (vehicle.transmission.shiftTimeMultiplier ?? 1);
  state.clutchLocked = false;
  return true;
}

export function updateAutomaticShifting(vehicle: VehicleSpec, state: PowertrainState, upshiftRpm: number): void {
  if (state.shiftRemainingS > 0) return;
  const roadRpm = getRoadRpm(vehicle, state.gearIndex, state.dynamics.speedMps);
  // The road-speed guard stops a converter flare from causing an early upshift.
  if (state.engineRpm >= upshiftRpm && roadRpm >= upshiftRpm * 0.85) requestShift(vehicle, state, 1);
  // With widely spaced gears the lower one may be due for an upshift straight away;
  // going down then would hunt between the two for the rest of the run.
  else if (roadRpm < getRevLimitRpm(vehicle) * 0.28 && state.dynamics.speedMps > 4 && state.gearIndex > 0
    && getRoadRpm(vehicle, state.gearIndex - 1, state.dynamics.speedMps) < upshiftRpm * 0.8) {
    requestShift(vehicle, state, -1);
  }
}

export function stepPowertrain(
  vehicle: VehicleSpec,
  state: PowertrainState,
  controls: PowertrainControls,
  environment: PowertrainEnvironment,
  dtSeconds: number,
): void {
  if (!Number.isFinite(dtSeconds) || dtSeconds <= 0 || dtSeconds > 0.25) {
    throw new RangeError("Powertrain timestep must be greater than zero and no more than 0.25 seconds.");
  }
  for (const value of [controls.throttle, controls.brake, controls.clutchEngagement]) {
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      throw new RangeError("Pedal inputs must be between 0 and 1.");
    }
  }
  const steps = Math.ceil(dtSeconds / SUBSTEP_S - 1e-9);
  const dt = dtSeconds / steps;
  for (let i = 0; i < steps; i += 1) substep(vehicle, state, controls, environment, dt);
}

const TORQUE_STEP_RPM = 25;
/**
 * A run uses one vehicle that does not change under it, so it is validated once
 * and its limits, inertia and full-load curve (per RPM step) are reused.
 */
const runCaches = new WeakMap<PowertrainState, {
  vehicle: VehicleSpec;
  limits: EngineMechanicalLimits;
  revLimitRpm: number;
  inertiaKgM2: number;
  points: number[];
  boostedPoints: Map<number, number[]>;
}>();

function runCache(state: PowertrainState, vehicle: VehicleSpec) {
  let cache = runCaches.get(state);
  if (cache?.vehicle !== vehicle) {
    assertVehicleSpecOnce(vehicle);
    runCaches.set(state, cache = {
      vehicle,
      limits: resolveEngineMechanicalLimits(vehicle.engine),
      revLimitRpm: getRevLimitRpm(vehicle),
      inertiaKgM2: getEngineRotationalInertiaKgM2(vehicle.engine),
      points: [],
      boostedPoints: new Map(),
    });
  }
  return cache;
}

function fullLoadTorqueNm(
  state: PowertrainState,
  vehicle: VehicleSpec,
  rpm: number,
  boostOverrideBar?: number,
): number {
  const table = runCache(state, vehicle);
  const { engine } = vehicle;
  const position = Math.max(0, rpm) / TORQUE_STEP_RPM;
  const index = Math.floor(position);
  const boostBucket = engine.turbocharger && boostOverrideBar !== undefined
    ? Math.round(boostOverrideBar * 20) / 20
    : null;
  const points = boostBucket === null
    ? table.points
    : table.boostedPoints.get(boostBucket) ?? (() => {
      const created: number[] = [];
      table.boostedPoints.set(boostBucket, created);
      return created;
    })();
  const at = (i: number): number => points[i] ??= calculateValidatedEnginePoint(
    engine, table.limits, i * TORQUE_STEP_RPM, 25, 101_325, boostBucket ?? undefined,
  ).torqueNm;
  const from = at(index);
  return from + (at(index + 1) - from) * (position - index);
}

function substep(
  vehicle: VehicleSpec,
  state: PowertrainState,
  controls: PowertrainControls,
  environment: PowertrainEnvironment,
  dt: number,
): void {
  const { engine, transmission } = vehicle;
  const idleRpm = engine.geometry.idleRpm;
  const cache = runCache(state, vehicle);
  if (controls.launchRpmLimit !== undefined) state.launchHoldRpm = controls.launchRpmLimit;
  else if (state.launchHoldRpm !== undefined && (state.gearIndex > 0 || controls.throttle < 0.5
    || getRoadRpm(vehicle, state.gearIndex, state.dynamics.speedMps) >= state.launchHoldRpm * 0.95)) {
    state.launchHoldRpm = undefined;
  }
  const revLimit = Math.min(cache.revLimitRpm, state.launchHoldRpm ?? Number.POSITIVE_INFINITY);
  const shifting = state.shiftRemainingS > 0;

  const torqueScale = vehicle.torqueScale ?? 1;
  const heatFactor = thermalTorqueFactor(engine, state.thermal);
  const frictionTorque = calculateEngineFrictionTorqueNm(engine, state.engineRpm);
  const usesExhaustDrivenTurbo = Boolean(engine.turbocharger)
    && (engine.turbocharger!.compressor ?? "turbo") === "turbo";
  const initialFullTorque = fullLoadTorqueNm(
    state, vehicle, state.engineRpm, usesExhaustDrivenTurbo ? state.inductionBoostBar : undefined,
  ) * torqueScale * heatFactor;
  const idleCombustionRange = initialFullTorque + frictionTorque;
  const idleThrottle = idleCombustionRange > 0
    ? clamp(frictionTorque / idleCombustionRange + (idleRpm - state.engineRpm) / 300, 0, 1)
    : 1;
  let throttle = controls.runaway ? 1
    : state.engineRpm >= revLimit ? 0 : Math.max(shifting ? 0 : controls.throttle, idleThrottle);
  // Launch control holds the revs steadily; a plain cut made them hop, and the start
  // then depended on where in the hop the clutch was released.
  if (state.launchHoldRpm !== undefined && idleCombustionRange > 0) {
    const holding = frictionTorque / idleCombustionRange + (revLimit - state.engineRpm) / 150;
    throttle = Math.min(throttle, clamp(holding, 0, 1));
  }

  if (engine.turbocharger) {
    const turbo = engine.turbocharger;
    const steadyStateBoost = calculateValidatedEnginePoint(
      engine, cache.limits, state.engineRpm, environment.ambientTemperatureC,
      environment.ambientPressurePa ?? 101_325,
    ).boostBar;
    const targetBoost = steadyStateBoost * throttle;
    const wastegateEnabled = usesExhaustDrivenTurbo && turbo.wastegateResponseTimeS !== undefined;
    const maximumShaftRpm = turbo.maximumShaftSpeedRpm ?? 150_000;
    const shaftFraction = turbo.shaftInertiaKgM2 !== undefined
      ? state.turboShaftSpeedRpm / maximumShaftRpm
      : 0;
    const overspeedDemand = turbo.shaftInertiaKgM2 !== undefined
      && (state.turboOverspeed || shaftFraction >= 0.98);
    const boostErrorOpening = clamp(
      (state.inductionBoostBar - engine.ecu.boostTargetBar)
        / (turbo.wastegateControlBandBar ?? 0.15),
      0,
      1,
    );
    // The turbine can deliver more than the compressor needs, so the gate also holds the
    // rotor at its design speed. Without this every full-throttle run ends in overspeed.
    const speedErrorOpening = clamp((shaftFraction - TURBO_DESIGN_SPEED_FRACTION) / 0.05, 0, 1);
    const desiredWastegateOpening = wastegateEnabled
      ? Math.max(boostErrorOpening, speedErrorOpening, overspeedDemand ? 1 : 0)
      : 0;
    if (wastegateEnabled) {
      const gateResponse = 1 - Math.exp(-dt / turbo.wastegateResponseTimeS!);
      state.wastegateOpening += (desiredWastegateOpening - state.wastegateOpening) * gateResponse;
    } else {
      state.wastegateOpening = 0;
    }

    if (usesExhaustDrivenTurbo) {
      const decayTime = turbo.boostDecayTimeS ?? 0.20;
      if (turbo.shaftInertiaKgM2 !== undefined) {
        const point = calculateValidatedEnginePoint(
          engine, cache.limits, state.engineRpm, environment.ambientTemperatureC,
          environment.ambientPressurePa ?? 101_325, state.inductionBoostBar,
        );
        const shaftOmega = state.turboShaftSpeedRpm * RPM_TO_RAD_S;
        const minimumOmega = 1_000 * RPM_TO_RAD_S;
        const turbinePowerW = point.turbinePowerKw * 1_000 * (1 - state.wastegateOpening);
        const netShaftPowerW = turbinePowerW - point.compressorPowerKw * 1_000;
        const angularAcceleration = netShaftPowerW
          / (turbo.shaftInertiaKgM2 * Math.max(minimumOmega, shaftOmega));
        const unconstrainedOmega = shaftOmega + angularAcceleration * dt;
        const maximumOmega = maximumShaftRpm * RPM_TO_RAD_S;
        state.turboOverspeed = state.turboOverspeed
          ? unconstrainedOmega > maximumOmega * 0.90
          : unconstrainedOmega > maximumOmega;
        const nextOmega = clamp(unconstrainedOmega, 0, maximumOmega);
        state.turboShaftSpeedRpm = nextOmega / RPM_TO_RAD_S;
        const rotorSpeedFraction = Math.min(1,
          state.turboShaftSpeedRpm / (maximumShaftRpm * TURBO_DESIGN_SPEED_FRACTION));
        const rotorLimitedBoost = targetBoost * rotorSpeedFraction * rotorSpeedFraction;
        const response = 1 - Math.exp(-dt / decayTime);
        state.inductionBoostBar += (rotorLimitedBoost - state.inductionBoostBar) * response;
      } else {
        const riseTime = turbo.boostRiseTimeS ?? 0.45;
        const controlledTargetBoost = targetBoost * (1 - state.wastegateOpening);
        const buildingBoost = controlledTargetBoost >= state.inductionBoostBar;
        const turbineDrive = buildingBoost
          ? calculateTurbineSpoolFactor(
            engine, state.engineRpm, throttle, environment.ambientTemperatureC,
            environment.ambientPressurePa ?? 101_325, cache.limits,
          )
          : 1;
        const responseTime = buildingBoost
          ? riseTime / Math.max(0.05, turbineDrive)
          : decayTime;
        const response = 1 - Math.exp(-dt / responseTime);
        state.inductionBoostBar += (controlledTargetBoost - state.inductionBoostBar) * response;
      }
    } else {
      // Roots and centrifugal superchargers are mechanically driven, not exhaust-spooled.
      state.inductionBoostBar = targetBoost;
    }
    // With active wastegate control, ECU boost is a regulated setpoint rather than
    // an artificial hard clamp. Legacy configurations retain the original ceiling.
    const boostCeiling = wastegateEnabled
      ? turbo.maxBoostBar
      : Math.min(turbo.maxBoostBar, engine.ecu.boostTargetBar);
    state.inductionBoostBar = clamp(state.inductionBoostBar, 0, boostCeiling);
  } else {
    state.inductionBoostBar = 0;
    state.turboShaftSpeedRpm = 0;
    state.wastegateOpening = 0;
    state.turboOverspeed = false;
  }

  const fullTorque = fullLoadTorqueNm(
    state, vehicle, state.engineRpm, usesExhaustDrivenTurbo ? state.inductionBoostBar : undefined,
  ) * torqueScale * heatFactor;
  const combustionRange = fullTorque + frictionTorque;

  // The bottle only opens at full throttle above 2000 RPM, and never on the limiter.
  const spraying = Boolean(controls.nitrous) && Boolean(vehicle.nitrous) && state.nitrousRemainingS > 0
    && !shifting && controls.throttle > 0.9 && state.engineRpm > 2_000 && state.engineRpm < revLimit;
  const nitrousTorque = spraying ? vehicle.nitrous!.powerKw * torqueScale * 1_000 / (state.engineRpm * RPM_TO_RAD_S) : 0;
  const engineTorque = throttle * combustionRange - frictionTorque + nitrousTorque;

  const radius = getDrivenTireRadiusM(vehicle);
  const ratio = transmission.gearRatios[state.gearIndex]! * transmission.finalDriveRatio;
  const efficiency = transmission.drivetrainEfficiency * (0.75 + 0.25 * transmission.transmissionHealth);
  const inertia = cache.inertiaKgM2;
  const speed = state.dynamics.speedMps;
  const slipSpeed = state.wheelSlipMps;
  const clutchSpeed = (speed + slipSpeed) / radius * ratio;
  const engineSpeed = state.engineRpm * RPM_TO_RAD_S;
  const lockableSpeed = idleRpm * 0.9 * RPM_TO_RAD_S;

  const balance = (wheelForceN: number): VehicleDynamicsResult => calculateValidatedVehicleDynamics(vehicle, {
    engineRpm: state.engineRpm,
    engineTorqueNm: 0,
    gearIndex: null,
    clutchEngagement: 0,
    vehicleSpeedKph: speed * 3.6,
    throttle: 0,
    brakePedal: controls.brake,
    roadSurface: environment.roadSurface,
    ambientTemperatureC: environment.ambientTemperatureC,
    frontTireTemperatureC: state.dynamics.frontTireTemperatureC,
    rearTireTemperatureC: state.dynamics.rearTireTemperatureC,
    wheelForceN,
  });
  const forceFromTorque = (torqueNm: number): number =>
    torqueNm * ratio * (torqueNm >= 0 ? efficiency : 1 / efficiency) / radius;
  const translatingMass = (mass: number): number => mass + 4 * WHEEL_INERTIA_KG_M2 / radius ** 2;
  const accelerationOf = (forces: VehicleDynamicsResult): number =>
    forces.netLongitudinalForceN / translatingMass(forces.totalOperatingMassKg);

  const automatic = vehicle.transmissionType === "automatic";
  const converter = automatic ? transmission.torqueConverter : undefined;
  const speedRatio = engineSpeed > 0 ? clutchSpeed / engineSpeed : 0;
  const lockup = state.gearIndex >= 1 && speedRatio >= CONVERTER_LOCKUP_SPEED_RATIO;

  let pedal = automatic ? 1 : controls.clutchEngagement;
  let capacity = transmission.clutchTorqueCapacityNm * Math.max(1, torqueScale) * transmission.clutchHealth
    * pedal * pedal * (3 - 2 * pedal);
  // Anti-stall: the clutch gives way as the engine is dragged below idle.
  // An automated clutch launching at full throttle holds off until the revs are up,
  // otherwise it loads the engine at idle and the car bogs down.
  const launching = automatic && !converter && !state.clutchLocked && state.gearIndex === 0 && controls.throttle > 0.9;
  const biteRpm = launching ? Math.max(idleRpm, (engine.ecu.launchControlRpm ?? idleRpm) / 1.3) : idleRpm;
  capacity *= clamp((state.engineRpm - biteRpm * 0.9) / (biteRpm * 0.4), 0, 1);
  capacity *= clamp(1 - (state.dynamics.clutchTemperatureC - CLUTCH_FADE_START_C) / 300, 0.5, 1);
  // The lock-up clutch slips for a moment while it takes up, like a real one.
  if (converter && lockup && !state.clutchLocked) {
    capacity = Math.min(capacity,
      Math.max(0, engineTorque) + inertia * LOCKUP_TAKE_UP_RPM_PER_S * RPM_TO_RAD_S);
  }
  if (shifting) { capacity = 0; pedal = 0; }

  let nextEngineSpeed = engineSpeed;
  let forces: VehicleDynamicsResult;
  let slipPowerW = 0;
  let locked = false;

  // Brakes hold the driven wheels too while the car is standing on them.
  const wheelsHeld = controls.brake > 0.5 && speed < 0.5;
  const drivenWheelMass = (vehicle.drivetrain === "awd" ? 4 : 2) * WHEEL_INERTIA_KG_M2 / radius ** 2;
  let nextSlip = 0;
  /**
   * Applies a requested tyre force. Beyond the grip limit the tyres spin: the car
   * only receives kinetic grip and the surplus speeds up the wheels.
   */
  const drive = (requestedN: number, rotatingMass: number): { forces: VehicleDynamicsResult; spinning: boolean } => {
    const gripped = balance(requestedN);
    if (wheelsHeld || (slipSpeed <= 0 && !(requestedN > gripped.drivenAxleGripLimitN + 1))) {
      return { forces: gripped, spinning: false };
    }
    const depth = clamp((slipSpeed - DEEP_SPIN_FROM_MPS) / (DEEP_SPIN_FULL_MPS - DEEP_SPIN_FROM_MPS), 0, 1)
      * clamp(1 - speed / DEEP_SPIN_ROAD_SPEED_MPS, 0, 1);
    const kineticN = (KINETIC_GRIP_FACTOR - DEEP_SPIN_GRIP_LOSS * depth) * gripped.drivenAxleGripLimitN;
    const sliding = balance(kineticN);
    const wheelAcceleration = (requestedN - kineticN) / rotatingMass;
    const slip = slipSpeed + (wheelAcceleration - accelerationOf(sliding)) * dt;
    if (slip <= 0) return { forces: gripped, spinning: false };
    nextSlip = Math.min(MAX_WHEEL_SLIP_MPS, slip);
    return { forces: sliding, spinning: true };
  };

  if (converter && !shifting && !lockup) {
    const stallSpeed = 2_000 * RPM_TO_RAD_S;
    const capacityFactor = converter.pumpTorqueAt2000RpmNm / stallSpeed ** 2;
    const pumpTorque = speedRatio <= 1
      ? capacityFactor * clamp(1 - speedRatio ** 4, 0, 1) * engineSpeed ** 2
      : -capacityFactor * clamp((speedRatio - 1) * 4, 0, 1) * engineSpeed ** 2;
    const multiplication = pumpTorque > 0 && speedRatio < CONVERTER_COUPLING_SPEED_RATIO
      ? converter.stallTorqueRatio - (converter.stallTorqueRatio - 1) * speedRatio / CONVERTER_COUPLING_SPEED_RATIO
      : 1;
    forces = drive(forceFromTorque(pumpTorque * multiplication), drivenWheelMass).forces;
    nextEngineSpeed += (engineTorque - pumpTorque) / inertia * dt;
    // A driving turbine cannot outrun its pump. Without this cap one step of
    // wheelspin overshoots, the converter torque reverses and the car sticks.
    if (pumpTorque > 0) {
      nextSlip = Math.min(nextSlip, Math.max(0, nextEngineSpeed * radius / ratio - speed));
    }
  } else {
    // Solve the rigidly coupled case: the engine inertia is geared up to the road.
    const solveLocked = (): { clutchTorque: number; forces: VehicleDynamicsResult } => {
      const probe = balance(forceFromTorque(engineTorque));
      const resistance = probe.appliedDriveForceN - probe.netLongitudinalForceN;
      const factor = engineTorque >= 0 ? efficiency : 1 / efficiency;
      const lockedAcceleration = (forceFromTorque(engineTorque) - resistance)
        / (translatingMass(probe.totalOperatingMassKg) + inertia * ratio ** 2 * factor / radius ** 2);
      const clutchTorque = engineTorque - inertia * lockedAcceleration * ratio / radius;
      return { clutchTorque, forces: balance(forceFromTorque(clutchTorque)) };
    };
    const coupled = slipSpeed <= 0 && capacity > 0 && state.clutchLocked && clutchSpeed >= lockableSpeed
      ? solveLocked()
      : null;

    // Spinning wheels with the clutch home: engine and wheels turn as one mass.
    const engineMass = inertia * ratio ** 2 / radius ** 2;
    const spun = state.clutchLocked && capacity > 0 && (slipSpeed > 0 || coupled?.forces.tractionLimited)
      && Math.abs(engineTorque) <= capacity && clutchSpeed >= lockableSpeed
      ? drive(forceFromTorque(engineTorque), drivenWheelMass + engineMass)
      : null;

    if (spun?.spinning) {
      locked = true;
      forces = spun.forces;
      nextEngineSpeed = Math.max(0, speed + accelerationOf(forces) * dt + nextSlip) / radius * ratio;
    } else {
      // Wheels that have just regripped rejoin the engine as one mass again.
      const joined = coupled ?? (spun ? solveLocked() : null);
      if (joined && Math.abs(joined.clutchTorque) <= capacity) {
        locked = true;
        forces = joined.forces;
        nextEngineSpeed = Math.max(0, speed + accelerationOf(forces) * dt) / radius * ratio;
      } else {
        const slip = engineSpeed - clutchSpeed;
        // A slipping clutch passes its capacity, but never more than it takes to
        // bring both sides to the same speed within this step.
        let clutchTorque = capacity * (slip >= 0 ? 1 : -1);
        if (slipSpeed <= 0 && capacity > 0) {
          const sync = solveLocked();
          const response = 1 / inertia + ratio ** 2 / (radius ** 2 * translatingMass(sync.forces.totalOperatingMassKg));
          clutchTorque = clamp(sync.clutchTorque + slip / dt / response, -capacity, capacity);
        }
        forces = drive(forceFromTorque(clutchTorque), drivenWheelMass).forces;
        nextEngineSpeed += (engineTorque - clutchTorque) / inertia * dt;
        slipPowerW = Math.abs(clutchTorque * slip);
        const nextClutchSpeed = Math.max(0, speed + accelerationOf(forces) * dt + nextSlip) / radius * ratio;
        if (capacity > 0 && nextClutchSpeed >= lockableSpeed
          && (nextEngineSpeed - nextClutchSpeed) * slip <= 0) {
          locked = true;
          nextEngineSpeed = nextClutchSpeed;
        }
      }
    }
  }

  const acceleration = accelerationOf(forces);
  const nextSpeed = Math.max(0, speed + acceleration * dt);
  const clutchTemperatureC = state.dynamics.clutchTemperatureC
    + (slipPowerW / CLUTCH_HEAT_CAPACITY_J_K
      - (state.dynamics.clutchTemperatureC - environment.ambientTemperatureC) * CLUTCH_COOLING_PER_S) * dt;
  const spinRisk = Math.max(forces.wheelSpinRisk, clamp(nextSlip / 6, 0, 1));
  const tyres = advanceTireTemperatures(
    vehicle,
    state.dynamics,
    Math.max(0, engineTorque) * engineSpeed / 1_000,
    spinRisk,
    environment.ambientTemperatureC,
    dt,
  );

  state.dynamics = {
    speedMps: nextSpeed,
    distanceM: state.dynamics.distanceM + (speed + nextSpeed) / 2 * dt,
    elapsedTimeS: state.dynamics.elapsedTimeS + dt,
    ...tyres,
    clutchTemperatureC,
  };
  const upperEngineRpm = cache.limits.rpmLimitComponentIds.length > 0
    ? cache.limits.maximumRpm
    : cache.revLimitRpm * 1.08;
  state.engineRpm = clamp(nextEngineSpeed / RPM_TO_RAD_S, idleRpm * 0.6, upperEngineRpm);
  state.clutchLocked = locked;
  state.shiftRemainingS = Math.max(0, state.shiftRemainingS - dt);
  state.engineTorqueNm = engineTorque;
  state.thermal = stepEngineThermal(engine, state.thermal, {
    shaftPowerKw: (Math.max(0, engineTorque) + frictionTorque * 0.5) * state.engineRpm * RPM_TO_RAD_S / 1_000,
    rpm: state.engineRpm,
    speedMps: nextSpeed,
    ambientTemperatureC: environment.ambientTemperatureC,
    dtSeconds: dt,
  });
  state.wheelForceN = forces.appliedDriveForceN;
  state.accelerationG = (nextSpeed - speed) / dt / 9.80665;
  state.wheelSpinRisk = spinRisk;
  state.wheelSlipMps = nextSlip;
  state.nitrousActive = spraying;
  if (spraying) state.nitrousRemainingS = Math.max(0, state.nitrousRemainingS - dt);
  state.clutchEngagement = pedal;
}
