import Phaser from "phaser";
import {
  DEFAULT_CONTROL_BINDINGS,
  formatKeyCode,
  loadControlBindings,
  RACE_ACTIONS,
  RACE_ACTION_LABELS,
  saveControlBindings,
  type ControlBindings,
  type RaceAction,
} from "../state/controlBindings";
import { createRothmansButton, drawRothmansBackground, drawRothmansHeader, drawRothmansPanel } from "../ui/theme";

export class ControlsScene extends Phaser.Scene {
  private bindings: ControlBindings = { ...DEFAULT_CONTROL_BINDINGS };
  private capturingAction: RaceAction | null = null;
  private hintText?: Phaser.GameObjects.Text;

  constructor() {
    super("ControlsScene");
  }

  create(): void {
    this.bindings = loadControlBindings();
    this.renderLayout();
    window.addEventListener("keydown", this.handleCaptureKey, true);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener("keydown", this.handleCaptureKey, true);
      this.scale.off(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    });
  }

  private renderLayout(): void {
    this.children.removeAll(true);
    const { width, height } = this.scale;
    drawRothmansBackground(this);
    drawRothmansHeader(this, "НАСТРОЙКА УПРАВЛЕНИЯ", width, height, "КЛАВИАТУРА ПК");

    const panelX = Math.max(12, width * 0.08);
    const panelW = width - panelX * 2;
    const top = 104;
    const rowH = Math.max(31, Math.min(48, (height - 194) / RACE_ACTIONS.length));
    const panelH = RACE_ACTIONS.length * rowH + 24;
    drawRothmansPanel(this, panelX, top, panelW, panelH, 0xe32636);

    this.hintText = this.add.text(width / 2, top - 8,
      this.capturingAction
        ? `НАЖМИ КЛАВИШУ ДЛЯ ДЕЙСТВИЯ «${RACE_ACTION_LABELS[this.capturingAction]}»`
        : "ВЫБЕРИ ДЕЙСТВИЕ, ЗАТЕМ НАЖМИ НОВУЮ КЛАВИШУ",
      {
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: width < 620 ? "9px" : "11px",
        fontStyle: "bold",
        color: this.capturingAction ? "#ff6974" : "#d6b879",
        align: "center",
        wordWrap: { width: panelW - 20 },
      }).setOrigin(0.5, 1);

    RACE_ACTIONS.forEach((action, index) => {
      const y = top + 12 + index * rowH;
      const labelX = panelX + 18;
      const buttonW = Math.min(150, Math.max(100, panelW * 0.27));
      const buttonX = panelX + panelW - buttonW - 14;
      this.add.text(labelX, y + rowH / 2, RACE_ACTION_LABELS[action], {
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: width < 620 ? "10px" : "12px",
        fontStyle: "bold",
        color: "#f3f0e7",
        wordWrap: { width: Math.max(100, buttonX - labelX - 12) },
      }).setOrigin(0, 0.5);

      const active = this.capturingAction === action;
      createRothmansButton(this, {
        x: buttonX,
        y: y + 2,
        width: buttonW,
        height: Math.max(27, rowH - 4),
        label: active ? "НАЖМИ КЛАВИШУ…" : formatKeyCode(this.bindings[action]),
        primary: active,
        baseFontSize: 13,
        family: "sans",
        onClick: () => {
          this.capturingAction = action;
          this.renderLayout();
        },
      });
    });

    const footerY = Math.min(height - 48, top + panelH + 14);
    createRothmansButton(this, {
      x: panelX,
      y: footerY,
      width: Math.min(190, panelW * 0.44),
      height: 34,
      label: "СБРОСИТЬ",
      primary: false,
      baseFontSize: 13,
      onClick: () => {
        this.bindings = { ...DEFAULT_CONTROL_BINDINGS };
        this.capturingAction = null;
        saveControlBindings(this.bindings);
        this.renderLayout();
      },
    });
    createRothmansButton(this, {
      x: panelX + panelW - Math.min(190, panelW * 0.44),
      y: footerY,
      width: Math.min(190, panelW * 0.44),
      height: 34,
      label: "НАЗАД",
      primary: true,
      baseFontSize: 13,
      onClick: () => this.scene.start("GarageScene"),
    });
  }

  private handleCaptureKey = (event: KeyboardEvent): void => {
    if (!this.capturingAction || !event.code) return;
    event.preventDefault();
    event.stopPropagation();

    const action = this.capturingAction;
    const previousCode = this.bindings[action];
    const conflictingAction = RACE_ACTIONS.find(
      (candidate) => candidate !== action && this.bindings[candidate] === event.code,
    );

    this.bindings[action] = event.code;
    if (conflictingAction) this.bindings[conflictingAction] = previousCode;
    this.capturingAction = null;
    saveControlBindings(this.bindings);
    this.renderLayout();
  };

  private handleResize(): void {
    this.renderLayout();
  }
}
