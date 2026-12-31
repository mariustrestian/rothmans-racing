import { withTuningReserve } from "./tuningReserve.js";
import { createEngineDynoCurve } from "./engineSimulation.js";
import { stockCooling } from "./engineThermal.js";
import type {
  CamshaftSpec,
  CylinderHeadSpec,
  EngineECUSettings,
  NitrousSpec,
  TireSpec,
  EngineSpec,
  FuelSystemSpec,
  InductionType,
  TurbochargerSpec,
  VehicleSpec,
} from "./types.js";
import { validateVehicleSpec } from "./validation.js";

/** One slot per category: fitting a part replaces whatever occupied the slot. */
export type EnginePartCategory =
  | "induction"
  | "nitrous"
  | "intake"
  | "exhaust"
  | "fuel-system"
  | "fuel-pump"
  | "intercooler"
  | "radiator"
  | "oil-cooler"
  | "camshaft"
  | "cylinder-head"
  | "bottom-end"
  | "flywheel"
  | "clutch"
  | "gearbox"
  | "tyres"
  | "weight"
  | "displacement"
  | "compression"
  | "valvetrain"
  | "crankshaft"
  | "water-injection"
  | "coolant-fan"
  | "water-pump"
  | "oil-system"
  | "driveline"
  | "differential"
  | "torque-converter"
  | "boost-control"
  | "wheels"
  | "hood"
  | "seats"
  | "glazing"
  | "battery"
  | "aero"
  | "springs"
  | "weight-balance"
  | "bearings";

export interface EnginePartCompatibility {
  induction?: InductionType[];
  minDisplacementCc?: number;
  maxDisplacementCc?: number;
  minCylinders?: number;
  maxCylinders?: number;
  /** Spark-ignition engines only. */
  petrolOnly?: boolean;
  /** Needs a conventional automatic. */
  torqueConverter?: boolean;
}

export interface EnginePartEffects {
  maximumBMEPBar?: number;
  peakVolumetricEfficiency?: number;
  peakVolumetricEfficiencyMultiplier?: number;
  peakVolumetricEfficiencyRpm?: number;
  cylinderHead?: Partial<CylinderHeadSpec>;
  camshaft?: Partial<CamshaftSpec>;
  camshaftUpgrade?: { durationDeg: number; liftMultiplier: number; peakRpmShift: number };
  fuelSystem?: Partial<FuelSystemSpec>;
  turbocharger?: Partial<TurbochargerSpec>;
  /** Fits forced induction to a naturally aspirated engine. */
  forcedInduction?: TurbochargerSpec;
  /** Two or four small turbochargers, sized against whatever the engine had. */
  multiTurbo?: MultiTurboSetup;
  displacement?: { multiplier: number; dimension: "boreMm" | "strokeMm" };
  compressionRatioDelta?: number;
  /** Raises both the redline and the limiter. */
  revLimitBonusRpm?: number;
  /** Added to the intercooler's effectiveness. */
  chargeCoolingBonus?: number;
  drivetrainEfficiencyBonus?: number;
  /** Multiplies the time boost takes to build. */
  boostRiseMultiplier?: number;
  /** Changes to the body and suspension, relative to the factory car. */
  chassis?: {
    dragCoefficient?: number; rollingResistance?: number; centerOfGravityHeight?: number;
    /** Added to the front share of the weight; negative moves weight rearwards. */
    frontWeightShift?: number;
  };
  tractionMultiplier?: number;
  torqueConverter?: { pumpTorqueMultiplier: number; stallTorqueRatioBonus: number };
  /** ECU base map shipped with the part. */
  ecu?: Partial<EngineECUSettings>;
  flowMultiplier?: number;
  intakeCapacityMultiplier?: number;
  exhaustCapacityMultiplier?: number;
  inertiaMultiplier?: number;
  nitrous?: NitrousSpec;
  clutchCapacityMultiplier?: number;
  /** Multipliers over the factory cooling system. */
  cooling?: Partial<NonNullable<EngineSpec["cooling"]>>;
  shiftTimeMultiplier?: number;
  tyres?: Pick<TireSpec, "compound" | "frictionCoefficient" | "pressureKpa">;
}

export interface MultiTurboSetup {
  /** Boost on an engine that had none. */
  boostBar: number;
  /** Added to the factory boost of an engine that was already turbocharged. */
  addedBoostBar: number;
  /** Equivalent inertia of all rotors together. */
  shaftInertiaKgM2: number;
  /** Where boost starts and is complete, as shares of the redline. */
  startShare: number;
  fullShare: number;
  compressorEfficiency: number;
  intercoolerEffectiveness: number;
  boostRiseTimeS: number;
  maximumBMEPBar: number;
}

export interface EnginePartDefinition {
  id: string;
  /** Story hardware: never sold, shown only on a car that already owns it. */
  unique?: boolean;
  /** Physical installation slot; defaults to category for legacy catalogue entries. */
  slotId?: string;
  name: string;
  manufacturer: string;
  category: EnginePartCategory;
  description: string;
  technicalEffect: string;
  /** Added or removed mass relative to the factory component. */
  weightDeltaKg: number;
  /** Indicative catalogue value; the prototype build does not charge money yet. */
  referencePriceCredits: number;
  compatibility: EnginePartCompatibility;
  effects: EnginePartEffects;
}

export interface EnginePartCompatibilityResult {
  compatible: boolean;
  reason?: string;
}

export interface VehicleBuildResult {
  vehicle: VehicleSpec;
  installedPartIds: string[];
  installedParts: EnginePartDefinition[];
  addedMassKg: number;
  referencePartsValueCredits: number;
}

const TURBO_ONLY: EnginePartCompatibility = {
  induction: ["turbocharged"],
  minDisplacementCc: 1_400,
  maxDisplacementCc: 4_000,
  minCylinders: 4,
  maxCylinders: 8,
};
const NA_ONLY: EnginePartCompatibility = { induction: ["naturally-aspirated"] };
const ANY: EnginePartCompatibility = {};
/** Heads, cams, internals and injectors exist for everything from a small four to a V10. */
const PISTON_ENGINE: EnginePartCompatibility = {
  minDisplacementCc: 1_300,
  maxDisplacementCc: 7_000,
  minCylinders: 4,
  maxCylinders: 12,
};
const PETROL_ENGINE: EnginePartCompatibility = { ...PISTON_ENGINE, petrolOnly: true };
const BOOSTED: EnginePartCompatibility = { induction: ["turbocharged"], minCylinders: 4 };

/**
 * Estimated rotating-assembly data for the aftermarket turbos; no maker's figures.
 * It switches on the shaft-energy spool model and the wastegate.
 */
function spool(shaftInertiaKgM2: number) {
  return { shaftInertiaKgM2, turbineEfficiency: 0.65, turbineExpansionRatio: 2,
    wastegateResponseTimeS: 0.08 };
}

/** A sparse estimated map around the unit's choke flow: surge rises with pressure ratio. */
function compressorMap(chokeKgS: number, peakEfficiency: number) {
  const point = (pressureRatio: number, surgeShare: number, chokeShare: number) => ({
    pressureRatio, peakEfficiency,
    surgeCorrectedMassFlowKgS: chokeKgS * surgeShare,
    chokeCorrectedMassFlowKgS: chokeKgS * chokeShare,
  });
  return { points: [point(1.2, 0.04, 0.9), point(1.8, 0.12, 1), point(2.6, 0.22, 1)] };
}

export const ENGINE_PART_CATALOG: readonly EnginePartDefinition[] = [
  {
    id: "turbo-gtx2867r",
    name: "GTX2867R Turbocharger",
    manufacturer: "Garrett-style performance unit",
    category: "induction",
    description: "A larger ball-bearing turbocharger aimed at strong mid- and high-rpm airflow. It trades some response for a higher airflow ceiling.",
    technicalEffect: "1.25 bar target boost · 0.77 compressor efficiency · later spool",
    weightDeltaKg: 3.8,
    referencePriceCredits: 5_200,
    compatibility: { ...TURBO_ONLY, minDisplacementCc: 1_800 },
    effects: {
      turbocharger: { ...spool(8e-05), compressorMap: compressorMap(0.4, 0.77),
        maxBoostBar: 1.25,
        boostStartRpm: 2_350,
        fullBoostRpm: 4_150,
        compressorEfficiency: 0.77, chokeMassFlowKgS: 0.40,
      },
    },
  },
  {
    id: "injectors-750cc", slotId: "injectors",
    name: "750 cc/min Injector Set",
    manufacturer: "Rothmans Parts Lab",
    category: "fuel-system",
    description: "A matched injector set with more fuel-flow headroom for higher boost and richer full-load mixtures.",
    technicalEffect: "750 cc/min per injector · factory duty-cycle ceiling retained",
    weightDeltaKg: 0.4,
    referencePriceCredits: 650,
    compatibility: PISTON_ENGINE,
    effects: {
      fuelSystem: { injectorFlowCcMin: 750 },
    },
  },
  {
    id: "fuel-pump-340",
    name: "340 L/h Fuel Pump",
    manufacturer: "Rothmans Parts Lab",
    category: "fuel-pump",
    description: "A larger in-tank pump that keeps big injectors supplied.",
    technicalEffect: "340 L/h delivery at rail pressure",
    weightDeltaKg: 0.6,
    referencePriceCredits: 450,
    compatibility: {},
    effects: { fuelSystem: { pumpFlowLph: 340 } },
  },
  {
    id: "fuel-pump-600",
    name: "600 L/h Twin Pump",
    manufacturer: "Rothmans Parts Lab",
    category: "fuel-pump",
    description: "Twin pumps for high-boost builds.",
    technicalEffect: "600 L/h delivery at rail pressure",
    weightDeltaKg: 2.2,
    referencePriceCredits: 1100,
    compatibility: {},
    effects: { fuelSystem: { pumpFlowLph: 600 } },
  },
  {
    id: "front-mount-intercooler",
    name: "High-Flow Front-Mount Intercooler",
    manufacturer: "Rothmans Parts Lab",
    category: "intercooler",
    description: "A larger core improves charge-air heat rejection under sustained boost. It does not create boost by itself.",
    technicalEffect: "Intercooler effectiveness: 0.72 → 0.86",
    weightDeltaKg: 5.6,
    referencePriceCredits: 1500,
    compatibility: BOOSTED,
    effects: {
      turbocharger: { intercoolerEffectiveness: 0.86 },
    },
  },
  {
    id: "radiator-aluminium", name: "Aluminium Radiator", manufacturer: "Rothmans Parts Lab", category: "radiator",
    description: "A thicker core with more coolant", technicalEffect: "Radiator +50% · coolant capacity +20%",
    weightDeltaKg: 2.5, referencePriceCredits: 600, compatibility: ANY,
    effects: { cooling: { radiatorKwPerK: 1.5, coolantCapacityKjPerK: 1.2 } },
  },
  {
    id: "oil-cooler", name: "Oil Cooler", manufacturer: "Rothmans Parts Lab", category: "oil-cooler",
    description: "An extra oil core and more oil", technicalEffect: "Oil heat exchange +80% · oil capacity +35%",
    weightDeltaKg: 3, referencePriceCredits: 450, compatibility: ANY,
    effects: { cooling: { oilCoolerKwPerK: 1.8, oilCapacityKjPerK: 1.35 } },
  },
  {
    id: "stage-2-camshafts",
    name: "Stage 2 Camshaft Set",
    manufacturer: "Rothmans Parts Lab",
    category: "camshaft",
    description: "Longer duration and additional lift move the engine's breathing range upward. Low-rpm drivability may become less civilised.",
    technicalEffect: "+10° duration · +12% lift · VE peak +500 rpm",
    weightDeltaKg: 0.9,
    referencePriceCredits: 1_250,
    compatibility: PISTON_ENGINE,
    // Relative to the factory cam, so a grind never undoes a sportier stock one.
    effects: {
      camshaftUpgrade: { durationDeg: 10, liftMultiplier: 1.12, peakRpmShift: 500 },
      peakVolumetricEfficiencyMultiplier: 1.02,
    },
  },
  {
    id: "ported-cylinder-head",
    name: "Ported 4-Valve Cylinder Head",
    manufacturer: "Rothmans Parts Lab",
    category: "cylinder-head",
    description: "Port and chamber work increases measured intake-port flow. The gain depends on camshaft timing and engine speed.",
    technicalEffect: "Port flow +15%",
    weightDeltaKg: 2.7,
    referencePriceCredits: 2600,
    compatibility: PISTON_ENGINE,
    effects: {
      flowMultiplier: 1.15,
      peakVolumetricEfficiencyMultiplier: 1.03,
    },
  },
  {
    id: "forged-bottom-end",
    name: "Forged Piston & Connecting-Rod Kit",
    manufacturer: "Rothmans Parts Lab",
    category: "bottom-end",
    description: "Forged pistons and stronger connecting rods raise the prototype engine's modelled mechanical load ceiling. Correct clearances and calibration are still required.",
    technicalEffect: "Modelled maximum BMEP: 20 → 24 bar",
    weightDeltaKg: 1.8,
    referencePriceCredits: 2_600,
    compatibility: PISTON_ENGINE,
    effects: { maximumBMEPBar: 24 },
  },
  {
    id: "turbo-stage-1", name: "Stage 1 Turbo", manufacturer: "Rothmans Parts Lab", category: "induction",
    description: "Bigger compressor wheel for the factory turbo engine", technicalEffect: "Bigger compressor wheel for the factory turbo engine",
    weightDeltaKg: 1.5, referencePriceCredits: 3700, compatibility: { induction: ["turbocharged"], maxDisplacementCc: 1_700 },
    effects: {
      turbocharger: { ...spool(4e-05), maxBoostBar: 1.6, boostStartRpm: 1400, fullBoostRpm: 2100, compressorEfficiency: 0.73, boostRiseTimeS: 0.35 },
      fuelSystem: { injectorFlowCcMin: 360 },
      ecu: { boostTargetBar: 1.6, targetLambda: 1.05 },
      maximumBMEPBar: 27,
    },
  },
  {
    id: "turbo-stage-2", name: "Stage 2 Turbo", manufacturer: "Rothmans Parts Lab", category: "induction",
    description: "Hybrid turbo with a high boost ceiling", technicalEffect: "Hybrid turbo with a high boost ceiling",
    weightDeltaKg: 3, referencePriceCredits: 6400, compatibility: { induction: ["turbocharged"], maxDisplacementCc: 1_700 },
    effects: {
      turbocharger: { ...spool(6e-05), maxBoostBar: 2.1, boostStartRpm: 1700, fullBoostRpm: 2600, compressorEfficiency: 0.73 },
      fuelSystem: { injectorFlowCcMin: 460 },
      ecu: { boostTargetBar: 2.1, targetLambda: 1.05 },
      maximumBMEPBar: 32,
    },
  },
  {
    id: "turbo-kit-street", name: "Street Turbo Kit", manufacturer: "Rothmans Parts Lab", category: "induction",
    description: "Turbo conversion with a modest spool", technicalEffect: "Turbo conversion with a modest spool",
    weightDeltaKg: 18, referencePriceCredits: 7000, compatibility: NA_ONLY,
    effects: {
      forcedInduction: { ...spool(4e-05), maxBoostBar: 0.55, boostStartRpm: 2200, fullBoostRpm: 3600,
        compressorEfficiency: 0.72, boostRiseTimeS: 0.35, intercoolerEffectiveness: 0.6 },
      fuelSystem: { injectorFlowCcMin: 360 },
      ecu: { boostTargetBar: 0.55, targetLambda: 0.82, highLoadIgnitionAdvanceDeg: 21 },
      maximumBMEPBar: 19,
    },
  },
  {
    id: "turbo-kit-race", name: "Race Turbo Kit", manufacturer: "Rothmans Parts Lab", category: "induction",
    description: "Large turbo, late but violent boost", technicalEffect: "Large turbo, late but violent boost",
    weightDeltaKg: 24, referencePriceCredits: 9500, compatibility: NA_ONLY,
    effects: {
      forcedInduction: { ...spool(0.0001), maxBoostBar: 1.0, boostStartRpm: 3000, fullBoostRpm: 4600,
        compressorEfficiency: 0.75, boostRiseTimeS: 0.7, intercoolerEffectiveness: 0.7 },
      fuelSystem: { injectorFlowCcMin: 560 },
      ecu: { boostTargetBar: 1.0, targetLambda: 0.8, highLoadIgnitionAdvanceDeg: 18 },
      maximumBMEPBar: 24,
    },
  },
  {
    id: "supercharger-roots", name: "Roots Supercharger", manufacturer: "Rothmans Parts Lab", category: "induction",
    description: "Instant boost from idle", technicalEffect: "Instant boost from idle",
    weightDeltaKg: 26, referencePriceCredits: 5700, compatibility: NA_ONLY,
    effects: {
      forcedInduction: { maxBoostBar: 0.5, boostStartRpm: 800, fullBoostRpm: 1500,
        compressorEfficiency: 0.62, intercoolerEffectiveness: 0.5, compressor: "roots" },
      fuelSystem: { injectorFlowCcMin: 380 },
      ecu: { boostTargetBar: 0.5, targetLambda: 0.82, highLoadIgnitionAdvanceDeg: 21 },
      maximumBMEPBar: 19,
    },
  },
  {
    id: "supercharger-centrifugal", name: "Centrifugal Supercharger", manufacturer: "Rothmans Parts Lab", category: "induction",
    description: "Boost climbs with engine speed", technicalEffect: "Boost climbs with engine speed",
    weightDeltaKg: 16, referencePriceCredits: 7000, compatibility: NA_ONLY,
    effects: {
      forcedInduction: { maxBoostBar: 0.85, boostStartRpm: 800, fullBoostRpm: 6000,
        compressorEfficiency: 0.74, intercoolerEffectiveness: 0.65, compressor: "centrifugal" },
      fuelSystem: { injectorFlowCcMin: 480 },
      ecu: { boostTargetBar: 0.85, targetLambda: 0.8, highLoadIgnitionAdvanceDeg: 19 },
      maximumBMEPBar: 21,
    },
  },
  {
    id: "nitrous-shot-50", name: "Nitrous 50", manufacturer: "Rothmans Parts Lab", category: "nitrous",
    description: "35 kW shot, 5 seconds", technicalEffect: "35 kW shot, 5 seconds",
    weightDeltaKg: 9, referencePriceCredits: 2700, compatibility: ANY,
    effects: { nitrous: { powerKw: 35, durationS: 5 } },
  },
  {
    id: "nitrous-shot-100", name: "Nitrous 100", manufacturer: "Rothmans Parts Lab", category: "nitrous",
    description: "60 kW shot, 7 seconds", technicalEffect: "60 kW shot, 7 seconds",
    weightDeltaKg: 13, referencePriceCredits: 3400, compatibility: ANY,
    effects: { nitrous: { powerKw: 60, durationS: 7 } },
  },
  {
    id: "nitrous-shot-150", name: "Nitrous 150", manufacturer: "Rothmans Parts Lab", category: "nitrous",
    description: "90 kW shot, 9 seconds", technicalEffect: "90 kW shot, 9 seconds",
    weightDeltaKg: 17, referencePriceCredits: 6500, compatibility: ANY,
    effects: { nitrous: { powerKw: 90, durationS: 9 } },
  },
  {
    id: "cold-air-intake", name: "Cold Air Intake", manufacturer: "Rothmans Parts Lab", category: "intake",
    description: "Cooler, freer intake", technicalEffect: "Cooler, freer intake",
    weightDeltaKg: -1, referencePriceCredits: 800, compatibility: ANY,
    effects: { peakVolumetricEfficiencyMultiplier: 1.035, intakeCapacityMultiplier: 1.4 },
  },
  {
    id: "sport-exhaust", name: "Sport Exhaust", manufacturer: "Rothmans Parts Lab", category: "exhaust",
    description: "Less back pressure", technicalEffect: "Less back pressure",
    weightDeltaKg: -6, referencePriceCredits: 1700, compatibility: ANY,
    effects: { peakVolumetricEfficiencyMultiplier: 1.03, flowMultiplier: 1.05, exhaustCapacityMultiplier: 1.4 },
  },
  {
    id: "forged-race-internals", name: "Race Internals", manufacturer: "Rothmans Parts Lab", category: "bottom-end",
    description: "Survives extreme boost", technicalEffect: "Survives extreme boost",
    weightDeltaKg: 0.5, referencePriceCredits: 5200, compatibility: PISTON_ENGINE,
    effects: { maximumBMEPBar: 34 },
  },
  {
    id: "light-flywheel", name: "Light Flywheel", manufacturer: "Rothmans Parts Lab", category: "flywheel",
    description: "Engine revs faster", technicalEffect: "Engine revs faster",
    weightDeltaKg: -4, referencePriceCredits: 700, compatibility: ANY,
    effects: { inertiaMultiplier: 0.7 },
  },
  {
    id: "clutch-sport", name: "Sport Clutch", manufacturer: "Rothmans Parts Lab", category: "clutch",
    description: "Holds 50 percent more torque", technicalEffect: "Holds 50 percent more torque",
    weightDeltaKg: 0.5, referencePriceCredits: 700, compatibility: ANY,
    effects: { clutchCapacityMultiplier: 1.5 },
  },
  {
    id: "clutch-race", name: "Twin Plate Clutch", manufacturer: "Rothmans Parts Lab", category: "clutch",
    description: "Holds extreme torque", technicalEffect: "Holds extreme torque",
    weightDeltaKg: 1.5, referencePriceCredits: 1800, compatibility: ANY,
    effects: { clutchCapacityMultiplier: 2.4 },
  },
  {
    id: "short-shifter", name: "Sport Gearbox", manufacturer: "Rothmans Parts Lab", category: "gearbox",
    description: "Faster gear changes", technicalEffect: "Faster gear changes",
    weightDeltaKg: 0, referencePriceCredits: 900, compatibility: ANY,
    effects: { shiftTimeMultiplier: 0.7 },
  },
  {
    id: "sequential-gearbox", name: "Sequential Gearbox", manufacturer: "Rothmans Parts Lab", category: "gearbox",
    description: "Near-instant gear changes", technicalEffect: "Near-instant gear changes",
    weightDeltaKg: -8, referencePriceCredits: 3800, compatibility: ANY,
    effects: { shiftTimeMultiplier: 0.35 },
  },
  {
    id: "tyres-sport", name: "Semi Slick Tyres", manufacturer: "Rothmans Parts Lab", category: "tyres",
    description: "More grip", technicalEffect: "More grip",
    weightDeltaKg: 0, referencePriceCredits: 800, compatibility: ANY,
    effects: { tyres: { compound: "semi-slick", frictionCoefficient: 1.02, pressureKpa: 195 } },
  },
  {
    id: "tyres-drag", name: "Drag Radials", manufacturer: "Rothmans Parts Lab", category: "tyres",
    description: "Maximum launch grip", technicalEffect: "Maximum launch grip",
    weightDeltaKg: 2, referencePriceCredits: 2400, compatibility: ANY,
    effects: { tyres: { compound: "drag-radial", frictionCoefficient: 1.18, pressureKpa: 165 } },
  },
  {
    id: "weight-stage-1", name: "Weight Reduction 1", manufacturer: "Rothmans Parts Lab", category: "weight",
    description: "Interior strip-out", technicalEffect: "Interior strip-out",
    weightDeltaKg: -55, referencePriceCredits: 900, compatibility: ANY,
    effects: {},
  },
  {
    id: "weight-stage-2", name: "Weight Reduction 2", manufacturer: "Rothmans Parts Lab", category: "weight",
    description: "Composite panels and bucket seats", technicalEffect: "Composite panels and bucket seats",
    weightDeltaKg: -130, referencePriceCredits: 2800, compatibility: ANY,
    effects: {},
  },

  {
    id: "turbo-small-frame", name: "Small-Frame Ball-Bearing Turbo", manufacturer: "Rothmans Parts Lab", category: "induction",
    description: "A compact turbocharger prioritising response on small-displacement engines over peak airflow.",
    technicalEffect: "0.95 bar ceiling · 0.74 efficiency · 0.28 kg/s choke flow",
    weightDeltaKg: 2.1, referencePriceCredits: 3_400, compatibility: { ...TURBO_ONLY, maxDisplacementCc: 2_000 },
    effects: { turbocharger: { ...spool(3e-05), compressorMap: compressorMap(0.28, 0.74), maxBoostBar: 0.95, boostStartRpm: 1_650, fullBoostRpm: 2_850, compressorEfficiency: 0.74,
      intercoolerEffectiveness: 0.68, boostRiseTimeS: 0.28, chokeMassFlowKgS: 0.28 } },
  },
  {
    id: "turbo-twinscroll", name: "Twin-Scroll Turbo Assembly", manufacturer: "Rothmans Parts Lab", category: "induction",
    description: "A divided turbine housing improves pulse separation on compatible four-cylinder exhaust layouts. Fitment remains an approximation until manifold flange data is available.",
    technicalEffect: "1.35 bar ceiling · 0.76 efficiency · 0.38 kg/s choke flow",
    weightDeltaKg: 4.4, referencePriceCredits: 6_800, compatibility: { ...TURBO_ONLY, minDisplacementCc: 1_800 },
    effects: { turbocharger: { ...spool(5e-05), compressorMap: compressorMap(0.38, 0.76), maxBoostBar: 1.35, boostStartRpm: 2_000, fullBoostRpm: 3_600, compressorEfficiency: 0.76,
      intercoolerEffectiveness: 0.72, boostRiseTimeS: 0.38, chokeMassFlowKgS: 0.38 } },
  },
  {
    id: "injectors-1000cc", slotId: "injectors", name: "1000 cc/min Injector Set", manufacturer: "Rothmans Parts Lab", category: "fuel-system",
    description: "High-flow injectors for builds whose airflow demand exceeds the 750 cc/min set.",
    technicalEffect: "1000 cc/min per injector",
    weightDeltaKg: 0.5, referencePriceCredits: 950, compatibility: PISTON_ENGINE,
    effects: { fuelSystem: { injectorFlowCcMin: 1_000 } },
  },
  {
    id: "injectors-1300cc", slotId: "injectors", name: "1300 cc/min Injector Set", manufacturer: "Rothmans Parts Lab", category: "fuel-system",
    description: "Very high-flow injectors intended for high-output forced-induction configurations.",
    technicalEffect: "1300 cc/min per injector",
    weightDeltaKg: 0.6, referencePriceCredits: 1_450, compatibility: PISTON_ENGINE,
    effects: { fuelSystem: { injectorFlowCcMin: 1_300 } },
  },
  {
    id: "injectors-1600cc", slotId: "injectors", name: "1600 cc/min Injector Set", manufacturer: "Rothmans Parts Lab", category: "fuel-system",
    description: "Large-frame motorsport injectors for high-output builds; the factory injector count and duty-cycle ceiling remain in force.",
    technicalEffect: "1600 cc/min per injector",
    weightDeltaKg: 0.8, referencePriceCredits: 1_950, compatibility: PISTON_ENGINE,
    effects: { fuelSystem: { injectorFlowCcMin: 1_600 } },
  },
  {
    id: "injectors-2000cc", slotId: "injectors", name: "2000 cc/min Injector Set", manufacturer: "Rothmans Parts Lab", category: "fuel-system",
    description: "Very high-capacity motorsport injectors for extreme forced-induction builds; injector latency remains modelled from the engine specification.",
    technicalEffect: "2000 cc/min per injector",
    weightDeltaKg: 1.0, referencePriceCredits: 2_650, compatibility: PISTON_ENGINE,
    effects: { fuelSystem: { injectorFlowCcMin: 2_000 } },
  },
  {
    id: "injectors-2500cc", slotId: "injectors", name: "2500 cc/min Injector Set", manufacturer: "Rothmans Parts Lab", category: "fuel-system",
    description: "High-capacity motorsport injectors for extreme ethanol or high-output forced-induction builds. Factory injector count, dead time and duty-cycle limits remain active.",
    technicalEffect: "2500 cc/min per injector",
    weightDeltaKg: 1.15, referencePriceCredits: 3_250, compatibility: PISTON_ENGINE,
    effects: { fuelSystem: { injectorFlowCcMin: 2_500 } },
  },
  {
    id: "injectors-3000cc", slotId: "injectors", name: "3000 cc/min Injector Set", manufacturer: "Rothmans Parts Lab", category: "fuel-system",
    description: "Extreme-flow motorsport injectors for dedicated high-output builds; injector dead time and duty-cycle limits remain modelled.",
    technicalEffect: "3000 cc/min per injector",
    weightDeltaKg: 1.3, referencePriceCredits: 4_100, compatibility: PISTON_ENGINE,
    effects: { fuelSystem: { injectorFlowCcMin: 3_000 } },
  },
  {
    id: "fuel-pressure-regulator-350", slotId: "fuel-pressure-regulator", name: "Adjustable Fuel Pressure Regulator 3.5 bar", manufacturer: "Rothmans Parts Lab", category: "fuel-system",
    description: "A manifold-referenced regulator set to 350 kPa injector differential pressure. Injector flow rises with the square root of pressure; pump delivery remains capped by its rated flow.",
    technicalEffect: "350 kPa differential pressure · injector flow ×1.080",
    weightDeltaKg: 0.35, referencePriceCredits: 320, compatibility: ANY,
    effects: { fuelSystem: { injectorDifferentialPressureKpa: 350 } },
  },
  {
    id: "fuel-pressure-regulator-400", slotId: "fuel-pressure-regulator", name: "Adjustable Fuel Pressure Regulator 4.0 bar", manufacturer: "Rothmans Parts Lab", category: "fuel-system",
    description: "A manifold-referenced regulator set to 400 kPa injector differential pressure. Higher pressure increases injector flow but does not increase the pump's independently modelled delivery ceiling.",
    technicalEffect: "400 kPa differential pressure · injector flow ×1.155",
    weightDeltaKg: 0.4, referencePriceCredits: 420, compatibility: ANY,
    effects: { fuelSystem: { injectorDifferentialPressureKpa: 400 } },
  },
  {
    id: "fuel-pump-450", name: "450 L/h Brushless Fuel Pump", manufacturer: "Rothmans Parts Lab", category: "fuel-pump",
    description: "A brushless high-flow pump with more delivery headroom than the in-tank 340 L/h unit.",
    technicalEffect: "450 L/h nominal delivery",
    weightDeltaKg: 1.1, referencePriceCredits: 780, compatibility: {},
    effects: { fuelSystem: { pumpFlowLph: 450 } },
  },
  {
    id: "fuel-pump-525", name: "525 L/h Brushless Fuel Pump", manufacturer: "Rothmans Parts Lab", category: "fuel-pump",
    description: "A higher-capacity brushless pump for builds whose injector demand exceeds the 450 L/h class. Rated delivery is a simplified fixed-flow ceiling, not a pressure/voltage curve.",
    technicalEffect: "525 L/h nominal delivery",
    weightDeltaKg: 1.25, referencePriceCredits: 1_050, compatibility: {},
    effects: { fuelSystem: { pumpFlowLph: 525 } },
  },
  {
    id: "fuel-pump-650", name: "650 L/h Brushless Fuel Pump", manufacturer: "Rothmans Parts Lab", category: "fuel-pump",
    description: "An extreme-capacity brushless pump for high-output builds. Rated delivery is a simplified fixed-flow ceiling; real pressure-dependent pump curves are not yet modelled.",
    technicalEffect: "650 L/h nominal delivery",
    weightDeltaKg: 1.55, referencePriceCredits: 1_480, compatibility: {},
    effects: { fuelSystem: { pumpFlowLph: 650 } },
  },
  {
    id: "intercooler-compact", name: "High-Efficiency Compact Intercooler", manufacturer: "Rothmans Parts Lab", category: "intercooler",
    description: "A compact bar-and-plate core improves charge cooling with less mass than the large front-mount unit.",
    technicalEffect: "Intercooler effectiveness: 0.80",
    weightDeltaKg: 3.2, referencePriceCredits: 1_150, compatibility: BOOSTED,
    effects: { turbocharger: { intercoolerEffectiveness: 0.80 } },
  },
  {
    id: "intercooler-pro", name: "Competition Front-Mount Intercooler", manufacturer: "Rothmans Parts Lab", category: "intercooler",
    description: "A larger competition core targets lower charge temperatures during sustained high-load operation.",
    technicalEffect: "Intercooler effectiveness: 0.91",
    weightDeltaKg: 8.4, referencePriceCredits: 1_850, compatibility: BOOSTED,
    effects: { turbocharger: { intercoolerEffectiveness: 0.91 } },
  },
  {
    id: "radiator-competition", name: "Competition Aluminium Radiator", manufacturer: "Rothmans Parts Lab", category: "radiator",
    description: "A larger multi-row radiator raises coolant heat-rejection capacity for repeated runs.",
    technicalEffect: "Radiator capacity ×1.85 · coolant thermal capacity ×1.35",
    weightDeltaKg: 4.1, referencePriceCredits: 1_050, compatibility: ANY,
    effects: { cooling: { radiatorKwPerK: 1.85, coolantCapacityKjPerK: 1.35 } },
  },
  {
    id: "oil-cooler-thermostatic", name: "Thermostatic Oil Cooler Kit", manufacturer: "Rothmans Parts Lab", category: "oil-cooler",
    description: "A thermostatic cooler adds oil heat rejection while avoiding unnecessary overcooling in normal operation. Thermostat behaviour is approximated by the existing thermal model.",
    technicalEffect: "Oil heat exchange ×2.2 · oil capacity ×1.2",
    weightDeltaKg: 3.8, referencePriceCredits: 850, compatibility: ANY,
    effects: { cooling: { oilCoolerKwPerK: 2.2, oilCapacityKjPerK: 1.2 } },
  },
  {
    id: "camshaft-stage-1", name: "Stage 1 Street Camshaft Set", manufacturer: "Rothmans Parts Lab", category: "camshaft",
    description: "A mild cam profile increases valve lift and duration while keeping the powerband closer to the factory range.",
    technicalEffect: "+5° duration · +6% lift · VE peak +180 rpm",
    weightDeltaKg: 0.6, referencePriceCredits: 780, compatibility: PISTON_ENGINE,
    effects: { camshaftUpgrade: { durationDeg: 5, liftMultiplier: 1.06, peakRpmShift: 180 }, peakVolumetricEfficiencyMultiplier: 1.015 },
  },
  {
    id: "camshaft-stage-3", name: "Stage 3 Race Camshaft Set", manufacturer: "Rothmans Parts Lab", category: "camshaft",
    description: "Long-duration, high-lift cam profiles move the useful breathing range upward. Low-speed torque and street manners are sacrificed in this simplified model.",
    technicalEffect: "+18° duration · +18% lift · VE peak +850 rpm",
    weightDeltaKg: 1.1, referencePriceCredits: 2_100, compatibility: PISTON_ENGINE,
    effects: { camshaftUpgrade: { durationDeg: 18, liftMultiplier: 1.18, peakRpmShift: 850 }, peakVolumetricEfficiencyMultiplier: 1.035 },
  },
  {
    id: "cylinder-head-big-valve", name: "Big-Valve CNC Cylinder Head", manufacturer: "Rothmans Parts Lab", category: "cylinder-head",
    description: "Port and valve-seat work raises the modelled flow-bench capacity. Gains depend on camshaft and engine airflow demand.",
    technicalEffect: "Head flow ×1.28 · peak VE ×1.02",
    weightDeltaKg: 3.4, referencePriceCredits: 3_200, compatibility: PISTON_ENGINE,
    effects: { flowMultiplier: 1.28, peakVolumetricEfficiencyMultiplier: 1.02 },
  },
  {
    id: "intake-ram-air", slotId: "intake-duct", name: "Ram-Air Duct", manufacturer: "Rothmans Parts Lab", category: "intake",
    description: "A dedicated low-restriction front duct can be combined with a separate airbox/filter upgrade. Intake temperature is not independently simulated.",
    technicalEffect: "Intake capacity ×1.12",
    weightDeltaKg: -0.4, referencePriceCredits: 420, compatibility: ANY,
    effects: { intakeCapacityMultiplier: 1.12 },
  },
  {
    id: "intake-manifold-plenum", slotId: "intake-manifold", name: "High-Flow Intake Manifold", manufacturer: "Rothmans Parts Lab", category: "intake",
    description: "A larger plenum and smoother runners reduce intake restriction independently of the airbox and front duct. Runner resonance is not yet modelled.",
    technicalEffect: "Intake capacity ×1.08 · peak VE ×1.015",
    weightDeltaKg: 1.6, referencePriceCredits: 980, compatibility: ANY,
    effects: { intakeCapacityMultiplier: 1.08, peakVolumetricEfficiencyMultiplier: 1.015 },
  },
  {
    id: "intake-throttle-body-70mm", slotId: "throttle-body", name: "70 mm High-Flow Throttle Body", manufacturer: "Rothmans Parts Lab", category: "intake",
    description: "A larger throttle body reduces the modelled intake-side restriction. Throttle response and electronic throttle mapping are not independently simulated.",
    technicalEffect: "Intake capacity ×1.06",
    weightDeltaKg: 0.25, referencePriceCredits: 520, compatibility: ANY,
    effects: { intakeCapacityMultiplier: 1.06 },
  },
  {
    id: "exhaust-manifold-tubular", slotId: "exhaust-manifold", name: "Equal-Length Tubular Exhaust Manifold", manufacturer: "Rothmans Parts Lab", category: "exhaust",
    description: "A tuned tubular manifold raises effective exhaust-side flow capacity. Pulse tuning, runner temperature and turbo flange fitment remain outside the current model.",
    technicalEffect: "Exhaust capacity ×1.12",
    weightDeltaKg: -1.2, referencePriceCredits: 1_250, compatibility: PISTON_ENGINE,
    effects: { exhaustCapacityMultiplier: 1.12 },
  },
  {
    id: "exhaust-downpipe-3in", slotId: "exhaust-downpipe", name: "3-inch High-Flow Downpipe", manufacturer: "Rothmans Parts Lab", category: "exhaust",
    description: "A larger downpipe reduces the modelled exhaust-side restriction downstream of the turbine or manifold. Catalyst configuration is not included.",
    technicalEffect: "Exhaust capacity ×1.15",
    weightDeltaKg: -1.8, referencePriceCredits: 890, compatibility: ANY,
    effects: { exhaustCapacityMultiplier: 1.15 },
  },
  {
    id: "exhaust-high-flow-cat", slotId: "exhaust-catalyst", name: "High-Flow Sports Catalytic Converter", manufacturer: "Rothmans Parts Lab", category: "exhaust",
    description: "A lower-restriction catalyst improves exhaust flow while retaining a catalytic element. Emissions conversion and catalyst temperature are not simulated.",
    technicalEffect: "Exhaust capacity ×1.08",
    weightDeltaKg: -0.6, referencePriceCredits: 760, compatibility: ANY,
    effects: { exhaustCapacityMultiplier: 1.08 },
  },
  {
    id: "exhaust-76mm", name: "76 mm Competition Exhaust", manufacturer: "Rothmans Parts Lab", category: "exhaust",
    description: "A larger low-restriction exhaust reduces the modelled exhaust-side flow restriction. Actual pipe resonance and sound are not simulated.",
    technicalEffect: "Exhaust capacity ×1.75 · flow ×1.04",
    weightDeltaKg: -4.2, referencePriceCredits: 1_650, compatibility: ANY,
    effects: { exhaustCapacityMultiplier: 1.75, flowMultiplier: 1.04, peakVolumetricEfficiencyMultiplier: 1.015 },
  },
  {
    id: "forged-bottom-end-pro", name: "Forged Pistons & H-Beam Rods", manufacturer: "Rothmans Parts Lab", category: "bottom-end",
    description: "A stronger piston and rod package raises the prototype mechanical load ceiling. Detailed material and fastener stress limits are not yet assigned.",
    technicalEffect: "Modelled maximum BMEP: 30 bar",
    weightDeltaKg: 2.4, referencePriceCredits: 4_800, compatibility: PISTON_ENGINE,
    effects: { maximumBMEPBar: 30 },
  },
  {
    id: "flywheel-ultralight", name: "Ultralight Chromoly Flywheel", manufacturer: "Rothmans Parts Lab", category: "flywheel",
    description: "A lower-inertia flywheel improves engine speed response but makes launch and clutch modulation more demanding.",
    technicalEffect: "Rotational inertia ×0.55",
    weightDeltaKg: -5.5, referencePriceCredits: 1_350, compatibility: ANY,
    effects: { inertiaMultiplier: 0.55 },
  },
  {
    id: "clutch-triple-plate", name: "Triple-Plate Racing Clutch", manufacturer: "Rothmans Parts Lab", category: "clutch",
    description: "A multi-plate clutch provides a higher torque capacity for high-output builds. Engagement heat and wear remain simplified.",
    technicalEffect: "Clutch torque capacity ×3.1",
    weightDeltaKg: 2.3, referencePriceCredits: 3_100, compatibility: ANY,
    effects: { clutchCapacityMultiplier: 3.1 },
  },
  {
    id: "gearbox-close-ratio", name: "Close-Ratio Gearbox", manufacturer: "Rothmans Parts Lab", category: "gearbox",
    description: "A closer ratio spread reduces engine-speed drop between shifts. This prototype applies a shift interruption improvement; actual gearset ratios remain adjustable in transmission setup.",
    technicalEffect: "Shift interruption ×0.82",
    weightDeltaKg: 2.5, referencePriceCredits: 2_400, compatibility: ANY,
    effects: { shiftTimeMultiplier: 0.82 },
  },
  {
    id: "tyres-slick", name: "Full Drag Slicks", manufacturer: "Rothmans Parts Lab", category: "tyres",
    description: "A soft slick compound maximises straight-line traction on a prepared drag surface, with reduced suitability for ordinary road use.",
    technicalEffect: "Drag slick compound · friction coefficient 1.26 · 150 kPa",
    weightDeltaKg: 3.8, referencePriceCredits: 3_300, compatibility: ANY,
    effects: { tyres: { compound: "slick", frictionCoefficient: 1.26, pressureKpa: 150 } },
  },
  {
    id: "weight-stage-3", name: "Weight Reduction Stage 3", manufacturer: "Rothmans Parts Lab", category: "weight",
    description: "Extensive lightweight body panels and race interior remove substantial mass. Structural and safety consequences are not yet represented.",
    technicalEffect: "Vehicle mass −185 kg",
    weightDeltaKg: -185, referencePriceCredits: 5_600, compatibility: ANY,
    effects: {},
  },
  {
    id: "twin-turbo-street", name: "Street Twin-Turbo", manufacturer: "Rothmans Parts Lab", category: "induction",
    description: "Two small turbos with their own plumbing: early boost", technicalEffect: "0.5 bar, or factory boost + 0.2 bar",
    weightDeltaKg: 32, referencePriceCredits: 9800, compatibility: { minCylinders: 4, minDisplacementCc: 1_300, petrolOnly: true },
    effects: { multiTurbo: { boostBar: 0.5, addedBoostBar: 0.2, shaftInertiaKgM2: 3e-05, startShare: 0.27, fullShare: 0.46,
      compressorEfficiency: 0.74, intercoolerEffectiveness: 0.75, boostRiseTimeS: 0.3, maximumBMEPBar: 26 },
      intakeCapacityMultiplier: 1.4, exhaustCapacityMultiplier: 1.4 },
  },
  {
    id: "twin-turbo-race", name: "Race Twin-Turbo", manufacturer: "Rothmans Parts Lab", category: "induction",
    description: "Two large turbos: much more boost, later", technicalEffect: "0.9 bar, or factory boost + 0.45 bar",
    weightDeltaKg: 38, referencePriceCredits: 16500, compatibility: { minCylinders: 4, minDisplacementCc: 1_300, petrolOnly: true },
    effects: { multiTurbo: { boostBar: 0.9, addedBoostBar: 0.45, shaftInertiaKgM2: 6e-05, startShare: 0.4, fullShare: 0.62,
      compressorEfficiency: 0.77, intercoolerEffectiveness: 0.82, boostRiseTimeS: 0.45, maximumBMEPBar: 32 },
      intakeCapacityMultiplier: 1.8, exhaustCapacityMultiplier: 1.8 },
  },
  {
    id: "quad-turbo", name: "Quad-Turbo", manufacturer: "Rothmans Parts Lab", category: "induction",
    description: "Four turbos, one for every two or three cylinders", technicalEffect: "1.2 bar, or factory boost + 0.7 bar",
    weightDeltaKg: 55, referencePriceCredits: 29000, compatibility: { minCylinders: 6, minDisplacementCc: 2_400, petrolOnly: true },
    effects: { multiTurbo: { boostBar: 1.2, addedBoostBar: 0.7, shaftInertiaKgM2: 4e-05, startShare: 0.3, fullShare: 0.52,
      compressorEfficiency: 0.78, intercoolerEffectiveness: 0.85, boostRiseTimeS: 0.3, maximumBMEPBar: 36 },
      intakeCapacityMultiplier: 2.1, exhaustCapacityMultiplier: 2.1 },
  },
  {
    id: "rothman-quad-turbo", unique: true, name: "Rothman Quad-Turbo", manufacturer: "Rothman", category: "induction",
    description: "The one-off four-turbo setup of the hero's W202", technicalEffect: "1.1 bar from four small turbos",
    weightDeltaKg: 48, referencePriceCredits: 29000,
    compatibility: { maxCylinders: 4, minDisplacementCc: 1_780, maxDisplacementCc: 1_820, petrolOnly: true },
    effects: { multiTurbo: { boostBar: 1.1, addedBoostBar: 0.6, shaftInertiaKgM2: 3e-05, startShare: 0.3, fullShare: 0.5,
      compressorEfficiency: 0.78, intercoolerEffectiveness: 0.85, boostRiseTimeS: 0.3, maximumBMEPBar: 34 },
      intakeCapacityMultiplier: 2, exhaustCapacityMultiplier: 2 },
  },
  {
    id: "big-bore-kit", name: "Big Bore Kit", manufacturer: "Rothmans Parts Lab", category: "displacement",
    description: "Larger bores and pistons", technicalEffect: "Displacement +6%",
    weightDeltaKg: 0.5, referencePriceCredits: 2400, compatibility: PISTON_ENGINE,
    effects: { displacement: { multiplier: 1.06, dimension: "boreMm" } },
  },
  {
    id: "stroker-kit", name: "Stroker Kit", manufacturer: "Rothmans Parts Lab", category: "displacement",
    description: "Longer-throw crankshaft and matching rods", technicalEffect: "Displacement +12%",
    weightDeltaKg: 3, referencePriceCredits: 5600, compatibility: PISTON_ENGINE,
    effects: { displacement: { multiplier: 1.12, dimension: "strokeMm" } },
  },
  {
    id: "high-compression-pistons", name: "High-Compression Pistons", manufacturer: "Rothmans Parts Lab", category: "compression",
    description: "More torque, less room before knock", technicalEffect: "Compression +1.2",
    weightDeltaKg: 0, referencePriceCredits: 2200, compatibility: PETROL_ENGINE,
    effects: { compressionRatioDelta: 1.2 },
  },
  {
    id: "low-compression-pistons", name: "Low-Compression Pistons", manufacturer: "Rothmans Parts Lab", category: "compression",
    description: "Knock margin for heavy boost", technicalEffect: "Compression -1.2",
    weightDeltaKg: 0, referencePriceCredits: 2000, compatibility: { ...PETROL_ENGINE, induction: ["turbocharged"] },
    effects: { compressionRatioDelta: -1.2 },
  },
  {
    id: "valve-spring-kit", name: "Valve Spring Kit", manufacturer: "Rothmans Parts Lab", category: "valvetrain",
    description: "Stiffer springs hold the valves higher up", technicalEffect: "Redline +500 rpm",
    weightDeltaKg: 0.2, referencePriceCredits: 900, compatibility: PETROL_ENGINE,
    effects: { revLimitBonusRpm: 500 },
  },
  {
    id: "titanium-valvetrain", name: "Titanium Valvetrain", manufacturer: "Rothmans Parts Lab", category: "valvetrain",
    description: "Light valves and retainers", technicalEffect: "Redline +1000 rpm",
    weightDeltaKg: -1, referencePriceCredits: 3900, compatibility: PETROL_ENGINE,
    effects: { revLimitBonusRpm: 1_000 },
  },
  {
    id: "lightweight-crankshaft", name: "Lightweight Crankshaft", manufacturer: "Rothmans Parts Lab", category: "crankshaft",
    description: "Knife-edged counterweights", technicalEffect: "Engine inertia -12%",
    weightDeltaKg: -4, referencePriceCredits: 2600, compatibility: PISTON_ENGINE,
    effects: { inertiaMultiplier: 0.88 },
  },
  {
    id: "water-methanol-injection", name: "Water-Methanol Injection", manufacturer: "Rothmans Parts Lab", category: "water-injection",
    description: "Cools the charge after the intercooler", technicalEffect: "Charge cooling +0.07",
    weightDeltaKg: 5, referencePriceCredits: 1600, compatibility: { ...BOOSTED, petrolOnly: true },
    effects: { chargeCoolingBonus: 0.07 },
  },
  {
    id: "electric-fan-kit", name: "Twin Electric Fans", manufacturer: "Rothmans Parts Lab", category: "coolant-fan",
    description: "More air through the radiator", technicalEffect: "Radiator +15%",
    weightDeltaKg: 1.5, referencePriceCredits: 350, compatibility: ANY,
    effects: { cooling: { radiatorKwPerK: 1.15 } },
  },
  {
    id: "high-flow-water-pump", name: "High-Flow Water Pump", manufacturer: "Rothmans Parts Lab", category: "water-pump",
    description: "Faster coolant circulation", technicalEffect: "Radiator +10%, coolant +8%",
    weightDeltaKg: 0.5, referencePriceCredits: 420, compatibility: ANY,
    effects: { cooling: { radiatorKwPerK: 1.1, coolantCapacityKjPerK: 1.08 } },
  },
  {
    id: "baffled-oil-pan", name: "Baffled Oil Pan", manufacturer: "Rothmans Parts Lab", category: "oil-system",
    description: "Larger pan with more oil", technicalEffect: "Oil capacity +40%",
    weightDeltaKg: 2, referencePriceCredits: 550, compatibility: ANY,
    effects: { cooling: { oilCapacityKjPerK: 1.4 } },
  },
  {
    id: "carbon-driveshaft", name: "Carbon Driveshaft", manufacturer: "Rothmans Parts Lab", category: "driveline",
    description: "Lighter and freer driveline", technicalEffect: "Driveline loss -1.2%",
    weightDeltaKg: -9, referencePriceCredits: 2100, compatibility: ANY,
    effects: { drivetrainEfficiencyBonus: 0.012 },
  },
  {
    id: "limited-slip-differential", name: "Limited-Slip Differential", manufacturer: "Rothmans Parts Lab", category: "differential",
    description: "Both driven wheels keep pulling", technicalEffect: "Traction +4%",
    weightDeltaKg: 2, referencePriceCredits: 1700, compatibility: ANY,
    effects: { tractionMultiplier: 1.04 },
  },
  {
    id: "drag-differential", name: "Drag Spool Differential", manufacturer: "Rothmans Parts Lab", category: "differential",
    description: "Locked axle for straight-line starts", technicalEffect: "Traction +7%",
    weightDeltaKg: -3, referencePriceCredits: 3300, compatibility: ANY,
    effects: { tractionMultiplier: 1.07 },
  },
  {
    id: "high-stall-converter", name: "High-Stall Converter", manufacturer: "Rothmans Parts Lab", category: "torque-converter",
    description: "Lets the engine rev higher off the line", technicalEffect: "Stall speed up",
    weightDeltaKg: 0, referencePriceCredits: 1800, compatibility: { torqueConverter: true },
    effects: { torqueConverter: { pumpTorqueMultiplier: 0.75, stallTorqueRatioBonus: 0.08 } },
  },
  {
    id: "race-converter", name: "Drag Torque Converter", manufacturer: "Rothmans Parts Lab", category: "torque-converter",
    description: "Very high stall and multiplication", technicalEffect: "Stall speed well up",
    weightDeltaKg: -2, referencePriceCredits: 3600, compatibility: { torqueConverter: true },
    effects: { torqueConverter: { pumpTorqueMultiplier: 0.55, stallTorqueRatioBonus: 0.18 } },
  },
  {
    id: "nitrous-shot-75", name: "Nitrous 75", manufacturer: "Rothmans Parts Lab", category: "nitrous",
    description: "Nitrous 75", technicalEffect: "Nitrous 75",
    weightDeltaKg: 11, referencePriceCredits: 3500, compatibility: ANY,
    effects: { nitrous: { powerKw: 47, durationS: 6 } },
  },
  {
    id: "nitrous-shot-200", name: "Nitrous 200", manufacturer: "Rothmans Parts Lab", category: "nitrous",
    description: "Nitrous 200", technicalEffect: "Nitrous 200",
    weightDeltaKg: 23, referencePriceCredits: 11000, compatibility: ANY,
    effects: { nitrous: { powerKw: 125, durationS: 10 } },
  },
  {
    id: "tyres-street-sport", name: "Sport Street Tyres", manufacturer: "Rothmans Parts Lab", category: "tyres",
    description: "Sport Street Tyres", technicalEffect: "Sport Street Tyres",
    weightDeltaKg: 0, referencePriceCredits: 400, compatibility: ANY,
    effects: { tyres: { compound: "street", frictionCoefficient: 1.02, pressureKpa: 215 } },
  },
  {
    id: "tyres-track", name: "Track Semi Slicks", manufacturer: "Rothmans Parts Lab", category: "tyres",
    description: "Track Semi Slicks", technicalEffect: "Track Semi Slicks",
    weightDeltaKg: 1, referencePriceCredits: 1600, compatibility: ANY,
    effects: { tyres: { compound: "semi-slick", frictionCoefficient: 1.1, pressureKpa: 190 } },
  },
  {
    id: "tyres-drag-pro", name: "Pro Drag Radials", manufacturer: "Rothmans Parts Lab", category: "tyres",
    description: "Pro Drag Radials", technicalEffect: "Pro Drag Radials",
    weightDeltaKg: 2, referencePriceCredits: 2900, compatibility: ANY,
    effects: { tyres: { compound: "drag-radial", frictionCoefficient: 1.22, pressureKpa: 160 } },
  },
  {
    id: "radiator-street", name: "Uprated Radiator", manufacturer: "Rothmans Parts Lab", category: "radiator",
    description: "Uprated Radiator", technicalEffect: "Uprated Radiator",
    weightDeltaKg: 1.5, referencePriceCredits: 300, compatibility: ANY,
    effects: { cooling: { radiatorKwPerK: 1.25, coolantCapacityKjPerK: 1.1 } },
  },
  {
    id: "oil-cooler-compact", name: "Compact Oil Cooler", manufacturer: "Rothmans Parts Lab", category: "oil-cooler",
    description: "Compact Oil Cooler", technicalEffect: "Compact Oil Cooler",
    weightDeltaKg: 1.5, referencePriceCredits: 240, compatibility: ANY,
    effects: { cooling: { oilCoolerKwPerK: 1.4, oilCapacityKjPerK: 1.1 } },
  },
  {
    id: "intercooler-water-air", name: "Water-to-Air Intercooler", manufacturer: "Rothmans Parts Lab", category: "intercooler",
    description: "Water-to-Air Intercooler", technicalEffect: "Water-to-Air Intercooler",
    weightDeltaKg: 11, referencePriceCredits: 2900, compatibility: BOOSTED,
    effects: { turbocharger: { intercoolerEffectiveness: 0.94 } },
  },
  {
    id: "electronic-boost-controller", name: "Electronic Boost Controller", manufacturer: "Rothmans Parts Lab", category: "boost-control",
    description: "Electronic Boost Controller", technicalEffect: "Electronic Boost Controller",
    weightDeltaKg: 0.3, referencePriceCredits: 700, compatibility: BOOSTED,
    effects: { boostRiseMultiplier: 0.75 },
  },
  {
    id: "anti-lag-system", name: "Launch Anti-Lag", manufacturer: "Rothmans Parts Lab", category: "boost-control",
    description: "Launch Anti-Lag", technicalEffect: "Launch Anti-Lag",
    weightDeltaKg: 4, referencePriceCredits: 3200, compatibility: { ...BOOSTED, petrolOnly: true },
    effects: { boostRiseMultiplier: 0.45 },
  },
  {
    id: "clutch-kevlar", name: "Kevlar Clutch", manufacturer: "Rothmans Parts Lab", category: "clutch",
    description: "Kevlar Clutch", technicalEffect: "Kevlar Clutch",
    weightDeltaKg: 1, referencePriceCredits: 1200, compatibility: ANY,
    effects: { clutchCapacityMultiplier: 1.9 },
  },
  {
    id: "dog-box", name: "Dog Engagement Gearset", manufacturer: "Rothmans Parts Lab", category: "gearbox",
    description: "Dog Engagement Gearset", technicalEffect: "Dog Engagement Gearset",
    weightDeltaKg: -4, referencePriceCredits: 3000, compatibility: ANY,
    effects: { shiftTimeMultiplier: 0.5 },
  },
  {
    id: "low-friction-bearings", name: "Low-Friction Hub Bearings", manufacturer: "Rothmans Parts Lab", category: "bearings",
    description: "Low-Friction Hub Bearings", technicalEffect: "Low-Friction Hub Bearings",
    weightDeltaKg: 0, referencePriceCredits: 650, compatibility: ANY,
    effects: { chassis: { rollingResistance: 0.9 } },
  },
  {
    id: "forged-wheels", name: "Forged Wheels", manufacturer: "Rothmans Parts Lab", category: "wheels",
    description: "Forged Wheels", technicalEffect: "Forged Wheels",
    weightDeltaKg: -18, referencePriceCredits: 1900, compatibility: ANY,
    effects: {},
  },
  {
    id: "magnesium-wheels", name: "Magnesium Wheels", manufacturer: "Rothmans Parts Lab", category: "wheels",
    description: "Magnesium Wheels", technicalEffect: "Magnesium Wheels",
    weightDeltaKg: -28, referencePriceCredits: 4200, compatibility: ANY,
    effects: {},
  },
  {
    id: "carbon-hood", name: "Carbon Hood", manufacturer: "Rothmans Parts Lab", category: "hood",
    description: "Carbon Hood", technicalEffect: "Carbon Hood",
    weightDeltaKg: -12, referencePriceCredits: 800, compatibility: ANY,
    effects: { chassis: { frontWeightShift: -0.005 } },
  },
  {
    id: "bucket-seats", name: "Bucket Seats", manufacturer: "Rothmans Parts Lab", category: "seats",
    description: "Bucket Seats", technicalEffect: "Bucket Seats",
    weightDeltaKg: -28, referencePriceCredits: 1100, compatibility: ANY,
    effects: {},
  },
  {
    id: "carbon-seat", name: "Single Carbon Seat", manufacturer: "Rothmans Parts Lab", category: "seats",
    description: "Single Carbon Seat", technicalEffect: "Single Carbon Seat",
    weightDeltaKg: -55, referencePriceCredits: 2600, compatibility: ANY,
    effects: {},
  },
  {
    id: "polycarbonate-windows", name: "Polycarbonate Windows", manufacturer: "Rothmans Parts Lab", category: "glazing",
    description: "Polycarbonate Windows", technicalEffect: "Polycarbonate Windows",
    weightDeltaKg: -22, referencePriceCredits: 1300, compatibility: ANY,
    effects: {},
  },
  {
    id: "lithium-battery", name: "Lithium Battery", manufacturer: "Rothmans Parts Lab", category: "battery",
    description: "Lithium Battery", technicalEffect: "Lithium Battery",
    weightDeltaKg: -13, referencePriceCredits: 600, compatibility: ANY,
    effects: {},
  },
  {
    id: "front-splitter", name: "Front Splitter", manufacturer: "Rothmans Parts Lab", category: "aero",
    description: "Front Splitter", technicalEffect: "Front Splitter",
    weightDeltaKg: 4, referencePriceCredits: 500, compatibility: ANY,
    effects: { chassis: { dragCoefficient: 0.97 } },
  },
  {
    id: "aero-kit", name: "Low-Drag Body Kit", manufacturer: "Rothmans Parts Lab", category: "aero",
    description: "Low-Drag Body Kit", technicalEffect: "Low-Drag Body Kit",
    weightDeltaKg: 9, referencePriceCredits: 1700, compatibility: ANY,
    effects: { chassis: { dragCoefficient: 0.93 } },
  },
  {
    id: "flat-underbody", name: "Flat Underbody and Deck", manufacturer: "Rothmans Parts Lab", category: "aero",
    description: "Flat Underbody and Deck", technicalEffect: "Flat Underbody and Deck",
    weightDeltaKg: 14, referencePriceCredits: 3400, compatibility: ANY,
    effects: { chassis: { dragCoefficient: 0.89 } },
  },
  {
    id: "sport-springs", name: "Sport Lowering Springs", manufacturer: "Rothmans Parts Lab", category: "springs",
    description: "Sport Lowering Springs", technicalEffect: "Sport Lowering Springs",
    weightDeltaKg: -2, referencePriceCredits: 550, compatibility: ANY,
    effects: { chassis: { centerOfGravityHeight: 0.92 } },
  },
  {
    id: "drag-springs", name: "Drag Launch Springs", manufacturer: "Rothmans Parts Lab", category: "springs",
    description: "Drag Launch Springs", technicalEffect: "Drag Launch Springs",
    weightDeltaKg: -3, referencePriceCredits: 900, compatibility: ANY,
    effects: { chassis: { centerOfGravityHeight: 1.1 } },
  },
  {
    id: "battery-relocation", name: "Rear Battery Relocation", manufacturer: "Rothmans Parts Lab", category: "weight-balance",
    description: "Rear Battery Relocation", technicalEffect: "Rear Battery Relocation",
    weightDeltaKg: 3, referencePriceCredits: 450, compatibility: ANY,
    effects: { chassis: { frontWeightShift: -0.02 } },
  },
] as const;

const PART_BY_ID = new Map(ENGINE_PART_CATALOG.map((part) => [part.id, part]));

export function getEnginePart(partId: string): EnginePartDefinition | undefined {
  return PART_BY_ID.get(partId);
}

export function checkEnginePartCompatibility(
  vehicle: VehicleSpec,
  part: EnginePartDefinition,
): EnginePartCompatibilityResult {
  const { compatibility } = part;
  const engine = vehicle.engine;

  if (compatibility.petrolOnly && engine.fuelSystem.fuelDensityKgL > 0.8) {
    return { compatible: false, reason: "Not available for diesel engines." };
  }
  if (compatibility.torqueConverter && !vehicle.transmission.torqueConverter) {
    return { compatible: false, reason: "Requires a torque-converter automatic." };
  }

  if (compatibility.induction && !compatibility.induction.includes(engine.induction)) {
    return { compatible: false, reason: `Requires ${compatibility.induction.join(" or ")} induction.` };
  }
  if (compatibility.minDisplacementCc !== undefined && engine.geometry.displacementCc < compatibility.minDisplacementCc) {
    return { compatible: false, reason: `Requires at least ${compatibility.minDisplacementCc} cc displacement.` };
  }
  if (compatibility.maxDisplacementCc !== undefined && engine.geometry.displacementCc > compatibility.maxDisplacementCc) {
    return { compatible: false, reason: `Maximum supported displacement is ${compatibility.maxDisplacementCc} cc.` };
  }
  if (compatibility.minCylinders !== undefined && engine.geometry.cylinders < compatibility.minCylinders) {
    return { compatible: false, reason: `Requires at least ${compatibility.minCylinders} cylinders.` };
  }
  if (compatibility.maxCylinders !== undefined && engine.geometry.cylinders > compatibility.maxCylinders) {
    return { compatible: false, reason: `Maximum supported cylinder count is ${compatibility.maxCylinders}.` };
  }
  return { compatible: true };
}

export function installEnginePart(
  baseVehicle: VehicleSpec,
  installedPartIds: readonly string[],
  partId: string,
): string[] {
  const part = getEnginePart(partId);
  if (!part) throw new Error(`Unknown engine part: ${partId}`);
  // Physical slots are independent from UI/catalogue categories. Legacy parts
  // continue to occupy their category-named slot unless they declare a slotId.
  const targetSlotId = part.slotId ?? part.category;
  const others = installedPartIds.filter((installedId) => {
    const installed = getEnginePart(installedId);
    return installed === undefined || (installed.slotId ?? installed.category) !== targetSlotId;
  });
  const target = part.category === "induction" ? baseVehicle : buildVehicleWithParts(baseVehicle, others).vehicle;
  const compatibility = checkEnginePartCompatibility(target, part);
  if (!compatibility.compatible) throw new Error(compatibility.reason ?? "Part is not compatible.");

  return pruneIncompatibleParts(baseVehicle, [...others, part.id]);
}

export function removeEnginePart(
  installedPartIds: readonly string[],
  partId: string,
): string[] {
  return installedPartIds.filter((installedId) => installedId !== partId);
}

function cloneEngine(engine: EngineSpec): EngineSpec {
  return {
    ...engine,
    geometry: { ...engine.geometry },
    cylinderHead: { ...engine.cylinderHead },
    camshaft: { ...engine.camshaft },
    fuelSystem: { ...engine.fuelSystem },
    ecu: { ...engine.ecu },
    condition: { ...engine.condition },
    ...(engine.cooling ? { cooling: { ...engine.cooling } } : {}),
    ...(engine.turbocharger ? { turbocharger: { ...engine.turbocharger } } : {}),
  };
}

function applyPartEffects(engine: EngineSpec, effects: EnginePartEffects): void {
  if (effects.maximumBMEPBar !== undefined) {
    engine.maximumBMEPBar = Math.max(engine.maximumBMEPBar, effects.maximumBMEPBar);
  }
  if (effects.multiTurbo) fitMultiTurbo(engine, effects.multiTurbo);
  if (effects.displacement) {
    const { multiplier, dimension } = effects.displacement;
    // Displacement grows with stroke, and with the square of the bore.
    engine.geometry[dimension] *= dimension === "boreMm" ? Math.sqrt(multiplier) : multiplier;
    engine.geometry.displacementCc *= multiplier;
    const crank = engine.internals?.crankshaft;
    if (dimension === "strokeMm" && crank?.strokeMm) {
      engine.internals = { ...engine.internals!, crankshaft: { ...crank,
        strokeMm: { ...crank.strokeMm, value: crank.strokeMm.value * multiplier } } };
    }
  }
  if (effects.compressionRatioDelta !== undefined) {
    engine.geometry.compressionRatio += effects.compressionRatioDelta;
    engine.naturallyAspiratedBMEPBar *= 1 + effects.compressionRatioDelta * 0.03;
  }
  if (effects.revLimitBonusRpm !== undefined) {
    engine.geometry.redlineRpm += effects.revLimitBonusRpm;
    engine.ecu.revLimiterRpm += effects.revLimitBonusRpm;
  }
  if (effects.peakVolumetricEfficiency !== undefined) {
    engine.peakVolumetricEfficiency = effects.peakVolumetricEfficiency;
  }
  if (effects.peakVolumetricEfficiencyMultiplier !== undefined) {
    engine.peakVolumetricEfficiency *= effects.peakVolumetricEfficiencyMultiplier;
    // Torque follows VE relative to its peak, so a better peak has to raise BMEP too.
    engine.naturallyAspiratedBMEPBar *= effects.peakVolumetricEfficiencyMultiplier;
  }
  if (effects.peakVolumetricEfficiencyRpm !== undefined) {
    engine.peakVolumetricEfficiencyRpm = effects.peakVolumetricEfficiencyRpm;
  }
  if (effects.forcedInduction) {
    engine.induction = "turbocharged";
    engine.turbocharger = { ...effects.forcedInduction };
  }
  if (effects.ecu) Object.assign(engine.ecu, effects.ecu);
  // A kit comes with its own safe base map and its own boost in hand.
  if (effects.forcedInduction) Object.assign(engine, withTuningReserve(engine));
  if (effects.cylinderHead) Object.assign(engine.cylinderHead, effects.cylinderHead);
  if (effects.camshaft) Object.assign(engine.camshaft, effects.camshaft);
  if (effects.camshaftUpgrade) {
    const { durationDeg, liftMultiplier, peakRpmShift } = effects.camshaftUpgrade;
    engine.camshaft.intakeDurationAt050Deg += durationDeg;
    engine.camshaft.exhaustDurationAt050Deg += durationDeg;
    engine.camshaft.intakeValveLiftMm *= liftMultiplier;
    engine.camshaft.exhaustValveLiftMm *= liftMultiplier;
    // Longer duration already moves the peak 32 rpm per degree; add the rest.
    engine.peakVolumetricEfficiencyRpm += peakRpmShift - durationDeg * 32;
  }
  if (effects.fuelSystem) {
    const stockPumpLph = engine.fuelSystem.pumpFlowLph;
    Object.assign(engine.fuelSystem, effects.fuelSystem);
    // A pump part never delivers less than the pump it replaces.
    if (stockPumpLph !== undefined) {
      engine.fuelSystem.pumpFlowLph = Math.max(stockPumpLph, engine.fuelSystem.pumpFlowLph!);
    }
  }
  if (engine.airPath && effects.intakeCapacityMultiplier !== undefined) {
    engine.airPath.intakeCapacityKgS! *= effects.intakeCapacityMultiplier;
  }
  if (engine.airPath && effects.exhaustCapacityMultiplier !== undefined) {
    engine.airPath.exhaustCapacityKgS! *= effects.exhaustCapacityMultiplier;
  }
  for (const [key, factor] of Object.entries(effects.cooling ?? {})) {
    engine.cooling![key as keyof NonNullable<EngineSpec["cooling"]>]! *= factor;
  }
  if (effects.flowMultiplier !== undefined) engine.cylinderHead.maxFlowCfmPerCylinder *= effects.flowMultiplier;
  if (effects.inertiaMultiplier !== undefined) {
    engine.rotationalInertiaKgM2 = (engine.rotationalInertiaKgM2 ?? 0.16) * effects.inertiaMultiplier;
  }
  if (effects.boostRiseMultiplier !== undefined && engine.turbocharger) {
    engine.turbocharger.boostRiseTimeS =
      (engine.turbocharger.boostRiseTimeS ?? 0.5) * effects.boostRiseMultiplier;
  }
  if (effects.chargeCoolingBonus !== undefined && engine.turbocharger) {
    engine.turbocharger.intercoolerEffectiveness = Math.min(0.95,
      (engine.turbocharger.intercoolerEffectiveness ?? 0) + effects.chargeCoolingBonus);
  }
  if (effects.turbocharger) {
    if (!engine.turbocharger) throw new Error("This part requires an existing turbocharger system.");
    Object.assign(engine.turbocharger, effects.turbocharger);
  }
}

/** Fuel delivery the new boost needs, with a small margin. */
function fitFuelFor(engine: EngineSpec, boostBar: number): void {
  const fuel = engine.fuelSystem;
  const airKgS = engine.geometry.displacementCc / 1_000_000 / 2 * engine.geometry.redlineRpm / 60
    * 1.2 * (1 + boostBar);
  const litresPerHour = airKgS / (14.7 * 0.8) / fuel.fuelDensityKgL * 3_600;
  fuel.injectorFlowCcMin = Math.max(fuel.injectorFlowCcMin,
    Math.ceil(litresPerHour * 1.1 * 1_000 / 60 / fuel.injectorCount / fuel.maxDutyCycle));
  fuel.pumpFlowLph = Math.max(fuel.pumpFlowLph ?? 0, litresPerHour * 1.25);
}

function fitMultiTurbo(engine: EngineSpec, setup: MultiTurboSetup): void {
  const factory = engine.induction === "turbocharged" ? engine.ecu.boostTargetBar : null;
  const boost = factory === null ? setup.boostBar : Math.max(setup.boostBar, factory + setup.addedBoostBar);
  const redline = engine.geometry.redlineRpm;
  engine.induction = "turbocharged";
  engine.turbocharger = {
    ...spool(setup.shaftInertiaKgM2), maxBoostBar: boost,
    boostStartRpm: Math.round(redline * setup.startShare), fullBoostRpm: Math.round(redline * setup.fullShare),
    compressorEfficiency: setup.compressorEfficiency,
    intercoolerEffectiveness: setup.intercoolerEffectiveness, boostRiseTimeS: setup.boostRiseTimeS,
  };
  // A factory turbo engine keeps its own map, retarded only for the extra boost.
  const advance = factory === null
    ? 25 - boost * 4.8 - (engine.geometry.compressionRatio - 9) * 1.1
    : engine.ecu.highLoadIgnitionAdvanceDeg - (boost - factory) * 3;
  Object.assign(engine.ecu, {
    boostTargetBar: boost, targetLambda: 0.8,
    highLoadIgnitionAdvanceDeg: Math.round(Math.max(8, Math.min(24, advance))),
  });
  engine.maximumBMEPBar = Math.max(engine.maximumBMEPBar, setup.maximumBMEPBar);
  fitFuelFor(engine, boost);
  Object.assign(engine, withTuningReserve(engine));
}

const STOCK_PUMP_HEADROOM = 1.25;
const STOCK_AIR_HEADROOM = 1.3;

/** Parts are applied in slot order, so the result does not depend on purchase order. */
const APPLY_ORDER: readonly EnginePartCategory[] = [
  "displacement", "compression", "valvetrain", "induction", "intake", "cylinder-head", "exhaust", "camshaft", "fuel-system", "fuel-pump", "intercooler",
  "radiator", "oil-cooler", "bottom-end", "flywheel", "clutch", "gearbox", "tyres", "weight", "nitrous",
  "crankshaft", "water-injection", "coolant-fan", "water-pump", "oil-system", "driveline", "differential",
  "torque-converter", "boost-control", "wheels", "hood", "seats", "glazing", "battery", "aero", "springs", "weight-balance", "bearings",
];

export function buildVehicleWithParts(
  baseVehicle: VehicleSpec,
  installedPartIds: readonly string[],
): VehicleBuildResult {
  const vehicle: VehicleSpec = {
    ...baseVehicle,
    chassis: { ...baseVehicle.chassis },
    engine: cloneEngine(baseVehicle.engine),
    transmission: { ...baseVehicle.transmission, gearRatios: [...baseVehicle.transmission.gearRatios] },
    frontTires: { ...baseVehicle.frontTires },
    rearTires: { ...baseVehicle.rearTires },
  };
  const installedParts = installedPartIds.map((partId) => {
    const part = getEnginePart(partId);
    if (!part) throw new Error(`Unknown installed engine part: ${partId}`);
    return part;
  }).sort((a, b) => APPLY_ORDER.indexOf(a.category) - APPLY_ORDER.indexOf(b.category));

  // Factory pumps are not catalogued: estimate one with 25% headroom over the
  // stock injectors, so only upgraded fuel demand can outrun it.
  const stockFuel = vehicle.engine.fuelSystem;
  stockFuel.pumpFlowLph ??= stockFuel.injectorCount * stockFuel.injectorFlowCcMin
    * stockFuel.maxDutyCycle * 60 / 1_000 * STOCK_PUMP_HEADROOM;

  // Factory intake and exhaust: sized 30% above what the stock engine draws.
  const stockAirKgS = Math.max(...createEngineDynoCurve(baseVehicle.engine, 250).map((point) => point.airMassFlowKgS));
  vehicle.engine.airPath = {
    intakeCapacityKgS: baseVehicle.engine.airPath?.intakeCapacityKgS ?? stockAirKgS * STOCK_AIR_HEADROOM,
    exhaustCapacityKgS: baseVehicle.engine.airPath?.exhaustCapacityKgS ?? stockAirKgS * STOCK_AIR_HEADROOM,
  };

  // Sized from the factory engine, so bigger injectors do not grow the radiator.
  vehicle.engine.cooling = stockCooling(baseVehicle.engine);

  const seenSlots = new Set<string>();
  let addedMassKg = 0;
  let referencePartsValueCredits = 0;

  for (const part of installedParts) {
    // Induction kits are judged against the factory engine; everything else
    // against the engine as built, so an intercooler fits a supercharged car.
    const compatibility = checkEnginePartCompatibility(part.category === "induction" ? baseVehicle : vehicle, part);
    if (!compatibility.compatible) throw new Error(compatibility.reason ?? `${part.name} is incompatible.`);
    const slotId = part.slotId ?? part.category;
    if (seenSlots.has(slotId)) {
      throw new Error(`Only one installed part is allowed in the ${slotId} slot.`);
    }
    seenSlots.add(slotId);

    const { effects } = part;
    applyPartEffects(vehicle.engine, effects);
    if (effects.nitrous) vehicle.nitrous = { ...effects.nitrous };
    if (effects.clutchCapacityMultiplier !== undefined) {
      vehicle.transmission.clutchTorqueCapacityNm *= effects.clutchCapacityMultiplier;
    }
    if (effects.shiftTimeMultiplier !== undefined) {
      vehicle.transmission.shiftTimeMultiplier = effects.shiftTimeMultiplier;
    }
    if (effects.drivetrainEfficiencyBonus !== undefined) {
      vehicle.transmission.drivetrainEfficiency =
        Math.min(0.97, vehicle.transmission.drivetrainEfficiency + effects.drivetrainEfficiencyBonus);
    }
    if (effects.tractionMultiplier !== undefined) {
      vehicle.transmission.tractionMultiplier = effects.tractionMultiplier;
    }
    if (effects.torqueConverter && vehicle.transmission.torqueConverter) {
      const converter = vehicle.transmission.torqueConverter;
      vehicle.transmission.torqueConverter = {
        stallTorqueRatio: converter.stallTorqueRatio + effects.torqueConverter.stallTorqueRatioBonus,
        pumpTorqueAt2000RpmNm: converter.pumpTorqueAt2000RpmNm * effects.torqueConverter.pumpTorqueMultiplier,
      };
    }
    if (effects.chassis) {
      const { chassis } = vehicle;
      const change = effects.chassis;
      chassis.dragCoefficient *= change.dragCoefficient ?? 1;
      chassis.rollingResistanceCoefficient *= change.rollingResistance ?? 1;
      if (change.centerOfGravityHeight !== undefined) {
        chassis.centerOfGravityHeightMm = (chassis.centerOfGravityHeightMm ?? 520) * change.centerOfGravityHeight;
      }
      chassis.frontWeightDistribution += change.frontWeightShift ?? 0;
    }
    if (effects.tyres) {
      Object.assign(vehicle.frontTires, effects.tyres);
      Object.assign(vehicle.rearTires, effects.tyres);
    }
    addedMassKg += part.weightDeltaKg;
    referencePartsValueCredits += part.referencePriceCredits;
  }
  vehicle.chassis.curbMassKg += addedMassKg;
  validateVehicleSpec(vehicle);

  return {
    vehicle,
    installedPartIds: installedParts.map((part) => part.id),
    installedParts,
    addedMassKg,
    referencePartsValueCredits,
  };
}

/** Parts that only make sense with forced induction are dropped when it is removed. */
export function pruneIncompatibleParts(
  baseVehicle: VehicleSpec,
  installedPartIds: readonly string[],
): string[] {
  const induction = installedPartIds.filter((id) => getEnginePart(id)?.category === "induction");
  const engine = buildVehicleWithParts(baseVehicle, induction).vehicle;
  return installedPartIds.filter((id) => {
    const part = getEnginePart(id);
    return part !== undefined
      && checkEnginePartCompatibility(part.category === "induction" ? baseVehicle : engine, part).compatible;
  });
}
