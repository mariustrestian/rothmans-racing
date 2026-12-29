/**
 * Random rivals are matched to the player's car and to the player's progress; bosses are not. Every car still runs
 * the normal powertrain model; only the rival's torque (and, when boosted, grip) is scaled.
 */
import { createPowertrainState, stepPowertrain, updateAutomaticShifting } from "../vehicle/powertrain.js";
import type { VehicleSpec } from "../vehicle/types.js";
import { createDriverPlan, driverControls, type DriverPlan, type Personality } from "./ai.js";
import { LOOK_SLOTS, stockLook, type Look } from "./appearance.js";
import { VEHICLE_CATALOG } from "../vehicle/vehicleCatalog.js";
import {
  BOT_NAMES, DRIVERS, LEAGUES, RANDOM_RIVALS, buildDriverVehicle, getCareerEvent, getDriver, getLeague, leagueEvents,
  type CareerEvent, type Driver,
} from "./content.js";
import { starterVehicles } from "./state.js";

/** A fair human start. The player's reference time assumes this and otherwise clean driving. */
const PLAYER_REACTION_S = 0.6;
/** The fastest random rival against the player's reference time: on the first step and on the last. */
const FIRST_MARGIN = -0.008;
const LAST_MARGIN = -0.025;
/** How far from the previous boss's pace to the current one the last race of a step gets. */
const STEP_RISE = 0.6;
/** Extra time of the second and third rival behind the fastest one. */
const FIELD_SPREAD = [0, 0.015, 0.03];
/** Random cars are drawn from this many catalogue cars closest to the player's pace. */
const CAR_POOL = 10;
const BOT_SKILL = 0.8;
const BOT_STYLES: readonly Personality[] = ["steady", "technical", "aggressive", "power"];
const TIME_LIMIT_S = 120;

/** Seconds from the green light to the finish for a given driving plan. */
export function simulateRun(vehicle: VehicleSpec, plan: DriverPlan, distanceM: number): number {
  const state = createPowertrainState(vehicle);
  const dt = 1 / 30;
  let time = -1;
  while (state.dynamics.distanceM < distanceM && time < TIME_LIMIT_S) {
    updateAutomaticShifting(vehicle, state, plan.upshiftRpm);
    stepPowertrain(vehicle, state, driverControls(plan, state, time),
      { roadSurface: "prepared-drag-strip", ambientTemperatureC: 20 }, dt);
    time += dt;
  }
  return time - Math.max(0, state.dynamics.distanceM - distanceM) / Math.max(1, state.dynamics.speedMps);
}

/** What the player's car can do in reasonably good hands. */
export function referenceTime(vehicle: VehicleSpec, distanceM: number): number {
  const plan = { ...createDriverPlan(vehicle, "technical", 1, () => 0.5), reactionS: PLAYER_REACTION_S };
  return Math.min(...[0.85, 1.15].map((factor) =>
    simulateRun(vehicle, { ...plan, launchRpm: plan.launchRpm * factor }, distanceM)));
}

/** Time margin of the random rivals over the player: from a little faster to clearly faster. */
export function difficultyMargin(event: CareerEvent): number {
  const step = (getLeague(event.leagueId).tier - 1) / (LEAGUES.length - 1);
  return FIRST_MARGIN + (LAST_MARGIN - FIRST_MARGIN) * step;
}

function scaled(vehicle: VehicleSpec, scale: number): VehicleSpec {
  // Far stronger cars also need tyres that can put the torque down.
  const grip = Math.max(1, scale) ** 0.35;
  return {
    ...vehicle,
    torqueScale: scale,
    frontTires: { ...vehicle.frontTires, frictionCoefficient: vehicle.frontTires.frictionCoefficient * grip },
    rearTires: { ...vehicle.rearTires, frictionCoefficient: vehicle.rearTires.frictionCoefficient * grip },
  };
}

export interface GridEntry {
  id: string;
  driver: Driver;
  vehicle: VehicleSpec;
  /** How the driver will run this race. Matching used this very plan, so the pace holds on the road. */
  plan: DriverPlan;
}

/** Stock catalogue times, worked out once per car and distance. */
const stockTimes = new Map<string, number>();

function stockTime(vehicle: VehicleSpec, distanceM: number): number {
  const key = `${vehicle.id}:${distanceM}`;
  let time = stockTimes.get(key);
  if (time === undefined) {
    time = referenceTime(vehicle, distanceM);
    stockTimes.set(key, time);
  }
  return time;
}

/**
 * The pace of a step of the ladder, whatever the player drives: it rises race by race from the
 * previous boss (on the first step, the slowest starter car) towards the boss of this step.
 */
export function stagePace(event: CareerEvent): number {
  const distance = event.distanceM;
  const tier = getLeague(event.leagueId).tier;
  const bossTime = (step: number): number => step < 1
    ? stockTime(starterVehicles()[0]!, distance)
    : stockTime({ ...buildDriverVehicle(DRIVERS[step - 1]!), id: DRIVERS[step - 1]!.id }, distance);
  const races = leagueEvents(event.leagueId).filter((item) => !item.bossId);
  const along = Math.max(0, races.findIndex((item) => item.id === event.id)) / Math.max(1, races.length - 1);
  const from = bossTime(tier - 1);
  return from + (bossTime(tier) - from) * STEP_RISE * along;
}

/** The time the fastest random rival is built for: keeps up with the player, never slower than the step. */
export function rivalPace(event: CareerEvent, player: VehicleSpec): number {
  return Math.min(referenceTime(player, event.distanceM) * (1 + difficultyMargin(event)), stagePace(event));
}

function draw<T>(items: T[], random: () => number): T {
  return items.splice(Math.min(items.length - 1, Math.floor(random() * items.length)), 1)[0]!;
}

/** Any paint and a few cosmetic extras. */
function randomLook(random: () => number): Look {
  const look = stockLook();
  for (const { slot, options } of LOOK_SLOTS) {
    // Paint almost always changes; every other extra only now and then.
    if (random() < (slot === "paint" ? 0.8 : 0.25)) look[slot] = draw([...options], random).id;
  }
  return look;
}

/** Scales a car's torque until its time is close to the target. */
function matched(vehicle: VehicleSpec, plan: DriverPlan, distanceM: number, target: number): VehicleSpec {
  let low = 0.3;
  let high = 3.5;
  let scale = 1;
  let time = simulateRun(vehicle, plan, distanceM);
  // Run time falls roughly with the cube root of torque: guess from that, then narrow down.
  for (let step = 0; step < 6 && Math.abs(time - target) > target * 0.006; step += 1) {
    const guess = scale * (time / target) ** 3;
    scale = guess > low && guess < high ? guess : (low + high) / 2;
    time = simulateRun(scaled(vehicle, scale), plan, distanceM);
    if (time > target) low = scale;
    else high = scale;
  }
  return scaled(vehicle, scale);
}

/**
 * The rivals of an event. A boss brings his own fixed car. An ordinary race draws three new
 * names, cars and looks each time and matches them to the car the player brings (without its wear).
 */
export function balancedGrid(eventId: string, player: VehicleSpec, random: () => number = Math.random): GridEntry[] {
  const event = getCareerEvent(eventId);
  if (!event) return [];
  if (event.bossId) {
    return event.rivals.map((id) => {
      const driver = getDriver(id);
      const vehicle = buildDriverVehicle(driver);
      return { id, driver, vehicle, plan: createDriverPlan(vehicle, driver.personality, driver.skill, random) };
    });
  }
  const distance = event.distanceM;
  const target = rivalPace(event, player);
  const pool = VEHICLE_CATALOG.filter((car) => car.id !== player.id)
    .sort((a, b) => Math.abs(stockTime(a, distance) - target) - Math.abs(stockTime(b, distance) - target))
    .slice(0, CAR_POOL);
  const names = [...BOT_NAMES];
  return Array.from({ length: RANDOM_RIVALS }, (_, i) => {
    const vehicleId = draw(pool, random).id;
    const driver: Driver = {
      id: `bot-${i + 1}`, name: draw(names, random), personality: draw([...BOT_STYLES], random),
      skill: BOT_SKILL, vehicleId, parts: [], look: randomLook(random),
    };
    const car = buildDriverVehicle(driver);
    const plan = createDriverPlan(car, driver.personality, driver.skill, random);
    return { id: driver.id, driver, plan, vehicle: matched(car, plan, distance, target * (1 + FIELD_SPREAD[i]!)) };
  });
}
