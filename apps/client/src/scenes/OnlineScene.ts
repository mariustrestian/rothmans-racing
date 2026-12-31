import {
  MAX_STAKE_RC, MIN_STAKE_RC, ROOM_CODE_LENGTH, VEHICLE_CATALOG, isBlown, normalizeStake, splitPot,
} from "@rothmans/shared";
import type { RaceRules, Racer, RoomView } from "@rothmans/shared";
import { VEHICLE_INFO } from "../assets/vehicleInfo";
import { carImage } from "../race/paintCar";
import { invitedRoomCode, netSession, setInviteInAddressBar } from "../net/session";
import { hasFuel, loadCareer, lookOf } from "../state/career";
import { loadSelectedVehicleId } from "../state/selectedVehicle";
import { formatNumber, h } from "../ui/dom";
import { DomScene, type NavKey } from "../ui/screen";
import { button, pageTitle, panel, segmented } from "../ui/widgets";

const rulesOf = ({ distanceM, stakeRc, payoutMode }: RoomView): RaceRules => ({ distanceM, stakeRc, payoutMode });

/** What each place gets if everyone now in the room starts and finishes. */
function prizeText(view: RoomView): string {
  const pilots = Math.max(2, view.players.length);
  const shares = splitPot(view.stakeRc * pilots, pilots, pilots, view.payoutMode);
  if (view.payoutMode === "winner") return `Победитель забирает все ставки: ${formatNumber(shares[0]!)} RC.`;
  const places = shares.map((share, index) => `${index + 1}-е место: ${formatNumber(share)} RC`).join(", ");
  return `Банк ${formatNumber(view.stakeRc * pilots)} RC делится по местам (${places}).${
    pilots === 2 ? " Вдвоём весь банк получает первый." : ""}`;
}

/** Network room: create or join by code, pick a car, get ready. */
export class OnlineScene extends DomScene {
  protected readonly navKey: NavKey = "online";
  private busy = false;
  private error = "";
  private copied = false;
  private nameDraft = "";
  private codeDraft = "";
  private leavingForRace = false;
  private confirmingLeave = false;

  constructor() {
    super("OnlineScene");
  }

  override create(): void {
    this.busy = false;
    this.error = "";
    this.copied = false;
    this.leavingForRace = false;
    this.confirmingLeave = false;
    this.nameDraft = netSession.loadName();
    this.codeDraft = invitedRoomCode() ?? "";
    super.create();
    netSession.listen({
      onChange: () => this.refresh(),
      onStart: () => {
        this.leavingForRace = true;
        this.go("RacingScene", { online: true });
      },
      onClose: () => {
        this.error = "Связь с комнатой потеряна.";
        this.refresh();
      },
    });
  }

  protected override dispose(): void {
    netSession.listen({});
    // Wandering off to another screen must not get you pulled into a race later.
    if (!this.leavingForRace) netSession.setReady(false);
  }

  protected build(): HTMLElement[] {
    const view = netSession.view;
    return view ? this.buildRoom(view) : this.buildEntry();
  }

  private buildEntry(): HTMLElement[] {
    const input = (label: string, value: string, max: number, onInput: (value: string) => void): HTMLElement => {
      const element = h("input", { type: "text", class: "text-input", maxlength: max, "data-focus": label, autocomplete: "off" });
      element.value = value;
      element.addEventListener("input", () => onInput(element.value));
      return h("label", { class: "field" }, h("span", { class: "field-label" }, label), element);
    };
    return [
      pageTitle("Гонка с друзьями", "От двух до четырёх пилотов. Создайте комнату и отправьте друзьям ссылку."),
      this.error ? h("p", { class: "warning", role: "alert" }, this.error) : h("span", {}),
      panel("", input("Ваше имя", this.nameDraft, 18, (value) => { this.nameDraft = value; })),
      h("div", { class: "grid two" },
        panel("Новая комната",
          h("p", { class: "hint" }, "Вы станете хозяином: выбираете дистанцию и ставку."),
          button("Создать комнату", () => void this.connect(null), "primary", { disabled: this.busy })),
        panel("Войти по коду",
          input("Код комнаты", this.codeDraft, ROOM_CODE_LENGTH, (value) => { this.codeDraft = value.toUpperCase(); }),
          button("Войти", () => {
            if (!this.codeDraft.trim()) return this.fail("Введите код комнаты.");
            void this.connect(this.codeDraft.trim().toUpperCase());
          }, invitedRoomCode() ? "primary" : "ghost", { disabled: this.busy }))),
    ];
  }

  private buildRoom(view: RoomView): HTMLElement[] {
    const me = view.players.find((player) => player.id === netSession.id);
    if (!me) return [h("p", {}, "Подключаемся…")];
    const host = view.hostId === me.id;
    const racing = view.phase === "racing";
    const career = loadCareer()!;
    const cars = VEHICLE_CATALOG.filter((car) => career.cars[car.id]);
    // Only an owned car can be entered.
    if (!cars.some((car) => car.id === me.vehicleId)) netSession.setCar(cars[0]!.id);
    const link = window.location.href;
    // Leaving a money race before the last car is in gives up the stake and any win.
    const forfeits = racing && me.inRace && view.stakeRc > 0;
    const mine = career.cars[me.vehicleId];
    const blocker = view.stakeRc === 0 || !mine ? ""
      : career.credits < view.stakeRc
        ? `Для ставки не хватает ${formatNumber(view.stakeRc - career.credits)} RC. Заработайте их в карьере.`
        : isBlown(mine.condition) ? "Двигатель уничтожен: нужна капиталка в разделе «Сервис»."
        : !hasFuel(mine, view.distanceM) ? "Мало топлива: заправьтесь в разделе «Сервис»." : "";

    return [
      pageTitle(`Комната ${netSession.code}`, "Заезд начинается, когда все нажали «Готов».",
        button(forfeits && this.confirmingLeave ? "Выйти и потерять ставку" : "Выйти", () => {
          if (forfeits && !this.confirmingLeave) {
            this.confirmingLeave = true;
            return this.refresh();
          }
          this.confirmingLeave = false;
          setInviteInAddressBar(null);
          void netSession.leave().then(() => this.refresh());
        }, "ghost")),
      panel("Приглашение",
        h("p", { class: "invite" }, link),
        button(this.copied ? "Ссылка скопирована" : "Скопировать ссылку", () => {
          void navigator.clipboard?.writeText(link).then(() => { this.copied = true; this.refresh(); });
        }, "ghost", { "data-focus": "copy" }),
        /\/\/(localhost|127\.0\.0\.1)/.test(link) ? h("p", { class: "warning" },
          "Адрес localhost работает только на этом компьютере. Отправьте друзьям адрес из окна сервера или из вкладки Ports в VS Code, добавив в конец ?room=" + netSession.code) : false),
      h("div", { class: "grid two" },
        panel("Пилоты", h("ul", { class: "pilots" }, view.players.map((player) => this.pilotRow(player, view)))),
        panel("Правила",
          host && !racing
            ? h("div", {},
              segmented("Дистанция", [{ value: 500 as const, label: "500 м" }, { value: 1000 as const, label: "1000 м" }],
                view.distanceM, (distanceM) => netSession.setRules({ ...rulesOf(view), distanceM })),
              segmented("Тип заезда", [{ value: false, label: "Дружеский" }, { value: true, label: "На деньги" }],
                view.stakeRc > 0, (money) => netSession.setRules({ ...rulesOf(view), stakeRc: money ? MIN_STAKE_RC : 0 })),
              view.stakeRc > 0 ? this.stakeField(view) : false,
              view.stakeRc > 0 ? segmented("Призы",
                [{ value: "balanced" as const, label: "Сбалансированный" }, { value: "winner" as const, label: "Победитель забирает всё" }],
                view.payoutMode, (payoutMode) => netSession.setRules({ ...rulesOf(view), payoutMode })) : false)
            : h("p", {}, `${formatNumber(view.distanceM)} м, ${view.stakeRc > 0
              ? `ставка ${formatNumber(view.stakeRc)} RC, ${view.payoutMode === "balanced" ? "призы по местам" : "победитель забирает всё"}`
              : "дружеский заезд"}.`),
          h("p", { class: "hint" }, view.stakeRc > 0
            ? `${prizeText(view)} Машины тратят топливо и изнашиваются. Выход во время заезда ставку не возвращает.`
            : "Без денег, расхода топлива и износа."))),
      panel("Ваша машина",
        h("div", { class: "car-choice" }, cars.map((car) => h("button", {
          type: "button", class: "car-option", "aria-pressed": String(car.id === me.vehicleId),
          "data-focus": car.id, disabled: racing || me.ready, onclick: () => netSession.setCar(car.id),
        }, carImage(car.id, lookOf(car.id)), VEHICLE_INFO[car.id]!.short)))),
      h("div", { class: "actions ready-bar" },
        racing
          ? h("p", { role: "status" }, "Идёт заезд. Вы участвуете в следующем.")
          : button(me.ready ? "Не готов" : "Готов", () => netSession.setReady(!me.ready), me.ready ? "ghost" : "primary",
            { "data-focus": "ready", disabled: Boolean(blocker) && !me.ready }),
        !racing && blocker ? h("p", { class: "warning" }, blocker) : false,
        !racing && view.stakeRc > 0 && view.sharedSave
          ? h("p", { class: "warning" }, "Две вкладки с одним сохранением: заезд на деньги не начнётся. Выберите дружеский или закройте лишнюю вкладку.") : false,
        !racing && view.players.length < 2 ? h("p", { class: "hint" }, "Ждём хотя бы одного друга.") : false),
    ];
  }

  private stakeField(view: RoomView): HTMLElement {
    const element = h("input", {
      type: "number", class: "text-input", inputmode: "numeric", min: MIN_STAKE_RC, max: MAX_STAKE_RC,
      step: 100, "data-focus": "stake",
    });
    element.value = String(view.stakeRc);
    element.addEventListener("change", () => netSession.setRules({
      ...rulesOf(view), stakeRc: normalizeStake(Number(element.value)) || MIN_STAKE_RC,
    }));
    return h("label", { class: "field" },
      h("span", { class: "field-label" }, `Ставка с каждого, от ${MIN_STAKE_RC} до ${formatNumber(MAX_STAKE_RC)} RC`), element);
  }

  private pilotRow(player: Racer, view: RoomView): HTMLElement {
    return h("li", {},
      h("div", {},
        h("b", {}, player.name), player.id === netSession.id ? " (вы)" : "",
        h("p", { class: "hint" }, VEHICLE_INFO[player.vehicleId]!.short, player.id === view.hostId ? ", хозяин комнаты" : "")),
      h("span", { class: `tag${player.ready ? " on" : ""}` },
        view.phase === "racing" && player.inRace ? "На трассе" : player.ready ? "Готов" : "Не готов"));
  }

  private fail(message: string): void {
    this.error = message;
    this.refresh();
  }

  private async connect(code: string | null): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = "";
    this.refresh();
    netSession.saveName(this.nameDraft);
    try {
      await netSession.connect(code, this.nameDraft, loadSelectedVehicleId());
      setInviteInAddressBar(netSession.code);
    } catch (error) {
      console.warn("[Rothmans Racing] Could not join a room:", error);
      this.error = code
        ? "Не удалось войти: проверьте код. Комната могла закрыться или уже заполнена."
        : "Сервер игры не отвечает. Запустите его и попробуйте ещё раз.";
    }
    this.busy = false;
    if (this.scene.isActive()) this.refresh();
  }
}
