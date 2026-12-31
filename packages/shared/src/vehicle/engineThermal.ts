import type { EngineSpec } from "./types.js";

/**
 * A lumped two-mass thermal model: combustion heats the coolant and oil, the
 * radiator rejects heat once the thermostat opens, and oil sheds heat into the
 * coolant. Capacities and cooler sizes are game estimates, not OEM data.
 */
export interface EngineThermalState {
  coolantTemperatureC: number;
  oilTemperatureC: number;
  oilPressureBar: number;
}

const COOLANT_DERATE_START_C = 125;
const OIL_DERATE_START_C = 135;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Shaft power the stock cooling system is sized for. */
function ratedPowerKw(engine: EngineSpec): number {
  const rated = engine.factoryOutputCalibration?.ratedPeakPowerHp;
  if (rated !== undefined) return rated * 0.7457;
  const fuel = engine.fuelSystem;
  // Without a factory rating, take 28% of what the injectors can burn.
  return fuel.injectorCount * fuel.injectorFlowCcMin / 1_000 / 60 * fuel.fuelDensityKgL * 43_000 * 0.28;
}

/** The factory cooling system, with any figures the car declares taking priority. */
export function stockCooling(engine: EngineSpec): Required<NonNullable<EngineSpec["cooling"]>> {
  const litres = engine.geometry.displacementCc / 1_000;
  const rated = ratedPowerKw(engine);
  return {
    radiatorKwPerK: rated / 45,
    coolantCapacityKjPerK: 25 + litres * 8,
    oilCapacityKjPerK: 8 + litres * 3,
    oilCoolerKwPerK: rated / 150,
    ...engine.cooling,
  };
}

function oilPressureBar(rpm: number, oilTemperatureC: number): number {
  const thinning = clamp(1 - (oilTemperatureC - 90) * 0.004, 0.6, 1.2);
  return clamp(1 + rpm * 0.0008, 1, 5.5) * thinning;
}

export function createEngineThermalState(engine: EngineSpec): EngineThermalState {
  const { coolantTemperatureC, oilTemperatureC } = engine.condition;
  return { coolantTemperatureC, oilTemperatureC, oilPressureBar: oilPressureBar(engine.geometry.idleRpm, oilTemperatureC) };
}

export function stepEngineThermal(
  engine: EngineSpec,
  state: EngineThermalState,
  input: { shaftPowerKw: number; rpm: number; speedMps: number; ambientTemperatureC: number; dtSeconds: number },
): EngineThermalState {
  const { radiatorKwPerK, coolantCapacityKjPerK: coolantKjPerK, oilCapacityKjPerK: oilKjPerK,
    oilCoolerKwPerK: oilToCoolantKwPerK } = stockCooling(engine);

  const power = Math.max(0, input.shaftPowerKw);
  const thermostat = clamp((state.coolantTemperatureC - 85) / 10, 0, 1);
  // The fan alone gives half the radiator's airflow; road speed supplies the rest.
  const airflow = 0.5 + 0.5 * Math.min(1, input.speedMps / 25);
  const radiatorKw = radiatorKwPerK * thermostat * airflow
    * Math.max(0, state.coolantTemperatureC - input.ambientTemperatureC);
  const oilToCoolantKw = oilToCoolantKwPerK * (state.oilTemperatureC - state.coolantTemperatureC);

  const coolantTemperatureC = state.coolantTemperatureC
    + (power * 0.8 + oilToCoolantKw - radiatorKw) / coolantKjPerK * input.dtSeconds;
  const oilTemperatureC = state.oilTemperatureC
    + (power * 0.2 - oilToCoolantKw) / oilKjPerK * input.dtSeconds;
  return { coolantTemperatureC, oilTemperatureC, oilPressureBar: oilPressureBar(input.rpm, oilTemperatureC) };
}

/**
 * Torque multiplier for heat gained during a run. Heat already present in the
 * engine's condition is handled by the steady-state model, not counted again.
 */
export function thermalTorqueFactor(engine: EngineSpec, state: EngineThermalState): number {
  const coolantOver = state.coolantTemperatureC - Math.max(COOLANT_DERATE_START_C, engine.condition.coolantTemperatureC);
  const oilOver = state.oilTemperatureC - Math.max(OIL_DERATE_START_C, engine.condition.oilTemperatureC);
  return clamp(1 - Math.max(0, coolantOver) * 0.008 - Math.max(0, oilOver) * 0.004, 0.6, 1);
}
