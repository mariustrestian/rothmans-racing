import type { EngineSpec } from "./types.js";

/** Records the current calibration as the factory one and leaves boost in hand on the turbo. */
export function withTuningReserve(engine: EngineSpec): EngineSpec {
  const turbo = engine.turbocharger;
  return {
    ...engine,
    factoryMap: {
      boostBar: engine.ecu.boostTargetBar,
      advanceDeg: engine.ecu.highLoadIgnitionAdvanceDeg,
      lambda: engine.ecu.targetLambda,
    },
    ...(turbo ? {
      turbocharger: { ...turbo, maxBoostBar: Number((turbo.maxBoostBar + 0.12 * (1 + turbo.maxBoostBar)).toFixed(2)) },
    } : {}),
  };
}
