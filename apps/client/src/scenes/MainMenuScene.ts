import type { Room } from "@colyseus/sdk";
import { VEHICLE_INFO } from "../assets/vehicleInfo";
import { vehicleSpriteUrl } from "../assets/vehicleSprites";
import { loadCareerEconomy } from "../state/careerEconomyStorage";
import { getSelectedVehicle } from "../state/selectedVehicle";
import { formatNumber, h } from "../ui/dom";
import { DomScene, type NavKey } from "../ui/screen";
import { button, panel, stat } from "../ui/widgets";

type LobbyStateView = { players: Map<string, { displayName: string }>; maxPlayers: number };

const SERVER_URL = import.meta.env.VITE_GAME_SERVER_URL || "http://localhost:2567";

export class MainMenuScene extends DomScene {
  protected readonly navKey: NavKey = "home";
  private room: Room | null = null;
  private connecting = false;
  private lobbyStatus = "Локальный сервер не подключён. Комнаты пока только показывают участников.";

  constructor(private readonly onMenuReady: () => void = () => undefined) {
    super("MainMenuScene");
  }

  override create(): void {
    super.create();
    this.onMenuReady();
  }

  protected override dispose(): void {
    const room = this.room;
    this.room = null;
    void room?.leave();
  }

  protected build(): HTMLElement[] {
    const vehicle = getSelectedVehicle();
    const info = VEHICLE_INFO[vehicle.id]!;
    const career = loadCareerEconomy();
    return [
      h("section", { class: "hero" },
        h("div", { class: "hero-copy" },
          h("h1", {}, "Собери, настрой и выйди на старт"),
          h("p", {}, `Сейчас в боксе ${vehicle.displayName}.`),
          h("div", { class: "actions" },
            button("Заезд на 500 м", () => this.go("RacingScene", { distanceM: 500 }), "primary"),
            button("Заезд на 1000 м", () => this.go("RacingScene", { distanceM: 1000 }), "primary"),
            button("Открыть гараж", () => this.go("GarageScene"), "ghost"))),
        h("div", { class: "stage" },
          h("img", { src: vehicleSpriteUrl(vehicle.id), alt: info.short, style: `--car:${info.lengthM}` }))),
      h("div", { class: "grid two" },
        panel("Карьера", h("dl", { class: "stats" },
          stat("Заездов", formatNumber(career.completedRaces)),
          stat("Побед", formatNumber(career.wins)),
          stat("Поражений", formatNumber(career.losses)),
          stat("Ничьих", formatNumber(career.draws)))),
        panel("Сетевая комната",
          h("p", { class: "hint", role: "status" }, this.lobbyStatus),
          button(this.room ? "Подключено" : this.connecting ? "Подключение…" : "Подключиться к комнате",
            () => void this.connect(), "ghost", { disabled: Boolean(this.room) || this.connecting }))),
    ];
  }

  private setStatus(message: string): void {
    this.lobbyStatus = message;
    if (this.scene.isActive()) this.refresh();
  }

  private async connect(): Promise<void> {
    if (this.connecting || this.room) return;
    this.connecting = true;
    this.setStatus("Подключаемся к локальному серверу…");
    try {
      const { Client } = await import("@colyseus/sdk");
      const room = await new Client(SERVER_URL).joinOrCreate("lobby", {
        displayName: `Пилот-${Math.floor(Math.random() * 9000 + 1000)}`,
      });
      this.room = room;
      room.onStateChange((raw) => {
        const state = raw as unknown as LobbyStateView;
        const names = Array.from(state.players.values(), (player) => player.displayName);
        this.setStatus(`В комнате ${names.length} из ${state.maxPlayers}: ${names.join(", ")}`);
      });
      room.onLeave((code) => {
        if (this.room !== room) return;
        this.room = null;
        this.setStatus(`Связь потеряна (код ${code}).`);
      });
      this.setStatus(`Подключено, комната ${room.roomId}.`);
    } catch (error) {
      console.error("[Rothmans Racing] Lobby connection failed:", error);
      this.setStatus("Не удалось подключиться. Проверьте, что сервер запущен (npm run dev).");
    } finally {
      this.connecting = false;
      if (this.scene.isActive()) this.refresh();
    }
  }
}
