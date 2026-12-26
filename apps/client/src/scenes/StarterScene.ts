import { HERO_CAR_ID, starterVehicles, summarizeVehicle } from "@rothmans/shared";
import { VEHICLE_INFO, describeDriveline } from "../assets/vehicleInfo";
import { vehicleSpriteUrl } from "../assets/vehicleSprites";
import { startCareer } from "../state/career";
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
    if (!this.lost) return this.buildPrologue();
    return [
      pageTitle("Всё сначала",
        "W202 теперь у Фомы. Возьмите простую машину, поднимитесь по четырём лигам и верните своё."),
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
        "У вас заряженный Mercedes W202, один из самых быстрых в городе. Фома на белой Opel Astra предлагает 500 метров. Ставка: машина против машины."),
      h("article", { class: "panel showcase" },
        h("div", { class: "stage" },
          h("img", { src: vehicleSpriteUrl(HERO_CAR_ID), alt: "Ваш W202", style: `--car:${info.lengthM}` })),
        h("p", { class: "hint" }, "Выжмите сцепление, дайте газ и отпустите сцепление на зелёный."),
        h("div", { class: "actions" },
          button("На старт", () => this.go("RacingScene", { prologue: true }), "primary"),
          button("Пропустить пролог", () => { this.lost = true; this.refresh(); }, "ghost"))),
    ];
  }
}
