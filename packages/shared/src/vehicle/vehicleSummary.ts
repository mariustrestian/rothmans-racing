import { createEngineDynoCurve } from "./engineSimulation.js";
import { validateVehicleSpec } from "./validation.js";
import type { EngineSimulationSummary, VehicleSpec } from "./types.js";

export function summarizeVehicle(vehicle: VehicleSpec): EngineSimulationSummary {
  validateVehicleSpec(vehicle);
  const scale = vehicle.torqueScale ?? 1;
  const curve = createEngineDynoCurve(vehicle.engine).map((point) => scale === 1 ? point : {
    ...point, torqueNm: point.torqueNm * scale, powerKw: point.powerKw * scale, powerHp: point.powerHp * scale,
  });
  const peakPower = curve.reduce((best, point) => point.powerHp > best.powerHp ? point : best, curve[0]!);
  const peakTorque = curve.reduce((best, point) => point.torqueNm > best.torqueNm ? point : best, curve[0]!);

  return {
    curve,
    peakPower,
    peakTorque,
    totalMassKg: vehicle.chassis.curbMassKg + vehicle.chassis.driverMassKg + vehicle.chassis.fuelMassKg,
  };
}
