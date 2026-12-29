/** Cosmetic options. None of them changes how a car drives. */
export type LookSlot =
  | "paint" | "finish" | "wheels" | "rimColor" | "tint" | "drop" | "decal" | "decalColor" | "neon" | "spoiler" | "intake";

export type Look = Record<LookSlot, string>;

export interface LookOption {
  id: string;
  name: string;
  /** RC; 0 for the factory state. */
  price: number;
  /** Swatch colour, where the option is a colour. */
  color?: string;
}

const free = (name = "Как с завода"): LookOption => ({ id: "stock", name, price: 0 });
const option = (id: string, name: string, price: number, color?: string): LookOption =>
  ({ id, name, price, ...(color ? { color } : {}) });
const colors = (price: number): LookOption[] => [
  option("black", "Чёрный", price, "#16161a"), option("white", "Белый", price, "#e9e9e6"),
  option("silver", "Серебро", price, "#a9adb3"), option("red", "Красный", price, "#b3121c"),
  option("blue", "Синий", price, "#1747a6"), option("lightblue", "Голубой", price, "#5aa9e0"),
  option("brown", "Коричневый", price, "#5c3a21"), option("green", "Зелёный", price, "#1d6b42"),
  option("yellow", "Жёлтый", price, "#e3b412"), option("orange", "Оранжевый", price, "#d8601a"),
  option("purple", "Фиолетовый", price, "#5a2a8c"),
];

export const LOOK_SLOTS: ReadonlyArray<{ slot: LookSlot; title: string; options: LookOption[] }> = [
  { slot: "paint", title: "Цвет кузова", options: [free(), ...colors(1500)] },
  { slot: "finish", title: "Покрытие", options: [free("Глянец"), option("matte", "Мат", 900)] },
  { slot: "wheels", title: "Диски", options: [free(), option("five", "Пять спиц", 1800),
    option("multi", "Многоспицевые", 2400), option("split", "Двойные спицы", 2800), option("dish", "Глубокая полка", 3500)] },
  { slot: "rimColor", title: "Цвет дисков (кроме заводских)", options: [free("Серебро"),
    option("black", "Чёрный", 400, "#1b1b1e"), option("white", "Белый", 400, "#e9e9e6"),
    option("gold", "Золото", 700, "#b8932f"), option("red", "Красный", 400, "#b3121c")] },
  { slot: "tint", title: "Тонировка", options: [free("Без тонировки"), option("light", "Лёгкая", 300),
    option("medium", "Средняя", 500), option("dark", "Глухая", 800)] },
  { slot: "drop", title: "Посадка", options: [free("Заводская"), option("low", "Занижение", 1200),
    option("slammed", "Сильное занижение", 2200)] },
  { slot: "decal", title: "Наклейки", options: [free("Без наклеек"), option("stripe", "Боковая полоса", 700),
    option("double", "Две полосы", 900), option("number", "Гоночный номер", 1100), option("flames", "Пламя", 1600)] },
  { slot: "decalColor", title: "Цвет наклеек", options: [free("Белый"),
    option("black", "Чёрный", 200, "#111114"), option("red", "Красный", 200, "#c01823"),
    option("yellow", "Жёлтый", 200, "#e3b412"), option("blue", "Синий", 200, "#1f6fd6")] },
  { slot: "neon", title: "Неон под днищем", options: [free("Без неона"),
    option("red", "Красный", 2000, "#ff2430"), option("blue", "Синий", 2000, "#2a7bff"),
    option("green", "Зелёный", 2000, "#24e07a"), option("purple", "Фиолетовый", 2000, "#a640ff"),
    option("white", "Белый", 2000, "#e8f2ff")] },
  { slot: "spoiler", title: "Спойлер", options: [free("Без спойлера"), option("lip", "Губа", 800),
    option("sport", "Спортивный", 1700), option("wing", "Антикрыло", 3200)] },
  { slot: "intake", title: "Воздухозаборник", options: [free("Без заборника"), option("scoop", "Ковш на капоте", 1400),
    option("shaker", "Высокий заборник", 2600)] },
];

export function findLookOption(slot: string, id: unknown): LookOption | undefined {
  return LOOK_SLOTS.find((item) => item.slot === slot)?.options.find((item) => item.id === id);
}

export function stockLook(): Look {
  return Object.fromEntries(LOOK_SLOTS.map(({ slot }) => [slot, "stock"])) as Look;
}

/** Anything unknown, from a save or from another player, falls back to the factory state. */
export function parseLook(data: unknown): Look {
  const saved = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
  const look = stockLook();
  for (const { slot } of LOOK_SLOTS) {
    if (findLookOption(slot, saved[slot])) look[slot] = saved[slot] as string;
  }
  return look;
}
