import {
  VEHICLE_CATALOG,
  getEnginePart,
  getVehicleById,
  installEnginePart,
  pruneIncompatibleParts,
  removeEnginePart,
} from "@rothmans/shared";
import { getVehicleStorageKey, saveSelectedVehicleId } from "./selectedVehicle";

export interface CarState {
  owned: string[];
  installed: string[];
}

export interface CareerState {
  credits: number;
  cars: Record<string, CarState>;
  wonEventIds: string[];
  completedRaces: number;
  wins: number;
  draws: number;
  losses: number;
}

export type RaceOutcome = "win" | "draw" | "loss";

/** Dealer prices; the starter car is free. */
export const CAR_PRICES: Record<string, number> = {
  "dacia-duster-i-k9k": 7_000,
  "toyota-corolla-e120-3zzfe": 8_000,
  "mercedes-w202-c180-m111": 9_500,
  "bmw-e39-520i-m54b22": 12_000,
};

const STORAGE_KEY = "rothmans-racing:career:v2";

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
      cars[id] = { owned, installed };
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
    credits: 0, cars: { [vehicleId]: { owned: [], installed: [] } },
    wonEventIds: [], completedRaces: 0, wins: 0, draws: 0, losses: 0,
  });
  saveSelectedVehicleId(vehicleId);
}

export function buyCar(vehicleId: string): boolean {
  const state = loadCareer();
  const price = CAR_PRICES[vehicleId];
  if (!state || price === undefined || state.cars[vehicleId] || state.credits < price) return false;
  state.credits -= price;
  state.cars[vehicleId] = { owned: [], installed: [] };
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
