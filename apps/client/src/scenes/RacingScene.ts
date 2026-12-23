import Phaser from "phaser";
import {
  buildVehicleWithParts,
  calculateEnginePoint,
  calculateEngineRpmAtSpeed,
  calculatePostShiftRpm,
  createVehicleDynamicsRuntimeState,
  stepVehicleDynamics,
  VEHICLE_CATALOG,
} from "@rothmans/shared";
import type { VehicleDynamicsRuntimeState, VehicleSpec } from "@rothmans/shared";
import { addVehicleSprite, preloadVehicleSprites } from "../assets/vehicleSprites";
import { loadEngineECUSettings } from "../state/ecuStorage";
import { loadInstalledPartIds } from "../state/vehicleBuildStorage";
import { getSelectedVehicle } from "../state/selectedVehicle";
import { loadTransmissionTuning } from "../state/transmissionStorage";
import { formatRuNumber, createRothmansButton, drawRothmansBackground, drawRothmansHeader, drawRothmansPanel } from "../ui/theme";
import {
  loadControlBindings,
  type ControlBindings,
  type RaceAction,
} from "../state/controlBindings";
import {
  loadCareerEconomy,
  recordRaceResult,
  type RaceOutcome,
} from "../state/careerEconomyStorage";

type RacePhase = "countdown" | "racing" | "finished";

interface SimCar {
  vehicle: VehicleSpec;
  dynamics: VehicleDynamicsRuntimeState;
  engineRpm: number;
  gearIndex: number;
  shiftCutSeconds: number;
  finished: boolean;
  finishTimeSeconds: number | null;
  lastWheelSpinRisk: number;
  lastAccelerationG: number;
  lastDriveForceN: number;
}

interface RaceSceneData {
  distanceM?: number;
}

const AMBIENT_TEMPERATURE_C = 20;
const ROAD_SURFACE = "prepared-drag-strip" as const;
const MAX_ENGINE_RPM_RATE = 5_500;
// Game-calibrated launch torque assistance fades out as the car gathers speed.
const LAUNCH_TORQUE_ASSIST_MAX = 0.35;
const LAUNCH_TORQUE_ASSIST_FADE_KPH = 30;

function cloneVehicle(vehicle: VehicleSpec): VehicleSpec {
  return JSON.parse(JSON.stringify(vehicle)) as VehicleSpec;
}

function makePlayerVehicle(): VehicleSpec {
  const base = getSelectedVehicle();
  const built = buildVehicleWithParts(base, loadInstalledPartIds()).vehicle;
  built.engine.ecu = loadEngineECUSettings(built.engine);
  const transmission = loadTransmissionTuning(built);
  built.transmission.gearRatios = [...transmission.gearRatios];
  built.transmission.finalDriveRatio = transmission.finalDriveRatio;
  built.transmission.clutchTorqueCapacityNm = transmission.clutchTorqueCapacityNm;
  return built;
}

function performanceIndex(vehicle: VehicleSpec): number {
  const point = calculateEnginePoint(
    vehicle.engine,
    vehicle.engine.peakVolumetricEfficiencyRpm,
  );
  const mass = vehicle.chassis.curbMassKg + vehicle.chassis.driverMassKg + vehicle.chassis.fuelMassKg;
  return point.powerHp / Math.max(0.5, mass / 1_000);
}

function chooseOpponent(player: VehicleSpec): VehicleSpec {
  const candidates = VEHICLE_CATALOG
    .filter((vehicle) => vehicle.id !== player.id)
    .map((vehicle) => ({ vehicle, difference: Math.abs(performanceIndex(vehicle) - performanceIndex(player)) }))
    .sort((a, b) => a.difference - b.difference);
  return cloneVehicle(candidates[0]?.vehicle ?? VEHICLE_CATALOG[0]!);
}

function makeSimCar(vehicle: VehicleSpec): SimCar {
  return {
    vehicle,
    dynamics: createVehicleDynamicsRuntimeState(vehicle, AMBIENT_TEMPERATURE_C),
    engineRpm: vehicle.engine.geometry.idleRpm,
    gearIndex: 0,
    shiftCutSeconds: 0,
    finished: false,
    finishTimeSeconds: null,
    lastWheelSpinRisk: 0,
    lastAccelerationG: 0,
    lastDriveForceN: 0,
  };
}

export class RacingScene extends Phaser.Scene {
  private targetDistanceM = 500;
  private phase: RacePhase = "countdown";
  private countdownSeconds = 3.2;
  private raceElapsedSeconds = 0;
  private greenElapsedSeconds = 0;
  private player!: SimCar;
  private opponent!: SimCar;
  private playerClutchEngagement = 1;
  private bindings: ControlBindings = loadControlBindings();
  private heldCodes = new Set<string>();
  private pressedCodes = new Set<string>();
  private touchHeld = new Set<RaceAction>();
  private touchPressed = new Set<RaceAction>();
  private paused = false;
  private telemetryVisible = false;
  private resultMessage = "";
  private resultEconomyLine = "";
  private noticeSeconds = 0;
  private trackGraphics!: Phaser.GameObjects.Graphics;
  private lightGraphics!: Phaser.GameObjects.Graphics;
  private playerSprite?: Phaser.GameObjects.Image;
  private opponentSprite?: Phaser.GameObjects.Image;
  private playerSpeedText!: Phaser.GameObjects.Text;
  private opponentSpeedText!: Phaser.GameObjects.Text;
  private rpmText!: Phaser.GameObjects.Text;
  private gearText!: Phaser.GameObjects.Text;
  private distanceText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;
  private telemetryText?: Phaser.GameObjects.Text;
  private resultObjects: Phaser.GameObjects.GameObject[] = [];
  private pauseObjects: Phaser.GameObjects.GameObject[] = [];
  private finishLineX = 0;
  private startLineX = 0;
  private playerLaneY = 0;
  private opponentLaneY = 0;
  private laneStartY = 0;
  private laneEndY = 0;

  constructor() {
    super("RacingScene");
  }

  init(data: RaceSceneData): void {
    this.targetDistanceM = data.distanceM === 1_000 ? 1_000 : 500;
  }

  preload(): void {
    preloadVehicleSprites(this);
  }

  create(): void {
    this.player = makeSimCar(makePlayerVehicle());
    this.opponent = makeSimCar(chooseOpponent(this.player.vehicle));
    this.playerClutchEngagement = 1;
    this.bindings = loadControlBindings();
    this.phase = "countdown";
    this.countdownSeconds = 3.2;
    this.raceElapsedSeconds = 0;
    this.greenElapsedSeconds = 0;
    this.paused = false;
    this.telemetryVisible = false;
    this.heldCodes.clear();
    this.pressedCodes.clear();
    this.touchHeld.clear();
    this.touchPressed.clear();

    drawRothmansBackground(this);
    drawRothmansHeader(this, "ДРЭГ-РЕЙСИНГ", this.scale.width, this.scale.height, `${formatRuNumber(this.targetDistanceM)} М`);
    this.trackGraphics = this.add.graphics();
    this.lightGraphics = this.add.graphics();
    this.createHud();
    this.createCarSprites();
    this.createTouchControls();
    this.drawTrack();
    this.updateCarPositions();
    this.updateHud();

    window.addEventListener("keydown", this.handleKeyDown, true);
    window.addEventListener("keyup", this.handleKeyUp, true);
    window.addEventListener("blur", this.handleBlur);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener("keydown", this.handleKeyDown, true);
      window.removeEventListener("keyup", this.handleKeyUp, true);
      window.removeEventListener("blur", this.handleBlur);
      this.scale.off(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    });
  }

  override update(_time: number, deltaMs: number): void {
    const dt = Math.min(0.05, Math.max(0, deltaMs / 1_000));
    if (this.consumeAction("pause")) this.togglePause();
    if (this.paused) {
      this.pressedCodes.clear();
      this.touchPressed.clear();
      return;
    }

    if (this.consumeAction("restart")) {
      this.scene.restart({ distanceM: this.targetDistanceM });
      return;
    }
    if (this.consumeAction("telemetry")) {
      this.telemetryVisible = !this.telemetryVisible;
      this.renderTelemetry();
    }
    if (dt <= 0 || this.phase === "finished") {
      this.pressedCodes.clear();
      this.touchPressed.clear();
      return;
    }

    this.updateAutomaticGearbox(this.opponent);
    if (this.player.vehicle.transmissionType === "automatic") {
      this.updateAutomaticGearbox(this.player);
    } else {
      this.handleManualShifting();
    }

    const playerThrottle = this.isActionDown("throttle") ? 1 : 0;
    const playerBrake = this.isActionDown("brake") || this.isActionDown("launchHold") ? 1 : 0;
    const clutchTarget = this.player.vehicle.transmissionType === "automatic" || !this.isActionDown("clutch") ? 1 : 0;
    // Pressing the pedal disengages quickly; releasing it engages the clutch progressively.
    const clutchRate = clutchTarget < this.playerClutchEngagement ? 8 : 1.25;
    this.playerClutchEngagement += Phaser.Math.Clamp(
      clutchTarget - this.playerClutchEngagement,
      -clutchRate * dt,
      clutchRate * dt,
    );
    const playerClutch = this.playerClutchEngagement;

    let aiThrottle = 0;
    let aiBrake = 1;
    let aiClutch = 0;
    if (this.phase === "countdown") {
      aiThrottle = 0.62;
    } else if (this.greenElapsedSeconds >= 0.28) {
      aiThrottle = 1;
      aiBrake = 0;
      aiClutch = Math.min(1, (this.greenElapsedSeconds - 0.28) / 0.72);
    } else {
      aiThrottle = 0.72;
    }

    this.advanceCar(this.player, playerThrottle, playerBrake, playerClutch, dt);
    this.advanceCar(this.opponent, aiThrottle, aiBrake, aiClutch, dt);

    if (this.phase === "countdown") {
      this.countdownSeconds -= dt;
      if (this.player.dynamics.distanceM > 0.5) {
        this.finishRace("ФАЛЬСТАРТ — ЗАЕЗД ПРОИГРАН");
      } else if (this.countdownSeconds <= 0) {
        this.phase = "racing";
        this.greenElapsedSeconds = 0;
        this.statusText.setText("ЗЕЛЁНЫЙ — СТАРТ!");
      } else {
        this.statusText.setText(`СТАРТ ЧЕРЕЗ ${Math.max(1, Math.ceil(this.countdownSeconds))}`);
      }
    } else if (this.phase === "racing") {
      this.raceElapsedSeconds += dt;
      this.greenElapsedSeconds += dt;
      this.checkFinish(this.player);
      this.checkFinish(this.opponent);
      if (this.player.finished && this.opponent.finished) this.resolveRace();
      else if (this.raceElapsedSeconds > 35) this.finishRace("ЛИМИТ ВРЕМЕНИ ЗАЕЗДА ИСЧЕРПАН");
    }

    if (this.noticeSeconds > 0) {
      this.noticeSeconds = Math.max(0, this.noticeSeconds - dt);
      if (this.noticeSeconds === 0) this.restoreStatusAfterNotice();
    }

    this.updateCarPositions();
    this.updateHud();
    this.renderTelemetry();
    this.drawLights();
    this.pressedCodes.clear();
    this.touchPressed.clear();
  }

  private advanceCar(car: SimCar, throttle: number, brake: number, clutchEngagement: number, dt: number): void {
    if (car.finished) return;
    const vehicle = car.vehicle;
    const idleRpm = vehicle.engine.geometry.idleRpm;
    const revLimit = Math.min(vehicle.engine.geometry.redlineRpm, vehicle.engine.ecu.revLimiterRpm);
    const currentSpeedKph = car.dynamics.speedMps * 3.6;
    const safeGear = Math.max(0, Math.min(car.gearIndex, vehicle.transmission.gearRatios.length - 1));

    const freeRevRpm = idleRpm + throttle * (revLimit - idleRpm) * 0.82;
    const coupledRpm = Math.max(
      idleRpm * 0.92,
      calculateEngineRpmAtSpeed(vehicle, safeGear, currentSpeedKph),
    );
    const effectiveClutchEngagement = car.shiftCutSeconds > 0 ? 0 : clutchEngagement;
    // Model a progressive bite point: engine speed is not pulled down linearly
    // as soon as the pedal starts coming up.
    const rpmCoupling = effectiveClutchEngagement * effectiveClutchEngagement
      * (3 - 2 * effectiveClutchEngagement);
    const rpmTarget = Phaser.Math.Linear(freeRevRpm, coupledRpm, rpmCoupling);
    const rpmRate = throttle > 0 ? MAX_ENGINE_RPM_RATE : 2_200;
    car.engineRpm += Phaser.Math.Clamp(rpmTarget - car.engineRpm, -rpmRate * dt, rpmRate * dt);
    car.engineRpm = Phaser.Math.Clamp(car.engineRpm, idleRpm * 0.65, revLimit);

    const enginePoint = calculateEnginePoint(vehicle.engine, car.engineRpm);
    const effectiveThrottle = car.shiftCutSeconds > 0 ? 0 : throttle;
    const speedKph = car.dynamics.speedMps * 3.6;
    const launchAssistFade = 1 - Phaser.Math.Clamp(speedKph / LAUNCH_TORQUE_ASSIST_FADE_KPH, 0, 1);
    const launchTorqueMultiplier = 1 + LAUNCH_TORQUE_ASSIST_MAX * launchAssistFade;
    const effectiveEngineTorqueNm = enginePoint.torqueNm * launchTorqueMultiplier;
    const step = stepVehicleDynamics(vehicle, car.dynamics, {
      engineRpm: car.engineRpm,
      engineTorqueNm: effectiveEngineTorqueNm,
      gearIndex: safeGear,
      clutchEngagement: car.shiftCutSeconds > 0 ? 0 : clutchEngagement,
      throttle: effectiveThrottle,
      brakePedal: brake,
      roadSurface: ROAD_SURFACE,
      ambientTemperatureC: AMBIENT_TEMPERATURE_C,
      dtSeconds: dt,
    });
    car.dynamics = step.state;
    car.lastWheelSpinRisk = step.forces.wheelSpinRisk;
    car.lastAccelerationG = step.forces.accelerationG;
    car.lastDriveForceN = step.forces.appliedDriveForceN;
    car.shiftCutSeconds = Math.max(0, car.shiftCutSeconds - dt);
  }

  private handleManualShifting(): void {
    if (this.consumeAction("gearUp")) this.tryManualShift(1);
    if (this.consumeAction("gearDown")) this.tryManualShift(-1);
  }

  private tryManualShift(direction: 1 | -1): void {
    if (!this.isActionDown("clutch")) {
      this.showNotice("ВЫЖМИ СЦЕПЛЕНИЕ ДЛЯ ПЕРЕКЛЮЧЕНИЯ");
      return;
    }
    const next = this.player.gearIndex + direction;
    if (next < 0 || next >= this.player.vehicle.transmission.gearRatios.length) return;
    this.shiftGear(this.player, next);
  }

  private updateAutomaticGearbox(car: SimCar): void {
    const ratios = car.vehicle.transmission.gearRatios;
    const topGear = ratios.length - 1;
    const limit = Math.min(car.vehicle.engine.geometry.redlineRpm, car.vehicle.engine.ecu.revLimiterRpm);
    const speedKph = car.dynamics.speedMps * 3.6;
    if (car.gearIndex < topGear && car.engineRpm >= limit * 0.86) {
      this.shiftGear(car, car.gearIndex + 1);
      return;
    }
    if (car.gearIndex > 0 && car.engineRpm < limit * 0.34 && speedKph > 16) {
      const nextRpm = calculateEngineRpmAtSpeed(car.vehicle, car.gearIndex - 1, speedKph);
      if (nextRpm < limit * 0.88) this.shiftGear(car, car.gearIndex - 1);
    }
  }

  private shiftGear(car: SimCar, nextGearIndex: number): void {
    const previousGear = car.gearIndex;
    if (nextGearIndex === previousGear) return;
    const limit = Math.min(car.vehicle.engine.geometry.redlineRpm, car.vehicle.engine.ecu.revLimiterRpm);
    const nextRpm = calculatePostShiftRpm(car.vehicle, previousGear, nextGearIndex, car.engineRpm);
    if (nextRpm > limit * 1.02) {
      if (car === this.player) this.showNotice("ПОНИЖЕНИЕ ПЕРЕДАЧИ ЗАВЫСИТ ОБОРОТЫ");
      return;
    }
    car.gearIndex = nextGearIndex;
    car.engineRpm = Math.max(car.vehicle.engine.geometry.idleRpm, nextRpm);
    car.shiftCutSeconds = car.vehicle.transmissionType === "automatic" ? 0.10 : 0.14;
  }

  private checkFinish(car: SimCar): void {
    if (car.finished || car.dynamics.distanceM < this.targetDistanceM) return;
    car.finished = true;
    car.finishTimeSeconds = this.raceElapsedSeconds;
  }

  private resolveRace(): void {
    const playerTime = this.player.finishTimeSeconds ?? Number.POSITIVE_INFINITY;
    const aiTime = this.opponent.finishTimeSeconds ?? Number.POSITIVE_INFINITY;
    if (Math.abs(playerTime - aiTime) < 0.001) {
      this.finishRace(`НИЧЬЯ · ${playerTime.toFixed(3)} С`, "draw");
    } else if (playerTime < aiTime) {
      this.finishRace(`ПОБЕДА · ${playerTime.toFixed(3)} С`, "win");
    } else {
      this.finishRace(`ПОРАЖЕНИЕ · ${playerTime.toFixed(3)} С`, "loss");
    }
  }

  private finishRace(message: string, outcome?: RaceOutcome): void {
    if (this.phase === "finished") return;
    this.phase = "finished";
    this.resultMessage = message;

    const settlement = outcome
      ? recordRaceResult(this.targetDistanceM, outcome)
      : null;
    const economy = settlement?.state ?? loadCareerEconomy();
    this.resultEconomyLine = settlement
      ? `НАГРАДА +${formatRuNumber(settlement.rewardCredits)} КРЕД.   ·   БАЛАНС ${formatRuNumber(economy.credits)}`
      : `БАЛАНС ${formatRuNumber(economy.credits)} КРЕД.   ·   НАГРАДА НЕ НАЧИСЛЕНА`;

    this.statusText.setText(message);
    this.showResultOverlay();
  }

  private createHud(): void {
    const { width } = this.scale;
    drawRothmansPanel(this, 12, 92, width - 24, 76, 0xe32636);
    this.playerSpeedText = this.add.text(28, 102, "0 км/ч", {
      fontFamily: "Arial, Helvetica, sans-serif", fontSize: width < 620 ? "18px" : "23px",
      fontStyle: "bold", color: "#f3f0e7",
    });
    this.opponentSpeedText = this.add.text(width - 28, 102, "СОПЕРНИК  0 км/ч", {
      fontFamily: "Arial, Helvetica, sans-serif", fontSize: width < 620 ? "11px" : "14px",
      color: "#c4cbd0",
    }).setOrigin(1, 0);
    this.rpmText = this.add.text(28, 137, "0 RPM", {
      fontFamily: "monospace", fontSize: width < 620 ? "10px" : "12px", color: "#d6b879",
    });
    this.gearText = this.add.text(width / 2, 136, "1", {
      fontFamily: "Arial, Helvetica, sans-serif", fontSize: "19px", fontStyle: "bold",
      color: "#ff3949", align: "center",
    }).setOrigin(0.5);
    this.distanceText = this.add.text(width / 2, 103, `0 / ${formatRuNumber(this.targetDistanceM)} м`, {
      fontFamily: "monospace", fontSize: width < 620 ? "11px" : "13px",
      color: "#f3f0e7", align: "center",
    }).setOrigin(0.5, 0);
    this.timerText = this.add.text(width - 28, 139, "0.000 с", {
      fontFamily: "monospace", fontSize: width < 620 ? "10px" : "12px",
      color: "#d6b879",
    }).setOrigin(1, 0);
    this.statusText = this.add.text(width / 2, 184, "ПРИГОТОВЬСЯ К СТАРТУ", {
      fontFamily: "Arial, Helvetica, sans-serif", fontSize: width < 620 ? "11px" : "14px",
      fontStyle: "bold", color: "#ff3949", align: "center",
    }).setOrigin(0.5);
  }

  private createCarSprites(): void {
    const width = this.scale.width;
    this.playerSprite = addVehicleSprite(this, this.player.vehicle.id, 0, 0,
      Math.min(210, width * 0.30), 92) ?? undefined;
    this.opponentSprite = addVehicleSprite(this, this.opponent.vehicle.id, 0, 0,
      Math.min(210, width * 0.30), 92) ?? undefined;
    this.playerSprite?.setDepth(5);
    this.opponentSprite?.setDepth(5);
  }

  private createTouchControls(): void {
    const { width, height } = this.scale;
    if (width >= 760) return;
    const controls: Array<{ action: RaceAction; label: string; x: number; width: number }> = [
      { action: "brake", label: "ТОРМ", x: 0.09, width: 0.15 },
      { action: "clutch", label: "СЦЕП", x: 0.27, width: 0.15 },
      { action: "gearDown", label: "Q −", x: 0.45, width: 0.13 },
      { action: "gearUp", label: "E +", x: 0.60, width: 0.13 },
      { action: "launchHold", label: "СТАРТ", x: 0.76, width: 0.17 },
    ];
    const buttonY = height - 48;
    controls.forEach(({ action, label, x, width: ratio }) => {
      const buttonW = Math.max(44, width * ratio);
      const hit = this.add.rectangle(width * x, buttonY, buttonW, 48, 0x262626, 0.94)
        .setStrokeStyle(1, 0x777777, 0.9)
        .setInteractive({ useHandCursor: false });
      this.add.text(hit.x, hit.y, label, {
        fontFamily: "Arial, Helvetica, sans-serif", fontSize: "10px", fontStyle: "bold",
        color: "#f3f0e7", align: "center",
      }).setOrigin(0.5);
      hit.on("pointerdown", () => {
        this.touchHeld.add(action);
        this.touchPressed.add(action);
      });
      const release = (): void => { this.touchHeld.delete(action); };
      hit.on("pointerup", release);
      hit.on("pointerupoutside", release);
      hit.on("pointerout", release);
    });

    const throttleW = Math.max(58, width * 0.18);
    const throttle = this.add.rectangle(width - throttleW / 2 - 8, height - 48, throttleW, 48, 0xe32636, 0.96)
      .setStrokeStyle(1, 0xff5260, 1).setInteractive({ useHandCursor: false });
    this.add.text(throttle.x, throttle.y, "ГАЗ", {
      fontFamily: "Arial, Helvetica, sans-serif", fontSize: "11px", fontStyle: "bold", color: "#ffffff",
    }).setOrigin(0.5);
    throttle.on("pointerdown", () => {
      this.touchHeld.add("throttle");
      this.touchPressed.add("throttle");
    });
    const releaseThrottle = (): void => { this.touchHeld.delete("throttle"); };
    throttle.on("pointerup", releaseThrottle);
    throttle.on("pointerupoutside", releaseThrottle);
    throttle.on("pointerout", releaseThrottle);
  }

  private drawTrack(): void {
    const { width, height } = this.scale;
    this.startLineX = Math.max(58, width * 0.13);
    this.finishLineX = width - Math.max(44, width * 0.09);
    this.playerLaneY = height * (width < 760 ? 0.48 : 0.56);
    this.opponentLaneY = height * (width < 760 ? 0.66 : 0.76);
    this.laneStartY = this.playerLaneY - 52;
    this.laneEndY = this.opponentLaneY + 52;

    this.trackGraphics.clear();
    this.trackGraphics.fillStyle(0x111111, 0.96).fillRect(0, this.laneStartY, width, this.laneEndY - this.laneStartY);
    this.trackGraphics.fillStyle(0x2d2d2d, 0.85).fillRect(0, this.laneStartY, width, 2);
    this.trackGraphics.fillStyle(0x2d2d2d, 0.85).fillRect(0, this.laneEndY - 2, width, 2);
    this.trackGraphics.lineStyle(1, 0x777777, 0.58);
    this.trackGraphics.lineBetween(0, (this.playerLaneY + this.opponentLaneY) / 2, width,
      (this.playerLaneY + this.opponentLaneY) / 2);
    for (let x = 0; x < width; x += 42) {
      this.trackGraphics.fillStyle(0xc4c4c4, 0.32).fillRect(x, this.playerLaneY + 28, 20, 2);
      this.trackGraphics.fillStyle(0xc4c4c4, 0.32).fillRect(x, this.opponentLaneY + 28, 20, 2);
    }
    this.trackGraphics.fillStyle(0xe32636, 0.95).fillRect(this.startLineX, this.laneStartY, 3, this.laneEndY - this.laneStartY);
    this.trackGraphics.fillStyle(0xf3f0e7, 0.96).fillRect(this.finishLineX, this.laneStartY, 5, this.laneEndY - this.laneStartY);
    this.trackGraphics.fillStyle(0xe32636, 0.35).fillRect(this.finishLineX + 6, this.laneStartY, 2, this.laneEndY - this.laneStartY);
    this.drawLights();
  }

  private drawLights(): void {
    if (!this.lightGraphics) return;
    const x = this.startLineX - 22;
    const y = this.laneStartY + 8;
    this.lightGraphics.clear();
    this.lightGraphics.fillStyle(0x141414, 0.98).fillRoundedRect(x - 8, y, 16, 68, 5);
    const lights = this.phase === "racing" || this.phase === "finished"
      ? [0x343434, 0x343434, 0x2ee58a]
      : this.countdownSeconds < 2.2
        ? [0xe32636, 0xe32636, 0x343434]
        : [0xe32636, 0x343434, 0x343434];
    lights.forEach((color, index) => {
      this.lightGraphics.fillStyle(color, 1).fillCircle(x, y + 13 + index * 21, 5);
    });
  }

  private updateCarPositions(): void {
    const trackWidth = Math.max(1, this.finishLineX - this.startLineX);
    const playerProgress = Phaser.Math.Clamp(this.player.dynamics.distanceM / this.targetDistanceM, 0, 1);
    const aiProgress = Phaser.Math.Clamp(this.opponent.dynamics.distanceM / this.targetDistanceM, 0, 1);
    const playerX = this.startLineX + playerProgress * trackWidth;
    const aiX = this.startLineX + aiProgress * trackWidth;
    this.playerSprite?.setPosition(playerX, this.playerLaneY - 12);
    this.opponentSprite?.setPosition(aiX, this.opponentLaneY - 12);
    if (this.playerSprite) this.playerSprite.setAlpha(this.player.finished ? 0.72 : 1);
    if (this.opponentSprite) this.opponentSprite.setAlpha(this.opponent.finished ? 0.72 : 1);
  }

  private updateHud(): void {
    if (!this.player) return;
    const speed = this.player.dynamics.speedMps * 3.6;
    const opponentSpeed = this.opponent.dynamics.speedMps * 3.6;
    this.playerSpeedText.setText(`${formatRuNumber(speed)} км/ч`);
    this.opponentSpeedText.setText(`${this.opponent.vehicle.displayName}  ·  ${formatRuNumber(opponentSpeed)} км/ч`);
    this.rpmText.setText(`${formatRuNumber(this.player.engineRpm)} RPM`);
    const auto = this.player.vehicle.transmissionType === "automatic";
    this.gearText.setText(auto ? `D${this.player.gearIndex + 1}` : String(this.player.gearIndex + 1));
    this.distanceText.setText(`${formatRuNumber(this.player.dynamics.distanceM)} / ${formatRuNumber(this.targetDistanceM)} м`);
    this.timerText.setText(`${this.raceElapsedSeconds.toFixed(3)} с`);
  }

  private renderTelemetry(): void {
    if (!this.telemetryText || !this.player) {
      if (this.telemetryVisible && this.player) {
        this.telemetryText = this.add.text(18, this.scale.height - 92, "", {
          fontFamily: "monospace", fontSize: this.scale.width < 620 ? "9px" : "11px",
          color: "#d6b879", backgroundColor: "#101010dd", padding: { x: 8, y: 6 },
          lineSpacing: 3,
        }).setScrollFactor(0).setDepth(20);
      }
    }
    if (!this.telemetryVisible) {
      this.telemetryText?.destroy();
      this.telemetryText = undefined;
      return;
    }
    const dynamics = this.player.dynamics;
    this.telemetryText?.setText(
      `ТЯГА ${formatRuNumber(this.player.engineRpm)} RPM  ·  СЦЕПЛЕНИЕ ${formatRuNumber(dynamics.clutchTemperatureC, 1)} °C\n`
      + `ТЕМПЕРАТУРА ШИН П: ${formatRuNumber(dynamics.frontTireTemperatureC, 1)} °C  З: ${formatRuNumber(dynamics.rearTireTemperatureC, 1)} °C\n`
      + `РИСК ПРОБУКСОВКИ: ${formatRuNumber(this.player.lastWheelSpinRisk * 100, 0)} %  ·  УСКОРЕНИЕ: ${formatRuNumber(this.player.lastAccelerationG, 2)} G\\n`
      + `ТЯГОВОЕ УСИЛИЕ: ${formatRuNumber(this.player.lastDriveForceN)} Н`,
    );
  }

  private restoreStatusAfterNotice(): void {
    if (this.phase === "finished") return;
    this.statusText.setText(this.phase === "countdown" ? "ПРИГОТОВЬСЯ К СТАРТУ" : "ЗАЕЗД ИДЁТ");
  }

  private showNotice(message: string): void {
    this.noticeSeconds = 1.2;
    this.statusText.setText(message);
  }

  private showResultOverlay(): void {
    this.resultObjects.forEach((object) => object.destroy());
    this.resultObjects = [];
    const { width, height } = this.scale;
    const panelW = Math.min(470, width - 32);
    const panelH = 220;
    const x = (width - panelW) / 2;
    const y = (height - panelH) / 2;
    const panel = this.add.graphics().setDepth(40);
    panel.fillStyle(0x050505, 0.88).fillRect(0, 0, width, height);
    panel.fillStyle(0x1b1b1b, 1).fillRoundedRect(x, y, panelW, panelH, 8);
    panel.lineStyle(1, 0xe32636, 1).strokeRoundedRect(x, y, panelW, panelH, 8);
    const title = this.add.text(width / 2, y + 34, this.resultMessage, {
      fontFamily: "Arial, Helvetica, sans-serif", fontSize: width < 620 ? "15px" : "19px",
      fontStyle: "bold", color: "#f3f0e7", align: "center",
      wordWrap: { width: panelW - 30 },
    }).setOrigin(0.5).setDepth(41);
    const playerTime = this.player.finishTimeSeconds === null ? "—" : `${this.player.finishTimeSeconds.toFixed(3)} с`;
    const aiTime = this.opponent.finishTimeSeconds === null ? "—" : `${this.opponent.finishTimeSeconds.toFixed(3)} с`;
    const summary = this.add.text(width / 2, y + 78,
      `ТЫ: ${playerTime}     СОПЕРНИК: ${aiTime}`,
      { fontFamily: "monospace", fontSize: "12px", color: "#d6b879" }).setOrigin(0.5).setDepth(41);
    const economyLine = this.add.text(width / 2, y + 112, this.resultEconomyLine, {
      fontFamily: "monospace", fontSize: width < 620 ? "8px" : "10px",
      color: "#c4cbd0", align: "center",
      wordWrap: { width: panelW - 24 },
    }).setOrigin(0.5).setDepth(41);
    const retry = createRothmansButton(this, {
      x: width / 2 - 154, y: y + 163, width: 142, height: 36,
      label: "ПОВТОРИТЬ", primary: true, baseFontSize: 13,
      onClick: () => this.scene.restart({ distanceM: this.targetDistanceM }),
    }).setDepth(42);
    const garage = createRothmansButton(this, {
      x: width / 2 + 12, y: y + 163, width: 142, height: 36,
      label: "В ГАРАЖ", primary: false, baseFontSize: 13,
      onClick: () => this.scene.start("GarageScene"),
    }).setDepth(42);
    this.resultObjects.push(panel, title, summary, economyLine, retry, garage);
  }

  private togglePause(): void {
    this.paused = !this.paused;
    this.pauseObjects.forEach((object) => object.destroy());
    this.pauseObjects = [];
    if (!this.paused) return;
    const { width, height } = this.scale;
    const panel = this.add.graphics().setDepth(50);
    panel.fillStyle(0x050505, 0.72).fillRect(0, 0, width, height);
    panel.fillStyle(0x1b1b1b, 1).fillRoundedRect(width / 2 - 150, height / 2 - 66, 300, 132, 8);
    panel.lineStyle(1, 0xe32636, 1).strokeRoundedRect(width / 2 - 150, height / 2 - 66, 300, 132, 8);
    const label = this.add.text(width / 2, height / 2 - 18, "ПАУЗА", {
      fontFamily: "Arial, Helvetica, sans-serif", fontSize: "22px", fontStyle: "bold",
      color: "#f3f0e7",
    }).setOrigin(0.5).setDepth(51);
    const hint = this.add.text(width / 2, height / 2 + 24, "НАЖМИ ESC, ЧТОБЫ ПРОДОЛЖИТЬ", {
      fontFamily: "Arial, Helvetica, sans-serif", fontSize: "10px", color: "#d6b879",
    }).setOrigin(0.5).setDepth(51);
    this.pauseObjects.push(panel, label, hint);
  }

  private isActionDown(action: RaceAction): boolean {
    const binding = this.bindings[action];
    if (this.heldCodes.has(binding) || this.touchHeld.has(action)) return true;
    if (action === "throttle" && this.heldCodes.has("ArrowUp")) return true;
    if (action === "brake" && this.heldCodes.has("ArrowDown")) return true;
    return false;
  }

  private consumeAction(action: RaceAction): boolean {
    const binding = this.bindings[action];
    const keyboardPressed = this.pressedCodes.has(binding);
    const touchPressed = this.touchPressed.has(action);
    if (keyboardPressed) this.pressedCodes.delete(binding);
    if (touchPressed) this.touchPressed.delete(action);
    return keyboardPressed || touchPressed;
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (!event.code) return;
    if (["Space", "Tab", "ArrowUp", "ArrowDown"].includes(event.code)) event.preventDefault();
    if (!this.heldCodes.has(event.code) && !event.repeat) this.pressedCodes.add(event.code);
    this.heldCodes.add(event.code);
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.heldCodes.delete(event.code);
  };

  private handleBlur = (): void => {
    this.heldCodes.clear();
    this.pressedCodes.clear();
    this.touchHeld.clear();
    this.touchPressed.clear();
  };

  private handleResize(): void {
    this.trackGraphics.clear();
    this.lightGraphics.clear();
    this.drawTrack();
    this.updateCarPositions();
    if (this.telemetryText) this.telemetryText.setPosition(18, this.scale.height - 92);
  }
}
