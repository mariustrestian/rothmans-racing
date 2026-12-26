import type { EngineSpec } from "./types.js";

export interface ConnectingRodLoadAtAngle {
  cylinderIndex: number;
  crankAngleDeg: number;
  pistonAccelerationMps2: number;
  gasForceN: number;
  inertialForceN: number;
  /** Positive is compression; negative is tension. */
  rodAxialForceN: number;
  compressionLoadN: number;
  tensileLoadN: number;
  sideThrustN: number;
}

export interface CylinderMechanicalLoad {
  cylinderIndex: number;
  pistonInstanceId: string;
  connectingRodInstanceId: string;
  peakTensileLoadN: number;
  peakTensileCrankAngleDeg: number;
  peakCompressiveLoadN: number;
  peakCompressiveCrankAngleDeg: number;
  peakAxialLoadN: number;
  peakSideThrustN: number;
  tensileUtilization: number | null;
  compressiveUtilization: number | null;
  pistonAxialUtilization: number | null;
}

export type EngineMechanicalLoadSummary =
  | {
    available: false;
    rpm: number;
    model: "slider-crank-inertial-only";
    gasPressureIncluded: false;
    missingComponentIds: string[];
    cylinders: [];
    exceededComponentIds: [];
  }
  | {
    available: true;
    rpm: number;
    model: "slider-crank-inertial-only";
    gasPressureIncluded: false;
    missingComponentIds: [];
    cylinders: CylinderMechanicalLoad[];
    exceededComponentIds: string[];
  };

const DEG_TO_RAD = Math.PI / 180;
const RPM_TO_RAD_S = Math.PI / 30;
const ANGLE_SAMPLES = 360;
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

function getKinematics(
  strokeM: number,
  rodLengthM: number,
  crankAngleRad: number,
): { pistonAccelerationPerRadS2: number; rodAngleRad: number } {
  const radius = strokeM / 2;
  const sine = Math.sin(crankAngleRad);
  const cosine = Math.cos(crankAngleRad);
  const root = Math.sqrt(rodLengthM ** 2 - radius ** 2 * sine ** 2);
  const secondDerivative = radius * cosine
    + radius ** 2 * Math.cos(2 * crankAngleRad) / root
    + radius ** 4 * sine ** 2 * cosine ** 2 / root ** 3;
  return {
    pistonAccelerationPerRadS2: secondDerivative,
    rodAngleRad: Math.asin(clamp(radius / rodLengthM * sine, -1, 1)),
  };
}

/**
 * Resolves instantaneous axial load on one connecting rod at a specified
 * crank angle. Cylinder pressure is differential pressure above crankcase
 * pressure, supplied explicitly because no combustion pressure trace exists.
 * Positive rod force denotes compression.
 */
export function calculateConnectingRodLoadAtCrankAngle(
  engine: EngineSpec,
  rpm: number,
  cylinderIndex: number,
  crankAngleDeg: number,
  cylinderPressureMpa = 0,
): ConnectingRodLoadAtAngle {
  if (!Number.isFinite(rpm) || rpm < 0) throw new RangeError("Engine RPM must be finite and non-negative.");
  if (!Number.isInteger(cylinderIndex) || cylinderIndex < 0
    || cylinderIndex >= engine.geometry.cylinders) {
    throw new RangeError("Cylinder index is outside the engine's cylinder range.");
  }
  if (!Number.isFinite(crankAngleDeg)) throw new RangeError("Crank angle must be finite.");
  if (!Number.isFinite(cylinderPressureMpa) || cylinderPressureMpa < 0) {
    throw new RangeError("Cylinder pressure must be finite and non-negative.");
  }

  const internals = engine.internals;
  if (!internals) throw new Error("Detailed engine internals are required for rod-load calculation.");
  const piston = internals.pistons[cylinderIndex];
  const rod = internals.connectingRods[cylinderIndex];
  if (!piston?.massKg || !rod?.reciprocatingMassKg || !rod.centerToCenterLengthMm) {
    throw new Error(`Piston/rod mass and rod length are required for cylinder ${cylinderIndex + 1}.`);
  }

  const strokeM = (internals.crankshaft.strokeMm?.value ?? engine.geometry.strokeMm) / 1_000;
  const rodLengthM = rod.centerToCenterLengthMm.value / 1_000;
  const crankAngleRad = crankAngleDeg * DEG_TO_RAD;
  const kinematics = getKinematics(strokeM, rodLengthM, crankAngleRad);
  const angularSpeed = rpm * RPM_TO_RAD_S;
  const pistonMassKg = piston.massKg.value + rod.reciprocatingMassKg.value;
  const pistonAccelerationMps2 = kinematics.pistonAccelerationPerRadS2 * angularSpeed ** 2;
  const gasForceN = cylinderPressureMpa * 1_000_000
    * Math.PI * (engine.geometry.boreMm / 2_000) ** 2;
  const inertialForceN = pistonMassKg * pistonAccelerationMps2;
  const rodAxialForceN = (gasForceN - inertialForceN) / Math.cos(kinematics.rodAngleRad);

  return {
    cylinderIndex,
    crankAngleDeg: ((crankAngleDeg % 360) + 360) % 360,
    pistonAccelerationMps2,
    gasForceN,
    inertialForceN,
    rodAxialForceN,
    compressionLoadN: Math.max(0, rodAxialForceN),
    tensileLoadN: Math.max(0, -rodAxialForceN),
    sideThrustN: rodAxialForceN * Math.sin(kinematics.rodAngleRad),
  };
}

/**
 * Sweeps one crank revolution at zero cylinder pressure to isolate the
 * reciprocating-mass inertia load. This is not a combustion-pressure prediction.
 * Manufacturer load ratings are compared only when supplied.
 */
export function calculateEngineMechanicalLoads(
  engine: EngineSpec,
  rpm: number,
): EngineMechanicalLoadSummary {
  if (!Number.isFinite(rpm) || rpm < 0) throw new RangeError("Engine RPM must be finite and non-negative.");
  const internals = engine.internals;
  if (!internals) {
    return {
      available: false, rpm, model: "slider-crank-inertial-only", gasPressureIncluded: false,
      missingComponentIds: ["engine-internals"], cylinders: [], exceededComponentIds: [],
    };
  }

  const missing = new Set<string>();
  internals.pistons.forEach((piston, index) => {
    if (!piston.massKg) missing.add(piston.instanceId);
    const rod = internals.connectingRods[index];
    if (!rod?.reciprocatingMassKg || !rod.centerToCenterLengthMm) {
      missing.add(rod?.instanceId ?? `connecting-rod-${index + 1}`);
    }
  });
  if (missing.size > 0) {
    return {
      available: false, rpm, model: "slider-crank-inertial-only", gasPressureIncluded: false,
      missingComponentIds: [...missing].sort(), cylinders: [], exceededComponentIds: [],
    };
  }

  const cylinders: CylinderMechanicalLoad[] = [];
  const exceeded = new Set<string>();
  for (let cylinderIndex = 0; cylinderIndex < engine.geometry.cylinders; cylinderIndex += 1) {
    const piston = internals.pistons[cylinderIndex]!;
    const rod = internals.connectingRods[cylinderIndex]!;
    let peakTensileLoadN = 0;
    let peakTensileCrankAngleDeg = 0;
    let peakCompressiveLoadN = 0;
    let peakCompressiveCrankAngleDeg = 0;
    let peakAxialLoadN = 0;
    let peakSideThrustN = 0;

    for (let sample = 0; sample < ANGLE_SAMPLES; sample += 1) {
      const load = calculateConnectingRodLoadAtCrankAngle(engine, rpm, cylinderIndex, sample, 0);
      if (load.tensileLoadN > peakTensileLoadN) {
        peakTensileLoadN = load.tensileLoadN;
        peakTensileCrankAngleDeg = sample;
      }
      if (load.compressionLoadN > peakCompressiveLoadN) {
        peakCompressiveLoadN = load.compressionLoadN;
        peakCompressiveCrankAngleDeg = sample;
      }
      peakAxialLoadN = Math.max(peakAxialLoadN, Math.abs(load.rodAxialForceN));
      peakSideThrustN = Math.max(peakSideThrustN, Math.abs(load.sideThrustN));
    }

    const tensileUtilization = rod.maximumTensileLoadN
      ? peakTensileLoadN / rod.maximumTensileLoadN.value : null;
    const compressiveUtilization = rod.maximumCompressiveLoadN
      ? peakCompressiveLoadN / rod.maximumCompressiveLoadN.value : null;
    const pistonAxialUtilization = piston.maximumAxialLoadN
      ? peakAxialLoadN / piston.maximumAxialLoadN.value : null;
    if ((tensileUtilization ?? 0) > 1 || (compressiveUtilization ?? 0) > 1) exceeded.add(rod.instanceId);
    if ((pistonAxialUtilization ?? 0) > 1) exceeded.add(piston.instanceId);

    cylinders.push({
      cylinderIndex,
      pistonInstanceId: piston.instanceId,
      connectingRodInstanceId: rod.instanceId,
      peakTensileLoadN,
      peakTensileCrankAngleDeg,
      peakCompressiveLoadN,
      peakCompressiveCrankAngleDeg,
      peakAxialLoadN,
      peakSideThrustN,
      tensileUtilization,
      compressiveUtilization,
      pistonAxialUtilization,
    });
  }

  return {
    available: true,
    rpm,
    model: "slider-crank-inertial-only",
    gasPressureIncluded: false,
    missingComponentIds: [],
    cylinders,
    exceededComponentIds: [...exceeded].sort(),
  };
}
