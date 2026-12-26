import { calculateEngineMechanicalLoads, type EngineMechanicalLoadSummary } from "./engineMechanicalLoads.js";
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

/**
 * Integrates component exposure over the RPM histogram collected during an
 * actual run. Wear and damage accumulate for each occupied RPM bin; stressRatio
 * records the peak utilization observed during this run.
 */
export function updateEngineComponentConditionsFromExposure(
  current: VehicleComponentConditionMap,
  engine: EngineSpec,
  exposure: readonly { rpm: number; durationS: number }[],
): VehicleComponentConditionMap {
  const validExposure = exposure.filter((sample) => {
    if (!Number.isFinite(sample.rpm) || sample.rpm < 0
      || !Number.isFinite(sample.durationS) || sample.durationS < 0) {
      throw new RangeError("Engine RPM exposure samples must contain finite non-negative RPM and duration values.");
    }
    return sample.durationS > 0;
  });
  if (validExposure.length === 0 || !engine.internals) return { ...current };

  let next = { ...current };
  const peakStress = new Map<string, number>();
  for (const sample of validExposure) {
    const loads = calculateEngineMechanicalLoads(engine, sample.rpm);
    if (!loads.available) continue;

    next = updateEngineComponentConditions(next, engine, loads, sample.durationS);
    for (const cylinder of loads.cylinders) {
      const rod = engine.internals.connectingRods[cylinder.cylinderIndex]!;
      const piston = engine.internals.pistons[cylinder.cylinderIndex]!;
      const rodRatios = [cylinder.tensileUtilization, cylinder.compressiveUtilization]
        .filter((value): value is number => value !== null);
      const rodRatio = rodRatios.length > 0 ? Math.max(...rodRatios) : null;
      if (rodRatio !== null) {
        peakStress.set(rod.instanceId, Math.max(peakStress.get(rod.instanceId) ?? 0, rodRatio));
      }
      if (cylinder.pistonAxialUtilization !== null) {
        peakStress.set(
          piston.instanceId,
          Math.max(peakStress.get(piston.instanceId) ?? 0, cylinder.pistonAxialUtilization),
        );
      }
    }
  }

  for (const [instanceId, stressRatio] of peakStress) {
    const state = next[instanceId];
    if (state) next[instanceId] = { ...state, stressRatio };
  }
  return next;
}
