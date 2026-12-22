import Phaser from "phaser";
import { getButtonFontSize, getUiScale } from "./responsive";

/** Shared visual language for the whole Rothmans Racing interface. */
export const ROTHMANS_THEME = {
  background: 0x090909,
  panel: 0x1b1b1b,
  panelRaised: 0x242424,
  panelInset: 0x111111,
  border: 0x414141,
  borderSoft: 0x303030,
  red: 0xe32636,
  redBright: 0xff3344,
  redHover: 0xc91d2b,
  blue: 0xe32636,
  blueDeep: 0x65131c,
  brass: 0xb8b8b8,
  ivory: 0xf3f0e7,
  muted: 0xb6b6b6,
  dim: 0x777777,
  green: 0x80b99a,
  warning: 0xd7a15f,
  grid: 0x303030,
} as const;

export function drawRothmansBackground(scene: Phaser.Scene): void {
  const { width, height } = scene.scale;
  const g = scene.add.graphics();
  g.fillStyle(ROTHMANS_THEME.background, 1).fillRect(0, 0, width, height);
  g.fillStyle(0x151515, 0.48).fillRect(width * 0.48, 82, width * 0.52, Math.max(0, height - 82));
  g.fillStyle(0x07101a, 0.12).fillRect(0, 82, width, Math.max(0, height - 82));
  g.lineStyle(1, ROTHMANS_THEME.grid, 0.18);
  for (let x = 0; x < width; x += 72) g.lineBetween(x, 82, x, height);
  for (let y = 100; y < height; y += 72) g.lineBetween(0, y, width, y);

  g.fillStyle(ROTHMANS_THEME.panel, 0.98).fillRect(0, 0, width, 82);
  g.fillStyle(ROTHMANS_THEME.red, 1).fillRect(0, 0, 5, height);
  g.fillStyle(ROTHMANS_THEME.blue, 0.95).fillRect(22, 80, Math.max(54, Math.min(110, width * 0.09)), 2);
  g.fillStyle(ROTHMANS_THEME.ivory, 0.85).fillRect(22 + Math.max(54, Math.min(110, width * 0.09)) + 4, 80, 28, 2);
  g.fillStyle(ROTHMANS_THEME.redBright, 0.95).fillRect(22 + Math.max(54, Math.min(110, width * 0.09)) + 36, 80, 20, 2);

  g.lineStyle(1, ROTHMANS_THEME.blue, 0.12);
  const startX = Math.max(width * 0.72, 0);
  for (let i = 0; i < 7; i += 1) {
    const x = startX + i * 22;
    g.lineBetween(x, 82, Math.min(width, x + 110), 82 + Math.min(110, height - 82));
  }
}

export function drawRothmansHeader(
  scene: Phaser.Scene,
  section: string,
  width: number,
  height: number,
  rightLabel?: string,
): void {
  const scale = getUiScale(width, height);
  const compact = width < 760;
  const left = compact ? 18 : 30;
  scene.add.text(left, 10, "ROTHMANS RACING", {
    fontFamily: "Arial, Helvetica, sans-serif",
    fontSize: `${Math.max(16, Math.round(22 * scale))}px`,
    fontStyle: "bold",
    color: "#f3f0e7",
    letterSpacing: 2.1 * scale,
  });
  scene.add.text(left + 2, 45, section.toLocaleUpperCase("ru-RU"), {
    fontFamily: "Arial, Helvetica, sans-serif",
    fontSize: `${Math.max(9, Math.round(10 * scale))}px`,
    fontStyle: "bold",
    color: "#b8b8b8",
    letterSpacing: 0.8 * scale,
  });
  if (rightLabel && width >= 760) {
    scene.add.text(width - 28, 36, rightLabel, {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: `${Math.max(9, Math.round(9 * scale))}px`,
      color: "#b6b6b6",
      letterSpacing: 0.5 * scale,
    }).setOrigin(1, 0.5);
  }
}

/** Rounded surface with a restrained shadow, border and racing-colour accent. */
export function drawRothmansPanel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  height: number,
  accent: number = ROTHMANS_THEME.red,
): void {
  const g = scene.add.graphics();
  g.fillStyle(0x02080e, 0.34).fillRoundedRect(x + 2, y + 4, width, height, 7);
  g.fillStyle(ROTHMANS_THEME.panel, 1).fillRoundedRect(x, y, width, height, 7);
  g.lineStyle(1, ROTHMANS_THEME.border, 0.95).strokeRoundedRect(x, y, width, height, 7);
  g.fillStyle(accent, 1).fillRoundedRect(x, y + 9, 3, Math.max(0, height - 18), 1.5);
}

/** Smaller inset surface used for rows, telemetry cards and control wells. */
export function drawRothmansTile(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  height: number,
  fill = ROTHMANS_THEME.panelInset,
  border = ROTHMANS_THEME.borderSoft,
): void {
  const g = scene.add.graphics();
  g.fillStyle(fill, 1).fillRoundedRect(x, y, width, height, 5);
  g.lineStyle(1, border, 0.9).strokeRoundedRect(x, y, width, height, 5);
}

export interface RothmansButtonOptions {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  onClick?: () => void;
  primary?: boolean;
  enabled?: boolean;
  family?: "sans" | "mono";
  baseFontSize?: number;
  accessibleLabel?: string;
}

/** Shared rounded button; all screens use the same hit target, typography and hover state. */
export function createRothmansButton(
  scene: Phaser.Scene,
  options: RothmansButtonOptions,
): Phaser.GameObjects.Container {
  const {
    x, y, width, height, label, onClick,
    primary = false, enabled = true, family = "sans", baseFontSize = 18, accessibleLabel,
  } = options;
  const scale = getUiScale(scene.scale.width, scene.scale.height);
  const fontSize = getButtonFontSize(label, width, scene.scale.width, scene.scale.height, family, baseFontSize);
  const background = scene.add.graphics();
  const paint = (hovered: boolean): void => {
    background.clear();
    const fill = !enabled
      ? ROTHMANS_THEME.panelInset
      : primary
        ? (hovered ? ROTHMANS_THEME.redHover : ROTHMANS_THEME.red)
        : (hovered ? ROTHMANS_THEME.blueDeep : ROTHMANS_THEME.panelRaised);
    const border = primary ? ROTHMANS_THEME.redBright : ROTHMANS_THEME.border;
    background.fillStyle(fill, 1).fillRoundedRect(-width / 2, -height / 2, width, height, 6 * scale);
    background.lineStyle(1, border, enabled ? 1 : 0.45)
      .strokeRoundedRect(-width / 2, -height / 2, width, height, 6 * scale);
    background.fillStyle(primary ? ROTHMANS_THEME.ivory : ROTHMANS_THEME.blue, enabled ? 0.95 : 0.3)
      .fillRoundedRect(-width / 2 + 2, -height / 2 + 5, 3, Math.max(0, height - 10), 1.5);
  };
  paint(false);
  const text = scene.add.text(0, 0, label, {
    fontFamily: family === "mono" ? "monospace" : "Arial, Helvetica, sans-serif",
    fontSize: `${fontSize}px`,
    fontStyle: "bold",
    color: enabled ? "#f3f0e7" : "#777777",
    align: "center",
    letterSpacing: family === "mono" ? 0.25 : 0.15,
  }).setOrigin(0.5);
  if (accessibleLabel) text.setData("accessibleLabel", accessibleLabel);
  const container = scene.add.container(x + width / 2, y + height / 2, [background, text]);
  container.setSize(width, height);
  if (enabled && onClick) {
    container.setInteractive({ useHandCursor: true });
    container.on("pointerover", () => paint(true));
    container.on("pointerout", () => paint(false));
    container.on("pointerdown", onClick);
  }
  return container;
}

export function formatRuNumber(value: number, maximumFractionDigits = 0): string {
  return value.toLocaleString("ru-RU", { maximumFractionDigits });
}
