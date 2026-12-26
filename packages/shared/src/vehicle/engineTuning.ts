import type { EngineECUSettings, EngineSpec } from "./types.js";
import { validateEngineSpec } from "./validation.js";
import { resolveEngineMechanicalLimits } from "./engineMechanicalLimits.js";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/**
 * Normalises untrusted/local settings against the installed engine hardware.
 * This does not make an unsafe tune safe; it only keeps values in valid ranges.
 */
export function normalizeEngineECUSettings(
  engine: EngineSpec,
  candidate: Partial<EngineECUSettings>,
): EngineECUSettings {
  const defaults = engine.ecu;
  const mechanicalRedline = resolveEngineMechanicalLimits(engine).maximumRpm;
  const minimumLimiter = engine.geometry.idleRpm + 500;
  const revLimiterRpm = Math.round(clamp(
    finiteOr(candidate.revLimiterRpm, defaults.revLimiterRpm),
    minimumLimiter,
    mechanicalRedline,
  ));
  const launchMaximum = Math.max(engine.geometry.idleRpm, revLimiterRpm - 200);
  const launchControlRpm = Math.round(clamp(
    finiteOr(candidate.launchControlRpm, defaults.launchControlRpm),
    engine.geometry.idleRpm,
    launchMaximum,
  ));
  const turboMaximum = engine.turbocharger?.maxBoostBar ?? 0;

  return {
    boostTargetBar: Number(clamp(
      finiteOr(candidate.boostTargetBar, defaults.boostTargetBar),
      0,
      turboMaximum,
    ).toFixed(2)),
    targetLambda: Number(clamp(
      finiteOr(candidate.targetLambda, defaults.targetLambda),
      0.65,
      1.10,
    ).toFixed(2)),
    highLoadIgnitionAdvanceDeg: Math.round(clamp(
      finiteOr(candidate.highLoadIgnitionAdvanceDeg, defaults.highLoadIgnitionAdvanceDeg),
      5,
      40,
    )),
    revLimiterRpm,
    launchControlEnabled: typeof candidate.launchControlEnabled === "boolean"
      ? candidate.launchControlEnabled
      : defaults.launchControlEnabled,
    launchControlRpm,
  };
}

/** Returns a cloned engine with a validated ECU calibration applied. */
export function applyEngineECUSettings(
  engine: EngineSpec,
  candidate: Partial<EngineECUSettings>,
): EngineSpec {
  const updated: EngineSpec = {
    ...engine,
    ecu: normalizeEngineECUSettings(engine, candidate),
  };
  validateEngineSpec(updated);
  return updated;
}
