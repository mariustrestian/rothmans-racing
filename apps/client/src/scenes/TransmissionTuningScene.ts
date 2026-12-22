import Phaser from "phaser";
import {
  applyEngineECUSettings,
  applyTransmissionTuning,
  buildVehicleWithParts,
  calculateDrivelineState,
  calculateEnginePoint,
  calculateGearSpeedTable,
  normalizeTransmissionTuning,
} from "@rothmans/shared";
import type { TransmissionTuningSettings, VehicleSpec } from "@rothmans/shared";
import { loadEngineECUSettings } from "../state/ecuStorage";
import { loadInstalledPartIds } from "../state/vehicleBuildStorage";
import { getSelectedVehicle } from "../state/selectedVehicle";
import { loadTransmissionTuning, saveTransmissionTuning } from "../state/transmissionStorage";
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
  green: 0x80b99a,
  warning: 0xd7a15f,
};

type CompactTab = "setup" | "bench";

export class TransmissionTuningScene extends Phaser.Scene {
  private settings!: TransmissionTuningSettings;
  private selectedGear: number | null = null;
  private testRpm = 4_500;
  private testSpeedKph = 0;
  private clutchEngagement = 0.5;
  private compactTab: CompactTab = "setup";

  constructor() {
    super("TransmissionTuningScene");
  }

  create(): void {
    const baseVehicle = this.buildVehicleWithoutTransmissionTune();
    this.settings = loadTransmissionTuning(baseVehicle);
    this.renderLayout();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    });
  }

  private handleResize(): void {
    this.renderLayout();
  }

  private buildVehicleWithoutTransmissionTune(): VehicleSpec {
    const vehicle = buildVehicleWithParts(getSelectedVehicle(), loadInstalledPartIds()).vehicle;
    vehicle.engine = applyEngineECUSettings(vehicle.engine, loadEngineECUSettings(vehicle.engine));
    return vehicle;
  }

  private buildVehicle(): VehicleSpec {
    return applyTransmissionTuning(this.buildVehicleWithoutTransmissionTune(), this.settings);
  }

  private renderLayout(): void {
    this.children.removeAll(true);
    const { width, height } = this.scale;
    const compact = width < 900;
    this.cameras.main.setBackgroundColor(COLORS.background);
    this.drawBackground();
    this.addHeader(width);

    if (compact) {
      const margin = 14;
      const tabY = 104;
      const tabGap = 8;
      const tabWidth = (width - margin * 2 - tabGap) / 2;
      this.addActionButton(margin, tabY, tabWidth, 42, "НАСТРОЙКА", "НАСТРОЙКА", this.compactTab === "setup" ? COLORS.red : COLORS.panel, () => {
        this.compactTab = "setup";
        this.renderLayout();
      });
      this.addActionButton(margin + tabWidth + tabGap, tabY, tabWidth, 42, "СТЕНД КПП", "СТЕНД КПП", this.compactTab === "bench" ? COLORS.red : COLORS.panel, () => {
        this.compactTab = "bench";
        this.renderLayout();
      });
      const panelX = margin;
      const panelY = 158;
      const panelWidth = width - margin * 2;
      const panelHeight = Math.max(260, height - 228);
      if (this.compactTab === "setup") {
        this.drawSetupPanel(panelX, panelY, panelWidth, panelHeight, true);
      } else {
        this.drawBenchPanel(panelX, panelY, panelWidth, panelHeight, true);
      }
      this.addBackButton(width, height, true);
      return;
    }

    const panelY = 136;
    const panelHeight = Math.max(390, height - 214);
    const leftX = 30;
    const leftWidth = Math.min(500, Math.max(430, width * 0.39));
    const gap = 18;
    const rightX = leftX + leftWidth + gap;
    const rightWidth = width - rightX - 30;
    this.drawSetupPanel(leftX, panelY, leftWidth, panelHeight, false);
    this.drawBenchPanel(rightX, panelY, rightWidth, panelHeight, false);
    this.addBackButton(width, height, false);
  }

  private drawBackground(): void {
    drawRothmansBackground(this);
  }

  private addHeader(width: number): void {
    const activeVehicle = getSelectedVehicle();
    const gearboxLabel = activeVehicle.transmissionType === "automatic" ? "5-СТУП. АКПП" : "5-СТУП. МКПП";
    drawRothmansHeader(this, "ТРАНСМИССИЯ И СЦЕПЛЕНИЕ", width, this.scale.height, `${activeVehicle.displayName}  •  ${gearboxLabel}`);
  }

  private drawSetupPanel(x: number, y: number, width: number, height: number, compact: boolean): void {
    this.drawPanel(x, y, width, height);
    const scale = getUiScale(this.scale.width, this.scale.height);
    this.addPanelTitle(x + 16, y + 14, "НАСТРОЙКА КОРОБКИ ПЕРЕДАЧ", "ПЕРЕДАТОЧНЫЕ ЧИСЛА / ГЛАВНАЯ ПАРА / ПРЕДЕЛ СЦЕПЛЕНИЯ");
    const rowStart = y + (compact ? 68 : 76);
    const rowHeight = compact ? 36 : 43;
    this.drawStepperRow(x + 14, rowStart, width - 28, rowHeight, "ГЛАВНАЯ ПАРА", `${this.settings.finalDriveRatio.toFixed(2)} : 1`, () => {
      this.changeFinalDrive(-0.05);
    }, () => {
      this.changeFinalDrive(0.05);
    }, compact);
    this.drawStepperRow(x + 14, rowStart + rowHeight, width - 28, rowHeight, "ПРЕДЕЛ МОМЕНТА СЦЕПЛЕНИЯ", `${Math.round(this.settings.clutchTorqueCapacityNm)} Н·м`, () => {
      this.changeClutchCapacity(-25);
    }, () => {
      this.changeClutchCapacity(25);
    }, compact);

    const gearTitleY = rowStart + rowHeight * 2 + (compact ? 6 : 12);
    this.add.text(x + 18, gearTitleY, "ПЕРЕДАТОЧНЫЕ ЧИСЛА ПЕРЕДАЧ", {
      fontFamily: "monospace", fontSize: `${Math.round(10 * scale)}px`, color: "#d6b879", letterSpacing: 1.2,
    });
    const gearRowHeight = compact ? 31 : 39;
    const gearY = gearTitleY + (compact ? 22 : 28);
    this.settings.gearRatios.forEach((ratio, index) => {
      const currentY = gearY + index * gearRowHeight;
      drawRothmansTile(this, x + 14, currentY + 2, width - 28, gearRowHeight - 4);
      this.add.text(x + 27, currentY + gearRowHeight / 2, `${index + 1}-Я ПЕРЕДАЧА`, {
        fontFamily: "monospace", fontSize: `${Math.round((compact ? 9 : 10) * scale)}px`, color: "#a3b3bd",
      }).setOrigin(0, 0.5);
      this.add.text(x + width * 0.55, currentY + gearRowHeight / 2, `${ratio.toFixed(2)} : 1`, {
        fontFamily: "Arial, Helvetica, sans-serif", fontSize: `${Math.round((compact ? 14 : 17) * scale)}px`,
        fontStyle: "bold", color: "#f3f0e7",
      }).setOrigin(0.5, 0.5);
      const buttonWidth = compact ? 30 : 34;
      const buttonHeight = compact ? 25 : 29;
      const buttonGap = 5;
      const plusX = x + width - 16 - buttonWidth;
      const minusX = plusX - buttonGap - buttonWidth;
      this.addSmallButton(minusX, currentY + (gearRowHeight - buttonHeight) / 2, buttonWidth, buttonHeight, "−", false, () => {
        this.changeGearRatio(index, -0.05);
      });
      this.addSmallButton(plusX, currentY + (gearRowHeight - buttonHeight) / 2, buttonWidth, buttonHeight, "+", true, () => {
        this.changeGearRatio(index, 0.05);
      });
    });

    const gearTableY = gearY + this.settings.gearRatios.length * gearRowHeight + 5;
    const table = calculateGearSpeedTable(this.buildVehicle());
    if (!compact) {
      const tableSummary = table.map((row) => `${row.gearNumber}: ${Math.round(row.speedAtRpmLimitKph)} км/ч`).join("     ");
      this.add.text(x + 18, Math.min(y + height - 30, gearTableY), `РАСЧЁТНАЯ СКОРОСТЬ ПРИ ОГРАНИЧИТЕЛЕ ЭБУ   ${tableSummary}`, {
        fontFamily: "monospace", fontSize: `${Math.round(8 * scale)}px`, color: "#8297a3",
        wordWrap: { width: width - 36 },
      });
    }
  }

  private drawBenchPanel(x: number, y: number, width: number, height: number, compact: boolean): void {
    this.drawPanel(x, y, width, height);
    const vehicle = this.buildVehicle();
    const engineLimit = Math.min(vehicle.engine.geometry.redlineRpm, vehicle.engine.ecu.revLimiterRpm);
    this.testRpm = Phaser.Math.Clamp(this.testRpm, vehicle.engine.geometry.idleRpm, engineLimit);
    const enginePoint = calculateEnginePoint(vehicle.engine, this.testRpm);
    const driveline = calculateDrivelineState(vehicle, {
      engineRpm: this.testRpm,
      engineTorqueNm: enginePoint.torqueNm,
      gearIndex: this.selectedGear,
      clutchEngagement: this.clutchEngagement,
      vehicleSpeedKph: this.testSpeedKph,
    });
    const scale = getUiScale(this.scale.width, this.scale.height);
    this.addPanelTitle(x + 16, y + 14, "СТЕНД ТРАНСМИССИИ", "ПЕРЕДАЧА МОМЕНТА БЕЗ УЧЁТА СЦЕПЛЕНИЯ ШИН И АЭРОДИНАМИКИ");

    const contentX = x + 16;
    const contentWidth = width - 32;
    const controlY = y + (compact ? 62 : 74);
    this.add.text(contentX, controlY, "ВЫБРАННАЯ ПЕРЕДАЧА", {
      fontFamily: "monospace", fontSize: `${Math.round(9 * scale)}px`, color: "#a3b3bd", letterSpacing: 1,
    });
    const gearButtonGap = 6;
    const gearButtonWidth = Math.min(compact ? 38 : 46, (contentWidth - (vehicle.transmission.gearRatios.length - 1) * gearButtonGap) / vehicle.transmission.gearRatios.length);
    const gearButtonsY = controlY + 18;
    const gearOptions: Array<number | null> = [null, ...vehicle.transmission.gearRatios.map((_ratio, index) => index)];
    gearOptions.forEach((gearIndex, index) => {
      const buttonX = contentX + index * (gearButtonWidth + gearButtonGap);
      const label = gearIndex === null ? "Н" : `${gearIndex + 1}`;
      this.addSmallButton(buttonX, gearButtonsY, gearButtonWidth, compact ? 29 : 34, label, gearIndex === this.selectedGear, () => {
        this.selectedGear = gearIndex;
        this.renderLayout();
      });
    });

    const metricY = gearButtonsY + (compact ? 40 : 48);
    const controlWidth = compact ? contentWidth : Math.min(350, contentWidth * 0.53);
    const controlRowHeight = compact ? 31 : 39;
    this.drawBenchStepper(contentX, metricY, controlWidth, controlRowHeight, "ОБОРОТЫ ДВИГАТЕЛЯ", `${Math.round(this.testRpm).toLocaleString("ru-RU")} об/мин`, () => {
      this.testRpm = Math.max(vehicle.engine.geometry.idleRpm, this.testRpm - 250);
      this.renderLayout();
    }, () => {
      this.testRpm = Math.min(engineLimit, this.testRpm + 250);
      this.renderLayout();
    }, compact);
    this.drawBenchStepper(contentX, metricY + controlRowHeight, controlWidth, controlRowHeight, "СКОРОСТЬ АВТОМОБИЛЯ", `${this.testSpeedKph.toFixed(0)} км/ч`, () => {
      this.testSpeedKph = Math.max(0, this.testSpeedKph - 5);
      this.renderLayout();
    }, () => {
      this.testSpeedKph = Math.min(300, this.testSpeedKph + 5);
      this.renderLayout();
    }, compact);
    this.drawBenchStepper(contentX, metricY + controlRowHeight * 2, controlWidth, controlRowHeight, "ЗАМЫКАНИЕ СЦЕПЛЕНИЯ", `${Math.round(this.clutchEngagement * 100)}%`, () => {
      this.clutchEngagement = Math.max(0, Math.round((this.clutchEngagement - 0.1) * 10) / 10);
      this.renderLayout();
    }, () => {
      this.clutchEngagement = Math.min(1, Math.round((this.clutchEngagement + 0.1) * 10) / 10);
      this.renderLayout();
    }, compact);

    const readoutX = compact ? contentX : contentX + controlWidth + 18;
    const readoutY = compact ? metricY + controlRowHeight * 3 + 8 : metricY;
    const readoutWidth = compact ? contentWidth : contentWidth - controlWidth - 18;
    const readoutHeight = compact ? Math.max(88, height - (readoutY - y) - 40) : Math.min(210, controlRowHeight * 3 + 4);
    this.drawReadoutGrid(readoutX, readoutY, readoutWidth, readoutHeight, [
      ["КРУТЯЩИЙ МОМЕНТ НА КОЛЁСАХ", `${Math.round(driveline.gearboxOutputTorqueNm).toLocaleString("ru-RU")} Н·м`, COLORS.gold],
      ["ТЯГОВОЕ УСИЛИЕ", `${Math.round(driveline.wheelTractiveForceN).toLocaleString("ru-RU")} Н`, COLORS.redBright],
      ["ПРОБУКСОВКА СЦЕПЛЕНИЯ", driveline.clutchSlipRpm === null ? "—" : `${Math.round(driveline.clutchSlipRpm).toLocaleString("ru-RU")} об/мин`, driveline.clutchCapacityLimited ? COLORS.warning : COLORS.text],
      ["СКОРОСТЬ ПРИ ОБОРОТАХ", driveline.speedAtCurrentEngineRpmKph === null ? "—" : `${driveline.speedAtCurrentEngineRpmKph.toFixed(1)} км/ч`, COLORS.green],
    ], compact);

    const noteY = y + height - (compact ? 25 : 27);
    const stateText = driveline.clutchCapacityLimited
      ? `ПРЕДЕЛ СЦЕПЛЕНИЯ ДОСТИГНУТ  /  ${Math.round(driveline.effectiveClutchCapacityNm).toLocaleString("ru-RU")} Н·м  /  ТЕПЛОВЫДЕЛЕНИЕ ${driveline.clutchSlipPowerKw.toFixed(1)} кВт`
      : `ПРЕДЕЛ СЦЕПЛЕНИЯ НЕ ДОСТИГНУТ  /  ${Math.round(driveline.effectiveClutchCapacityNm).toLocaleString("ru-RU")} Н·м  /  ТЕПЛОВЫДЕЛЕНИЕ ${driveline.clutchSlipPowerKw.toFixed(1)} кВт`;
    this.add.text(x + 16, noteY, stateText, {
      fontFamily: "monospace", fontSize: `${Math.round((compact ? 8 : 9) * scale)}px`,
      color: driveline.clutchCapacityLimited ? "#d29b59" : "#8297a3",
      wordWrap: { width: width - 32 },
    });
  }

  private drawPanel(x: number, y: number, width: number, height: number): void {
    drawRothmansPanel(this, x, y, width, height, COLORS.red);
  }

  private addPanelTitle(x: number, y: number, title: string, subtitle: string): void {
    const scale = getUiScale(this.scale.width, this.scale.height);
    this.add.text(x, y, title, {
      fontFamily: "Arial, Helvetica, sans-serif", fontSize: `${Math.round(16 * scale)}px`,
      fontStyle: "bold", color: "#f3f0e7", letterSpacing: 1.2,
    });
    this.add.text(x, y + 25, subtitle, {
      fontFamily: "monospace", fontSize: `${Math.max(8, Math.round(8 * scale))}px`,
      color: "#a3b3bd", letterSpacing: 0.55,
    });
  }

  private drawStepperRow(
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    value: string,
    onMinus: () => void,
    onPlus: () => void,
    compact: boolean,
  ): void {
    const scale = getUiScale(this.scale.width, this.scale.height);
    drawRothmansTile(this, x, y + 1, width, height - 3);
    this.add.text(x + 10, y + height / 2, label, {
      fontFamily: "monospace", fontSize: `${Math.round((compact ? 8 : 9) * scale)}px`, color: "#a3b3bd",
    }).setOrigin(0, 0.5);
    const buttonWidth = compact ? 27 : 31;
    const buttonHeight = compact ? 25 : 29;
    const plusX = x + width - 7 - buttonWidth;
    const minusX = plusX - 5 - buttonWidth;
    this.addSmallButton(minusX, y + (height - buttonHeight) / 2, buttonWidth, buttonHeight, "−", false, onMinus);
    this.addSmallButton(plusX, y + (height - buttonHeight) / 2, buttonWidth, buttonHeight, "+", true, onPlus);
    this.add.text(minusX - 9, y + height / 2, value, {
      fontFamily: "Arial, Helvetica, sans-serif", fontSize: `${Math.round((compact ? 12 : 14) * scale)}px`,
      fontStyle: "bold", color: "#f3f0e7",
    }).setOrigin(1, 0.5);
  }

  private drawBenchStepper(
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    value: string,
    onMinus: () => void,
    onPlus: () => void,
    compact: boolean,
  ): void {
    const scale = getUiScale(this.scale.width, this.scale.height);
    this.add.text(x, y + height / 2, label, {
      fontFamily: "monospace", fontSize: `${Math.round((compact ? 8 : 9) * scale)}px`, color: "#a3b3bd",
    }).setOrigin(0, 0.5);
    const buttonWidth = compact ? 24 : 28;
    const buttonHeight = compact ? 24 : 28;
    const plusX = x + width - buttonWidth;
    const minusX = plusX - buttonWidth - 5;
    this.addSmallButton(minusX, y + (height - buttonHeight) / 2, buttonWidth, buttonHeight, "−", false, onMinus);
    this.addSmallButton(plusX, y + (height - buttonHeight) / 2, buttonWidth, buttonHeight, "+", true, onPlus);
    this.add.text(minusX - 8, y + height / 2, value, {
      fontFamily: "Arial, Helvetica, sans-serif", fontSize: `${Math.round((compact ? 10 : 13) * scale)}px`,
      fontStyle: "bold", color: "#f3f0e7",
    }).setOrigin(1, 0.5);
  }

  private drawReadoutGrid(
    x: number,
    y: number,
    width: number,
    height: number,
    values: [string, string, number][],
    compact: boolean,
  ): void {
    const columns = compact ? 2 : 1;
    const rows = Math.ceil(values.length / columns);
    const gap = 6;
    const cardWidth = (width - gap * (columns - 1)) / columns;
    const cardHeight = (height - gap * (rows - 1)) / rows;
    values.forEach(([label, value, accent], index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const cardX = x + column * (cardWidth + gap);
      const cardY = y + row * (cardHeight + gap);
      drawRothmansPanel(this, cardX, cardY, cardWidth, cardHeight, accent);
      this.add.text(cardX + 9, cardY + 5, label, {
        fontFamily: "monospace", fontSize: `${Math.max(8, Math.min(10, cardHeight * 0.16))}px`, color: "#a3b3bd",
      });
      this.add.text(cardX + 9, cardY + Math.max(21, cardHeight * 0.58), value, {
        fontFamily: "Arial, Helvetica, sans-serif", fontSize: `${Math.max(10, Math.min(17, cardHeight * 0.3))}px`,
        fontStyle: "bold", color: "#f3f0e7",
      });
    });
  }

  private addSmallButton(
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    primary: boolean,
    onClick: () => void,
  ): void {
    createRothmansButton(this, {
      x, y, width, height, label, primary, onClick,
      family: "sans", baseFontSize: 17,
    });
  }

  private addActionButton(
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    accessibleLabel: string,
    color: number,
    onClick: () => void,
  ): void {
    createRothmansButton(this, {
      x, y, width, height, label, accessibleLabel, onClick,
      primary: color === COLORS.red, family: "sans", baseFontSize: 17,
    });
  }

  private addBackButton(width: number, height: number, compact: boolean): void {
    const buttonHeight = getButtonHeight(width, height, compact);
    const buttonWidth = compact ? Math.max(150, width - 28) : 210;
    const x = compact ? 14 : width - buttonWidth - 30;
    const y = height - buttonHeight - (compact ? 10 : 24);
    this.addActionButton(x, y, buttonWidth, buttonHeight, compact ? "← В ГАРАЖ" : "← В ЛАБОРАТОРИЮ", "← В ЛАБОРАТОРИЮ", 0x242424, () => {
      this.scene.start("VehicleLabScene");
    });
  }

  private changeFinalDrive(delta: number): void {
    this.settings = normalizeTransmissionTuning(this.buildVehicleWithoutTransmissionTune(), {
      ...this.settings,
      finalDriveRatio: Math.round((this.settings.finalDriveRatio + delta) * 100) / 100,
    });
    this.persistAndRender();
  }

  private changeClutchCapacity(delta: number): void {
    this.settings = normalizeTransmissionTuning(this.buildVehicleWithoutTransmissionTune(), {
      ...this.settings,
      clutchTorqueCapacityNm: this.settings.clutchTorqueCapacityNm + delta,
    });
    this.persistAndRender();
  }

  private changeGearRatio(index: number, delta: number): void {
    const ratios = [...this.settings.gearRatios];
    const lowerBound = index === ratios.length - 1 ? 0.5 : ratios[index + 1] + 0.05;
    const upperBound = index === 0 ? 5.5 : ratios[index - 1] - 0.05;
    ratios[index] = Phaser.Math.Clamp(Math.round((ratios[index] + delta) * 100) / 100, lowerBound, upperBound);
    this.settings = normalizeTransmissionTuning(this.buildVehicleWithoutTransmissionTune(), {
      ...this.settings,
      gearRatios: ratios,
    });
    this.persistAndRender();
  }

  private persistAndRender(): void {
    saveTransmissionTuning(this.settings);
    this.renderLayout();
  }

  private ordinalSuffix(_value: number): string {
    return "-Я";
  }
}
