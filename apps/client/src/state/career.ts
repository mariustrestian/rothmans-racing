import {
  FAULTS,
  VEHICLE_CATALOG,
  createCarCondition,
  fuelForRun,
  wearAfterRun,
  getEnginePart,
  getVehicleById,
  installEnginePart,
  pruneIncompatibleParts,
  removeEnginePart,
} from "@rothmans/shared";
import type { CarCondition, FaultId, RunReport, VehicleSpec } from "@rothmans/shared";
import { getVehicleStorageKey, saveSelectedVehicleId } from "./selectedVehicle";

export interface CarState {
  owned: string[];
  installed: string[];
  condition: CarCondition;
}

export interface CareerState {
  credits: number;
  cars: Record<string, CarState>;
  wonEventIds: string[];
  completedRaces: number;
  wins: number;
  draws: number;
  losses: number;
  /** A network race stake already taken from the balance and not yet settled. */
  pendingStake?: string;
}

export type RaceOutcome = "win" | "draw" | "loss";

/** Dealer prices; the starter car is free. */
export const CAR_PRICES: Record<string, number> = {
  "lada-2114-21114": 4_500,
  "opel-astra-f-c16se": 5_500,
  "lada-priora-21126": 6_500,
  "dacia-duster-i-k9k": 7_000,
  "toyota-corolla-e120-3zzfe": 8_000,
  "mercedes-w202-c180-m111": 9_500,
  "bmw-e39-520i-m54b22": 12_000,
};

const STORAGE_KEY = "rothmans-racing:career:v2";

/** Odometer readings the cars arrive with, and tank sizes. */
const ODOMETER_KM: Record<string, number> = {
  "lada-2114-21114": 156_000,
  "lada-priora-21126": 128_000,
  "opel-astra-f-c16se": 297_000,
  "dacia-duster-i-k9k": 184_000,
  "toyota-corolla-e120-3zzfe": 212_000,
  "mercedes-w202-c180-m111": 268_000,
  "bmw-e39-520i-m54b22": 241_000,
};
export const TANK_L: Record<string, number> = {
  "lada-2114-21114": 43,
  "lada-priora-21126": 43,
  "opel-astra-f-c16se": 52,
  "dacia-duster-i-k9k": 50,
  "toyota-corolla-e120-3zzfe": 55,
  "mercedes-w202-c180-m111": 62,
  "bmw-e39-520i-m54b22": 70,
};

function freshCar(vehicleId: string): CarState {
  return {
    owned: [], installed: [],
    condition: createCarCondition(ODOMETER_KM[vehicleId] ?? 150_000, TANK_L[vehicleId] ?? 50),
  };
}

/** Fills gaps in saves made before wear existed and discards corrupt numbers. */
function readCondition(vehicleId: string, saved: unknown): CarCondition {
  const result = freshCar(vehicleId).condition;
  const source = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>;
  for (const key of ["odometerKm", "fuelL", "oil", "coolant", "tyres", "clutch", "engine", "faultClock", "faultAt"] as const) {
    const value = source[key];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) result[key] = value;
  }
  if (typeof source.fault === "string" && source.fault in FAULTS) result.fault = source.fault as FaultId;
  return result;
}

const count = (value: unknown): number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
const partIds = (value: unknown): string[] => Array.isArray(value)
  ? [...new Set(value.filter((id): id is string => typeof id === "string" && getEnginePart(id) !== undefined))]
  : [];

function write(state: CareerState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn("[Rothmans Racing] Could not save the career:", error);
  }
}

/** Returns null until a starter car has been chosen. */
export function loadCareer(): CareerState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<CareerState>;
    const cars: Record<string, CarState> = {};
    for (const [id, car] of Object.entries(saved.cars ?? {})) {
      const vehicle = getVehicleById(id);
      if (!vehicle) continue;
      const owned = partIds(car?.owned);
      const installed = pruneIncompatibleParts(vehicle, partIds(car?.installed));
      cars[id] = { owned, installed, condition: readCondition(id, car?.condition) };
    }
    if (Object.keys(cars).length === 0) return null;
    return {
      credits: count(saved.credits),
      cars,
      wonEventIds: Array.isArray(saved.wonEventIds) ? saved.wonEventIds.filter((id) => typeof id === "string") : [],
      completedRaces: count(saved.completedRaces),
      wins: count(saved.wins),
      draws: count(saved.draws),
      losses: count(saved.losses),
      pendingStake: typeof saved.pendingStake === "string" ? saved.pendingStake : undefined,
    };
  } catch (error) {
    console.warn("[Rothmans Racing] Could not load the career:", error);
    return null;
  }
}

/** Begins from scratch: one stock car, no money. */
export function startCareer(vehicleId: string): void {
  if (!getVehicleById(vehicleId)) return;
  try {
    for (const car of VEHICLE_CATALOG) {
      for (const namespace of ["ecu", "transmission"]) {
        window.localStorage.removeItem(getVehicleStorageKey(namespace, car.id));
      }
    }
  } catch { /* storage unavailable: the write below reports it */ }
  write({
    credits: 0, cars: { [vehicleId]: freshCar(vehicleId) },
    wonEventIds: [], completedRaces: 0, wins: 0, draws: 0, losses: 0,
  });
  saveSelectedVehicleId(vehicleId);
}

export function buyCar(vehicleId: string): boolean {
  const state = loadCareer();
  const price = CAR_PRICES[vehicleId];
  if (!state || price === undefined || state.cars[vehicleId] || state.credits < price) return false;
  state.credits -= price;
  state.cars[vehicleId] = freshCar(vehicleId);
  write(state);
  saveSelectedVehicleId(vehicleId);
  return true;
}

export function loadInstalledPartIds(vehicleId: string): string[] {
  return loadCareer()?.cars[vehicleId]?.installed ?? [];
}

/**
 * Buys (if needed) and fits a part, or removes it when already fitted.
 * Returns false when the car is not owned or the money is short.
 */
export function togglePart(vehicleId: string, partId: string): boolean {
  const state = loadCareer();
  const car = state?.cars[vehicleId];
  const part = getEnginePart(partId);
  const vehicle = getVehicleById(vehicleId);
  if (!state || !car || !part || !vehicle) return false;
  const before = car.installed;
  if (before.includes(partId)) {
    car.installed = pruneIncompatibleParts(vehicle, removeEnginePart(before, partId));
  } else {
    if (!car.owned.includes(partId)) {
      if (state.credits < part.referencePriceCredits) return false;
      state.credits -= part.referencePriceCredits;
      car.owned.push(partId);
      // A newly bought clutch or tyre set arrives unworn.
      if (part.category === "clutch") car.condition.clutch = 1;
      if (part.category === "tyres") car.condition.tyres = 1;
    }
    car.installed = installEnginePart(vehicle, before, partId);
  }
  write(state);
  // New engine hardware ships with its own base map.
  if (["induction", "fuel-system", "intercooler"].includes(part.category)) {
    try { window.localStorage.removeItem(getVehicleStorageKey("ecu", vehicleId)); } catch { /* ignore */ }
  }
  return true;
}

export function recordRaceResult(
  eventId: string,
  outcome: RaceOutcome,
  rewards: { win: number; loss: number },
): { rewardCredits: number; before: number; after: number } | null {
  const state = loadCareer();
  if (!state) return null;
  const rewardCredits = outcome === "win" ? rewards.win
    : outcome === "loss" ? rewards.loss
      : Math.round((rewards.win + rewards.loss) / 2);
  const before = state.credits;
  state.credits += rewardCredits;
  state.completedRaces += 1;
  if (outcome === "win") {
    state.wins += 1;
    if (!state.wonEventIds.includes(eventId)) state.wonEventIds.push(eventId);
  } else if (outcome === "draw") state.draws += 1;
  else state.losses += 1;
  write(state);
  return { rewardCredits, before, after: state.credits };
}

/** Takes a money-race stake when the race starts, so quitting cannot save it. */
export function placeStake(raceKey: string, amount: number): void {
  const state = loadCareer();
  if (!state || state.pendingStake === raceKey) return;
  state.credits = Math.max(0, state.credits - amount);
  state.pendingStake = raceKey;
  write(state);
}

/** Pays out a finished money race, once. */
export function settleStake(raceKey: string, payout: number): void {
  const state = loadCareer();
  if (!state || state.pendingStake !== raceKey) return;
  state.credits += payout;
  delete state.pendingStake;
  write(state);
}

export type ServiceId = "fuel" | "oil" | "coolant" | "tyres" | "clutch" | "engine" | "fault";

export interface ServiceQuote {
  cost: number;
  /** False when there is nothing to do. */
  needed: boolean;
}

export function quoteService(vehicleId: string, car: CarState, service: ServiceId): ServiceQuote {
  const c = car.condition;
  const has = (category: string): number => {
    const part = car.installed.map((id) => getEnginePart(id)).find((item) => item?.category === category);
    return part?.referencePriceCredits ?? 0;
  };
  const worn = (value: number): boolean => value < 0.995;
  switch (service) {
    case "fuel": {
      const litres = Math.max(0, (TANK_L[vehicleId] ?? 50) - c.fuelL);
      return { cost: Math.ceil(litres * 6), needed: litres >= 0.5 };
    }
    case "oil": return { cost: 150, needed: worn(c.oil) };
    case "coolant": return { cost: 90, needed: worn(c.coolant) };
    // Replacements for upgraded hardware cost a share of the upgrade.
    case "tyres": return { cost: 400 + Math.round(has("tyres") * 0.4), needed: worn(c.tyres) };
    case "clutch": return { cost: 500 + Math.round(has("clutch") * 0.4), needed: worn(c.clutch) };
    case "engine": return { cost: Math.ceil((1 - c.engine) * 4_000), needed: worn(c.engine) };
    case "fault": return { cost: c.fault ? FAULTS[c.fault].repairCost : 0, needed: c.fault !== null };
  }
}

export function performService(vehicleId: string, service: ServiceId): boolean {
  const state = loadCareer();
  const car = state?.cars[vehicleId];
  if (!state || !car) return false;
  const quote = quoteService(vehicleId, car, service);
  if (!quote.needed || state.credits < quote.cost) return false;
  state.credits -= quote.cost;
  const c = car.condition;
  if (service === "fuel") c.fuelL = TANK_L[vehicleId] ?? 50;
  else if (service === "fault") {
    if (c.fault === "oil-leak") c.oil = 1;
    if (c.fault === "radiator") c.coolant = 1;
    c.fault = null;
  } else c[service] = 1;
  write(state);
  return true;
}

export function hasFuel(car: CarState, distanceM: number): boolean {
  return car.condition.fuelL >= fuelForRun(distanceM);
}

/** A free can of fuel, offered only to a player who cannot afford to refuel. */
export function emergencyFuel(vehicleId: string): void {
  const state = loadCareer();
  const car = state?.cars[vehicleId];
  if (!state || !car) return;
  car.condition.fuelL = Math.max(car.condition.fuelL, fuelForRun(1_000));
  write(state);
}

/** Applies one run's wear and returns any new breakdown. */
export function recordWear(vehicleId: string, vehicle: VehicleSpec, run: RunReport): FaultId | null {
  const state = loadCareer();
  const car = state?.cars[vehicleId];
  if (!state || !car) return null;
  const result = wearAfterRun(vehicle, car.condition, run);
  car.condition = result.condition;
  write(state);
  return result.newFault;
}
