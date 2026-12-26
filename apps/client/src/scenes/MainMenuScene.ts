import {
  BOSSES, LEAGUES, getBoss, getDriver, getLeague, isBossBeaten, isEventCleared, isEventOpen,
  isLeagueOpen, leagueEvents, nextGoal, pendingBossReward, placePrize, rankTitle, RANKS,
} from "@rothmans/shared";
import type { CareerEvent, LeagueId } from "@rothmans/shared";
import { invitedRoomCode } from "../net/session";
import { VEHICLE_INFO } from "../assets/vehicleInfo";
import { vehicleSpriteUrl } from "../assets/vehicleSprites";
import { carImage } from "../race/paintCar";
import { hasFuel, loadCareer, type CareerState, lookOf } from "../state/career";
import { carWarnings } from "../state/warnings";
import { getSelectedVehicle } from "../state/selectedVehicle";
import { voucherChips } from "../ui/careerWidgets";
import { formatNumber, h } from "../ui/dom";
import { DomScene, type NavKey } from "../ui/screen";
import { button, panel, stat } from "../ui/widgets";

let invitationOpened = false;

export class MainMenuScene extends DomScene {
  protected readonly navKey: NavKey = "home";
  private confirmingReset = false;
  private leagueId: LeagueId | null = null;

  constructor(private readonly onMenuReady: () => void = () => undefined) {
    super("MainMenuScene");
  }

  init(data: { leagueId?: LeagueId }): void {
    this.leagueId = data.leagueId ?? null;
  }

  override create(): void {
    this.confirmingReset = false;
    super.create();
    this.onMenuReady();
    // An invitation link leads straight to the room, once.
    if (!invitationOpened && invitedRoomCode() && loadCareer()) {
      invitationOpened = true;
      this.go("OnlineScene");
    }
  }

  protected build(): HTMLElement[] {
    const career = loadCareer()!;
    const vehicle = getSelectedVehicle();
    const goal = nextGoal(career);
    const leagueId = this.leagueId ?? goal?.leagueId ?? "elite";
    const league = getLeague(leagueId);
    const pending = pendingBossReward(career);
    const next = RANKS.find(([min]) => min > career.reputation);
    const events = leagueEvents(leagueId);
    const open = isLeagueOpen(career, leagueId);

    return [
      h("section", { class: "career-head" },
        h("div", {},
          h("h1", {}, "Underground Racing Circuit"),
          h("p", { class: "rank" }, h("b", {}, rankTitle(career.reputation)),
            ` репутация ${formatNumber(career.reputation)}${next ? `, до ранга «${next[1]}» ещё ${formatNumber(next[0] - career.reputation)}` : ""}`),
          h("p", { class: "goal" }, goal
            ? `Ближайшая цель: ${goal.title} (${getLeague(goal.leagueId).title})`
            : "Фома повержен, W202 снова ваш. Заезды можно повторять ради денег и рекордов.")),
        voucherChips(career, (scene) => this.go(scene))),
      ...(pending ? [h("section", { class: "voucher" },
        h("b", {}, `Жетоны босса ${getBoss(pending)!.name} ждут вас`),
        h("p", {}, "Награда не пропадёт, пока вы её не заберёте."),
        button("Открыть жетоны", () => this.go("RewardScene", { bossId: pending }), "primary"))] : []),
      h("nav", { class: "leagues", "aria-label": "Этапы карьеры" }, LEAGUES.map((item) => {
        const list = leagueEvents(item.id);
        const done = list.filter((event) => isEventCleared(career, event)).length;
        const unlocked = isLeagueOpen(career, item.id);
        return h("button", {
          type: "button", class: `league${unlocked ? "" : " locked"}${done === list.length ? " done" : ""}`,
          "aria-pressed": String(item.id === leagueId), "data-focus": `league-${item.id}`,
          onclick: () => { this.leagueId = item.id; this.refresh(); },
        },
          h("i", {}, String(item.tier)), h("b", {}, item.title),
          h("span", {}, unlocked ? `${done} из ${list.length}` : "Закрыто"));
      })),
      h("section", { class: "current-car panel" },
        h("div", { class: "stage" },
          carImage(vehicle.id, lookOf(vehicle.id), { style: `--car:${VEHICLE_INFO[vehicle.id]!.lengthM}` })),
        h("div", {},
          h("h2", {}, vehicle.displayName),
          h("p", { class: "hint" }, "На этой машине вы выйдете на старт."),
          carWarnings(career.cars[vehicle.id]!.condition).map((warning) => h("p", { class: "warning" }, warning))),
        h("div", { class: "actions" },
          button("Тюнинг", () => this.go("PartsCatalogScene"), "ghost"),
          button("Сервис", () => this.go("ServiceScene"), "ghost"),
          button("Сменить машину", () => this.go("GarageScene"), "ghost"))),
      h("div", { class: "league-title" },
        h("h2", {}, league.title),
        h("p", { class: "hint" }, open ? league.tagline
          : `Откроется после победы над боссом: ${BOSSES[league.tier - 2]!.name}.`)),
      this.bossCard(career, events.filter((event) => event.bossId)),
      h("ol", { class: "events" }, events.filter((event) => !event.bossId)
        .map((event) => this.eventRow(career, event, vehicle.id, goal))),
      h("div", { class: "grid two" },
        panel("Статистика", h("dl", { class: "stats" },
          stat("Заездов", formatNumber(career.completedRaces)),
          stat("Побед", formatNumber(career.wins)),
          stat("Не первым", formatNumber(career.losses))),
          h("div", { class: "actions reset" }, button(
            this.confirmingReset ? "Да, стереть карьеру и начать заново" : "Начать карьеру заново",
            () => {
              if (this.confirmingReset) return this.go("StarterScene");
              this.confirmingReset = true;
              this.refresh();
            }, "ghost", { "data-focus": "reset" }))),
        panel("Гонка с друзьями",
          h("p", { class: "hint" }, "Комната на двух-четырёх пилотов по коду или ссылке."),
          button("Открыть комнату", () => this.go("OnlineScene"), "primary"))),
    ];
  }

  private bossCard(career: CareerState, legs: CareerEvent[]): HTMLElement {
    const boss = getBoss(legs[0]!.bossId!)!;
    const driver = getDriver(boss.driverId);
    const beaten = isBossBeaten(career, boss.id);
    const open = isEventOpen(career, legs[0]!);
    return h("article", { class: `boss-card${open ? "" : " locked"}` },
      h("div", { class: "boss-copy" },
        h("p", { class: "boss-kind" }, beaten ? "Босс побеждён" : "Босс лиги"),
        h("h3", {}, boss.name),
        h("p", { class: "boss-title" }, boss.title),
        h("p", {}, `${VEHICLE_INFO[driver.vehicleId]!.short}, два заезда: 500 и 1000 м`),
        h("p", { class: "hint" }, beaten ? "Реванш приносит призовые RC." : "Выиграйте оба. Награда: два жетона из четырёх."),
        h("div", { class: "actions" }, legs.map((event) => {
          const legOpen = isEventOpen(career, event);
          const done = isEventCleared(career, event);
          return button(`${formatNumber(event.distanceM)} м${done ? " ✓" : ""}`,
            () => this.go("BossScene", { eventId: event.id }), legOpen && !done ? "primary" : "ghost",
            { disabled: !legOpen, "data-focus": event.id });
        }))),
      h("img", { src: vehicleSpriteUrl(driver.vehicleId), alt: `Машина босса ${boss.name}` }));
  }

  private eventRow(career: CareerState, event: CareerEvent, playerId: string, goal?: CareerEvent): HTMLElement {
    const open = isEventOpen(career, event);
    const done = isEventCleared(career, event);
    return h("li", { class: `event${open ? "" : " locked"}${goal?.id === event.id ? " goal" : ""}${done ? " done" : ""}` },
      h("div", { class: "event-head" },
        h("h3", {}, event.title),
        h("span", { class: `tag${done ? " on" : ""}` }, done ? "Пройден" : event.mustWin ? "Нужна победа" : "Топ-2")),
      h("p", { class: "hint" }, `${formatNumber(event.distanceM)} м, ${event.rivals.length + 1} машины. ${event.blurb}`),
      h("ul", { class: "grid-cars" }, event.rivals.map((id) => {
        const driver = getDriver(id);
        return h("li", {}, h("img", { src: vehicleSpriteUrl(driver.vehicleId), alt: VEHICLE_INFO[driver.vehicleId]!.short }),
          h("span", {}, driver.name));
      })),
      h("p", { class: "prizes" }, event.rivals.concat("you").map((_, i) =>
        h("span", {}, `${i + 1}. ${formatNumber(placePrize(event, i + 1))}`)), h("span", {}, "RC")),
      open && !hasFuel(career.cars[playerId]!, event.distanceM)
        ? button("Заправиться", () => this.go("ServiceScene"), "ghost")
        : button(open ? "На старт" : "Закрыт", () => this.go("RacingScene", { eventId: event.id }),
          open && !done ? "primary" : "ghost", { disabled: !open, "data-focus": event.id }));
  }
}
