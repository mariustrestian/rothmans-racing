import {
  PERSONALITY_LABEL, balancedGrid, getBoss, getCareerEvent, getDriver, getEnginePart, getLeague, isBossBeaten,
  isEventOpen, summarizeVehicle,
} from "@rothmans/shared";
import { VEHICLE_INFO } from "../assets/vehicleInfo";
import { vehicleSpriteUrl } from "../assets/vehicleSprites";
import { hasFuel, loadCareer } from "../state/career";
import { loadBalanceVehicle } from "../state/currentBuild";
import { getSelectedVehicle } from "../state/selectedVehicle";
import { formatNumber, h } from "../ui/dom";
import { DomScene, type NavKey } from "../ui/screen";
import { button, panel, stat } from "../ui/widgets";

/** The introduction of a league boss before the race. */
export class BossScene extends DomScene {
  protected readonly navKey: NavKey = "boss";
  private eventId = "";

  constructor() { super("BossScene"); }

  init(data: { eventId?: string }): void {
    this.eventId = data.eventId ?? "";
  }

  protected build(): HTMLElement[] {
    const career = loadCareer()!;
    const event = getCareerEvent(this.eventId);
    if (!event?.bossId || !isEventOpen(career, event)) {
      return [h("p", {}, "Этот вызов пока закрыт."), button("К карьере", () => this.go("MainMenuScene"), "primary")];
    }
    const boss = getBoss(event.bossId)!;
    const driver = getDriver(boss.driverId);
    const vehicle = balancedGrid(event.id, loadBalanceVehicle()).find((entry) => entry.id === boss.driverId)!.vehicle;
    const summary = summarizeVehicle(vehicle);
    const mine = getSelectedVehicle();
    const fuelled = hasFuel(career.cars[mine.id]!, event.distanceM);
    return [
      h("section", { class: "boss-hero" },
        h("p", { class: "boss-kind" }, `${getLeague(event.leagueId).title}, финал лиги. Заезд ${event.distanceM === 500 ? 1 : 2} из 2`),
        h("h1", {}, boss.name),
        h("p", { class: "boss-title" }, boss.title),
        h("div", { class: "boss-stage" },
          h("img", { src: vehicleSpriteUrl(driver.vehicleId), alt: VEHICLE_INFO[driver.vehicleId]!.short,
            style: `--car:${VEHICLE_INFO[driver.vehicleId]!.lengthM}` })),
        h("dl", { class: "stats" },
          stat("Мощность", formatNumber(summary.peakPower.powerHp), "л.с."),
          stat("Момент", formatNumber(summary.peakTorque.torqueNm), "Н·м"),
          stat("Масса", formatNumber(summary.totalMassKg), "кг"),
          stat("Дистанция", formatNumber(event.distanceM), "м")),
        h("p", { class: "hint" }, "Соперники настраиваются под вашу машину и ваш прогресс.")),
      h("div", { class: "grid two" },
        panel("Испытание",
          h("p", {}, boss.story), h("p", { class: "warning" }, boss.challenge),
          h("p", { class: "hint" }, `${VEHICLE_INFO[driver.vehicleId]!.engine}. Стиль: ${PERSONALITY_LABEL[driver.personality].toLowerCase()}.`),
          h("ul", { class: "part-list" }, driver.parts.map((id) => h("li", {}, getEnginePart(id)!.name)))),
        panel("Стартовая сетка",
          h("ul", { class: "pilots" },
            h("li", {}, h("b", {}, "Вы"), h("span", { class: "hint" }, mine.displayName)),
            event.rivals.map((id) => {
              const rival = getDriver(id);
              return h("li", {}, h("b", {}, rival.name), h("span", { class: "hint" },
                `${VEHICLE_INFO[rival.vehicleId]!.short}, ${PERSONALITY_LABEL[rival.personality].toLowerCase()}`));
            })),
          h("p", { class: "hint" }, isBossBeaten(career, boss.id)
            ? "Босс уже побеждён: за реванш платят призовые."
            : "Нужно первое место и на 500, и на 1000 м. Проигрыш ничего не закрывает: заезд можно повторить."))),
      h("div", { class: "actions boss-actions" },
        fuelled
          ? button("Начать заезд", () => this.go("RacingScene", { eventId: event.id }), "primary", { "data-focus": "start" })
          : button("Заправиться", () => this.go("ServiceScene"), "primary"),
        button("Подготовить машину", () => this.go("PartsCatalogScene"), "ghost"),
        button("К карьере", () => this.go("MainMenuScene", { leagueId: event.leagueId }), "ghost")),
    ];
  }
}
