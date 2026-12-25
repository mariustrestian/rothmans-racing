import { starterVehicles, summarizeVehicle } from "@rothmans/shared";
import { VEHICLE_INFO, describeDriveline } from "../assets/vehicleInfo";
import { vehicleSpriteUrl } from "../assets/vehicleSprites";
import { startCareer } from "../state/career";
import { formatNumber, h } from "../ui/dom";
import { DomScene, type NavKey } from "../ui/screen";
import { button, pageTitle, stat } from "../ui/widgets";

export class StarterScene extends DomScene {
  protected readonly navKey: NavKey = "starter";

  constructor() { super("StarterScene"); }

  protected build(): HTMLElement[] {
    return [
      pageTitle("Выберите первую машину",
        "Она достаётся бесплатно, в заводском состоянии. Денег на счету нет: зарабатывайте в заездах."),
      h("div", { class: "grid two" }, starterVehicles().map((car) => {
        const info = VEHICLE_INFO[car.id]!;
        const summary = summarizeVehicle(car);
        return h("article", { class: "panel showcase" },
          h("div", { class: "stage" },
            h("img", { src: vehicleSpriteUrl(car.id), alt: "", style: `--car:${info.lengthM}` })),
          h("div", {},
            h("h2", {}, car.displayName),
            h("p", { class: "hint" }, describeDriveline(car.drivetrain, car.transmissionType, car.transmission.gearRatios.length))),
          h("dl", { class: "stats" },
            stat("Мощность", formatNumber(summary.peakPower.powerHp), "л.с."),
            stat("Момент", formatNumber(summary.peakTorque.torqueNm), "Н·м"),
            stat("Масса", formatNumber(summary.totalMassKg), "кг")),
          button(`Начать на ${info.short}`, () => { startCareer(car.id); this.go("MainMenuScene"); }, "primary"));
      })),
    ];
  }
}
