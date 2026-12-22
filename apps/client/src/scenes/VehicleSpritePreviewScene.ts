import Phaser from "phaser";
import { VEHICLE_CATALOG } from "@rothmans/shared";
import { addVehicleSprite, preloadVehicleSprites, VEHICLE_SPRITE_ASSETS } from "../assets/vehicleSprites";
import { createRothmansButton, drawRothmansBackground, drawRothmansHeader, drawRothmansPanel } from "../ui/theme";

const SPRITE_INFO: Record<string, { direction: string; note: string }> = {
  "dacia-duster-i-k9k": { direction: "ПЕРЕДНЯЯ ЧАСТЬ СПРАВА", note: "КРОССОВЕР · 5-ДВЕРНЫЙ КУЗОВ" },
  "mercedes-w202-c180-m111": { direction: "ПЕРЕДНЯЯ ЧАСТЬ СПРАВА", note: "СЕДАН · ЗАДНИЙ ПРИВОД" },
  "bmw-e39-520i-m54b22": { direction: "ПЕРЕДНЯЯ ЧАСТЬ СПРАВА", note: "СЕДАН · ЗАДНИЙ ПРИВОД" },
  "toyota-corolla-e120-3zzfe": { direction: "ПЕРЕДНЯЯ ЧАСТЬ СПРАВА", note: "ХЭТЧБЕК · ПЕРЕДНИЙ ПРИВОД" },
};

export class VehicleSpritePreviewScene extends Phaser.Scene {
  constructor() { super("VehicleSpritePreviewScene"); }

  preload(): void {
    preloadVehicleSprites(this);
  }

  create(): void {
    this.render();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.render, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off(Phaser.Scale.Events.RESIZE, this.render, this));
  }

  private render = (): void => {
    this.children.removeAll(true);
    const { width, height } = this.scale;
    drawRothmansBackground(this);
    drawRothmansHeader(this, "ГОНОЧНЫЕ СПРАЙТЫ · ПРЕДПРОСМОТР", width, height, "4 ПОЛЬЗОВАТЕЛЬСКИХ PNG");

    const compact = width < 760;
    const margin = compact ? 12 : 28;
    const top = 104;
    const bottom = 58;
    const gap = 12;
    const columns = compact ? 1 : 2;
    const rows = Math.ceil(VEHICLE_CATALOG.length / columns);
    const cardWidth = (width - margin * 2 - gap * (columns - 1)) / columns;
    const cardHeight = Math.max(112, (height - top - bottom - gap * (rows - 1)) / rows);

    VEHICLE_CATALOG.forEach((vehicle, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const x = margin + column * (cardWidth + gap);
      const y = top + row * (cardHeight + gap);
      drawRothmansPanel(this, x, y, cardWidth, cardHeight, 0xe32636);

      const titleX = x + 14;
      const titleY = y + 10;
      const imageAreaWidth = Math.min(cardWidth * (compact ? 0.46 : 0.55), compact ? 190 : 340);
      const imageAreaHeight = Math.min(cardHeight - 42, compact ? 72 : 112);
      const imageCenterX = x + imageAreaWidth / 2 + 10;
      const imageCenterY = y + 25 + imageAreaHeight / 2;
      this.add.rectangle(imageCenterX, imageCenterY, imageAreaWidth, imageAreaHeight, 0x090b0d, 0.55)
        .setStrokeStyle(1, 0x34383d, 0.8);

      const image = addVehicleSprite(this, vehicle.id, imageCenterX, imageCenterY, imageAreaWidth - 12, imageAreaHeight - 10);
      const detailX = x + imageAreaWidth + 28;
      const detailWidth = Math.max(100, cardWidth - imageAreaWidth - 42);

      this.add.text(titleX, titleY, vehicle.displayName, {
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: compact ? "14px" : "18px",
        fontStyle: "bold",
        color: "#f3f0e7",
        wordWrap: { width: cardWidth - 26 },
        maxLines: 1,
      });

      const asset = VEHICLE_SPRITE_ASSETS[vehicle.id as keyof typeof VEHICLE_SPRITE_ASSETS];
      const status = image ? "PNG ЗАГРУЖЕН" : `ФАЙЛ НЕ НАЙДЕН: ${asset?.file ?? "unknown"}`;
      this.add.text(detailX, y + 37, status, {
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: compact ? "9px" : "11px",
        fontStyle: "bold",
        color: image ? "#83c99a" : "#ef5260",
        wordWrap: { width: detailWidth },
      });

      const info = SPRITE_INFO[vehicle.id];
      this.add.text(detailX, y + 55, `${info?.direction ?? "БОКОВОЙ ПРОФИЛЬ"}\n${info?.note ?? "ГОНОЧНЫЙ СПРАЙТ"}\nМАСШТАБ: ПРОПОРЦИИ СОХРАНЕНЫ`, {
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: compact ? "9px" : "11px",
        color: "#c4cbd0",
        lineSpacing: 3,
        wordWrap: { width: detailWidth },
        maxLines: 4,
      });

      if (!image) {
        this.add.text(imageCenterX, imageCenterY, "НЕТ PNG", {
          fontFamily: "Arial, Helvetica, sans-serif", fontSize: "12px", color: "#ef5260", fontStyle: "bold",
        }).setOrigin(0.5);
      }
    });

    createRothmansButton(this, {
      x: margin, y: height - 46, width: 138, height: 32,
      label: "НАЗАД В ГАРАЖ", accessibleLabel: "Вернуться в гараж", primary: false,
      onClick: () => this.scene.start("GarageScene"), family: "sans", baseFontSize: 13,
    });
    this.add.text(width - margin, height - 37, "ЭТО ПРЕДПРОСМОТР ГРАФИКИ · ФИЗИКА ЗАЕЗДА ПОДКЛЮЧАЕТСЯ ОТДЕЛЬНО", {
      fontFamily: "Arial, Helvetica, sans-serif", fontSize: compact ? "7px" : "9px", color: "#858b90",
      wordWrap: { width: Math.max(100, width - margin * 2 - 160) },
    }).setOrigin(1, 0.5);
  };
}
