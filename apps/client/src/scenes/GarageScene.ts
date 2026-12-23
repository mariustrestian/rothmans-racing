import Phaser from "phaser";
import { VEHICLE_CATALOG } from "@rothmans/shared";
import { saveSelectedVehicleId, loadSelectedVehicleId } from "../state/selectedVehicle";
import { drawRothmansBackground, drawRothmansHeader, drawRothmansPanel, createRothmansButton } from "../ui/theme";
import { addVehicleSprite, preloadVehicleSprites } from "../assets/vehicleSprites";
import { loadCareerEconomy } from "../state/careerEconomyStorage";

type VehicleDetails = {
  engine: string;
  power: string;
  torque: string;
  gearbox: string;
  color: string;
  paint: number;
};

const details: Record<string, VehicleDetails> = {
  "dacia-duster-i-k9k": { engine: "1.5 dCi K9K · турбодизель", power: "90 л. с.", torque: "200 Н·м", gearbox: "5-ступ. МКПП · передний привод", color: "Тёмно-золотистый", paint: 0x96713b },
  "mercedes-w202-c180-m111": { engine: "1.8 M111 E18 · атмосферный бензин", power: "122 л. с.", torque: "170 Н·м", gearbox: "5-ступ. МКПП · задний привод", color: "Чёрный", paint: 0x151719 },
  "bmw-e39-520i-m54b22": { engine: "2.2 M54B22 · атмосферный бензин", power: "170 л. с.", torque: "210 Н·м", gearbox: "5-ступ. АКПП · задний привод", color: "Серебристый", paint: 0xaeb4ba },
  "toyota-corolla-e120-3zzfe": { engine: "1.6 3ZZ-FE · атмосферный бензин", power: "110 л. с.", torque: "150 Н·м", gearbox: "5-ступ. МКПП · передний привод", color: "Серебристый", paint: 0xb8bdc2 },
};

const BODY_PROFILES: Record<string, number[][]> = {
  // Duster: high roof, upright rear, tall bonnet and raised ride height.
  "dacia-duster-i-k9k": [[12, 78], [16, 64], [34, 49], [54, 47], [76, 20], [164, 20], [184, 47], [222, 51], [246, 67], [250, 88], [238, 94], [18, 94]],
  // W202: long, low three-box sedan with a distinct boot and bonnet.
  "mercedes-w202-c180-m111": [[10, 78], [20, 65], [49, 60], [76, 48], [94, 29], [159, 29], [183, 52], [222, 56], [249, 69], [252, 88], [12, 90]],
  // E39: longer wheelbase, extended bonnet and rounded cabin.
  "bmw-e39-520i-m54b22": [[9, 78], [20, 64], [53, 59], [80, 43], [102, 28], [166, 30], [187, 51], [224, 55], [250, 69], [253, 88], [12, 90]],
  // E120 hatchback: short rear overhang and taller, compact cabin.
  "toyota-corolla-e120-3zzfe": [[12, 78], [18, 64], [43, 54], [58, 27], [143, 24], [171, 43], [188, 55], [227, 59], [248, 72], [247, 90], [14, 92]],
};

const WINDOW_PROFILES: Record<string, number[][][]> = {
  "dacia-duster-i-k9k": [
    [[57, 48], [78, 25], [104, 25], [101, 49]],
    [[111, 25], [158, 25], [178, 49], [109, 49]],
  ],
  "mercedes-w202-c180-m111": [
    [[66, 55], [84, 34], [106, 34], [105, 54]],
    [[112, 34], [157, 34], [176, 54], [111, 54]],
  ],
  "bmw-e39-520i-m54b22": [
    [[72, 55], [104, 33], [119, 33], [117, 55]],
    [[125, 33], [164, 34], [183, 55], [123, 55]],
  ],
  "toyota-corolla-e120-3zzfe": [
    [[54, 53], [64, 30], [101, 28], [99, 53]],
    [[107, 28], [140, 28], [167, 52], [105, 53]],
  ],
};

export class GarageScene extends Phaser.Scene {
  constructor() { super("GarageScene"); }

  preload(): void {
    // Reuse the exact user-provided transparent PNGs used by the sprite preview.
    preloadVehicleSprites(this);
  }

  create(): void {
    this.render();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.render, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off(Phaser.Scale.Events.RESIZE, this.render, this));
  }

  private render(): void {
    this.children.removeAll(true);
    const { width, height } = this.scale;
    drawRothmansBackground(this);
    drawRothmansHeader(this, "ГАРАЖ · ВЫБОР АВТОМОБИЛЯ", width, height, "4 ЗАВОДСКИЕ КОНФИГУРАЦИИ");

    const compact = width < 760;
    const margin = compact ? 12 : 28;
    const top = 104;
    const gap = 12;
    const columns = compact ? 1 : 2;
    const cardW = (width - margin * 2 - gap * (columns - 1)) / columns;
    const availableCardHeight = (height - top - 66 - gap * (compact ? 3 : 1)) / (compact ? 4 : 2);
    const cardH = Math.max(compact ? 142 : 176, Math.min(compact ? 180 : 245, availableCardHeight));
    const selected = loadSelectedVehicleId();
    const career = loadCareerEconomy();
    this.add.text(margin, 82,
      `БАЛАНС ${career.credits.toLocaleString("ru-RU")} КРЕД.   ·   ЗАЕЗДЫ ${career.completedRaces}   ·   ПОБЕДЫ ${career.wins}`,
      {
        fontFamily: "monospace",
        fontSize: compact ? "8px" : "10px",
        color: "#c4cbd0",
      });

    VEHICLE_CATALOG.forEach((vehicle, i) => {
      const col = i % columns;
      const row = Math.floor(i / columns);
      const x = margin + col * (cardW + gap);
      const y = top + row * (cardH + gap);
      const spec = details[vehicle.id];
      if (!spec) return;
      const active = selected === vehicle.id;
      drawRothmansPanel(this, x, y, cardW, cardH, active ? 0xe32636 : 0x8f202b);

      const previewW = compact ? Math.min(104, cardW * 0.30) : Math.min(170, cardW * 0.29);
      const previewX = x + 12 + previewW / 2;
      const previewY = y + cardH * 0.53;
      const previewH = Math.min(cardH * 0.62, 112);
      this.add.rectangle(previewX, previewY, previewW, previewH, 0x080a0c, 0.28)
        .setStrokeStyle(1, 0x3c4248, 0.45);
      this.add.ellipse(previewX, previewY + previewH * 0.34, previewW * 0.76, Math.max(4, previewH * 0.07), 0x000000, 0.38);

      // Prefer the real user PNG. Keep the previous vector illustration as a visible fallback
      // if the local asset has not been downloaded yet.
      const racingSprite = addVehicleSprite(
        this,
        vehicle.id,
        previewX,
        previewY,
        Math.max(40, previewW - 10),
        Math.max(30, previewH - 10),
      );
      if (!racingSprite) {
        this.drawCarIllustration(previewX, previewY, previewW, previewH, vehicle.id, spec.paint);
        this.add.text(previewX, previewY + previewH / 2 - 7, "PNG НЕ НАЙДЕН", {
          fontFamily: "Arial, Helvetica, sans-serif",
          fontSize: "8px",
          fontStyle: "bold",
          color: "#ef5260",
          backgroundColor: "#090b0d",
          padding: { x: 3, y: 2 },
        }).setOrigin(0.5);
      } else {
        racingSprite.setDepth(2);
      }

      const textX = x + previewW + 24;
      const textW = Math.max(90, cardW - previewW - 36);
      this.add.text(textX, y + 13, vehicle.displayName, {
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: compact ? "15px" : "20px",
        fontStyle: "bold",
        color: "#f3f0e7",
        wordWrap: { width: textW },
        maxLines: 2,
      });

      const info = `${spec.engine}\n${spec.power}  ·  ${spec.torque}\n${spec.gearbox}\nЗаводской цвет: ${spec.color}`;
      this.add.text(textX, y + (compact ? 52 : 61), info, {
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: compact ? "10px" : "12px",
        color: "#c4cbd0",
        lineSpacing: 4,
        wordWrap: { width: textW },
        maxLines: 5,
      });

      createRothmansButton(this, {
        x: textX,
        y: y + cardH - 43,
        width: Math.min(textW, 210),
        height: 32,
        label: active ? "ВЫБРАНО" : "ВЫБРАТЬ",
        accessibleLabel: `Выбрать ${vehicle.displayName}`,
        primary: !active,
        onClick: () => { saveSelectedVehicleId(vehicle.id); this.scene.start("VehicleLabScene"); },
        family: "sans",
        baseFontSize: 14,
      });

      if (active) {
        this.add.text(x + cardW - 12, y + 13, "В ГАРАЖЕ", {
          fontFamily: "Arial, Helvetica, sans-serif", fontSize: "10px", color: "#ef5260",
        }).setOrigin(1, 0);
      }
    });

    const buttonY = height - 46;
    if (compact) {
      const buttonGap = 4;
      const buttonW = (width - margin * 2 - buttonGap * 3) / 4;
      const actions = [
        { label: "НАЗАД", onClick: () => this.scene.start("MainMenuScene"), primary: false },
        { label: "500 М", onClick: () => this.scene.start("RacingScene", { distanceM: 500 }), primary: true },
        { label: "1000 М", onClick: () => this.scene.start("RacingScene", { distanceM: 1_000 }), primary: true },
        { label: "КЛАВИШИ", onClick: () => this.scene.start("ControlsScene"), primary: false },
      ];
      actions.forEach((action, index) => createRothmansButton(this, {
        x: margin + index * (buttonW + buttonGap),
        y: buttonY,
        width: buttonW,
        height: 32,
        label: action.label,
        primary: action.primary,
        onClick: action.onClick,
        family: "sans",
        baseFontSize: 12,
      }));
    } else {
      createRothmansButton(this, {
        x: margin, y: buttonY, width: 110, height: 32,
        label: "НАЗАД", accessibleLabel: "Вернуться в меню", primary: false,
        onClick: () => this.scene.start("MainMenuScene"), family: "sans", baseFontSize: 14,
      });
      createRothmansButton(this, {
        x: width / 2 - 130, y: buttonY, width: 120, height: 32,
        label: "ЗАЕЗД 500 М", primary: true,
        onClick: () => this.scene.start("RacingScene", { distanceM: 500 }), family: "sans", baseFontSize: 13,
      });
      createRothmansButton(this, {
        x: width / 2 + 10, y: buttonY, width: 120, height: 32,
        label: "ЗАЕЗД 1000 М", primary: true,
        onClick: () => this.scene.start("RacingScene", { distanceM: 1_000 }), family: "sans", baseFontSize: 13,
      });
      createRothmansButton(this, {
        x: width - margin - 130, y: buttonY, width: 130, height: 32,
        label: "УПРАВЛЕНИЕ", primary: false,
        onClick: () => this.scene.start("ControlsScene"), family: "sans", baseFontSize: 13,
      });
    }
  }

  /** Draws a normalized 260×120 side-view illustration, fitted without stretching. */
  private drawCarIllustration(centerX: number, centerY: number, viewportW: number, viewportH: number, vehicleId: string, paint: number): void {
    const profile = BODY_PROFILES[vehicleId];
    const windows = WINDOW_PROFILES[vehicleId];
    if (!profile || !windows) return;

    const designW = 260;
    const designH = 120;
    const fit = Math.max(0.01, Math.min(viewportW / designW, viewportH / designH));
    const point = (px: number, py: number): Phaser.Math.Vector2 =>
      new Phaser.Math.Vector2(centerX + (px - designW / 2) * fit, centerY + (py - designH / 2) * fit);
    const polygon = (points: number[][], color: number, alpha = 1): void => {
      const transformed = points.map(([px, py]) => point(px!, py!));
      const g = this.add.graphics();
      g.fillStyle(color, alpha).fillPoints(transformed, true);
    };
    const line = (x1: number, y1: number, x2: number, y2: number, color: number, thickness = 1, alpha = 1): void => {
      const a = point(x1, y1);
      const b = point(x2, y2);
      this.add.graphics().lineStyle(Math.max(0.7, thickness * fit), color, alpha).lineBetween(a.x, a.y, b.x, b.y);
    };

    const darken = (value: number, factor: number): number => {
      const r = Math.round(((value >> 16) & 0xff) * factor);
      const g = Math.round(((value >> 8) & 0xff) * factor);
      const b = Math.round((value & 0xff) * factor);
      return (r << 16) | (g << 8) | b;
    };

    // Ground shadow and chassis/body.
    const shadow = this.add.graphics();
    shadow.fillStyle(0x000000, 0.42).fillEllipse(centerX, centerY + 43 * fit, 224 * fit, 11 * fit);
    polygon(profile, paint);
    polygon(profile.slice(1, 7).map(([px, py]) => [px!, py! + 2]), darken(paint, 1.12), 0.28);

    // Glazing, separated front/rear door windows and pillars.
    windows.forEach((windowShape) => polygon(windowShape, 0x20272b));
    const glassHighlight = vehicleId === "dacia-duster-i-k9k" ? 36 : 32;
    line(116, glassHighlight, 116, 54, 0x78838b, 1.15, 0.75);
    line(105, 55, 181, 55, 0x343b40, 1.1, 0.95);

    // Body crease, sills and model-specific trim.
    line(22, 69, 238, vehicleId.includes("duster") ? 70 : 68, 0xffffff, 0.8, 0.28);
    line(25, 87, 235, 87, darken(paint, 0.55), 1.8, 0.85);
    line(125, 57, 125, 83, darken(paint, 0.48), 1, 0.9);
    line(183, 57, 183, 83, darken(paint, 0.48), 1, 0.9);
    line(121, 77, 138, 77, 0xd6d6d6, 1.1, 0.8);
    line(178, 77, 195, 77, 0xd6d6d6, 1.1, 0.8);

    // Distinctive front/rear fascia and lamps.
    const fascia = this.add.graphics();
    fascia.fillStyle(0x111416, 0.95).fillRoundedRect(point(239, 70).x, point(239, 70).y, 5 * fit, 11 * fit, 1.5 * fit);
    fascia.fillStyle(0xd9dce0, 0.95).fillRoundedRect(point(18, 68).x, point(18, 68).y, 5 * fit, 9 * fit, 1.5 * fit);
    line(238, 82, 248, 82, 0x9b202a, 2.1, 0.95);
    line(13, 81, 20, 81, 0xe32636, 1.8, 0.95);

    if (vehicleId === "dacia-duster-i-k9k") {
      line(78, 17, 166, 17, 0x1b1d1f, 2.2, 0.95); // roof rails
      line(80, 14, 166, 14, 0xa5a9ad, 0.8, 0.6);
      line(235, 72, 247, 72, 0xc4c8cd, 2.2, 0.9);
      line(26, 89, 245, 89, 0x24272a, 2.8, 0.9); // dark SUV cladding
    } else if (vehicleId === "mercedes-w202-c180-m111") {
      line(232, 68, 247, 70, 0xbfc4c8, 1.9, 0.95);
      line(18, 69, 29, 69, 0xb5222a, 2, 0.9);
      line(78, 57, 185, 57, 0x9ba1a5, 0.7, 0.6);
    } else if (vehicleId === "bmw-e39-520i-m54b22") {
      line(236, 69, 248, 71, 0xc5c9cd, 2.2, 0.95);
      line(10, 70, 21, 70, 0xe32636, 1.8, 0.9);
      line(226, 73, 241, 73, 0x777f86, 1.2, 0.9); // kidney grille hint
    } else {
      line(238, 71, 248, 73, 0xc5c9cd, 2, 0.95);
      line(12, 68, 21, 68, 0xe32636, 1.8, 0.9);
      line(70, 22, 145, 21, 0xffffff, 0.8, 0.24);
    }

    // Wheels are drawn last so they sit naturally over the lower body line.
    const wheelCenters = [[64, 86], [202, 86]] as const;
    for (const [wx, wy] of wheelCenters) {
      const wheel = this.add.graphics();
      const cx = point(wx, wy).x;
      const cy = point(wx, wy).y;
      const radius = 19.5 * fit;
      wheel.fillStyle(0x090a0b, 1).fillCircle(cx, cy, radius);
      wheel.lineStyle(Math.max(0.8, 1.6 * fit), 0x555b60, 0.95).strokeCircle(cx, cy, radius * 0.83);
      wheel.fillStyle(0x858c91, 1).fillCircle(cx, cy, radius * 0.62);
      wheel.fillStyle(0x252a2e, 1).fillCircle(cx, cy, radius * 0.45);
      wheel.lineStyle(Math.max(0.7, 1.5 * fit), 0xd4d7da, 0.9);
      for (let spoke = 0; spoke < 5; spoke += 1) {
        const angle = (Math.PI * 2 * spoke) / 5 - Math.PI / 2;
        wheel.lineBetween(cx, cy, cx + Math.cos(angle) * radius * 0.55, cy + Math.sin(angle) * radius * 0.55);
      }
      wheel.fillStyle(0xbec3c7, 1).fillCircle(cx, cy, radius * 0.13);
    }
  }
}
