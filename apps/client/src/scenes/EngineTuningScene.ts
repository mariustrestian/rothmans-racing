import Phaser from "phaser";
import {
  applyEngineECUSettings,
  buildVehicleWithParts,
  normalizeEngineECUSettings,
  summarizeVehicle,
} from "@rothmans/shared";
import type { EngineECUSettings, VehicleSpec } from "@rothmans/shared";
import { loadInstalledPartIds } from "../state/vehicleBuildStorage";
import { getSelectedVehicle } from "../state/selectedVehicle";
import { loadEngineECUSettings, saveEngineECUSettings } from "../state/ecuStorage";
import { getButtonHeight, getUiScale } from "../ui/responsive";
import { createRothmansButton, drawRothmansBackground, drawRothmansHeader, drawRothmansPanel, drawRothmansTile } from "../ui/theme";

const COLORS = {
  background: 0x090909,
  panel: 0x1b1b1b,
  border: 0x414141,
  red: 0xe32636,
  redBright: 0xff3344,
  gold: 0xb8b8b8,
  text: 0xf3f0e7,
  muted: 0xb6b6b6,
  grid: 0x303030,
  green: 0x80b99a,
  warning: 0xd7a15f,
};

type EcuSettingKey = keyof EngineECUSettings;
type SliderSettingKey = Exclude<EcuSettingKey, "launchControlEnabled">;
type SliderSync = (settings: EngineECUSettings) => void;

export class EngineTuningScene extends Phaser.Scene {
  private settings!: EngineECUSettings;
  private sliderSyncers: SliderSync[] = [];
  private chartContainer?: Phaser.GameObjects.Container;
  private powerReadout?: Phaser.GameObjects.Text;
  private torqueReadout?: Phaser.GameObjects.Text;
  private knockReadout?: Phaser.GameObjects.Text;
  private launchButton?: Phaser.GameObjects.Container;

  constructor() {
    super("EngineTuningScene");
  }

  create(): void {
    const initialVehicle = this.buildCurrentVehicleWithoutTune();
    this.settings = loadEngineECUSettings(initialVehicle.engine);
    this.renderLayout();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    });
  }

  private handleResize(): void {
    this.renderLayout();
  }

  private buildCurrentVehicleWithoutTune(): VehicleSpec {
    return buildVehicleWithParts(getSelectedVehicle(), loadInstalledPartIds()).vehicle;
  }

  private buildCurrentVehicle(): VehicleSpec {
    const vehicle = this.buildCurrentVehicleWithoutTune();
    vehicle.engine = applyEngineECUSettings(vehicle.engine, this.settings);
    return vehicle;
  }

  private renderLayout(): void {
    this.children.removeAll(true);
    this.sliderSyncers = [];
    this.chartContainer = undefined;
    this.powerReadout = undefined;
    this.torqueReadout = undefined;
    this.knockReadout = undefined;
    this.launchButton = undefined;

    const { width, height } = this.scale;
    const compact = width < 900;
    this.cameras.main.setBackgroundColor(COLORS.background);
    this.drawBackground();
    this.addHeader(width, height);
    this.addReadouts(width, height);

    const vehicle = this.buildCurrentVehicle();
    const engine = vehicle.engine;
    const rowHeight = compact
      ? Phaser.Math.Clamp((height - 270) / 6, 56, 72)
      : 75;
    const startY = compact ? 154 : 158;
    const controlX = compact ? 18 : 34;
    const controlWidth = compact ? width - 36 : Math.max(430, Math.min(540, width * 0.44));

    const boostMaximum = engine.turbocharger?.maxBoostBar ?? 0;
    this.addSlider(controlX, startY, controlWidth, rowHeight, {
      key: "boostTargetBar",
      label: "ЦЕЛЕВОЙ НАДДУВ",
      min: 0,
      max: Math.max(0.1, boostMaximum),
      step: 0.05,
      format: (value) => `${value.toFixed(2)} бар`,
    });
    this.addSlider(controlX, startY + rowHeight, controlWidth, rowHeight, {
      key: "targetLambda",
      label: "ЛЯМБДА ПРИ ПОЛНОЙ НАГРУЗКЕ",
      min: 0.72,
      max: 0.98,
      step: 0.01,
      format: (value) => `λ ${value.toFixed(2)}  /  ВОЗДУХ:ТОПЛИВО ${(value * engine.fuelSystem.stoichiometricAfr).toFixed(2)}`,
    });
    this.addSlider(controlX, startY + rowHeight * 2, controlWidth, rowHeight, {
      key: "highLoadIgnitionAdvanceDeg",
      label: "ОПЕРЕЖЕНИЕ ЗАЖИГАНИЯ ПОД НАГРУЗКОЙ",
      min: 8,
      max: 36,
      step: 1,
      format: (value) => `${Math.round(value)}° до ВМТ`,
    });
    const revMinimum = Math.min(engine.geometry.redlineRpm, Math.max(engine.geometry.idleRpm + 500, 4_500));
    this.addSlider(controlX, startY + rowHeight * 3, controlWidth, rowHeight, {
      key: "revLimiterRpm",
      label: "ОГРАНИЧИТЕЛЬ ОБОРОТОВ ЭБУ",
      min: revMinimum,
      max: engine.geometry.redlineRpm,
      step: 100,
      format: (value) => `${Math.round(value).toLocaleString("ru-RU")} об/мин`,
    });
    const launchMinimum = Math.min(engine.geometry.redlineRpm - 300, Math.max(engine.geometry.idleRpm + 300, 1_500));
    this.addSlider(controlX, startY + rowHeight * 4, controlWidth, rowHeight, {
      key: "launchControlRpm",
      label: "ЦЕЛЕВЫЕ ОБОРОТЫ СТАРТА",
      min: launchMinimum,
      max: Math.max(launchMinimum, engine.geometry.redlineRpm - 300),
      step: 100,
      format: (value) => `${Math.round(value).toLocaleString("ru-RU")} об/мин`,
    });

    const toggleY = startY + rowHeight * 5 + 2;
    this.addLaunchToggle(controlX, toggleY, compact ? controlWidth : 250, getButtonHeight(this.scale.width, this.scale.height, compact));
    if (!compact) this.drawDynoChart(controlX + controlWidth + 24, 158, width - controlX - controlWidth - 58, Math.min(380, height - 258));
    this.addFooter(width, height);
    this.syncSliders();
    this.refreshReadouts();
    this.refreshChart();
  }

  private drawBackground(): void {
    drawRothmansBackground(this);
  }

  private addHeader(width: number, height: number): void {
    const compact = width < 760;
    drawRothmansHeader(this, "НАСТРОЙКА ЭЛЕКТРОННОГО БЛОКА (ЭБУ)", width, height);
    const buttonWidth = compact ? 116 : 164;
    const buttonHeight = getButtonHeight(width, height, compact);
    this.makeButton(width - buttonWidth - (compact ? 12 : 28), 18, buttonWidth, buttonHeight, compact ? "← В ГАРАЖ" : "← НАЗАД В ГАРАЖ", false, () => {
      this.scene.start("VehicleLabScene");
    });
  }

  private addReadouts(width: number, height: number): void {
    const compact = width < 900;
    const scale = getUiScale(width, height);
    const x = compact ? 18 : 34;
    const y = compact ? 91 : 98;
    const fontSize = Math.max(11, Math.round((compact ? 11 : 13) * scale));
    this.powerReadout = this.add.text(x, y, "МОЩНОСТЬ  — л.с.", {
      fontFamily: "monospace", fontSize: `${fontSize}px`, color: "#f3f0e7", fontStyle: "bold",
    });
    this.torqueReadout = this.add.text(x + (compact ? Math.max(150, width * 0.43) : 190), y, "МОМЕНТ  — Н·м", {
      fontFamily: "monospace", fontSize: `${fontSize}px`, color: "#f3f0e7", fontStyle: "bold",
    });
    const knockX = compact && width < 600 ? x : x + (compact ? width * 0.70 : 390);
    const knockY = compact && width < 600 ? y + 22 : y;
    this.knockReadout = this.add.text(knockX, knockY, "ДЕТОНАЦИЯ  —", {
      fontFamily: "monospace", fontSize: `${fontSize}px`, color: "#80b99a", fontStyle: "bold",
    });
  }

  private addSlider(
    x: number,
    y: number,
    width: number,
    rowHeight: number,
    config: {
      key: SliderSettingKey;
      label: string;
      min: number;
      max: number;
      step: number;
      format: (value: number) => string;
    },
  ): void {
    const compact = this.scale.width < 900;
    const scale = getUiScale(this.scale.width, this.scale.height);
    const labelFont = Math.max(11, Math.round(12 * scale));
    const valueFont = Math.max(12, Math.round(13 * scale));
    const sliderX = x + 2;
    const sliderWidth = Math.max(140, width - 4);
    const trackY = y + (compact ? rowHeight * 0.70 : rowHeight * 0.68);
    const initialValue = Number(this.settings[config.key]);

    drawRothmansTile(this, x - 8, y - 3, width + 16, rowHeight - 3);
    this.add.text(x, y + 3, config.label, {
      fontFamily: "monospace",
      fontSize: `${labelFont}px`,
      color: "#d6b879",
      letterSpacing: 0.7 * scale,
    });
    const valueText = this.add.text(x + width, y + 2, config.format(initialValue), {
      fontFamily: "monospace",
      fontSize: `${valueFont}px`,
      color: "#f3f0e7",
      fontStyle: "bold",
    }).setOrigin(1, 0);

    this.add.rectangle(sliderX + sliderWidth / 2, trackY, sliderWidth, 6, 0x303030).setStrokeStyle(1, 0x414141, 0.8);
    const fill = this.add.rectangle(sliderX, trackY, 0, 6, COLORS.redBright).setOrigin(0, 0.5);
    const knob = this.add.circle(sliderX, trackY, compact ? 9 : 8, COLORS.text)
      .setStrokeStyle(2, COLORS.red, 1);
    const hitArea = this.add.rectangle(sliderX + sliderWidth / 2, trackY, sliderWidth, 30, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });

    const updateVisual = (settings: EngineECUSettings): void => {
      const current = Number(settings[config.key]);
      const ratio = config.max > config.min ? Phaser.Math.Clamp((current - config.min) / (config.max - config.min), 0, 1) : 0;
      const knobX = sliderX + ratio * sliderWidth;
      fill.width = ratio * sliderWidth;
      knob.x = knobX;
      valueText.setText(config.format(current));
    };

    const setFromPointer = (pointer: Phaser.Input.Pointer): void => {
      if (config.max <= config.min) return;
      const ratio = Phaser.Math.Clamp((pointer.x - sliderX) / sliderWidth, 0, 1);
      const rawValue = config.min + ratio * (config.max - config.min);
      const steppedValue = Math.round((rawValue - config.min) / config.step) * config.step + config.min;
      this.updateSetting(config.key, Number(steppedValue.toFixed(config.step < 1 ? 2 : 0)));
    };
    hitArea.on("pointerdown", setFromPointer);
    hitArea.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      if (pointer.isDown) setFromPointer(pointer);
    });
    this.sliderSyncers.push(updateVisual);
    updateVisual(this.settings);
  }

  private addLaunchToggle(x: number, y: number, width: number, height: number): void {
    this.launchButton = this.makeButton(
      x,
      y,
      width,
      height,
      this.settings.launchControlEnabled ? "СИСТЕМА СТАРТА: ВКЛЮЧЕНА" : "СИСТЕМА СТАРТА: ВЫКЛЮЧЕНА",
      this.settings.launchControlEnabled,
      () => {
        this.updateSetting("launchControlEnabled", !this.settings.launchControlEnabled);
        // Rebuild the shared button so its background and label stay in sync.
        this.renderLayout();
      },
    );
  }

  private updateSetting<K extends EcuSettingKey>(key: K, value: EngineECUSettings[K]): void {
    const engine = this.buildCurrentVehicleWithoutTune().engine;
    this.settings = normalizeEngineECUSettings(engine, { ...this.settings, [key]: value });
    saveEngineECUSettings(this.settings);
    this.syncSliders();
    this.refreshReadouts();
    this.refreshChart();
  }

  private syncSliders(): void {
    for (const sync of this.sliderSyncers) sync(this.settings);
  }

  private refreshReadouts(): void {
    const vehicle = this.buildCurrentVehicle();
    const summary = summarizeVehicle(vehicle);
    const knockRisk = summary.peakPower.knockRisk;
    const knockLabel = knockRisk >= 0.45 ? "ВЫСОКИЙ" : knockRisk >= 0.20 ? "СРЕДНИЙ" : "НИЗКИЙ";
    const knockColor = knockRisk >= 0.45 ? "#e05b60" : knockRisk >= 0.20 ? "#d29b59" : "#80b99a";
    this.powerReadout?.setText(`МОЩНОСТЬ  ${Math.round(summary.peakPower.powerHp)} л.с.`);
    this.torqueReadout?.setText(`МОМЕНТ  ${Math.round(summary.peakTorque.torqueNm)} Н·м`);
    this.knockReadout?.setText(`РИСК ДЕТОНАЦИИ  ${knockLabel}`).setColor(knockColor);
  }

  private drawDynoChart(x: number, y: number, width: number, height: number): void {
    drawRothmansPanel(this, x, y, width, height, COLORS.gold);
    this.add.text(x + 16, y + 12, "ДИНАМИЧЕСКИЙ ПРОГНОЗ СТЕНДА", {
      fontFamily: "monospace", fontSize: "12px", color: "#d6b879", letterSpacing: 1.2,
    });
    this.add.text(x + width - 16, y + 12, "МОЩНОСТЬ / МОМЕНТ", {
      fontFamily: "monospace", fontSize: "10px", color: "#a3b3bd",
    }).setOrigin(1, 0);

    const left = x + 48;
    const right = x + width - 34;
    const top = y + 54;
    const bottom = y + height - 42;
    const grid = this.add.graphics();
    grid.lineStyle(1, COLORS.grid, 0.9);
    for (let i = 0; i <= 4; i += 1) {
      const gy = top + ((bottom - top) * i) / 4;
      grid.lineBetween(left, gy, right, gy);
    }
    this.chartContainer = this.add.container(0, 0);
    const geometry = { left, right, top, bottom, x, y, width, height };
    this.chartContainer.setData("geometry", geometry);
  }

  private refreshChart(): void {
    if (this.scale.width < 900 || !this.chartContainer) return;
    const geometry = this.chartContainer.getData("geometry") as {
      left: number; right: number; top: number; bottom: number;
    };
    const vehicle = this.buildCurrentVehicle();
    const summary = summarizeVehicle(vehicle);
    const curve = summary.curve;
    const maxRpm = curve[curve.length - 1]?.rpm ?? vehicle.engine.ecu.revLimiterRpm;
    const minRpm = curve[0]?.rpm ?? vehicle.engine.geometry.idleRpm;
    const maxPower = Math.max(1, Math.ceil(Math.max(...curve.map((point) => point.powerHp)) / 50) * 50);
    const maxTorque = Math.max(1, Math.ceil(Math.max(...curve.map((point) => point.torqueNm)) / 50) * 50);

    this.chartContainer.removeAll(true);
    const torque = this.add.graphics();
    torque.lineStyle(3, COLORS.redBright, 1);
    const power = this.add.graphics();
    power.lineStyle(3, COLORS.gold, 1);
    for (let index = 1; index < curve.length; index += 1) {
      const previous = curve[index - 1]!;
      const current = curve[index]!;
      const previousX = geometry.left + ((previous.rpm - minRpm) / Math.max(1, maxRpm - minRpm)) * (geometry.right - geometry.left);
      const currentX = geometry.left + ((current.rpm - minRpm) / Math.max(1, maxRpm - minRpm)) * (geometry.right - geometry.left);
      const previousTorqueY = geometry.bottom - (previous.torqueNm / maxTorque) * (geometry.bottom - geometry.top);
      const currentTorqueY = geometry.bottom - (current.torqueNm / maxTorque) * (geometry.bottom - geometry.top);
      const previousPowerY = geometry.bottom - (previous.powerHp / maxPower) * (geometry.bottom - geometry.top);
      const currentPowerY = geometry.bottom - (current.powerHp / maxPower) * (geometry.bottom - geometry.top);
      torque.lineBetween(previousX, previousTorqueY, currentX, currentTorqueY);
      power.lineBetween(previousX, previousPowerY, currentX, currentPowerY);
    }
    this.chartContainer.add([torque, power]);
    this.chartContainer.setDepth(5);
  }

  private addFooter(width: number, height: number): void {
    const compact = width < 760;
    const buttonHeight = getButtonHeight(width, height, compact);
    this.add.text(width < 760 ? 18 : 34, height - buttonHeight - 8, "ИЗМЕНЕНИЯ СОХРАНЯЮТСЯ АВТОМАТИЧЕСКИ  /  РАСЧЁТНАЯ ИНЖЕНЕРНАЯ МОДЕЛЬ", {
      fontFamily: "monospace",
      fontSize: `${compact ? 8 : 9}px`,
      color: "#738895",
      wordWrap: { width: width - (compact ? 36 : 68) },
    });
  }

  private makeButton(
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    primary: boolean,
    onClick: () => void,
  ): Phaser.GameObjects.Container {
    return createRothmansButton(this, {
      x, y, width, height, label, primary, onClick,
      family: "sans", baseFontSize: 17,
    });
  }

}
