/**
 * Rivals are matched to the player's car and to the player's progress. Every car still runs
 * the normal powertrain model; only the rival's torque (and, when boosted, grip) is scaled.
 */
import { createPowertrainState, stepPowertrain, updateAutomaticShifting } from "../vehicle/powertrain.js";
import type { VehicleSpec } from "../vehicle/types.js";
import { createDriverPlan, driverControls, type DriverPlan } from "./ai.js";
import { EVENTS, buildDriverVehicle, getCareerEvent, getDriver, type CareerEvent, type Driver } from "./content.js";

/** A fair human start. The player's reference time assumes this and otherwise clean driving. */
const PLAYER_REACTION_S = 0.6;
/** The first races follow the player's car completely, so any stock car can clear them. */
const OPENING_EVENTS = 4;
/** How much slower than the player the rivals are in those races, as a share of the time. */
const OPENING_MARGIN = [0.17, 0.14, 0.12, 0.1];
/** Share of the margins below that the player actually keeps. */
const MARGIN_SCALE = 0.25;
/** Later the rivals follow the player only partly: upgrades keep paying off and stay needed. */
const LATER_PLAYER_WEIGHT = 0.75;
/** Extra time of the second and third rival behind the fastest one. */
const FIELD_SPREAD = [0, 0.02, 0.035];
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

/** Time margin of the rivals over the player: falls from generous to almost none along the career. */
export function difficultyMargin(event: CareerEvent): number {
  const index = EVENTS.findIndex((item) => item.id === event.id);
  if (index < OPENING_EVENTS) return OPENING_MARGIN[index]! * MARGIN_SCALE;
  const progress = (index - OPENING_EVENTS) / (EVENTS.length - 1 - OPENING_EVENTS);
  return (0.07 - 0.06 * progress - (event.bossId ? 0.005 : 0)) * MARGIN_SCALE;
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
}

const cache = new Map<string, GridEntry[]>();

/** The rivals of an event, tuned against the car the player brings (without its wear). */
export function balancedGrid(eventId: string, player: VehicleSpec): GridEntry[] {
  const event = getCareerEvent(eventId);
  if (!event) return [];
  const key = `${eventId}:${JSON.stringify(player)}`;
  const known = cache.get(key);
  if (known) return known;

  const distance = event.distanceM;
  const playerTime = referenceTime(player, distance);
  const weight = EVENTS.findIndex((item) => item.id === eventId) < OPENING_EVENTS ? 1 : LATER_PLAYER_WEIGHT;
  const field = event.rivals.map((id) => {
    const driver = getDriver(id);
    const vehicle = buildDriverVehicle(driver);
    const plan = createDriverPlan(vehicle, driver.personality, driver.skill, () => 0.5);
    return { id, driver, vehicle, plan, natural: simulateRun(vehicle, plan, distance) };
  });
  // A boss always leads its field; otherwise the authored pecking order is kept.
  const order = [...field].sort((a, b) =>
    Number(b.id.startsWith("boss-")) - Number(a.id.startsWith("boss-")) || a.natural - b.natural);
  const fastest = Math.min(...field.map((item) => item.natural));

  const grid = field.map(({ id, driver, vehicle, plan, natural }) => {
    const target = (playerTime * (1 + difficultyMargin(event))) ** weight * fastest ** (1 - weight)
      * (1 + FIELD_SPREAD[order.findIndex((item) => item.id === id)]!);
    // Run time falls roughly with the cube root of torque: guess from that, then narrow down.
    let low = 0.3;
    let high = 3.5;
    let scale = 1;
    let time = natural;
    for (let step = 0; step < 6 && Math.abs(time - target) > target * 0.006; step += 1) {
      const guess = scale * (time / target) ** 3;
      scale = guess > low && guess < high ? guess : (low + high) / 2;
      time = simulateRun(scaled(vehicle, scale), plan, distance);
      if (time > target) low = scale;
      else high = scale;
    }
    return { id, driver, vehicle: scaled(vehicle, scale) };
  });
  if (cache.size > 60) cache.clear();
  cache.set(key, grid);
  return grid;
}