import {
  applyTransmissionTuning,
  calculateGearSpeedTable,
  estimateDragRun,
  getDefaultTransmissionTuning,
  normalizeTransmissionTuning,
  recommendedUpshiftRpm,
} from "@rothmans/shared";
import type { TransmissionTuningSettings } from "@rothmans/shared";
import { loadBuiltVehicle } from "../state/currentBuild";
import { loadTransmissionTuning, saveTransmissionTuning } from "../state/transmissionStorage";
import { formatNumber, h } from "../ui/dom";
import { DomScene, type NavKey } from "../ui/screen";
import { button, pageTitle, panel, slider, stat } from "../ui/widgets";

/** Slightly above the 0.05 minimum gap so float rounding cannot reject a setup. */
const GEAR_GAP = 0.06;

export class TransmissionTuningScene extends DomScene {
  protected readonly navKey: NavKey = "gearbox";

  constructor() { super("TransmissionTuningScene"); }

  protected build(): HTMLElement[] {
    const vehicle = loadBuiltVehicle();
    let settings = loadTransmissionTuning(vehicle);
    const speeds = h("div", { class: "bars" });
    const distances = [500, 1000] as const;
    const factory = applyTransmissionTuning(vehicle, getDefaultTransmissionTuning(vehicle));
    const factoryTimes = distances.map((distance) => estimateDragRun(factory, distance).timeS);
    const upshiftRpm = recommendedUpshiftRpm(vehicle);
    const times = h("dl", { class: "stats" });
    let pending = 0;
    const showTimes = (): void => {
      const tuned = applyTransmissionTuning(vehicle, settings);
      times.replaceChildren(...distances.map((distance, index) => {
        const time = estimateDragRun(tuned, distance).timeS;
        const delta = time - factoryTimes[index]!;
        const sign = delta > 0.005 ? "+" : delta < -0.005 ? "−" : "±";
        return stat(`${distance} м`, formatNumber(time, 2), "с", `${sign}${formatNumber(Math.abs(delta), 2)} с к заводским`);
      }));
    };
    const showSpeeds = (): void => {
      // The estimate drives two whole runs per distance, so wait for the slider to rest.
      window.clearTimeout(pending);
      pending = window.setTimeout(showTimes, 250);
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
    showTimes();
    return [
      pageTitle("Коробка передач", "Большее число даёт более резкий разгон и меньшую скорость на передаче.",
        button("Вернуть заводские", () => { saveTransmissionTuning(getDefaultTransmissionTuning(vehicle)); this.refresh(); }, "ghost")),
      h("div", { class: "grid split" },
        panel("Настройка",
          slider({ id: "final", label: "Главная пара", min: 2, max: 6, step: 0.05, value: settings.finalDriveRatio,
            format: (v) => formatNumber(v, 2), onInput: (finalDriveRatio) => save({ ...settings, finalDriveRatio }) }),
          ...gears),
        panel("Результат", times, speeds,
          h("p", {}, "Расчётное время при ровном старте. Подберите передачи под дистанцию заезда."))),
    ];
  }
}
