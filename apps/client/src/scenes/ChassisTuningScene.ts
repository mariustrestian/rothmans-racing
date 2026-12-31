import {
  applyChassisTuning,
  applyTransmissionTuning,
  CHASSIS_LIMITS,
  getDefaultChassisTuning,
} from "@rothmans/shared";
import type { ChassisTuningSettings } from "@rothmans/shared";
import { loadChassisTuning, saveChassisTuning } from "../state/chassisStorage";
import { loadBuiltVehicle } from "../state/currentBuild";
import { loadTransmissionTuning } from "../state/transmissionStorage";
import { formatNumber, h } from "../ui/dom";
import { raceTimes } from "../ui/raceTimes";
import { DomScene, type NavKey } from "../ui/screen";
import { button, pageTitle, panel, slider } from "../ui/widgets";

export class ChassisTuningScene extends DomScene {
  protected readonly navKey: NavKey = "chassis";

  constructor() { super("ChassisTuningScene"); }

  protected build(): HTMLElement[] {
    const vehicle = loadBuiltVehicle();
    let settings = loadChassisTuning(vehicle);
    const geared = applyTransmissionTuning(vehicle, loadTransmissionTuning(vehicle));
    const times = raceTimes(geared, () => applyChassisTuning(geared, settings));
    const save = (patch: Partial<ChassisTuningSettings>): void => {
      settings = { ...settings, ...patch };
      saveChassisTuning(vehicle, settings);
      times.update();
    };
    const pressure = (id: string, label: string, key: "frontPressureKpa" | "rearPressureKpa"): HTMLElement => slider({
      id, label, min: CHASSIS_LIMITS.minPressureKpa, max: CHASSIS_LIMITS.maxPressureKpa, step: 5, value: settings[key],
      format: (v) => `${formatNumber(v)} кПа`, onInput: (value) => save({ [key]: value }),
    });
    return [
      pageTitle("Шасси", "Настройки сохраняются для каждой машины отдельно.",
        button("Вернуть заводские", () => { saveChassisTuning(vehicle, getDefaultChassisTuning(vehicle)); this.refresh(); }, "ghost")),
      h("div", { class: "grid split" },
        panel("Настройка",
          pressure("front-pressure", "Давление спереди", "frontPressureKpa"),
          pressure("rear-pressure", "Давление сзади", "rearPressureKpa"),
          slider({ id: "ride-height", label: "Клиренс", min: -CHASSIS_LIMITS.maxRideHeightMm, max: CHASSIS_LIMITS.maxRideHeightMm,
            step: 5, value: settings.rideHeightMm, format: (v) => `${v > 0 ? "+" : ""}${formatNumber(v)} мм`,
            onInput: (rideHeightMm) => save({ rideHeightMm }) })),
        panel("Результат", times.element,
          h("p", {}, "Приспущенные ведущие колёса лучше цепляются на старте, накачанные ведомые легче катятся. Мощным машинам это помогает сильнее, слабым лишнее спускать невыгодно."),
          h("p", {}, "Низкая посадка уменьшает сопротивление воздуха и перенос веса назад. Это помогает переднему приводу и мешает заднему на старте."))),
    ];
  }
}
