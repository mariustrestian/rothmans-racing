import {
  DEFAULT_CONTROL_BINDINGS,
  RACE_ACTIONS,
  RACE_ACTION_LABELS,
  formatKeyCode,
  loadControlBindings,
  saveControlBindings,
  type RaceAction,
} from "../state/controlBindings";
import { h } from "../ui/dom";
import { DomScene, type NavKey } from "../ui/screen";
import { button, pageTitle, panel } from "../ui/widgets";

const sentence = (text: string): string => text.charAt(0) + text.slice(1).toLowerCase();

export class ControlsScene extends DomScene {
  protected readonly navKey: NavKey = "controls";
  private capturing: RaceAction | null = null;

  constructor() { super("ControlsScene"); }

  override create(): void {
    this.capturing = null;
    window.addEventListener("keydown", this.capture, true);
    super.create();
  }

  protected override dispose(): void {
    window.removeEventListener("keydown", this.capture, true);
  }

  protected build(): HTMLElement[] {
    const bindings = loadControlBindings();
    return [
      pageTitle("Управление", "Нажмите на клавишу в списке, затем новую клавишу на клавиатуре. Esc отменяет выбор.",
        button("Сбросить", () => { saveControlBindings({ ...DEFAULT_CONTROL_BINDINGS }); this.capturing = null; this.refresh(); }, "ghost")),
      panel("", h("ul", { class: "keys" }, RACE_ACTIONS.map((action) => h("li", {},
        h("span", {}, sentence(RACE_ACTION_LABELS[action])),
        h("button", {
          type: "button", class: "key-btn", "data-focus": action, "aria-pressed": String(this.capturing === action),
          onclick: () => { this.capturing = action; this.refresh(); },
        }, this.capturing === action ? "Нажмите клавишу…" : formatKeyCode(bindings[action])))))),
      panel("Как стартовать", h("ol", { class: "steps" },
        h("li", {}, "Механика: выжмите сцепление и дайте газ. На зелёный отпустите сцепление."),
        h("li", {}, "Автомат: держите «Старт» и газ. На зелёный отпустите «Старт»."),
        h("li", {}, "Переключайте вверх, когда загорится индикатор на тахометре."),
        h("li", {}, "Перед переключением отпустите газ и выжмите сцепление, иначе оно быстро износится."),
        h("li", {}, "Закись азота включается клавишей или кнопкой N₂O при полном газе, начиная со второй передачи выгоднее всего."))),
    ];
  }

  private capture = (event: KeyboardEvent): void => {
    if (!this.capturing || !event.code) return;
    event.preventDefault();
    event.stopPropagation();
    // Esc cancels, except for the pause action, where Esc is the normal key.
    if (event.code === "Escape" && this.capturing !== "pause") {
      this.capturing = null;
      this.refresh();
      return;
    }
    const bindings = loadControlBindings();
    const previous = bindings[this.capturing];
    const conflict = RACE_ACTIONS.find((action) => action !== this.capturing && bindings[action] === event.code);
    bindings[this.capturing] = event.code;
    if (conflict) bindings[conflict] = previous;
    saveControlBindings(bindings);
    this.capturing = null;
    this.refresh();
  };
}
