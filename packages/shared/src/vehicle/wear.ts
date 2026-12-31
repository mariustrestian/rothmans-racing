/**
 * Wear, consumables and breakdowns. All rates are game-balance values, scaled so
 * that a player meets maintenance within a few dozen races, not real service
 * intervals.
 */
import type { VehicleSpec } from "./types.js";

export type SystemId = "ignition" | "fuel" | "intake" | "turbo" | "head" | "bottomEnd" | "cooling"
  | "lubrication" | "exhaust" | "clutch" | "gearbox" | "driveline" | "suspension" | "tyres";

export type FaultId = "misfire" | "lambda" | "injector" | "fuel-pump" | "air-filter" | "boost-leak" | "turbo-seal"
  | "head-gasket" | "rod-knock" | "radiator" | "oil-leak" | "exhaust-leak" | "clutch-slip" | "gearbox"
  | "cv-joint" | "alignment" | "puncture" | "blown-engine";

export interface ActiveFault {
  id: FaultId;
  /** 1 is light; an unrepaired fault turns into 2. */
  severity: 1 | 2;
  /** Races driven with it. */
  races: number;
}

export interface CarCondition {
  odometerKm: number;
  fuelL: number;
  /** 0..1, where 1 is new. */
  oil: number;
  coolant: number;
  tyres: number;
  clutch: number;
  engine: number;
  faults: ActiveFault[];
  /** Hidden fatigue of every system; it breaks when it reaches its limit. */
  stress: Record<SystemId, number>;
  limits: Record<SystemId, number>;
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
  /** A breakdown that already happened on the track. */
  brokeInRace?: FaultId;
  /** A diesel ran away and was not stopped in time. */
  engineBlown?: boolean;
  /** A runaway diesel was stalled in time; the cause still needs repair. */
  runawayStopped?: boolean;
}

export const FAULTS: Record<FaultId, { system: SystemId; repairCost: number }> = {
  misfire: { system: "ignition", repairCost: 400 },
  lambda: { system: "ignition", repairCost: 250 },
  injector: { system: "fuel", repairCost: 350 },
  "fuel-pump": { system: "fuel", repairCost: 450 },
  "air-filter": { system: "intake", repairCost: 120 },
  "boost-leak": { system: "turbo", repairCost: 300 },
  "turbo-seal": { system: "turbo", repairCost: 700 },
  "head-gasket": { system: "head", repairCost: 900 },
  "rod-knock": { system: "bottomEnd", repairCost: 1_200 },
  radiator: { system: "cooling", repairCost: 400 },
  "oil-leak": { system: "lubrication", repairCost: 300 },
  "exhaust-leak": { system: "exhaust", repairCost: 220 },
  "clutch-slip": { system: "clutch", repairCost: 600 },
  gearbox: { system: "gearbox", repairCost: 700 },
  "cv-joint": { system: "driveline", repairCost: 350 },
  alignment: { system: "suspension", repairCost: 200 },
  puncture: { system: "tyres", repairCost: 150 },
  "blown-engine": { system: "bottomEnd", repairCost: 4_500 },
};

export const SYSTEMS: readonly SystemId[] = ["ignition", "fuel", "intake", "turbo", "head", "bottomEnd", "cooling",
  "lubrication", "exhaust", "clutch", "gearbox", "driveline", "suspension", "tyres"];

/** Fatigue added by one gentle race. */
const BASE_STRESS: Record<SystemId, number> = {
  ignition: 0.014, fuel: 0.01, intake: 0.012, turbo: 0.012, head: 0.006, bottomEnd: 0.005, cooling: 0.012,
  lubrication: 0.012, exhaust: 0.01, clutch: 0.012, gearbox: 0.012, driveline: 0.01, suspension: 0.01, tyres: 0.018,
};
/** No single run, however rough, adds more than this to one system. */
const MAX_ABUSE_STRESS = 0.6;
/** A light fault left unrepaired for this many races becomes a serious one. */
export const RACES_TO_WORSEN = 3;
/** A serious fault costs this much more to repair. */
const SERIOUS_REPAIR_FACTOR = 2.5;

/** Below this share a fluid no longer protects the engine. */
export const LOW_FLUID = 0.3;
const FUEL_DENSITY_KG_L = 0.745;

const clamp = (value: number, min = 0, max = 1): number => Math.min(max, Math.max(min, value));

function perSystem(value: (id: SystemId) => number): Record<SystemId, number> {
  return Object.fromEntries(SYSTEMS.map((id) => [id, value(id)])) as Record<SystemId, number>;
}

const nextLimit = (random: () => number): number => 0.8 + random() * 0.4;

export function createCarCondition(odometerKm: number, fuelL: number, random: () => number = Math.random): CarCondition {
  return {
    odometerKm, fuelL, oil: 1, coolant: 1, tyres: 1, clutch: 1, engine: 1, faults: [],
    // Parts start part-way through their life, so they do not all give up together.
    stress: perSystem(() => random() * 0.6),
    limits: perSystem(() => nextLimit(random)),
  };
}

export function repairCost(fault: ActiveFault): number {
  const base = FAULTS[fault.id].repairCost;
  return fault.id !== "blown-engine" && fault.severity === 2 ? Math.round(base * SERIOUS_REPAIR_FACTOR) : base;
}

export const isBlown = (condition: CarCondition): boolean => condition.faults.some((f) => f.id === "blown-engine");

/** Removes a repaired fault and whatever it had spoiled. */
export function repairFault(condition: CarCondition, id: FaultId): void {
  condition.faults = condition.faults.filter((f) => f.id !== id);
  condition.stress[FAULTS[id].system] = 0;
  if (id === "oil-leak" || id === "turbo-seal") condition.oil = 1;
  if (id === "radiator" || id === "head-gasket") condition.coolant = 1;
  if (id === "blown-engine") Object.assign(condition, { engine: 1, oil: 1, coolant: 1 });
}

/** Fuel for one event, including the drive to the strip. */
export function fuelForRun(distanceM: number): number {
  return distanceM >= 1_000 ? 4 : 2.5;
}

/** Changes the vehicle in place the way one fault makes it drive. */
function spoil(vehicle: VehicleSpec, { id, severity }: ActiveFault): void {
  const { engine, transmission, chassis } = vehicle;
  const by = <T>(light: T, serious: T): T => severity === 2 ? serious : light;
  const power = (light: number, serious: number): void => { engine.naturallyAspiratedBMEPBar *= by(light, serious); };
  const boost = (light: number, serious: number): void => {
    if (!engine.turbocharger) return;
    engine.turbocharger.maxBoostBar *= by(light, serious);
    engine.ecu.boostTargetBar = Math.min(engine.ecu.boostTargetBar, engine.turbocharger.maxBoostBar);
  };
  switch (id) {
    case "misfire": power(0.9, 0.76); break;
    case "lambda": power(0.95, 0.89); break;
    case "injector": power(0.92, 0.8); break;
    case "fuel-pump": power(0.9, 0.75); break;
    case "air-filter": power(0.95, 0.9); break;
    case "exhaust-leak": power(0.95, 0.9); break;
    case "boost-leak": boost(0.75, 0.5); power(0.98, 0.95); break;
    case "turbo-seal": boost(0.85, 0.65); break;
    case "head-gasket": power(0.9, 0.72); break;
    case "rod-knock": engine.baseFrictionMepBar *= by(1.2, 1.6); power(0.96, 0.88); break;
    case "radiator": engine.condition.coolantTemperatureC = Math.max(engine.condition.coolantTemperatureC, by(108, 122)); break;
    case "oil-leak": engine.baseFrictionMepBar *= by(1.04, 1.12); break;
    case "clutch-slip": transmission.clutchHealth *= by(0.75, 0.55); break;
    case "gearbox": transmission.shiftTimeMultiplier = (transmission.shiftTimeMultiplier ?? 1) * by(2, 3.5); break;
    case "cv-joint": transmission.drivetrainEfficiency *= by(0.93, 0.84); break;
    case "alignment": chassis.rollingResistanceCoefficient *= by(1.5, 2.4); break;
    case "puncture":
      // A soft tyre drags as well as grips worse.
      chassis.rollingResistanceCoefficient *= by(1.6, 2.6);
      for (const tyre of [vehicle.frontTires, vehicle.rearTires]) tyre.frictionCoefficient *= by(0.88, 0.72);
      break;
    case "blown-engine": power(0.3, 0.3); break;
  }
}

/** A copy of the vehicle with one more fault, for a breakdown in the middle of a race. */
export function applyFault(vehicle: VehicleSpec, fault: ActiveFault): VehicleSpec {
  const result = structuredClone(vehicle);
  spoil(result, fault);
  return result;
}

/** Returns a copy of the vehicle as it drives in its present state. */
export function applyCondition(vehicle: VehicleSpec, condition: CarCondition): VehicleSpec {
  const result = structuredClone(vehicle);
  const { engine, transmission } = result;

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
  // Builds stored before several faults at once may carry a condition without the list.
  for (const fault of condition.faults ?? []) spoil(result, fault);
  return result;
}

/** How much this run, so far or in full, has tired each system. */
function runStress(condition: CarCondition, run: RunReport): Record<SystemId, number> {
  // Gentle wear builds up with the distance covered, so it can also fail mid-race.
  const driven = clamp(run.distanceM / 500);
  const limiter = run.limiterS, knock = run.knockS ?? 0, heat = run.overheatS ?? 0;
  const nitrous = run.nitrousS, spin = run.wheelspinS, shifts = run.throttleShifts;
  const abuse: Partial<Record<SystemId, number>> = {
    ignition: limiter * 0.03 + knock * 0.01 + nitrous * 0.008,
    fuel: nitrous * 0.01,
    turbo: nitrous * 0.008 + (run.turboOverspeedS ?? 0) * 0.1 + (run.turboOverboostS ?? 0) * 0.03,
    head: limiter * 0.015 + knock * 0.02 + heat * 0.04 + nitrous * 0.012,
    bottomEnd: limiter * 0.04 + knock * 0.01,
    cooling: heat * 0.05,
    lubrication: limiter * 0.02,
    exhaust: limiter * 0.015,
    clutch: shifts * 0.08 + Math.max(0, run.maxClutchTemperatureC - 180) / 600,
    gearbox: shifts * 0.09,
    driveline: spin * 0.03 + shifts * 0.02,
    suspension: spin * 0.008,
    tyres: spin * 0.025,
  };
  // Running on worn-out consumables tires the parts that depend on them.
  const neglect: Partial<Record<SystemId, number>> = {
    ignition: condition.engine < 0.5 ? 0.05 : 0,
    exhaust: condition.engine < 0.5 ? 0.05 : 0,
    lubrication: condition.oil < LOW_FLUID ? 0.15 : 0,
    bottomEnd: condition.oil < LOW_FLUID ? 0.1 : 0,
    cooling: condition.coolant < LOW_FLUID ? 0.1 : 0,
    head: condition.coolant < LOW_FLUID ? 0.1 : 0,
    clutch: condition.clutch < 0.3 ? 0.12 : 0,
    tyres: condition.tyres < 0.3 ? 0.15 : 0,
  };
  return perSystem((id) => driven * (BASE_STRESS[id] + (neglect[id] ?? 0)) + Math.min(MAX_ABUSE_STRESS, abuse[id] ?? 0));
}

function faultsOf(vehicle: VehicleSpec, system: SystemId): FaultId[] {
  const turbo = vehicle.engine.turbocharger;
  return (Object.keys(FAULTS) as FaultId[]).filter((id) => FAULTS[id].system === system && id !== "blown-engine"
    && (system !== "turbo" || (Boolean(turbo) && (id !== "turbo-seal" || isDiesel(vehicle)))));
}

export const isDiesel = (vehicle: VehicleSpec): boolean => vehicle.engine.fuelSystem.fuelDensityKgL > 0.8;

/**
 * What breaks next given how this run has gone, if anything: the most overloaded
 * system that still has something left to break.
 */
export function dueFault(
  vehicle: VehicleSpec,
  before: CarCondition,
  run: RunReport,
  random: () => number = Math.random,
): FaultId | null {
  const added = runStress(before, run);
  let worst: FaultId[] = [];
  let worstRatio = 1;
  for (const system of SYSTEMS) {
    const ratio = (before.stress[system] + added[system]) / before.limits[system];
    if (ratio < worstRatio) continue;
    const free = faultsOf(vehicle, system).filter((id) => !before.faults.some((f) => f.id === id));
    if (free.length === 0) continue;
    worst = free;
    worstRatio = ratio;
  }
  return worst.length ? worst[Math.floor(random() * worst.length)]! : null;
}

/** Chance that a diesel starts running away during the next race. */
export function runawayChance(vehicle: VehicleSpec, condition: CarCondition): number {
  if (!isDiesel(vehicle) || !vehicle.engine.turbocharger || isBlown(condition)) return 0;
  const seal = condition.faults.find((f) => f.id === "turbo-seal");
  const boosted = Math.max(0, vehicle.engine.ecu.boostTargetBar - 1.2);
  return clamp(0.05 + (seal ? (seal.severity === 2 ? 0.4 : 0.2) : 0) + boosted * 0.08
    + (condition.engine < 0.5 ? 0.1 : 0), 0, 0.6);
}

export function wearAfterRun(
  vehicle: VehicleSpec,
  before: CarCondition,
  run: RunReport,
  random: () => number = Math.random,
): { condition: CarCondition; newFault: FaultId | null; worsened: FaultId[] } {
  const c: CarCondition = {
    ...before,
    faults: before.faults.map((f) => ({ ...f })),
    stress: { ...before.stress },
    limits: { ...before.limits },
  };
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

  // Old faults: leaks keep leaking, and a neglected light fault turns serious.
  const worsened: FaultId[] = [];
  for (const fault of c.faults) {
    const serious = fault.severity === 2;
    if (fault.id === "oil-leak" || fault.id === "turbo-seal") c.oil = clamp(c.oil - (serious ? 0.3 : 0.12));
    if (fault.id === "radiator" || fault.id === "head-gasket") c.coolant = clamp(c.coolant - (serious ? 0.3 : 0.15));
    if (fault.id === "rod-knock") c.engine = clamp(c.engine - (serious ? 0.08 : 0.03));
    fault.races += 1;
    if (!serious && fault.id !== "blown-engine" && fault.races >= RACES_TO_WORSEN) {
      fault.severity = 2;
      worsened.push(fault.id);
    }
  }

  const added = runStress(before, run);
  const newFault = run.brokeInRace ?? dueFault(vehicle, before, run, random);
  for (const system of SYSTEMS) c.stress[system] += added[system];
  const broken = [newFault, run.runawayStopped ? "turbo-seal" as const : null, run.engineBlown ? "blown-engine" as const : null];
  for (const id of broken) {
    if (!id || c.faults.some((f) => f.id === id)) continue;
    c.faults.push({ id, severity: id === "blown-engine" ? 2 : 1, races: 0 });
    c.stress[FAULTS[id].system] = 0;
    c.limits[FAULTS[id].system] = nextLimit(random);
    if (id === "oil-leak") c.oil = Math.min(c.oil, 0.4);
    if (id === "radiator") c.coolant = Math.min(c.coolant, 0.35);
  }
  if (run.engineBlown) Object.assign(c, { engine: 0.05, oil: 0 });
  return { condition: c, newFault, worsened };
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
