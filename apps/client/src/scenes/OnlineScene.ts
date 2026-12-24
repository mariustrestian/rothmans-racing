import { ROOM_CODE_LENGTH, VEHICLE_CATALOG } from "@rothmans/shared";
import type { Racer, RoomView } from "@rothmans/shared";
import { VEHICLE_INFO } from "../assets/vehicleInfo";
import { vehicleSpriteUrl } from "../assets/vehicleSprites";
import { invitedRoomCode, netSession, setInviteInAddressBar } from "../net/session";
import { loadCareer } from "../state/career";
import { loadSelectedVehicleId } from "../state/selectedVehicle";
import { formatNumber, h } from "../ui/dom";
import { DomScene, type NavKey } from "../ui/screen";
import { button, pageTitle, panel, segmented } from "../ui/widgets";

/** Network room: create or join by code, pick a car, get ready. */
export class OnlineScene extends DomScene {
  protected readonly navKey: NavKey = "online";
  private busy = false;
  private error = "";
  private copied = false;
  private nameDraft = "";
  private codeDraft = "";
  private leavingForRace = false;

  constructor() {
    super("OnlineScene");
  }

  override create(): void {
    this.busy = false;
    this.error = "";
    this.copied = false;
    this.leavingForRace = false;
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
          h("p", { class: "hint" }, "Вы станете хозяином: выбираете дистанцию и правила."),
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
    const owned = Object.keys(loadCareer()?.cars ?? {});
    const cars = VEHICLE_CATALOG.filter((car) => view.garage === "stock" || owned.includes(car.id));
    // With "own cars" on, a car the player has not bought cannot be entered.
    if (cars.length > 0 && !cars.some((car) => car.id === me.vehicleId)) netSession.setCar(cars[0]!.id);
    const link = window.location.href;

    return [
      pageTitle(`Комната ${netSession.code}`, "Заезд начинается, когда все нажали «Готов».",
        button("Выйти", () => {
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
                view.distanceM, (distanceM) => netSession.setRules({ distanceM, garage: view.garage })),
              segmented("Машины", [{ value: "stock" as const, label: "Сток, любая" }, { value: "own" as const, label: "Свои с тюнингом" }],
                view.garage, (garage) => netSession.setRules({ distanceM: view.distanceM, garage })))
            : h("p", {}, `${formatNumber(view.distanceM)} м, ${view.garage === "stock" ? "заводские машины" : "свои машины с тюнингом"}.`),
          h("p", { class: "hint" }, "Дружеский заезд: без наград, расхода топлива и износа."))),
      panel("Ваша машина",
        h("div", { class: "car-choice" }, cars.map((car) => h("button", {
          type: "button", class: "car-option", "aria-pressed": String(car.id === me.vehicleId),
          "data-focus": car.id, disabled: racing, onclick: () => netSession.setCar(car.id),
        }, h("img", { src: vehicleSpriteUrl(car.id), alt: "" }), VEHICLE_INFO[car.id]!.short)))),
      h("div", { class: "actions ready-bar" },
        racing
          ? h("p", { role: "status" }, "Идёт заезд. Вы участвуете в следующем.")
          : button(me.ready ? "Не готов" : "Готов", () => netSession.setReady(!me.ready), me.ready ? "ghost" : "primary",
            { "data-focus": "ready" }),
        !racing && view.players.length < 2 ? h("p", { class: "hint" }, "Ждём хотя бы одного друга.") : false),
    ];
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
