import { getEnginePart } from "@rothmans/shared";

export type RaceOutcome = "win" | "draw" | "loss";

export interface CareerEconomyState {
  credits: number;
  ownedPartIds: string[];
  completedRaces: number;
  wins: number;
  draws: number;
  losses: number;
}

const STORAGE_KEY = "rothmans-racing:career-economy:v1";
const STARTING_CREDITS = 1_000;

function nonNegativeInteger(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : fallback;
}

function createDefaultState(): CareerEconomyState {
  return {
    credits: STARTING_CREDITS,
    ownedPartIds: [],
    completedRaces: 0,
    wins: 0,
    draws: 0,
    losses: 0,
  };
}

export function loadCareerEconomy(): CareerEconomyState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return createDefaultState();
    }

    const saved = parsed as Partial<Record<keyof CareerEconomyState, unknown>>;
    const ownedPartIds = Array.isArray(saved.ownedPartIds)
      ? [...new Set(saved.ownedPartIds.filter(
        (id): id is string => typeof id === "string" && getEnginePart(id) !== undefined,
      ))]
      : [];

    return {
      credits: nonNegativeInteger(saved.credits, STARTING_CREDITS),
      ownedPartIds,
      completedRaces: nonNegativeInteger(saved.completedRaces),
      wins: nonNegativeInteger(saved.wins),
      draws: nonNegativeInteger(saved.draws),
      losses: nonNegativeInteger(saved.losses),
    };
  } catch (error) {
    console.warn("[Rothmans Racing] Could not load career economy:", error);
    return createDefaultState();
  }
}

function saveCareerEconomy(state: CareerEconomyState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn("[Rothmans Racing] Could not save career economy:", error);
  }
}

/** Existing installed parts are grandfathered into the player's inventory. */
export function ensureOwnedEngineParts(partIds: readonly string[]): void {
  const state = loadCareerEconomy();
  const owned = new Set(state.ownedPartIds);
  let changed = false;

  for (const partId of partIds) {
    if (getEnginePart(partId) && !owned.has(partId)) {
      owned.add(partId);
      changed = true;
    }
  }

  if (changed) {
    state.ownedPartIds = [...owned];
    saveCareerEconomy(state);
  }
}

export type PurchasePartResult =
  | { success: true; creditsRemaining: number }
  | { success: false; reason: "unknown-part" | "already-owned" | "insufficient-funds" };

export function purchaseEnginePart(partId: string): PurchasePartResult {
  const part = getEnginePart(partId);
  if (!part) return { success: false, reason: "unknown-part" };

  const state = loadCareerEconomy();
  if (state.ownedPartIds.includes(partId)) {
    return { success: false, reason: "already-owned" };
  }
  if (state.credits < part.referencePriceCredits) {
    return { success: false, reason: "insufficient-funds" };
  }

  state.credits -= part.referencePriceCredits;
  state.ownedPartIds.push(partId);
  saveCareerEconomy(state);
  return { success: true, creditsRemaining: state.credits };
}

export function recordRaceResult(
  distanceM: number,
  outcome: RaceOutcome,
): { rewardCredits: number; state: CareerEconomyState } {
  const normalizedDistance = distanceM >= 1_000 ? 1_000 : 500;
  const completionReward = normalizedDistance === 1_000 ? 600 : 350;
  const resultBonus = outcome === "win"
    ? (normalizedDistance === 1_000 ? 400 : 250)
    : outcome === "draw"
      ? (normalizedDistance === 1_000 ? 200 : 125)
      : 0;
  const rewardCredits = completionReward + resultBonus;

  const state = loadCareerEconomy();
  state.credits += rewardCredits;
  state.completedRaces += 1;
  if (outcome === "win") state.wins += 1;
  else if (outcome === "draw") state.draws += 1;
  else state.losses += 1;

  saveCareerEconomy(state);
  return { rewardCredits, state };
}
