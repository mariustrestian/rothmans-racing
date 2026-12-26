import type { EngineSpec, VehicleSpec } from "./types.js";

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
  requireFinitePositive(engine.fuelSystem.stoichiometricAfr, "Stoichiometric AFR");
  requireRange(engine.fuelSystem.targetLambda, 0.5, 1.2, "Fuel-system reference lambda");

  requireRange(engine.ecu.targetLambda, 0.65, 1.10, "ECU target lambda");
  requireRange(engine.ecu.highLoadIgnitionAdvanceDeg, 5, 40, "High-load ignition advance");
  if (engine.ecu.revLimiterRpm < engine.geometry.idleRpm + 500
    || engine.ecu.revLimiterRpm > engine.geometry.redlineRpm) {
    throw new Error("ECU rev limiter must be at least 500 RPM above idle and cannot exceed the mechanical redline.");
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
    if (engine.turbocharger.boostRiseTimeS !== undefined) {
      requireRange(engine.turbocharger.boostRiseTimeS, 0.05, 3, "Turbo boost rise time");
    }
    if (engine.turbocharger.boostDecayTimeS !== undefined) {
      requireRange(engine.turbocharger.boostDecayTimeS, 0.03, 2, "Turbo boost decay time");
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
