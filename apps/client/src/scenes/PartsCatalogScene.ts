import {
  ENGINE_PART_CATALOG,
  buildVehicleWithParts,
  installEnginePart,
  removeEnginePart,
  pruneIncompatibleParts,
  summarizeVehicle,
  voucherPartAllowed,
} from "@rothmans/shared";
import type { EnginePartCategory, EnginePartDefinition, VehicleSpec } from "@rothmans/shared";
import { VEHICLE_INFO } from "../assets/vehicleInfo";
import { carImage } from "../race/paintCar";
import { loadCareer, loadInstalledPartIds, spendUpgradeVoucher, togglePart, type CareerState, lookOf } from "../state/career";
import { loadBuiltVehicle } from "../state/currentBuild";
import { carPicker, voucherBanner } from "../ui/careerWidgets";
import { getSelectedVehicle } from "../state/selectedVehicle";
import { formatNumber, h } from "../ui/dom";
import { DomScene, type NavKey } from "../ui/screen";
import { button, pageTitle } from "../ui/widgets";
import { knownRun, requestRuns, runKey } from "../state/runTimes";
import type { RunJob } from "../state/runTimes";

const GROUPS: Array<{ label: string; categories: EnginePartCategory[] }> = [
  { label: "Наддув", categories: ["induction", "intercooler", "boost-control", "water-injection"] },
  { label: "Закись азота", categories: ["nitrous"] },
  { label: "Двигатель", categories: ["displacement", "compression", "bottom-end", "crankshaft", "flywheel",
    "cylinder-head", "camshaft", "valvetrain", "intake", "exhaust", "fuel-system", "fuel-pump"] },
  { label: "Охлаждение", categories: ["radiator", "coolant-fan", "water-pump", "oil-cooler", "oil-system"] },
  { label: "Трансмиссия", categories: ["clutch", "gearbox", "torque-converter", "differential", "driveline", "bearings"] },
  { label: "Шины и диски", categories: ["tyres", "wheels"] },
  { label: "Подвеска и аэродинамика", categories: ["springs", "weight-balance", "aero"] },
  { label: "Вес", categories: ["weight", "hood", "seats", "glazing", "battery"] },
];

const COOLING: EnginePartCategory[] = ["radiator", "coolant-fan", "water-pump", "oil-cooler", "oil-system"];

const SLOT: Record<EnginePartCategory, string> = {
  induction: "Наддув", intercooler: "Интеркулер", nitrous: "Закись азота", intake: "Впуск", exhaust: "Выпуск",
  camshaft: "Распредвалы", "cylinder-head": "Головка блока", "fuel-system": "Форсунки", "fuel-pump": "Бензонасос", "bottom-end": "Поршни и шатуны",
  radiator: "Радиатор", "oil-cooler": "Масляный радиатор",
  displacement: "Рабочий объём", compression: "Степень сжатия", valvetrain: "Клапанный механизм",
  crankshaft: "Коленвал", "water-injection": "Впрыск водометанола", "coolant-fan": "Вентиляторы",
  "water-pump": "Помпа", "oil-system": "Масляный поддон", driveline: "Карданный вал",
  differential: "Дифференциал", "torque-converter": "Гидротрансформатор",
  "boost-control": "Управление наддувом", "wheels": "Диски", "hood": "Капот", "seats": "Сиденья", "glazing": "Стёкла", "battery": "Аккумулятор", "aero": "Аэродинамика", "springs": "Пружины", "weight-balance": "Развесовка", "bearings": "Ступичные подшипники",
  flywheel: "Маховик", clutch: "Сцепление", gearbox: "Коробка передач", tyres: "Шины", weight: "Облегчение",
};

/** Display name and a plain description for every catalogue part. */
const TEXT: Record<string, [string, string]> = {
  "turbo-kit-street": ["Уличный турбокит", "Наддув 0,55 бар с ранним выходом. Ставится на атмосферный мотор."],
  "turbo-kit-race": ["Гоночный турбокит", "Наддув 1,0 бар: сильный, но приходит поздно."],
  "supercharger-roots": ["Компрессор Roots", "Тяга с самых низов. Часть мощности уходит на привод."],
  "supercharger-centrifugal": ["Центробежный нагнетатель", "Наддув растёт вместе с оборотами, лучше всего на верхах."],
  "turbo-stage-1": ["Турбина Stage 1", "Увеличенное колесо компрессора, наддув 1,6 бар."],
  "turbo-stage-2": ["Турбина Stage 2", "Гибридная турбина, наддув 2,1 бар."],
  "turbo-gtx2867r": ["Турбокомпрессор GTX2867R", "Много воздуха на верхах ценой отклика."],
  "front-mount-intercooler": ["Фронтальный интеркулер", "Охлаждает воздух после наддува."],
  "fuel-pump-340": ["Бензонасос 340 л/ч", "Нужен, только если штатный не успевает за форсунками и наддувом."],
  "fuel-pump-600": ["Два насоса, 600 л/ч", "Для самых сильных наддувных сборок."],
  "radiator-aluminium": ["Алюминиевый радиатор", "Ниже температура антифриза в долгом заезде под нагрузкой."],
  "oil-cooler": ["Масляный радиатор", "Ниже температура масла, давление держится лучше."],
  "nitrous-shot-50": ["Закись азота, 35 кВт", "Баллон на 5 секунд. Включается при полном газе."],
  "nitrous-shot-100": ["Закись азота, 60 кВт", "Баллон на 7 секунд. Нужно крепкое сцепление."],
  "nitrous-shot-150": ["Закись азота, 90 кВт", "Баллон на 9 секунд. Нужно очень крепкое сцепление."],
  "cold-air-intake": ["Холодный впуск", "Свободнее дышит холодным воздухом."],
  "sport-exhaust": ["Спортивный выхлоп", "Меньше противодавление и вес."],
  "stage-2-camshafts": ["Распредвалы Stage 2", "Сдвигают тягу к высоким оборотам."],
  "ported-cylinder-head": ["Доработанная ГБЦ", "Увеличенные каналы впуска и выпуска."],
  "injectors-750cc": ["Форсунки 750 см³/мин", "Запас топлива для сильного наддува."],
  "forged-bottom-end": ["Кованые поршни и шатуны", "Позволяют поднять давление в цилиндрах."],
  "forged-race-internals": ["Гоночный нижний конец", "Выдерживает экстремальный наддув."],
  "light-flywheel": ["Облегчённый маховик", "Мотор быстрее набирает и сбрасывает обороты."],
  "clutch-sport": ["Спортивное сцепление", "Держит в полтора раза больший момент."],
  "clutch-race": ["Двухдисковое сцепление", "Держит в 2,4 раза больший момент."],
  "short-shifter": ["Спортивная коробка", "Передачи переключаются быстрее."],
  "sequential-gearbox": ["Секвентальная коробка", "Переключения почти мгновенные."],
  "tyres-sport": ["Полуслики", "Больше сцепления с дорогой."],
  "tyres-drag": ["Драговые шины", "Максимальный зацеп на старте."],
  "weight-stage-1": ["Облегчение Stage 1", "Убраны лишние детали салона, −55 кг."],
  "weight-stage-2": ["Облегчение Stage 2", "Композитные панели и ковши, −130 кг."],

  "turbo-small-frame": ["Компактная шаровая турбина", "Быстрый отклик на небольшом моторе, но ограниченный расход воздуха."],
  "turbo-twinscroll": ["Турбина Twin-Scroll", "Раздельный поток выхлопа помогает отклику на совместимом коллекторе."],
  "injectors-1000cc": ["Форсунки 1000 см³/мин", "Большой запас производительности для мощных сборок."],
  "injectors-1300cc": ["Форсунки 1300 см³/мин", "Для очень мощных моторов; требуют соответствующей топливной системы."],
  "injectors-1600cc": ["Форсунки 1600 см³/мин", "Большие форсунки для мощных турбомоторов."],
  "injectors-2000cc": ["Форсунки 2000 см³/мин", "Экстремальная производительность для гоночных сборок."],
  "injectors-2500cc": ["Форсунки 2500 см³/мин", "Для экстремальных мощностных конфигураций; сохраняются ограничения по dead time и duty cycle."],
  "injectors-3000cc": ["Форсунки 3000 см³/мин", "Максимальная пропускная способность для специальных гоночных сборок."],
  "fuel-pump-450": ["Топливный насос 450 л/ч", "Больше подачи топлива под нагрузкой."],
  "fuel-pump-525": ["Топливный насос 525 л/ч", "Повышенная номинальная подача; давление и напряжение пока не формируют отдельную кривую насоса."],
  "fuel-pump-650": ["Топливный насос 650 л/ч", "Для экстремального расхода топлива; насос остаётся ограничителем максимальной подачи."],
  "fuel-pressure-regulator-350": ["Регулятор давления 3,5 бар", "Повышает перепад давления на форсунках до 350 кПа; подача насоса остаётся отдельным ограничением."],
  "fuel-pressure-regulator-400": ["Регулятор давления 4,0 бар", "Повышает перепад давления на форсунках до 400 кПа; расход форсунок растёт пропорционально корню из давления."],
  "intercooler-compact": ["Компактный интеркулер", "Хорошее охлаждение при меньшей массе."],
  "intercooler-pro": ["Гоночный фронтальный интеркулер", "Максимальный запас по температуре наддувочного воздуха."],
  "radiator-competition": ["Гоночный радиатор", "Повышенная теплоотдача для повторных заездов."],
  "oil-cooler-thermostatic": ["Термостатический маслокулер", "Улучшает охлаждение масла; термостат пока аппроксимирован."],
  "camshaft-stage-1": ["Распредвалы Stage 1", "Умеренный прирост подъёма и длительности фаз."],
  "camshaft-stage-3": ["Распредвалы Stage 3", "Смещают рабочий диапазон к высоким оборотам."],
  "cylinder-head-big-valve": ["ГБЦ с увеличенными клапанами", "Повышает пропускную способность головки."],
  "intake-ram-air": ["Воздухозаборник Ram-Air", "Отдельный передний канал подачи воздуха; совместим с другим впускным оборудованием."],
  "intake-manifold-plenum": ["Ресивер увеличенного объёма", "Улучшает пропускную способность впускного коллектора независимо от фильтра и воздуховода."],
  "intake-throttle-body-70mm": ["Дроссельная заслонка 70 мм", "Увеличивает пропускную способность впуска; отклик электронной заслонки отдельно не моделируется."],
  "exhaust-manifold-tubular": ["Трубчатый выпускной коллектор", "Уменьшает ограничение потока на выпуске; настройка импульсов не моделируется."],
  "exhaust-downpipe-3in": ["Даунпайп 3 дюйма", "Снижает сопротивление выпуска после турбины или коллектора."],
  "exhaust-high-flow-cat": ["Спортивный катализатор", "Снижает сопротивление выпуска, сохраняя каталитический элемент; очистка выхлопа не симулируется."],
  "exhaust-76mm": ["Выхлоп 76 мм", "Снижает ограничение потока на выпуске."],
  "forged-bottom-end-pro": ["Кованые поршни и H-beam шатуны", "Повышенный расчётный предел нагрузки двигателя."],
  "flywheel-ultralight": ["Сверхлёгкий маховик", "Двигатель быстрее набирает и сбрасывает обороты."],
  "clutch-triple-plate": ["Трёхдисковое сцепление", "Для передачи очень высокого крутящего момента."],
  "gearbox-close-ratio": ["Коробка Close-Ratio", "Плотный ряд передач пока представлен сокращением паузы переключения."],
  "tyres-slick": ["Полные драговые слики", "Максимальный зацеп на подготовленном покрытии."],
  "weight-stage-3": ["Облегчение Stage 3", "Глубокая гоночная подготовка кузова, −185 кг."],
  "twin-turbo-street": ["Twin Turbo, уличный", "Две малые турбины с ранним выходом: 0,5 бар или заводской наддув плюс 0,2."],
  "twin-turbo-race": ["Twin Turbo, гоночный", "Две крупные турбины: 0,9 бар или заводской наддув плюс 0,45. Выходят позже."],
  "rothman-quad-turbo": ["Quad Turbo Rothman", "Уникальные четыре турбины W202 главного героя. Не продаётся."],
  "quad-turbo": ["Quad Turbo", "Четыре турбины: 1,2 бар или заводской наддув плюс 0,7. Для моторов от 6 цилиндров и 2,4 л."],
  "big-bore-kit": ["Расточка блока", "Увеличенные цилиндры и поршни: объём +6%."],
  "stroker-kit": ["Строкер-кит", "Длинноходный коленвал и шатуны: объём +12%."],
  "high-compression-pistons": ["Поршни с высокой степенью сжатия", "Больше тяги, но ближе к детонации, особенно с наддувом."],
  "low-compression-pistons": ["Поршни с низкой степенью сжатия", "Запас по детонации для большого наддува, чуть меньше тяги."],
  "valve-spring-kit": ["Усиленные клапанные пружины", "Отсечка на 500 оборотов выше."],
  "titanium-valvetrain": ["Титановые клапаны", "Отсечка на 1000 оборотов выше."],
  "lightweight-crankshaft": ["Облегчённый коленвал", "Мотор быстрее набирает обороты."],
  "water-methanol-injection": ["Впрыск водометанола", "Дополнительно охлаждает воздух после наддува."],
  "electric-fan-kit": ["Два электровентилятора", "Больше воздуха через радиатор."],
  "high-flow-water-pump": ["Производительная помпа", "Антифриз циркулирует быстрее."],
  "baffled-oil-pan": ["Увеличенный масляный поддон", "Больше масла, оно медленнее греется."],
  "carbon-driveshaft": ["Карбоновый кардан", "Легче и с меньшими потерями."],
  "limited-slip-differential": ["Самоблокирующийся дифференциал", "Лучше зацеп ведущих колёс."],
  "drag-differential": ["Драговый заблокированный дифференциал", "Максимальный зацеп на прямой."],
  "high-stall-converter": ["Гидротрансформатор High-Stall", "Мотор раскручивается выше на старте."],
  "race-converter": ["Драговый гидротрансформатор", "Ещё более высокий stall и усиление момента."],
  "nitrous-shot-75": ["Закись 75", "47 кВт на 6 секунд."],
  "nitrous-shot-200": ["Закись 200", "125 кВт на 10 секунд."],
  "tyres-street-sport": ["Спортивная дорожная резина", "Чуть цепче обычной, греется быстро."],
  "tyres-track": ["Трековые полуслики", "Заметно больше зацепа, чем у спортивных."],
  "tyres-drag-pro": ["Профессиональные драг-радиалы", "Зацеп между радиалами и сликами."],
  "radiator-street": ["Усиленный радиатор", "Недорогой шаг вперёд по охлаждению."],
  "oil-cooler-compact": ["Компактный масляный радиатор", "Немного снижает температуру масла."],
  "intercooler-water-air": ["Водовоздушный интеркулер", "Самое сильное охлаждение наддувочного воздуха, но тяжёлый."],
  "electronic-boost-controller": ["Электронный буст-контроллер", "Наддув набирается на четверть быстрее."],
  "anti-lag-system": ["Система антилага", "Наддув приходит почти без задержки."],
  "clutch-kevlar": ["Кевларовое сцепление", "Держит почти вдвое больший момент."],
  "dog-box": ["Кулачковый ряд", "Переключения вдвое быстрее."],
  "low-friction-bearings": ["Подшипники с низким трением", "Машина катится легче."],
  "forged-wheels": ["Кованые диски", "Минус 18 кг."],
  "magnesium-wheels": ["Магниевые диски", "Минус 28 кг."],
  "carbon-hood": ["Карбоновый капот", "Минус 12 кг спереди."],
  "bucket-seats": ["Спортивные ковши", "Минус 28 кг."],
  "carbon-seat": ["Одно карбоновое сиденье", "Только водитель: минус 55 кг."],
  "polycarbonate-windows": ["Стёкла из поликарбоната", "Минус 22 кг."],
  "lithium-battery": ["Литиевый аккумулятор", "Минус 13 кг."],
  "front-splitter": ["Передний сплиттер", "Сопротивление воздуха −3%."],
  "aero-kit": ["Аэрообвес", "Сопротивление воздуха −7%. На 500 м даёт лишь сотые доли секунды."],
  "flat-underbody": ["Плоское днище", "Сопротивление воздуха −11%."],
  "sport-springs": ["Спортивные пружины", "Ниже центр тяжести: меньше клюёт, переднему приводу проще стартовать."],
  "drag-springs": ["Драговые пружины", "Больше вес уходит назад на старте: помогает заднему приводу, вредит переднему."],
  "battery-relocation": ["Перенос веса назад", "2% веса с передней оси на заднюю."],
};

interface Measure { hp: number; nm: number; kg: number; key: string }

export class PartsCatalogScene extends DomScene {
  protected readonly navKey: NavKey = "parts";
  private group = 0;
  /** Part awaiting a second click to confirm the purchase. */
  private confirmingId: string | null = null;
  /** The next part is taken with a voucher instead of money. */
  private useVoucher = false;
  private readonly measures = new Map<string, Measure>();
  /** Runs the current page still needs, and how to fill them in. */
  private jobs: RunJob[] = [];
  private fills: Array<() => void> = [];

  constructor() { super("PartsCatalogScene"); }

  override create(): void {
    this.confirmingId = null;
    this.useVoucher = false;
    this.measures.clear();
    super.create();
  }

  /** The quick figures; run times come from the worker, see `state/runTimes`. */
  private measure(base: VehicleSpec, partIds: string[], cooling = false): Measure {
    const id = runKey(base.id, partIds, cooling);
    let result = this.measures.get(id);
    if (!result) {
      const summary = summarizeVehicle(buildVehicleWithParts(base, partIds).vehicle);
      result = {
        hp: summary.peakPower.powerHp, nm: summary.peakTorque.torqueNm, kg: summary.totalMassKg, key: id,
      };
      this.measures.set(id, result);
      this.jobs.push({ key: id, vehicleId: base.id, partIds, cooling });
    } else if (!knownRun(id)) this.jobs.push({ key: id, vehicleId: base.id, partIds, cooling });
    return result;
  }

  protected build(): HTMLElement[] {
    this.jobs = [];
    this.fills = [];
    const base = getSelectedVehicle();
    // Migrate a legacy split save before the parts list reads installed hardware.
    loadBuiltVehicle();
    const career = loadCareer()!;
    const savedCar = career.cars[base.id]!;
    const car = { ...savedCar, installed: loadInstalledPartIds(base.id) };
    const stock = this.measure(base, []);
    const now = this.measure(base, car.installed);
    const meter = (label: string, value: string, fill: number, baseFill: number): HTMLElement =>
      h("div", { class: "meter" },
        h("span", {}, label),
        h("i", { style: `--fill:${Math.min(1, fill)};--base:${Math.min(1, baseFill)}` }),
        h("b", {}, value));
    const available = (part: EnginePartDefinition): boolean => {
      if (car.installed.includes(part.id)) return true;
      if (part.unique && !car.owned.includes(part.id)) return false;
      try {
        const next = installEnginePart(base, car.installed, part.id);
        // Do not sell a pump that delivers no more than the factory one.
        if (part.category === "fuel-pump") {
          const flow = (ids: readonly string[]): number =>
            buildVehicleWithParts(base, ids).vehicle.engine.fuelSystem.pumpFlowLph!;
          return flow(next) > flow(car.installed.filter((id) => !id.startsWith("fuel-pump")));
        }
        return true;
      } catch { return false; }
    };
    const group = GROUPS[this.group]!;
    const sections = group.categories.map((category) => {
      const parts = ENGINE_PART_CATALOG.filter((part) => part.category === category && available(part))
        .sort((a, b) => a.referencePriceCredits - b.referencePriceCredits);
      return h("section", { class: "slot" },
        h("h2", {}, SLOT[category]),
        parts.length > 0
          ? h("div", { class: "grid cards" }, parts.map((part) => this.card(base, part, car, career, now)))
          : h("p", { class: "hint" }, this.emptySlot(base, category)));
    });

    const page = [
      pageTitle("Тюнинг", base.displayName),
      ...(career.vouchers.upgrade > 0 ? [
        carPicker(career, base.id, () => { this.confirmingId = null; this.refresh(); }),
        voucherBanner("upgrade", career.vouchers.upgrade,
          this.useVoucher ? "Выберите любую подходящую деталь ниже. Она встанет на эту машину бесплатно."
            : "Одна деталь бесплатно на любую вашу машину.",
          button(this.useVoucher ? "Отменить" : "Выбрать деталь по талону",
            () => { this.useVoucher = !this.useVoucher; this.confirmingId = null; this.refresh(); },
            this.useVoucher ? "ghost" : "primary", { "data-focus": "voucher" })),
      ] : []),
      h("section", { class: "panel build" },
        h("div", { class: "stage" },
          carImage(base.id, lookOf(base.id), { style: `--car:${VEHICLE_INFO[base.id]!.lengthM}` })),
        h("div", { class: "meters" },
          meter("Мощность", `${formatNumber(now.hp)} л.с.`, now.hp / 450, stock.hp / 450),
          meter("Момент", `${formatNumber(now.nm)} Н·м`, now.nm / 600, stock.nm / 600),
          meter("Лёгкость", `${formatNumber(now.kg)} кг`, (1800 - now.kg) / 700, (1800 - stock.kg) / 700),
          this.later(() => {
            const time = knownRun(now.key)?.time;
            const baseTime = knownRun(stock.key)?.time;
            return meter("500 метров", time === undefined ? "считаю…" : `${formatNumber(time, 2)} с`,
              time === undefined ? 0 : (26 - time) / 12, baseTime === undefined ? 0 : (26 - baseTime) / 12);
          }))),
      h("div", { class: "tabs", role: "group", "aria-label": "Разделы тюнинга" }, GROUPS.map((item, index) =>
        h("button", {
          type: "button", "aria-pressed": String(index === this.group), "data-focus": `group-${index}`,
          onclick: () => { this.group = index; this.confirmingId = null; this.refresh(); },
        }, item.label))),
      ...sections,
    ];
    requestRuns(this.jobs, () => this.fills.forEach((fill) => fill()));
    return page;
  }

  /** A node that is redrawn in place as estimate runs finish. */
  private later(draw: () => HTMLElement): HTMLElement {
    let node = draw();
    let html = node.outerHTML;
    this.fills.push(() => {
      const next = draw();
      if (next.outerHTML === html) return;
      html = next.outerHTML;
      node.replaceWith(next);
      node = next;
    });
    return node;
  }

  private emptySlot(base: VehicleSpec, category: EnginePartCategory): string {
    if (category === "intercooler" && base.engine.induction !== "turbocharged") return "Сначала установите турбину или нагнетатель.";
    if (category === "torque-converter" && !base.transmission.torqueConverter) return "Только для машин с гидротрансформатором.";
    if ((category === "water-injection" || category === "boost-control") && base.engine.induction !== "turbocharged") return "Сначала установите турбину или нагнетатель.";
    return "Для этого двигателя деталей нет.";
  }

  private card(base: VehicleSpec, part: EnginePartDefinition, car: { owned: string[]; installed: string[] },
    career: CareerState, now: Measure): HTMLElement {
    const { credits } = career;
    const free = this.useVoucher && voucherPartAllowed(career, base.id, part.id);
    const fitted = car.installed.includes(part.id);
    const owned = car.owned.includes(part.id);
    const price = part.referencePriceCredits;
    const [name, description] = TEXT[part.id] ?? [part.name, part.description];
    const cooling = COOLING.includes(part.category);
    // Cooling cards also need the fitted build's temperatures to compare against.
    const before = cooling ? this.measure(base, car.installed, true) : now;
    const next = this.measure(base, fitted
      ? pruneIncompatibleParts(base, removeEnginePart(car.installed, part.id))
      : installEnginePart(base, car.installed, part.id), cooling);

    const delta = (diff: number, unit: string, digits: number, lowerIsBetter = false): HTMLElement | false => {
      if (Math.abs(diff) < (digits ? 0.03 : 0.5)) return false;
      const good = lowerIsBetter ? diff < 0 : diff > 0;
      return h("span", { class: `delta ${good ? "up" : "down"}` },
        `${diff > 0 ? "+" : "−"}${formatNumber(Math.abs(diff), digits)} ${unit}`);
    };
    const effect = (): HTMLElement => {
      const was = knownRun(before.key);
      const will = knownRun(next.key);
      const pending = !was || !will;
      const deltas = [
        delta(next.hp - now.hp, "л.с.", 0), delta(next.nm - now.nm, "Н·м", 0),
        delta(next.kg - now.kg, "кг", 0, true),
        !pending && delta(will.time - was.time, "с на 500 м", 2, true),
        ...(cooling && !pending ? [
          delta(will.coolantC! - was.coolantC!, "°C антифриза на 1000 м", 0, true),
          delta(will.oilC! - was.oilC!, "°C масла на 1000 м", 0, true),
        ] : []),
      ].filter((node): node is HTMLElement => node !== false);
      return h("p", { class: "effect" }, fitted ? "Если снять:" : "Даст:", deltas,
        pending ? h("span", { class: "delta same" }, "считаю…")
          : deltas.length === 0 && h("span", { class: "delta same" }, "без изменений"));
    };

    const affordable = owned || free || credits >= price;
    const label = fitted ? "Снять"
      : owned ? "Установить"
        : free ? (this.confirmingId === part.id ? "Подтвердить: потратить талон" : "Взять по талону")
          : this.confirmingId === part.id ? "Подтвердить покупку" : `Купить за ${formatNumber(price)} RC`;
    const apply = (): void => {
      if (!fitted && !owned && this.confirmingId !== part.id) {
        this.confirmingId = part.id;
      } else {
        if (!fitted && free) {
          if (spendUpgradeVoucher(base.id, part.id)) this.useVoucher = false;
        } else togglePart(base.id, part.id);
        this.confirmingId = null;
      }
      this.refresh();
    };

    return h("article", { class: `panel part${fitted ? " fitted" : ""}` },
      h("div", { class: "part-head" },
        h("h3", {}, name),
        fitted ? h("span", { class: "tag on" }, "Стоит") : owned && h("span", { class: "tag" }, "В наличии")),
      h("p", {}, description),
      this.later(effect),
      !fitted && !affordable && h("p", { class: "hint" }, `Не хватает ${formatNumber(price - credits)} RC`),
      button(label, apply, fitted ? "ghost" : "primary",
        { disabled: !fitted && !affordable, "data-focus": part.id }));
  }
}

