import { RACES_TO_WORSEN, fuelForRun, isBlown, needsService } from "@rothmans/shared";
import { TANK_L, emergencyFuel, loadCareer, performService, quoteService, salvageEngine, spendServiceVoucher, type ServiceId } from "../state/career";
import { getSelectedVehicle } from "../state/selectedVehicle";
import { FAULT_TEXT } from "../state/warnings";
import { formatNumber, h } from "../ui/dom";
import { DomScene, type NavKey } from "../ui/screen";
import { carPicker, voucherBanner } from "../ui/careerWidgets";
import { button, pageTitle, panel, stat } from "../ui/widgets";

export class ServiceScene extends DomScene {
  protected readonly navKey: NavKey = "service";

  constructor() { super("ServiceScene"); }

  private confirmingVoucher = false;

  override create(): void {
    this.confirmingVoucher = false;
    super.create();
  }

  protected build(): HTMLElement[] {
    const vehicle = getSelectedVehicle();
    const career = loadCareer()!;
    const car = career.cars[vehicle.id]!;
    const c = car.condition;
    const tank = TANK_L[vehicle.id] ?? 50;

    const action = (service: ServiceId, verb: string): HTMLElement[] => {
      const { cost, needed } = quoteService(vehicle.id, car, service);
      if (!needed) return [button("Не требуется", () => {}, "ghost", { disabled: true })];
      const short = cost - career.credits;
      return [h("div", {},
        button(`${verb} за ${formatNumber(cost)} RC`, () => { performService(vehicle.id, service); this.refresh(); },
          "primary", { disabled: short > 0, "data-focus": service }),
        short > 0 && h("p", { class: "hint" }, `Не хватает ${formatNumber(short)} RC`))];
    };
    const gauge = (service: ServiceId, label: string, level: number, reading: string, effect: string,
      verb: string): HTMLElement => {
      const tone = level < 0.3 ? "#ff6570" : level < 0.6 ? "var(--amber)" : "var(--green)";
      return h("div", { class: "gauge" },
        h("div", {},
          h("div", { class: "gauge-head" }, h("b", {}, label), h("span", {}, reading)),
          h("i", { style: `--fill:${Math.max(0, Math.min(1, level))};--tone:${tone}` }),
          h("p", { class: "hint" }, effect)),
        ...action(service, verb));
    };
    const percent = (value: number): string => `${formatNumber(value * 100)} %`;
    const stranded = c.fuelL < fuelForRun(1_000) && career.credits < quoteService(vehicle.id, car, "fuel").cost;

    return [
      pageTitle("Сервис", vehicle.displayName),
      ...(career.vouchers.service > 0 ? [
        carPicker(career, vehicle.id, () => { this.confirmingVoucher = false; this.refresh(); }),
        voucherBanner("service", career.vouchers.service,
          needsService(vehicle.id, c) ? `Полное ТО для ${vehicle.displayName}: топливо, жидкости, шины, сцепление, двигатель и поломки.`
            : "Эта машина в идеальном состоянии. Талон подождёт.",
          button(this.confirmingVoucher ? "Подтвердить: потратить талон" : "Применить талон", () => {
            if (this.confirmingVoucher) spendServiceVoucher(vehicle.id);
            this.confirmingVoucher = !this.confirmingVoucher;
            this.refresh();
          }, "primary", { disabled: !needsService(vehicle.id, c), "data-focus": "voucher" })),
      ] : []),
      h("dl", { class: "stats panel" },
        stat("Пробег", formatNumber(c.odometerKm), "км"),
        stat("Топливо", formatNumber(c.fuelL, 1), "л"),
        stat("Бак", formatNumber(tank), "л")),
      c.faults.length ? panel("Поломки", ...c.faults.map((fault) => h("div", { class: "fault" },
        h("p", {}, h("b", {}, FAULT_TEXT[fault.id][0]),
          fault.id === "blown-engine" ? "" : fault.severity === 2 ? " (серьёзная)" : " (лёгкая)"),
        h("p", { class: "warning" }, FAULT_TEXT[fault.id][1]),
        fault.id !== "blown-engine" && fault.severity === 1 && h("p", { class: "hint" },
          `Станет серьёзной и подорожает через ${RACES_TO_WORSEN - fault.races} заезд(а), если не чинить.`),
        h("div", { class: "actions" },
          ...action(`fault:${fault.id}`, fault.id === "blown-engine" ? "Капитальный ремонт" : "Отремонтировать")))))
        : h("p", { class: "hint" }, "Поломок нет."),
      ...(isBlown(c) && career.credits < quoteService(vehicle.id, car, "fault:blown-engine").cost
        ? [panel("Нет денег на капиталку",
          h("p", {}, "Мотор с разборки: уйдут все деньги, и он будет изношен наполовину."),
          h("div", { class: "actions" }, button("Поставить мотор с разборки",
            () => { salvageEngine(vehicle.id); this.refresh(); }, "ghost", { "data-focus": "salvage" })))] : []),
      panel("Расходники и износ", h("div", { class: "gauges" },
        gauge("fuel", "Топливо", c.fuelL / tank, `${formatNumber(c.fuelL, 1)} из ${tank} л`,
          "Заезд на 500 м расходует 2,5 л, на 1000 м 4 л. Полный бак тяжелее.", "Заправить"),
        gauge("oil", "Моторное масло", c.oil, percent(c.oil), "Ниже 30 % растут трение и износ двигателя.", "Заменить"),
        gauge("coolant", "Антифриз", c.coolant, percent(c.coolant), "Ниже 30 % двигатель перегревается и теряет мощность.", "Заменить"),
        gauge("tyres", "Шины", c.tyres, percent(c.tyres), "Стёртые шины хуже держат дорогу. Буксовка их съедает.", "Заменить"),
        gauge("clutch", "Сцепление", c.clutch, percent(c.clutch), "Изнашивается от переключений с нажатым газом и перегрева.", "Заменить"),
        gauge("engine", "Двигатель", c.engine, percent(c.engine), "Страдает от отсечки, плохого масла и перегрева.", "Перебрать"))),
      ...(stranded ? [panel("Нет денег на топливо",
        h("p", {}, "Возьмите канистру, чтобы доехать хотя бы один заезд."),
        h("div", { class: "actions" }, button("Взять бесплатную канистру",
          () => { emergencyFuel(vehicle.id); this.refresh(); }, "ghost")))] : []),
    ];
  }
}
