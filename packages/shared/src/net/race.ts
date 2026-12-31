import { parseLook, type Look } from "../career/appearance.js";
/**
 * Rules of a friendly network race, free of any transport so they can be tested.
 * Each client simulates its own car; the server only relays positions and ranks results.
 */
import { VEHICLE_CATALOG } from "../vehicle/vehicleCatalog.js";
import { getEnginePart } from "../vehicle/partsCatalog.js";

export const MAX_RACERS = 4;
export const ROOM_CODE_LENGTH = 5;
/** No look-alike characters, so a code can be read aloud. */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** The client counts this long before its green light. */
export const START_COUNTDOWN_S = 3.2;
/** Floor well under the fastest possible build. */
export const MIN_FINISH_S: Record<RaceRules["distanceM"], number> = { 500: 9, 1000: 15 };
const CLOCK_SLACK_S = 0.5;

export type RacePhaseName = "lobby" | "racing" | "results";
export const MIN_STAKE_RC = 100;
export const MAX_STAKE_RC = 5_000;

/** "winner" gives the whole pot to first place, "balanced" shares it by finishing place. */
export type PayoutMode = "winner" | "balanced";

export interface RaceRules {
  distanceM: 500 | 1000;
  /** RC each pilot puts in. 0 is a friendly race: no money and no wear. */
  stakeRc: number;
  payoutMode: PayoutMode;
}

export interface CarSnapshot {
  distanceM: number;
  speedMps: number;
  accelerationG: number;
  slipMps: number;
  shifting: boolean;
  nitrous: boolean;
  /** For the sound of this car on other screens. */
  rpm: number;
  throttle: number;
}

export interface RaceResult {
  /** Seconds from the player's own green light, so network delay does not matter. */
  finishS: number | null;
  reactionS: number | null;
  sixtyFootS: number | null;
  hundredS: number | null;
  trapKph: number | null;
  foul: boolean;
}

export interface Racer {
  id: string;
  name: string;
  vehicleId: string;
  look: Look;
  /** Fitted parts, so other screens can show and sound this car as it is built. */
  parts: string[];
  ready: boolean;
  /** Took part in the current or last race. */
  inRace: boolean;
  result: RaceResult | null;
}

export interface RoomView extends RaceRules {
  phase: RacePhaseName;
  hostId: string;
  players: Racer[];
  /** Counts races in this room, so a stake is settled exactly once. */
  raceNumber: number;
  /** All stakes of the current or last race, including pilots who left. */
  potRc: number;
  /** Rules of the current or last race; the host may already have set others for the next one. */
  raceStakeRc?: number;
  racePayoutMode?: PayoutMode;
  /** Two pilots use one career save, so a money race cannot start. */
  sharedSave?: boolean;
}

export function sanitizePilotName(value: unknown): string {
  if (typeof value !== "string") return "Пилот";
  const cleaned = value.replace(/[^\u0400-\u04FFa-zA-Z0-9 _-]/g, "").trim().slice(0, 18);
  return cleaned || "Пилот";
}

const knownVehicle = (value: unknown): string =>
  VEHICLE_CATALOG.find((car) => car.id === value)?.id ?? VEHICLE_CATALOG[0]!.id;

/** Untrusted input: only catalogue parts, each once. */
export function parseParts(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.slice(0, 64).filter((id): id is string => typeof id === "string" && Boolean(getEnginePart(id))))];
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? value as Record<string, unknown> : {};

export function readSnapshot(value: unknown): CarSnapshot | null {
  const source = record(value);
  const numbers = ["distanceM", "speedMps", "accelerationG", "slipMps", "rpm", "throttle"] as const;
  if (!numbers.every((key) => Number.isFinite(source[key]))) return null;
  return {
    distanceM: source.distanceM as number,
    speedMps: source.speedMps as number,
    accelerationG: source.accelerationG as number,
    slipMps: source.slipMps as number,
    shifting: source.shifting === true,
    nitrous: source.nitrous === true,
    rpm: Math.min(20_000, Math.max(0, source.rpm as number)),
    throttle: Math.min(1, Math.max(0, source.throttle as number)),
  };
}

export function readResult(value: unknown): RaceResult {
  const source = record(value);
  const time = (key: string): number | null => {
    const number = source[key];
    return typeof number === "number" && Number.isFinite(number) && number >= 0 ? number : null;
  };
  const foul = source.foul === true;
  return {
    finishS: foul ? null : time("finishS"),
    reactionS: time("reactionS"),
    sixtyFootS: time("sixtyFootS"),
    hundredS: time("hundredS"),
    trapKph: time("trapKph"),
    foul,
  };
}

const NO_RESULT: RaceResult = {
  finishS: null, reactionS: null, sixtyFootS: null, hundredS: null, trapKph: null, foul: false,
};

/** Finishers by time, then those who ran out of time, then false starts. */
export function rankRacers(players: readonly Racer[]): Racer[] {
  const score = (racer: Racer): number => racer.result?.foul ? 2e9 : racer.result?.finishS ?? 1e9;
  return players.filter((racer) => racer.inRace).sort((a, b) => score(a) - score(b));
}

export function normalizeStake(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
  return Math.min(MAX_STAKE_RC, Math.max(MIN_STAKE_RC, Math.round(value)));
}

/**
 * Splits the pot between the finishers, in ranking order. In balanced mode a place weighs
 * as many points as there are starters behind it (3:2:1:0 for four), so last place gets
 * nothing. Shares of pilots who did not finish go to the finishers in the same proportion.
 */
export function splitPot(potRc: number, starters: number, finishers: number, mode: PayoutMode): number[] {
  if (finishers === 0) return [];
  const weights = Array.from({ length: finishers },
    (_, place) => mode === "winner" ? Number(place === 0) : Math.max(0, starters - 1 - place));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const shares = weights.map((weight) => Math.floor(potRc * weight / total));
  // Rounding leftovers go to the winner, so no RC disappears.
  shares[0]! += potRc - shares.reduce((sum, share) => sum + share, 0);
  return shares;
}

/**
 * RC returned to a pilot when a money race ends; the stake was taken at the start.
 * If nobody finished, everyone still here is refunded.
 */
export function payoutFor(view: RoomView, id: string): number {
  const stakeRc = view.raceStakeRc ?? view.stakeRc;
  if (view.phase !== "results" || stakeRc === 0) return 0;
  const ranked = rankRacers(view.players);
  const finishers = ranked.filter((racer) => racer.result?.finishS != null);
  if (finishers.length === 0) return ranked.some((racer) => racer.id === id) ? stakeRc : 0;
  // Counted from the pot, so pilots who left still count as starters.
  const starters = view.potRc / stakeRc;
  const shares = splitPot(view.potRc, starters, finishers.length, view.racePayoutMode ?? view.payoutMode);
  return shares[finishers.findIndex((racer) => racer.id === id)] ?? 0;
}

export class RaceSession {
  private phase: RacePhaseName = "lobby";
  private hostId = "";
  private rules: RaceRules = { distanceM: 500, stakeRc: 0, payoutMode: "winner" };
  private raceNumber = 0;
  private potRc = 0;
  private raceStakeRc = 0;
  private racePayoutMode: PayoutMode = "winner";
  /** Which career save each pilot plays on. Never sent to clients. */
  private readonly saves = new Map<string, string>();
  private readonly players = new Map<string, Racer>();

  view(): RoomView {
    return {
      ...this.rules, phase: this.phase, hostId: this.hostId, raceNumber: this.raceNumber, potRc: this.potRc,
      players: [...this.players.values()],
      raceStakeRc: this.raceStakeRc, racePayoutMode: this.racePayoutMode, sharedSave: this.sharedSave(),
    };
  }

  private sharedSave(): boolean {
    return new Set(this.saves.values()).size < this.saves.size;
  }

  add(id: string, name: unknown, vehicleId: unknown, look?: unknown, parts?: unknown, saveKey?: unknown): void {
    if (typeof saveKey === "string" && saveKey) this.saves.set(id, saveKey.slice(0, 64));
    this.players.set(id, {
      id, name: sanitizePilotName(name), vehicleId: knownVehicle(vehicleId), look: parseLook(look),
      parts: parseParts(parts), ready: false, inRace: false, result: null,
    });
    this.hostId ||= id;
  }

  remove(id: string): void {
    this.players.delete(id);
    this.saves.delete(id);
    if (this.hostId === id) this.hostId = this.players.keys().next().value ?? "";
    if (this.phase === "racing" && this.isOver()) this.end();
  }

  setCar(id: string, vehicleId: unknown, look?: unknown, parts?: unknown): void {
    const racer = this.players.get(id);
    if (!racer || this.phase === "racing") return;
    racer.vehicleId = knownVehicle(vehicleId);
    racer.look = parseLook(look);
    racer.parts = parseParts(parts);
  }

  setReady(id: string, ready: boolean): void {
    const racer = this.players.get(id);
    if (racer && this.phase !== "racing") racer.ready = ready;
  }

  /** Host only. Everyone has to confirm again after a change. */
  setRules(id: string, value: unknown): void {
    if (id !== this.hostId || this.phase === "racing") return;
    const source = record(value);
    this.rules = {
      distanceM: source.distanceM === 1000 ? 1000 : 500,
      stakeRc: normalizeStake(source.stakeRc),
      payoutMode: source.payoutMode === "balanced" ? "balanced" : "winner",
    };
    for (const racer of this.players.values()) racer.ready = false;
  }

  canStart(): boolean {
    return this.phase !== "racing" && this.players.size >= 2 && !(this.rules.stakeRc > 0 && this.sharedSave())
      && [...this.players.values()].every((racer) => racer.ready);
  }

  start(): void {
    if (!this.canStart()) return;
    this.phase = "racing";
    this.raceNumber += 1;
    this.potRc = this.rules.stakeRc * this.players.size;
    this.raceStakeRc = this.rules.stakeRc;
    this.racePayoutMode = this.rules.payoutMode;
    for (const racer of this.players.values()) Object.assign(racer, { inRace: true, ready: false, result: null });
  }

  isRacing(id: string): boolean {
    const racer = this.players.get(id);
    return this.phase === "racing" && Boolean(racer?.inRace);
  }

  /** `elapsedS` is the server's own clock since it sent the start signal. */
  report(id: string, value: unknown, elapsedS = Number.POSITIVE_INFINITY): void {
    const racer = this.players.get(id);
    if (!racer || !this.isRacing(id) || racer.result) return;
    const result = readResult(value);
    // A time no car can do, or one longer than the race has been running, is not counted.
    const impossible = result.finishS !== null && (result.finishS < MIN_FINISH_S[this.rules.distanceM]
      || result.finishS + START_COUNTDOWN_S > elapsedS + CLOCK_SLACK_S);
    racer.result = impossible ? { ...NO_RESULT } : result;
    if (this.isOver()) this.end();
  }

  /** Closes the race; anyone still on track is recorded as not finished. */
  end(): void {
    if (this.phase !== "racing") return;
    this.phase = "results";
    for (const racer of this.players.values()) if (racer.inRace) racer.result ??= { ...NO_RESULT };
  }

  private isOver(): boolean {
    return [...this.players.values()].every((racer) => !racer.inRace || racer.result !== null);
  }
}
