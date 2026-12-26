import type { EngineMechanicalLoadSummary } from "./engineMechanicalLoads.js";
import type {
  EngineInternalComponentSpec,
  EngineSpec,
} from "./types.js";
import type { VehicleComponentCondition } from "./build.js";

export type VehicleComponentConditionMap = Record<string, VehicleComponentCondition>;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

function updateComponent(
  component: EngineInternalComponentSpec,
  current: VehicleComponentCondition | undefined,
  stressRatio: number | null,
  durationSeconds: number,
): VehicleComponentCondition {
  const previous = current ?? { stressRatio: null, wear: 0, damage: 0 };
  if (stressRatio === null) return previous;

  const wearRate = component.wearRatePerHourAtRatedLoad?.value ?? 0;
  const overloadRate = component.overloadDamageRatePerSecond?.value ?? 0;
  // Wear uses a provisional cubic load law; coefficients are explicit per-component
  // model data, with provenance. Damage is accumulated only beyond rated load.
  const wearIncrement = wearRate * stressRatio ** 3 * durationSeconds / 3_600;
  const overload = Math.max(0, stressRatio - 1);
  const damageIncrement = overloadRate * overload ** 2 * durationSeconds;

  return {
    stressRatio,
    wear: clamp(previous.wear + wearIncrement, 0, 1),
    damage: clamp(previous.damage + damageIncrement, 0, 1),
  };
}

/**
 * Applies one engine-load exposure sample to persistent component states.
 * Missing manufacturer limits mean stress is unknown; no wear or damage is
 * fabricated. Wear/damage rates are opt-in, provenance-tagged simulation
 * coefficients, not implied by the component's strength rating.
 */
export function updateEngineComponentConditions(
  current: VehicleComponentConditionMap,
  engine: EngineSpec,
  loads: EngineMechanicalLoadSummary,
  durationSeconds: number,
): VehicleComponentConditionMap {
  if (!Number.isFinite(durationSeconds) || durationSeconds < 0) {
    throw new RangeError("Component exposure duration must be finite and non-negative.");
  }
  if (!loads.available || !engine.internals) return { ...current };

  const next: VehicleComponentConditionMap = { ...current };
  for (const cylinder of loads.cylinders) {
    const piston = engine.internals.pistons[cylinder.cylinderIndex]!;
    const rod = engine.internals.connectingRods[cylinder.cylinderIndex]!;
    const rodRatios = [cylinder.tensileUtilization, cylinder.compressiveUtilization]
      .filter((value): value is number => value !== null);
    const rodStress = rodRatios.length > 0 ? Math.max(...rodRatios) : null;
    next[rod.instanceId] = updateComponent(rod, next[rod.instanceId], rodStress, durationSeconds);
    next[piston.instanceId] = updateComponent(
      piston, next[piston.instanceId], cylinder.pistonAxialUtilization, durationSeconds,
    );
  }
  return next;
}
