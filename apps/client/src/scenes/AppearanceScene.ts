import { LOOK_SLOTS, findLookOption, type Look, type LookSlot } from "@rothmans/shared";
import { VEHICLE_INFO } from "../assets/vehicleInfo";
import { FACTORY_WING, carImage } from "../race/paintCar";
import { buyLooks, loadCareer, lookOf } from "../state/career";
import { getSelectedVehicle } from "../state/selectedVehicle";
import { formatNumber, h } from "../ui/dom";
import { DomScene, type NavKey } from "../ui/screen";
import { button, pageTitle, panel } from "../ui/widgets";

/** Cosmetic tuning: try anything on, then pay once for what is new. */
export class AppearanceScene extends DomScene {
  protected readonly navKey: NavKey = "look";

  private draft!: Look;

  constructor() { super("AppearanceScene"); }

  override create(): void {
    if (loadCareer()) this.draft = lookOf(getSelectedVehicle().id);
    super.create();
  }

  protected build(): HTMLElement[] {
    const id = getSelectedVehicle().id;
    const career = loadCareer()!;
    const fitted = lookOf(id);
    const paid = new Set(career.cars[id]?.paidLooks ?? []);
    const price = (slot: LookSlot, option: string): number =>
      paid.has(`${slot}:${option}`) ? 0 : findLookOption(slot, option)!.price;
    const changed = LOOK_SLOTS.filter(({ slot }) => this.draft[slot] !== fitted[slot]);
    const total = changed.reduce((sum, { slot }) => sum + price(slot, this.draft[slot]), 0);
    return [
      pageTitle("Внешний вид", "Примерьте что угодно. Купленное остаётся за машиной и ставится снова бесплатно."),
      h("section", { class: "panel showcase look-showcase" },
        h("div", { class: "stage" },
          carImage(id, this.draft, { alt: VEHICLE_INFO[id]!.short, style: `--car:${VEHICLE_INFO[id]!.lengthM}` })),
        h("div", { class: "showcase-head" },
          h("div", {}, h("h2", {}, VEHICLE_INFO[id]!.short),
            h("p", { class: "hint" }, total > career.credits
              ? `Не хватает ${formatNumber(total - career.credits)} RC`
              : changed.length ? "Ещё не установлено" : "Так машина выглядит сейчас")),
          h("div", { class: "actions" },
            button(total ? `Купить за ${formatNumber(total)} RC` : "Установить", () => {
              buyLooks(id, this.draft);
              this.draft = lookOf(id);
              this.refresh();
            }, "primary", { disabled: !changed.length || total > career.credits }),
            changed.length > 0 && button("Отменить", () => { this.draft = fitted; this.refresh(); }, "ghost")))),
      ...LOOK_SLOTS.filter(({ slot }) => slot !== "spoiler" || !FACTORY_WING.has(id)).map(({ slot, title, options }) => panel(title,
        h("div", { class: "look-options", role: "group", "aria-label": title },
          options.map((option) => h("button", {
            type: "button", class: "look-option", "data-focus": `${slot}-${option.id}`,
            "aria-pressed": String(this.draft[slot] === option.id),
            onclick: () => { this.draft = { ...this.draft, [slot]: option.id }; this.refresh(); },
          },
            option.color && h("i", { style: `background:${option.color}` }),
            h("b", {}, option.name),
            h("span", {}, price(slot, option.id) ? `${formatNumber(price(slot, option.id))} RC`
              : option.price ? "куплено" : "")))))),
    ];
  }
}
