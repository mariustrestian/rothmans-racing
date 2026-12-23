import {
  ENGINE_PART_CATALOG,
  buildVehicleWithParts,
  checkEnginePartCompatibility,
  installEnginePart,
  removeEnginePart,
  summarizeVehicle,
} from "@rothmans/shared";
import type { EnginePartDefinition } from "@rothmans/shared";
import { ensureOwnedEngineParts, loadCareerEconomy, purchaseEnginePart } from "../state/careerEconomyStorage";
import { loadEngineECUSettings } from "../state/ecuStorage";
import { getSelectedVehicle } from "../state/selectedVehicle";
import { loadInstalledPartIds, saveInstalledPartIds } from "../state/vehicleBuildStorage";
import { formatNumber, h } from "../ui/dom";
import { DomScene, type NavKey } from "../ui/screen";
import { button, pageTitle } from "../ui/widgets";

const CATEGORY: Record<EnginePartDefinition["category"], string> = {
  turbocharger: "Наддув",
  "fuel-system": "Топливная система",
  intercooler: "Охлаждение наддува",
  camshaft: "Газораспределение",
  "cylinder-head": "Головка блока",
  "bottom-end": "Поршневая группа",
};

const TEXT: Record<string, { name: string; description: string }> = {
  "turbo-gtx2867r": { name: "Турбокомпрессор GTX2867R", description: "Больше воздуха на средних и высоких оборотах, но наддув приходит позже." },
  "injectors-750cc": { name: "Форсунки 750 см³/мин", description: "Запас по топливу для высокого наддува и обогащённой смеси." },
  "front-mount-intercooler": { name: "Фронтальный интеркулер", description: "Лучше охлаждает воздух под нагрузкой. Сам наддув не создаёт." },
  "stage-2-camshafts": { name: "Распредвалы Stage 2", description: "Сдвигают тягу к высоким оборотам за счёт низов." },
  "ported-cylinder-head": { name: "Доработанная ГБЦ", description: "Увеличивает пропускную способность впуска и выпуска." },
  "forged-bottom-end": { name: "Кованые поршни и шатуны", description: "Поднимают расчётный предел механической нагрузки." },
};

export class PartsCatalogScene extends DomScene {
  protected readonly navKey: NavKey = "parts";
  /** Part awaiting a second click to confirm the purchase. */
  private confirmingId: string | null = null;

  constructor() { super("PartsCatalogScene"); }

  override create(): void {
    this.confirmingId = null;
    ensureOwnedEngineParts(loadInstalledPartIds());
    super.create();
  }

  private measure(partIds: string[]): { hp: number; nm: number } {
    const vehicle = buildVehicleWithParts(getSelectedVehicle(), partIds).vehicle;
    vehicle.engine.ecu = loadEngineECUSettings(vehicle.engine);
    const summary = summarizeVehicle(vehicle);
    return { hp: summary.peakPower.powerHp, nm: summary.peakTorque.torqueNm };
  }

  protected build(): HTMLElement[] {
    const installed = loadInstalledPartIds();
    const economy = loadCareerEconomy();
    const current = this.measure(installed);
    return [
      pageTitle("Детали двигателя",
        `Сейчас ${formatNumber(current.hp)} л.с. и ${formatNumber(current.nm)} Н·м. Снятые детали остаются у вас.`),
      h("div", { class: "grid cards" }, ENGINE_PART_CATALOG.map((part) => this.card(part, installed, economy, current))),
    ];
  }

  private card(part: EnginePartDefinition, installed: string[], economy: { credits: number; ownedPartIds: string[] },
    current: { hp: number; nm: number }): HTMLElement {
    const fitted = installed.includes(part.id);
    const owned = economy.ownedPartIds.includes(part.id);
    const compatible = checkEnginePartCompatibility(getSelectedVehicle(), part).compatible;
    const price = part.referencePriceCredits;
    const text = TEXT[part.id] ?? { name: part.name, description: part.description };

    const effect = (diff: number, unit: string): HTMLElement => {
      const rounded = Math.round(diff);
      const tone = rounded > 0 ? "up" : rounded < 0 ? "down" : "same";
      return h("span", { class: `delta ${tone}` }, `${rounded > 0 ? "+" : rounded < 0 ? "−" : "±"}${Math.abs(rounded)} ${unit}`);
    };
    let preview: HTMLElement | false = false;
    if (compatible) {
      const next = this.measure(fitted ? removeEnginePart(installed, part.id)
        : installEnginePart(getSelectedVehicle(), installed, part.id));
      preview = h("p", { class: "effect" }, fitted ? "Если снять: " : "Даст: ",
        effect(next.hp - current.hp, "л.с."), effect(next.nm - current.nm, "Н·м"));
    }

    const apply = (): void => {
      if (fitted) {
        saveInstalledPartIds(removeEnginePart(installed, part.id));
      } else {
        if (!owned && this.confirmingId !== part.id) {
          this.confirmingId = part.id;
          this.refresh();
          return;
        }
        if (!owned && !purchaseEnginePart(part.id).success) return this.refresh();
        saveInstalledPartIds(installEnginePart(getSelectedVehicle(), installed, part.id));
      }
      this.confirmingId = null;
      this.refresh();
    };

    const affordable = economy.credits >= price;
    const label = !compatible ? "Не подходит этой машине"
      : fitted ? "Снять"
        : owned ? "Установить"
          : !affordable ? `Не хватает ${formatNumber(price - economy.credits)} кр.`
            : this.confirmingId === part.id ? "Подтвердить покупку" : `Купить за ${formatNumber(price)} кр.`;

    return h("article", { class: `panel part${fitted ? " fitted" : ""}` },
      h("div", { class: "part-head" },
        h("h2", {}, text.name),
        fitted ? h("span", { class: "tag on" }, "Установлено") : owned && h("span", { class: "tag" }, "В наличии")),
      h("p", { class: "hint" }, `${CATEGORY[part.category]}, +${formatNumber(part.weightDeltaKg, 1)} кг`),
      h("p", {}, text.description),
      preview,
      button(label, apply, fitted ? "ghost" : "primary",
        { disabled: !compatible || (!owned && !fitted && !affordable), "data-focus": part.id }));
  }
}
