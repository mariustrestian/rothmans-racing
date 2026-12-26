import type { EngineSpec, EngineInternalComponentSpec } from "./types.js";

export interface EngineMechanicalLimits {
  /** Lowest active BMEP ceiling, in bar. */
  maximumBMEPBar: number;
  /** Component instances tied for the lowest active BMEP ceiling. */
  limitingComponentIds: string[];
  /** Lowest active mechanical engine-speed ceiling, in RPM. */
  maximumRpm: number;
  /** Component instances tied for the lowest active RPM ceiling. */
  rpmLimitComponentIds: string[];
}

function collectInternalComponents(engine: EngineSpec): EngineInternalComponentSpec[] {
  const internals = engine.internals;
  if (!internals) return [];

  return [
    internals.block,
    internals.crankshaft,
    ...internals.pistons,
    ...internals.connectingRods,
    ...internals.mainBearings,
    ...internals.rodBearings,
  ];
}

/**
 * Resolves mechanical BMEP and RPM ceilings from the baseline engine and
 * every component for which a sourced/estimated limit has been supplied.
 *
 * Cylinder-pressure ratings are deliberately not converted here: their
 * relationship to brake mean effective pressure depends on combustion
 * phasing and the pressure trace, which this simulation does not yet model.
 */
export function resolveEngineMechanicalLimits(engine: EngineSpec): EngineMechanicalLimits {
  const components = collectInternalComponents(engine);
  const ratedLimits = components.flatMap((component) => component.maximumBMEPBar
    ? [{ instanceId: component.instanceId, maximumBMEPBar: component.maximumBMEPBar.value }]
    : []);
  const maximumBMEPBar = Math.min(
    engine.maximumBMEPBar,
    ...ratedLimits.map((entry) => entry.maximumBMEPBar),
  );
  const limitingComponentIds = ratedLimits
    .filter((entry) => Math.abs(entry.maximumBMEPBar - maximumBMEPBar) <= 1e-9)
    .map((entry) => entry.instanceId)
    .sort();

  const ratedRpmLimits = components.flatMap((component) => component.maximumRpm
    ? [{ instanceId: component.instanceId, maximumRpm: component.maximumRpm.value }]
    : []);
  const maximumRpm = Math.min(
    engine.geometry.redlineRpm,
    ...ratedRpmLimits.map((entry) => entry.maximumRpm),
  );
  const rpmLimitComponentIds = ratedRpmLimits
    .filter((entry) => Math.abs(entry.maximumRpm - maximumRpm) <= 1e-9)
    .map((entry) => entry.instanceId)
    .sort();

  return { maximumBMEPBar, limitingComponentIds, maximumRpm, rpmLimitComponentIds };
}
