/** Computer drivers. They only produce pedal inputs: every car runs the normal powertrain model. */
import { getRevLimitRpm, recommendedUpshiftRpm, type PowertrainControls, type PowertrainState } from "../vehicle/powertrain.js";
import type { VehicleSpec } from "../vehicle/types.js";

export type Personality = "aggressive" | "steady" | "technical" | "erratic" | "power";

export const PERSONALITY_LABEL: Record<Personality, string> = {
  aggressive: "Агрессивный", steady: "Стабильный", technical: "Технарь", erratic: "Нестабильный", power: "Ставка на мощность",
};

export interface DriverPlan {
  reactionS: number;
  launchRpm: number;
  /** Seconds from fully pressed to fully released clutch. */
  releaseS: number;
  upshiftRpm: number;
  throttle: number;
}

interface Style {
  /** Reaction of a perfect and of a novice driver is this plus a skill penalty. */
  reaction: number; spread: number; launch: number; release: number; shift: number; botch: number;
}

const STYLES: Record<Personality, Style> = {
  aggressive: { reaction: 0.22, spread: 0.08, launch: 1.3, release: 0.3, shift: 1.03, botch: 0.08 },
  steady: { reaction: 0.38, spread: 0.04, launch: 1, release: 0.5, shift: 0.99, botch: 0 },
  technical: { reaction: 0.34, spread: 0.05, launch: 1.05, release: 0.45, shift: 1, botch: 0.02 },
  erratic: { reaction: 0.3, spread: 0.5, launch: 1.15, release: 0.45, shift: 1, botch: 0.22 },
  power: { reaction: 0.45, spread: 0.1, launch: 1.2, release: 0.55, shift: 0.95, botch: 0.06 },
};

/** `skill` runs from 0 (novice) to 1 (professional). `random` makes every start a little different. */
export function createDriverPlan(
  vehicle: VehicleSpec, personality: Personality, skill: number, random: () => number = Math.random,
): DriverPlan {
  const style = STYLES[personality];
  const rough = 1 - Math.min(1, Math.max(0, skill));
  const botched = random() < style.botch * (0.4 + rough);
  const limit = getRevLimitRpm(vehicle);
  return {
    reactionS: style.reaction + rough * 0.45 + random() * style.spread + (botched ? 0.35 : 0),
    launchRpm: Math.min(limit * 0.9, vehicle.engine.ecu.launchControlRpm * style.launch * (botched ? 1.3 : 1)),
    releaseS: style.release + rough * 0.3 + (botched ? 0.4 : 0),
    upshiftRpm: Math.min(limit * 0.97,
      recommendedUpshiftRpm(vehicle) * style.shift * (1 - rough * 0.1 * random())),
    throttle: 1 - rough * 0.06 * random(),
  };
}

/** `sinceGreenS` is negative during the countdown. */
export function driverControls(plan: DriverPlan, state: PowertrainState, sinceGreenS: number): PowertrainControls {
  const released = sinceGreenS - plan.reactionS;
  if (sinceGreenS < 0 || released < 0) {
    return { throttle: 1, brake: 1, clutchEngagement: 0, launchRpmLimit: plan.launchRpm };
  }
  return {
    throttle: plan.throttle, brake: 0, clutchEngagement: Math.min(1, released / plan.releaseS),
    nitrous: state.gearIndex >= 1,
  };
}
