import type {
  CamshaftSpec,
  CylinderHeadSpec,
  EngineSpec,
  FuelSystemSpec,
  InductionType,
  TurbochargerSpec,
  VehicleSpec,
} from "./types.js";
import { validateVehicleSpec } from "./validation.js";

export type EnginePartCategory =
  | "turbocharger"
  | "fuel-system"
  | "intercooler"
  | "camshaft"
  | "cylinder-head"
  | "bottom-end";

export interface EnginePartCompatibility {
  induction?: InductionType[];
  minDisplacementCc?: number;
  maxDisplacementCc?: number;
  minCylinders?: number;
  maxCylinders?: number;
}

export interface EnginePartEffects {
  maximumBMEPBar?: number;
  peakVolumetricEfficiency?: number;
  peakVolumetricEfficiencyMultiplier?: number;
  peakVolumetricEfficiencyRpm?: number;
  cylinderHead?: Partial<CylinderHeadSpec>;
  camshaft?: Partial<CamshaftSpec>;
  fuelSystem?: Partial<FuelSystemSpec>;
  turbocharger?: Partial<TurbochargerSpec>;
}

export interface EnginePartDefinition {
  id: string;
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
const INLINE_FOUR_OR_SIX: EnginePartCompatibility = {
  minDisplacementCc: 1_400,
  maxDisplacementCc: 4_000,
  minCylinders: 4,
  maxCylinders: 6,
};

export const ENGINE_PART_CATALOG: readonly EnginePartDefinition[] = [
  {
    id: "turbo-gtx2867r",
    name: "GTX2867R Turbocharger",
    manufacturer: "Garrett-style performance unit",
    category: "turbocharger",
    description: "A larger ball-bearing turbocharger aimed at strong mid- and high-rpm airflow. It trades some response for a higher airflow ceiling.",
    technicalEffect: "1.25 bar target boost · 0.77 compressor efficiency · later spool",
    weightDeltaKg: 3.8,
    referencePriceCredits: 5_200,
    compatibility: TURBO_ONLY,
    effects: {
      turbocharger: {
        maxBoostBar: 1.25,
        boostStartRpm: 2_350,
        fullBoostRpm: 4_150,
        compressorEfficiency: 0.77,
      },
    },
  },
  {
    id: "injectors-750cc",
    name: "750 cc/min Injector Set",
    manufacturer: "Rothmans Parts Lab",
    category: "fuel-system",
    description: "A matched injector set with more fuel-flow headroom for higher boost and richer full-load mixtures.",
    technicalEffect: "750 cc/min per injector · factory duty-cycle ceiling retained",
    weightDeltaKg: 0.4,
    referencePriceCredits: 650,
    compatibility: INLINE_FOUR_OR_SIX,
    effects: {
      fuelSystem: { injectorFlowCcMin: 750 },
    },
  },
  {
    id: "front-mount-intercooler",
    name: "High-Flow Front-Mount Intercooler",
    manufacturer: "Rothmans Parts Lab",
    category: "intercooler",
    description: "A larger core improves charge-air heat rejection under sustained boost. It does not create boost by itself.",
    technicalEffect: "Intercooler effectiveness: 0.72 → 0.86",
    weightDeltaKg: 5.6,
    referencePriceCredits: 950,
    compatibility: TURBO_ONLY,
    effects: {
      turbocharger: { intercoolerEffectiveness: 0.86 },
    },
  },
  {
    id: "stage-2-camshafts",
    name: "Stage 2 Camshaft Set",
    manufacturer: "Rothmans Parts Lab",
    category: "camshaft",
    description: "Longer duration and additional lift move the engine's breathing range upward. Low-rpm drivability may become less civilised.",
    technicalEffect: "248° / 244° duration · 10.8 / 10.3 mm lift · 110° LSA",
    weightDeltaKg: 0.9,
    referencePriceCredits: 1_250,
    compatibility: INLINE_FOUR_OR_SIX,
    effects: {
      camshaft: {
        intakeDurationAt050Deg: 248,
        exhaustDurationAt050Deg: 244,
        lobeSeparationAngleDeg: 110,
        intakeValveLiftMm: 10.8,
        exhaustValveLiftMm: 10.3,
      },
      peakVolumetricEfficiencyMultiplier: 1.02,
      peakVolumetricEfficiencyRpm: 5_200,
    },
  },
  {
    id: "ported-cylinder-head",
    name: "Ported 4-Valve Cylinder Head",
    manufacturer: "Rothmans Parts Lab",
    category: "cylinder-head",
    description: "Port and chamber work increases measured intake-port flow. The gain depends on camshaft timing and engine speed.",
    technicalEffect: "Flow-bench reference: 160 → 185 CFM per cylinder",
    weightDeltaKg: 2.7,
    referencePriceCredits: 1_800,
    compatibility: INLINE_FOUR_OR_SIX,
    effects: {
      cylinderHead: { maxFlowCfmPerCylinder: 185 },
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
    compatibility: INLINE_FOUR_OR_SIX,
    effects: { maximumBMEPBar: 24 },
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
  const compatibility = checkEnginePartCompatibility(baseVehicle, part);
  if (!compatibility.compatible) throw new Error(compatibility.reason ?? "Part is not compatible.");

  // Each category is a single replacement slot: fitting a new turbo replaces the old turbo.
  return [
    ...installedPartIds.filter((installedId) => getEnginePart(installedId)?.category !== part.category),
    part.id,
  ];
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
    ...(engine.turbocharger ? { turbocharger: { ...engine.turbocharger } } : {}),
  };
}

function applyPartEffects(engine: EngineSpec, effects: EnginePartEffects): void {
  if (effects.maximumBMEPBar !== undefined) engine.maximumBMEPBar = effects.maximumBMEPBar;
  if (effects.peakVolumetricEfficiency !== undefined) {
    engine.peakVolumetricEfficiency = effects.peakVolumetricEfficiency;
  }
  if (effects.peakVolumetricEfficiencyMultiplier !== undefined) {
    engine.peakVolumetricEfficiency *= effects.peakVolumetricEfficiencyMultiplier;
  }
  if (effects.peakVolumetricEfficiencyRpm !== undefined) {
    engine.peakVolumetricEfficiencyRpm = effects.peakVolumetricEfficiencyRpm;
  }
  if (effects.cylinderHead) Object.assign(engine.cylinderHead, effects.cylinderHead);
  if (effects.camshaft) Object.assign(engine.camshaft, effects.camshaft);
  if (effects.fuelSystem) Object.assign(engine.fuelSystem, effects.fuelSystem);
  if (effects.turbocharger) {
    if (!engine.turbocharger) throw new Error("This part requires an existing turbocharger system.");
    Object.assign(engine.turbocharger, effects.turbocharger);
  }
}

export function buildVehicleWithParts(
  baseVehicle: VehicleSpec,
  installedPartIds: readonly string[],
): VehicleBuildResult {
  const engine = cloneEngine(baseVehicle.engine);
  const seenCategories = new Set<EnginePartCategory>();
  const installedParts: EnginePartDefinition[] = [];
  let addedMassKg = 0;
  let referencePartsValueCredits = 0;

  for (const partId of installedPartIds) {
    const part = getEnginePart(partId);
    if (!part) throw new Error(`Unknown installed engine part: ${partId}`);
    const compatibility = checkEnginePartCompatibility(baseVehicle, part);
    if (!compatibility.compatible) throw new Error(compatibility.reason ?? `${part.name} is incompatible.`);
    if (seenCategories.has(part.category)) {
      throw new Error(`Only one installed part is allowed in the ${part.category} category.`);
    }
    seenCategories.add(part.category);
    applyPartEffects(engine, part.effects);
    installedParts.push(part);
    addedMassKg += part.weightDeltaKg;
    referencePartsValueCredits += part.referencePriceCredits;
  }

  const vehicle: VehicleSpec = {
    ...baseVehicle,
    chassis: {
      ...baseVehicle.chassis,
      curbMassKg: baseVehicle.chassis.curbMassKg + addedMassKg,
    },
    engine,
    transmission: { ...baseVehicle.transmission, gearRatios: [...baseVehicle.transmission.gearRatios] },
    frontTires: { ...baseVehicle.frontTires },
    rearTires: { ...baseVehicle.rearTires },
  };
  validateVehicleSpec(vehicle);

  return {
    vehicle,
    installedPartIds: installedParts.map((part) => part.id),
    installedParts,
    addedMassKg,
    referencePartsValueCredits,
  };
}
