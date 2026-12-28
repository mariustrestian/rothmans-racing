import { LOW_FLUID } from "@rothmans/shared";
import type { CarCondition, FaultId, WearNote } from "@rothmans/shared";

/** Name and what the driver feels. */
export const FAULT_TEXT: Record<FaultId, [string, string]> = {
  misfire: ["Пропуски в цилиндре", "Двигатель потерял мощность."],
  "boost-leak": ["Утечка наддува", "Давление наддува почти вдвое ниже."],
  "clutch-slip": ["Замасленное сцепление", "Сцепление проскальзывает под нагрузкой."],
  radiator: ["Течь радиатора", "Антифриз уходит, двигатель перегревается."],
  "oil-leak": ["Течь масла", "Масло уходит после каждого заезда."],
  puncture: ["Повреждённая шина", "Зацеп с дорогой заметно хуже."],
  gearbox: ["Тугая коробка передач", "Переключения стали медленными."],
};

const WEAR_PART: Record<WearNote["part"], string> = { engine: "Мотор", clutch: "Сцепление", tyres: "Шины" };
const WEAR_CAUSE: Record<WearNote["causes"][number], string> = {
  knock: "детонация", overheat: "перегрев", limiter: "отсечка", "low-fluid": "мало масла или антифриза",
  "throttle-shifts": "переключения с нажатым газом", "clutch-heat": "перегрев сцепления", wheelspin: "пробуксовка",
};

export function wearText(note: WearNote): string {
  return `${WEAR_PART[note.part]} −${Math.round(note.lost * 100)} %: ${note.causes.map((c) => WEAR_CAUSE[c]).join(", ")}.`;
}

export function carWarnings(c: CarCondition): string[] {
  const warnings: string[] = [];
  if (c.fault) warnings.push(`Поломка: ${FAULT_TEXT[c.fault][0].toLowerCase()}`);
  if (c.oil < LOW_FLUID) warnings.push("Замените масло: двигатель изнашивается");
  if (c.coolant < LOW_FLUID) warnings.push("Мало антифриза: перегрев");
  if (c.tyres < 0.3) warnings.push("Шины почти стёрты");
  if (c.clutch < 0.3) warnings.push("Сцепление на исходе");
  if (c.engine < 0.6) warnings.push("Двигателю нужен ремонт");
  return warnings;
}
