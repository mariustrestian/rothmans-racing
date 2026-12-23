import { VEHICLE_CATALOG, summarizeVehicle } from "@rothmans/shared";
import { VEHICLE_INFO, describeDriveline } from "../assets/vehicleInfo";
import { vehicleSpriteUrl } from "../assets/vehicleSprites";
import { loadCurrentVehicle } from "../state/currentBuild";
import { loadSelectedVehicleId, saveSelectedVehicleId } from "../state/selectedVehicle";
import { formatNumber, h } from "../ui/dom";
import { DomScene, type NavKey } from "../ui/screen";
import { button, pageTitle, panel, stat } from "../ui/widgets";

export class GarageScene extends DomScene {
  protected readonly navKey: NavKey = "garage";

  constructor() { super("GarageScene"); }

  protected build(): HTMLElement[] {
    const selected = loadSelectedVehicleId();
    const vehicle = loadCurrentVehicle();
    const info = VEHICLE_INFO[vehicle.id]!;
    const summary = summarizeVehicle(vehicle);
    return [
      pageTitle("Гараж", "Выберите машину и дистанцию. Тюнинг у каждой машины свой."),
      h("div", { class: "car-list", role: "group", "aria-label": "Автомобили" },
        VEHICLE_CATALOG.map((car) => h("button", {
          type: "button", class: "car-card", "aria-pressed": String(car.id === selected), "data-focus": car.id,
          onclick: () => { saveSelectedVehicleId(car.id); this.refresh(); },
        },
          h("img", { src: vehicleSpriteUrl(car.id), alt: "" }),
          h("b", {}, VEHICLE_INFO[car.id]!.short)))),
      h("section", { class: "panel showcase" },
        h("div", { class: "stage" },
          h("img", { src: vehicleSpriteUrl(vehicle.id), alt: vehicle.displayName, style: `--car:${info.lengthM}` })),
        h("div", { class: "showcase-head" },
          h("div", {},
            h("h2", {}, vehicle.displayName),
            h("p", {}, `${vehicle.modelYear} г., ${info.color.toLowerCase()}`)),
          h("div", { class: "actions" },
            button("Заезд на 500 м", () => this.go("RacingScene", { distanceM: 500 }), "primary"),
            button("Заезд на 1000 м", () => this.go("RacingScene", { distanceM: 1000 }), "primary"),
            button("Тюнинговать", () => this.go("VehicleLabScene"), "ghost"))),
        h("dl", { class: "stats" },
          stat("Мощность", formatNumber(summary.peakPower.powerHp), "л.с."),
          stat("Крутящий момент", formatNumber(summary.peakTorque.torqueNm), "Н·м"),
          stat("Масса с водителем", formatNumber(summary.totalMassKg), "кг"),
          stat("На тонну", formatNumber(summary.peakPower.powerHp / summary.totalMassKg * 1000), "л.с."))),
      panel("Паспорт автомобиля", h("dl", { class: "spec" },
        ...[["Двигатель", info.engine], ["Заводские данные", info.factory],
          ["Трансмиссия", describeDriveline(vehicle.drivetrain, vehicle.transmissionType, vehicle.transmission.gearRatios.length)],
          ["Шины", `${vehicle.frontTires.widthMm}/${vehicle.frontTires.aspectRatio} R${vehicle.frontTires.rimDiameterIn}`],
        ].flatMap(([name, value]) => [h("dt", {}, name!), h("dd", {}, value!)]))),
    ];
  }
}
