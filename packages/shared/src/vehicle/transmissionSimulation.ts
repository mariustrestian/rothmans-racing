import type {
  TireSpec,
  VehicleSpec,
} from "./types.js";
import { assertVehicleSpecOnce } from "./validation.js";

const INCH_TO_MM = 25.4;
const KMH_TO_MPS = 1 / 3.6;
const RPM_TO_RAD_S = (2 * Math.PI) / 60;

export interface DrivelineInput {
  /** Engine speed at the current simulation instant. */
  engineRpm: number;
  /** Available crankshaft torque after engine/ECU calculations, before the clutch. */
  engineTorqueNm: number;
  /** Zero-based forward gear index. null means neutral. */
  gearIndex: number | null;
  /** 0 = clutch pedal fully pressed / disengaged; 1 = fully released / clamped. */
  clutchEngagement: number;
  /** Current road speed in km/h. */
  vehicleSpeedKph: number;
}

export interface DrivelineState {
  gearNumber: number | null;
  gearRatio: number;
  finalDriveRatio: number;
  drivenTireRadiusM: number;
  wheelRpm: number;
  coupledEngineRpm: number | null;
  clutchSlipRpm: number | null;
  effectiveClutchCapacityNm: number;
  clutchTorqueTransmittedNm: number;
  clutchCapacityLimited: boolean;
  clutchSlipPowerKw: number;
  gearboxOutputTorqueNm: number;
  wheelTractiveForceN: number;
  speedAtCurrentEngineRpmKph: number | null;
  totalOperatingMassKg: number;
}

export interface GearSpeedRow {
  gearNumber: number;
  ratio: number;
  speedAtRpmLimitKph: number;
  engineRpmAt100Kph: number;
}

function assertFinite(value: number, label: string): void {
  if (!Number.isFinite(value)) throw new Error(`${label} must be finite.`);
}

function assertGearIndex(vehicle: VehicleSpec, gearIndex: number): void {
  if (!Number.isInteger(gearIndex) || gearIndex < 0 || gearIndex >= vehicle.transmission.gearRatios.length) {
    throw new RangeError(`Gear index must be an integer from 0 to ${vehicle.transmission.gearRatios.length - 1}.`);
  }
}

/** Nominal unloaded tire radius from the metric tire-size designation. */
export function calculateTireRadiusM(tire: TireSpec): number {
  assertFinite(tire.widthMm, "Tire width");
  assertFinite(tire.aspectRatio, "Tire aspect ratio");
  assertFinite(tire.rimDiameterIn, "Rim diameter");
  if (tire.widthMm <= 0 || tire.aspectRatio <= 0 || tire.rimDiameterIn <= 0) {
    throw new RangeError("Tire dimensions must be greater than zero.");
  }
  const sidewallHeightMm = tire.widthMm * (tire.aspectRatio / 100);
  const overallDiameterMm = INCH_TO_MM * tire.rimDiameterIn + sidewallHeightMm * 2;
  return overallDiameterMm / 2_000;
}

/** Uses the tires that receive engine torque for this vehicle's driven axle. */
export function getDrivenTireRadiusM(vehicle: VehicleSpec): number {
  if (vehicle.drivetrain === "fwd") return calculateTireRadiusM(vehicle.frontTires);
  if (vehicle.drivetrain === "rwd") return calculateTireRadiusM(vehicle.rearTires);
  return (calculateTireRadiusM(vehicle.frontTires) + calculateTireRadiusM(vehicle.rearTires)) / 2;
}

/** Road speed for a given engine RPM with the clutch fully locked. */
export function calculateVehicleSpeedAtRpmKph(
  vehicle: VehicleSpec,
  gearIndex: number,
  engineRpm: number,
): number {
  assertVehicleSpecOnce(vehicle);
  assertGearIndex(vehicle, gearIndex);
  assertFinite(engineRpm, "Engine RPM");
  if (engineRpm < 0) throw new RangeError("Engine RPM cannot be negative.");

  const ratio = vehicle.transmission.gearRatios[gearIndex] * vehicle.transmission.finalDriveRatio;
  const wheelRpm = engineRpm / ratio;
  const circumferenceM = 2 * Math.PI * getDrivenTireRadiusM(vehicle);
  return wheelRpm * circumferenceM / 60 * 3.6;
}

/** Engine speed for a road speed when the driveline is mechanically coupled. */
export function calculateEngineRpmAtSpeed(
  vehicle: VehicleSpec,
  gearIndex: number,
  vehicleSpeedKph: number,
): number {
  assertVehicleSpecOnce(vehicle);
  assertGearIndex(vehicle, gearIndex);
  assertFinite(vehicleSpeedKph, "Vehicle speed");
  if (vehicleSpeedKph < 0) throw new RangeError("Vehicle speed cannot be negative.");

  const wheelCircumferenceM = 2 * Math.PI * getDrivenTireRadiusM(vehicle);
  const wheelRpm = vehicleSpeedKph * KMH_TO_MPS / wheelCircumferenceM * 60;
  return wheelRpm * vehicle.transmission.gearRatios[gearIndex] * vehicle.transmission.finalDriveRatio;
}

/** RPM immediately after a shift at unchanged road speed (ideal locked clutch). */
export function calculatePostShiftRpm(
  vehicle: VehicleSpec,
  currentGearIndex: number,
  nextGearIndex: number,
  currentEngineRpm: number,
): number {
  assertVehicleSpecOnce(vehicle);
  assertGearIndex(vehicle, currentGearIndex);
  assertGearIndex(vehicle, nextGearIndex);
  assertFinite(currentEngineRpm, "Engine RPM");
  if (currentEngineRpm < 0) throw new RangeError("Engine RPM cannot be negative.");
  return currentEngineRpm
    * vehicle.transmission.gearRatios[nextGearIndex]
    / vehicle.transmission.gearRatios[currentGearIndex];
}

/** Speed and RPM limits for each forward gear, assuming no tire growth or slip. */
export function calculateGearSpeedTable(
  vehicle: VehicleSpec,
  engineRpmLimit = Math.min(vehicle.engine.geometry.redlineRpm, vehicle.engine.ecu.revLimiterRpm),
): GearSpeedRow[] {
  assertVehicleSpecOnce(vehicle);
  assertFinite(engineRpmLimit, "Engine RPM limit");
  if (engineRpmLimit <= 0) throw new RangeError("Engine RPM limit must be greater than zero.");
  return vehicle.transmission.gearRatios.map((ratio, index) => ({
    gearNumber: index + 1,
    ratio,
    speedAtRpmLimitKph: calculateVehicleSpeedAtRpmKph(vehicle, index, engineRpmLimit),
    engineRpmAt100Kph: calculateEngineRpmAtSpeed(vehicle, index, 100),
  }));
}

/**
 * Calculates static torque flow through the clutch, gearbox and final drive.
 * It does not yet model transient shaft inertia, gearshift interruption,
 * differential behavior or tire traction limits; those belong to the vehicle
 * dynamics step. Tractive force is the combined force at the driven tire patch.
 */
export function calculateDrivelineState(
  vehicle: VehicleSpec,
  input: DrivelineInput,
): DrivelineState {
  assertVehicleSpecOnce(vehicle);
  return calculateValidatedDrivelineState(vehicle, input);
}

/** calculateDrivelineState for hot loops, on a vehicle the caller has already validated. */
export function calculateValidatedDrivelineState(
  vehicle: VehicleSpec,
  input: DrivelineInput,
): DrivelineState {
  assertFinite(input.engineRpm, "Engine RPM");
  assertFinite(input.engineTorqueNm, "Engine torque");
  assertFinite(input.clutchEngagement, "Clutch engagement");
  assertFinite(input.vehicleSpeedKph, "Vehicle speed");
  if (input.engineRpm < 0 || input.engineTorqueNm < 0 || input.vehicleSpeedKph < 0) {
    throw new RangeError("RPM, torque and vehicle speed cannot be negative.");
  }
  if (input.clutchEngagement < 0 || input.clutchEngagement > 1) {
    throw new RangeError("Clutch engagement must be between 0 and 1.");
  }
  if (input.gearIndex !== null) assertGearIndex(vehicle, input.gearIndex);

  const tireRadiusM = getDrivenTireRadiusM(vehicle);
  const tireCircumferenceM = 2 * Math.PI * tireRadiusM;
  const wheelRpm = input.vehicleSpeedKph * KMH_TO_MPS / tireCircumferenceM * 60;
  const totalOperatingMassKg = vehicle.chassis.curbMassKg
    + vehicle.chassis.driverMassKg
    + vehicle.chassis.fuelMassKg;
  const effectiveClutchCapacityNm = vehicle.transmission.clutchTorqueCapacityNm
    * vehicle.transmission.clutchHealth;

  if (input.gearIndex === null || input.clutchEngagement === 0) {
    return {
      gearNumber: input.gearIndex === null ? null : input.gearIndex + 1,
      gearRatio: input.gearIndex === null ? 0 : vehicle.transmission.gearRatios[input.gearIndex],
      finalDriveRatio: vehicle.transmission.finalDriveRatio,
      drivenTireRadiusM: tireRadiusM,
      wheelRpm,
      coupledEngineRpm: null,
      clutchSlipRpm: null,
      effectiveClutchCapacityNm,
      clutchTorqueTransmittedNm: 0,
      clutchCapacityLimited: false,
      clutchSlipPowerKw: 0,
      gearboxOutputTorqueNm: 0,
      wheelTractiveForceN: 0,
      speedAtCurrentEngineRpmKph: input.gearIndex === null
        ? null
        : calculateVehicleSpeedAtRpmKph(vehicle, input.gearIndex, input.engineRpm),
      totalOperatingMassKg,
    };
  }

  const gearRatio = vehicle.transmission.gearRatios[input.gearIndex];
  const totalRatio = gearRatio * vehicle.transmission.finalDriveRatio;
  const coupledEngineRpm = wheelRpm * totalRatio;
  const clutchSlipRpm = Math.abs(input.engineRpm - coupledEngineRpm);
  const availableClutchCapacityNm = effectiveClutchCapacityNm * input.clutchEngagement;
  const clutchCapacityLimited = input.engineTorqueNm > availableClutchCapacityNm + 1e-6;
  const clutchTorqueTransmittedNm = Math.min(input.engineTorqueNm, availableClutchCapacityNm);
  const clutchSlipPowerKw = clutchTorqueTransmittedNm * clutchSlipRpm * RPM_TO_RAD_S / 1_000;
  const transmissionHealthFactor = 0.75 + 0.25 * vehicle.transmission.transmissionHealth;
  const gearboxOutputTorqueNm = clutchTorqueTransmittedNm
    * totalRatio
    * vehicle.transmission.drivetrainEfficiency
    * transmissionHealthFactor;
  const wheelTractiveForceN = gearboxOutputTorqueNm / tireRadiusM;

  return {
    gearNumber: input.gearIndex + 1,
    gearRatio,
    finalDriveRatio: vehicle.transmission.finalDriveRatio,
    drivenTireRadiusM: tireRadiusM,
    wheelRpm,
    coupledEngineRpm,
    clutchSlipRpm,
    effectiveClutchCapacityNm,
    clutchTorqueTransmittedNm,
    clutchCapacityLimited,
    clutchSlipPowerKw,
    gearboxOutputTorqueNm,
    wheelTractiveForceN,
    speedAtCurrentEngineRpmKph: calculateVehicleSpeedAtRpmKph(vehicle, input.gearIndex, input.engineRpm),
    totalOperatingMassKg,
  };
}
