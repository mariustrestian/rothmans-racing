import Phaser from "phaser";
import { applyEngineECUSettings, buildVehicleWithParts, summarizeVehicle } from "@rothmans/shared";
import type { EngineSimulationPoint, VehicleSpec } from "@rothmans/shared";
import { loadInstalledPartIds } from "../state/vehicleBuildStorage";
import { getSelectedVehicle } from "../state/selectedVehicle";
import { loadEngineECUSettings } from "../state/ecuStorage";
import { getButtonHeight } from "../ui/responsive";
import { createRothmansButton, drawRothmansBackground, drawRothmansHeader, drawRothmansPanel } from "../ui/theme";

const COLORS = {
  background: 0x090909,
  panel: 0x1b1b1b,
  panelBorder: 0x414141,
  red: 0xe32636,
  redBright: 0xff3344,
  gold: 0xb8b8b8,
  text: 0xf3f0e7,
  muted: 0xb6b6b6,
  grid: 0x303030,
};

export class VehicleLabScene extends Phaser.Scene {
  constructor() {
    super("VehicleLabScene");
  }

  create(): void {
    this.renderLayout();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    });
  }

  /** Rebuild the scene from the current canvas dimensions after a resize. */
  private handleResize(): void {
    this.children.removeAll(true);
    this.renderLayout();
  }

  private renderLayout(): void {
    const { width, height } = this.scale;
    const build = buildVehicleWithParts(getSelectedVehicle(), loadInstalledPartIds());
    const vehicle = build.vehicle;
    vehicle.engine = applyEngineECUSettings(vehicle.engine, loadEngineECUSettings(vehicle.engine));
    const summary = summarizeVehicle(vehicle);
    const isNarrow = width < 760;
    const chartY = isNarrow ? 310 : Math.max(278, Math.min(302, height * 0.42));
    const chartHeight = isNarrow
      ? Math.max(150, Math.min(260, height - chartY - 126))
      : Math.max(166, Math.min(286, height - chartY - 142));
    const chartBottom = chartY + chartHeight;

    this.cameras.main.setBackgroundColor(COLORS.background);
    this.drawBackground();
    this.addHeader(width);
    this.addVehicleIdentity(width);
    this.addStatistics(summary.peakPower, summary.peakTorque, summary.totalMassKg, width, vehicle);
    this.drawDynoChart(summary.curve, width, chartY, chartHeight);
    this.addTechnicalFooter(width, chartBottom, vehicle);
    this.addBottomNavigation(width, height);
  }

  private drawBackground(): void {
    drawRothmansBackground(this);
  }

  private addHeader(width: number): void {
    drawRothmansHeader(this, "ИНЖЕНЕРНАЯ ЛАБОРАТОРИЯ", width, this.scale.height, `${getSelectedVehicle().displayName}  •  ${getSelectedVehicle().engine.name}`);
  }

  private addVehicleIdentity(width: number): void {
    const compact = width < 760;
    this.add.text(compact ? 18 : 48, compact ? 88 : 100, getSelectedVehicle().displayName.toLocaleUpperCase("ru-RU"), {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: compact ? "20px" : "27px",
      fontStyle: "bold",
      color: "#f3f0e7",
      letterSpacing: 1.2,
    });
    const selected = getSelectedVehicle();
    const drive = selected.drivetrain === "fwd" ? "ПЕРЕДНИЙ ПРИВОД" : selected.drivetrain === "rwd" ? "ЗАДНИЙ ПРИВОД" : "ПОЛНЫЙ ПРИВОД";
    const gearbox = selected.transmissionType === "automatic" ? "5-СТУПЕНЧАТАЯ АКПП" : "5-СТУПЕНЧАТАЯ МКПП";
    this.add.text(compact ? 20 : 50, compact ? 117 : 137, `${selected.modelYear} Г.  /  ${drive}  /  ${gearbox}`, {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: compact ? "8px" : "10px",
      color: "#a3b3bd",
      letterSpacing: 1,
    });

    const developmentLabel = this.add.text(width - 48, 124, "ЗАВОДСКАЯ КОНФИГУРАЦИЯ", {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: "9px",
      color: "#d6b879",
    }).setOrigin(1, 0.5);
    developmentLabel.setVisible(width >= 900);
  }

  private addStatistics(
    peakPower: EngineSimulationPoint,
    peakTorque: EngineSimulationPoint,
    totalMassKg: number,
    canvasWidth: number,
    vehicle: VehicleSpec,
  ): void {
    if (canvasWidth < 760) {
      const left = 18;
      const gapX = 8;
      const gapY = 8;
      const cardWidth = (canvasWidth - left * 2 - gapX) / 2;
      const cardHeight = 62;
      const top = 154;
      const engine = vehicle.engine;
      const compactCards = [
        ["МАКС. МОЩНОСТЬ", `${Math.round(peakPower.powerHp)} л.с.`, `ПРИ ${peakPower.rpm.toLocaleString("ru-RU")} ОБ/МИН`, COLORS.redBright],
        ["МАКС. КРУТЯЩИЙ МОМЕНТ", `${Math.round(peakTorque.torqueNm)} Н·м`, `ПРИ ${peakTorque.rpm.toLocaleString("ru-RU")} ОБ/МИН`, COLORS.gold],
        ["ЦЕЛЕВОЙ НАДДУВ", `${engine.ecu.boostTargetBar.toFixed(2)} бар`, "ЦЕЛЬ НАСТРОЙКИ ЭБУ", COLORS.redBright],
        ["МАССА С ВОДИТЕЛЕМ", `${Math.round(totalMassKg)} кг`, "АВТОМОБИЛЬ + ВОДИТЕЛЬ + ТОПЛИВО", COLORS.gold],
      ] as const;
      compactCards.forEach(([heading, value, detail, accent], index) => {
        const column = index % 2;
        const row = Math.floor(index / 2);
        const x = left + column * (cardWidth + gapX);
        const y = top + row * (cardHeight + gapY);
        drawRothmansPanel(this, x, y, cardWidth, cardHeight, accent);
        this.add.text(x + 10, y + 7, heading, {
          fontFamily: "Arial, Helvetica, sans-serif", fontSize: "7px", color: "#a3b3bd", letterSpacing: 0.7,
        });
        this.add.text(x + 10, y + 22, value, {
          fontFamily: "Arial, Helvetica, sans-serif", fontSize: "17px", fontStyle: "bold", color: "#f3f0e7",
        });
        this.add.text(x + cardWidth - 8, y + 51, detail, {
          fontFamily: "Arial, Helvetica, sans-serif", fontSize: "6px", color: "#8297a3",
        }).setOrigin(1, 0.5);
      });
      return;
    }

    const top = 166;
    const left = 48;
    const gap = canvasWidth < 900 ? 10 : 16;
    const availableWidth = Math.max(4 * 145 + 3 * gap, canvasWidth - left - 48);
    const cardWidth = (availableWidth - gap * 3) / 4;
    const valueFontSize = Phaser.Math.Clamp(Math.floor(cardWidth * 0.09), 18, 25);
    const engine = vehicle.engine;

    this.addStatCard(left, top, cardWidth, "МАКС. МОЩНОСТЬ", `${Math.round(peakPower.powerHp)} л.с.`, `ПРИ ${peakPower.rpm.toLocaleString("ru-RU")} ОБ/МИН`, COLORS.redBright, valueFontSize);
    this.addStatCard(left + (cardWidth + gap), top, cardWidth, "МАКС. КРУТЯЩИЙ МОМЕНТ", `${Math.round(peakTorque.torqueNm)} Н·м`, `ПРИ ${peakTorque.rpm.toLocaleString("ru-RU")} ОБ/МИН`, COLORS.gold, valueFontSize);
    this.addStatCard(left + (cardWidth + gap) * 2, top, cardWidth, "ЦЕЛЕВОЙ НАДДУВ", `${engine.ecu.boostTargetBar.toFixed(2)} бар`, "ЦЕЛЬ НАСТРОЙКИ ЭБУ", COLORS.redBright, valueFontSize);
    this.addStatCard(left + (cardWidth + gap) * 3, top, cardWidth, "МАССА С ВОДИТЕЛЕМ", `${Math.round(totalMassKg).toLocaleString("ru-RU")} кг`, "АВТОМОБИЛЬ + ВОДИТЕЛЬ + ТОПЛИВО", COLORS.gold, valueFontSize);
  }

  private addStatCard(
    x: number,
    y: number,
    width: number,
    heading: string,
    value: string,
    detail: string,
    accent: number,
    valueFontSize: number,
  ): void {
    const height = 86;
    drawRothmansPanel(this, x, y, width, height, accent);
    this.add.text(x + 14, y + 12, heading, {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: "9px",
      color: "#a3b3bd",
      letterSpacing: 1.2,
    });
    this.add.text(x + 14, y + 31, value, {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: `${valueFontSize}px`,
      fontStyle: "bold",
      color: "#f3f0e7",
    });
    this.add.text(x + width - 10, y + 69, detail, {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: "8px",
      color: "#8297a3",
    }).setOrigin(1, 0.5);
  }

  private drawDynoChart(curve: EngineSimulationPoint[], canvasWidth: number, y: number, height: number): void {
    const x = canvasWidth < 760 ? 12 : 32;
    const width = Math.max(240, canvasWidth - x * 2);
    const left = x + 46;
    const right = x + width - 48;
    const top = y + 27;
    const bottom = y + height - 35;
    const plotWidth = right - left;
    const plotHeight = bottom - top;
    const maxRpm = curve[curve.length - 1]?.rpm ?? 7_500;
    const minRpm = curve[0]?.rpm ?? 1_000;
    const maxPower = Math.ceil(Math.max(...curve.map((point) => point.powerHp)) / 50) * 50;
    const maxTorque = Math.ceil(Math.max(...curve.map((point) => point.torqueNm)) / 50) * 50;

    drawRothmansPanel(this, x, y, width, height, COLORS.gold);
    this.add.text(x + 18, y + 12, "МОТОРНЫЙ СТЕНД  /  РАСЧЁТНАЯ КРИВАЯ", {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: "10px",
      color: "#d6b879",
      letterSpacing: 1.6,
    });
    this.add.text(right - 182, y + 12, "МОМЕНТ  ━", {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: "9px",
      color: "#e05b60",
    });
    this.add.text(right - 75, y + 12, "МОЩНОСТЬ  ━", {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: "9px",
      color: "#d6b879",
    });

    const grid = this.add.graphics();
    grid.lineStyle(1, COLORS.grid, 0.9);
    for (let i = 0; i <= 4; i += 1) {
      const gridY = top + (plotHeight * i) / 4;
      grid.lineBetween(left, gridY, right, gridY);
      const torqueLabel = Math.round(maxTorque * (1 - i / 4)).toString();
      const powerLabel = Math.round(maxPower * (1 - i / 4)).toString();
      this.add.text(left - 10, gridY, torqueLabel, {
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: "8px",
        color: "#e05b60",
      }).setOrigin(1, 0.5);
      this.add.text(right + 10, gridY, powerLabel, {
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: "8px",
        color: "#d6b879",
      }).setOrigin(0, 0.5);
    }

    const torqueLine = this.add.graphics();
    torqueLine.lineStyle(3, COLORS.redBright, 1);
    const powerLine = this.add.graphics();
    powerLine.lineStyle(3, COLORS.gold, 1);

    for (let index = 1; index < curve.length; index += 1) {
      const previous = curve[index - 1];
      const current = curve[index];
      const previousX = left + ((previous.rpm - minRpm) / (maxRpm - minRpm)) * plotWidth;
      const currentX = left + ((current.rpm - minRpm) / (maxRpm - minRpm)) * plotWidth;
      const previousTorqueY = bottom - (previous.torqueNm / maxTorque) * plotHeight;
      const currentTorqueY = bottom - (current.torqueNm / maxTorque) * plotHeight;
      const previousPowerY = bottom - (previous.powerHp / maxPower) * plotHeight;
      const currentPowerY = bottom - (current.powerHp / maxPower) * plotHeight;
      torqueLine.lineBetween(previousX, previousTorqueY, currentX, currentTorqueY);
      powerLine.lineBetween(previousX, previousPowerY, currentX, currentPowerY);
    }

    for (let i = 0; i <= 6; i += 1) {
      const rpm = minRpm + ((maxRpm - minRpm) * i) / 6;
      const tickX = left + (plotWidth * i) / 6;
      this.add.text(tickX, bottom + 12, `${Math.round(rpm / 100) / 10} тыс.`, {
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: "8px",
        color: "#a3b3bd",
      }).setOrigin(0.5, 0);
    }
    this.add.text((left + right) / 2, y + height - 7, "ОБОРОТЫ ДВИГАТЕЛЯ  /  ОБ/МИН", {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: "8px",
      color: "#8297a3",
      letterSpacing: 1.4,
    }).setOrigin(0.5, 1);
  }

  private addTechnicalFooter(canvasWidth: number, chartBottom: number, vehicle: VehicleSpec): void {
    if (canvasWidth < 760) return;
    const engine = vehicle.engine;
    const transmission = vehicle.transmission;
    const tire = vehicle.rearTires;
    const detail = [
      `ДВИГАТЕЛЬ  ${engine.geometry.displacementCc.toLocaleString("ru-RU")} см³  /  ${engine.geometry.cylinders} ЦИЛ.  /  СЖАТИЕ ${engine.geometry.compressionRatio.toFixed(1)}:1`,
      `КПП  ${transmission.gearRatios.length} ПЕРЕДАЧ  /  ГЛАВНАЯ ПАРА ${transmission.finalDriveRatio.toFixed(2)}`,
      `ЗАДНЯЯ ШИНА  ${tire.widthMm}/${tire.aspectRatio} R${tire.rimDiameterIn}  /  ${{ street: "ДОРОЖНАЯ", "semi-slick": "ПОЛУСПОРТИВНАЯ", "drag-radial": "ДРЭГ-РАДИАЛ", slick: "СЛИК" }[tire.compound]}  /  ${tire.pressureKpa} кПа`,
    ].join("     •     ");

    this.add.text(canvasWidth < 760 ? 18 : 50, chartBottom + 10, detail, {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: canvasWidth < 760 ? "8px" : "9px",
      color: "#a3b3bd",
      wordWrap: { width: Math.max(180, canvasWidth - (canvasWidth < 760 ? 36 : 100)) },
    });
    if (canvasWidth >= 760) {
      this.add.text(50, this.scale.height - 25, "СТАТУС МОДЕЛИ: ПРЕДВАРИТЕЛЬНЫЙ РАСЧЁТ  /  КАЛИБРОВКА ПО РЕАЛЬНОМУ СТЕНДУ ЕЩЁ НЕ ВЫПОЛНЕНА", {
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: "9px",
        color: "#738895",
        letterSpacing: 0.7,
        wordWrap: { width: Math.max(180, canvasWidth - 300) },
      });
    }
  }

  private addBottomNavigation(canvasWidth: number, canvasHeight: number): void {
    const compact = canvasWidth < 960;
    if (compact) {
      const margin = 12;
      const gap = 6;
      const buttonWidth = Math.floor((canvasWidth - margin * 2 - gap * 4) / 5);
      const buttonHeight = getButtonHeight(canvasWidth, canvasHeight, true);
      const y = Math.max(8, canvasHeight - buttonHeight - 12);
      const items = [
        { label: "ДЕТАЛИ", accessible: "КОМПОНЕНТЫ И МОДИФИКАЦИИ", color: 0xe32636, action: () => this.scene.start("PartsCatalogScene") },
        { label: "ЭБУ", accessible: "НАСТРОЙКА ЭЛЕКТРОННОГО БЛОКА", color: 0x94343d, action: () => this.scene.start("EngineTuningScene") },
        { label: "КПП", accessible: "НАСТРОЙКА ТРАНСМИССИИ", color: 0x94343d, action: () => this.scene.start("TransmissionTuningScene") },
        { label: "ДИН.", accessible: "ДИНАМИКА АВТОМОБИЛЯ", color: 0x94343d, action: () => this.scene.start("VehicleDynamicsScene") },
        { label: "ГАРАЖ", accessible: "ВЫБРАТЬ ДРУГОЙ АВТОМОБИЛЬ", color: 0x242424, action: () => this.scene.start("GarageScene") },
      ];
      items.forEach((item, index) => {
        this.addActionButton(
          margin + index * (buttonWidth + gap), y, buttonWidth, buttonHeight,
          item.label, item.accessible, item.color, item.action,
        );
      });
      return;
    }

    const buttonHeight = getButtonHeight(canvasWidth, canvasHeight, false);
    const y = canvasHeight - buttonHeight - 28;
    this.addActionButton(40, y, 150, buttonHeight, "КОМПОНЕНТЫ", "КОМПОНЕНТЫ", 0xe32636, () => {
      this.scene.start("PartsCatalogScene");
    });
    this.addActionButton(202, y, 136, buttonHeight, "НАСТРОЙКА ЭБУ", "НАСТРОЙКА ЭБУ", 0x94343d, () => {
      this.scene.start("EngineTuningScene");
    });
    this.addActionButton(350, y, 148, buttonHeight, "ТРАНСМИССИЯ", "НАСТРОЙКА ТРАНСМИССИИ", 0x94343d, () => {
      this.scene.start("TransmissionTuningScene");
    });
    this.addActionButton(510, y, 132, buttonHeight, "ДИНАМИКА", "ДИНАМИКА АВТОМОБИЛЯ", 0x94343d, () => {
      this.scene.start("VehicleDynamicsScene");
    });
    this.addActionButton(canvasWidth - 32 - 180, y, 180, buttonHeight, "СМЕНИТЬ АВТО", "ВЫБРАТЬ ДРУГОЙ АВТОМОБИЛЬ", 0x242424, () => {
      this.scene.start("GarageScene");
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
      primary: color === COLORS.red || color === COLORS.redBright,
      family: "sans", baseFontSize: 17,
    });
  }
}
