import { LOOK_SLOTS, findLookOption, parseLook, type Look, type LookSlot } from "./appearance.js";
import { VEHICLE_CATALOG } from "../vehicle/vehicleCatalog.js";
import { summarizeVehicle } from "../vehicle/vehicleSummary.js";
import type { VehicleSpec } from "../vehicle/types.js";
/**
 * Career save: parsing, migration and every change that moves money, cars or rewards.
 * Pure functions on a plain object, so a reload can never grant anything twice.
 */
import { ENGINE_PART_CATALOG, getEnginePart, installEnginePart, pruneIncompatibleParts } from "../vehicle/partsCatalog.js";
import { getVehicleById } from "../vehicle/vehicleCatalog.js";
import { FAULTS, SYSTEMS, createCarCondition, type CarCondition, type FaultId } from "../vehicle/wear.js";
import { MECHANIC_XP, gainMechanicXp } from "./mechanic.js";
import { BOSSES, EVENTS, FINAL_BOSS_ID, HERO_CAR_ID, bossEvents, LEAGUES, getBoss, getCareerEvent, getDriver, getLeague, leagueEvents, type CareerEvent, type LeagueId } from "./content.js";

/** Handed out by simulated pace over 500 and 1000 m: a faster stock car is never cheaper. */
export const CAR_PRICES: Record<string, number> = {
  "dacia-1310-14": 1800,
  "lada-vaz-2106-16": 2600,
  "lada-2114-21114": 4500,
  "dacia-duster-i-k9k": 4500,
  "renault-scenic-3-16-k4m": 5500,
  "audi-100-c4-23e-aar": 6000,
  "lada-priora-21126": 6500,
  "renault-megane-3-16-k4m": 6500,
  "opel-astra-f-c16se": 7000,
  "toyota-corolla-e120-3zzfe": 7000,
  "volkswagen-passat-b5-18t-aeb": 7000,
  "mercedes-w202-c180-m111": 7500,
  "bmw-e39-520i-m54b22": 8000,
  "volkswagen-touareg-7l-32-v6": 8500,
  "volkswagen-golf-3-gti-16v-abf": 8500,
  "skoda-octavia-1u-18t-agu": 9500,
  "honda-civic-ek4-vti-b16a2": 10500,
  "bmw-e36-325i-m50b25": 11000,
  "mercedes-s500-w140-m119": 12000,
  "subaru-impreza-wrx-gd-ej205": 12000,
  "mitsubishi-lancer-evo-viii-4g63": 12000,
  "nissan-skyline-r34-25gt-turbo-rb25det": 15000,
  "mercedes-amg-gt43-m256": 25000,
  "mercedes-amg-g63-w463-m177": 45000,
  "chevrolet-camaro-2ss-lt1": 65000,
  "ford-shelby-gt500-2013-trinity": 75000,
  "audi-rs6-c7-40tfsi-v8": 85000,
  "mercedes-sls-amg-m159": 90000,
  "bmw-m5-f90-s63b44t4": 95000,
  "lamborghini-huracan-lp610-4": 100000,
};
/** Upkeep grows with the class of the car, so it stays felt once prizes and cars get bigger. */
export function serviceFactor(vehicleId: string): number {
  return Math.min(3.5, Math.max(1, Math.sqrt((CAR_PRICES[vehicleId] ?? 0) / 7_000)));
}

export const STARTER_COUNT = 3;

/** The free first car is picked from the weakest stock cars by peak power, whatever the catalogue holds. */
export function starterVehicles(catalog: readonly VehicleSpec[] = VEHICLE_CATALOG): VehicleSpec[] {
  const power = (vehicle: VehicleSpec): number => summarizeVehicle(vehicle).peakPower.powerHp;
  return [...catalog].sort((a, b) => power(a) - power(b)).slice(0, STARTER_COUNT);
}

const ODOMETER_KM: Record<string, number> = {
  "lada-2114-21114": 156_000, "lada-priora-21126": 128_000, "opel-astra-f-c16se": 297_000, "dacia-duster-i-k9k": 184_000,
  "toyota-corolla-e120-3zzfe": 212_000, "mercedes-w202-c180-m111": 268_000, "bmw-e39-520i-m54b22": 241_000,
  "mercedes-sls-amg-m159": 125000,
  "mercedes-amg-gt43-m256": 85000,
  "audi-100-c4-23e-aar": 260000,
  "bmw-e36-325i-m50b25": 245000,
  "chevrolet-camaro-2ss-lt1": 95000,
  "dacia-1310-14": 285000,
  "mercedes-amg-g63-w463-m177": 110000,
  "volkswagen-golf-3-gti-16v-abf": 240000,
  "honda-civic-ek4-vti-b16a2": 195000,
  "lamborghini-huracan-lp610-4": 45000,
  "mitsubishi-lancer-evo-viii-4g63": 175000,
  "bmw-m5-f90-s63b44t4": 90000,
  "renault-megane-3-16-k4m": 160000,
  "ford-shelby-gt500-2013-trinity": 105000,
  "nissan-skyline-r34-25gt-turbo-rb25det": 180000,
  "skoda-octavia-1u-18t-agu": 235000,
  "volkswagen-passat-b5-18t-aeb": 255000,
  "audi-rs6-c7-40tfsi-v8": 115000,
  "renault-scenic-3-16-k4m": 190000,
  "subaru-impreza-wrx-gd-ej205": 185000,
  "volkswagen-touareg-7l-32-v6": 220000,
  "lada-vaz-2106-16": 275000,
  "mercedes-s500-w140-m119": 290000,
};
export const TANK_L: Record<string, number> = {
  "lada-2114-21114": 43, "lada-priora-21126": 43, "opel-astra-f-c16se": 52, "dacia-duster-i-k9k": 50,
  "toyota-corolla-e120-3zzfe": 55, "mercedes-w202-c180-m111": 62, "bmw-e39-520i-m54b22": 70,
  "mercedes-sls-amg-m159": 85,
  "mercedes-amg-gt43-m256": 80,
  "audi-100-c4-23e-aar": 80,
  "bmw-e36-325i-m50b25": 65,
  "chevrolet-camaro-2ss-lt1": 72,
  "dacia-1310-14": 48,
  "mercedes-amg-g63-w463-m177": 100,
  "volkswagen-golf-3-gti-16v-abf": 55,
  "honda-civic-ek4-vti-b16a2": 45,
  "lamborghini-huracan-lp610-4": 80,
  "mitsubishi-lancer-evo-viii-4g63": 55,
  "bmw-m5-f90-s63b44t4": 68,
  "renault-megane-3-16-k4m": 60,
  "ford-shelby-gt500-2013-trinity": 60,
  "nissan-skyline-r34-25gt-turbo-rb25det": 65,
  "skoda-octavia-1u-18t-agu": 55,
  "volkswagen-passat-b5-18t-aeb": 62,
  "audi-rs6-c7-40tfsi-v8": 75,
  "renault-scenic-3-16-k4m": 60,
  "subaru-impreza-wrx-gd-ej205": 60,
  "volkswagen-touareg-7l-32-v6": 100,
  "lada-vaz-2106-16": 39,
  "mercedes-s500-w140-m119": 100,
};

export type TokenKind = "money" | "service" | "upgrade" | "car";
export const TOKEN_KINDS: readonly TokenKind[] = ["money", "service", "upgrade", "car"];
export const TOKEN_PICKS = 2;
/** RC range of the money token by league tier. */
export const MONEY_TOKEN_RC: Record<number, [number, number]> = {
  1: [1_500, 2_500], 2: [2_000, 3_000], 3: [2_500, 3_500], 4: [3_000, 4_500], 5: [3_500, 5_000],
  6: [4_000, 6_000], 7: [5_000, 7_000], 8: [6_000, 8_000], 9: [7_000, 10_000], 10: [9_000, 12_000],
};
/** A cleared event pays this share of its first prize. */
export const REPEAT_SHARE = 0.5;
/** Share of the current win prize for not coming first. Boss races pay nothing for that. */
export const CONSOLATION_SHARE = 0.2;

export interface TokenPick {
  index: number;
  /** Money received: the money token, or compensation for an already owned car. */
  rc: number;
}

export interface BossReward {
  /** Hidden order, fixed at the moment of victory. */
  tokens: TokenKind[];
  moneyRc: number;
  picks: TokenPick[];
}

export interface CarState {
  owned: string[];
  installed: string[];
  condition: CarCondition;
  /** Wear of the tyre and clutch sets that are off the car, as `category:partId` or `category:stock`. */
  spareWear?: Record<string, number>;
  /** Set on a car won from a boss. */
  boss?: string;
  /** Cosmetic setup; absent while the car is stock. */
  look?: Look;
  /** Cosmetic options already paid for on this car, as `slot:option`. */
  paidLooks?: string[];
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
  /** Mechanic experience from work on the cars. */
  mechanicXp: number;
  vouchers: { service: number; upgrade: number };
  /** A key exists exactly when that boss has been beaten. */
  bossRewards: Record<string, BossReward>;
}

export function freshCar(vehicleId: string): CarState {
  return {
    owned: [], installed: [],
    condition: createCarCondition(ODOMETER_KM[vehicleId] ?? 150_000, TANK_L[vehicleId] ?? 50),
  };
}

export function newCareer(vehicleId: string): CareerState {
  return {
    credits: 0, cars: { [vehicleId]: freshCar(vehicleId) }, wonEventIds: [], completedRaces: 0, wins: 0, draws: 0,
    losses: 0, mechanicXp: 0, vouchers: { service: 0, upgrade: 0 }, bossRewards: {},
  };
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const count = (value: unknown): number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
const partIds = (value: unknown): string[] => Array.isArray(value)
  ? [...new Set(value.filter((id): id is string => typeof id === "string" && getEnginePart(id) !== undefined))]
  : [];

/** Fills gaps in saves made before wear existed and discards corrupt numbers. */
function readCondition(vehicleId: string, saved: unknown): CarCondition {
  const result = freshCar(vehicleId).condition;
  const source = record(saved);
  for (const key of ["odometerKm", "fuelL", "oil", "coolant", "tyres", "clutch", "engine"] as const) {
    const value = source[key];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) result[key] = value;
  }
  for (const key of ["stress", "limits"] as const) {
    const values = record(source[key]);
    for (const system of SYSTEMS) {
      const value = values[system];
      if (typeof value === "number" && Number.isFinite(value) && value >= 0) result[key][system] = value;
    }
  }
  // Saves from before several faults at once held a single one in `fault`.
  const faults = Array.isArray(source.faults) ? source.faults : [{ id: source.fault }];
  for (const saved of faults.map(record)) {
    const id = saved.id;
    if (typeof id !== "string" || !Object.hasOwn(FAULTS, id) || result.faults.some((f) => f.id === id)) continue;
    result.faults.push({ id: id as FaultId, severity: saved.severity === 2 ? 2 : 1, races: count(saved.races) });
  }
  return result;
}

/** A damaged reward record counts as spent: it must never be rolled again. */
function readReward(saved: unknown): BossReward {
  const source = record(saved);
  const tokens = Array.isArray(source.tokens) ? source.tokens as TokenKind[] : [];
  const valid = tokens.length === TOKEN_KINDS.length && TOKEN_KINDS.every((kind) => tokens.includes(kind));
  if (!valid) return { tokens: [...TOKEN_KINDS], moneyRc: 0, picks: [{ index: 0, rc: 0 }, { index: 1, rc: 0 }] };
  const picks: TokenPick[] = [];
  for (const item of Array.isArray(source.picks) ? source.picks : []) {
    const pick = record(item);
    const index = pick.index;
    if (typeof index !== "number" || ![0, 1, 2, 3].includes(index)) continue;
    if (picks.length >= TOKEN_PICKS || picks.some((other) => other.index === index)) continue;
    picks.push({ index, rc: count(pick.rc) });
  }
  return { tokens: [...tokens], moneyRc: count(source.moneyRc), picks };
}

function readSpareWear(saved: unknown): Record<string, number> {
  return Object.fromEntries(Object.entries(record(saved)).filter((entry): entry is [string, number] =>
    typeof entry[1] === "number" && entry[1] >= 0 && entry[1] <= 1));
}

/**
 * Wear stays with the set it happened to: taking tyres or a clutch off and putting them back
 * must not renew them. A set with no record keeps the current value.
 */
export function swapWear(car: CarState, before: readonly string[], after: readonly string[]): void {
  for (const category of ["tyres", "clutch"] as const) {
    const key = (ids: readonly string[]): string =>
      `${category}:${ids.find((id) => getEnginePart(id)?.category === category) ?? "stock"}`;
    const from = key(before);
    const to = key(after);
    if (from === to) continue;
    const spare = car.spareWear ??= {};
    spare[from] = car.condition[category];
    car.condition[category] = spare[to] ?? car.condition[category];
    delete spare[to];
  }
}

/** Returns null when there is no usable career in the data. */
/** A damaged part list must never make the whole save unreadable. */
function validParts(vehicle: VehicleSpec, ids: string[]): string[] {
  try {
    return pruneIncompatibleParts(vehicle, ids);
  } catch {
    return ids.reduce<string[]>((fitted, id) => {
      try { return installEnginePart(vehicle, fitted, id); } catch { return fitted; }
    }, []);
  }
}

export function parseCareer(data: unknown): CareerState | null {
  const saved = record(data);
  const cars: Record<string, CarState> = {};
  for (const [id, value] of Object.entries(record(saved.cars))) {
    const vehicle = getVehicleById(id);
    if (!vehicle) continue;
    const car = record(value);
    cars[id] = {
      owned: partIds(car.owned),
      installed: validParts(vehicle, partIds(car.installed)),
      condition: readCondition(id, car.condition),
      ...(car.spareWear === undefined ? {} : { spareWear: readSpareWear(car.spareWear) }),
      ...(typeof car.boss === "string" && getBoss(car.boss) ? { boss: car.boss } : {}),
      ...(car.look === undefined ? {} : { look: parseLook(car.look) }),
      ...(Array.isArray(car.paidLooks)
        ? { paidLooks: [...new Set(car.paidLooks.filter((key): key is string => typeof key === "string"))] } : {}),
    };
  }
  if (Object.keys(cars).length === 0) return null;
  const won = Array.isArray(saved.wonEventIds)
    ? [...new Set(saved.wonEventIds.filter((id): id is string => typeof id === "string"))] : [];
  const rewards: Record<string, BossReward> = {};
  for (const [id, value] of Object.entries(record(saved.bossRewards))) {
    if (getBoss(id)) rewards[id] = readReward(value);
  }
  const vouchers = record(saved.vouchers);
  return {
    credits: count(saved.credits),
    cars,
    wonEventIds: won,
    completedRaces: count(saved.completedRaces),
    wins: count(saved.wins),
    draws: count(saved.draws),
    losses: count(saved.losses),
    pendingStake: typeof saved.pendingStake === "string" ? saved.pendingStake : undefined,
    mechanicXp: count(saved.mechanicXp),
    vouchers: { service: count(vouchers.service), upgrade: count(vouchers.upgrade) },
    bossRewards: rewards,
  };
}

/* Appearance */

/** Fits a cosmetic option, charging for it the first time only. */
export function applyLook(state: CareerState, vehicleId: string, slot: LookSlot, optionId: string): boolean {
  const car = state.cars[vehicleId];
  const chosen = findLookOption(slot, optionId);
  if (!car || !chosen) return false;
  const key = `${slot}:${optionId}`;
  const paid = car.paidLooks ?? [];
  if (chosen.price > 0 && !paid.includes(key)) {
    if (state.credits < chosen.price) return false;
    state.credits -= chosen.price;
    car.paidLooks = [...paid, key];
  }
  car.look = { ...parseLook(car.look), [slot]: optionId };
  return true;
}

/** Fits a whole setup at once: all of it or nothing. */
export function applyLooks(state: CareerState, vehicleId: string, look: Look): boolean {
  const car = state.cars[vehicleId];
  if (!car) return false;
  const wanted = parseLook(look);
  const total = LOOK_SLOTS.reduce((sum, { slot }) =>
    sum + (car.paidLooks?.includes(`${slot}:${wanted[slot]}`) ? 0 : findLookOption(slot, wanted[slot])!.price), 0);
  if (total > state.credits) return false;
  return LOOK_SLOTS.every(({ slot }) => applyLook(state, vehicleId, slot, wanted[slot]));
}

/* Progression */

export const isBossBeaten = (state: CareerState, bossId: string): boolean => bossId in state.bossRewards;

export function isLeagueOpen(state: CareerState, leagueId: LeagueId): boolean {
  const index = LEAGUES.findIndex((league) => league.id === leagueId);
  return index === 0 || isBossBeaten(state, BOSSES[index - 1]!.id);
}

export function isEventCleared(state: CareerState, item: CareerEvent): boolean {
  return state.wonEventIds.includes(item.id) || (item.bossId !== undefined && isBossBeaten(state, item.bossId));
}

export function isEventOpen(state: CareerState, item: CareerEvent): boolean {
  if (!isLeagueOpen(state, item.leagueId)) return false;
  const list = leagueEvents(item.leagueId);
  const index = list.indexOf(item);
  return index <= 0 || isEventCleared(state, item) || isEventCleared(state, list[index - 1]!);
}

export function nextGoal(state: CareerState): CareerEvent | undefined {
  return EVENTS.find((item) => isEventOpen(state, item) && !isEventCleared(state, item));
}

/** RC for a finishing place. `repeat` means the player has already won this event. */
export function placePrize(item: CareerEvent, place: number, repeat = false): number {
  const win = item.prize * (repeat ? REPEAT_SHARE : 1);
  if (place === 1) return Math.round(win);
  return item.bossId ? 0 : Math.round(win * CONSOLATION_SHARE);
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

export interface EventOutcome {
  rewardRc: number;
  before: number;
  after: number;
  cleared: boolean;
  /** A boss fell for the first time: four tokens are now waiting. */
  newBossId: string | null;
}

/** A won car keeps its owner's look, and repainting it back later is free. */
const paidFor = (look: Look): string[] => Object.entries(look).map(([slot, option]) => `${slot}:${option}`);

/** The finale always gives the player's W202 back, as Foma built it. */
function returnHeroCar(state: CareerState): void {
  const { parts, look } = getDriver(getBoss(FINAL_BOSS_ID)!.driverId);
  const owned = state.cars[HERO_CAR_ID]?.owned ?? [];
  state.cars[HERO_CAR_ID] = {
    ...freshCar(HERO_CAR_ID), owned: [...new Set([...owned, ...parts])], installed: [...parts], boss: FINAL_BOSS_ID, look: { ...look },
    paidLooks: paidFor(look),
  };
}

/** `place` is 1-based; null means a false start or an unfinished run, which earns nothing. */
export function applyEventResult(
  state: CareerState, eventId: string, place: number | null, random: () => number = Math.random,
): EventOutcome | null {
  const item = getCareerEvent(eventId);
  if (!item || !isEventOpen(state, item)) return null;
  const before = state.credits;
  const tier = getLeague(item.leagueId).tier;
  state.completedRaces += 1;
  const repeat = state.wonEventIds.includes(item.id);
  if (place === 1) state.wins += 1;
  else state.losses += 1;
  const cleared = place === 1;
  let newBossId: string | null = null;
  let rewardRc = place === null ? 0 : placePrize(item, place, repeat);
  if (cleared && !state.wonEventIds.includes(item.id)) state.wonEventIds.push(item.id);
  if (cleared && item.bossId && !isBossBeaten(state, item.bossId)
    && bossEvents(item.bossId).every((leg) => state.wonEventIds.includes(leg.id))) {
    const [low, high] = MONEY_TOKEN_RC[tier]!;
    newBossId = item.bossId;
    // The first victory over a boss pays in tokens instead of prize money.
    rewardRc = 0;
    state.bossRewards[item.bossId] = {
      tokens: shuffled(TOKEN_KINDS, random),
      moneyRc: low + Math.round(random() * (high - low) / 500) * 500,
      picks: [],
    };
    if (item.bossId === FINAL_BOSS_ID) returnHeroCar(state);
  }
  state.credits += rewardRc;
  return { rewardRc, before, after: state.credits, cleared, newBossId };
}

/* Tokens */

export function pendingBossReward(state: CareerState): string | null {
  return BOSSES.find((boss) => (state.bossRewards[boss.id]?.picks.length ?? TOKEN_PICKS) < TOKEN_PICKS)?.id ?? null;
}

/** RC paid instead of a boss car the player already has. */
export function bossCarValue(bossId: string): number {
  const driver = getDriver(getBoss(bossId)!.driverId);
  const parts = driver.parts.reduce((sum, id) => sum + getEnginePart(id)!.referencePriceCredits, 0);
  return Math.round((CAR_PRICES[driver.vehicleId]! + parts * 0.6) / 500) * 500;
}

export interface TokenResult {
  kind: TokenKind;
  rc: number;
  /** Set when a boss car was added to the garage. */
  vehicleId?: string;
}

/** Opens one token and hands out its reward. Returns null when that is not allowed. */
export function claimToken(state: CareerState, bossId: string, index: number): TokenResult | null {
  const reward = state.bossRewards[bossId];
  if (!reward || reward.picks.length >= TOKEN_PICKS) return null;
  const kind = reward.tokens[index];
  if (!kind || reward.picks.some((pick) => pick.index === index)) return null;
  const result: TokenResult = { kind, rc: 0 };
  if (kind === "money") result.rc = reward.moneyRc;
  else if (kind === "service") state.vouchers.service += 1;
  else if (kind === "upgrade") state.vouchers.upgrade += 1;
  else {
    const driver = getDriver(getBoss(bossId)!.driverId);
    if (state.cars[driver.vehicleId]) result.rc = bossCarValue(bossId);
    else {
      state.cars[driver.vehicleId] = {
        ...freshCar(driver.vehicleId), owned: [...driver.parts], installed: [...driver.parts], boss: bossId,
        look: { ...driver.look }, paidLooks: paidFor(driver.look),
      };
      result.vehicleId = driver.vehicleId;
    }
  }
  state.credits += result.rc;
  reward.picks.push({ index, rc: result.rc });
  return result;
}

/* Vouchers */

export function needsService(vehicleId: string, condition: CarCondition): boolean {
  return condition.faults.length > 0 || condition.fuelL < (TANK_L[vehicleId] ?? 50) - 0.5
    || [condition.oil, condition.coolant, condition.tyres, condition.clutch, condition.engine].some((v) => v < 0.995);
}

/** Restores everything on one owned car. The voucher is spent only when something was restored. */
export function useServiceVoucher(state: CareerState, vehicleId: string): boolean {
  const car = state.cars[vehicleId];
  if (!car || state.vouchers.service < 1 || !needsService(vehicleId, car.condition)) return false;
  Object.assign(car.condition, {
    fuelL: TANK_L[vehicleId] ?? 50, oil: 1, coolant: 1, tyres: 1, clutch: 1, engine: 1, faults: [],
  });
  for (const system of SYSTEMS) car.condition.stress[system] = 0;
  state.vouchers.service -= 1;
  gainMechanicXp(state, MECHANIC_XP.serviceVoucher);
  return true;
}

export function voucherPartAllowed(state: CareerState, vehicleId: string, partId: string): boolean {
  const car = state.cars[vehicleId];
  const vehicle = getVehicleById(vehicleId);
  if (!car || !vehicle || car.owned.includes(partId) || !ENGINE_PART_CATALOG.some((part) => part.id === partId && !part.unique)) return false;
  try { installEnginePart(vehicle, car.installed, partId); return true; } catch { return false; }
}

/** Fits one compatible part for free. */
export function useUpgradeVoucher(state: CareerState, vehicleId: string, partId: string): boolean {
  if (state.vouchers.upgrade < 1 || !voucherPartAllowed(state, vehicleId, partId)) return false;
  const car = state.cars[vehicleId]!;
  const category = getEnginePart(partId)!.category;
  const before = car.installed;
  car.installed = installEnginePart(getVehicleById(vehicleId)!, car.installed, partId);
  swapWear(car, before, car.installed);
  car.owned.push(partId);
  if (category === "clutch") car.condition.clutch = 1;
  if (category === "tyres") car.condition.tyres = 1;
  state.vouchers.upgrade -= 1;
  gainMechanicXp(state, MECHANIC_XP.newPart);
  return true;
}