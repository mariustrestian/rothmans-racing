/** Keep the Phaser canvas UI legible from small phones to desktop monitors. */
export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

export function getUiScale(width: number, height: number): number {
  const safeWidth = Math.max(320, width);
  const safeHeight = Math.max(320, height);
  const referenceScale = Math.min(safeWidth / 1280, safeHeight / 720);
  return clamp(referenceScale, 0.62, 1.45);
}

/** Font sizing accounts for Cyrillic glyph width and the true inner button width. */
export function getButtonFontSize(
  label: string,
  buttonWidth: number,
  canvasWidth: number,
  canvasHeight: number,
  family: "sans" | "mono" = "sans",
  baseSize = 18,
): number {
  const scale = getUiScale(canvasWidth, canvasHeight);
  const preferred = clamp(baseSize * scale, 13, 22);
  const averageGlyphWidth = family === "mono" ? 0.64 : 0.56;
  // Very narrow navigation buttons need less side padding so short Russian labels
  // remain legible without overflowing their touch targets.
  const horizontalPadding = buttonWidth < 90 ? 10 : Math.max(20, 26 * scale);
  const widthLimited = (buttonWidth - horizontalPadding) /
    Math.max(1, label.length * averageGlyphWidth);
  const minimumReadable = buttonWidth < 112 ? 12 : 13;
  return Math.round(clamp(Math.min(preferred, widthLimited), minimumReadable, 23));
}

/** Touch targets stay comfortably tappable on mobile. */
export function getButtonHeight(canvasWidth: number, canvasHeight: number, compact = false): number {
  const scale = getUiScale(canvasWidth, canvasHeight);
  const preferred = (compact ? 56 : 50) * scale;
  return Math.round(clamp(preferred, compact ? 48 : 44, compact ? 64 : 60));
}
