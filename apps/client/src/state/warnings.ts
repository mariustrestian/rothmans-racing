import { LOW_FLUID } from "@rothmans/shared";
import type { CarCondition, FaultId, WearNote } from "@rothmans/shared";

/** Name and what the driver feels. */
export const FAULT_TEXT: Record<FaultId, [string, string]> = {
  misfire: ["Пропуски зажигания", "Двигатель потерял мощность."],
  lambda: ["Умер лямбда-зонд", "Смесь плывёт, тяга чуть слабее."],
  injector: ["Забитая форсунка", "Один цилиндр недополучает топливо."],
  "fuel-pump": ["Устал бензонасос", "Двигателю не хватает топлива наверху."],
  "air-filter": ["Забитый воздушный фильтр", "Мотору тяжело дышать."],
  "boost-leak": ["Утечка наддува", "Давление наддува заметно ниже."],
  "turbo-seal": ["Течь масла из турбины", "Масло уходит во впуск: растёт риск разноса."],
  "head-gasket": ["Пробита прокладка ГБЦ", "Мощность упала, антифриз уходит."],
  "rod-knock": ["Стук вкладышей", "Двигатель стучит и быстро изнашивается."],
  radiator: ["Течь радиатора", "Антифриз уходит, двигатель перегревается."],
  "oil-leak": ["Течь масла", "Масло уходит после каждого заезда."],
  "exhaust-leak": ["Прогар выпуска", "Тяга чуть слабее."],
  "clutch-slip": ["Замасленное сцепление", "Сцепление проскальзывает под нагрузкой."],
  gearbox: ["Тугая коробка передач", "Переключения стали медленными."],
  "cv-joint": ["Хруст ШРУСа", "Часть тяги не доходит до колёс."],
  alignment: ["Сбит развал-схождение", "Машина катится хуже."],
  puncture: ["Повреждённая шина", "Зацеп с дорогой заметно хуже."],
  "blown-engine": ["Двигатель уничтожен", "Нужна капиталка: выступать нельзя."],
};

export const faultName = (id: FaultId): string => FAULT_TEXT[id][0].toLowerCase();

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
  for (const fault of c.faults) {
    warnings.push(`${fault.severity === 2 ? "Серьёзная поломка" : "Поломка"}: ${faultName(fault.id)}`);
  }
  if (c.oil < LOW_FLUID) warnings.push("Замените масло: двигатель изнашивается");
  if (c.coolant < LOW_FLUID) warnings.push("Мало антифриза: перегрев");
  if (c.tyres < 0.3) warnings.push("Шины почти стёрты");
  if (c.clutch < 0.3) warnings.push("Сцепление на исходе");
  if (c.engine < 0.6) warnings.push("Двигателю нужен ремонт");
  return warnings;
}
