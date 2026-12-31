import type { DrivelineInput, DrivelineState } from "./transmissionSimulation.js";
import { calculateValidatedDrivelineState } from "./transmissionSimulation.js";
import type { TireSpec, VehicleSpec } from "./types.js";
import { assertVehicleSpecOnce } from "./validation.js";

const GRAVITY_M_S2 = 9.80665;
const DEFAULT_AIR_DENSITY_KG_M3 = 1.225;
const DEFAULT_WHEELBASE_M = 2.62;
const DEFAULT_CG_HEIGHT_M = 0.52;
const KPH_TO_MPS = 1 / 3.6;

export type RoadSurface = "prepared-drag-strip" | "clean-asphalt" | "dusty-asphalt";

export interface VehicleDynamicsInput extends DrivelineInput {
  /** Driver throttle command, 0..1. */
  throttle: number;
  /** Brake pedal command, 0..1. */
  brakePedal: number;
  roadSurface: RoadSurface;
  ambientTemperatureC: number;
  /** Positive = headwind, negative = tailwind. */
  headwindMps?: number;
  airDensityKgM3?: number;
  /**
   * Signed tyre-patch force requested by a transient powertrain (negative =
   * engine braking). Replaces the static driveline force when provided.
   */
  wheelForceN?: number;
  frontTireTemperatureC?: number;
  rearTireTemperatureC?: number;
}

export interface VehicleDynamicsResult {
  speedMps: number;
  totalOperatingMassKg: number;
  driveline: DrivelineState;
  staticFrontLoadN: number;
  staticRearLoadN: number;
  frontNormalLoadN: number;
  rearNormalLoadN: number;
  longitudinalLoadTransferN: number;
  frontEffectiveMu: number;
  rearEffectiveMu: number;
  frontGripForceN: number;
  rearGripForceN: number;
  drivenAxleGripLimitN: number;
  requestedDriveForceN: number;
  appliedDriveForceN: number;
  tractionLimited: boolean;
  tractionDemandRatio: number;
  /** 0..1 heuristic for excess drive demand; not a measured kinematic slip ratio. */
  wheelSpinRisk: number;
  brakingForceN: number;
  aerodynamicDragN: number;
  rollingResistanceN: number;
  netLongitudinalForceN: number;
  accelerationMps2: number;
  accelerationG: number;
  drivePowerAtTireKw: number;
}

export interface VehicleDynamicsRuntimeState {
  speedMps: number;
  distanceM: number;
  elapsedTimeS: number;
  frontTireTemperatureC: number;
  rearTireTemperatureC: number;
  clutchTemperatureC: number;
}

export interface VehicleDynamicsStepInput {
  engineRpm: number;
  engineTorqueNm: number;
  gearIndex: number | null;
  clutchEngagement: number;
  throttle: number;
  brakePedal: number;
  roadSurface: RoadSurface;
  ambientTemperatureC: number;
  dtSeconds: number;
  headwindMps?: number;
  airDensityKgM3?: number;
}

export interface VehicleDynamicsStepResult {
  state: VehicleDynamicsRuntimeState;
  forces: VehicleDynamicsResult;
}

const SURFACE_GRIP_FACTOR: Record<RoadSurface, number> = {
  "prepared-drag-strip": 1.22,
  "clean-asphalt": 1,
  "dusty-asphalt": 0.72,
};

const OPTIMAL_TIRE_TEMPERATURE_C: Record<TireSpec["compound"], number> = {
  street: 38,
  "semi-slick": 52,
  "drag-radial": 62,
  slick: 82,
};

const OPTIMAL_TIRE_PRESSURE_KPA: Record<TireSpec["compound"], number> = {
  street: 225,
  "semi-slick": 195,
  "drag-radial": 165,
  slick: 145,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function assertFinite(value: number, label: string): void {
  if (!Number.isFinite(value)) throw new Error(`${label} must be finite.`);
}

function validateInput(input: VehicleDynamicsInput): void {
  const finiteFields: Array<[number, string]> = [
    [input.engineRpm, "Engine RPM"],
    [input.engineTorqueNm, "Engine torque"],
    [input.clutchEngagement, "Clutch engagement"],
    [input.vehicleSpeedKph, "Vehicle speed"],
    [input.throttle, "Throttle"],
    [input.brakePedal, "Brake pedal"],
    [input.ambientTemperatureC, "Ambient temperature"],
    [input.headwindMps ?? 0, "Headwind"],
    [input.airDensityKgM3 ?? DEFAULT_AIR_DENSITY_KG_M3, "Air density"],
  ];
  finiteFields.forEach(([value, label]) => assertFinite(value, label));
  if (input.engineRpm < 0 || input.engineTorqueNm < 0 || input.vehicleSpeedKph < 0) {
    throw new RangeError("RPM, engine torque and forward vehicle speed cannot be negative.");
  }
  if (input.clutchEngagement < 0 || input.clutchEngagement > 1) {
    throw new RangeError("Clutch engagement must be between 0 and 1.");
  }
  if (input.throttle < 0 || input.throttle > 1 || input.brakePedal < 0 || input.brakePedal > 1) {
    throw new RangeError("Throttle and brake pedal must be between 0 and 1.");
  }
  if (!(input.roadSurface in SURFACE_GRIP_FACTOR)) {
    throw new RangeError("Unsupported road surface.");
  }
  if ((input.airDensityKgM3 ?? DEFAULT_AIR_DENSITY_KG_M3) <= 0) {
    throw new RangeError("Air density must be greater than zero.");
  }
  if (input.ambientTemperatureC <= -273.15) {
    throw new RangeError("Ambient temperature cannot be below absolute zero.");
  }
}

/** Grip left to a tyre running away from the pressure its compound is built for. */
export function tirePressureFactor(compound: TireSpec["compound"], pressureKpa: number): number {
  const optimum = OPTIMAL_TIRE_PRESSURE_KPA[compound];
  return clamp(1 - Math.abs(pressureKpa - optimum) / optimum * 0.2, 0.82, 1);
}

function calculateTireGripCoefficient(
  tire: TireSpec,
  roadSurface: RoadSurface,
  measuredTemperatureC: number,
): number {
  const optimumTemperature = OPTIMAL_TIRE_TEMPERATURE_C[tire.compound];
  const temperatureDelta = measuredTemperatureC - optimumTemperature;
  // A deliberately conservative thermal window: tyres lose grip when cold or overheated.
  const temperatureFactor = clamp(1 - (temperatureDelta / 82) ** 2 * 0.24, 0.68, 1.02);
  const pressureFactor = tirePressureFactor(tire.compound, tire.pressureKpa);
  const treadFactor = 0.68 + 0.32 * tire.treadHealth;
  return tire.frictionCoefficient
    * SURFACE_GRIP_FACTOR[roadSurface]
    * temperatureFactor
    * pressureFactor
    * treadFactor;
}

/**
 * Calculates an instantaneous longitudinal force balance. The tyre model is a
 * deterministic engineering approximation, not a calibrated Pacejka dataset.
 * It includes load transfer, tyre condition/temperature/pressure, aero drag,
 * rolling resistance and the torque available from the current driveline state.
 */
export function calculateVehicleDynamics(
  vehicle: VehicleSpec,
  input: VehicleDynamicsInput,
): VehicleDynamicsResult {
  assertVehicleSpecOnce(vehicle);
  return calculateValidatedVehicleDynamics(vehicle, input);
}

/** calculateVehicleDynamics for hot loops, on a vehicle the caller has already validated. */
export function calculateValidatedVehicleDynamics(
  vehicle: VehicleSpec,
  input: VehicleDynamicsInput,
): VehicleDynamicsResult {
  validateInput(input);

  const driveline = calculateValidatedDrivelineState(vehicle, {
    engineRpm: input.engineRpm,
    engineTorqueNm: input.engineTorqueNm,
    gearIndex: input.gearIndex,
    clutchEngagement: input.clutchEngagement,
    vehicleSpeedKph: input.vehicleSpeedKph,
  });
  const mass = driveline.totalOperatingMassKg;
  const speedMps = input.vehicleSpeedKph * KPH_TO_MPS;
  const wheelbaseM = (vehicle.chassis.wheelbaseMm ?? DEFAULT_WHEELBASE_M * 1_000) / 1_000;
  const cgHeightM = (vehicle.chassis.centerOfGravityHeightMm ?? DEFAULT_CG_HEIGHT_M * 1_000) / 1_000;
  const staticFrontLoadN = mass * GRAVITY_M_S2 * vehicle.chassis.frontWeightDistribution;
  const staticRearLoadN = mass * GRAVITY_M_S2 - staticFrontLoadN;
  const maxTransferN = Math.min(staticFrontLoadN, staticRearLoadN) * 0.9;
  const frontTemperature = input.frontTireTemperatureC ?? vehicle.frontTires.temperatureC;
  const rearTemperature = input.rearTireTemperatureC ?? vehicle.rearTires.temperatureC;
  assertFinite(frontTemperature, "Front tyre temperature");
  assertFinite(rearTemperature, "Rear tyre temperature");

  const frontEffectiveMu = calculateTireGripCoefficient(vehicle.frontTires, input.roadSurface, frontTemperature);
  const rearEffectiveMu = calculateTireGripCoefficient(vehicle.rearTires, input.roadSurface, rearTemperature);
  const airDensity = input.airDensityKgM3 ?? DEFAULT_AIR_DENSITY_KG_M3;
  const relativeAirSpeedMps = speedMps + (input.headwindMps ?? 0);
  const aerodynamicDragN = 0.5 * airDensity * vehicle.chassis.dragCoefficient
    * vehicle.chassis.frontalAreaM2 * relativeAirSpeedMps * Math.abs(relativeAirSpeedMps);
  const rollingResistanceN = speedMps > 0
    ? vehicle.chassis.rollingResistanceCoefficient * mass * GRAVITY_M_S2
    : 0;
  const requestedDriveForceN = input.wheelForceN ?? driveline.wheelTractiveForceN * input.throttle;
  assertFinite(requestedDriveForceN, "Wheel force");

  let accelerationMps2 = (requestedDriveForceN - aerodynamicDragN - rollingResistanceN) / mass;
  let longitudinalLoadTransferN = 0;
  let frontNormalLoadN = staticFrontLoadN;
  let rearNormalLoadN = staticRearLoadN;
  let frontGripForceN = frontEffectiveMu * frontNormalLoadN;
  let rearGripForceN = rearEffectiveMu * rearNormalLoadN;
  let drivenAxleGripLimitN = 0;
  let appliedDriveForceN = 0;
  let brakingForceN = 0;
  let netLongitudinalForceN = 0;

  // Fixed-point iteration couples acceleration to longitudinal load transfer.
  for (let iteration = 0; iteration < 8; iteration += 1) {
    longitudinalLoadTransferN = clamp(mass * accelerationMps2 * cgHeightM / wheelbaseM, -maxTransferN, maxTransferN);
    frontNormalLoadN = Math.max(0, staticFrontLoadN - longitudinalLoadTransferN);
    rearNormalLoadN = Math.max(0, staticRearLoadN + longitudinalLoadTransferN);
    frontGripForceN = frontEffectiveMu * frontNormalLoadN;
    rearGripForceN = rearEffectiveMu * rearNormalLoadN;

    if (vehicle.drivetrain === "fwd") drivenAxleGripLimitN = frontGripForceN;
    else if (vehicle.drivetrain === "rwd") drivenAxleGripLimitN = rearGripForceN;
    else drivenAxleGripLimitN = frontGripForceN + rearGripForceN;
    drivenAxleGripLimitN *= vehicle.transmission.tractionMultiplier ?? 1;

    appliedDriveForceN = clamp(requestedDriveForceN, -drivenAxleGripLimitN, drivenAxleGripLimitN);
    brakingForceN = input.brakePedal * (frontGripForceN + rearGripForceN);
    // A standing car is only held: brakes cannot push it backwards.
    if (speedMps <= 0) {
      brakingForceN = Math.min(brakingForceN, Math.max(0, appliedDriveForceN - aerodynamicDragN - rollingResistanceN));
    }
    netLongitudinalForceN = appliedDriveForceN - aerodynamicDragN - rollingResistanceN - brakingForceN;
    accelerationMps2 = netLongitudinalForceN / mass;
  }

  const tractionLimited = Math.abs(requestedDriveForceN) > drivenAxleGripLimitN + 1;
  const tractionDemandRatio = drivenAxleGripLimitN > 0
    ? Math.abs(requestedDriveForceN) / drivenAxleGripLimitN
    : (requestedDriveForceN !== 0 ? Number.POSITIVE_INFINITY : 0);
  const wheelSpinRisk = Number.isFinite(tractionDemandRatio)
    ? clamp((tractionDemandRatio - 1) / Math.max(tractionDemandRatio, 1), 0, 1)
    : 1;
  const drivePowerAtTireKw = appliedDriveForceN * speedMps / 1_000;

  return {
    speedMps,
    totalOperatingMassKg: mass,
    driveline,
    staticFrontLoadN,
    staticRearLoadN,
    frontNormalLoadN,
    rearNormalLoadN,
    longitudinalLoadTransferN,
    frontEffectiveMu,
    rearEffectiveMu,
    frontGripForceN,
    rearGripForceN,
    drivenAxleGripLimitN,
    requestedDriveForceN,
    appliedDriveForceN,
    tractionLimited,
    tractionDemandRatio,
    wheelSpinRisk,
    brakingForceN,
    aerodynamicDragN,
    rollingResistanceN,
    netLongitudinalForceN,
    accelerationMps2,
    accelerationG: accelerationMps2 / GRAVITY_M_S2,
    drivePowerAtTireKw,
  };
}

export function createVehicleDynamicsRuntimeState(
  vehicle: VehicleSpec,
  ambientTemperatureC = 25,
): VehicleDynamicsRuntimeState {
  assertFinite(ambientTemperatureC, "Ambient temperature");
  return {
    speedMps: 0,
    distanceM: 0,
    elapsedTimeS: 0,
    frontTireTemperatureC: Math.max(ambientTemperatureC, vehicle.frontTires.temperatureC),
    rearTireTemperatureC: Math.max(ambientTemperatureC, vehicle.rearTires.temperatureC),
    clutchTemperatureC: ambientTemperatureC,
  };
}

/**
 * Advances the longitudinal model by a small fixed timestep. Engine RPM is
 * supplied by the caller because clutch/engine inertia and gearshift transients
 * are handled by the future powertrain integration layer.
 */
export function stepVehicleDynamics(
  vehicle: VehicleSpec,
  state: VehicleDynamicsRuntimeState,
  input: VehicleDynamicsStepInput,
): VehicleDynamicsStepResult {
  assertFinite(input.dtSeconds, "Dynamics timestep");
  if (input.dtSeconds <= 0 || input.dtSeconds > 0.25) {
    throw new RangeError("Dynamics timestep must be greater than zero and no more than 0.25 seconds.");
  }
  assertFinite(state.speedMps, "Runtime speed");
  assertFinite(state.distanceM, "Runtime distance");
  assertFinite(state.elapsedTimeS, "Runtime elapsed time");
  assertFinite(state.frontTireTemperatureC, "Runtime front tyre temperature");
  assertFinite(state.rearTireTemperatureC, "Runtime rear tyre temperature");
  assertFinite(state.clutchTemperatureC, "Runtime clutch temperature");
  if (state.speedMps < 0 || state.distanceM < 0 || state.elapsedTimeS < 0) {
    throw new RangeError("Runtime speed, distance and elapsed time cannot be negative.");
  }

  const forces = calculateVehicleDynamics(vehicle, {
    engineRpm: input.engineRpm,
    engineTorqueNm: input.engineTorqueNm,
    gearIndex: input.gearIndex,
    clutchEngagement: input.clutchEngagement,
    vehicleSpeedKph: state.speedMps / KPH_TO_MPS,
    throttle: input.throttle,
    brakePedal: input.brakePedal,
    roadSurface: input.roadSurface,
    ambientTemperatureC: input.ambientTemperatureC,
    headwindMps: input.headwindMps,
    airDensityKgM3: input.airDensityKgM3,
    frontTireTemperatureC: state.frontTireTemperatureC,
    rearTireTemperatureC: state.rearTireTemperatureC,
  });

  const dt = input.dtSeconds;
  const nextSpeedMps = Math.max(0, state.speedMps + forces.accelerationMps2 * dt);
  const averageSpeedMps = (state.speedMps + nextSpeedMps) / 2;
  const enginePowerKw = input.engineTorqueNm * input.engineRpm * (2 * Math.PI / 60) / 1_000;
  const tyres = advanceTireTemperatures(
    vehicle, state, enginePowerKw, forces.wheelSpinRisk, input.ambientTemperatureC, dt,
  );
  const clutchTemperatureC = Math.max(
    input.ambientTemperatureC,
    state.clutchTemperatureC
      + forces.driveline.clutchSlipPowerKw * 0.018 * dt
      - (state.clutchTemperatureC - input.ambientTemperatureC) * 0.003 * dt,
  );

  return {
    forces,
    state: {
      speedMps: nextSpeedMps,
      distanceM: state.distanceM + averageSpeedMps * dt,
      elapsedTimeS: state.elapsedTimeS + dt,
      ...tyres,
      clutchTemperatureC,
    },
  };
}

/** Tyre heating from wheelspin and first-order cooling towards ambient. */
export function advanceTireTemperatures(
  vehicle: VehicleSpec,
  state: VehicleDynamicsRuntimeState,
  enginePowerKw: number,
  wheelSpinRisk: number,
  ambientTemperatureC: number,
  dtSeconds: number,
): Pick<VehicleDynamicsRuntimeState, "frontTireTemperatureC" | "rearTireTemperatureC"> {
  const heatC = clamp(enginePowerKw * wheelSpinRisk * 0.002 * dtSeconds, 0, 0.8);
  const coolingFactor = 0.006 * dtSeconds;
  const next = (temperatureC: number, driven: boolean): number => Math.max(
    ambientTemperatureC,
    temperatureC + (driven ? heatC : heatC * 0.12) - (temperatureC - ambientTemperatureC) * coolingFactor,
  );
  return {
    frontTireTemperatureC: next(state.frontTireTemperatureC, vehicle.drivetrain !== "rwd"),
    rearTireTemperatureC: next(state.rearTireTemperatureC, vehicle.drivetrain !== "fwd"),
  };
}
