/**
 * The player's mechanic mastery: experience from work on the car, five levels and manual repair.
 * Pure functions on the career save, so a reload can never roll a repair again.
 */
import type { FaultId } from "../vehicle/wear.js";
import { repairFault, RACES_TO_WORSEN } from "../vehicle/wear.js";
import type { CareerState } from "./state.js";

export interface MechanicRank {
  level: number;
  title: string;
  /** Experience needed to reach this level. */
  xp: number;
  /** Chance that a manual repair succeeds. */
  chance: number;
}

export const MECHANIC_RANKS: readonly MechanicRank[] = [
  { level: 1, title: "Подмастерье", xp: 0, chance: 0.2 },
  { level: 2, title: "Слесарь", xp: 100, chance: 0.4 },
  { level: 3, title: "Механик", xp: 250, chance: 0.6 },
  { level: 4, title: "Мастер", xp: 500, chance: 0.8 },
  { level: 5, title: "Гуру гаража", xp: 900, chance: 1 },
];

export const MECHANIC_XP = {
  /** A paid fix of a breakdown. */
  faultService: 15,
  /** A paid replacement or overhaul of a noticeably worn item. */
  replacement: 10,
  /** Fitting a newly bought or voucher part. */
  newPart: 10,
  serviceVoucher: 10,
  manualSuccess: 25,
  manualFailure: 10,
} as const;

/** Replacing something barely used teaches nothing, so fresh oil cannot be farmed for experience. */
export const MIN_WORN_FOR_XP = 0.1;

export const MANUAL_PARTS = ["engine", "clutch", "tyres"] as const;
export type ManualPart = (typeof MANUAL_PARTS)[number];
export type ManualTarget = ManualPart | `fault:${FaultId}`;

/** Manual repair needs at least this much life left... */
export const MANUAL_MIN_LIFE = 0.2;
/** ...and at most this much, that is, damage of 50 % or more. */
export const MANUAL_MAX_LIFE = 0.5;
export const MANUAL_FAILURE_LOSS = 0.2;
/** A botched fix brings a light breakdown this many races closer to serious. */
export const MANUAL_FAILURE_RACES = 2;

const EPSILON = 1e-9;

export const mechanicRank = (xp: number): MechanicRank => MECHANIC_RANKS.filter((rank) => xp >= rank.xp).at(-1)!;

export const nextMechanicRank = (xp: number): MechanicRank | undefined => MECHANIC_RANKS.find((rank) => rank.xp > xp);

/** Adds experience and returns the new rank when a level was gained. */
export function gainMechanicXp(state: CareerState, amount: number): MechanicRank | null {
  const before = mechanicRank(state.mechanicXp).level;
  state.mechanicXp += amount;
  const rank = mechanicRank(state.mechanicXp);
  return rank.level > before ? rank : null;
}

export function canRepairByHand(state: CareerState, vehicleId: string, target: ManualTarget): boolean {
  const condition = state.cars[vehicleId]?.condition;
  if (!condition) return false;
  if (target.startsWith("fault:")) {
    // A serious breakdown and a destroyed engine are work for the service only.
    return condition.faults.some((f) => `fault:${f.id}` === target && f.severity === 1 && f.id !== "blown-engine");
  }
  const life = condition[target as ManualPart];
  return life >= MANUAL_MIN_LIFE - EPSILON && life <= MANUAL_MAX_LIFE + EPSILON;
}

export interface ManualResult {
  success: boolean;
  xp: number;
  /** Set when this attempt raised the level. */
  levelUp: MechanicRank | null;
  /** The breakdown turned serious because of the failed attempt. */
  worsened: boolean;
}

/** One attempt to fix a part or a light breakdown. Returns null when it is not allowed. */
export function repairByHand(
  state: CareerState, vehicleId: string, target: ManualTarget, random: () => number = Math.random,
): ManualResult | null {
  if (!canRepairByHand(state, vehicleId, target)) return null;
  const condition = state.cars[vehicleId]!.condition;
  const success = random() < mechanicRank(state.mechanicXp).chance;
  let worsened = false;
  if (target.startsWith("fault:")) {
    const id = target.slice("fault:".length) as FaultId;
    if (success) repairFault(condition, id);
    else {
      const fault = condition.faults.find((f) => f.id === id)!;
      fault.races += MANUAL_FAILURE_RACES;
      if (fault.races >= RACES_TO_WORSEN) {
        fault.severity = 2;
        worsened = true;
      }
    }
  } else {
    const part = target as ManualPart;
    condition[part] = success ? 1 : Math.max(0, condition[part] - MANUAL_FAILURE_LOSS);
  }
  const xp = success ? MECHANIC_XP.manualSuccess : MECHANIC_XP.manualFailure;
  return { success, xp, levelUp: gainMechanicXp(state, xp), worsened };
}
