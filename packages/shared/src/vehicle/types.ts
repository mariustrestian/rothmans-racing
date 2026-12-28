export type Drivetrain = "fwd" | "rwd" | "awd";
export type InductionType = "naturally-aspirated" | "turbocharged";

export interface EngineGeometry {
  architecture: "inline" | "v" | "boxer";
  cylinders: number;
  displacementCc: number;
  boreMm: number;
  strokeMm: number;
  compressionRatio: number;
  idleRpm: number;
  redlineRpm: number;
}


/**
 * Provenance for a physical datum. Estimates are allowed as explicit model
 * inputs, but must never be presented as verified OEM or manufacturer data.
 */
export type EngineDataProvenanceKind =
  | "manufacturer-datasheet"
  | "oem-service-manual"
  | "measured"
  | "derived"
  | "estimated";

export interface EngineDataProvenance {
  kind: EngineDataProvenanceKind;
  /** Document, dataset, measurement session or derivation identifier. */
  reference: string;
  url?: string;
  notes?: string;
}

/** A physical value and the source/confidence that supports that exact value. */
export interface EngineDataField<T> {
  value: T;
  provenance: EngineDataProvenance;
}

/**
 * Common metadata for one physical engine component instance.
 * Unknown values are omitted rather than filled with invented specifications.
 */
export interface EngineInternalComponentSpec {
  instanceId: string;
  manufacturer?: EngineDataField<string>;
  material?: EngineDataField<string>;
  massKg?: EngineDataField<number>;
  maximumCylinderPressureMpa?: EngineDataField<number>;
  maximumBMEPBar?: EngineDataField<number>;
  maximumRpm?: EngineDataField<number>;
  /** Fraction of component service life consumed per operating hour at stress ratio 1. */
  wearRatePerHourAtRatedLoad?: EngineDataField<number>;
  /** Fraction of structural damage added per second at 100% overload (stress ratio 2). */
  overloadDamageRatePerSecond?: EngineDataField<number>;
}

export interface EnginePistonSpec extends EngineInternalComponentSpec {
  /** Total reciprocating piston assembly mass: piston, pin and rings. */
  massKg?: EngineDataField<number>;
  /** Optional rated axial load through the piston and wrist-pin assembly. */
  maximumAxialLoadN?: EngineDataField<number>;
  /**
   * Signed volume relative to the stock piston: positive = dome displaces
   * clearance volume; negative = dish adds clearance volume.
   */
  crownVolumeDeltaCc?: EngineDataField<number>;
  compressionHeightMm?: EngineDataField<number>;
  wristPinDiameterMm?: EngineDataField<number>;
}

export interface EngineConnectingRodSpec extends EngineInternalComponentSpec {
  /** Big-end equivalent mass from end-weighing; it is part of the complete rod mass. */
  rotatingMassKg?: EngineDataField<number>;
  /** Small-end equivalent mass from end-weighing; both end masses together account for the rod. */
  reciprocatingMassKg?: EngineDataField<number>;
  /** Optional manufacturer-rated axial force capacities. */
  maximumTensileLoadN?: EngineDataField<number>;
  maximumCompressiveLoadN?: EngineDataField<number>;
  centerToCenterLengthMm?: EngineDataField<number>;
  bigEndBoreMm?: EngineDataField<number>;
  smallEndBoreMm?: EngineDataField<number>;
}

export interface EngineCrankshaftSpec extends EngineInternalComponentSpec {
  strokeMm?: EngineDataField<number>;
  mainJournalDiameterMm?: EngineDataField<number>;
  rodJournalDiameterMm?: EngineDataField<number>;
  rotationalInertiaKgM2?: EngineDataField<number>;
}

export interface EngineBearingSpec extends EngineInternalComponentSpec {
  journalDiameterMm?: EngineDataField<number>;
  oilClearanceMm?: EngineDataField<number>;
  bearingWidthMm?: EngineDataField<number>;
}

/**
 * Optional component-level stock/installed hardware description.
 * Piston and rod arrays contain one entry per cylinder; bearing entries are
 * explicit instances so engine layouts with different journal counts fit.
 */
export interface EngineInternalsSpec {
  block: EngineInternalComponentSpec;
  pistons: EnginePistonSpec[];
  connectingRods: EngineConnectingRodSpec[];
  crankshaft: EngineCrankshaftSpec;
  mainBearings: EngineBearingSpec[];
  rodBearings: EngineBearingSpec[];
}

export interface CylinderHeadSpec {
  /** Flow-bench result for one intake port at 28 inH2O, in CFM. */
  maxFlowCfmPerCylinder: number;
  valveCountPerCylinder: number;
}

export interface CamshaftSpec {
  intakeDurationAt050Deg: number;
  exhaustDurationAt050Deg: number;
  lobeSeparationAngleDeg: number;
  intakeValveLiftMm: number;
  exhaustValveLiftMm: number;
}

/** Physical valvetrain inventory. Unknown dimensions and ratings remain omitted. */
export interface EngineValveSpec extends EngineInternalComponentSpec {
  position: "intake" | "exhaust";
  cylinderIndex: number;
  valveIndex: number;
  headDiameterMm?: EngineDataField<number>;
  stemDiameterMm?: EngineDataField<number>;
}

export interface EngineValveSpringSpec extends EngineInternalComponentSpec {
  valveInstanceId: string;
  installedHeightMm?: EngineDataField<number>;
  seatPressureN?: EngineDataField<number>;
  openPressureN?: EngineDataField<number>;
  coilBindHeightMm?: EngineDataField<number>;
}

export interface EngineFollowerSpec extends EngineInternalComponentSpec {
  valveInstanceId: string;
  type: "bucket" | "finger-follower" | "rocker" | "hydraulic-lifter" | "solid-lifter" | "unknown";
  effectiveRatio?: EngineDataField<number>;
}

export interface EngineCamshaftAssemblySpec extends EngineInternalComponentSpec {
  /** The engine-level CamshaftSpec remains the source of timing/lift behaviour. */
  lobeCount?: EngineDataField<number>;
}

export interface EngineValvetrainSpec {
  cylinderHead: EngineInternalComponentSpec;
  valves: EngineValveSpec[];
  valveSprings: EngineValveSpringSpec[];
  followers: EngineFollowerSpec[];
  camshaftAssembly: EngineCamshaftAssemblySpec;
}

export interface TurbochargerSpec {
  maxBoostBar: number;
  boostStartRpm: number;
  fullBoostRpm: number;
  compressorEfficiency: number;
  intercoolerEffectiveness: number;
  /**
   * How boost builds with engine speed. Turbochargers (default) spool; a Roots
   * supercharger is on from idle and a centrifugal one rises with RPM squared.
   * Superchargers are belt driven and cost crankshaft torque.
   */
  compressor?: "turbo" | "roots" | "centrifugal";
  /** First-order time constant for boost build under load. Defaults to 0.45 s. */
  boostRiseTimeS?: number;
  /** First-order time constant for manifold boost decay after lifting. Defaults to 0.20 s. */
  boostDecayTimeS?: number;
  /** Air mass the compressor can pass before it chokes; absent means not modelled. */
  chokeMassFlowKgS?: number;
  /** Optional compressor map sampled by pressure ratio. Flows are corrected inlet kg/s. */
  compressorMap?: {
    points: Array<{
      pressureRatio: number;
      surgeCorrectedMassFlowKgS: number;
      chokeCorrectedMassFlowKgS: number;
      peakEfficiency: number;
    }>;
  };
  /** Estimated exhaust mass-flow ceiling of the turbine; absent means turbine flow is not modelled. */
  turbineFlowCapacityKgS?: number;
  /** Estimated turbine isentropic efficiency; used only when shaftInertiaKgM2 enables energy-based spool. */
  turbineEfficiency?: number;
  /** Exhaust-side turbine expansion pressure ratio, dimensionless; estimated hardware input. */
  turbineExpansionRatio?: number;
  /** Equivalent turbo rotor inertia in kg·m²; enables energy-balanced shaft dynamics. */
  shaftInertiaKgM2?: number;
  /** Modelled maximum turbo shaft speed. Defaults to 150,000 RPM when energy-based spool is enabled. */
  maximumShaftSpeedRpm?: number;
  /** Enables the transient exhaust bypass controller; absent preserves legacy boost behaviour. */
  wastegateResponseTimeS?: number;
  /** Pressure error that commands full wastegate opening, in bar. Defaults to 0.15. */
  wastegateControlBandBar?: number;
}

export interface NitrousSpec {
  /** Extra crankshaft power while the bottle is open. */
  powerKw: number;
  /** Total spray time per run. */
  durationS: number;
  /** Bottle pressure the figures above are for; the kit's rating if absent. */
  pressureBar?: number;
}

export interface FuelSystemSpec {
  injectorCount: number;
  injectorFlowCcMin: number;
  /** Rated injector differential pressure; defaults to 300 kPa for legacy engine data. */
  injectorRatedPressureKpa?: number;
  /** Regulated differential pressure across the injector; defaults to its rated pressure. */
  injectorDifferentialPressureKpa?: number;
  /** Opening delay per injection; absent means it is not modelled. */
  injectorDeadTimeMs?: number;
  /** Pump delivery at rail pressure, litres per hour; absent means not limiting. */
  pumpFlowLph?: number;
  maxDutyCycle: number;
  fuelDensityKgL: number;
  stoichiometricAfr: number;
  targetLambda: number;
}

export interface EngineECUSettings {
  /** Maximum manifold boost target in bar gauge. Hardware turbo limits still apply. */
  boostTargetBar: number;
  /** Full-load target lambda. Injector capacity limits remain active. */
  targetLambda: number;
  /** Simplified high-load spark advance target, in crankshaft degrees BTDC. */
  highLoadIgnitionAdvanceDeg: number;
  /** ECU soft rev limit; it cannot exceed the engine's mechanical redline. */
  revLimiterRpm: number;
  launchControlEnabled: boolean;
  /** Launch-control engine-speed target, in RPM. Used by launch simulation. */
  launchControlRpm: number;
}

export interface EngineCondition {
  /** 0 = failed, 1 = as-new. */
  health: number;
  oilTemperatureC: number;
  coolantTemperatureC: number;
}

export interface EngineFactoryOutputCalibration {
  /** Factory-rated peak output, in mechanical horsepower and newton-metres. */
  ratedPeakPowerHp: number;
  ratedPeakTorqueNm: number;
  /** Fixed stock-engine curve correction; it remains in place when parts are upgraded. */
  torqueScale: number;
  rpmExponent: number;
  referenceRpm: number;
  /** RPM of the calibrated torque peak; the low-rpm floor applies below it. */
  peakTorqueRpm: number;
  /** Highest uncalibrated torque of the stock engine, so upgrades also raise the floor. */
  uncalibratedPeakTorqueNm: number;
}

export interface EngineSpec {
  id: string;
  name: string;
  geometry: EngineGeometry;
  /** Optional sourced component detail; aggregate legacy fields remain the fallback until populated. */
  internals?: EngineInternalsSpec;
  /** Explicit valve/head/follower inventory; unverified hardware dimensions are omitted. */
  valvetrain?: EngineValvetrainSpec;
  induction: InductionType;
  naturallyAspiratedBMEPBar: number;
  maximumBMEPBar: number;
  baseFrictionMepBar: number;
  peakVolumetricEfficiency: number;
  peakVolumetricEfficiencyRpm: number;
  /** Crankshaft, flywheel and accessories. Estimate; a default applies if absent. */
  rotationalInertiaKgM2?: number;
  /**
   * Widens the volumetric-efficiency curve (1 if absent). Catalogue cars fitted to
   * factory ratings need a broad curve, or the fit turns parts into wild swings.
   */
  volumetricEfficiencyWidthScale?: number;
  /** Explicit flywheel, clutch and accessory inertia, used with a fully specified rotating assembly. */
  flywheelAndAccessoriesInertiaKgM2?: EngineDataField<number>;
  cylinderHead: CylinderHeadSpec;
  camshaft: CamshaftSpec;
  fuelSystem: FuelSystemSpec;
  /** Air mass each side passes before it starts to restrict; absent means not modelled. */
  airPath?: { intakeCapacityKgS?: number; exhaustCapacityKgS?: number };
  /** Cooling hardware; absent values are estimated from the engine. */
  cooling?: { radiatorKwPerK?: number; coolantCapacityKjPerK?: number; oilCapacityKjPerK?: number; oilCoolerKwPerK?: number };
  /**
   * The calibration the maker shipped. It is deliberately safe: a player who tunes
   * timing, mixture and boost together finds power beyond it.
   */
  factoryMap?: { boostBar: number; advanceDeg: number; lambda: number };
  ecu: EngineECUSettings;
  turbocharger?: TurbochargerSpec;
  condition: EngineCondition;
  /** Empirical stock-dyno calibration against known factory peak figures. */
  factoryOutputCalibration?: EngineFactoryOutputCalibration;
}

export interface TireSpec {
  widthMm: number;
  aspectRatio: number;
  rimDiameterIn: number;
  pressureKpa: number;
  /** Effective longitudinal friction coefficient used by the vehicle model. */
  frictionCoefficient: number;
  temperatureC: number;
  /** 0 = worn out, 1 = new. */
  treadHealth: number;
  compound: "street" | "semi-slick" | "drag-radial" | "slick";
}

export interface TransmissionSpec {
  gearRatios: number[];
  finalDriveRatio: number;
  drivetrainEfficiency: number;
  clutchTorqueCapacityNm: number;
  clutchHealth: number;
  /** Scales gear-change time; 1 (default) is the factory gearbox. */
  shiftTimeMultiplier?: number;
  /** Scales the driven axle's grip limit; a differential upgrade raises it. */
  tractionMultiplier?: number;
  transmissionHealth: number;
  /** Fitted to conventional automatics only. */
  torqueConverter?: {
    stallTorqueRatio: number;
    /** Pump (K-factor) torque absorbed at 2000 RPM with the turbine stalled. */
    pumpTorqueAt2000RpmNm: number;
  };
}


/** Player-adjustable gearbox settings; condition and efficiency remain vehicle state. */
export interface TransmissionTuningSettings {
  gearRatios: number[];
  finalDriveRatio: number;
  clutchTorqueCapacityNm: number;
}

export interface ChassisSpec {
  /** Vehicle mass excluding fuel, with operating fluids/equipment; driver and fuel are separate. */
  curbMassKg: number;
  driverMassKg: number;
  /** Wheelbase supports longitudinal load-transfer calculations. */
  wheelbaseMm?: number;
  /** Approximate CG height above the road, used by the launch/traction model. */
  centerOfGravityHeightMm?: number;
  /** Reference fuel load in kg; included separately in operating mass. */
  fuelMassKg: number;
  frontWeightDistribution: number;
  dragCoefficient: number;
  frontalAreaM2: number;
  rollingResistanceCoefficient: number;
}

export interface VehicleSpec {
  id: string;
  displayName: string;
  modelYear: number;
  drivetrain: Drivetrain;
  transmissionType?: "manual" | "automatic";
  chassis: ChassisSpec;
  engine: EngineSpec;
  transmission: TransmissionSpec;
  frontTires: TireSpec;
  rearTires: TireSpec;
  nitrous?: NitrousSpec;
  /** Race balancing for computer rivals: multiplies engine and nitrous torque. 1 if absent. */
  torqueScale?: number;
}

export type EngineLimitReason = "mechanical" | "fuel-system" | "fuel-pump" | "cylinder-head" | "knock" | null;

export interface EngineSimulationPoint {
  rpm: number;
  torqueNm: number;
  powerKw: number;
  powerHp: number;
  boostBar: number;
  intakeAirTemperatureC: number;
  volumetricEfficiency: number;
  airMassFlowKgS: number;
  /** Ideal-gas estimate of compressor shaft power at the current pressure ratio, in kW. */
  compressorPowerKw: number;
  /** Compressor map operating region; normal when no map is configured. */
  compressorOperatingRegion: "normal" | "surge" | "choke";
  /** Estimated exhaust-gas temperature immediately upstream of the turbine, °C. */
  turbineInletTemperatureC: number;
  /** Estimated turbine shaft power available, in kW. */
  turbinePowerKw: number;
  fuelMassFlowKgS: number;
  ignitionAdvanceDeg: number;
  ignitionEfficiency: number;
  knockRisk: number;
  targetLambda: number;
  limitReason: EngineLimitReason;
  /** Maximum brake torque allowed by the mechanical BMEP ceiling, before factory dyno calibration. */
  mechanicalLimitTorqueNm: number;
  /** Internal component instance IDs that impose the active BMEP ceiling. */
  mechanicalLimitComponentIds?: string[];
  /** Internal component instance IDs that impose the active mechanical RPM ceiling. */
  mechanicalRpmLimitComponentIds?: string[];
}

export interface EngineSimulationSummary {
  curve: EngineSimulationPoint[];
  peakPower: EngineSimulationPoint;
  peakTorque: EngineSimulationPoint;
  totalMassKg: number;
}
