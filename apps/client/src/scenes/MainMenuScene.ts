import { invitedRoomCode } from "../net/session";
import { VEHICLE_INFO } from "../assets/vehicleInfo";
import { vehicleSpriteUrl } from "../assets/vehicleSprites";
import { hasFuel, loadCareer } from "../state/career";
import { carWarnings } from "../state/warnings";
import { CAREER_EVENTS, buildOpponent, isUnlocked, type CareerEvent } from "../state/events";
import { getSelectedVehicle } from "../state/selectedVehicle";
import { formatNumber, h } from "../ui/dom";
import { DomScene, type NavKey } from "../ui/screen";
import { button, pageTitle, panel, stat } from "../ui/widgets";

let invitationOpened = false;

export class MainMenuScene extends DomScene {
  protected readonly navKey: NavKey = "home";
  private confirmingReset = false;
  constructor(private readonly onMenuReady: () => void = () => undefined) {
    super("MainMenuScene");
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
    const vehicle = getSelectedVehicle();
    const info = VEHICLE_INFO[vehicle.id]!;
    const career = loadCareer()!;
    return [
      pageTitle("Карьера", "Победа открывает следующий заезд. Пройденные можно повторять ради денег."),
      h("section", { class: "panel current-car" },
        h("div", { class: "stage" },
          h("img", { src: vehicleSpriteUrl(vehicle.id), alt: "", style: `--car:${info.lengthM}` })),
        h("div", {},
          h("h2", {}, vehicle.displayName),
          h("p", { class: "hint" }, "На этой машине вы выйдете на старт."),
          carWarnings(career.cars[vehicle.id]!.condition).map((warning) => h("p", { class: "warning" }, warning))),
        h("div", { class: "actions" },
          button("Тюнинг", () => this.go("PartsCatalogScene"), "primary"),
          button("Сервис", () => this.go("ServiceScene"), "ghost"),
          button("Сменить машину", () => this.go("GarageScene"), "ghost"))),
      h("ol", { class: "events" }, CAREER_EVENTS.map((event) => this.eventRow(event, vehicle.id, career.wonEventIds))),
      h("div", { class: "grid two" },
        panel("Статистика", h("dl", { class: "stats" },
          stat("Заездов", formatNumber(career.completedRaces)),
          stat("Побед", formatNumber(career.wins)),
          stat("Поражений", formatNumber(career.losses)),
          stat("Ничьих", formatNumber(career.draws))),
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

  private eventRow(event: CareerEvent, playerId: string, won: string[]): HTMLElement {
    const open = isUnlocked(event, won);
    const rival = buildOpponent(event, playerId);
    const tuned = event.parts.length > 0;
    return h("li", { class: `event${open ? "" : " locked"}` },
      h("div", {},
        h("h2", {}, event.title),
        h("p", { class: "hint" }, open
          ? `${formatNumber(event.distanceM)} м против ${VEHICLE_INFO[rival.id]!.short}${tuned ? " с тюнингом" : " в стоке"}`
          : "Откроется после победы в предыдущем заезде")),
      h("p", { class: "reward" }, `Победа ${formatNumber(event.win)} RC`,
        h("small", {}, `участие ${formatNumber(event.loss)} RC`)),
      won.includes(event.id) && h("span", { class: "tag on" }, "Пройден"),
      open && !hasFuel(loadCareer()!.cars[playerId]!, event.distanceM)
        ? button("Заправиться", () => this.go("ServiceScene"), "ghost")
        : button(open ? "На старт" : "Закрыт", () => this.go("RacingScene", { eventId: event.id }),
          open && !won.includes(event.id) ? "primary" : "ghost", { disabled: !open }));
  }
}
