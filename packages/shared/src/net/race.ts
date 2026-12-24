/**
 * Rules of a friendly network race, free of any transport so they can be tested.
 * Each client simulates its own car; the server only relays positions and ranks results.
 */
import { VEHICLE_CATALOG } from "../vehicle/vehicleCatalog.js";

export const MAX_RACERS = 4;
export const ROOM_CODE_LENGTH = 5;
/** No look-alike characters, so a code can be read aloud. */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type RacePhaseName = "lobby" | "racing" | "results";
export type GarageRule = "stock" | "own";

export interface RaceRules {
  distanceM: 500 | 1000;
  /** "stock": any model, factory spec. "own": the player's career car with its parts. */
  garage: GarageRule;
}

export interface CarSnapshot {
  distanceM: number;
  speedMps: number;
  accelerationG: number;
  slipMps: number;
  shifting: boolean;
  nitrous: boolean;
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
  ready: boolean;
  /** Took part in the current or last race. */
  inRace: boolean;
  result: RaceResult | null;
}

export interface RoomView extends RaceRules {
  phase: RacePhaseName;
  hostId: string;
  players: Racer[];
}

export function sanitizePilotName(value: unknown): string {
  if (typeof value !== "string") return "Пилот";
  const cleaned = value.replace(/[^\u0400-\u04FFa-zA-Z0-9 _-]/g, "").trim().slice(0, 18);
  return cleaned || "Пилот";
}

const knownVehicle = (value: unknown): string =>
  VEHICLE_CATALOG.find((car) => car.id === value)?.id ?? VEHICLE_CATALOG[0]!.id;

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? value as Record<string, unknown> : {};

export function readSnapshot(value: unknown): CarSnapshot | null {
  const source = record(value);
  const numbers = ["distanceM", "speedMps", "accelerationG", "slipMps"] as const;
  if (!numbers.every((key) => Number.isFinite(source[key]))) return null;
  return {
    distanceM: source.distanceM as number,
    speedMps: source.speedMps as number,
    accelerationG: source.accelerationG as number,
    slipMps: source.slipMps as number,
    shifting: source.shifting === true,
    nitrous: source.nitrous === true,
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

export class RaceSession {
  private phase: RacePhaseName = "lobby";
  private hostId = "";
  private rules: RaceRules = { distanceM: 500, garage: "stock" };
  private readonly players = new Map<string, Racer>();

  view(): RoomView {
    return { ...this.rules, phase: this.phase, hostId: this.hostId, players: [...this.players.values()] };
  }

  add(id: string, name: unknown, vehicleId: unknown): void {
    this.players.set(id, {
      id, name: sanitizePilotName(name), vehicleId: knownVehicle(vehicleId),
      ready: false, inRace: false, result: null,
    });
    this.hostId ||= id;
  }

  remove(id: string): void {
    this.players.delete(id);
    if (this.hostId === id) this.hostId = this.players.keys().next().value ?? "";
    if (this.phase === "racing" && this.isOver()) this.end();
  }

  setCar(id: string, vehicleId: unknown): void {
    const racer = this.players.get(id);
    if (!racer || this.phase === "racing") return;
    racer.vehicleId = knownVehicle(vehicleId);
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
      garage: source.garage === "own" ? "own" : "stock",
    };
    for (const racer of this.players.values()) racer.ready = false;
  }

  canStart(): boolean {
    return this.phase !== "racing" && this.players.size >= 2
      && [...this.players.values()].every((racer) => racer.ready);
  }

  start(): void {
    if (!this.canStart()) return;
    this.phase = "racing";
    for (const racer of this.players.values()) Object.assign(racer, { inRace: true, ready: false, result: null });
  }

  isRacing(id: string): boolean {
    const racer = this.players.get(id);
    return this.phase === "racing" && Boolean(racer?.inRace);
  }

  report(id: string, value: unknown): void {
    const racer = this.players.get(id);
    if (!racer || !this.isRacing(id) || racer.result) return;
    racer.result = readResult(value);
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
