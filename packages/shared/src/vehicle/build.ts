import type {
  EngineECUSettings,
  TransmissionTuningSettings,
  VehicleSpec,
} from "./types.js";
import type { ChassisTuningSettings } from "./chassisTuning.js";
import type { CarCondition } from "./wear.js";
import {
  ENGINE_PART_CATALOG,
  buildVehicleWithParts,
  getEnginePart,
  type EnginePartCategory,
  type EnginePartDefinition,
  type VehicleBuildResult as LegacyVehicleBuildResult,
} from "./partsCatalog.js";
import { applyEngineECUSettings, normalizeEngineECUSettings } from "./engineTuning.js";
import { applyChassisTuning, getDefaultChassisTuning, normalizeChassisTuning } from "./chassisTuning.js";
import { applyTransmissionTuning, getDefaultTransmissionTuning, normalizeTransmissionTuning } from "./transmissionTuning.js";
import { applyCondition } from "./wear.js";

export const VEHICLE_BUILD_SCHEMA_VERSION = 1 as const;

/**
 * Slot IDs intentionally begin with the legacy catalogue categories. New
 * component systems can add slots without changing the meaning of existing
 * saves; a platform profile controls which slots actually exist on a car.
 */
export type VehicleBuildSlotId = string;

export interface VehicleBuildSlotDefinition {
  id: VehicleBuildSlotId;
  label: string;
  /** Capacity is data-driven so future platforms can expose multi-fit slots. */
  cardinality: "single" | "multiple";
  maxItems: number;
  allowedCategories: readonly EnginePartCategory[];
}

export interface VehicleBuildSlotProfile {
  /** A stable profile identifier. Exact vehicle IDs are used until platform families are catalogued. */
  profileId: string;
  vehicleId: string;
  slots: readonly VehicleBuildSlotDefinition[];
}

export interface InstalledComponentRef {
  definitionId: string;
  /** Stable within this build; enables per-instance setup and condition later. */
  instanceId: string;
  slotId: VehicleBuildSlotId;
}

export interface VehicleBuildEngineSetup {
  ecu: EngineECUSettings;
}

/** User-adjustable values only. Clutch capacity is derived from fitted hardware. */
export interface VehicleBuildTransmissionSetup {
  gearRatios: number[];
  finalDriveRatio: number;
}

/** Persisted condition for one installed component instance. */
export interface VehicleComponentCondition {
  /** Latest measured load divided by the component's rated load; null when unavailable. */
  stressRatio: number | null;
  /** Accumulated service-life fraction, 0 = new and 1 = consumed. */
  wear: number;
  /** Persistent structural damage fraction, 0 = undamaged and 1 = failed. */
  damage: number;
}

export interface VehicleBuild {
  schemaVersion: typeof VEHICLE_BUILD_SCHEMA_VERSION;
  buildId: string;
  vehicleId: string;
  installedComponents: InstalledComponentRef[];
  engineSetup: VehicleBuildEngineSetup;
  transmissionSetup: VehicleBuildTransmissionSetup;
  chassisSetup: ChassisTuningSettings;
  /** Legacy aggregate condition remains for compatibility during migration. */
  condition?: CarCondition;
  /** Persistent per-instance component condition; absent in older v1 saves means an empty map. */
  componentConditions: Record<string, VehicleComponentCondition>;
  /** Unknown legacy IDs are retained instead of being silently discarded. */
  orphanedLegacyPartIds: string[];
}

export interface LegacyVehicleBuildData {
  installedPartIds?: readonly string[];
  ecu?: Partial<EngineECUSettings> | null;
  transmission?: Partial<TransmissionTuningSettings> | null;
  chassis?: Partial<ChassisTuningSettings> | null;
  condition?: CarCondition | null;
  buildId?: string;
}

export type VehicleBuildIssueCode =
  | "vehicle-mismatch"
  | "unknown-slot"
  | "unknown-component"
  | "slot-category-mismatch"
  | "slot-capacity-exceeded"
  | "duplicate-instance"
  | "invalid-schema"
  | "incompatible-build";

export interface VehicleBuildIssue {
  code: VehicleBuildIssueCode;
  message: string;
  severity: "error" | "warning";
  componentId?: string;
  slotId?: string;
}

export interface VehicleBuildResolutionOptions {
  /** Matches the existing loadBuiltVehicle() contract when false. */
  applyTransmissionSetup?: boolean;
  /** Matches the existing loadBuiltVehicle() contract when false. */
  applyChassisSetup?: boolean;
  /** Aggregate career condition is applied only to race/current-car snapshots. */
  applyCondition?: boolean;
}

export interface ResolvedVehicleBuild {
  /** Derived simulation input. Treat as an owned snapshot; do not persist it. */
  vehicle: VehicleSpec;
  build: VehicleBuild;
  installedPartIds: string[];
  installedParts: EnginePartDefinition[];
  addedMassKg: number;
  referencePartsValueCredits: number;
  issues: VehicleBuildIssue[];
}

export interface VehicleBuildMigrationResult {
  build: VehicleBuild;
  migrated: boolean;
  migratedFrom: number | "legacy";
  warnings: string[];
}

const CATEGORY_LABELS: Record<EnginePartCategory, string> = {
  induction: "Forced induction",
  nitrous: "Nitrous system",
  intake: "Intake",
  exhaust: "Exhaust",
  "fuel-system": "Fuel system",
  "fuel-pump": "Fuel pump",
  intercooler: "Intercooler",
  radiator: "Radiator",
  "oil-cooler": "Oil cooler",
  camshaft: "Camshaft",
  "cylinder-head": "Cylinder head",
  "bottom-end": "Engine internals",
  flywheel: "Flywheel",
  clutch: "Clutch",
  gearbox: "Gearbox",
  tyres: "Tyres",
  weight: "Weight reduction",
  "displacement": "Displacement",
  "compression": "Compression",
  "valvetrain": "Valvetrain",
  "crankshaft": "Crankshaft",
  "water-injection": "Water injection",
  "coolant-fan": "Cooling fans",
  "water-pump": "Water pump",
  "oil-system": "Oil system",
  "driveline": "Driveshaft",
  "differential": "Differential",
  "torque-converter": "Torque converter",
  "boost-control": "Boost control",
  "wheels": "Wheels",
  "hood": "Body panels",
  "seats": "Seats",
  "glazing": "Glazing",
  "battery": "Battery",
  "aero": "Aerodynamics",
  "springs": "Springs",
  "weight-balance": "Weight balance",
  "bearings": "Wheel bearings",
};

const CATEGORY_ORDER: readonly EnginePartCategory[] = [
  "induction", "nitrous", "intake", "exhaust", "fuel-system", "fuel-pump", "intercooler", "radiator", "oil-cooler",
  "camshaft", "cylinder-head", "bottom-end", "flywheel", "clutch", "gearbox",
  "tyres", "weight",
  "displacement", "compression", "valvetrain", "crankshaft", "water-injection", "coolant-fan", "water-pump",
  "oil-system", "driveline", "differential", "torque-converter",
  "boost-control", "wheels", "hood", "seats", "glazing", "battery", "aero", "springs", "weight-balance", "bearings",
];

const PART_BY_ID = new Map(ENGINE_PART_CATALOG.map((part) => [part.id, part]));

export function getVehicleBuildSlotProfile(vehicle: VehicleSpec): VehicleBuildSlotProfile {
  const slots = new Map<string, VehicleBuildSlotDefinition>();
  for (const category of CATEGORY_ORDER) {
    slots.set(category, {
      id: category,
      label: CATEGORY_LABELS[category],
      cardinality: "single",
      maxItems: 1,
      allowedCategories: [category],
    });
  }
  for (const part of ENGINE_PART_CATALOG) {
    const slotId = part.slotId ?? part.category;
    const existing = slots.get(slotId);
    if (existing) {
      if (!existing.allowedCategories.includes(part.category)) {
        slots.set(slotId, { ...existing, allowedCategories: [...existing.allowedCategories, part.category] });
      }
    } else {
      slots.set(slotId, {
        id: slotId as VehicleBuildSlotId,
        label: slotId === "intake-duct" ? "Intake duct" : slotId === "intake-manifold" ? "Intake manifold" : slotId === "injectors" ? "Injectors" : slotId === "fuel-pressure-regulator" ? "Fuel pressure regulator" : slotId,
        cardinality: "single",
        maxItems: 1,
        allowedCategories: [part.category],
      });
    }
  }
  return {
    profileId: `vehicle:${vehicle.id}:physical-slots-v1`,
    vehicleId: vehicle.id,
    slots: [...slots.values()],
  };
}

function cloneCondition(condition: CarCondition | null | undefined): CarCondition | undefined {
  return condition ? { ...condition } : undefined;
}

function cloneBuild(build: VehicleBuild): VehicleBuild {
  return {
    ...build,
    installedComponents: build.installedComponents.map((item) => ({ ...item })),
    engineSetup: { ecu: { ...build.engineSetup.ecu } },
    transmissionSetup: {
      gearRatios: [...build.transmissionSetup.gearRatios],
      finalDriveRatio: build.transmissionSetup.finalDriveRatio,
    },
    chassisSetup: { ...build.chassisSetup },
    ...(build.condition ? { condition: cloneCondition(build.condition)! } : {}),
    componentConditions: Object.fromEntries(Object.entries(build.componentConditions ?? {}).map(([id, state]) => [
      id, { ...state },
    ])),
    orphanedLegacyPartIds: [...build.orphanedLegacyPartIds],
  };
}

/**
 * Converts the current split localStorage/career representation into the
 * canonical domain object. The legacy part IDs are kept as definition refs;
 * unknown IDs are preserved in orphanedLegacyPartIds for later recovery.
 */
export function createVehicleBuildFromLegacy(
  vehicle: VehicleSpec,
  legacy: LegacyVehicleBuildData = {},
): VehicleBuild {
  const partIds = [...(legacy.installedPartIds ?? [])];
  const knownPartIds = partIds.filter((id) => PART_BY_ID.has(id));
  const orphanedLegacyPartIds = partIds.filter((id) => !PART_BY_ID.has(id));
  const assembled = buildVehicleWithParts(vehicle, knownPartIds);

  const ecuCandidate = {
    ...assembled.vehicle.engine.ecu,
    launchControlEnabled: true,
    ...(legacy.ecu ?? {}),
  };
  const transmissionDefaults = getDefaultTransmissionTuning(assembled.vehicle);
  const chassisDefaults = getDefaultChassisTuning(assembled.vehicle);

  const installedComponents: InstalledComponentRef[] = assembled.installedParts.map((part) => ({
    definitionId: part.id,
    instanceId: `legacy:${part.id}`,
    slotId: (part.slotId ?? part.category) as VehicleBuildSlotId,
  }));

  return {
    schemaVersion: VEHICLE_BUILD_SCHEMA_VERSION,
    buildId: legacy.buildId ?? `build:${vehicle.id}`,
    vehicleId: vehicle.id,
    installedComponents,
    engineSetup: {
      ecu: normalizeEngineECUSettings(assembled.vehicle.engine, ecuCandidate),
    },
    transmissionSetup: (() => {
      const normalized = normalizeTransmissionTuning(assembled.vehicle, {
        ...transmissionDefaults,
        ...(legacy.transmission ?? {}),
      });
      return {
        gearRatios: [...normalized.gearRatios],
        finalDriveRatio: normalized.finalDriveRatio,
      };
    })(),
    chassisSetup: normalizeChassisTuning(assembled.vehicle, {
      ...chassisDefaults,
      ...(legacy.chassis ?? {}),
    }),
    ...(legacy.condition ? { condition: cloneCondition(legacy.condition)! } : {}),
    componentConditions: {},
    orphanedLegacyPartIds,
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

/**
 * Migrates either a v1 VehicleBuild or the old split-store snapshot shape.
 * Future schema versions are rejected rather than misread or overwritten.
 */
export function migrateVehicleBuild(
  vehicle: VehicleSpec,
  raw: unknown,
): VehicleBuildMigrationResult {
  const record = asRecord(raw);
  if (!record) {
    return {
      build: createVehicleBuildFromLegacy(vehicle),
      migrated: true,
      migratedFrom: "legacy",
      warnings: ["No readable build object was supplied; a stock build was created."],
    };
  }

  const rawVersion = record.schemaVersion;
  if (typeof rawVersion === "number" && rawVersion > VEHICLE_BUILD_SCHEMA_VERSION) {
    throw new Error(
      `VehicleBuild schema ${rawVersion} is newer than supported schema ${VEHICLE_BUILD_SCHEMA_VERSION}.`,
    );
  }

  if (rawVersion === VEHICLE_BUILD_SCHEMA_VERSION) {
    const engineSetup = asRecord(record.engineSetup);
    const transmissionSetup = asRecord(record.transmissionSetup);
    const chassisSetup = asRecord(record.chassisSetup);
    const ecu = engineSetup ? asRecord(engineSetup.ecu) : null;
    const installed = record.installedComponents;
    const referencesAreValid = Array.isArray(installed) && installed.every((item) => {
      const entry = asRecord(item);
      return entry
        && typeof entry.definitionId === "string"
        && typeof entry.instanceId === "string"
        && typeof entry.slotId === "string";
    });
    const setupIsValid = ecu !== null
      && typeof ecu.boostTargetBar === "number"
      && typeof ecu.targetLambda === "number"
      && typeof ecu.highLoadIgnitionAdvanceDeg === "number"
      && typeof ecu.revLimiterRpm === "number"
      && typeof ecu.launchControlEnabled === "boolean"
      && typeof ecu.launchControlRpm === "number"
      && transmissionSetup !== null
      && Array.isArray(transmissionSetup.gearRatios)
      && transmissionSetup.gearRatios.every((value) => typeof value === "number")
      && typeof transmissionSetup.finalDriveRatio === "number"
      && chassisSetup !== null
      && typeof chassisSetup.frontPressureKpa === "number"
      && typeof chassisSetup.rearPressureKpa === "number"
      && typeof chassisSetup.rideHeightMm === "number";
    if (
      typeof record.buildId !== "string"
      || typeof record.vehicleId !== "string"
      || !referencesAreValid
      || !setupIsValid
      || !Array.isArray(record.orphanedLegacyPartIds)
      || !record.orphanedLegacyPartIds.every((id) => typeof id === "string")
    ) {
      throw new Error("Invalid VehicleBuild v1: required identity, component, setup or orphan fields are missing.");
    }
    if (record.componentConditions !== undefined
      && (!asRecord(record.componentConditions)
        || Object.values(asRecord(record.componentConditions)!).some((state) => {
          const entry = asRecord(state);
          return !entry
            || !(entry.stressRatio === null || (typeof entry.stressRatio === "number"
              && Number.isFinite(entry.stressRatio) && entry.stressRatio >= 0))
            || typeof entry.wear !== "number" || !Number.isFinite(entry.wear) || entry.wear < 0 || entry.wear > 1
            || typeof entry.damage !== "number" || !Number.isFinite(entry.damage) || entry.damage < 0 || entry.damage > 1;
        }))) {
      throw new Error("Invalid VehicleBuild v1: componentConditions contains an invalid component state.");
    }
    const candidate = {
      ...record,
      componentConditions: asRecord(record.componentConditions) ?? {},
    } as unknown as VehicleBuild;
    const build = cloneBuild(candidate);
    const issues = validateVehicleBuild(build, vehicle);
    const errors = issues.filter((issue) => issue.severity === "error");
    if (errors.length) {
      throw new Error(`Invalid VehicleBuild: ${errors.map((issue) => issue.message).join(" ")}`);
    }
    return {
      build,
      migrated: false,
      migratedFrom: VEHICLE_BUILD_SCHEMA_VERSION,
      warnings: issues.filter((issue) => issue.severity === "warning").map((issue) => issue.message),
    };
  }

  const legacy: LegacyVehicleBuildData = {
    installedPartIds: Array.isArray(record.installedPartIds)
      ? record.installedPartIds.filter((item): item is string => typeof item === "string")
      : Array.isArray(record.installed)
        ? record.installed.filter((item): item is string => typeof item === "string")
        : [],
    ecu: asRecord(record.ecu) as Partial<EngineECUSettings> | null,
    transmission: asRecord(record.transmission) as Partial<TransmissionTuningSettings> | null,
    chassis: asRecord(record.chassis) as Partial<ChassisTuningSettings> | null,
    condition: asRecord(record.condition) as unknown as CarCondition | null,
    buildId: typeof record.buildId === "string" ? record.buildId : undefined,
  };
  const build = createVehicleBuildFromLegacy(vehicle, legacy);
  return {
    build,
    migrated: true,
    migratedFrom: typeof rawVersion === "number" ? rawVersion : "legacy",
    warnings: build.orphanedLegacyPartIds.map((id) =>
      `Legacy part "${id}" is unknown to this catalogue and was preserved as an orphan.`),
  };
}

export function validateVehicleBuild(
  build: VehicleBuild,
  vehicle: VehicleSpec,
  profile: VehicleBuildSlotProfile = getVehicleBuildSlotProfile(vehicle),
): VehicleBuildIssue[] {
  const issues: VehicleBuildIssue[] = [];
  if (build.schemaVersion !== VEHICLE_BUILD_SCHEMA_VERSION) {
    issues.push({
      code: "invalid-schema",
      message: `Unsupported VehicleBuild schema version: ${String(build.schemaVersion)}.`,
      severity: "error",
    });
  }
  if (build.vehicleId !== vehicle.id || profile.vehicleId !== vehicle.id) {
    issues.push({
      code: "vehicle-mismatch",
      message: `Build/profile vehicle does not match target vehicle "${vehicle.id}".`,
      severity: "error",
    });
  }

  if (!build.componentConditions || typeof build.componentConditions !== "object"
    || Array.isArray(build.componentConditions)) {
    issues.push({
      code: "invalid-schema",
      message: "Build componentConditions must be a record keyed by component instance ID.",
      severity: "error",
    });
  } else {
    for (const [instanceId, state] of Object.entries(build.componentConditions)) {
      if (!instanceId.trim() || !state || typeof state !== "object"
        || !(state.stressRatio === null || (Number.isFinite(state.stressRatio) && state.stressRatio >= 0))
        || !Number.isFinite(state.wear) || state.wear < 0 || state.wear > 1
        || !Number.isFinite(state.damage) || state.damage < 0 || state.damage > 1) {
        issues.push({
          code: "invalid-schema",
          message: `Invalid component condition for instance "${instanceId}".`,
          severity: "error",
          componentId: instanceId,
        });
      }
    }
  }

  const slots = new Map(profile.slots.map((slot) => [slot.id, slot]));
  const counts = new Map<VehicleBuildSlotId, number>();
  const instances = new Set<string>();

  for (const installed of build.installedComponents) {
    if (instances.has(installed.instanceId)) {
      issues.push({
        code: "duplicate-instance",
        message: `Duplicate component instance ID "${installed.instanceId}".`,
        severity: "error",
        componentId: installed.definitionId,
        slotId: installed.slotId,
      });
    }
    instances.add(installed.instanceId);

    const slot = slots.get(installed.slotId);
    if (!slot) {
      issues.push({
        code: "unknown-slot",
        message: `Slot "${installed.slotId}" is not present on profile "${profile.profileId}".`,
        severity: "error",
        componentId: installed.definitionId,
        slotId: installed.slotId,
      });
      continue;
    }

    const part = getEnginePart(installed.definitionId);
    if (!part) {
      issues.push({
        code: "unknown-component",
        message: `Component "${installed.definitionId}" is not in the current catalogue.`,
        severity: "error",
        componentId: installed.definitionId,
        slotId: installed.slotId,
      });
      continue;
    }

    if ((part.slotId ?? part.category) !== installed.slotId || !slot.allowedCategories.includes(part.category)) {
      issues.push({
        code: "slot-category-mismatch",
        message: `${part.name} cannot be installed in slot "${installed.slotId}".`,
        severity: "error",
        componentId: installed.definitionId,
        slotId: installed.slotId,
      });
    }

    const count = (counts.get(installed.slotId) ?? 0) + 1;
    counts.set(installed.slotId, count);
    if (count > slot.maxItems || (slot.cardinality === "single" && count > 1)) {
      issues.push({
        code: "slot-capacity-exceeded",
        message: `Slot "${slot.label}" accepts at most ${slot.maxItems} component(s).`,
        severity: "error",
        componentId: installed.definitionId,
        slotId: installed.slotId,
      });
    }
  }

  for (const id of build.orphanedLegacyPartIds) {
    issues.push({
      code: "unknown-component",
      message: `Unknown legacy part "${id}" is preserved but is not active in the resolved build.`,
      severity: "warning",
      componentId: id,
    });
  }

  if (!issues.some((issue) => issue.severity === "error")) {
    try {
      buildVehicleWithParts(vehicle, build.installedComponents.map((item) => item.definitionId));
    } catch (error) {
      issues.push({
        code: "incompatible-build",
        message: error instanceof Error ? error.message : String(error),
        severity: "error",
      });
    }
  }
  return issues;
}

/**
 * The one shared resolver for a build snapshot. Parts are resolved first,
 * followed by ECU, transmission, chassis and (optionally) aggregate condition.
 */
export function resolveVehicleBuild(
  baseVehicle: VehicleSpec,
  sourceBuild: VehicleBuild,
  options: VehicleBuildResolutionOptions = {},
  profile: VehicleBuildSlotProfile = getVehicleBuildSlotProfile(baseVehicle),
): ResolvedVehicleBuild {
  const build = cloneBuild(sourceBuild);
  const issues = validateVehicleBuild(build, baseVehicle, profile);
  const errors = issues.filter((issue) => issue.severity === "error");
  if (errors.length) {
    throw new Error(`Cannot resolve VehicleBuild: ${errors.map((issue) => issue.message).join(" ")}`);
  }

  const installedPartIds = build.installedComponents.map((item) => item.definitionId);
  let result: LegacyVehicleBuildResult;
  try {
    result = buildVehicleWithParts(baseVehicle, installedPartIds);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Cannot resolve VehicleBuild for ${baseVehicle.id}: ${message}`);
  }

  let vehicle = {
    ...result.vehicle,
    engine: applyEngineECUSettings(result.vehicle.engine, build.engineSetup.ecu),
  };
  if (options.applyTransmissionSetup !== false) {
    vehicle = applyTransmissionTuning(vehicle, {
      ...build.transmissionSetup,
      // Capacity belongs to the fitted clutch hardware, not the tune save.
      clutchTorqueCapacityNm: vehicle.transmission.clutchTorqueCapacityNm,
    });
  }
  if (options.applyChassisSetup !== false) {
    vehicle = applyChassisTuning(vehicle, build.chassisSetup);
  }
  if (options.applyCondition && build.condition) {
    vehicle = applyCondition(vehicle, build.condition);
  }

  return {
    vehicle,
    build,
    installedPartIds: [...result.installedPartIds],
    installedParts: [...result.installedParts],
    addedMassKg: result.addedMassKg,
    referencePartsValueCredits: result.referencePartsValueCredits,
    issues,
  };
}
