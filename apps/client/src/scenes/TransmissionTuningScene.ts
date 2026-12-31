import {
  applyChassisTuning,
  applyTransmissionTuning,
  calculateGearSpeedTable,
  getDefaultTransmissionTuning,
  normalizeTransmissionTuning,
  recommendedUpshiftRpm,
} from "@rothmans/shared";
import type { TransmissionTuningSettings, VehicleSpec } from "@rothmans/shared";
import { loadChassisTuning } from "../state/chassisStorage";
import { loadBuiltVehicle } from "../state/currentBuild";
import { loadTransmissionTuning, saveTransmissionTuning } from "../state/transmissionStorage";
import { formatNumber, h } from "../ui/dom";
import { DomScene, type NavKey } from "../ui/screen";
import { raceTimes } from "../ui/raceTimes";
import { button, pageTitle, panel, slider } from "../ui/widgets";

/** Slightly above the 0.05 minimum gap so float rounding cannot reject a setup. */
const GEAR_GAP = 0.06;

export class TransmissionTuningScene extends DomScene {
  protected readonly navKey: NavKey = "gearbox";

  constructor() { super("TransmissionTuningScene"); }

  protected build(): HTMLElement[] {
    const vehicle = loadBuiltVehicle();
    let settings = loadTransmissionTuning(vehicle);
    const speeds = h("div", { class: "bars" });
    const upshiftRpm = recommendedUpshiftRpm(vehicle);
    const chassis = loadChassisTuning(vehicle);
    const withGears = (gears: TransmissionTuningSettings): VehicleSpec =>
      applyChassisTuning(applyTransmissionTuning(vehicle, gears), chassis);
    const times = raceTimes(withGears(getDefaultTransmissionTuning(vehicle)), () => withGears(settings));
    const showSpeeds = (): void => {
      const table = calculateGearSpeedTable(applyTransmissionTuning(vehicle, settings));
      const fastest = Math.max(...table.map((row) => row.speedAtRpmLimitKph));
      speeds.replaceChildren(...table.map((row) => h("div", { class: "bar" },
        h("span", {}, `${row.gearNumber}-я`),
        h("i", { style: `--fill:${row.speedAtRpmLimitKph / fastest}` }),
        h("b", {}, `${formatNumber(row.speedAtRpmLimitKph)} км/ч`))),
        h("p", {}, `Обороты после переключения с ${formatNumber(upshiftRpm)}: ${settings.gearRatios.slice(1)
          .map((ratio, index) => formatNumber(upshiftRpm * ratio / settings.gearRatios[index]!)).join(" · ")}`));
    };
    const save = (next: TransmissionTuningSettings): void => {
      settings = normalizeTransmissionTuning(vehicle, next);
      saveTransmissionTuning(settings);
      showSpeeds();
      times.update();
    };

    const gears = settings.gearRatios.map((ratio, index) => slider({
      id: `gear-${index}`, label: `${index + 1}-я передача`, min: 0.5, max: 5.5, step: 0.01, value: ratio,
      format: (v) => formatNumber(v, 2),
      onInput: (value) => {
        // Keep ratios strictly descending; an invalid set would reset every gear to stock.
        const upper = index === 0 ? 5.5 : settings.gearRatios[index - 1]! - GEAR_GAP;
        const lower = index === settings.gearRatios.length - 1 ? 0.5 : settings.gearRatios[index + 1]! + GEAR_GAP;
        const clamped = Math.round(Math.min(upper, Math.max(lower, value)) * 100) / 100;
        const gearRatios = [...settings.gearRatios];
        gearRatios[index] = clamped;
        save({ ...settings, gearRatios });
        const input = document.querySelector<HTMLInputElement>(`#gear-${index}`)!;
        if (clamped !== value) {
          input.value = String(clamped);
          input.parentElement!.querySelector("output")!.textContent = formatNumber(clamped, 2);
        }
      },
    }));
    showSpeeds();
    return [
      pageTitle("Коробка передач", "Большее число даёт более резкий разгон и меньшую скорость на передаче.",
        button("Вернуть заводские", () => { saveTransmissionTuning(getDefaultTransmissionTuning(vehicle)); this.refresh(); }, "ghost")),
      h("div", { class: "grid split" },
        panel("Настройка",
          slider({ id: "final", label: "Главная пара", min: 2, max: 6, step: 0.05, value: settings.finalDriveRatio,
            format: (v) => formatNumber(v, 2), onInput: (finalDriveRatio) => save({ ...settings, finalDriveRatio }) }),
          ...gears),
        panel("Результат", times.element, speeds,
          h("p", {}, "Расчётное время при ровном старте. Подберите передачи под дистанцию заезда."))),
    ];
  }
}
