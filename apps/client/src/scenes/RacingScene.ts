import Phaser from "phaser";
import {
  buildVehicleWithParts,
  calculateEnginePoint,
  createPowertrainState,
  recommendedUpshiftRpm,
  requestShift,
  stepPowertrain,
  updateAutomaticShifting,
  VEHICLE_CATALOG,
} from "@rothmans/shared";
import type { PowertrainControls, PowertrainState, VehicleSpec } from "@rothmans/shared";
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
  powertrain: PowertrainState;
  upshiftRpm: number;
  finished: boolean;
  finishTimeSeconds: number | null;
}

interface RaceSceneData {
  distanceM?: number;
}

const AMBIENT_TEMPERATURE_C = 20;
const ROAD_SURFACE = "prepared-drag-strip" as const;
const RACE_TIME_LIMIT_S = 60;
const FALSE_START_DISTANCE_M = 0.5;
const AI_REACTION_S = 0.28;
const AI_CLUTCH_RELEASE_S = 0.5;
/** Pedal travel per second for the on/off clutch key. */
const CLUTCH_PRESS_RATE = 8;
const CLUTCH_LAUNCH_RELEASE_RATE = 2;
const CLUTCH_SHIFT_RELEASE_RATE = 6;
const TELEMETRY_DEPTH = 20;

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
    powertrain: createPowertrainState(vehicle, AMBIENT_TEMPERATURE_C),
    upshiftRpm: recommendedUpshiftRpm(vehicle),
    finished: false,
    finishTimeSeconds: null,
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
  private touchControlsVisible = false;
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
    this.noticeSeconds = 0;
    this.telemetryText = undefined;
    this.resultObjects = [];
    this.pauseObjects = [];
    // One mouse pointer plus four fingers: gas and clutch must work together.
    this.input.addPointer(3);
    this.buildLayout();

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

    const automatic = this.player.vehicle.transmissionType === "automatic";
    if (automatic) updateAutomaticShifting(this.player.vehicle, this.player.powertrain, this.player.upshiftRpm);
    else this.handleManualShifting();
    updateAutomaticShifting(this.opponent.vehicle, this.opponent.powertrain, this.opponent.upshiftRpm);

    const clutchTarget = this.isActionDown("clutch") ? 0 : 1;
    const releaseRate = this.player.powertrain.dynamics.speedMps < 4
      ? CLUTCH_LAUNCH_RELEASE_RATE
      : CLUTCH_SHIFT_RELEASE_RATE;
    const clutchRate = clutchTarget < this.playerClutchEngagement ? CLUTCH_PRESS_RATE : releaseRate;
    this.playerClutchEngagement += Phaser.Math.Clamp(
      clutchTarget - this.playerClutchEngagement,
      -clutchRate * dt,
      clutchRate * dt,
    );

    this.advanceCar(this.player, this.playerControls(), dt);
    this.advanceCar(this.opponent, this.opponentControls(), dt);

    if (this.phase === "countdown") {
      this.countdownSeconds -= dt;
      if (this.player.powertrain.dynamics.distanceM > FALSE_START_DISTANCE_M) {
        this.finishRace("ФАЛЬСТАРТ — ЗАЕЗД ПРОИГРАН");
      } else if (this.countdownSeconds <= 0) {
        this.phase = "racing";
        this.greenElapsedSeconds = 0;
        this.statusText.setText("ЗЕЛЁНЫЙ — СТАРТ!");
      } else if (this.noticeSeconds === 0) {
        const hint = automatic ? "ДЕРЖИ СТАРТ И ГАЗ" : "ВЫЖМИ СЦЕПЛЕНИЕ И ДАЙ ГАЗ";
        this.statusText.setText(`СТАРТ ЧЕРЕЗ ${Math.max(1, Math.ceil(this.countdownSeconds))} · ${hint}`);
      }
    } else if (this.phase === "racing") {
      this.raceElapsedSeconds += dt;
      this.greenElapsedSeconds += dt;
      this.checkFinish(this.player);
      this.checkFinish(this.opponent);
      if (this.player.finished && this.opponent.finished) this.resolveRace();
      else if (this.raceElapsedSeconds > RACE_TIME_LIMIT_S) {
        // A finisher still beats a car that ran out of time.
        if (this.player.finished) this.resolveRace();
        else this.finishRace("ЛИМИТ ВРЕМЕНИ ЗАЕЗДА ИСЧЕРПАН");
      }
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
      launchRpmLimit: lineLock && ecu.launchControlEnabled ? ecu.launchControlRpm : undefined,
    };
  }

  private opponentControls(): PowertrainControls {
    const launchRpm = this.opponent.vehicle.engine.ecu.launchControlRpm;
    const sinceReaction = this.phase === "countdown" ? -1 : this.greenElapsedSeconds - AI_REACTION_S;
    if (sinceReaction < 0) {
      return { throttle: 1, brake: 1, clutchEngagement: 0, launchRpmLimit: launchRpm };
    }
    return { throttle: 1, brake: 0, clutchEngagement: Math.min(1, sinceReaction / AI_CLUTCH_RELEASE_S) };
  }

  private advanceCar(car: SimCar, controls: PowertrainControls, dt: number): void {
    if (car.finished) return;
    stepPowertrain(
      car.vehicle,
      car.powertrain,
      controls,
      { roadSurface: ROAD_SURFACE, ambientTemperatureC: AMBIENT_TEMPERATURE_C },
      dt,
    );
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
    const { vehicle, powertrain } = this.player;
    const next = powertrain.gearIndex + direction;
    if (next < 0 || next >= vehicle.transmission.gearRatios.length) return;
    if (!requestShift(vehicle, powertrain, direction)) this.showNotice("ПОНИЖЕНИЕ ПЕРЕДАЧИ ЗАВЫСИТ ОБОРОТЫ");
  }

  private checkFinish(car: SimCar): void {
    const { distanceM, speedMps } = car.powertrain.dynamics;
    if (car.finished || distanceM < this.targetDistanceM) return;
    car.finished = true;
    // Subtract the time spent past the line so results do not depend on frame rate.
    const overshootSeconds = speedMps > 0 ? (distanceM - this.targetDistanceM) / speedMps : 0;
    car.finishTimeSeconds = this.raceElapsedSeconds - overshootSeconds;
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

  /** (Re)creates every display object; safe to call again after a resize. */
  private buildLayout(): void {
    this.children.removeAll(true);
    this.telemetryText = undefined;
    this.resultObjects = [];
    this.pauseObjects = [];
    this.touchHeld.clear();
    this.touchControlsVisible = this.scale.width < 760 || this.sys.game.device.input.touch;

    drawRothmansBackground(this);
    drawRothmansHeader(this, "ДРЭГ-РЕЙСИНГ", this.scale.width, this.scale.height,
      this.touchControlsVisible ? undefined : `${formatRuNumber(this.targetDistanceM)} М`);
    this.trackGraphics = this.add.graphics();
    this.lightGraphics = this.add.graphics().setDepth(6);
    this.createHud();
    this.createCarSprites();
    if (this.touchControlsVisible) this.createTouchControls();
    this.drawTrack();
    this.updateCarPositions();
    this.updateHud();
    this.renderTelemetry();
    if (this.phase === "finished") this.showResultOverlay();
    if (this.paused) this.showPauseOverlay();
  }

  private createHud(): void {
    const { width } = this.scale;
    const narrow = width < 620;
    drawRothmansPanel(this, 12, 92, width - 24, 76, 0xe32636);
    this.playerSpeedText = this.add.text(28, 102, "0 км/ч", {
      fontFamily: "Arial, Helvetica, sans-serif", fontSize: narrow ? "18px" : "23px",
      fontStyle: "bold", color: "#f3f0e7",
    });
    this.opponentSpeedText = this.add.text(width - 28, 102, "", {
      fontFamily: "Arial, Helvetica, sans-serif", fontSize: narrow ? "10px" : "14px",
      color: "#c4cbd0", align: "right",
    }).setOrigin(1, 0);
    this.rpmText = this.add.text(28, 137, "0 RPM", {
      fontFamily: "monospace", fontSize: narrow ? "10px" : "12px", color: "#d6b879",
    });
    this.gearText = this.add.text(width / 2, 142, "1", {
      fontFamily: "Arial, Helvetica, sans-serif", fontSize: "19px", fontStyle: "bold",
      color: "#ff3949", align: "center",
    }).setOrigin(0.5);
    this.distanceText = this.add.text(width / 2, narrow ? 122 : 103, "", {
      fontFamily: "monospace", fontSize: narrow ? "10px" : "13px",
      color: "#f3f0e7", align: "center",
    }).setOrigin(0.5, 0);
    this.timerText = this.add.text(width - 28, 139, "0.000 с", {
      fontFamily: "monospace", fontSize: narrow ? "10px" : "12px",
      color: "#d6b879",
    }).setOrigin(1, 0);
    this.statusText = this.add.text(width / 2, 184, "ПРИГОТОВЬСЯ К СТАРТУ", {
      fontFamily: "Arial, Helvetica, sans-serif", fontSize: narrow ? "11px" : "14px",
      fontStyle: "bold", color: "#ff3949", align: "center",
      wordWrap: { width: width - 24 },
    }).setOrigin(0.5);
  }

  private createCarSprites(): void {
    const { width, height } = this.scale;
    const maxHeight = Phaser.Math.Clamp((height - 290) / 2.4, 34, 92);
    this.playerSprite = addVehicleSprite(this, this.player.vehicle.id, 0, 0,
      Math.min(210, width * 0.30), maxHeight) ?? undefined;
    this.opponentSprite = addVehicleSprite(this, this.opponent.vehicle.id, 0, 0,
      Math.min(210, width * 0.30), maxHeight) ?? undefined;
    this.playerSprite?.setDepth(5);
    this.opponentSprite?.setDepth(5);
  }

  private createTouchControls(): void {
    const { width, height } = this.scale;
    const automatic = this.player.vehicle.transmissionType === "automatic";
    const controls: Array<{ action: RaceAction; label: string }> = [
      { action: "brake", label: "ТОРМ" },
      ...(automatic ? [] : [
        { action: "clutch" as const, label: "СЦЕП" },
        { action: "gearDown" as const, label: "−" },
        { action: "gearUp" as const, label: "+" },
      ]),
      { action: "launchHold", label: "СТАРТ" },
      { action: "throttle", label: "ГАЗ" },
    ];
    const gap = 4;
    const buttonW = Math.min(120, (width - 16 - gap * (controls.length - 1)) / controls.length);
    const buttonY = height - 36;
    controls.forEach(({ action, label }, index) => {
      // Throttle sits under the right thumb; the other buttons fill from the left.
      const x = action === "throttle"
        ? width - 8 - buttonW / 2
        : 8 + buttonW / 2 + index * (buttonW + gap);
      const primary = action === "throttle";
      const hit = this.add.rectangle(x, buttonY, buttonW, 56, primary ? 0xe32636 : 0x262626, 0.95)
        .setStrokeStyle(1, primary ? 0xff5260 : 0x777777, 0.9)
        .setInteractive({ useHandCursor: false });
      this.add.text(x, buttonY, label, {
        fontFamily: "Arial, Helvetica, sans-serif", fontSize: "11px", fontStyle: "bold",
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
    this.createTouchSystemButton(width - 34, 40, "II", "pause");
    this.createTouchSystemButton(width - 84, 40, "ТЛМ", "telemetry");
  }

  private createTouchSystemButton(x: number, y: number, label: string, action: RaceAction): void {
    const button = this.add.rectangle(x, y, 44, 40, 0x262626, 0.95)
      .setStrokeStyle(1, 0x777777, 0.9).setInteractive().setDepth(60);
    this.add.text(x, y, label, {
      fontFamily: "Arial, Helvetica, sans-serif", fontSize: "11px", fontStyle: "bold", color: "#f3f0e7",
    }).setOrigin(0.5).setDepth(61);
    button.on("pointerdown", () => this.touchPressed.add(action));
  }

  private drawTrack(): void {
    const { width, height } = this.scale;
    this.startLineX = Math.max(58, width * 0.13);
    this.finishLineX = width - Math.max(44, width * 0.09);
    // The track fills the space between the status line and the touch controls.
    this.laneStartY = 202;
    this.laneEndY = Math.max(this.laneStartY + 110,
      Math.min(this.laneStartY + 320, height - (this.touchControlsVisible ? 72 : 16)));
    const laneHeight = (this.laneEndY - this.laneStartY) / 2;
    this.playerLaneY = this.laneStartY + laneHeight * 0.58;
    this.opponentLaneY = this.playerLaneY + laneHeight;

    this.trackGraphics.clear();
    this.trackGraphics.fillStyle(0x111111, 0.96).fillRect(0, this.laneStartY, width, this.laneEndY - this.laneStartY);
    this.trackGraphics.fillStyle(0x2d2d2d, 0.85).fillRect(0, this.laneStartY, width, 2);
    this.trackGraphics.fillStyle(0x2d2d2d, 0.85).fillRect(0, this.laneEndY - 2, width, 2);
    this.trackGraphics.lineStyle(1, 0x777777, 0.58);
    this.trackGraphics.lineBetween(0, (this.playerLaneY + this.opponentLaneY) / 2, width,
      (this.playerLaneY + this.opponentLaneY) / 2);
    for (let x = 0; x < width; x += 42) {
      this.trackGraphics.fillStyle(0xc4c4c4, 0.32).fillRect(x, this.playerLaneY + 20, 20, 2);
      this.trackGraphics.fillStyle(0xc4c4c4, 0.32).fillRect(x, this.opponentLaneY + 20, 20, 2);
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
    const playerProgress = Phaser.Math.Clamp(this.player.powertrain.dynamics.distanceM / this.targetDistanceM, 0, 1);
    const aiProgress = Phaser.Math.Clamp(this.opponent.powertrain.dynamics.distanceM / this.targetDistanceM, 0, 1);
    const playerX = this.startLineX + playerProgress * trackWidth;
    const aiX = this.startLineX + aiProgress * trackWidth;
    this.playerSprite?.setPosition(playerX, this.playerLaneY - 12);
    this.opponentSprite?.setPosition(aiX, this.opponentLaneY - 12);
    if (this.playerSprite) this.playerSprite.setAlpha(this.player.finished ? 0.72 : 1);
    if (this.opponentSprite) this.opponentSprite.setAlpha(this.opponent.finished ? 0.72 : 1);
  }

  private updateHud(): void {
    if (!this.player) return;
    const { powertrain, vehicle } = this.player;
    const narrow = this.scale.width < 620;
    const speed = powertrain.dynamics.speedMps * 3.6;
    const opponentSpeed = this.opponent.powertrain.dynamics.speedMps * 3.6;
    this.playerSpeedText.setText(`${formatRuNumber(speed)} км/ч`);
    this.opponentSpeedText.setText(narrow
      ? `СОПЕРНИК\n${formatRuNumber(opponentSpeed)} км/ч`
      : `${this.opponent.vehicle.displayName}  ·  ${formatRuNumber(opponentSpeed)} км/ч`);
    this.rpmText.setText(`${formatRuNumber(powertrain.engineRpm)} RPM`);
    const auto = vehicle.transmissionType === "automatic";
    this.gearText.setText(auto ? `D${powertrain.gearIndex + 1}` : String(powertrain.gearIndex + 1));
    this.distanceText.setText(`${formatRuNumber(powertrain.dynamics.distanceM)} / ${formatRuNumber(this.targetDistanceM)} м`);
    this.timerText.setText(`${this.raceElapsedSeconds.toFixed(3)} с`);
  }

  private renderTelemetry(): void {
    if (!this.telemetryVisible || !this.player) {
      this.telemetryText?.destroy();
      this.telemetryText = undefined;
      return;
    }
    if (!this.telemetryText) {
      // Below the track when there is room, otherwise overlaid above the touch controls.
      const bottomLimit = this.scale.height - (this.touchControlsVisible ? 72 : 8);
      this.telemetryText = this.add.text(12, Math.min(this.laneEndY + 6, bottomLimit - 122), "", {
        fontFamily: "monospace", fontSize: this.scale.width < 620 ? "9px" : "11px",
        color: "#d6b879", backgroundColor: "#101010dd", padding: { x: 8, y: 6 },
        lineSpacing: 3,
      }).setDepth(TELEMETRY_DEPTH);
    }
    const { powertrain, vehicle } = this.player;
    const dynamics = powertrain.dynamics;
    const crankTorque = powertrain.engineTorqueNm;
    const boost = calculateEnginePoint(vehicle.engine, powertrain.engineRpm).boostBar;
    this.telemetryText.setText([
      `ОБОРОТЫ ${formatRuNumber(powertrain.engineRpm)}  ПЕРЕДАЧА ${powertrain.gearIndex + 1}`,
      `СКОРОСТЬ ${formatRuNumber(dynamics.speedMps * 3.6, 1)} км/ч  УСКОРЕНИЕ ${formatRuNumber(powertrain.accelerationG, 2)} G`,
      `МОМЕНТ ${formatRuNumber(crankTorque)} Н·м  НАДДУВ ${formatRuNumber(boost, 2)} бар`,
      `УСИЛИЕ НА КОЛЁСАХ ${formatRuNumber(powertrain.wheelForceN)} Н`,
      `СЦЕПЛЕНИЕ ${formatRuNumber(powertrain.clutchEngagement * 100)} %  ${formatRuNumber(dynamics.clutchTemperatureC, 1)} °C`,
      `ПРОБУКСОВКА ${formatRuNumber(powertrain.wheelSpinRisk * 100)} %`,
      `ШИНЫ П ${formatRuNumber(dynamics.frontTireTemperatureC, 1)} °C  З ${formatRuNumber(dynamics.rearTireTemperatureC, 1)} °C`,
    ]);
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
    if (this.paused) this.showPauseOverlay();
  }

  private showPauseOverlay(): void {
    const { width, height } = this.scale;
    const panel = this.add.graphics().setDepth(50);
    panel.fillStyle(0x050505, 0.72).fillRect(0, 0, width, height);
    panel.fillStyle(0x1b1b1b, 1).fillRoundedRect(width / 2 - 150, height / 2 - 66, 300, 132, 8);
    panel.lineStyle(1, 0xe32636, 1).strokeRoundedRect(width / 2 - 150, height / 2 - 66, 300, 132, 8);
    const label = this.add.text(width / 2, height / 2 - 18, "ПАУЗА", {
      fontFamily: "Arial, Helvetica, sans-serif", fontSize: "22px", fontStyle: "bold",
      color: "#f3f0e7",
    }).setOrigin(0.5).setDepth(51);
    const hint = this.add.text(width / 2, height / 2 + 24, this.touchControlsVisible ? "КНОПКА II — ПРОДОЛЖИТЬ" : "НАЖМИ ESC, ЧТОБЫ ПРОДОЛЖИТЬ", {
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
    this.buildLayout();
  }
}
