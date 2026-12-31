import {
  MECHANIC_XP,
  MIN_WORN_FOR_XP,
  gainMechanicXp,
  repairByHand,
  applyLooks,
  parseLook,
  CAR_PRICES,
  serviceFactor,
  isBlown,
  repairCost,
  repairFault,
  FINAL_BOSS_ID,
  HERO_CAR_ID,
  TANK_L,
  VEHICLE_CATALOG,
  applyEventResult,
  claimToken,
  freshCar,
  fuelForRun,
  getBoss,
  getDriver,
  getEnginePart,
  getVehicleById,
  installEnginePart,
  newCareer,
  parseCareer,
  pruneIncompatibleParts,
  removeEnginePart,
  useServiceVoucher,
  starterVehicles,
  swapWear,
  useUpgradeVoucher,
  wearAfterRun,
  explainWear,
  type WearNote,
  updateEngineComponentConditionsFromExposure,
} from "@rothmans/shared";
import type { ManualResult, ManualTarget, CarState, CareerState, EventOutcome, Look, FaultId, RunReport, TokenResult, VehicleSpec } from "@rothmans/shared";
import { getVehicleStorageKey, saveSelectedVehicleId } from "./selectedVehicle";
import { invalidatePersistedVehicleBuild, readPersistedVehicleBuild, updatePersistedVehicleBuild } from "./vehicleBuildStorage";

export { CAR_PRICES, TANK_L };
export type { CarState, CareerState };

/** v3: the Northern Ten. Careers of the old story are not carried over. */
const STORAGE_KEY = "rothmans-racing:career:v3";

/** Returns false when the browser refused to store the career. */
function write(state: CareerState): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    // Career remains the owner of progression/inventory; mirror only the
    // installed hardware and aggregate condition into any existing v1 build.
    for (const [vehicleId, car] of Object.entries(state.cars)) {
      updatePersistedVehicleBuild(vehicleId, (build) => {
        build.installedComponents = car.installed.flatMap((id) => {
          const part = getEnginePart(id);
          return part ? [{ definitionId: id, instanceId: `legacy:${id}`, slotId: part.slotId ?? part.category }] : [];
        });
        build.orphanedLegacyPartIds = [...new Set([
          ...build.orphanedLegacyPartIds,
          ...car.installed.filter((id) => !getEnginePart(id)),
        ])];
        build.condition = { ...car.condition };
      });
    }
    return true;
  } catch (error) {
    console.warn("[Rothmans Racing] Could not save the career:", error);
    return false;
  }
}

/** Returns null until a starter car has been chosen. */
export function loadCareer(): CareerState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? parseCareer(JSON.parse(raw)) : null;
  } catch (error) {
    console.warn("[Rothmans Racing] Could not load the career:", error);
    return null;
  }
}

/** Loads, changes and saves in one step. Nothing is saved when the change is refused. */
function change<T>(apply: (state: CareerState) => T): T | null {
  const state = loadCareer();
  if (!state) return null;
  const result = apply(state);
  return result !== null && result !== false && write(state) ? result : null;
}

function forgetSetup(vehicleId: string, namespaces: readonly string[] = ["ecu", "transmission", "chassis", "nitrous"]): void {
  try {
    for (const namespace of namespaces) window.localStorage.removeItem(getVehicleStorageKey(namespace, vehicleId));
  } catch { /* storage unavailable: the career write reports it */ }
  invalidatePersistedVehicleBuild(vehicleId);
}

/** Begins from scratch: one stock car, no money. */
export function startCareer(vehicleId: string): void {
  if (!starterVehicles().some((car) => car.id === vehicleId)) return;
  for (const car of VEHICLE_CATALOG) forgetSetup(car.id);
  write(newCareer(vehicleId));
  saveSelectedVehicleId(vehicleId);
}

export function buyCar(vehicleId: string): boolean {
  const state = loadCareer();
  const price = CAR_PRICES[vehicleId];
  if (!state || vehicleId === HERO_CAR_ID || price === undefined || state.cars[vehicleId] || state.credits < price) return false;
  state.credits -= price;
  state.cars[vehicleId] = freshCar(vehicleId);
  forgetSetup(vehicleId);
  write(state);
  saveSelectedVehicleId(vehicleId);
  return true;
}

export function loadInstalledPartIds(vehicleId: string): string[] {
  const vehicle = getVehicleById(vehicleId);
  if (vehicle) {
    try {
      const persisted = readPersistedVehicleBuild(vehicle);
      if (persisted) return persisted.installedComponents.map((component) => component.definitionId);
    } catch (error) {
      // A broken or newer canonical record is never overwritten by a legacy fallback.
      console.warn("[Rothmans Racing] Could not read canonical installed parts:", error);
    }
  }
  return loadCareer()?.cars[vehicleId]?.installed ?? [];
}

/** New engine hardware ships with its own base map. */
function resetMapFor(vehicleId: string, partId: string): void {
  const part = getEnginePart(partId);
  if (!part) return;
  if (["induction", "fuel-system", "intercooler"].includes(part.category) || part.effects.revLimitBonusRpm) {
    forgetSetup(vehicleId, ["ecu"]);
  }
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
  const before = loadInstalledPartIds(vehicleId);
  if (before.includes(partId)) {
    car.installed = pruneIncompatibleParts(vehicle, removeEnginePart(before, partId));
    swapWear(car, before, car.installed);
  } else {
    const bought = !car.owned.includes(partId);
    if (bought) {
      if (state.credits < part.referencePriceCredits) return false;
      state.credits -= part.referencePriceCredits;
      car.owned.push(partId);
      gainMechanicXp(state, MECHANIC_XP.newPart);
    }
    car.installed = installEnginePart(vehicle, before, partId);
    swapWear(car, before, car.installed);
    // A newly bought clutch or tyre set arrives unworn.
    if (bought && part.category === "clutch") car.condition.clutch = 1;
    if (bought && part.category === "tyres") car.condition.tyres = 1;
  }
  write(state);
  resetMapFor(vehicleId, partId);
  return true;
}

export function finishEvent(eventId: string, place: number | null): EventOutcome | null {
  const outcome = change((state) => applyEventResult(state, eventId, place));
  if (outcome?.newBossId === FINAL_BOSS_ID) restoreBossSetup(HERO_CAR_ID, FINAL_BOSS_ID);
  return outcome;
}

/** A boss car arrives exactly as the boss ran it: factory gearbox apart from the final drive. */
function restoreBossSetup(vehicleId: string, bossId: string): void {
  forgetSetup(vehicleId);
  const driver = getDriver(getBoss(bossId)!.driverId);
  if (!driver.finalDrive) return;
  try {
    window.localStorage.setItem(getVehicleStorageKey("transmission", vehicleId), JSON.stringify({
      gearRatios: getVehicleById(vehicleId)!.transmission.gearRatios, finalDriveRatio: driver.finalDrive,
    }));
  } catch { /* the car still works with the factory final drive */ }
}

export function claimBossToken(bossId: string, index: number): TokenResult | null {
  const result = change((state) => claimToken(state, bossId, index));
  if (result?.vehicleId) restoreBossSetup(result.vehicleId, bossId);
  return result;
}

export function spendServiceVoucher(vehicleId: string): boolean {
  return change((state) => useServiceVoucher(state, vehicleId)) === true;
}

export function spendUpgradeVoucher(vehicleId: string, partId: string): boolean {
  const done = change((state) => useUpgradeVoucher(state, vehicleId, partId)) === true;
  if (done) resetMapFor(vehicleId, partId);
  return done;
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

export type ServiceId = "fuel" | "oil" | "coolant" | "tyres" | "clutch" | "engine" | `fault:${FaultId}`;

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
  const scaled = (base: number): number => Math.round(base * serviceFactor(vehicleId));
  if (service.startsWith("fault:")) {
    const fault = c.faults.find((f) => `fault:${f.id}` === service);
    return { cost: fault ? scaled(repairCost(fault)) : 0, needed: fault !== undefined };
  }
  switch (service as Exclude<ServiceId, `fault:${FaultId}`>) {
    case "fuel": {
      const litres = Math.max(0, (TANK_L[vehicleId] ?? 50) - c.fuelL);
      return { cost: Math.ceil(litres * 6), needed: litres >= 0.5 };
    }
    case "oil": return { cost: scaled(150), needed: worn(c.oil) };
    case "coolant": return { cost: scaled(90), needed: worn(c.coolant) };
    // Replacements for upgraded hardware cost a share of the upgrade.
    case "tyres": return { cost: scaled(400) + Math.round(has("tyres") * 0.4), needed: worn(c.tyres) };
    case "clutch": return { cost: scaled(500) + Math.round(has("clutch") * 0.4), needed: worn(c.clutch) };
    // A blown engine is overhauled through its fault instead.
    case "engine": return { cost: scaled((1 - c.engine) * 4_000), needed: worn(c.engine) && !isBlown(c) };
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
  else if (service.startsWith("fault:")) {
    repairFault(c, service.slice("fault:".length) as FaultId);
    gainMechanicXp(state, MECHANIC_XP.faultService);
  } else {
    const item = service as "oil" | "coolant" | "tyres" | "clutch" | "engine";
    if (1 - c[item] >= MIN_WORN_FOR_XP) gainMechanicXp(state, MECHANIC_XP.replacement);
    c[item] = 1;
  }
  write(state);
  return true;
}

/** One manual repair attempt; the outcome is saved at once, so a reload cannot undo it. */
export function repairManually(vehicleId: string, target: ManualTarget): ManualResult | null {
  return change((state) => repairByHand(state, vehicleId, target));
}

export function hasFuel(car: CarState, distanceM: number): boolean {
  return car.condition.fuelL >= fuelForRun(distanceM);
}

/**
 * For a player who cannot pay for an overhaul: a used engine from the breaker's
 * takes all the money and is half worn, so no save is ever stuck.
 */
export function salvageEngine(vehicleId: string): void {
  const state = loadCareer();
  const car = state?.cars[vehicleId];
  if (!state || !car || !isBlown(car.condition)) return;
  repairFault(car.condition, "blown-engine");
  car.condition.engine = 0.5;
  state.credits = 0;
  write(state);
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
export function recordWear(
  vehicleId: string, vehicle: VehicleSpec, run: RunReport,
): { fault: FaultId | null; worsened: FaultId[]; wear: WearNote[] } {
  const state = loadCareer();
  const car = state?.cars[vehicleId];
  if (!state || !car) return { fault: null, worsened: [], wear: [] };
  const before = car.condition;
  const result = wearAfterRun(vehicle, car.condition, run);
  car.condition = result.condition;
  const saved = write(state);
  const exposure = run.engineRpmExposure ?? [];
  if (saved && exposure.length > 0) {
    updatePersistedVehicleBuild(vehicleId, (build) => {
      build.componentConditions = updateEngineComponentConditionsFromExposure(
        build.componentConditions ?? {},
        vehicle.engine,
        exposure,
      );
    });
  }
  return { fault: result.newFault, worsened: result.worsened, wear: explainWear(before, result.condition, run) };
}

export const lookOf = (vehicleId: string): Look => parseLook(loadCareer()?.cars[vehicleId]?.look);

export function buyLooks(vehicleId: string, look: Look): boolean {
  return change((state) => applyLooks(state, vehicleId, look)) === true;
}
