import { HERO_CAR_ID, HERO_DRIVER, starterVehicles, summarizeVehicle } from "@rothmans/shared";
import { VEHICLE_INFO, describeDriveline } from "../assets/vehicleInfo";
import { vehicleSpriteUrl } from "../assets/vehicleSprites";
import { carImage } from "../race/paintCar";
import { loadCareer, startCareer } from "../state/career";
import { formatNumber, h } from "../ui/dom";
import { DomScene, type NavKey } from "../ui/screen";
import { button, pageTitle, stat } from "../ui/widgets";

export class StarterScene extends DomScene {
  protected readonly navKey: NavKey = "starter";

  private lost = false;

  constructor() { super("StarterScene"); }

  init(data: { lost?: boolean }): void {
    this.lost = data.lost === true;
  }

  protected build(): HTMLElement[] {
    const screen = this.lost ? this.buildStarters() : this.buildPrologue();
    // Reached through "start over": the old career is untouched until a new car is taken.
    if (loadCareer()) {
      screen.push(h("div", { class: "actions" },
        button("Отмена: вернуться к своей карьере", () => this.go("MainMenuScene"), "ghost", { "data-focus": "cancel" })));
    }
    return screen;
  }

  private buildStarters(): HTMLElement[] {
    return [
      pageTitle("Всё с нуля",
        "W202 теперь у Фомы. На последние деньги вы берёте одну из трёх слабейших машин. Впереди Северная Десятка."),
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

  private buildPrologue(): HTMLElement[] {
    const info = VEHICLE_INFO[HERO_CAR_ID]!;
    return [
      pageTitle("Пролог: гонка на машину",
        "Вас знают в Бричанах и Единцах. Вы приехали в Бельцы на уникальном W202 с четырьмя турбинами. Местный Фома на заряженной Opel Astra самоуверенно предлагает 500 метров, машина против машины. Лёгкая прогулка."),
      h("article", { class: "panel showcase" },
        h("div", { class: "stage" },
          carImage(HERO_CAR_ID, HERO_DRIVER.look, { alt: "Ваш W202", style: `--car:${info.lengthM}` })),
        h("p", { class: "hint" }, "Выжмите сцепление, дайте газ и отпустите сцепление на зелёный."),
        h("div", { class: "actions" },
          button("На старт", () => this.go("RacingScene", { prologue: true }), "primary"),
          button("Пропустить пролог", () => { this.lost = true; this.refresh(); }, "ghost"))),
    ];
  }
}
