import { MECHANIC_RANKS, getVehicleById, mechanicRank, nextMechanicRank } from "@rothmans/shared";
import { VEHICLE_INFO } from "../assets/vehicleInfo";
import { carImage } from "../race/paintCar";
import { lookOf } from "../state/career";
import type { CareerState } from "../state/career";
import { saveSelectedVehicleId } from "../state/selectedVehicle";
import { formatNumber, h } from "./dom";

/** Which owned car a voucher goes to. */
export function carPicker(career: CareerState, selected: string, onPick: () => void): HTMLElement {
  return h("div", { class: "car-choice", role: "group", "aria-label": "Ваши машины" },
    Object.keys(career.cars).filter((id) => getVehicleById(id)).map((id) => h("button", {
      type: "button", class: "car-option", "aria-pressed": String(id === selected), "data-focus": `car-${id}`,
      onclick: () => { saveSelectedVehicleId(id); onPick(); },
    }, carImage(id, lookOf(id)), VEHICLE_INFO[id]!.short)));
}

export function voucherBanner(kind: "service" | "upgrade", count: number, text: string, action: HTMLElement): HTMLElement {
  return h("section", { class: "voucher" },
    h("b", {}, `${kind === "service" ? "Талон на полное ТО" : "Талон на улучшение"} × ${count}`),
    h("p", {}, text), action);
}

/** The mechanic's rank: five steps, the current one filling up. */
export function mechanicScale(career: CareerState): HTMLElement {
  const xp = career.mechanicXp;
  const rank = mechanicRank(xp);
  const next = nextMechanicRank(xp);
  const filled = next ? (xp - rank.xp) / (next.xp - rank.xp) : 1;
  return h("div", { class: "mechanic" },
    h("p", { class: "rank" }, h("b", {}, rank.title), `уровень ${rank.level} из ${MECHANIC_RANKS.length}, `
      + `успех ручного ремонта ${formatNumber(rank.chance * 100)} %`),
    h("div", {
      class: "mechanic-scale", role: "progressbar", "aria-label": "Мастерство автомеханика",
      "aria-valuemin": "1", "aria-valuemax": String(MECHANIC_RANKS.length), "aria-valuenow": String(rank.level),
    }, MECHANIC_RANKS.map((step) => h("i", {
      style: `--fill:${step.level < rank.level ? 1 : step.level === rank.level ? (next ? filled : 1) : 0}`,
    }))),
    h("p", { class: "hint" }, next
      ? `${formatNumber(xp)} опыта. До ранга «${next.title}» ещё ${formatNumber(next.xp - xp)}.`
      : `${formatNumber(xp)} опыта. Высший ранг.`));
}

export function voucherChips(career: CareerState, go: (scene: string) => void): HTMLElement {
  const chip = (label: string, count: number, scene: string): HTMLElement => h("button", {
    type: "button", class: `chip${count > 0 ? " on" : ""}`, onclick: () => go(scene),
  }, label, h("b", {}, `× ${count}`));
  return h("div", { class: "chips" },
    chip("Полное ТО", career.vouchers.service, "ServiceScene"),
    chip("Улучшение", career.vouchers.upgrade, "PartsCatalogScene"));
}
