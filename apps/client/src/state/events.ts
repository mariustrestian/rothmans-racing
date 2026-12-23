import { VEHICLE_CATALOG, buildVehicleWithParts, installEnginePart, summarizeVehicle } from "@rothmans/shared";
import type { VehicleSpec } from "@rothmans/shared";

export interface CareerEvent {
  id: string;
  title: string;
  distanceM: 500 | 1000;
  win: number;
  loss: number;
  /** Mirror events use the player's model; rival events pick the closest other car. */
  rival: "mirror" | "other";
  reactionS: number;
  /** Upgrades the opponent tries to fit, in order. Parts that do not fit are skipped. */
  parts: string[];
}

const BOLT_ONS = ["cold-air-intake", "sport-exhaust", "tyres-sport"];
const STREET = [...BOLT_ONS, "clutch-sport", "weight-stage-1", "turbo-stage-1", "supercharger-roots"];
const SPRAY = [...STREET, "nitrous-shot-50", "front-mount-intercooler", "short-shifter"];
const PRO = [
  ...BOLT_ONS, "clutch-race", "tyres-drag", "weight-stage-2", "turbo-stage-2", "turbo-kit-race",
  "forged-race-internals", "nitrous-shot-100", "sequential-gearbox",
];

export const CAREER_EVENTS: readonly CareerEvent[] = [
  { id: "yard", title: "Дворовый заезд", distanceM: 500, win: 900, loss: 200, rival: "mirror", reactionS: 0.7, parts: [] },
  { id: "night", title: "Ночной километр", distanceM: 1000, win: 1_300, loss: 300, rival: "mirror", reactionS: 0.45, parts: [] },
  { id: "city", title: "Городская лига", distanceM: 500, win: 2_000, loss: 450, rival: "other", reactionS: 0.4, parts: BOLT_ONS },
  { id: "ring", title: "Кольцевая улица", distanceM: 1000, win: 3_200, loss: 700, rival: "other", reactionS: 0.35, parts: STREET },
  { id: "club", title: "Клуб закиси", distanceM: 500, win: 4_500, loss: 1_000, rival: "mirror", reactionS: 0.3, parts: SPRAY },
  { id: "final", title: "Финал Rothmans", distanceM: 1000, win: 8_000, loss: 1_600, rival: "mirror", reactionS: 0.25, parts: PRO },
];

export function getEvent(id: string | undefined): CareerEvent {
  return CAREER_EVENTS.find((event) => event.id === id) ?? CAREER_EVENTS[0]!;
}

/** An event opens once the one before it has been won. */
export function isUnlocked(event: CareerEvent, wonEventIds: readonly string[]): boolean {
  const index = CAREER_EVENTS.indexOf(event);
  return index <= 0 || wonEventIds.includes(CAREER_EVENTS[index - 1]!.id);
}

function powerToWeight(vehicle: VehicleSpec): number {
  const summary = summarizeVehicle(vehicle);
  return summary.peakPower.powerHp / summary.totalMassKg;
}

export function buildOpponent(event: CareerEvent, playerId: string): VehicleSpec {
  const stock = VEHICLE_CATALOG.find((car) => car.id === playerId) ?? VEHICLE_CATALOG[0]!;
  let base = stock;
  if (event.rival === "other") {
    const target = powerToWeight(stock);
    base = VEHICLE_CATALOG.filter((car) => car.id !== stock.id)
      .sort((a, b) => Math.abs(powerToWeight(a) - target) - Math.abs(powerToWeight(b) - target))[0]!;
  }
  let parts: string[] = [];
  for (const id of event.parts) {
    try { parts = installEnginePart(base, parts, id); } catch { /* not for this engine */ }
  }
  return structuredClone(buildVehicleWithParts(base, parts).vehicle);
}
