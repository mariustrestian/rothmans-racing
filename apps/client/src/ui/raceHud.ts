import type { RaceAction } from "../state/controlBindings";
import { formatNumber, h } from "./dom";

export interface HudValues {
  speedKph: number;
  rpm: number;
  revLimitRpm: number;
  upshiftRpm: number;
  gear: string;
  elapsedS: number;
  playerProgress: number;
  opponentProgress: number;
  /** Positive when the player leads. */
  gapM: number;
  /** Remaining share of the bottle, or null without nitrous. */
  nitrous: number | null;
}

export interface SlipRow { label: string; player: string; opponent: string }

export interface RaceHudOptions {
  distanceM: number;
  playerName: string;
  opponentName: string;
  automatic: boolean;
  touch: boolean;
  nitrous: boolean;
  onPress: (action: RaceAction) => void;
  onRelease: (action: RaceAction) => void;
  onPause: () => void;
  onTelemetry: () => void;
}

/** HTML overlay for the drag race: progress strip, instruments, pedals and dialogs. */
export class RaceHud {
  readonly root: HTMLDivElement;
  readonly top: HTMLElement;
  readonly bottom: HTMLElement;
  private readonly speed = h("b", {}, "0");
  private readonly gear = h("div", { class: "gear" }, "1");
  private readonly rpm = h("span", {}, "0");
  private readonly revBar = h("div", { class: "rev-bar" }, h("i", {}));
  private readonly bottle = h("div", { class: "bottle" }, h("i", {}));
  private readonly timer = h("b", { class: "timer" }, "0,000");
  private readonly gap = h("span", { class: "gap" });
  private readonly playerDot = h("i", { class: "dot you" });
  private readonly opponentDot = h("i", { class: "dot rival" });
  private readonly status = h("p", { class: "race-status", role: "status" });
  private readonly lights = h("div", { class: "tree", "aria-hidden": "true" }, h("i", {}), h("i", {}), h("i", {}));
  private readonly telemetry = h("pre", { class: "telemetry", hidden: true });
  private readonly dialogHost = h("div", {});

  constructor(private readonly options: RaceHudOptions) {
    this.top = h("div", { class: "race-top" },
      h("div", { class: "race-line" },
        h("div", { class: "who" }, h("span", { class: "you" }, options.playerName), h("span", { class: "rival" }, options.opponentName)),
        this.timer,
        h("div", { class: "race-buttons" },
          h("button", { type: "button", class: "btn ghost", onclick: () => options.onTelemetry() }, "Приборы"),
          h("button", { type: "button", class: "btn ghost", onclick: () => options.onPause() }, "Пауза"))),
      h("div", { class: "track-strip" }, this.opponentDot, this.playerDot),
      h("div", { class: "race-line small" }, h("span", {}, "Старт"), this.gap, h("span", {}, `${formatNumber(options.distanceM)} м`)));

    const pedal = (action: RaceAction, label: string, extra = ""): HTMLElement => {
      const element = h("button", { type: "button", class: `pedal ${extra}`, "data-action": action }, label);
      const release = (): void => { element.classList.remove("held"); options.onRelease(action); };
      element.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        element.setPointerCapture(event.pointerId);
        element.classList.add("held");
        options.onPress(action);
      });
      element.addEventListener("pointerup", release);
      element.addEventListener("pointercancel", release);
      element.addEventListener("lostpointercapture", release);
      element.addEventListener("contextmenu", (event) => event.preventDefault());
      return element;
    };

    const cluster = h("div", { class: "cluster" },
      this.gear,
      h("div", { class: "cluster-main" },
        this.revBar,
        options.nitrous && this.bottle,
        h("div", { class: "cluster-row" },
          h("p", { class: "speed" }, this.speed, " км/ч"),
          h("p", { class: "rpm" }, this.rpm, " об/мин"))));
    this.bottom = h("div", { class: `race-bottom${options.touch ? " touch" : ""}` },
      options.touch && h("div", { class: "pedals left" },
        pedal("brake", "Тормоз"),
        !options.automatic && pedal("clutch", "Сцепл."),
        pedal("launchHold", "Старт"),
        options.nitrous && pedal("nitrous", "N₂O", "nos")),
      cluster,
      options.touch && h("div", { class: "pedals right" },
        !options.automatic && pedal("gearDown", "−"),
        !options.automatic && pedal("gearUp", "+"),
        pedal("throttle", "Газ", "gas")));

    this.root = h("div", { class: "race-hud" }, this.top, this.lights, this.status, this.telemetry, this.bottom, this.dialogHost);
  }

  update(v: HudValues): void {
    this.speed.textContent = formatNumber(v.speedKph);
    if (v.nitrous !== null) this.bottle.style.setProperty("--left", String(v.nitrous));
    this.rpm.textContent = formatNumber(v.rpm);
    this.gear.textContent = v.gear;
    this.timer.textContent = formatNumber(v.elapsedS, 3);
    this.revBar.style.setProperty("--rev", String(Math.min(1, v.rpm / v.revLimitRpm)));
    this.revBar.style.setProperty("--shift", String(Math.min(1, v.upshiftRpm / v.revLimitRpm)));
    this.gear.classList.toggle("shift-now", !this.options.automatic && v.rpm >= v.upshiftRpm);
    this.playerDot.style.left = `${Math.min(1, v.playerProgress) * 100}%`;
    this.opponentDot.style.left = `${Math.min(1, v.opponentProgress) * 100}%`;
    this.gap.textContent = Math.abs(v.gapM) < 0.5 ? "Вровень"
      : v.gapM > 0 ? `Вы впереди на ${formatNumber(v.gapM)} м` : `Отставание ${formatNumber(-v.gapM)} м`;
  }

  setStatus(message: string): void {
    if (this.status.textContent !== message) this.status.textContent = message;
  }

  /** 0 = off, 1 = first amber, 2 = second amber, 3 = green, -1 = red. */
  setLights(stage: -1 | 0 | 1 | 2 | 3): void {
    this.lights.dataset.stage = String(stage);
  }

  setTelemetry(lines: string[] | null): void {
    this.telemetry.hidden = lines === null;
    if (lines) this.telemetry.textContent = lines.join("\n");
  }

  showPause(onResume: () => void, onRestart: () => void, onExit: () => void): void {
    this.openDialog(h("h2", {}, "Пауза"), h("div", { class: "actions" },
      h("button", { type: "button", class: "btn primary", onclick: onResume }, "Продолжить"),
      h("button", { type: "button", class: "btn ghost", onclick: onRestart }, "Заново"),
      h("button", { type: "button", class: "btn ghost", onclick: onExit }, "К заездам")));
  }

  /** Drag-strip timing slip. */
  showResult(title: string, rows: SlipRow[], footer: string, onRestart: () => void, onExit: () => void): void {
    this.openDialog(
      h("h2", {}, title),
      h("table", {},
        h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", {}, "Вы"), h("th", {}, "Соперник"))),
        h("tbody", {}, rows.map((row) => h("tr", {}, h("th", {}, row.label), h("td", {}, row.player), h("td", {}, row.opponent))))),
      h("p", {}, footer),
      h("div", { class: "actions" },
        h("button", { type: "button", class: "btn primary", onclick: onRestart }, "Ещё раз"),
        h("button", { type: "button", class: "btn ghost", onclick: onExit }, "К заездам")));
    this.dialogHost.querySelector(".dialog")!.classList.add("slip");
  }

  closeDialog(): void {
    this.dialogHost.replaceChildren();
  }

  private openDialog(...content: HTMLElement[]): void {
    this.dialogHost.replaceChildren(h("div", { class: "overlay" },
      h("div", { class: "dialog", role: "dialog", "aria-modal": "true" }, ...content)));
  }
}
