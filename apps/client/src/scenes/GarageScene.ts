import { HERO_CAR_ID, VEHICLE_CATALOG, getBoss, summarizeVehicle } from "@rothmans/shared";
import { VEHICLE_INFO, describeDriveline } from "../assets/vehicleInfo";
import { vehicleSpriteUrl } from "../assets/vehicleSprites";
import { CAR_PRICES, buyCar, loadCareer } from "../state/career";
import { loadCurrentVehicle } from "../state/currentBuild";
import { getSelectedVehicle, saveSelectedVehicleId } from "../state/selectedVehicle";
import { formatNumber, h } from "../ui/dom";
import { DomScene, type NavKey } from "../ui/screen";
import { button, pageTitle, panel, stat } from "../ui/widgets";

export class GarageScene extends DomScene {
  protected readonly navKey: NavKey = "garage";

  /** Car shown in the showroom that has not been bought yet. */
  private previewId: string | null = null;

  constructor() { super("GarageScene"); }

  override create(): void {
    this.previewId = null;
    super.create();
  }

  protected build(): HTMLElement[] {
    const career = loadCareer()!;
    const selected = this.previewId ?? getSelectedVehicle().id;
    const forSale = this.previewId !== null;
    const vehicle = forSale ? VEHICLE_CATALOG.find((car) => car.id === selected)! : loadCurrentVehicle();
    const info = VEHICLE_INFO[vehicle.id]!;
    const summary = summarizeVehicle(vehicle);
    const price = CAR_PRICES[vehicle.id]!;
    return [
      pageTitle("Гараж", "Ваши машины и автосалон. Тюнинг у каждой машины свой."),
      h("div", { class: "car-list", role: "group", "aria-label": "Автомобили" },
        VEHICLE_CATALOG.map((car) => h("button", {
          type: "button", class: "car-card", "aria-pressed": String(car.id === selected), "data-focus": car.id,
          onclick: () => {
            this.previewId = career.cars[car.id] ? null : car.id;
            if (career.cars[car.id]) saveSelectedVehicleId(car.id);
            this.refresh();
          },
        },
          h("img", { src: vehicleSpriteUrl(car.id), alt: "" }),
          h("b", {}, VEHICLE_INFO[car.id]!.short),
          h("span", { class: "hint" }, career.cars[car.id]?.boss ? `Трофей: ${getBoss(career.cars[car.id]!.boss!)!.name}` : career.cars[car.id] ? "В гараже" : car.id === HERO_CAR_ID ? "Ваш, у Фомы" : `${formatNumber(CAR_PRICES[car.id]!)} RC`)))),
      h("section", { class: "panel showcase" },
        h("div", { class: "stage" },
          h("img", { src: vehicleSpriteUrl(vehicle.id), alt: vehicle.displayName, style: `--car:${info.lengthM}` })),
        h("div", { class: "showcase-head" },
          h("div", {},
            h("h2", {}, vehicle.displayName),
            !forSale && career.cars[vehicle.id]!.boss
              ? h("p", { class: "trophy" }, `Машина босса: ${getBoss(career.cars[vehicle.id]!.boss!)!.name}`) : false,
            h("p", {}, `${vehicle.modelYear} г., ${info.color.toLowerCase()}`),
            forSale
              ? vehicle.id !== HERO_CAR_ID && career.credits < price && h("p", { class: "hint" }, `Не хватает ${formatNumber(price - career.credits)} RC`)
              : h("p", { class: "hint" }, `Пробег ${formatNumber(career.cars[vehicle.id]!.condition.odometerKm)} км`)),
          h("div", { class: "actions" }, forSale
            ? vehicle.id === HERO_CAR_ID ? h("p", { class: "hint" }, "Победите Фому, чтобы вернуть его.") : button(`Купить за ${formatNumber(price)} RC`,
              () => { if (buyCar(vehicle.id)) this.previewId = null; this.refresh(); }, "primary", { disabled: career.credits < price })
            : [button("К заездам", () => this.go("MainMenuScene"), "primary"),
              button("Тюнинговать", () => this.go("PartsCatalogScene"), "ghost"),
              button("Сервис", () => this.go("ServiceScene"), "ghost")])),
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
