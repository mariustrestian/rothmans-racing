import { resolveEngineMechanicalLimits } from "./engineMechanicalLimits.js";
import type {
  EngineDataField,
  EngineInternalComponentSpec,
  EngineSpec,
  VehicleSpec,
} from "./types.js";

function requireFinitePositive(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} must be a finite number greater than zero.`);
  }
}

function requireRange(value: number, min: number, max: number, label: string): void {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${label} must be between ${min} and ${max}.`);
  }
}


const ENGINE_DATA_PROVENANCE_KINDS = new Set([
  "manufacturer-datasheet",
  "oem-service-manual",
  "measured",
  "derived",
  "estimated",
]);

function validateEngineDataField<T>(
  field: EngineDataField<T> | undefined,
  label: string,
  validateValue: (value: unknown, fieldLabel: string) => void,
): void {
  if (field === undefined) return;
  if (!field || typeof field !== "object" || !("value" in field) || !("provenance" in field)) {
    throw new Error(`${label} must include a value and provenance.`);
  }
  validateValue(field.value, label);
  const provenance = field.provenance;
  if (!provenance || typeof provenance !== "object"
    || !ENGINE_DATA_PROVENANCE_KINDS.has(provenance.kind)
    || typeof provenance.reference !== "string" || provenance.reference.trim().length === 0) {
    throw new Error(`${label} must have a recognised provenance kind and non-empty reference.`);
  }
  if (provenance.url !== undefined
    && (typeof provenance.url !== "string" || !/^https?:\/\//i.test(provenance.url))) {
    throw new Error(`${label} provenance URL must be an HTTP(S) URL.`);
  }
}

function validateOptionalPositiveField(
  field: EngineDataField<number> | undefined,
  label: string,
): void {
  validateEngineDataField(field, label, (value, fieldLabel) => {
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
      throw new Error(`${fieldLabel} must be a finite number greater than zero.`);
    }
  });
}

function validateOptionalNonNegativeField(
  field: EngineDataField<number> | undefined,
  label: string,
): void {
  validateEngineDataField(field, label, (value, fieldLabel) => {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      throw new Error(`${fieldLabel} must be a finite number greater than or equal to zero.`);
    }
  });
}

function validateEngineInternalComponent(
  component: EngineInternalComponentSpec,
  label: string,
  instanceIds: Set<string>,
): void {
  if (!component || typeof component !== "object"
    || typeof component.instanceId !== "string" || component.instanceId.trim().length === 0) {
    throw new Error(`${label} must have a non-empty instanceId.`);
  }
  if (instanceIds.has(component.instanceId)) {
    throw new Error(`Duplicate engine component instanceId: ${component.instanceId}.`);
  }
  instanceIds.add(component.instanceId);

  for (const [fieldName, field] of [["manufacturer", component.manufacturer], ["material", component.material]] as const) {
    validateEngineDataField(field, `${label} ${fieldName}`, (value, fieldLabel) => {
      if (typeof value !== "string" || value.trim().length === 0) {
        throw new Error(`${fieldLabel} must be a non-empty string.`);
      }
    });
  }
  validateOptionalPositiveField(component.massKg, `${label} mass`);
  validateOptionalPositiveField(component.maximumCylinderPressureMpa, `${label} maximum cylinder pressure`);
  validateOptionalPositiveField(component.maximumBMEPBar, `${label} maximum BMEP`);
  validateOptionalPositiveField(component.maximumRpm, `${label} maximum RPM`);
  validateOptionalNonNegativeField(component.wearRatePerHourAtRatedLoad, `${label} wear rate at rated load`);
  validateOptionalNonNegativeField(component.overloadDamageRatePerSecond, `${label} overload damage rate`);
}


function validateEngineValvetrain(engine: EngineSpec): void {
  const train = engine.valvetrain;
  if (train === undefined) return;
  if (!train || typeof train !== "object" || !Array.isArray(train.valves)
    || !Array.isArray(train.valveSprings) || !Array.isArray(train.followers)) {
    throw new Error("Engine valvetrain must define valid valve, spring and follower arrays.");
  }
  const expectedValves = engine.geometry.cylinders * engine.cylinderHead.valveCountPerCylinder;
  if (train.valves.length !== expectedValves
    || train.valveSprings.length !== expectedValves
    || train.followers.length !== expectedValves) {
    throw new Error("Valves, springs and followers must each contain one instance per physical valve.");
  }
  const ids = new Set<string>();
  validateEngineInternalComponent(train.cylinderHead, "Cylinder head", ids);
  validateEngineInternalComponent(train.camshaftAssembly, "Camshaft assembly", ids);
  const valveIds = new Set<string>();
  for (const valve of train.valves) {
    const label = `${valve.position} valve C${valve.cylinderIndex} #${valve.valveIndex}`;
    validateEngineInternalComponent(valve, label, ids);
    if (!Number.isInteger(valve.cylinderIndex) || valve.cylinderIndex < 1
      || valve.cylinderIndex > engine.geometry.cylinders
      || !Number.isInteger(valve.valveIndex) || valve.valveIndex < 1) {
      throw new Error(`${label} has an invalid cylinder or valve index.`);
    }
    valveIds.add(valve.instanceId);
    validateOptionalPositiveField(valve.headDiameterMm, `${label} head diameter`);
    validateOptionalPositiveField(valve.stemDiameterMm, `${label} stem diameter`);
  }
  const springLinks = new Set<string>();
  for (const spring of train.valveSprings) {
    validateEngineInternalComponent(spring, "Valve spring", ids);
    if (!valveIds.has(spring.valveInstanceId) || springLinks.has(spring.valveInstanceId)) {
      throw new Error("Each valve spring must reference one unique existing valve.");
    }
    springLinks.add(spring.valveInstanceId);
    validateOptionalPositiveField(spring.installedHeightMm, "Valve spring installed height");
    validateOptionalPositiveField(spring.seatPressureN, "Valve spring seat pressure");
    validateOptionalPositiveField(spring.openPressureN, "Valve spring open pressure");
    validateOptionalPositiveField(spring.coilBindHeightMm, "Valve spring coil-bind height");
  }
  const followerLinks = new Set<string>();
  for (const follower of train.followers) {
    validateEngineInternalComponent(follower, "Valve follower", ids);
    if (!valveIds.has(follower.valveInstanceId) || followerLinks.has(follower.valveInstanceId)) {
      throw new Error("Each valve follower must reference one unique existing valve.");
    }
    followerLinks.add(follower.valveInstanceId);
    validateEngineDataField(follower.effectiveRatio, "Valve follower effective ratio", (value, label) => {
      if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 3) {
        throw new Error(`${label} must be greater than zero and no more than 3.`);
      }
    });
  }
  validateOptionalPositiveField(train.camshaftAssembly.lobeCount, "Camshaft lobe count");
  if (springLinks.size !== expectedValves || followerLinks.size !== expectedValves) {
    throw new Error("Every valve must have exactly one spring and one follower.");
  }
}

function validateEngineInternals(engine: EngineSpec): void {
  const internals = engine.internals;
  if (internals === undefined) return;

  if (!internals || typeof internals !== "object"
    || !Array.isArray(internals.pistons)
    || !Array.isArray(internals.connectingRods)
    || !Array.isArray(internals.mainBearings)
    || !Array.isArray(internals.rodBearings)) {
    throw new Error("Engine internals must define all component groups as valid objects or arrays.");
  }
  const cylinderCount = engine.geometry.cylinders;
  if (internals.pistons.length !== cylinderCount) {
    throw new Error("Engine internals must contain exactly one piston per cylinder.");
  }
  if (internals.connectingRods.length !== cylinderCount) {
    throw new Error("Engine internals must contain exactly one connecting rod per cylinder.");
  }
  if (internals.rodBearings.length !== cylinderCount) {
    throw new Error("Engine internals must contain exactly one rod-bearing set per cylinder.");
  }
  if (internals.mainBearings.length < 2) {
    throw new Error("Engine internals must define at least two main-bearing instances.");
  }

  const instanceIds = new Set<string>();
  validateEngineInternalComponent(internals.block, "Engine block", instanceIds);
  validateEngineInternalComponent(internals.crankshaft, "Crankshaft", instanceIds);
  internals.pistons.forEach((component, index) => {
    const label = `Piston ${index + 1}`;
    validateEngineInternalComponent(component, label, instanceIds);
    validateEngineDataField(component.crownVolumeDeltaCc, `${label} crown volume delta`, (value, fieldLabel) => {
      if (typeof value !== "number" || !Number.isFinite(value) || value < -50 || value > 50) {
        throw new Error(`${fieldLabel} must be finite and between -50 and 50 cc.`);
      }
    });
    validateOptionalPositiveField(component.maximumAxialLoadN, `${label} maximum axial load`);
    validateOptionalPositiveField(component.compressionHeightMm, `${label} compression height`);
    validateOptionalPositiveField(component.wristPinDiameterMm, `${label} wrist-pin diameter`);
  });
  internals.connectingRods.forEach((component, index) => {
    const label = `Connecting rod ${index + 1}`;
    validateEngineInternalComponent(component, label, instanceIds);
    validateOptionalPositiveField(component.maximumTensileLoadN, `${label} maximum tensile load`);
    validateOptionalPositiveField(component.maximumCompressiveLoadN, `${label} maximum compressive load`);
    validateOptionalPositiveField(component.centerToCenterLengthMm, `${label} centre-to-centre length`);
    validateOptionalPositiveField(component.bigEndBoreMm, `${label} big-end bore`);
    validateOptionalPositiveField(component.smallEndBoreMm, `${label} small-end bore`);
  });
  internals.mainBearings.forEach((component, index) => {
    const label = `Main bearing ${index + 1}`;
    validateEngineInternalComponent(component, label, instanceIds);
    validateOptionalPositiveField(component.journalDiameterMm, `${label} journal diameter`);
    validateOptionalPositiveField(component.oilClearanceMm, `${label} oil clearance`);
    validateOptionalPositiveField(component.bearingWidthMm, `${label} bearing width`);
  });
  internals.rodBearings.forEach((component, index) => {
    const label = `Rod bearing ${index + 1}`;
    validateEngineInternalComponent(component, label, instanceIds);
    validateOptionalPositiveField(component.journalDiameterMm, `${label} journal diameter`);
    validateOptionalPositiveField(component.oilClearanceMm, `${label} oil clearance`);
    validateOptionalPositiveField(component.bearingWidthMm, `${label} bearing width`);
  });
  validateOptionalPositiveField(internals.crankshaft.strokeMm, "Crankshaft stroke");
  if (internals.crankshaft.strokeMm
    && Math.abs(internals.crankshaft.strokeMm.value - engine.geometry.strokeMm) > 0.5) {
    throw new Error("Crankshaft stroke must match the installed engine geometry within 0.5 mm.");
  }
  validateOptionalPositiveField(internals.crankshaft.mainJournalDiameterMm, "Crankshaft main-journal diameter");
  validateOptionalPositiveField(internals.crankshaft.rodJournalDiameterMm, "Crankshaft rod-journal diameter");
  validateOptionalPositiveField(internals.crankshaft.rotationalInertiaKgM2, "Crankshaft rotational inertia");
  internals.connectingRods.forEach((rod, index) => {
    validateOptionalPositiveField(rod.rotatingMassKg, `Connecting rod ${index + 1} rotating mass`);
    validateOptionalPositiveField(rod.reciprocatingMassKg, `Connecting rod ${index + 1} reciprocating mass`);
    if (rod.massKg && rod.rotatingMassKg && rod.reciprocatingMassKg
      && rod.rotatingMassKg.value + rod.reciprocatingMassKg.value > rod.massKg.value + 1e-9) {
      throw new Error(`Connecting rod ${index + 1} rotating and reciprocating masses cannot exceed total rod mass.`);
    }
    if (rod.massKg && rod.rotatingMassKg && rod.reciprocatingMassKg) {
      const splitMassKg = rod.rotatingMassKg.value + rod.reciprocatingMassKg.value;
      const allowedDifferenceKg = Math.max(0.005, rod.massKg.value * 0.02);
      if (rod.massKg.value - splitMassKg > allowedDifferenceKg) {
        throw new Error(`Connecting rod ${index + 1} mass split must account for the total rod mass within 2%.`);
      }
    }
    if (rod.centerToCenterLengthMm
      && rod.centerToCenterLengthMm.value <= (internals.crankshaft.strokeMm?.value ?? engine.geometry.strokeMm) / 2) {
      throw new Error(`Connecting rod ${index + 1} length must exceed crank throw radius.`);
    }
  });
}

export function validateEngineSpec(engine: EngineSpec): void {
  requireFinitePositive(engine.geometry.cylinders, "Cylinder count");
  requireFinitePositive(engine.geometry.displacementCc, "Displacement");
  requireFinitePositive(engine.geometry.boreMm, "Bore");
  requireFinitePositive(engine.geometry.strokeMm, "Stroke");
  if (!Number.isInteger(engine.geometry.cylinders)) {
    throw new Error("Cylinder count must be an integer.");
  }
  const calculatedDisplacementCc = Math.PI / 4
    * engine.geometry.boreMm ** 2
    * engine.geometry.strokeMm
    * engine.geometry.cylinders / 1_000;
  const displacementError = Math.abs(calculatedDisplacementCc - engine.geometry.displacementCc)
    / engine.geometry.displacementCc;
  if (displacementError > 0.02) {
    throw new Error(
      `Declared displacement (${engine.geometry.displacementCc} cc) differs from bore/stroke calculation (${Math.round(calculatedDisplacementCc)} cc) by more than 2%.`,
    );
  }
  requireRange(engine.geometry.compressionRatio, 4, 20, "Compression ratio");
  requireFinitePositive(engine.geometry.idleRpm, "Idle RPM");
  requireFinitePositive(engine.geometry.redlineRpm, "Redline RPM");

  if (engine.geometry.redlineRpm <= engine.geometry.idleRpm) {
    throw new Error("Redline RPM must be greater than idle RPM.");
  }
  validateEngineInternals(engine);
  validateEngineValvetrain(engine);
  validateOptionalPositiveField(engine.flywheelAndAccessoriesInertiaKgM2, "Flywheel and accessories rotational inertia");
  const mechanicalLimits = resolveEngineMechanicalLimits(engine);
  if (mechanicalLimits.maximumRpm < engine.geometry.idleRpm + 500) {
    throw new Error("An engine internal component RPM limit must be at least 500 RPM above idle.");
  }
  if (engine.induction === "turbocharged" && !engine.turbocharger) {
    throw new Error("A turbocharged engine must define a turbocharger.");
  }

  requireFinitePositive(engine.naturallyAspiratedBMEPBar, "Naturally aspirated BMEP");
  requireFinitePositive(engine.maximumBMEPBar, "Maximum BMEP");
  requireFinitePositive(engine.peakVolumetricEfficiency, "Peak volumetric efficiency");
  requireFinitePositive(engine.peakVolumetricEfficiencyRpm, "Peak VE RPM");
  requireFinitePositive(engine.cylinderHead.maxFlowCfmPerCylinder, "Cylinder-head flow");
  requireFinitePositive(engine.cylinderHead.valveCountPerCylinder, "Valve count per cylinder");
  requireFinitePositive(engine.camshaft.intakeDurationAt050Deg, "Intake cam duration");
  requireFinitePositive(engine.camshaft.exhaustDurationAt050Deg, "Exhaust cam duration");
  requireFinitePositive(engine.camshaft.intakeValveLiftMm, "Intake valve lift");
  requireFinitePositive(engine.camshaft.exhaustValveLiftMm, "Exhaust valve lift");
  requireRange(engine.camshaft.lobeSeparationAngleDeg, 80, 140, "Cam lobe separation angle");
  requireRange(engine.condition.health, 0, 1, "Engine health");
  if (engine.factoryOutputCalibration) {
    requireFinitePositive(engine.factoryOutputCalibration.ratedPeakPowerHp, "Factory-rated peak power");
    requireFinitePositive(engine.factoryOutputCalibration.ratedPeakTorqueNm, "Factory-rated peak torque");
    requireFinitePositive(engine.factoryOutputCalibration.torqueScale, "Factory dyno torque scale");
    requireFinitePositive(engine.factoryOutputCalibration.referenceRpm, "Factory dyno reference RPM");
    requireRange(engine.factoryOutputCalibration.rpmExponent, -32, 32, "Factory dyno RPM exponent");
  }
  if (!Number.isFinite(engine.condition.oilTemperatureC) || !Number.isFinite(engine.condition.coolantTemperatureC)) {
    throw new Error("Engine temperatures must be finite numbers.");
  }
  requireRange(engine.fuelSystem.maxDutyCycle, 0.1, 1, "Injector duty cycle");
  requireFinitePositive(engine.fuelSystem.injectorCount, "Injector count");
  requireFinitePositive(engine.fuelSystem.injectorFlowCcMin, "Injector flow");
  requireFinitePositive(engine.fuelSystem.fuelDensityKgL, "Fuel density");
  if (engine.fuelSystem.injectorRatedPressureKpa !== undefined) {
    requireRange(engine.fuelSystem.injectorRatedPressureKpa, 100, 1_000, "Injector rated differential pressure");
  }
  if (engine.fuelSystem.injectorDifferentialPressureKpa !== undefined) {
    requireRange(engine.fuelSystem.injectorDifferentialPressureKpa, 100, 1_000, "Injector differential pressure");
  }
  if (engine.turbocharger?.chokeMassFlowKgS !== undefined) {
    requireFinitePositive(engine.turbocharger.chokeMassFlowKgS, "Compressor choke flow");
  }
  if (engine.turbocharger?.turbineFlowCapacityKgS !== undefined) {
    requireFinitePositive(engine.turbocharger.turbineFlowCapacityKgS, "Turbine exhaust-flow capacity");
  }
  if (engine.turbocharger?.turbineEfficiency !== undefined) {
    requireRange(engine.turbocharger.turbineEfficiency, 0.2, 0.9, "Turbine efficiency");
  }
  if (engine.turbocharger?.turbineExpansionRatio !== undefined) {
    requireRange(engine.turbocharger.turbineExpansionRatio, 1.05, 5, "Turbine expansion ratio");
  }
  if (engine.turbocharger?.shaftInertiaKgM2 !== undefined) {
    requireRange(engine.turbocharger.shaftInertiaKgM2, 1e-7, 0.01, "Turbo shaft inertia");
  }
  if (engine.turbocharger?.maximumShaftSpeedRpm !== undefined) {
    requireRange(engine.turbocharger.maximumShaftSpeedRpm, 20_000, 300_000, "Maximum turbo shaft speed");
  }
  if (engine.turbocharger?.shaftInertiaKgM2 !== undefined
    && (engine.turbocharger.turbineEfficiency === undefined
      || engine.turbocharger.turbineExpansionRatio === undefined)) {
    throw new Error("Energy-based turbo spool requires turbine efficiency and expansion ratio.");
  }
  for (const [key, value] of Object.entries(engine.airPath ?? {})) requireFinitePositive(value, `Air path ${key}`);
  for (const [key, value] of Object.entries(engine.cooling ?? {})) requireFinitePositive(value, `Cooling ${key}`);
  if (engine.fuelSystem.injectorDeadTimeMs !== undefined) {
    requireRange(engine.fuelSystem.injectorDeadTimeMs, 0, 5, "Injector dead time");
  }
  if (engine.fuelSystem.pumpFlowLph !== undefined) {
    requireFinitePositive(engine.fuelSystem.pumpFlowLph, "Fuel pump flow");
  }
  requireFinitePositive(engine.fuelSystem.stoichiometricAfr, "Stoichiometric AFR");
  requireRange(engine.fuelSystem.targetLambda, 0.5, 1.2, "Fuel-system reference lambda");

  requireRange(engine.ecu.targetLambda, 0.65, 1.10, "ECU target lambda");
  requireRange(engine.ecu.highLoadIgnitionAdvanceDeg, 5, 40, "High-load ignition advance");
  if (engine.ecu.revLimiterRpm < engine.geometry.idleRpm + 500
    || engine.ecu.revLimiterRpm > mechanicalLimits.maximumRpm) {
    throw new Error("ECU rev limiter must be at least 500 RPM above idle and cannot exceed the lowest mechanical component RPM limit.");
  }
  if (engine.ecu.launchControlRpm < engine.geometry.idleRpm
    || engine.ecu.launchControlRpm >= engine.ecu.revLimiterRpm) {
    throw new Error("Launch-control RPM must be at or above idle and below the ECU rev limiter.");
  }

  if (engine.turbocharger) {
    requireRange(engine.ecu.boostTargetBar, 0, engine.turbocharger.maxBoostBar, "ECU boost target");
  } else if (engine.ecu.boostTargetBar !== 0) {
    throw new Error("Naturally aspirated engines must have a zero ECU boost target.");
  }

  if (engine.turbocharger) {
    requireRange(engine.turbocharger.maxBoostBar, 0, 4, "Maximum boost");
    requireRange(engine.turbocharger.compressorEfficiency, 0.4, 0.9, "Compressor efficiency");
    requireRange(engine.turbocharger.intercoolerEffectiveness, 0, 1, "Intercooler effectiveness");
    const compressorMap = engine.turbocharger.compressorMap;
    if (compressorMap !== undefined) {
      if (compressorMap.points.length < 2) {
        throw new Error("Compressor map requires at least two pressure-ratio samples.");
      }
      let previousPressureRatio = 0;
      for (const [index, point] of compressorMap.points.entries()) {
        requireRange(point.pressureRatio, 1, 6, `Compressor map pressure ratio ${index}`);
        requireRange(point.surgeCorrectedMassFlowKgS, 0.001, 2, `Compressor map surge flow ${index}`);
        requireRange(point.chokeCorrectedMassFlowKgS, 0.002, 3, `Compressor map choke flow ${index}`);
        requireRange(point.peakEfficiency, 0.35, 0.9, `Compressor map efficiency ${index}`);
        if (point.pressureRatio <= previousPressureRatio
          || point.chokeCorrectedMassFlowKgS <= point.surgeCorrectedMassFlowKgS) {
          throw new Error("Compressor map samples must have increasing pressure ratios and choke flow above surge flow.");
        }
        previousPressureRatio = point.pressureRatio;
      }
    }
    if (engine.turbocharger.boostRiseTimeS !== undefined) {
      requireRange(engine.turbocharger.boostRiseTimeS, 0.05, 3, "Turbo boost rise time");
    }
    if (engine.turbocharger.boostDecayTimeS !== undefined) {
      requireRange(engine.turbocharger.boostDecayTimeS, 0.03, 2, "Turbo boost decay time");
    }
    if (engine.turbocharger.wastegateResponseTimeS !== undefined) {
      requireRange(engine.turbocharger.wastegateResponseTimeS, 0.02, 1, "Wastegate response time");
    }
    if (engine.turbocharger.wastegateControlBandBar !== undefined) {
      requireRange(engine.turbocharger.wastegateControlBandBar, 0.02, 0.5, "Wastegate control band");
    }
    if (engine.turbocharger.fullBoostRpm <= engine.turbocharger.boostStartRpm) {
      throw new Error("Full-boost RPM must be greater than boost-start RPM.");
    }
  }
}

export function validateVehicleSpec(vehicle: VehicleSpec): void {
  validateEngineSpec(vehicle.engine);
  requireFinitePositive(vehicle.chassis.curbMassKg, "Curb mass");
  requireFinitePositive(vehicle.chassis.driverMassKg, "Driver mass");
  if (vehicle.chassis.wheelbaseMm !== undefined) {
    requireRange(vehicle.chassis.wheelbaseMm, 1_800, 3_500, "Wheelbase");
  }
  if (vehicle.chassis.centerOfGravityHeightMm !== undefined) {
    requireRange(vehicle.chassis.centerOfGravityHeightMm, 250, 1_000, "Center-of-gravity height");
  }
  requireFinitePositive(vehicle.chassis.frontalAreaM2, "Frontal area");
  if (!Number.isFinite(vehicle.chassis.fuelMassKg) || vehicle.chassis.fuelMassKg < 0) {
    throw new Error("Fuel mass cannot be negative.");
  }
  requireRange(vehicle.chassis.frontWeightDistribution, 0.3, 0.8, "Front weight distribution");
  requireRange(vehicle.chassis.dragCoefficient, 0.1, 1.5, "Drag coefficient");
  requireRange(vehicle.chassis.rollingResistanceCoefficient, 0.001, 0.1, "Rolling resistance coefficient");
  requireRange(vehicle.transmission.drivetrainEfficiency, 0.5, 1, "Drivetrain efficiency");
  requireFinitePositive(vehicle.transmission.finalDriveRatio, "Final-drive ratio");
  requireFinitePositive(vehicle.transmission.clutchTorqueCapacityNm, "Clutch torque capacity");
  requireRange(vehicle.transmission.clutchHealth, 0, 1, "Clutch health");
  requireRange(vehicle.transmission.transmissionHealth, 0, 1, "Transmission health");

  if (vehicle.transmission.gearRatios.length < 2) {
    throw new Error("A transmission must have at least two forward gear ratios.");
  }
  vehicle.transmission.gearRatios.forEach((ratio, index) => {
    requireFinitePositive(ratio, `Gear ${index + 1} ratio`);
    if (index > 0 && ratio >= vehicle.transmission.gearRatios[index - 1]) {
      throw new Error("Forward gear ratios must descend from first gear to top gear.");
    }
  });

  for (const [position, tire] of [["Front", vehicle.frontTires], ["Rear", vehicle.rearTires]] as const) {
    requireFinitePositive(tire.widthMm, `${position} tire width`);
    requireFinitePositive(tire.aspectRatio, `${position} tire aspect ratio`);
    requireFinitePositive(tire.rimDiameterIn, `${position} rim diameter`);
    requireFinitePositive(tire.pressureKpa, `${position} tire pressure`);
    requireFinitePositive(tire.frictionCoefficient, `${position} tire friction coefficient`);
    requireRange(tire.treadHealth, 0, 1, `${position} tire health`);
    if (!Number.isFinite(tire.temperatureC)) {
      throw new Error(`${position} tire temperature must be finite.`);
    }
  }
}

const checkedEngines = new WeakSet<EngineSpec>();
const checkedVehicles = new WeakSet<VehicleSpec>();

/**
 * For code that runs on every physics step: a spec is checked once per object.
 * Specs are never edited in place after they have been built.
 */
export function assertEngineSpecOnce(engine: EngineSpec): void {
  if (checkedEngines.has(engine)) return;
  validateEngineSpec(engine);
  checkedEngines.add(engine);
}

export function assertVehicleSpecOnce(vehicle: VehicleSpec): void {
  if (checkedVehicles.has(vehicle)) return;
  validateVehicleSpec(vehicle);
  checkedVehicles.add(vehicle);
}
