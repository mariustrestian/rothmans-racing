import { getVehicleById } from "@rothmans/shared";
import { VEHICLE_INFO } from "../assets/vehicleInfo";
import { carImage } from "../race/paintCar";
import { lookOf } from "../state/career";
import type { CareerState } from "../state/career";
import { saveSelectedVehicleId } from "../state/selectedVehicle";
import { h } from "./dom";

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

export function voucherChips(career: CareerState, go: (scene: string) => void): HTMLElement {
  const chip = (label: string, count: number, scene: string): HTMLElement => h("button", {
    type: "button", class: `chip${count > 0 ? " on" : ""}`, onclick: () => go(scene),
  }, label, h("b", {}, `× ${count}`));
  return h("div", { class: "chips" },
    chip("Полное ТО", career.vouchers.service, "ServiceScene"),
    chip("Улучшение", career.vouchers.upgrade, "PartsCatalogScene"));
}
