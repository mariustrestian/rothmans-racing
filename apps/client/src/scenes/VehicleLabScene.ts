import { calculateGearSpeedTable, summarizeVehicle } from "@rothmans/shared";
import { describeDriveline } from "../assets/vehicleInfo";
import { loadCurrentVehicle } from "../state/currentBuild";
import { getSelectedVehicle } from "../state/selectedVehicle";
import { loadInstalledPartIds } from "../state/vehicleBuildStorage";
import { formatNumber, h } from "../ui/dom";
import { dynoChart } from "../ui/dynoChart";
import { DomScene, type NavKey } from "../ui/screen";
import { pageTitle, panel, stat } from "../ui/widgets";

export class VehicleLabScene extends DomScene {
  protected readonly navKey: NavKey = "lab";

  constructor() { super("VehicleLabScene"); }

  protected build(): HTMLElement[] {
    const vehicle = loadCurrentVehicle();
    const stock = summarizeVehicle(getSelectedVehicle());
    const summary = summarizeVehicle(vehicle);
    const delta = (now: number, before: number): string => {
      const diff = Math.round(now - before);
      return diff === 0 ? "как в стоке" : `${diff > 0 ? "+" : "−"}${formatNumber(Math.abs(diff))} к стоку`;
    };
    return [
      pageTitle(vehicle.displayName,
        describeDriveline(vehicle.drivetrain, vehicle.transmissionType, vehicle.transmission.gearRatios.length)),
      h("dl", { class: "stats panel" },
        stat("Мощность", formatNumber(summary.peakPower.powerHp), "л.с.", delta(summary.peakPower.powerHp, stock.peakPower.powerHp)),
        stat("Крутящий момент", formatNumber(summary.peakTorque.torqueNm), "Н·м", delta(summary.peakTorque.torqueNm, stock.peakTorque.torqueNm)),
        stat("Масса с водителем", formatNumber(summary.totalMassKg), "кг", delta(summary.totalMassKg, stock.totalMassKg)),
        stat("Установлено деталей", formatNumber(loadInstalledPartIds().length))),
      panel("Моторный стенд", dynoChart(summary.curve, stock.curve),
        h("p", { class: "hint" }, "Расчётная модель, по реальному стенду не откалибрована.")),
      panel("Скорость на отсечке по передачам", h("dl", { class: "spec" },
        ...calculateGearSpeedTable(vehicle).flatMap((row) => [
          h("dt", {}, `${row.gearNumber}-я передача`),
          h("dd", {}, `${formatNumber(row.speedAtRpmLimitKph)} км/ч`),
        ]))),
    ];
  }
}
