import Phaser from "phaser";
import { loadCareer } from "../state/career";
import { saveSelectedVehicleId, loadSelectedVehicleId } from "../state/selectedVehicle";
import { formatNumber, h } from "./dom";

export type NavKey = "starter" | "home" | "boss" | "reward" | "online" | "garage" | "service" | "lab" | "parts" | "ecu" | "gearbox" | "chassis" | "look" | "bench" | "controls";

const MAIN_NAV: Array<{ label: string; scene: string; keys: NavKey[] }> = [
  { label: "Карьера", scene: "MainMenuScene", keys: ["home", "boss", "reward"] },
  { label: "С друзьями", scene: "OnlineScene", keys: ["online"] },
  { label: "Гараж", scene: "GarageScene", keys: ["garage"] },
  { label: "Тюнинг", scene: "PartsCatalogScene", keys: ["lab", "parts", "ecu", "gearbox", "chassis", "look", "bench"] },
  { label: "Сервис", scene: "ServiceScene", keys: ["service"] },
  { label: "Управление", scene: "ControlsScene", keys: ["controls"] },
];

const TUNING_NAV: Array<{ key: NavKey; label: string; scene: string }> = [
  { key: "parts", label: "Детали", scene: "PartsCatalogScene" },
  { key: "lab", label: "Обзор", scene: "VehicleLabScene" },
  { key: "ecu", label: "Блок управления", scene: "EngineTuningScene" },
  { key: "gearbox", label: "Коробка передач", scene: "TransmissionTuningScene" },
  { key: "chassis", label: "Шасси", scene: "ChassisTuningScene" },
  { key: "look", label: "Внешний вид", scene: "AppearanceScene" },
  { key: "bench", label: "Стенд сцепления", scene: "VehicleDynamicsScene" },
];

/** Base class for menu screens rendered as HTML above the Phaser canvas. */
export abstract class DomScene extends Phaser.Scene {
  protected abstract readonly navKey: NavKey;
  private host?: HTMLDivElement;

  protected abstract build(): HTMLElement[];

  create(): void {
    const career = loadCareer();
    if (!career && this.navKey !== "starter") {
      this.scene.start("StarterScene");
      return;
    }
    // Only an owned car can be on the stand.
    if (career && !career.cars[loadSelectedVehicleId()]) saveSelectedVehicleId(Object.keys(career.cars)[0]!);
    this.host = h("div", { class: "screen" });
    document.querySelector("#ui")!.replaceChildren(this.host);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.host?.remove();
      this.host = undefined;
      this.dispose();
    });
    this.refresh();
  }

  /** Override to release listeners or connections. */
  protected dispose(): void {}

  /** Re-renders the screen, keeping scroll position and keyboard focus. */
  protected refresh(): void {
    if (!this.host) return;
    const scroll = this.host.scrollTop;
    const focusId = (document.activeElement as HTMLElement | null)?.dataset?.focus;
    this.host.replaceChildren(this.buildHeader(), h("div", { class: "page" }, ...this.build()));
    this.host.scrollTop = scroll;
    // Keep the active tuning tab visible when the tab row scrolls on narrow screens.
    const tabs = this.host.querySelector<HTMLElement>(".sub-nav");
    const active = tabs?.querySelector<HTMLElement>('[aria-current="page"]');
    if (tabs && active) tabs.scrollLeft = active.offsetLeft - (tabs.clientWidth - active.clientWidth) / 2;
    if (focusId) this.host.querySelector<HTMLElement>(`[data-focus="${focusId}"]`)?.focus({ preventScroll: true });
  }

  protected go(scene: string, data?: object): void {
    this.scene.start(scene, data);
  }

  private buildHeader(): HTMLElement {
    const link = (label: string, scene: string, active: boolean): HTMLElement =>
      h("button", { class: "nav-link", "aria-current": active && "page", onclick: () => this.go(scene) }, label);
    const tuning = TUNING_NAV.some((item) => item.key === this.navKey);
    if (this.navKey === "starter") {
      return h("header", { class: "topbar" },
        h("div", { class: "topbar-row" }, h("span", { class: "brand" }, "Rothmans", h("span", {}, "Racing"))));
    }
    return h("header", { class: "topbar" },
      h("div", { class: "topbar-row" },
        h("button", { class: "brand", onclick: () => this.go("MainMenuScene") }, "Rothmans", h("span", {}, "Racing")),
        h("nav", { class: "main-nav", "aria-label": "Разделы" },
          MAIN_NAV.map((item) => link(item.label, item.scene, item.keys.includes(this.navKey)))),
        h("div", { class: "wallet", title: "Баланс: Rothmans Coin" },
          h("b", {}, formatNumber(loadCareer()?.credits ?? 0)), " RC"),
      ),
      tuning && h("nav", { class: "sub-nav", "aria-label": "Тюнинг" },
        TUNING_NAV.map((item) => link(item.label, item.scene, item.key === this.navKey))),
    );
  }
}
