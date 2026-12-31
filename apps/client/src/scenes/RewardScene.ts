import {
  TOKEN_PICKS, bossCarValue, getBoss, getDriver, type TokenKind,
} from "@rothmans/shared";
import { VEHICLE_INFO } from "../assets/vehicleInfo";
import { vehicleSpriteUrl } from "../assets/vehicleSprites";
import { claimBossToken, loadCareer } from "../state/career";
import { voucherChips } from "../ui/careerWidgets";
import { formatNumber, h } from "../ui/dom";
import { DomScene, type NavKey } from "../ui/screen";
import { button, pageTitle } from "../ui/widgets";

const ICONS: Record<TokenKind, string> = {
  money: '<circle cx="24" cy="24" r="17"/><path d="M19 33V15h7a5 5 0 0 1 0 10h-7m6 0 6 8"/>',
  service: '<path d="M31 8a10 10 0 0 0-9 14L8 36l4 4 14-14a10 10 0 0 0 14-12l-6 6-7-2-2-7z"/>',
  upgrade: '<path d="M24 6 40 24h-9v17H17V24H8z"/>',
  car: '<path d="M5 31v-7l8-2 6-8h13l7 8 5 2v7h-5m-8 0H17m-8 0H5"/><circle cx="13" cy="32" r="4"/><circle cx="35" cy="32" r="4"/>',
};

function icon(kind: TokenKind): HTMLElement {
  const holder = h("span", { class: "token-icon", "aria-hidden": "true" });
  // Static markup from the table above.
  holder.innerHTML = `<svg viewBox="0 0 48 48">${ICONS[kind]}</svg>`;
  return holder;
}

/** Four sealed tokens, two of which may be opened. Every tap is saved at once. */
export class RewardScene extends DomScene {
  protected readonly navKey: NavKey = "reward";
  private bossId = "";
  /** The token to animate on the next render. */
  private opened: number | null = null;

  constructor() { super("RewardScene"); }

  init(data: { bossId?: string }): void {
    this.bossId = data.bossId ?? "";
    this.opened = null;
  }

  protected build(): HTMLElement[] {
    const career = loadCareer()!;
    const boss = getBoss(this.bossId);
    const reward = career.bossRewards[this.bossId];
    const back = button("К карьере", () => this.go("MainMenuScene"), "primary", { "data-focus": "continue" });
    if (!boss || !reward) return [h("p", {}, "Здесь нет жетонов."), back];
    const driver = getDriver(boss.driverId);
    const left = TOKEN_PICKS - reward.picks.length;
    const animate = this.opened;
    this.opened = null;

    const describe = (kind: TokenKind, rc: number | null): [string, string] => {
      const name = VEHICLE_INFO[driver.vehicleId]!.short;
      if (kind === "money") return ["Rothmans Coin", `${formatNumber(reward.moneyRc)} RC`];
      if (kind === "service") return ["Полное ТО", "Талон в инвентарь"];
      if (kind === "upgrade") return ["Улучшение", "Талон на любую деталь"];
      // The picked car token remembers whether it paid out instead.
      const compensated = rc !== null ? rc > 0 : Boolean(career.cars[driver.vehicleId]);
      return compensated
        ? ["Машина босса", `${name} уже есть: ${formatNumber(rc ?? bossCarValue(boss.id))} RC`]
        : ["Машина босса", `${name} со всем тюнингом`];
    };

    const tokens = reward.tokens.map((kind, index) => {
      const pick = reward.picks.find((item) => item.index === index);
      const shown = Boolean(pick) || left <= 0;
      const [title, detail] = shown ? describe(kind, pick ? pick.rc : null) : ["", ""];
      return h("button", {
        type: "button",
        class: `token${shown ? " open" : ""}${pick ? " picked" : ""}${shown && !pick ? " missed" : ""}${animate === index ? " flip" : ""}`,
        "data-focus": `token-${index}`, disabled: shown,
        "aria-label": shown ? `${title}. ${detail}${pick ? "" : ". Не выбран"}` : `Закрытый жетон ${index + 1}`,
        onclick: () => {
          if (claimBossToken(boss.id, index)) this.opened = index;
          this.refresh();
        },
      }, shown
        ? h("span", { class: "token-face" }, icon(kind), h("b", {}, title), h("small", {}, detail), !pick && h("em", {}, "не выбран"))
        : h("span", { class: "token-back" }, h("b", {}, "R"), h("small", {}, "Rothmans")));
    });

    const wonCar = reward.picks.some((pick) => reward.tokens[pick.index] === "car" && pick.rc === 0)
      && career.cars[driver.vehicleId]?.boss === boss.id;
    return [
      pageTitle(`${boss.name} побеждён`, left > 0
        ? `Выберите ${left === 2 ? "два жетона" : "ещё один жетон"} из четырёх. Каждое касание окончательно.`
        : "Выбор сделан. Награды уже у вас."),
      h("div", { class: "tokens" }, tokens),
      ...(left <= 0 ? [
        ...(wonCar ? [h("section", { class: "new-car" },
          h("img", { src: vehicleSpriteUrl(driver.vehicleId), alt: "" }),
          h("p", {}, `${VEHICLE_INFO[driver.vehicleId]!.short} в гараже. Выбранная машина не менялась.`))] : []),
        h("p", { class: "balance" }, "Баланс ", h("b", {}, formatNumber(career.credits)), " RC"),
        voucherChips(career, (scene) => this.go(scene)),
        h("div", { class: "actions boss-actions" }, back, button("В гараж", () => this.go("GarageScene"), "ghost")),
      ] : []),
    ];
  }
}
