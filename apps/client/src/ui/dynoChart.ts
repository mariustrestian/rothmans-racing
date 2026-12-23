import type { EngineSimulationPoint } from "@rothmans/shared";
import { formatNumber, h } from "./dom";

const SVG_NS = "http://www.w3.org/2000/svg";

function path(points: Array<[number, number]>, className: string): SVGPathElement {
  const element = document.createElementNS(SVG_NS, "path");
  element.setAttribute("d", points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(""));
  element.setAttribute("class", className);
  return element;
}

/**
 * Power and torque over RPM. Both series share one numeric scale, so a single axis
 * is enough. An optional reference curve is drawn dashed for comparison.
 */
export function dynoChart(curve: EngineSimulationPoint[], reference?: EngineSimulationPoint[]): HTMLElement {
  const all = [...curve, ...(reference ?? [])];
  const minRpm = Math.min(...all.map((p) => p.rpm));
  const maxRpm = Math.max(...all.map((p) => p.rpm));
  const top = Math.ceil(Math.max(...all.map((p) => Math.max(p.powerHp, p.torqueNm))) * 1.08 / 50) * 50;
  const x = (rpm: number): number => (rpm - minRpm) / Math.max(1, maxRpm - minRpm) * 1000;
  const y = (value: number): number => 400 - value / top * 400;
  const line = (data: EngineSimulationPoint[], key: "powerHp" | "torqueNm", className: string): SVGPathElement =>
    path(data.map((p) => [x(p.rpm), y(p[key])]), className);

  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 1000 400");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "График мощности и крутящего момента по оборотам");
  for (let i = 0; i <= 4; i += 1) svg.append(path([[0, i * 100], [1000, i * 100]], "grid"));
  if (reference) svg.append(line(reference, "torqueNm", "torque ref"), line(reference, "powerHp", "power ref"));
  svg.append(line(curve, "torqueNm", "torque"), line(curve, "powerHp", "power"));

  const peakPower = curve.reduce((a, b) => (b.powerHp > a.powerHp ? b : a));
  const peakTorque = curve.reduce((a, b) => (b.torqueNm > a.torqueNm ? b : a));
  const summary = `Пик: ${formatNumber(peakPower.powerHp)} л.с. при ${formatNumber(peakPower.rpm)}, `
    + `${formatNumber(peakTorque.torqueNm)} Н·м при ${formatNumber(peakTorque.rpm)} об/мин`;
  const readout = h("p", { class: "chart-readout" }, summary);
  const cursor = h("div", { class: "chart-cursor", hidden: true });
  const plot = h("div", { class: "chart-plot" }, svg, cursor);

  const inspect = (event: PointerEvent): void => {
    const box = plot.getBoundingClientRect();
    const rpm = minRpm + Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * (maxRpm - minRpm);
    const point = curve.reduce((a, b) => (Math.abs(b.rpm - rpm) < Math.abs(a.rpm - rpm) ? b : a));
    cursor.hidden = false;
    cursor.style.left = `${x(point.rpm) / 10}%`;
    readout.textContent = `${formatNumber(point.rpm)} об/мин: ${formatNumber(point.powerHp)} л.с., ${formatNumber(point.torqueNm)} Н·м`;
  };
  plot.addEventListener("pointermove", inspect);
  plot.addEventListener("pointerdown", inspect);
  plot.addEventListener("pointerleave", () => { cursor.hidden = true; readout.textContent = summary; });

  return h("figure", { class: "chart" },
    h("figcaption", { class: "legend" },
      h("span", { class: "key power" }, "Мощность, л.с."),
      h("span", { class: "key torque" }, "Момент, Н·м"),
      reference && h("span", { class: "key ref" }, "Сток")),
    h("div", { class: "chart-body" },
      h("div", { class: "chart-y" }, [4, 3, 2, 1, 0].map((i) => h("span", {}, formatNumber(top * i / 4)))),
      plot),
    h("div", { class: "chart-x" }, [0, 1, 2, 3, 4].map((i) =>
      h("span", {}, formatNumber((minRpm + (maxRpm - minRpm) * i / 4) / 1000, 1)))),
    h("p", { class: "hint" }, "Обороты, тыс. в минуту"),
    readout);
}
