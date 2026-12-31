import { calculateEnginePoint, calculateVehicleDynamics } from "@rothmans/shared";
import type { RoadSurface } from "@rothmans/shared";
import { loadCurrentVehicle } from "../state/currentBuild";
import { formatNumber, h } from "../ui/dom";
import { DomScene, type NavKey } from "../ui/screen";
import { pageTitle, panel, segmented, slider, stat } from "../ui/widgets";

export class VehicleDynamicsScene extends DomScene {
  protected readonly navKey: NavKey = "bench";
  private readonly bench = {
    gear: 0 as number | null, rpm: 4500, speed: 0, throttle: 1, brake: 0, clutch: 1,
    surface: "prepared-drag-strip" as RoadSurface,
  };

  constructor() { super("VehicleDynamicsScene"); }

  protected build(): HTMLElement[] {
    const vehicle = loadCurrentVehicle();
    const state = this.bench;
    const limit = Math.min(vehicle.engine.geometry.redlineRpm, vehicle.engine.ecu.revLimiterRpm);
    state.rpm = Math.min(limit, Math.max(vehicle.engine.geometry.idleRpm, state.rpm));
    const results = h("div", { class: "results" });
    const show = (): void => {
      const r = calculateVehicleDynamics(vehicle, {
        engineRpm: state.rpm,
        engineTorqueNm: calculateEnginePoint(vehicle.engine, state.rpm).torqueNm,
        gearIndex: state.gear, clutchEngagement: state.clutch, vehicleSpeedKph: state.speed,
        throttle: state.throttle, brakePedal: state.brake, roadSurface: state.surface, ambientTemperatureC: 25,
      });
      const d = r.driveline;
      results.replaceChildren(
        h("dl", { class: "stats" },
          stat("Ускорение", formatNumber(r.accelerationG, 2), "g"),
          stat("Тяга на колёсах", formatNumber(r.appliedDriveForceN), "Н", `запрошено ${formatNumber(r.requestedDriveForceN)}`),
          stat("Предел сцепления шин", formatNumber(r.drivenAxleGripLimitN), "Н"),
          stat("Риск пробуксовки", formatNumber(r.wheelSpinRisk * 100), "%"),
          stat("Момент на колёсах", formatNumber(d.gearboxOutputTorqueNm), "Н·м"),
          stat("Проскальзывание сцепления", d.clutchSlipRpm === null ? "—" : formatNumber(d.clutchSlipRpm), "об/мин"),
          stat("Тепло в сцеплении", formatNumber(d.clutchSlipPowerKw, 1), "кВт",
            d.clutchCapacityLimited ? "сцепление не держит момент" : ""),
          stat("Нагрузка на оси", `${formatNumber(r.frontNormalLoadN / 1000, 1)} / ${formatNumber(r.rearNormalLoadN / 1000, 1)}`, "кН", "передняя / задняя"),
          stat("Сопротивление воздуха", formatNumber(r.aerodynamicDragN), "Н"),
          stat("Сопротивление качению", formatNumber(r.rollingResistanceN), "Н"),
          stat("Тормозная сила", formatNumber(r.brakingForceN), "Н"),
          stat("Суммарная сила", formatNumber(r.netLongitudinalForceN), "Н")));
    };
    const field = (key: "rpm" | "speed" | "throttle" | "brake" | "clutch", label: string, min: number, max: number,
      step: number, format: (value: number) => string): HTMLElement =>
      slider({ id: key, label, min, max, step, value: state[key], format,
        onInput: (value) => { state[key] = value; show(); } });
    const percent = (v: number): string => `${formatNumber(v * 100)} %`;
    show();
    return [
      pageTitle("Стенд сцепления и тяги", "Мгновенный расчёт сил. На сохранённые настройки не влияет."),
      h("div", { class: "grid split" },
        panel("Условия",
          segmented("Передача", [{ value: null as number | null, label: "Н" },
            ...vehicle.transmission.gearRatios.map((_, i) => ({ value: i as number | null, label: String(i + 1) }))],
            state.gear, (gear) => { state.gear = gear; this.refresh(); }),
          segmented<RoadSurface>("Покрытие", [
            { value: "prepared-drag-strip", label: "Трек" },
            { value: "clean-asphalt", label: "Асфальт" },
            { value: "dusty-asphalt", label: "Пыльный" },
          ], state.surface, (surface) => { state.surface = surface; this.refresh(); }),
          field("rpm", "Обороты", vehicle.engine.geometry.idleRpm, limit, 50, (v) => formatNumber(v)),
          field("speed", "Скорость", 0, 300, 5, (v) => `${v} км/ч`),
          field("throttle", "Газ", 0, 1, 0.05, percent),
          field("brake", "Тормоз", 0, 1, 0.05, percent),
          field("clutch", "Замыкание сцепления", 0, 1, 0.05, percent)),
        panel("Силы", results)),
    ];
  }
}
