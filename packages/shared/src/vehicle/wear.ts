/**
 * Wear, consumables and breakdowns. All rates are game-balance values, scaled so
 * that a player meets maintenance within a few dozen races, not real service
 * intervals.
 */
import type { VehicleSpec } from "./types.js";

export type FaultId = "misfire" | "boost-leak" | "clutch-slip" | "radiator" | "oil-leak" | "puncture" | "gearbox";

export interface CarCondition {
  odometerKm: number;
  fuelL: number;
  /** 0..1, where 1 is new. */
  oil: number;
  coolant: number;
  tyres: number;
  clutch: number;
  engine: number;
  fault: FaultId | null;
  /** Grows by about one per race; a breakdown happens when it reaches faultAt. */
  faultClock: number;
  faultAt: number;
}

/** How the car was treated during one run. */
export interface RunReport {
  distanceM: number;
  limiterS: number;
  wheelspinS: number;
  nitrousS: number;
  /** Manual gear changes made without lifting off the throttle. */
  throttleShifts: number;
  maxClutchTemperatureC: number;
  /** Time-weighted engine-speed histogram captured during the green-light portion of the run. */
  engineRpmExposure?: Array<{ rpm: number; durationS: number }>;
  /** Time spent above the turbocharger shaft-speed limit during the run. */
  turboOverspeedS?: number;
  /** Time spent materially above the ECU boost target during the run. */
  turboOverboostS?: number;
  /** Full-throttle seconds on a knocking calibration, weighted by its severity. */
  knockS?: number;
  /** Seconds the engine ran hot enough to lose power. */
  overheatS?: number;
}

export const FAULTS: Record<FaultId, { repairCost: number }> = {
  misfire: { repairCost: 600 },
  "boost-leak": { repairCost: 450 },
  "clutch-slip": { repairCost: 700 },
  radiator: { repairCost: 500 },
  "oil-leak": { repairCost: 400 },
  puncture: { repairCost: 150 },
  gearbox: { repairCost: 800 },
};

/** Below this share a fluid no longer protects the engine. */
export const LOW_FLUID = 0.3;
const FUEL_DENSITY_KG_L = 0.745;

const clamp = (value: number, min = 0, max = 1): number => Math.min(max, Math.max(min, value));

function nextFaultAt(random: () => number): number {
  return 10 + Math.floor(random() * 11);
}

export function createCarCondition(odometerKm: number, fuelL: number, random: () => number = Math.random): CarCondition {
  return {
    odometerKm, fuelL, oil: 1, coolant: 1, tyres: 1, clutch: 1, engine: 1,
    fault: null, faultClock: 0, faultAt: nextFaultAt(random),
  };
}

/** Fuel for one event, including the drive to the strip. */
export function fuelForRun(distanceM: number): number {
  return distanceM >= 1_000 ? 4 : 2.5;
}

/** Returns a copy of the vehicle as it drives in its present state. */
export function applyCondition(vehicle: VehicleSpec, condition: CarCondition): VehicleSpec {
  const result = structuredClone(vehicle);
  const { engine, transmission } = result;
  const fault = condition.fault;

  engine.condition.health = clamp(condition.engine);
  // The dyno model's health factor is gentle, so a tired engine also loses pressure.
  engine.naturallyAspiratedBMEPBar *= 0.7 + 0.3 * clamp(condition.engine);
  if (condition.oil < LOW_FLUID) engine.baseFrictionMepBar *= 1.25;
  if (condition.coolant < LOW_FLUID) {
    engine.condition.coolantTemperatureC = 122;
    engine.condition.oilTemperatureC = 155;
  }
  transmission.clutchHealth = clamp(0.45 + 0.55 * condition.clutch);
  for (const tyre of [result.frontTires, result.rearTires]) tyre.treadHealth = clamp(condition.tyres);
  result.chassis.fuelMassKg = Math.max(0, condition.fuelL) * FUEL_DENSITY_KG_L;

  if (fault === "misfire") engine.naturallyAspiratedBMEPBar *= 0.8;
  if (fault === "clutch-slip") transmission.clutchHealth *= 0.6;
  if (fault === "puncture") {
    for (const tyre of [result.frontTires, result.rearTires]) tyre.frictionCoefficient *= 0.78;
  }
  if (fault === "gearbox") transmission.shiftTimeMultiplier = (transmission.shiftTimeMultiplier ?? 1) * 3;
  if (fault === "boost-leak" && engine.turbocharger) {
    engine.turbocharger.maxBoostBar *= 0.55;
    engine.ecu.boostTargetBar = Math.min(engine.ecu.boostTargetBar, engine.turbocharger.maxBoostBar);
  }
  return result;
}

/** Breakdowns lean towards whatever was abused, but any part can fail. */
function chooseFault(vehicle: VehicleSpec, condition: CarCondition, run: RunReport, random: () => number): FaultId {
  const weights: Array<[FaultId, number]> = [
    ["misfire", 1 + run.limiterS + (run.knockS ?? 0) * 0.5],
    ["clutch-slip", 1 + run.throttleShifts * 2 + (1 - condition.clutch) * 4],
    ["radiator", 1 + run.nitrousS * 0.4 + (run.overheatS ?? 0) * 0.5 + (1 - condition.coolant) * 3],
    ["oil-leak", 1 + run.limiterS + (1 - condition.oil) * 3],
    ["puncture", 1 + run.wheelspinS + (1 - condition.tyres) * 4],
    ["gearbox", 1 + run.throttleShifts],
  ];
  if (vehicle.engine.turbocharger) weights.push(["boost-leak",
    1 + run.nitrousS * 0.3 + (run.turboOverspeedS ?? 0) * 2 + (run.turboOverboostS ?? 0) * 0.5]);
  let pick = random() * weights.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [id, weight] of weights) {
    pick -= weight;
    if (pick <= 0) return id;
  }
  return weights[weights.length - 1]![0];
}

export function wearAfterRun(
  vehicle: VehicleSpec,
  before: CarCondition,
  run: RunReport,
  random: () => number = Math.random,
): { condition: CarCondition; newFault: FaultId | null } {
  const c = { ...before };
  const boost = vehicle.engine.turbocharger ? vehicle.engine.ecu.boostTargetBar : 0;
  const compound = vehicle.rearTires.compound;
  const softness = compound === "drag-radial" ? 2 : compound === "semi-slick" ? 1.4 : 1;

  c.odometerKm += run.distanceM >= 1_000 ? 10 : 5;
  c.fuelL = Math.max(0, c.fuelL - fuelForRun(run.distanceM));
  c.tyres = clamp(c.tyres - (0.01 + run.wheelspinS * 0.008) * softness);
  c.clutch = clamp(c.clutch - 0.004 - run.throttleShifts * 0.03
    - Math.max(0, run.maxClutchTemperatureC - 180) / 4_000);
  c.oil = clamp(c.oil - 0.045 - run.limiterS * 0.01 - run.nitrousS * 0.003);
  c.coolant = clamp(c.coolant - 0.028 - run.nitrousS * 0.003 - boost * 0.008 - (run.overheatS ?? 0) * 0.01);
  c.engine = clamp(c.engine - 0.002 - run.limiterS * 0.004 - run.nitrousS * 0.001 - boost * 0.002
    - (run.knockS ?? 0) * 0.004 - (run.overheatS ?? 0) * 0.004 - (run.turboOverspeedS ?? 0) * 0.001 - (run.turboOverboostS ?? 0) * 0.0003
    - (before.oil < LOW_FLUID ? 0.03 : 0) - (before.coolant < LOW_FLUID ? 0.03 : 0));
  if (c.fault === "oil-leak") c.oil = clamp(c.oil - 0.2);
  if (c.fault === "radiator") c.coolant = clamp(c.coolant - 0.25);

  let newFault: FaultId | null = null;
  if (c.fault === null) {
    const abuse = (run.limiterS * 0.1) + run.throttleShifts * 0.1 + run.wheelspinS * 0.04 + run.nitrousS * 0.02;
    c.faultClock += 1 + Math.min(0.5, abuse);
    if (c.faultClock >= c.faultAt) {
      newFault = chooseFault(vehicle, c, run, random);
      c.fault = newFault;
      c.faultClock = 0;
      c.faultAt = nextFaultAt(random);
      if (newFault === "oil-leak") c.oil = Math.min(c.oil, 0.25);
      if (newFault === "radiator") c.coolant = Math.min(c.coolant, 0.2);
    }
  }
  return { condition: c, newFault };
}

export interface WearNote {
  part: "engine" | "clutch" | "tyres";
  /** Share of the part's life lost in this run, 0..1. */
  lost: number;
  causes: Array<"knock" | "overheat" | "limiter" | "low-fluid" | "throttle-shifts" | "clutch-heat" | "wheelspin">;
}

/** Losses worth telling the driver about, with what caused them. Ordinary ageing is left out. */
export function explainWear(before: CarCondition, after: CarCondition, run: RunReport): WearNote[] {
  const notes: WearNote[] = [];
  const add = (part: WearNote["part"], causes: Array<[WearNote["causes"][number], boolean]>): void => {
    const found = causes.filter(([, present]) => present).map(([cause]) => cause);
    const lost = before[part] - after[part];
    if (found.length > 0 && lost >= 0.01) notes.push({ part, lost, causes: found });
  };
  add("engine", [
    ["knock", (run.knockS ?? 0) > 1],
    ["overheat", (run.overheatS ?? 0) > 1],
    ["limiter", run.limiterS > 1],
    ["low-fluid", before.oil < LOW_FLUID || before.coolant < LOW_FLUID],
  ]);
  add("clutch", [["throttle-shifts", run.throttleShifts > 0], ["clutch-heat", run.maxClutchTemperatureC > 220]]);
  add("tyres", [["wheelspin", run.wheelspinS > 1]]);
  return notes;
}
