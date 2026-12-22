import Phaser from "phaser";
import {
  applyEngineECUSettings,
  applyTransmissionTuning,
  buildVehicleWithParts,
  calculateEnginePoint,
  calculateVehicleDynamics,
} from "@rothmans/shared";
import type { RoadSurface, VehicleDynamicsResult, VehicleSpec } from "@rothmans/shared";
import { loadEngineECUSettings } from "../state/ecuStorage";
import { loadTransmissionTuning } from "../state/transmissionStorage";
import { loadInstalledPartIds } from "../state/vehicleBuildStorage";
import { getSelectedVehicle } from "../state/selectedVehicle";
import { getButtonHeight, getUiScale } from "../ui/responsive";
import { createRothmansButton, drawRothmansBackground, drawRothmansHeader, drawRothmansPanel, drawRothmansTile } from "../ui/theme";

const COLORS = {
  background: 0x090909,
  panel: 0x1b1b1b,
  panelBorder: 0x414141,
  red: 0xe32636,
  redBright: 0xff3344,
  gold: 0xb8b8b8,
  text: 0xf3f0e7,
  muted: 0xb6b6b6,
  green: 0x80b99a,
  warning: 0xd7a15f,
  grid: 0x303030,
};

type CompactTab = "controls" | "results";
type AdjustableControl = "rpm" | "speed" | "throttle" | "brake" | "clutch";

const SURFACES: Array<{ value: RoadSurface; label: string }> = [
  { value: "prepared-drag-strip", label: "ПОДГОТОВЛЕННАЯ" },
  { value: "clean-asphalt", label: "ЧИСТЫЙ АСФАЛЬТ" },
  { value: "dusty-asphalt", label: "ПЫЛЬНЫЙ АСФАЛЬТ" },
];

export class VehicleDynamicsScene extends Phaser.Scene {
  private selectedGear: number | null = 0;
  private testRpm = 4_500;
  private testSpeedKph = 0;
  private throttle = 1;
  private brakePedal = 0;
  private clutchEngagement = 1;
  private roadSurface: RoadSurface = "prepared-drag-strip";
  private compactTab: CompactTab = "controls";

  constructor() {
    super("VehicleDynamicsScene");
  }

  create(): void {
    this.renderLayout();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    });
  }

  private handleResize(): void {
    this.renderLayout();
  }

  private buildVehicle(): VehicleSpec {
    let vehicle = buildVehicleWithParts(getSelectedVehicle(), loadInstalledPartIds()).vehicle;
    vehicle.engine = applyEngineECUSettings(vehicle.engine, loadEngineECUSettings(vehicle.engine));
    vehicle = applyTransmissionTuning(vehicle, loadTransmissionTuning(vehicle));
    return vehicle;
  }

  private calculate(vehicle: VehicleSpec): VehicleDynamicsResult {
    const enginePoint = calculateEnginePoint(vehicle.engine, this.testRpm);
    return calculateVehicleDynamics(vehicle, {
      engineRpm: this.testRpm,
      engineTorqueNm: enginePoint.torqueNm,
      gearIndex: this.selectedGear,
      clutchEngagement: this.clutchEngagement,
      vehicleSpeedKph: this.testSpeedKph,
      throttle: this.throttle,
      brakePedal: this.brakePedal,
      roadSurface: this.roadSurface,
      ambientTemperatureC: 25,
    });
  }

  private renderLayout(): void {
    this.children.removeAll(true);
    const { width, height } = this.scale;
    const vehicle = this.buildVehicle();
    const result = this.calculate(vehicle);
    const compact = width < 900;

    this.cameras.main.setBackgroundColor(COLORS.background);
    this.drawBackground();
    this.addHeader(width, height);

    if (compact) {
      const margin = 14;
      const tabY = 94;
      const gap = 8;
      const tabWidth = (width - margin * 2 - gap) / 2;
      this.addButton(margin, tabY, tabWidth, 40, "УПРАВЛЕНИЕ", this.compactTab === "controls" ? COLORS.red : COLORS.panel, () => {
        this.compactTab = "controls";
        this.renderLayout();
      });
      this.addButton(margin + tabWidth + gap, tabY, tabWidth, 40, "РЕЗУЛЬТАТЫ", this.compactTab === "results" ? COLORS.red : COLORS.panel, () => {
        this.compactTab = "results";
        this.renderLayout();
      });
      const panelX = margin;
      const panelY = 148;
      const panelWidth = width - margin * 2;
      const panelHeight = Math.max(300, height - 216);
      if (this.compactTab === "controls") {
        this.drawControlsPanel(panelX, panelY, panelWidth, panelHeight, true, vehicle);
      } else {
        this.drawResultsPanel(panelX, panelY, panelWidth, panelHeight, true, result);
      }
      return;
    }

    const margin = 28;
    const panelY = 112;
    const panelHeight = Math.max(420, height - 156);
    const leftWidth = Math.min(438, Math.max(390, width * 0.35));
    const gap = 18;
    const rightX = margin + leftWidth + gap;
    const rightWidth = width - rightX - margin;
    this.drawControlsPanel(margin, panelY, leftWidth, panelHeight, false, vehicle);
    this.drawResultsPanel(rightX, panelY, rightWidth, panelHeight, false, result);
  }

  private drawBackground(): void {
    drawRothmansBackground(this);
  }

  private addHeader(width: number, height: number): void {
    const compact = width < 760;
    drawRothmansHeader(this, compact ? "ДИНАМИКА И СЦЕПЛЕНИЕ" : "ДИНАМИКА АВТОМОБИЛЯ И СЦЕПЛЕНИЕ", width, height);
    const buttonWidth = compact ? 112 : 164;
    const buttonHeight = getButtonHeight(width, height, compact);
    this.addButton(width - buttonWidth - (compact ? 12 : 28), 16, buttonWidth, buttonHeight, compact ? "← В ГАРАЖ" : "← НАЗАД В ГАРАЖ", 0x1b1b1b, () => {
      this.scene.start("VehicleLabScene");
    });
  }

  private drawPanel(x: number, y: number, width: number, height: number): void {
    drawRothmansPanel(this, x, y, width, height, COLORS.red);
  }

  private addPanelTitle(x: number, y: number, title: string, subtitle: string): void {
    const scale = getUiScale(this.scale.width, this.scale.height);
    this.add.text(x, y, title, {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: `${Math.round(15 * scale)}px`,
      fontStyle: "bold",
      color: "#f3f0e7",
      letterSpacing: 1.1,
    });
    this.add.text(x, y + 23, subtitle, {
      fontFamily: "monospace",
      fontSize: `${Math.max(8, Math.round(8 * scale))}px`,
      color: "#a3b3bd",
      letterSpacing: 0.45,
    });
  }

  private drawControlsPanel(x: number, y: number, width: number, height: number, compact: boolean, vehicle: VehicleSpec): void {
    this.drawPanel(x, y, width, height);
    this.addPanelTitle(x + 16, y + 14, "НАСТРОЙКИ АВТОМОБИЛЯ", "ДВИГАТЕЛЬ / ПЕДАЛИ / ПЕРЕДАЧА / ПОКРЫТИЕ");
    const rowX = x + 16;
    const rowWidth = width - 32;
    const rowStart = y + 62;
    const rowHeight = compact ? 39 : 42;
    const engineLimit = Math.min(vehicle.engine.geometry.redlineRpm, vehicle.engine.ecu.revLimiterRpm);
    this.drawStepperRow(rowX, rowStart, rowWidth, rowHeight, "ОБОРОТЫ ДВИГАТЕЛЯ", `${Math.round(this.testRpm).toLocaleString("ru-RU")}`, "rpm", compact);
    this.drawStepperRow(rowX, rowStart + rowHeight, rowWidth, rowHeight, "СКОРОСТЬ АВТОМОБИЛЯ", `${this.testSpeedKph.toFixed(0)} км/ч`, "speed", compact);
    this.drawStepperRow(rowX, rowStart + rowHeight * 2, rowWidth, rowHeight, "ПЕДАЛЬ ГАЗА", `${Math.round(this.throttle * 100)}%`, "throttle", compact);
    this.drawStepperRow(rowX, rowStart + rowHeight * 3, rowWidth, rowHeight, "ТОРМОЗ", `${Math.round(this.brakePedal * 100)}%`, "brake", compact);
    this.drawStepperRow(rowX, rowStart + rowHeight * 4, rowWidth, rowHeight, "ЗАМЫКАНИЕ СЦЕПЛЕНИЯ", `${Math.round(this.clutchEngagement * 100)}%`, "clutch", compact);

    const gearY = rowStart + rowHeight * 5 + 13;
    this.add.text(rowX + 2, gearY, "ВЫБРАННАЯ ПЕРЕДАЧА", {
      fontFamily: "monospace", fontSize: "9px", color: "#d6b879", letterSpacing: 0.8,
    });
    const gearOptions: Array<{ value: number | null; label: string }> = [
      { value: null, label: "Н" },
      ...vehicle.transmission.gearRatios.map((_ratio, index) => ({ value: index, label: `${index + 1}` })),
    ];
    const gearGap = 6;
    const gearButtonWidth = Math.min(46, (rowWidth - (gearOptions.length - 1) * gearGap) / gearOptions.length);
    gearOptions.forEach((option, index) => {
      this.addButton(rowX + index * (gearButtonWidth + gearGap), gearY + 20, gearButtonWidth, 34, option.label,
        option.value === this.selectedGear ? COLORS.red : 0x65131c,
        () => {
          this.selectedGear = option.value;
          this.renderLayout();
        });
    });

    const surfaceY = gearY + 72;
    this.add.text(rowX + 2, surfaceY, "ПОКРЫТИЕ ТРАССЫ", {
      fontFamily: "monospace", fontSize: "9px", color: "#d6b879", letterSpacing: 0.8,
    });
    const surfaceGap = 6;
    const surfaceButtonWidth = (rowWidth - surfaceGap * 2) / 3;
    SURFACES.forEach((surface, index) => {
      this.addButton(rowX + index * (surfaceButtonWidth + surfaceGap), surfaceY + 20, surfaceButtonWidth, 36, surface.label,
        surface.value === this.roadSurface ? COLORS.red : 0x65131c,
        () => {
          this.roadSurface = surface.value;
          this.renderLayout();
        });
    });

    if (!compact) {
      const noteY = Math.min(y + height - 24, surfaceY + 70);
      this.add.text(rowX + 2, noteY, `ОГРАНИЧИТЕЛЬ ЭБУ ${engineLimit.toLocaleString("ru-RU")} ОБ/МИН  /  ПЕРЕДАЧ: ${vehicle.transmission.gearRatios.length}`, {
        fontFamily: "monospace", fontSize: "8px", color: "#8297a3",
      });
    }
  }

  private drawStepperRow(
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    value: string,
    key: AdjustableControl,
    compact: boolean,
  ): void {
    const scale = getUiScale(this.scale.width, this.scale.height);
    drawRothmansTile(this, x, y + 1, width, height - 3);
    this.add.text(x + 10, y + height / 2, label, {
      fontFamily: "monospace", fontSize: `${Math.max(8, Math.round((compact ? 8 : 9) * scale))}px`, color: "#a3b3bd",
    }).setOrigin(0, 0.5);
    const buttonWidth = 30;
    const buttonHeight = 27;
    const plusX = x + width - buttonWidth;
    const minusX = plusX - buttonWidth - 5;
    this.add.text(minusX - 9, y + height / 2, value, {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: `${Math.round(13 * scale)}px`,
      fontStyle: "bold",
      color: "#f3f0e7",
    }).setOrigin(1, 0.5);
    this.addButton(minusX, y + (height - buttonHeight) / 2, buttonWidth, buttonHeight, "−", 0x303030, () => this.adjustControl(key, -1));
    this.addButton(plusX, y + (height - buttonHeight) / 2, buttonWidth, buttonHeight, "+", 0x303030, () => this.adjustControl(key, 1));
  }

  private adjustControl(key: AdjustableControl, direction: -1 | 1): void {
    switch (key) {
      case "rpm":
        this.testRpm = Phaser.Math.Clamp(this.testRpm + direction * 250, 1_000, 7_500);
        break;
      case "speed":
        this.testSpeedKph = Phaser.Math.Clamp(this.testSpeedKph + direction * 10, 0, 320);
        break;
      case "throttle":
        this.throttle = Phaser.Math.Clamp(Math.round((this.throttle + direction * 0.1) * 10) / 10, 0, 1);
        break;
      case "brake":
        this.brakePedal = Phaser.Math.Clamp(Math.round((this.brakePedal + direction * 0.1) * 10) / 10, 0, 1);
        break;
      case "clutch":
        this.clutchEngagement = Phaser.Math.Clamp(Math.round((this.clutchEngagement + direction * 0.1) * 10) / 10, 0, 1);
        break;
    }
    this.renderLayout();
  }

  private drawResultsPanel(x: number, y: number, width: number, height: number, compact: boolean, result: VehicleDynamicsResult): void {
    this.drawPanel(x, y, width, height);
    this.addPanelTitle(x + 16, y + 14, "СЦЕПЛЕНИЕ И БАЛАНС СИЛ", "ПРОДОЛЬНАЯ ДИНАМИКА / ОЦЕНКА СЦЕПЛЕНИЯ ШИН");
    const contentX = x + 16;
    const contentWidth = width - 32;
    const gap = 9;
    const cardWidth = (contentWidth - gap) / 2;
    const cardHeight = compact ? 69 : 82;
    const cardY = y + 63;
    this.drawMetricCard(contentX, cardY, cardWidth, cardHeight, "УСКОРЕНИЕ", `${result.accelerationMps2.toFixed(2)} м/с²`, `${result.accelerationG.toFixed(2)} g`, COLORS.green);
    this.drawMetricCard(contentX + cardWidth + gap, cardY, cardWidth, cardHeight, "СЦЕПЛЕНИЕ ВЕДУЩЕЙ ОСИ", `${(result.drivenAxleGripLimitN / 1_000).toFixed(2)} кН`, "РАСЧЁТНЫЙ ПРЕДЕЛ", COLORS.gold);
    this.drawMetricCard(contentX, cardY + cardHeight + gap, cardWidth, cardHeight, "РЕАЛИЗОВАННАЯ ТЯГА", `${(result.appliedDriveForceN / 1_000).toFixed(2)} кН`, `ЗАПРОС ${(result.requestedDriveForceN / 1_000).toFixed(2)} кН`, COLORS.redBright);
    const riskColor = result.tractionLimited ? COLORS.warning : COLORS.green;
    this.drawMetricCard(contentX + cardWidth + gap, cardY + cardHeight + gap, cardWidth, cardHeight, "РИСК ПРОБУКСОВКИ", `${Math.round(result.wheelSpinRisk * 100)}%`, result.tractionLimited ? "ОГРАНИЧЕНО СЦЕПЛЕНИЕМ" : "В ПРЕДЕЛАХ СЦЕПЛЕНИЯ", riskColor);

    const detailY = cardY + (cardHeight + gap) * 2 + 16;
    this.addSectionLabel(contentX, detailY, "НАГРУЗКА НА ОСИ И СЦЕПЛЕНИЕ ШИН");
    const loadY = detailY + 26;
    const loadLine = `ПЕРЕДНЯЯ ОСЬ  ${(result.frontNormalLoadN / 1_000).toFixed(2)} кН  /  μ ${result.frontEffectiveMu.toFixed(2)}     ЗАДНЯЯ ОСЬ  ${(result.rearNormalLoadN / 1_000).toFixed(2)} кН  /  μ ${result.rearEffectiveMu.toFixed(2)}`;
    this.add.text(contentX, loadY, loadLine, {
      fontFamily: "monospace", fontSize: `${Math.max(8, Math.round((compact ? 8 : 10) * getUiScale(this.scale.width, this.scale.height)))}px`,
      color: "#f3f0e7", wordWrap: { width: contentWidth },
    });
    this.add.text(contentX, loadY + 25, `ПЕРЕНОС МАССЫ  ${(result.longitudinalLoadTransferN / 1_000).toFixed(2)} кН  ${result.longitudinalLoadTransferN >= 0 ? "НАЗАД" : "ВПЕРЁД"}`, {
      fontFamily: "monospace", fontSize: "9px", color: "#a3b3bd",
    });

    const forceY = loadY + 60;
    this.addSectionLabel(contentX, forceY, "СИЛЫ СОПРОТИВЛЕНИЯ");
    const forceItems = [
      ["СОПРОТИВЛЕНИЕ ВОЗДУХА", `${Math.round(result.aerodynamicDragN)} Н`],
      ["СОПРОТИВЛЕНИЕ КАЧЕНИЮ", `${Math.round(result.rollingResistanceN)} Н`],
      ["ТОРМОЗНАЯ СИЛА", `${Math.round(result.brakingForceN)} Н`],
      ["СУММАРНАЯ СИЛА", `${Math.round(result.netLongitudinalForceN)} Н`],
    ];
    const colWidth = contentWidth / 2;
    forceItems.forEach(([label, value], index) => {
      const col = index % 2;
      const row = Math.floor(index / 2);
      const itemY = forceY + 25 + row * 25;
      this.add.text(contentX + col * colWidth, itemY, `${label}  `, {
        fontFamily: "monospace", fontSize: "8px", color: "#8297a3",
      });
      this.add.text(contentX + col * colWidth, itemY + 11, value, {
        fontFamily: "Arial, Helvetica, sans-serif", fontSize: "12px", fontStyle: "bold", color: label === "СУММАРНАЯ СИЛА" ? "#d6b879" : "#f3f0e7",
      });
    });

    const noteY = Math.min(y + height - 18, forceY + 82);
    this.add.text(contentX, noteY, "ПРИМЕЧАНИЕ: СЦЕПЛЕНИЕ РАССЧИТЫВАЕТСЯ ПРИБЛИЖЁННО И НЕ ОТКАЛИБРОВАНО ПО ШИННОМУ СТЕНДУ.", {
      fontFamily: "monospace", fontSize: "8px", color: "#738895",
      wordWrap: { width: contentWidth },
    });
  }

  private drawMetricCard(x: number, y: number, width: number, height: number, title: string, value: string, detail: string, accent: number): void {
    const scale = getUiScale(this.scale.width, this.scale.height);
    drawRothmansPanel(this, x, y, width, height, accent);
    this.add.text(x + 10, y + 8, title, {
      fontFamily: "monospace", fontSize: `${Math.max(8, Math.round(8 * scale))}px`, color: "#a3b3bd",
    });
    this.add.text(x + 10, y + 26, value, {
      fontFamily: "Arial, Helvetica, sans-serif", fontSize: `${Math.max(14, Math.round(19 * scale))}px`, fontStyle: "bold", color: "#f3f0e7",
    });
    this.add.text(x + 10, y + height - 13, detail, {
      fontFamily: "monospace", fontSize: `${Math.max(7, Math.round(7 * scale))}px`, color: "#8297a3",
    }).setOrigin(0, 0.5);
  }

  private addSectionLabel(x: number, y: number, text: string): void {
    this.add.text(x, y, text, {
      fontFamily: "monospace", fontSize: "9px", color: "#d6b879", letterSpacing: 0.8,
    });
  }

  private addButton(x: number, y: number, width: number, height: number, label: string, color: number, onClick: () => void): void {
    createRothmansButton(this, {
      x, y, width, height, label, onClick,
      primary: color === COLORS.red || color === COLORS.redBright,
      family: "sans", baseFontSize: 17,
    });
  }

}
