import Phaser from "phaser";
import {
  ENGINE_PART_CATALOG,
  buildVehicleWithParts,
  checkEnginePartCompatibility,
  installEnginePart,
  removeEnginePart,
  summarizeVehicle,
  applyEngineECUSettings,
} from "@rothmans/shared";
import type { EnginePartDefinition } from "@rothmans/shared";
import { loadInstalledPartIds, saveInstalledPartIds } from "../state/vehicleBuildStorage";
import {
  ensureOwnedEngineParts,
  loadCareerEconomy,
  purchaseEnginePart,
} from "../state/careerEconomyStorage";
import { getSelectedVehicle } from "../state/selectedVehicle";
import { loadEngineECUSettings } from "../state/ecuStorage";
import { getButtonHeight } from "../ui/responsive";
import { createRothmansButton, drawRothmansBackground, drawRothmansHeader, drawRothmansPanel } from "../ui/theme";

const COLORS = {
  background: 0x090909,
  panel: 0x1b1b1b,
  panelAlt: 0x242424,
  border: 0x414141,
  red: 0xe32636,
  redBright: 0xff3344,
  gold: 0xb8b8b8,
  text: 0xf3f0e7,
  muted: 0xb6b6b6,
  disabled: 0x70838d,
};

const CATEGORY_LABELS: Record<EnginePartDefinition["category"], string> = {
  turbocharger: "НАДДУВ",
  "fuel-system": "ТОПЛИВНАЯ СИСТЕМА",
  intercooler: "ОХЛАЖДЕНИЕ НАДДУВА",
  camshaft: "ГАЗОРАСПРЕДЕЛЕНИЕ",
  "cylinder-head": "ГОЛОВКА БЛОКА",
  "bottom-end": "НИЖНЯЯ ЧАСТЬ ДВИГАТЕЛЯ",
};

const PART_PRESENTATION: Record<string, { name: string; description: string; effect: string }> = {
  "turbo-gtx2867r": {
    name: "Турбокомпрессор GTX2867R",
    description: "Крупный турбокомпрессор на шарикоподшипниках. Обеспечивает больший расход воздуха на средних и высоких оборотах, но выходит на наддув позднее.",
    effect: "1,25 бар наддува · КПД компрессора 0,77 · более поздний выход на буст",
  },
  "injectors-750cc": {
    name: "Комплект форсунок 750 см³/мин",
    description: "Подобранный комплект форсунок с увеличенным запасом производительности для высокого наддува и обогащённой смеси под нагрузкой.",
    effect: "750 см³/мин на форсунку · штатный предел скважности сохранён",
  },
  "front-mount-intercooler": {
    name: "Фронтальный интеркулер увеличенной производительности",
    description: "Увеличенная площадь теплообмена эффективнее охлаждает наддувочный воздух при длительной нагрузке. Сам по себе интеркулер не создаёт наддув.",
    effect: "Эффективность охлаждения: 0,72 → 0,86",
  },
  "stage-2-camshafts": {
    name: "Распределительные валы, этап 2",
    description: "Увеличенные фазы и подъём клапанов смещают эффективный диапазон наполнения двигателя к более высоким оборотам. Работа на низких оборотах может стать менее ровной.",
    effect: "Фазы 248° / 244° · подъём 10,8 / 10,3 мм · LSA 110°",
  },
  "ported-cylinder-head": {
    name: "Доработанная 16-клапанная ГБЦ",
    description: "Обработка впускных каналов и камер сгорания увеличивает пропускную способность головки блока. Результат зависит от фаз распредвалов и оборотов двигателя.",
    effect: "Контрольный расход: 160 → 185 куб. фут/мин на цилиндр",
  },
  "forged-bottom-end": {
    name: "Кованые поршни и шатуны",
    description: "Кованая поршневая группа и усиленные шатуны повышают расчётный предел механической нагрузки двигателя. Зазоры и калибровка всё равно требуют внимания.",
    effect: "Среднее эффективное давление: 20 → 24 бар",
  },
};

function manufacturerLabel(value: string): string {
  return value.includes("Garrett") ? "Высокопроизводительный узел Garrett" : "Лаборатория деталей Rothmans";
}

export class PartsCatalogScene extends Phaser.Scene {
  private installedPartIds: string[] = [];
  private currentPage = 0;

  constructor() {
    super("PartsCatalogScene");
  }

  create(): void {
    this.installedPartIds = loadInstalledPartIds();
    ensureOwnedEngineParts(this.installedPartIds);
    this.renderLayout();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    });
  }

  private handleResize(): void {
    this.children.removeAll(true);
    this.renderLayout();
  }

  private renderLayout(): void {
    const { width, height } = this.scale;
    const build = buildVehicleWithParts(getSelectedVehicle(), this.installedPartIds);
    build.vehicle.engine = applyEngineECUSettings(build.vehicle.engine, loadEngineECUSettings(build.vehicle.engine));
    const summary = summarizeVehicle(build.vehicle);
    const economy = loadCareerEconomy();
    const isMobileWidth = width < 760;
    const perPage = isMobileWidth ? (height < 540 ? 2 : 3) : ENGINE_PART_CATALOG.length;
    const pageCount = Math.ceil(ENGINE_PART_CATALOG.length / perPage);
    this.currentPage = Phaser.Math.Clamp(this.currentPage, 0, pageCount - 1);

    this.cameras.main.setBackgroundColor(COLORS.background);
    this.drawBackground();
    this.addHeader(width);
    this.addBuildSummary(
      width,
      summary.peakPower.powerHp,
      summary.peakTorque.torqueNm,
      build.addedMassKg,
      build.installedParts.length,
      economy.credits,
    );

    const visibleParts = ENGINE_PART_CATALOG.slice(this.currentPage * perPage, (this.currentPage + 1) * perPage);
    const columns = isMobileWidth ? 1 : 2;
    const margin = isMobileWidth ? 18 : 32;
    const gapX = 14;
    const gapY = 10;
    const cardWidth = (width - margin * 2 - gapX * (columns - 1)) / columns;
    const availableCardHeight = height - (isMobileWidth ? 260 : 250);
    const rows = Math.ceil(visibleParts.length / columns);
    const cardHeight = Phaser.Math.Clamp((availableCardHeight - gapY * (rows - 1)) / rows, isMobileWidth ? 108 : 124, isMobileWidth ? 142 : 158);
    const startY = 150;

    visibleParts.forEach((part, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      this.drawPartCard(
        margin + column * (cardWidth + gapX),
        startY + row * (cardHeight + gapY),
        cardWidth,
        cardHeight,
        part,
        build.installedParts,
        economy.ownedPartIds,
        economy.credits,
      );
    });

    if (pageCount > 1) this.addPagination(width, height, pageCount);
    this.addFooter(width, height);
  }

  private drawBackground(): void {
    drawRothmansBackground(this);
  }

  private addHeader(width: number): void {
    const compact = width < 760;
    drawRothmansHeader(this, "КАТАЛОГ ДЕТАЛЕЙ ДВИГАТЕЛЯ", width, this.scale.height);
    const backWidth = compact ? 126 : 176;
    this.makeButton(
      width - backWidth - 18,
      compact ? 30 : 18,
      backWidth,
      getButtonHeight(width, this.scale.height, compact),
      compact ? "← В ГАРАЖ" : "← НАЗАД В ГАРАЖ",
      false,
      () => this.scene.start("VehicleLabScene"),
    );
  }

  private addBuildSummary(
    width: number,
    peakPowerHp: number,
    peakTorqueNm: number,
    addedMassKg: number,
    installedCount: number,
    credits: number,
  ): void {
    const compact = width < 760;
    const y = 95;
    const summary = compact
      ? `ТЕКУЩАЯ СБОРКА   ${installedCount} ДЕТ.   /   +${addedMassKg.toFixed(1)} кг\n${Math.round(peakPowerHp)} л.с.   ·   ${Math.round(peakTorqueNm)} Н·м\nБАЛАНС   ${credits.toLocaleString("ru-RU")} КРЕД.`
      : `ТЕКУЩАЯ СБОРКА   ${installedCount} / 6 ДЕТ.     •     ${Math.round(peakPowerHp)} л.с.     •     ${Math.round(peakTorqueNm)} Н·м     •     +${addedMassKg.toFixed(1)} кг\nБАЛАНС   ${credits.toLocaleString("ru-RU")} КРЕД.`;
    this.add.text(compact ? 20 : 34, y, summary, {
      fontFamily: "monospace",
      fontSize: compact ? "9px" : "10px",
      color: "#c8c6bc",
      lineSpacing: 5,
      letterSpacing: 0.5,
      wordWrap: { width: width - (compact ? 40 : 68) },
    });
  }

  private drawPartCard(
    x: number,
    y: number,
    width: number,
    height: number,
    part: EnginePartDefinition,
    installedParts: readonly EnginePartDefinition[],
    ownedPartIds: readonly string[],
    credits: number,
  ): void {
    const installed = installedParts.find((item) => item.id === part.id);
    const owned = ownedPartIds.includes(part.id);
    const categoryInstalled = installedParts.find((item) => item.category === part.category);
    const localized = PART_PRESENTATION[part.id] ?? { name: part.name, description: part.description, effect: part.technicalEffect };
    const compatibility = checkEnginePartCompatibility(getSelectedVehicle(), part);
    drawRothmansPanel(this, x, y, width, height, installed ? COLORS.gold : COLORS.red);

    const compact = width < 430;
    const titleWidth = width - (compact ? 34 : 46);
    this.add.text(x + 16, y + 10, localized.name, {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: compact ? "14px" : "16px",
      fontStyle: "bold",
      color: "#f3f0e7",
      wordWrap: { width: titleWidth },
    });
    this.add.text(x + 16, y + 34, `${CATEGORY_LABELS[part.category]}   /   ${manufacturerLabel(part.manufacturer).toUpperCase()}`, {
      fontFamily: "monospace",
      fontSize: "8px",
      color: "#d6b879",
      wordWrap: { width: titleWidth },
    });

    this.add.text(x + 16, y + 52, localized.description, {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: compact ? "10px" : "11px",
      color: "#aeb8b8",
      wordWrap: { width: width - 32, useAdvancedWrap: true },
      lineSpacing: 2,
    });

    const bottomTextY = y + height - 29;
    this.add.text(x + 16, bottomTextY, `${localized.effect}   /   МАССА +${part.weightDeltaKg.toFixed(1)} кг`, {
      fontFamily: "monospace",
      fontSize: compact ? "8px" : "9px",
      color: "#a3b3bd",
      wordWrap: { width: Math.max(100, width - 175) },
    });
    this.add.text(x + 16, y + height - 12, `СПРАВОЧНАЯ ЦЕНА  ${part.referencePriceCredits.toLocaleString("ru-RU")} КРЕД.`, {
      fontFamily: "monospace",
      fontSize: "8px",
      color: "#738895",
    }).setOrigin(0, 1);

    const buttonWidth = compact ? 116 : 132;
    const buttonHeight = compact ? 40 : 38;
    const buttonLabel = installed
      ? "СНЯТЬ"
      : owned
        ? (categoryInstalled ? "ЗАМЕНИТЬ" : "УСТАНОВИТЬ")
        : "КУПИТЬ";
    const canAfford = credits >= part.referencePriceCredits;
    const canUseButton = compatibility.compatible && (owned || canAfford);
    const button = this.makeButton(
      x + width - buttonWidth - 12,
      y + height - buttonHeight - 6,
      buttonWidth,
      buttonHeight,
      installed ? "СНЯТЬ" : buttonLabel,
      installed ? false : canUseButton,
      () => {
        if (installed) {
          this.installedPartIds = removeEnginePart(this.installedPartIds, part.id);
        } else {
          if (!owned) {
            const purchase = purchaseEnginePart(part.id);
            if (!purchase.success) {
              this.renderLayout();
              return;
            }
          }
          this.installedPartIds = installEnginePart(getSelectedVehicle(), this.installedPartIds, part.id);
        }
        saveInstalledPartIds(this.installedPartIds);
        this.renderLayout();
      },
      installed !== undefined || canUseButton,
    );
    if (!canUseButton) button.setAlpha(0.45);
    if (!compatibility.compatible) {
      this.add.text(x + width - 14, y + 12, "НЕСОВМЕСТИМО", {
        fontFamily: "monospace",
        fontSize: "8px",
        color: "#d17a76",
      }).setOrigin(1, 0);
    } else if (installed) {
      this.add.text(x + width - 14, y + 12, "УСТАНОВЛЕНО", {
        fontFamily: "monospace",
        fontSize: "8px",
        color: "#c7b77e",
      }).setOrigin(1, 0);
    } else if (!owned && !canAfford) {
      this.add.text(x + width - 14, y + 12, "НЕ ХВАТАЕТ КРЕДИТОВ", {
        fontFamily: "monospace",
        fontSize: "8px",
        color: "#d17a76",
      }).setOrigin(1, 0);
    } else if (owned) {
      this.add.text(x + width - 14, y + 12, "В НАЛИЧИИ", {
        fontFamily: "monospace",
        fontSize: "8px",
        color: "#c7b77e",
      }).setOrigin(1, 0);
    }
  }

  private makeButton(
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    primary: boolean,
    onClick: () => void,
    enabled = true,
  ): Phaser.GameObjects.Container {
    return createRothmansButton(this, {
      x, y, width, height, label, primary, enabled, onClick,
      family: "sans", baseFontSize: 17,
    });
  }

  private addPagination(width: number, height: number, pageCount: number): void {
    const buttonHeight = getButtonHeight(width, height, width < 760);
    const y = height - buttonHeight - 24;
    const buttonWidth = 112;
    this.makeButton(20, y, buttonWidth, buttonHeight, "НАЗАД", false, () => {
      this.currentPage = Math.max(0, this.currentPage - 1);
      this.children.removeAll(true);
      this.renderLayout();
    }, this.currentPage > 0);
    this.add.text(width / 2, y, `СТРАНИЦА ${this.currentPage + 1} / ${pageCount}`, {
      fontFamily: "monospace",
      fontSize: "8px",
      color: "#a3b3bd",
    }).setOrigin(0.5);
    this.makeButton(width - buttonWidth - 20, y, buttonWidth, buttonHeight, "ДАЛЕЕ", true, () => {
      this.currentPage = Math.min(pageCount - 1, this.currentPage + 1);
      this.children.removeAll(true);
      this.renderLayout();
    }, this.currentPage < pageCount - 1);
  }

  private addFooter(width: number, height: number): void {
    this.add.text(width / 2, height - 18, "ПОКУПКА СПИСЫВАЕТ КРЕДИТЫ  /  СНЯТЫЕ ДЕТАЛИ ОСТАЮТСЯ В НАЛИЧИИ", {
      fontFamily: "monospace",
      fontSize: width < 760 ? "6px" : "8px",
      color: "#738895",
      letterSpacing: 0.4,
    }).setOrigin(0.5, 0.5);
  }
}
