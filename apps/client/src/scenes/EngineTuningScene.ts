import { knockDamageSeverity, normalizeEngineECUSettings, resolveEngineMechanicalLimits, summarizeVehicle } from "@rothmans/shared";
import type { EngineECUSettings, EngineSpec } from "@rothmans/shared";
import { loadEngineECUSettings, saveEngineECUSettings } from "../state/ecuStorage";
import { getSelectedVehicle } from "../state/selectedVehicle";
import { loadBuiltVehicle } from "../state/currentBuild";
import { formatNumber, h } from "../ui/dom";
import { dynoChart } from "../ui/dynoChart";
import { DomScene, type NavKey } from "../ui/screen";
import { button, pageTitle, panel, slider, stat } from "../ui/widgets";

type NumericKey = Exclude<keyof EngineECUSettings, "launchControlEnabled">;

export class EngineTuningScene extends DomScene {
  protected readonly navKey: NavKey = "ecu";

  constructor() { super("EngineTuningScene"); }

  private engine(): EngineSpec {
    // Ensure the canonical VehicleBuild exists before this screen reads/writes ECU calibration.
    return loadBuiltVehicle().engine;
  }

  protected build(): HTMLElement[] {
    const engine = this.engine();
    let settings = loadEngineECUSettings(engine);
    const results = h("div", { class: "results" });
    const showResults = (): void => {
      const base = getSelectedVehicle();
      const tuned = loadBuiltVehicle();
      const factoryVehicle = {
        ...tuned,
        engine: {
          ...tuned.engine,
          ecu: normalizeEngineECUSettings(tuned.engine, base.engine.ecu),
        },
      };
      const factory = summarizeVehicle(factoryVehicle);
      tuned.engine = { ...tuned.engine, ecu: settings };
      const summary = summarizeVehicle(tuned);
      const risk = summary.peakPower.knockRisk;
      const riskLabel = risk >= 0.45 ? "Высокий" : risk >= 0.2 ? "Средний" : "Низкий";
      results.replaceChildren(
        h("dl", { class: "stats" },
          stat("Мощность", formatNumber(summary.peakPower.powerHp), "л.с."),
          stat("Крутящий момент", formatNumber(summary.peakTorque.torqueNm), "Н·м"),
          h("div", { class: `stat risk-${risk >= 0.45 ? "high" : risk >= 0.2 ? "mid" : "low"}` },
            h("dt", {}, "Риск детонации"), h("dd", {}, riskLabel))),
        ...(knockDamageSeverity(tuned.engine) > 0
          ? [h("p", { class: "risk-high" }, "Такая настройка изнашивает мотор в каждой гонке. Уменьшите угол опережения, наддув или обогатите смесь.")]
          : []),
        dynoChart(summary.curve, factory.curve));
    };
    const update = <K extends keyof EngineECUSettings>(key: K, value: EngineECUSettings[K]): void => {
      settings = normalizeEngineECUSettings(engine, { ...settings, [key]: value });
      saveEngineECUSettings(settings);
      showResults();
    };
    const field = (key: NumericKey, label: string, min: number, max: number, step: number,
      format: (value: number) => string, hint?: string): HTMLElement =>
      slider({ id: key, label, min, max, step, value: settings[key], format, hint, onInput: (value) => update(key, value) });

    const { idleRpm } = engine.geometry;
    const redlineRpm = resolveEngineMechanicalLimits(engine).maximumRpm;
    const boostMax = engine.turbocharger?.maxBoostBar ?? 0;
    const launchMin = Math.min(redlineRpm - 300, Math.max(idleRpm + 300, 1500));
    const diesel = engine.fuelSystem.fuelDensityKgL > 0.8;
    showResults();
    return [
      pageTitle("Блок управления двигателем", "Изменения сохраняются сразу.",
        button("Вернуть заводские", () => {
          saveEngineECUSettings(normalizeEngineECUSettings(engine, getSelectedVehicle().engine.ecu));
          this.refresh();
        }, "ghost")),
      h("div", { class: "grid split" },
        panel("Калибровка",
          field("boostTargetBar", "Наддув", 0, boostMax, 0.05, (v) => `${formatNumber(v, 2)} бар`,
            boostMax === 0 ? "Атмосферный двигатель: наддува нет."
              : "Сверх завода мотору нужны меньший угол и смесь богаче."),
          field("targetLambda", "Смесь под нагрузкой (λ)", 0.72, engine.induction === "turbocharged" ? 1.1 : 0.98, 0.01,
            (v) => formatNumber(v, 2), diesel ? "Дизель рассчитан на бедную смесь: обогащение мощности не прибавляет."
              : "Меньше значение — богаче смесь и выше расход топлива."),
          field("highLoadIgnitionAdvanceDeg", diesel ? "Опережение впрыска" : "Опережение зажигания", 8, 36, 1, (v) => `${v}°`,
            "Завод оставляет запас. Ищите максимум мощности без риска детонации."),
          field("revLimiterRpm", "Отсечка", Math.min(redlineRpm, Math.max(idleRpm + 500, 4500)), redlineRpm, 100,
            (v) => `${formatNumber(v)} об/мин`),
          field("launchControlRpm", "Обороты старта", launchMin, Math.max(launchMin, redlineRpm - 300), 100,
            (v) => `${formatNumber(v)} об/мин`),
          h("label", { class: "switch" },
            h("input", {
              type: "checkbox", checked: settings.launchControlEnabled,
              onchange: (event: Event) => update("launchControlEnabled", (event.target as HTMLInputElement).checked),
            }),
            "Лонч-контроль: держать обороты старта при удержании «Старт»")),
        panel("Результат", results)),
    ];
  }
}
