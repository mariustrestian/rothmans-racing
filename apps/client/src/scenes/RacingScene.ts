import Phaser from "phaser";
import { applyFault, dueFault, isBlown, runawayChance, type CarCondition, type FaultId } from "@rothmans/shared";
import {
  calculateEnginePoint,
  createPowertrainState,
  getRevLimitRpm,
  nitrousStrength,
  backfireLevel,
  createBackfireState,
  stepBackfire,
  type BackfireState,
  recommendedUpshiftRpm,
  requestShift,
  stepPowertrain,
  updateAutomaticShifting,
  getVehicleById,
  pruneIncompatibleParts,
  buildVehicleWithParts,
  knockDamageSeverity,
  payoutFor,
  rankRacers,
  balancedGrid,
  type Look,
  stockLook,
  thermalTorqueFactor,
  createDriverPlan,
  driverControls,
  getCareerEvent,
  EVENTS,
  isEventOpen,
  isBossBeaten,
  FINAL_BOSS_ID,
  HERO_DRIVER,
  PROLOGUE_DISTANCE_M,
  PROLOGUE_RIVAL,
  buildDriverVehicle,
  nextGoal,
  START_COUNTDOWN_S,
} from "@rothmans/shared";
import type { PowertrainControls, PowertrainState, RaceResult, Racer, RoomView, RunReport, VehicleSpec, CareerEvent, DriverPlan } from "@rothmans/shared";
import { EngineSound, engineVoiceSpec, setAudioPaused, type EngineVoiceSpec } from "../audio/engineAudio";
import { VEHICLE_INFO } from "../assets/vehicleInfo";
import { preloadVehicleSprites } from "../assets/vehicleSprites";
import { netSession, setInviteInAddressBar } from "../net/session";
import { finishEvent, hasFuel, loadCareer, loadInstalledPartIds, recordWear, lookOf } from "../state/career";
import { wearText, faultName, carWarnings } from "../state/warnings";
import { loadControlBindings, type ControlBindings, type RaceAction } from "../state/controlBindings";
import { buildRaceCar, loadBalanceVehicle, loadCurrentVehicle } from "../state/currentBuild";
import { CarVisual } from "../race/carVisual";
import { TyreEffects } from "../race/tyreEffects";
import { drawScenery, drawTrack, trackTheme } from "../race/trackThemes";
import { formatNumber } from "../ui/dom";
import { RaceHud } from "../ui/raceHud";

type RacePhase = "countdown" | "racing" | "finished";

interface SimCar {
  vehicle: VehicleSpec;
  powertrain: PowertrainState;
  upshiftRpm: number;
  finished: boolean;
  wasShifting: boolean;
  finishTimeSeconds: number | null;
  /** Timing-slip splits, filled as the car passes them. */
  reactionS: number | null;
  sixtyFootS: number | null;
  hundredS: number | null;
  trapKph: number | null;
  /** Throttle of the last step, for the engine sound. */
  throttle: number;
  sound?: EngineSound;
  /** How much this car pops from the exhaust, 0..1. */
  backfireLevel: number;
  backfire: BackfireState;
  /** Held by launch control, for the anti-lag bangs. */
  launching: boolean;
  /** A boss livery: red light under the car. */
  glow: boolean;
}

const AMBIENT_TEMPERATURE_C = 20;
const ROAD_SURFACE = "prepared-drag-strip" as const;
const COUNTDOWN_S = START_COUNTDOWN_S;
const RACE_TIME_LIMIT_S = 60;
const FALSE_START_DISTANCE_M = 0.5;
const SIXTY_FEET_M = 18.288;
/** After this wait the cars still on track are simulated to the line at once. */
const FAST_FORWARD_AFTER_S = 2.5;
/** Pedal travel per second for the on/off clutch key. */
const CLUTCH_PRESS_RATE = 30;
const CLUTCH_LAUNCH_RELEASE_RATE = 2;
const CLUTCH_SHIFT_RELEASE_RATE = 6;
const MARKER_STEP_M = 100;
const SNAPSHOT_INTERVAL_S = 0.05;
/** Where the rigged fuel line gives way in the prologue. */
const BREAKDOWN_AT_M = 280;
/** A silent rival is not extrapolated further than this. */
const MAX_EXTRAPOLATION_S = 0.3;

/** A car in another lane: driven by the computer, or mirrored from a friend's game. */
interface Rival {
  car: SimCar;
  visual: CarVisual;
  name: string;
  /** Inputs of a computer driver. */
  plan?: DriverPlan;
  /** Network player id; absent for the computer. */
  remoteId?: string;
  label?: Phaser.GameObjects.Text;
}

function makeSimCar(vehicle: VehicleSpec): SimCar {
  return {
    vehicle,
    powertrain: createPowertrainState(vehicle, AMBIENT_TEMPERATURE_C),
    upshiftRpm: recommendedUpshiftRpm(vehicle),
    finished: false,
    wasShifting: false,
    finishTimeSeconds: null,
    reactionS: null,
    sixtyFootS: null,
    hundredS: null,
    trapKph: null,
    throttle: 0,
    glow: false,
    backfireLevel: 0,
    backfire: createBackfireState(),
    launching: false,
  };
}

function formatValue(number: number | null, digits: number, unit: string): string {
  return number === null ? "—" : `${formatNumber(number, digits)} ${unit}`;
}

/** An online rival's car with its parts. A list that no longer fits gives the factory car. */
function rivalSpec(vehicleId: string, parts: readonly string[]): VehicleSpec {
  const base = getVehicleById(vehicleId)!;
  try {
    return buildVehicleWithParts(base, pruneIncompatibleParts(base, parts)).vehicle;
  } catch {
    return structuredClone(base);
  }
}

/** Time to stall a runaway diesel before it destroys itself. */
const RUNAWAY_LIMIT_S = 12;
/** Longest gap an online race simulates at once: the server's own deadline. */
const MAX_CATCH_UP_S = 75;
/** A friend silent for this long has left the race screen. */
const STALE_SNAPSHOT_MS = 1_500;

export class RacingScene extends Phaser.Scene {
  private targetDistanceM = 500;
  private event!: CareerEvent;
  private run!: RunReport;
  private warning = "";
  /** False while create() is redirecting elsewhere instead of building a race. */
  private ready = false;
  private playerFinishedForS = 0;
  private phase: RacePhase = "countdown";
  private countdownSeconds = COUNTDOWN_S;
  private raceElapsedSeconds = 0;
  private player!: SimCar;
  private rivals: Rival[] = [];
  private online = false;
  private prologue = false;
  private brokenDown = false;
  private snapshotClock = 0;
  private resultSent = false;
  private stakeRc = 0;
  private wearRecorded = false;
  private faultNote = "";
  private playerClutchEngagement = 1;
  private bindings!: ControlBindings;
  private heldCodes = new Set<string>();
  private pressedCodes = new Set<string>();
  private touchHeld = new Set<RaceAction>();
  private touchPressed = new Set<RaceAction>();
  private paused = false;
  private lastTickMs = 0;
  private telemetryVisible = false;
  private noticeSeconds = 0;
  private notice = "";
  private hud!: RaceHud;
  private world!: Phaser.GameObjects.Graphics;
  private flames!: Phaser.GameObjects.Graphics;
  private playerCar!: CarVisual;
  private effects!: TyreEffects;
  private markers: Phaser.GameObjects.Text[] = [];

  constructor() {
    super("RacingScene");
  }

  init(data: { eventId?: string; online?: boolean; prologue?: boolean }): void {
    this.online = data.online === true;
    this.prologue = data.prologue === true;
    const career = loadCareer();
    this.event = getCareerEvent(data.eventId) ?? (career && nextGoal(career)) ?? EVENTS[0]!;
    this.targetDistanceM = this.prologue ? PROLOGUE_DISTANCE_M
      : this.online ? netSession.view?.distanceM ?? 500 : this.event.distanceM;
  }

  preload(): void {
    preloadVehicleSprites(this);
  }

  create(): void {
    this.ready = false;
    const room = this.online ? netSession.view : null;
    const me = room?.players.find((player) => player.id === netSession.id);
    if (this.online && (!room || !me)) {
      this.scene.start("OnlineScene");
      return;
    }
    const vehicle = this.prologue ? buildDriverVehicle(HERO_DRIVER)
      : room && me ? buildRaceCar(me.vehicleId) : loadCurrentVehicle();
    // The prologue runs before there is a career, and never touches one.
    const car = this.prologue ? undefined : loadCareer()?.cars[vehicle.id];
    const solo = !this.online && !this.prologue;
    if (solo && (!car || !hasFuel(car, this.targetDistanceM) || isBlown(car.condition))) {
      this.scene.start(car ? "ServiceScene" : "StarterScene");
      return;
    }
    const career = loadCareer();
    if (solo && (!career || !isEventOpen(career, this.event))) {
      this.scene.start("MainMenuScene");
      return;
    }
    this.playerFinishedForS = 0;
    this.brokenDown = false;
    this.run = {
      distanceM: this.targetDistanceM, limiterS: 0, wheelspinS: 0, nitrousS: 0,
      throttleShifts: 0, maxClutchTemperatureC: 0, engineRpmExposure: [],
      turboOverspeedS: 0, turboOverboostS: 0, knockS: 0, overheatS: 0,
    };
    this.warning = car ? carWarnings(car.condition)[0] ?? "" : "";
    this.player = makeSimCar(vehicle);
    this.knockSeverity = knockDamageSeverity(this.player.vehicle.engine);
    this.resultSent = false;
    this.stakeRc = room?.stakeRc ?? 0;
    this.wearRecorded = false;
    // Friendly online races and the prologue neither wear nor break anything.
    this.condition = this.online && this.stakeRc === 0 ? undefined : car?.condition;
    this.runawayLeftS = null;
    this.engineDead = false;
    this.runawayAtM = this.condition && vehicle.transmissionType === "manual"
      && Math.random() < runawayChance(this.player.vehicle, this.condition)
      ? this.targetDistanceM * (0.25 + Math.random() * 0.5) : null;
    this.faultNote = "";
    this.snapshotClock = 0;
    this.playerClutchEngagement = 1;
    this.bindings = loadControlBindings();
    this.phase = "countdown";
    this.countdownSeconds = COUNTDOWN_S;
    this.raceElapsedSeconds = 0;
    this.paused = false;
    this.lastTickMs = performance.now();
    this.telemetryVisible = false;
    this.noticeSeconds = 0;
    this.releaseAll();

    this.world = this.add.graphics();
    this.flames = this.add.graphics().setDepth(5);
    const makeRival = (spec: VehicleSpec, name: string, index: number, remoteId?: string, look?: Look): Rival => ({
      car: makeSimCar(spec),
      visual: new CarVisual(this, spec.id, 1.5 + index * 0.5, spec.drivetrain, look),
      name,
      remoteId,
      label: this.add.text(0, 0, name, {
        fontFamily: "system-ui, Arial, sans-serif", fontSize: "13px", fontStyle: "bold",
        color: "#f2efe8", backgroundColor: "#0f1012", padding: { x: 6, y: 2 },
      }).setOrigin(0.5, 1).setDepth(6),
    });
    let grid: ReturnType<typeof balancedGrid> = [];
    this.rivals = room
      ? room.players.filter((player) => player.inRace && player.id !== netSession.id)
        .map((player, i) => makeRival(rivalSpec(player.vehicleId, player.parts), player.name, i, player.id, player.look))
      : this.prologue ? [(() => {
        const spec = buildDriverVehicle(PROLOGUE_RIVAL);
        const rival = makeRival(spec, PROLOGUE_RIVAL.name, 0, undefined, PROLOGUE_RIVAL.look);
        rival.plan = createDriverPlan(spec, PROLOGUE_RIVAL.personality, PROLOGUE_RIVAL.skill);
        rival.car.upshiftRpm = rival.plan.upshiftRpm;
        return rival;
      })()]
      : (grid = balancedGrid(this.event.id, loadBalanceVehicle())).map(({ driver, vehicle: spec, plan }, i) => {
        const rival = makeRival(spec, driver.name, i, undefined, driver.look);
        // Every driver has an own plan, so no two cars start alike.
        rival.plan = plan;
        rival.car.upshiftRpm = rival.plan.upshiftRpm;
        rival.car.glow = this.event.bossId !== undefined;
        return rival;
      });
    this.player.glow = !this.online && car?.boss !== undefined;
    const playerParts = this.prologue ? HERO_DRIVER.parts : loadInstalledPartIds(vehicle.id);
    this.player.sound = new EngineSound(engineVoiceSpec(vehicle, playerParts));
    this.player.backfireLevel = backfireLevel(this.player.vehicle, playerParts);
    this.rivals.forEach((rival, i) => {
      const parts = this.online ? room!.players.find((player) => player.id === rival.remoteId)?.parts ?? [] : this.prologue ? PROLOGUE_RIVAL.parts : grid[i]!.driver.parts;
      rival.car.sound = new EngineSound(engineVoiceSpec(rival.car.vehicle, parts));
      rival.car.backfireLevel = backfireLevel(rival.car.vehicle, parts);
    });
    setAudioPaused(false);
    this.playerCar = new CarVisual(this, this.player.vehicle.id, 4, this.player.vehicle.drivetrain,
      this.prologue ? HERO_DRIVER.look : lookOf(this.player.vehicle.id));
    this.effects = new TyreEffects(this);
    this.markers = Array.from({ length: this.targetDistanceM / MARKER_STEP_M + 1 }, (_, i) =>
      this.add.text(0, 0, i === 0 ? "Старт" : i * MARKER_STEP_M === this.targetDistanceM ? "Финиш" : `${i * MARKER_STEP_M} м`, {
        fontFamily: "system-ui, Arial, sans-serif", fontSize: "14px", fontStyle: "bold",
        color: "#f2efe8", backgroundColor: "#26292e", padding: { x: 8, y: 4 },
      }).setOrigin(0.5, 1).setDepth(1));

    this.hud = new RaceHud({
      distanceM: this.targetDistanceM,
      playerName: VEHICLE_INFO[this.player.vehicle.id]!.short,
      opponentNames: this.rivals.map((rival) => rival.name),
      automatic: this.player.vehicle.transmissionType === "automatic",
      touch: this.sys.game.device.input.touch || window.innerWidth < 760,
      onPress: (action) => { this.touchHeld.add(action); this.touchPressed.add(action); },
      onRelease: (action) => this.touchHeld.delete(action),
      nitrous: Boolean(this.player.vehicle.nitrous),
      onPause: () => this.togglePause(),
      onTelemetry: () => this.toggleTelemetry(),
    });
    document.querySelector("#ui")!.replaceChildren(this.hud.root);

    window.addEventListener("keydown", this.handleKeyDown, true);
    window.addEventListener("keyup", this.handleKeyUp, true);
    window.addEventListener("blur", this.releaseAll);
    // Closing or reloading the page counts the same as quitting the race.
    window.addEventListener("pagehide", this.abandonRun);
    if (this.online) {
      netSession.listen({
        onChange: () => {
          // The server closed the race while this car was still driving.
          if (this.phase === "racing" && netSession.view?.phase === "results") this.finishOnline(false);
          if (this.phase === "finished") this.showStandings();
        },
        onClose: () => this.showConnectionLost(),
      });
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener("keydown", this.handleKeyDown, true);
      window.removeEventListener("keyup", this.handleKeyUp, true);
      window.removeEventListener("blur", this.releaseAll);
      window.removeEventListener("pagehide", this.abandonRun);
      this.abandonRun();
      this.hud.root.remove();
      for (const car of [this.player, ...this.rivals.map((rival) => rival.car)]) car.sound?.dispose();
      if (this.online) netSession.listen({});
    });
    this.ready = true;
    this.render(0);
  }

  override update(_time: number, deltaMs: number): void {
    if (!this.ready) return;
    const dt = Math.min(0.05, Math.max(0, deltaMs / 1_000));
    if (this.consumeAction("pause")) this.togglePause();
    if (this.consumeAction("restart") && !this.online) {
      this.restart();
      return;
    }
    if (this.consumeAction("telemetry")) this.toggleTelemetry();
    // Cars keep rolling behind the timing slip; only a solo pause freezes the picture.
    const step = this.paused && !this.online ? 0 : dt;
    // A network race runs on the wall clock: a slow device or a hidden tab catches up in small steps.
    const now = performance.now();
    let owed = this.online ? Math.min(MAX_CATCH_UP_S, (now - this.lastTickMs) / 1_000) : step;
    this.lastTickMs = now;
    if (step > 0 && this.phase !== "finished") {
      while (owed > 1e-6 && this.ready && !this.isOver()) {
        const slice = Math.min(0.05, owed);
        this.simulate(slice);
        owed -= slice;
      }
    }
    else if (step > 0) {
      for (const car of [this.player, ...this.rivals.filter((r) => !r.remoteId).map((r) => r.car)]) {
        this.advanceCar(car, { throttle: 0, brake: 0.3, clutchEngagement: 0 }, step);
      }
    }
    if (this.online && step > 0) this.syncOnline(step);
    this.render(step);
    this.playSounds(dt);
    this.pressedCodes.clear();
    this.touchPressed.clear();
  }

  /** Leaving after the green light: the run is booked, so restarting cannot undo a defeat. */
  private abandonRun = (): void => {
    if (this.runawayLeftS !== null) {
      this.runawayLeftS = null;
      this.run.engineBlown = true;
    }
    if (this.online) {
      if (this.phase !== "countdown") this.wearFromMoneyRace();
      return;
    }
    if (this.prologue || this.phase !== "racing") return;
    if (this.player.finished) {
      // Already across the line: keep the result that was driven.
      this.fastForward();
      this.finishRace(false);
      return;
    }
    this.phase = "finished";
    finishEvent(this.event.id, null);
    recordWear(this.player.vehicle.id, this.player.vehicle, this.run);
  };

  private isOver(): boolean {
    return this.phase === "finished";
  }

  private simulate(dt: number): void {
    const automatic = this.player.vehicle.transmissionType === "automatic";
    if (automatic) updateAutomaticShifting(this.player.vehicle, this.player.powertrain, this.player.upshiftRpm);
    else this.handleManualShifting();

    const clutchTarget = this.isActionDown("clutch") ? 0 : 1;
    const releaseRate = this.player.powertrain.dynamics.speedMps < 4
      ? CLUTCH_LAUNCH_RELEASE_RATE
      : CLUTCH_SHIFT_RELEASE_RATE;
    const clutchRate = clutchTarget < this.playerClutchEngagement ? CLUTCH_PRESS_RATE : releaseRate;
    this.playerClutchEngagement += Phaser.Math.Clamp(
      clutchTarget - this.playerClutchEngagement, -clutchRate * dt, clutchRate * dt,
    );

    if (this.prologue && !this.brokenDown && this.player.powertrain.dynamics.distanceM >= BREAKDOWN_AT_M) {
      this.brokenDown = true;
      this.notice = "Лопнул топливный патрубок! Двигатель глохнет";
      this.noticeSeconds = 30;
    }
    this.advanceCar(this.player, this.brokenDown
      ? { throttle: 0, brake: 0.45, clutchEngagement: 0 } : this.playerControls(), dt);
    this.advanceOpponents(dt);
    this.noticeSeconds = Math.max(0, this.noticeSeconds - dt);
    if (this.runawayLeftS === null) {
      this.trackAbuse(dt);
      this.checkBreakdown();
    }

    if (this.phase === "countdown") {
      this.countdownSeconds -= dt;
      if (this.player.powertrain.dynamics.distanceM > FALSE_START_DISTANCE_M) {
        if (this.online) this.finishOnline(true);
        else if (this.prologue) this.restart();
        else this.finishRace(true);
      } else if (this.countdownSeconds <= 0) {
        this.phase = "racing";
      }
      return;
    }

    this.raceElapsedSeconds += dt;
    this.recordSplits(this.player);
    if (this.prologue) {
      for (const rival of this.rivals) this.recordSplits(rival.car);
      // Foma wins whatever happens: the race was rigged.
      if (this.rivals[0]!.car.finished || this.player.finished) this.finishPrologue();
      return;
    }
    for (const rival of this.rivals) if (!rival.remoteId) this.recordSplits(rival.car);
    // The race is not over while the engine is still out of control.
    if (this.runawayLeftS !== null) {
      this.fightRunaway(dt);
      return;
    }
    if (this.online) {
      if (this.player.finished) this.finishOnline(false);
      else if (this.raceElapsedSeconds > RACE_TIME_LIMIT_S) this.finishOnline(false);
      return;
    }
    const othersDone = this.rivals.every((rival) => rival.car.finished);
    if (this.player.finished) this.playerFinishedForS += dt;
    if (this.player.finished && this.playerFinishedForS > FAST_FORWARD_AFTER_S && !othersDone) this.fastForward();
    if ((this.player.finished && this.rivals.every((rival) => rival.car.finished))
      || this.raceElapsedSeconds > RACE_TIME_LIMIT_S) this.finishRace(false);
  }

  private advanceOpponents(dt: number): void {
    for (const { car, plan } of this.rivals) {
      if (!plan) continue;
      updateAutomaticShifting(car.vehicle, car.powertrain, car.upshiftRpm);
      const sinceGreen = this.phase === "countdown" ? -1 : this.raceElapsedSeconds;
      this.advanceCar(car, driverControls(plan, car.powertrain, sinceGreen), dt);
    }
  }

  /** Breaks something on the spot once this run has tired it out. */
  private checkBreakdown(): void {
    if (!this.condition || this.phase !== "racing" || this.player.finished) return;
    const distanceM = this.player.powertrain.dynamics.distanceM;
    const fault = this.run.brokeInRace ? null : dueFault(this.player.vehicle, this.condition, { ...this.run, distanceM });
    if (fault) {
      this.run.brokeInRace = fault;
      this.player.vehicle = applyFault(this.player.vehicle, { id: fault, severity: 1, races: 0 });
      this.showNotice(`Поломка на ходу: ${faultName(fault)}!`, 4);
    }
    if (this.runawayAtM !== null && distanceM >= this.runawayAtM) {
      this.runawayAtM = null;
      this.runawayLeftS = RUNAWAY_LIMIT_S;
    }
  }

  /**
   * The only way to stop a runaway diesel: stand on the brake in top gear and
   * let the clutch up, so the road holds the engine until it stalls.
   */
  private fightRunaway(dt: number): void {
    const { vehicle, powertrain } = this.player;
    const stalled = powertrain.dynamics.speedMps < 0.5
      && powertrain.gearIndex === vehicle.transmission.gearRatios.length - 1
      && powertrain.shiftRemainingS <= 0
      && (this.isActionDown("brake") || this.isActionDown("launchHold"))
      && !this.isActionDown("clutch") && this.playerClutchEngagement > 0.9;
    this.runawayLeftS = this.runawayLeftS! - dt;
    if (!stalled && this.runawayLeftS > 0) return;
    if (stalled) this.run.runawayStopped = true;
    else this.run.engineBlown = true;
    this.runawayLeftS = null;
    this.engineDead = true;
    if (this.online) this.finishOnline(false);
    else {
      this.fastForward();
      this.finishRace(false);
    }
  }

  /** Same simulation, without waiting for it to be drawn. */
  private fastForward(): void {
    const step = 1 / 60;
    while (this.raceElapsedSeconds < RACE_TIME_LIMIT_S && this.rivals.some((rival) => !rival.car.finished)) {
      this.advanceOpponents(step);
      this.raceElapsedSeconds += step;
      for (const rival of this.rivals) this.recordSplits(rival.car);
    }
  }

  /** The car as it stood on the line; missing when this run cannot break it. */
  private condition?: CarCondition;
  private runawayAtM: number | null = null;
  /** Seconds left to stall a running-away diesel, or null when all is well. */
  private runawayLeftS: number | null = null;
  private engineDead = false;

  /** How hard the fitted calibration is on the engine, worked out once per race. */
  private knockSeverity = 0;

  /** Notes what will wear the car once the run is over. */
  private trackAbuse(dt: number): void {
    if (this.player.finished) return;
    const state = this.player.powertrain;
    if (state.engineRpm >= getRevLimitRpm(this.player.vehicle) * 0.99) this.run.limiterS += dt;
    if (state.wheelSlipMps > 1) this.run.wheelspinS += dt;
    // Counted by the amount sprayed, so a full bottle wears the same at any pressure.
    if (state.nitrousActive) this.run.nitrousS += dt * nitrousStrength(this.player.vehicle);
    if (this.phase === "racing" && thermalTorqueFactor(this.player.vehicle.engine, state.thermal) < 0.995) {
      this.run.overheatS = (this.run.overheatS ?? 0) + dt;
    }
    if (this.phase === "racing" && state.engineTorqueNm > 0) {
      this.run.knockS = (this.run.knockS ?? 0) + dt * this.knockSeverity;
    }
    if (this.phase === "racing" && this.player.vehicle.engine.turbocharger) {
      if (state.turboOverspeed) this.run.turboOverspeedS = (this.run.turboOverspeedS ?? 0) + dt;
      if (state.inductionBoostBar > this.player.vehicle.engine.ecu.boostTargetBar + 0.05) {
        this.run.turboOverboostS = (this.run.turboOverboostS ?? 0) + dt;
      }
    }
    this.run.maxClutchTemperatureC = Math.max(this.run.maxClutchTemperatureC, state.dynamics.clutchTemperatureC);

    // Only count operating exposure after the tree goes green; the histogram
    // keeps actual time at RPM without treating peak RPM as a full-run condition.
    if (this.phase === "racing" && state.engineRpm > 0) {
      const rpm = Math.round(state.engineRpm / 100) * 100;
      const exposure = this.run.engineRpmExposure ?? (this.run.engineRpmExposure = []);
      const bin = exposure.find((sample) => sample.rpm === rpm);
      if (bin) bin.durationS += dt;
      else exposure.push({ rpm, durationS: dt });
    }
  }

  private playerControls(): PowertrainControls {
    const throttle = this.isActionDown("throttle") ? 1 : 0;
    const lineLock = this.isActionDown("launchHold");
    // Without throttle the car is held on the line, so idle creep is not a false start.
    const held = this.phase === "countdown" && throttle === 0;
    const ecu = this.player.vehicle.engine.ecu;
    return {
      throttle,
      brake: this.isActionDown("brake") || lineLock || held ? 1 : 0,
      clutchEngagement: this.playerClutchEngagement,
      nitrous: this.phase === "racing" && this.isActionDown("nitrous"),
      launchRpmLimit: lineLock && ecu.launchControlEnabled ? ecu.launchControlRpm : undefined,
    };
  }

  private advanceCar(car: SimCar, controls: PowertrainControls, dt: number): void {
    // A finished car keeps rolling past the line off the throttle.
    const runaway = car === this.player && this.runawayLeftS !== null;
    const coasting = runaway ? { ...this.playerControls(), throttle: 1, nitrous: false, runaway }
      : car.finished ? { throttle: 0, brake: 0.3, clutchEngagement: 0 } : controls;
    car.throttle = coasting.throttle;
    car.launching = coasting.launchRpmLimit !== undefined && car.powertrain.dynamics.speedMps < 2;
    stepPowertrain(car.vehicle, car.powertrain, coasting,
      { roadSurface: ROAD_SURFACE, ambientTemperatureC: AMBIENT_TEMPERATURE_C }, dt);
  }

  private handleManualShifting(): void {
    for (const [action, direction] of [["gearUp", 1], ["gearDown", -1]] as const) {
      // A thumb cannot hold the clutch and tap a gear at once, so touch shifting works the clutch itself.
      const tapped = this.touchPressed.has(action);
      if (this.consumeAction(action)) this.tryManualShift(direction, tapped);
    }
  }

  private tryManualShift(direction: 1 | -1, autoClutch: boolean): void {
    if (!autoClutch && !this.isActionDown("clutch")) return this.showNotice("Выжмите сцепление, чтобы переключить");
    const { vehicle, powertrain } = this.player;
    const next = powertrain.gearIndex + direction;
    if (next < 0 || next >= vehicle.transmission.gearRatios.length) return;
    if (!requestShift(vehicle, powertrain, direction)) return this.showNotice("Понижение перекрутит двигатель");
    if (this.isActionDown("throttle")) {
      this.run.throttleShifts += 1;
      this.showNotice("Отпускайте газ при переключении: горит сцепление");
    }
  }

  private recordSplits(car: SimCar): void {
    if (car.finished) return;
    const { distanceM, speedMps } = car.powertrain.dynamics;
    const speedKph = speedMps * 3.6;
    const time = this.raceElapsedSeconds;
    if (car.reactionS === null && distanceM > 0.1) car.reactionS = time;
    if (car.sixtyFootS === null && distanceM >= SIXTY_FEET_M) car.sixtyFootS = time;
    if (car.hundredS === null && speedKph >= 100) car.hundredS = time;
    if (distanceM < this.targetDistanceM) return;
    car.finished = true;
    car.trapKph = speedKph;
    // Subtract the time spent past the line so results do not depend on frame rate.
    car.finishTimeSeconds = time - (speedMps > 0 ? (distanceM - this.targetDistanceM) / speedMps : 0);
  }

  private finishPrologue(): void {
    this.phase = "finished";
    this.hud.showResult("Фома забирает ваш W202", [], [],
      "Лопнул топливный патрубок, и не сам: его подрезали. Но уговор есть уговор, гонка была на машину. "
      + "Вы отдаёте ключи Фоме. Чтобы вернуть W202, придётся пройти всю Северную Десятку.",
      [{ label: "Выбрать новую машину", run: () => this.scene.start("StarterScene", { lost: true }) }]);
  }

  /** Ranks the whole grid by the measured times and books the result. */
  private finishRace(foul: boolean): void {
    if (this.phase === "finished") return;
    this.phase = "finished";
    const entry = (id: string, name: string, car: SimCar, fouled: boolean): Racer => ({
      id, name, vehicleId: car.vehicle.id, look: stockLook(), parts: [], ready: false, inRace: true,
      result: {
        finishS: fouled ? null : car.finishTimeSeconds, reactionS: car.reactionS, sixtyFootS: car.sixtyFootS,
        hundredS: car.hundredS, trapKph: car.trapKph, foul: fouled,
      },
    });
    const ranked = rankRacers([
      entry("you", "Вы", this.player, foul),
      ...this.rivals.map((rival, i) => entry(String(i), rival.name, rival.car, false)),
    ]);
    const finished = !foul && this.player.finishTimeSeconds !== null;
    const place = finished ? ranked.findIndex((racer) => racer.id === "you") + 1 : null;
    const outcome = finishEvent(this.event.id, place);
    const { fault, worsened, wear } = recordWear(this.player.vehicle.id, this.player.vehicle, this.run);
    const notes = [
      !outcome ? "" : outcome.newBossId ? "Босс побеждён. Вас ждут четыре жетона."
        : `Награда ${formatNumber(outcome.rewardRc)} RC. Баланс: ${formatNumber(outcome.after)} RC.`,
      outcome?.cleared && this.event.bossId && !outcome.newBossId && this.event.distanceM === 500
        && !isBossBeaten(loadCareer()!, this.event.bossId) ? "Первый заезд за вами. Теперь выиграйте 1000 м." : "",
      outcome?.newBossId === FINAL_BOSS_ID ? "Ваш W202 вернулся в гараж, со всем, что поставил Фома." : "",
      outcome && !outcome.cleared ? "Чтобы пройти дальше, нужно первое место." : "",
      ...this.breakdownNotes(fault, worsened),
      ...wear.map(wearText),
    ].filter(Boolean).join(" ");
    const title = this.run.engineBlown ? "Двигатель уничтожен" : this.run.runawayStopped && place === null ? "Мотор заглушен"
      : foul ? "Фальстарт" : place === null ? "Время вышло" : place === 1 ? "Победа" : `Место: ${place}`;
    this.hud.showResult(title, ["Пилот", "Время", "Реакция", "На финише"], ranked.map((racer, i) => {
      const result = racer.result!;
      return [
        `${i + 1}. ${racer.name}`,
        result.foul ? "фальстарт" : result.finishS === null ? "не доехал" : formatValue(result.finishS, 3, "с"),
        formatValue(result.reactionS, 3, "с"),
        formatValue(result.trapKph, 1, "км/ч"),
      ];
    }), notes, [
      ...(outcome?.newBossId
        ? [{ label: "Открыть жетоны", run: () => this.scene.start("RewardScene", { bossId: outcome.newBossId }) }]
        : [{ label: "Ещё раз", run: () => this.restart() }]),
      { label: "К карьере", run: () => this.scene.start("MainMenuScene", { leagueId: this.event.leagueId }) },
    ]);
  }

  /** Reports this car's run to the room and shows the standings so far. */
  private finishOnline(foul: boolean): void {
    if (this.resultSent) return;
    this.resultSent = true;
    this.phase = "finished";
    this.paused = false;
    const car = this.player;
    this.wearFromMoneyRace();
    netSession.sendResult({
      finishS: car.finishTimeSeconds, reactionS: car.reactionS, sixtyFootS: car.sixtyFootS,
      hundredS: car.hundredS, trapKph: car.trapKph, foul,
    });
    this.hud.showResult(foul ? "Фальстарт" : "Финиш", ["Пилот"], [], "Отправляем результат…", []);
  }

  /** Money races cost fuel and wear; friendly ones are free. */
  private wearFromMoneyRace(): void {
    if (this.stakeRc === 0 || this.wearRecorded) return;
    this.wearRecorded = true;
    const { fault, worsened } = recordWear(this.player.vehicle.id, this.player.vehicle, this.run);
    this.faultNote = this.breakdownNotes(fault, worsened).filter(Boolean).join(" ");
  }

  private breakdownNotes(fault: FaultId | null, worsened: FaultId[]): string[] {
    return [
      this.run.engineBlown ? "Дизель пошёл в разнос и уничтожил себя. Нужна капиталка." : "",
      this.run.runawayStopped ? "Разнос остановлен, мотор цел. Почините турбину, иначе повторится." : "",
      fault ? `Поломка: ${faultName(fault)}. Загляните в сервис.` : "",
      worsened.length ? `Без ремонта стало хуже: ${worsened.map(faultName).join(", ")}.` : "",
    ];
  }

  private showStandings(): void {
    const room = netSession.view;
    // Until the server has echoed our result, the view is still from before the finish.
    const mine = room?.players.find((player) => player.id === netSession.id);
    if (!room || !mine?.result) return;
    const done = room.phase !== "racing";
    const ranked = rankRacers(room.players);
    const time = (racer: Racer): string => {
      const result: RaceResult | null = racer.result;
      if (!result) return "едет";
      if (result.foul) return "фальстарт";
      return result.finishS === null ? "не доехал" : formatValue(result.finishS, 3, "с");
    };
    const place = ranked.findIndex((racer) => racer.id === mine.id) + 1;
    const title = mine.result.foul ? "Фальстарт" : !done ? "Финиш" : place === 1 && mine.result.finishS !== null
      ? "Победа" : `Место: ${place}`;
    this.hud.showResult(title, ["Пилот", "Время", "Реакция", "На финише"],
      ranked.map((racer) => [
        racer.id === mine.id ? `${racer.name} (вы)` : racer.name,
        time(racer),
        formatValue(racer.result?.reactionS ?? null, 3, "с"),
        formatValue(racer.result?.trapKph ?? null, 1, "км/ч"),
      ]),
      [this.standingsFooter(room, mine.id, done), this.faultNote].filter(Boolean).join(" "),
      [
        { label: "В комнату", run: () => this.scene.start("OnlineScene") },
        // Leaving before the last car is in would forfeit a possible win.
        ...(done || this.stakeRc === 0 ? [{ label: "Покинуть комнату", run: () => this.leaveRoom() }] : []),
      ]);
  }

  private standingsFooter(room: RoomView, id: string, done: boolean): string {
    if (this.stakeRc === 0) return done ? "Дружеский заезд окончен." : "Ждём остальных…";
    if (!done) return `Ставка ${formatNumber(this.stakeRc)} RC. Ждём остальных…`;
    const payout = payoutFor(room, id);
    const net = payout - this.stakeRc;
    const result = net > 0 ? `Вы выиграли ${formatNumber(net)} RC.`
      : net < 0 ? `Вы проиграли ${formatNumber(-net)} RC.` : "Ставка возвращена.";
    return `${result} Баланс: ${formatNumber(loadCareer()?.credits ?? 0)} RC.`;
  }

  private showConnectionLost(): void {
    this.phase = "finished";
    this.hud.showResult("Связь потеряна", [], [], "Комната недоступна.", [
      { label: "К комнатам", run: () => this.scene.start("OnlineScene") },
    ]);
  }

  private leaveRoom(): void {
    setInviteInAddressBar(null);
    void netSession.leave();
    this.scene.start("MainMenuScene");
  }

  /** Sends this car's position and moves the friends' cars toward where they should be by now. */
  private syncOnline(dt: number): void {
    this.snapshotClock += dt;
    if (this.snapshotClock >= SNAPSHOT_INTERVAL_S) {
      this.snapshotClock = 0;
      const { powertrain } = this.player;
      netSession.sendSnapshot({
        distanceM: powertrain.dynamics.distanceM,
        speedMps: powertrain.dynamics.speedMps,
        accelerationG: powertrain.accelerationG,
        slipMps: powertrain.wheelSlipMps,
        shifting: powertrain.shiftRemainingS > 0,
        nitrous: powertrain.nitrousActive,
        rpm: powertrain.engineRpm,
        throttle: this.player.throttle,
      });
    }
    for (const { car, remoteId } of this.rivals) {
      const snapshot = remoteId ? netSession.snapshots.get(remoteId) : undefined;
      if (!snapshot) continue;
      if (performance.now() - snapshot.receivedAt > STALE_SNAPSHOT_MS) {
        const idle = car.powertrain;
        idle.dynamics.speedMps = idle.accelerationG = idle.wheelSlipMps = idle.shiftRemainingS = idle.engineRpm = 0;
        idle.nitrousActive = false;
        car.throttle = 0;
        continue;
      }
      const age = Math.min(MAX_EXTRAPOLATION_S, (performance.now() - snapshot.receivedAt) / 1_000);
      const target = snapshot.distanceM + snapshot.speedMps * age;
      const state = car.powertrain;
      const moved = state.dynamics.distanceM + snapshot.speedMps * dt;
      state.dynamics.distanceM = moved + (target - moved) * Math.min(1, dt * 8);
      state.dynamics.speedMps = snapshot.speedMps;
      state.accelerationG = snapshot.accelerationG;
      state.wheelSlipMps = snapshot.slipMps;
      state.shiftRemainingS = snapshot.shifting ? 0.1 : 0;
      state.nitrousActive = snapshot.nitrous;
      state.engineRpm = snapshot.rpm;
      car.throttle = snapshot.throttle;
    }
  }

  private playSounds(dt: number): void {
    const origin = this.player.powertrain.dynamics.distanceM;
    const play = (car: SimCar, volume: number, pan: number): void => {
      const state = car.powertrain;
      const shifting = state.shiftRemainingS > 0;
      car.sound?.update({
        rpm: car === this.player && this.engineDead ? 0 : state.engineRpm,
        load: shifting ? 0 : car.throttle,
        slipMps: state.wheelSlipMps,
        nitrous: state.nitrousActive,
        limiter: car.throttle > 0.5 && state.engineRpm >= getRevLimitRpm(car.vehicle) * 0.99,
        volume: car === this.player && this.engineDead ? 0 : volume,
        pan,
      }, dt);
    };
    play(this.player, 1, -0.1);
    // Rivals fade with distance and move across the stereo field.
    for (const { car } of this.rivals) {
      const gapM = car.powertrain.dynamics.distanceM - origin;
      play(car, 0.45 / (1 + Math.abs(gapM) / 8), Phaser.Math.Clamp(gapM / 15, -0.9, 0.9));
    }
  }

  private restart(): void {
    this.scene.restart({ eventId: this.event.id, prologue: this.prologue });
  }

  private togglePause(): void {
    if (this.phase === "finished") return;
    this.paused = !this.paused;
    this.releaseAll();
    // A network race keeps running behind its menu, so it keeps its sound.
    setAudioPaused(this.paused && !this.online);
    if (!this.paused) return this.hud.closeDialog();
    const resume = { label: "Продолжить", run: () => this.togglePause() };
    this.hud.showPause(this.online
      // A network race cannot be frozen; the menu only offers a way out.
      ? [resume, {
        label: this.stakeRc > 0 && netSession.view?.phase === "racing" ? "Покинуть (ставка сгорит)" : "Покинуть комнату",
        run: () => this.leaveRoom(),
      }]
      : [resume, { label: "Заново", run: () => this.restart() },
        { label: "К заездам", run: () => this.scene.start(this.prologue ? "StarterScene" : "MainMenuScene") }]);
  }

  private toggleTelemetry(): void {
    this.telemetryVisible = !this.telemetryVisible;
  }

  private showNotice(message: string, seconds = 1.4): void {
    this.noticeSeconds = seconds;
    this.notice = message;
  }

  private statusLine(): string {
    if (this.phase === "finished") return "";
    if (this.runawayLeftS !== null) {
      return `РАЗНОС! Тормоз, выжать сцепление, ${this.player.vehicle.transmission.gearRatios.length}-я передача, `
        + `остановиться и бросить сцепление: ${Math.ceil(this.runawayLeftS)}\u00a0с`;
    }
    if (this.noticeSeconds > 0) return this.notice;
    if (this.phase === "racing") {
      if (this.raceElapsedSeconds < 1.5) return "Старт!";
      const overheated = thermalTorqueFactor(this.player.vehicle.engine, this.player.powertrain.thermal) < 0.995;
      return overheated ? "Перегрев: мотор теряет тягу" : "";
    }
    if (this.warning && this.countdownSeconds > 1.8) return this.warning;
    return this.player.vehicle.transmissionType === "automatic"
      ? "Держите «Старт» и газ"
      : "Выжмите сцепление и дайте газ";
  }

  private render(dt: number): void {
    const { powertrain } = this.player;
    const distance = powertrain.dynamics.distanceM;
    const rivalDistances = this.rivals.map((rival) => rival.car.powertrain.dynamics.distanceM);
    const leader = rivalDistances.length ? Math.max(...rivalDistances) : distance;
    this.hud.update({
      speedKph: powertrain.dynamics.speedMps * 3.6,
      rpm: powertrain.engineRpm,
      revLimitRpm: getRevLimitRpm(this.player.vehicle),
      upshiftRpm: this.player.upshiftRpm,
      gear: this.player.vehicle.transmissionType === "automatic"
        ? `D${powertrain.gearIndex + 1}` : String(powertrain.gearIndex + 1),
      elapsedS: this.player.finishTimeSeconds ?? this.raceElapsedSeconds,
      playerProgress: distance / this.targetDistanceM,
      opponentProgress: rivalDistances.map((metres) => metres / this.targetDistanceM),
      gapM: distance - leader,
      nitrous: this.player.vehicle.nitrous
        ? powertrain.nitrousRemainingS / this.player.vehicle.nitrous.durationS : null,
    });
    this.hud.setStatus(this.statusLine(), this.runawayLeftS !== null);
    this.hud.setLights(this.phase === "countdown" ? (this.countdownSeconds > 2.1 ? 0 : this.countdownSeconds > 1 ? 1 : 2)
      : this.raceElapsedSeconds < 1.5 ? 3 : 0);
    this.hud.setTelemetry(this.telemetryVisible ? this.telemetryLines() : null);
    this.drawWorld(dt, distance);
  }

  private telemetryLines(): string[] {
    const { powertrain, vehicle } = this.player;
    const d = powertrain.dynamics;
    const boost = calculateEnginePoint(vehicle.engine, powertrain.engineRpm).boostBar;
    return [
      `Ускорение     ${formatNumber(powertrain.accelerationG, 2)} g`,
      `Момент        ${formatNumber(powertrain.engineTorqueNm)} Н·м`,
      `Наддув        ${formatNumber(boost, 2)} бар`,
      `Антифриз      ${formatNumber(powertrain.thermal.coolantTemperatureC)} °C`,
      `Масло         ${formatNumber(powertrain.thermal.oilTemperatureC)} °C, ${formatNumber(powertrain.thermal.oilPressureBar, 1)} бар`,
      `Тяга          ${formatNumber(powertrain.wheelForceN)} Н`,
      `Сцепление     ${formatNumber(powertrain.clutchEngagement * 100)} %, ${formatNumber(d.clutchTemperatureC)} °C`,
      `Пробуксовка   ${formatNumber(powertrain.wheelSlipMps * 3.6)} км/ч`,
      `Шины          ${formatNumber(d.frontTireTemperatureC)} / ${formatNumber(d.rearTireTemperatureC)} °C`,
    ];
  }

  /** Side view that follows the player's car; the strip scrolls underneath. */
  private drawWorld(dt: number, distance: number): void {
    const { width, height } = this.scale;
    const topEdge = this.hud.top.offsetHeight + 8;
    const bottomEdge = height - this.hud.bottom.offsetHeight - 12;
    const space = Math.max(150, bottomEdge - topEdge);
    const lanes = Math.max(2, this.rivals.length + 1);
    const laneHeight = Math.min(130, space * (lanes > 2 ? 0.75 : 0.6) / lanes);
    const roadHeight = laneHeight * lanes;
    const roadTop = topEdge + Math.min(space - roadHeight,
      Math.max(space * (lanes > 2 ? 0.2 : 0.34), (space - roadHeight) * 0.62));
    const pxPerM = Math.min(Phaser.Math.Clamp(width * 0.24, 180, 300) / 4.5, laneHeight * 1.5 / 4.5 + 12);
    const originX = width * 0.3;
    const screenX = (metres: number): number => originX + (metres - distance) * pxPerM;
    const g = this.world;
    g.clear();
    this.flames.clear();

    // Location scenery, barrier and asphalt.
    const theme = trackTheme(this.online || this.prologue ? "" : this.event.id);
    drawScenery(g, theme, width, roadTop - 46, distance * pxPerM);
    drawTrack(g, theme, width, height, roadTop, roadHeight, lanes, pxPerM, screenX(0));

    g.fillStyle(0xf2efe8, 0.9).fillRect(screenX(0) - 3, roadTop, 6, roadHeight);
    const finishX = screenX(this.targetDistanceM);
    for (let row = 0; row * 14 < roadHeight - 13; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        g.fillStyle((row + col) % 2 ? 0x0f1012 : 0xf2efe8, 1).fillRect(finishX + col * 14, roadTop + row * 14, 14, 14);
      }
    }
    this.markers.forEach((marker, i) => {
      const x = screenX(i * MARKER_STEP_M);
      marker.setPosition(x, roadTop - 50).setVisible(height > 520 && x > -60 && x < width + 60);
    });

    this.effects.drawMarks(g, screenX, width);

    // Rivals in the far lanes; pinned to the edge (and faded) when out of view.
    this.rivals.forEach((rival, i) => {
      const x = screenX(rival.car.powertrain.dynamics.distanceM);
      const margin = VEHICLE_INFO[rival.car.vehicle.id]!.lengthM * pxPerM * 0.3;
      const offScreen = x < 0 || x > width;
      const shownX = Phaser.Math.Clamp(x, margin, width - margin);
      const groundY = roadTop + laneHeight * (i + 0.75);
      this.drawCar(dt, rival.visual, rival.car, `rival${i}`, shownX, groundY, pxPerM, offScreen ? 0.35 : 1);
      rival.label?.setPosition(shownX, groundY - pxPerM * 1.35);
    });
    this.drawCar(dt, this.playerCar, this.player, "player", originX, roadTop + laneHeight * (lanes - 0.2), pxPerM, 1);
    this.effects.update(dt, screenX, pxPerM);
  }

  private drawCar(dt: number, visual: CarVisual, car: SimCar, trackId: string, x: number, groundY: number,
    pxPerM: number, alpha: number): void {
    const { powertrain, vehicle } = car;
    const { speedMps, distanceM } = powertrain.dynamics;
    const lengthM = VEHICLE_INFO[vehicle.id]!.lengthM;
    const slip = powertrain.wheelSlipMps;
    // A gear has just engaged or disengaged: give the body a jolt.
    const shifting = powertrain.shiftRemainingS > 0;
    if (shifting !== car.wasShifting) visual.kick(shifting ? 0.5 : -0.35);
    car.wasShifting = shifting;
    visual.update(dt, {
      x, groundY, width: lengthM * pxPerM, lengthM, alpha, speedMps,
      drivenSpeedMps: speedMps + slip,
      accelerationG: powertrain.accelerationG,
    });
    if (dt > 0 && !(car === this.player && this.engineDead)) {
      const pop = stepBackfire(car.backfire, car.backfireLevel, {
        rpm: powertrain.engineRpm, redlineRpm: vehicle.engine.geometry.redlineRpm, throttle: car.throttle, shifting,
        limiter: car.launching || powertrain.engineRpm >= getRevLimitRpm(vehicle) * 0.99,
      }, dt);
      if (pop > 0) {
        visual.backfire(pop);
        car.sound?.pop(pop);
      }
    }
    if (car.glow) {
      this.flames.fillStyle(0xe0202f, 0.3 * alpha).fillEllipse(x, groundY, lengthM * pxPerM * 1.05, pxPerM * 0.4);
    }
    if (powertrain.nitrousActive && dt > 0) {
      const tail = x - lengthM * pxPerM * 0.49;
      const height = groundY - pxPerM * 0.36;
      const flame = (length: number, half: number, color: number): void => {
        this.flames.fillStyle(color, 0.85 * alpha).fillTriangle(tail, height - half, tail, height + half, tail - length, height);
      };
      const flicker = 0.75 + Math.random() * 0.5;
      flame(pxPerM * 1.1 * flicker, pxPerM * 0.11, 0x2f7dff);
      flame(pxPerM * 0.55 * flicker, pxPerM * 0.06, 0xd8ecff);
    }
    if (car === this.player && (this.runawayLeftS !== null || this.run.engineBlown)) {
      // Thick pale smoke from the exhaust, the sign of an engine burning oil.
      for (let puff = 0; puff < 7; puff += 1) {
        const back = puff * 0.32 + Math.random() * 0.2;
        this.flames.fillStyle(0xc9ccd1, 0.55 - puff * 0.06).fillCircle(
          x - lengthM * pxPerM * 0.49 - back * pxPerM, groundY - pxPerM * (0.36 + back * 0.35 * Math.random()),
          pxPerM * (0.14 + puff * 0.06));
      }
    }
    if (dt <= 0 || alpha < 1) return;
    for (const wheel of visual.drivenWheels()) {
      const contact = visual.contact(wheel);
      const metres = distanceM + (contact.x - x) / pxPerM;
      this.effects.emit(`${trackId}:${wheel}`, dt, metres, metres - speedMps * dt, contact.y,
        slip, speedMps, car === this.player ? 4.5 : 2.5);
    }
  }

  private isActionDown(action: RaceAction): boolean {
    if (this.heldCodes.has(this.bindings[action]) || this.touchHeld.has(action)) return true;
    // Arrows duplicate the pedals only while the player has not given them another job.
    const arrow = action === "throttle" ? "ArrowUp" : action === "brake" ? "ArrowDown" : null;
    return arrow !== null && this.heldCodes.has(arrow) && !Object.values(this.bindings).includes(arrow);
  }

  private consumeAction(action: RaceAction): boolean {
    const binding = this.bindings[action];
    const pressed = this.pressedCodes.has(binding) || this.touchPressed.has(action);
    this.pressedCodes.delete(binding);
    this.touchPressed.delete(action);
    return pressed;
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (!event.code) return;
    // Stop keys from scrolling the page or clicking a focused HUD button.
    if (["Space", "Tab", "ArrowUp", "ArrowDown", "Enter"].includes(event.code) && this.phase !== "finished" && !this.paused) {
      event.preventDefault();
    }
    if (!this.heldCodes.has(event.code) && !event.repeat) this.pressedCodes.add(event.code);
    this.heldCodes.add(event.code);
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.heldCodes.delete(event.code);
  };

  private releaseAll = (): void => {
    this.heldCodes.clear();
    this.pressedCodes.clear();
    this.touchHeld.clear();
    this.touchPressed.clear();
  };
}
