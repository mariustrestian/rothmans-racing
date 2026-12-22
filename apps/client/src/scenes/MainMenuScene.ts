import Phaser from "phaser";
import type { Room } from "@colyseus/sdk";
import { getButtonFontSize, getButtonHeight, getUiScale } from "../ui/responsive";
import { createRothmansButton, drawRothmansPanel, ROTHMANS_THEME } from "../ui/theme";

type LobbyPlayerView = {
  displayName: string;
  ready: boolean;
};

type LobbyStateView = {
  players: Map<string, LobbyPlayerView>;
  maxPlayers: number;
};

const SERVER_URL = import.meta.env.VITE_GAME_SERVER_URL || "http://localhost:2567";

export class MainMenuScene extends Phaser.Scene {
  private statusText?: Phaser.GameObjects.Text;
  private lobbyText?: Phaser.GameObjects.Text;
  private connectButton!: Phaser.GameObjects.Container;
  private connectionRoom: Room | null = null;
  private isConnecting = false;
  private statusMessage = "НЕ ПОДКЛЮЧЕНО";
  private lobbyMessage = "СЕТЕВАЯ КОМНАТА: —\nУЧАСТНИКИ: — / 4";
  private readonly onMenuReady: () => void;

  constructor(onMenuReady: () => void = () => undefined) {
    super("MainMenuScene");
    this.onMenuReady = onMenuReady;
  }

  create(): void {
    this.renderLayout();
    this.events.once(Phaser.Scenes.Events.CREATE, () => this.onMenuReady());
    this.scale.on(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.handleResize, this);
      const room = this.connectionRoom;
      this.connectionRoom = null;
      void room?.leave();
    });
  }

  private renderLayout(): void {
    this.children.removeAll(true);
    this.statusText = undefined;
    this.lobbyText = undefined;
    this.cameras.main.setBackgroundColor("#07131e");
    this.drawBackdrop();
    this.createHeader();
    this.createMenu();
    this.createStatusPanel();
    this.createFooter();

    if (this.isConnecting) this.setConnectButtonState("ПОДКЛЮЧЕНИЕ…", false);
    else if (this.connectionRoom) this.setConnectButtonState("ПОДКЛЮЧЕНО", false);
    else this.setConnectButtonState("ПОДКЛЮЧИТЬСЯ К КОМНАТЕ", true);
  }

  private drawBackdrop(): void {
    const { width, height } = this.scale;
    const graphics = this.add.graphics();
    graphics.fillStyle(ROTHMANS_THEME.background, 1).fillRect(0, 0, width, height);
    graphics.fillStyle(0x151515, 0.45).fillRect(width * 0.48, 0, width * 0.52, height);
    graphics.lineStyle(1, ROTHMANS_THEME.grid, 0.24);
    for (let x = 0; x < width; x += 72) graphics.lineBetween(x, 78, x, height);
    for (let y = 96; y < height; y += 72) graphics.lineBetween(0, y, width, y);

    // Гоночная полоса и стартовая разметка.
    const roadY = height * 0.79;
    graphics.fillStyle(0x101f2a, 1).fillRect(0, roadY, width, height - roadY);
    graphics.fillStyle(0x414141, 0.9).fillRect(0, roadY, width, 2);
    graphics.fillStyle(ROTHMANS_THEME.brass, 0.8);
    for (let x = 24; x < width; x += 112) graphics.fillRect(x, roadY + (height - roadY) * 0.58, 58, 3);
    graphics.fillStyle(ROTHMANS_THEME.red, 0.95).fillRect(width * 0.53, roadY + 12, 2, height - roadY - 24);

    // Декоративная диаграмма стартового светофора справа.
    if (width >= 760) {
      const lampX = width * 0.94;
      const lampY = height * 0.25;
      graphics.fillStyle(0x0a1722, 0.94).fillRoundedRect(lampX - 15, lampY - 42, 30, 112, 8);
      [0, 1, 2].forEach((index) => {
        graphics.fillStyle(index === 0 ? 0xe32636 : 0x243c4d, 0.95).fillCircle(lampX, lampY - 22 + index * 34, 7);
      });
      this.drawCarSilhouette(width * 0.69, roadY - 24, 1.0, 0x5a5a5a);
      this.drawCarSilhouette(width * 0.85, roadY - 24, 0.82, 0xe32636);
    }
  }

  private drawCarSilhouette(x: number, y: number, scale: number, color: number): void {
    const car = this.add.graphics();
    car.fillStyle(0x000000, 0.25);
    car.fillEllipse(x, y + 24 * scale, 170 * scale, 13 * scale);
    car.fillStyle(color, 1);
    car.fillRoundedRect(x - 78 * scale, y - 14 * scale, 156 * scale, 28 * scale, 6 * scale);
    car.fillPoints([
      new Phaser.Math.Vector2(x - 42 * scale, y - 12 * scale),
      new Phaser.Math.Vector2(x - 22 * scale, y - 34 * scale),
      new Phaser.Math.Vector2(x + 31 * scale, y - 34 * scale),
      new Phaser.Math.Vector2(x + 54 * scale, y - 12 * scale),
    ], true);
    car.fillStyle(0x182226, 1);
    car.fillPoints([
      new Phaser.Math.Vector2(x - 30 * scale, y - 15 * scale),
      new Phaser.Math.Vector2(x - 17 * scale, y - 29 * scale),
      new Phaser.Math.Vector2(x + 26 * scale, y - 29 * scale),
      new Phaser.Math.Vector2(x + 42 * scale, y - 15 * scale),
    ], true);
    car.fillStyle(0x080909, 1);
    car.fillCircle(x - 48 * scale, y + 13 * scale, 15 * scale);
    car.fillCircle(x + 49 * scale, y + 13 * scale, 15 * scale);
    car.fillStyle(0xa9a9a0, 1);
    car.fillCircle(x - 48 * scale, y + 13 * scale, 6 * scale);
    car.fillCircle(x + 49 * scale, y + 13 * scale, 6 * scale);
  }

  private createHeader(): void {
    const { width, height } = this.scale;
    const scale = getUiScale(width, height);
    const g = this.add.graphics();
    g.fillStyle(ROTHMANS_THEME.panel, 0.96).fillRect(0, 0, width, 82 * scale);
    g.fillStyle(ROTHMANS_THEME.blue, 1).fillRect(22 * scale, 74 * scale, 66 * scale, 3 * scale);
    g.fillStyle(ROTHMANS_THEME.ivory, 0.9).fillRect(92 * scale, 74 * scale, 22 * scale, 3 * scale);
    g.fillStyle(ROTHMANS_THEME.redBright, 1).fillRect(118 * scale, 74 * scale, 20 * scale, 3 * scale);
    this.add.text(42 * scale, 14 * scale, "ROTHMANS", {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: `${Math.round(27 * scale)}px`,
      color: "#f3f0e7",
      fontStyle: "bold",
      letterSpacing: 3.5 * scale,
    });
    this.add.text(44 * scale, 47 * scale, "АВТОМОБИЛЬНАЯ ИНЖЕНЕРИЯ", {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: `${Math.max(9, Math.round(9 * scale))}px`,
      color: "#d6b879",
      letterSpacing: 0.9 * scale,
    });
    if (width >= 900) {
      const badge = this.add.rectangle(width - 138 * scale, 37 * scale, 206 * scale, 28 * scale, 0x202020)
        .setStrokeStyle(1, 0x414141, 0.95);
      badge.setAlpha(0.95);
      this.add.text(width - 138 * scale, 37 * scale, "ИСПЫТАТЕЛЬНЫЙ ПРОТОТИП  •  ВЕРСИЯ 0.5", {
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: `${Math.round(9 * scale)}px`,
        color: "#a3b3bd",
        letterSpacing: 0.55 * scale,
      }).setOrigin(0.5);
    }
  }

  private createMenu(): void {
    const { width, height } = this.scale;
    const compact = width < 760;
    const scale = getUiScale(width, height);
    const x = compact ? 24 : 62;
    const y = compact ? Math.max(112, height * 0.16) : 154 * scale;
    const titleSize = Math.round((compact ? 34 : 48) * scale);
    const primaryWidth = compact ? Math.min(width - 48, 370) : Math.round(330 * scale);
    const primaryHeight = getButtonHeight(width, height, compact);
    const heroPanelWidth = compact ? Math.min(width - 12, primaryWidth + 36) : 590 * scale;
    const heroPanelHeight = compact ? 465 * scale : 405 * scale;
    drawRothmansPanel(this, Math.max(6, x - 18 * scale), y - 22 * scale, heroPanelWidth, heroPanelHeight, ROTHMANS_THEME.blue);

    this.add.text(x, y, "СИМУЛЯТОР ДРЭГ-РЕЙСИНГА", {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: `${Math.max(11, Math.round(12 * scale))}px`,
      color: "#d6b879",
      fontStyle: "bold",
      letterSpacing: 1.8 * scale,
    });
    this.add.text(x, y + 30 * scale, "СОБЕРИ. НАСТРОЙ.\nПОБЕДИ.", {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: `${titleSize}px`,
      color: "#f3f0e7",
      fontStyle: "bold",
      lineSpacing: 4 * scale,
      wordWrap: { width: compact ? width - 48 : 570 },
    });
    const subtitleY = y + (compact ? 124 : 142) * scale;
    this.add.text(x, subtitleY, "Глубокий тюнинг двигателя, трансмиссии и шасси. Победа зависит не только от мощности, но и от точности настройки.", {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: `${Math.max(13, Math.round(14 * scale))}px`,
      color: "#a9bac4",
      lineSpacing: 3 * scale,
      wordWrap: { width: compact ? width - 48 : 540 },
    });

    const buttonY = y + (compact ? 240 : 218) * scale;
    this.connectButton = this.makeButton(x, buttonY, primaryWidth, primaryHeight, "ПОДКЛЮЧИТЬСЯ К КОМНАТЕ", true, () => {
      void this.connectToLobby();
    });

    const gap = Math.round(10 * scale);
    const secondaryY = buttonY + primaryHeight + gap;
    const secondaryWidth = (primaryWidth - gap) / 2;
    const secondaryHeight = getButtonHeight(width, height, compact);
    this.makeButton(x, secondaryY, secondaryWidth, secondaryHeight, "ГАРАЖ", false, () => {
      this.scene.start("GarageScene");
    });
    this.makeButton(x + secondaryWidth + gap, secondaryY, secondaryWidth, secondaryHeight, "СПРАЙТЫ", false, () => {
      this.scene.start("VehicleSpritePreviewScene");
    });

    if (!compact && width >= 900) {
      this.add.text(x, secondaryY + primaryHeight + 21 * scale, "500 М  /  1 000 М     •     МЕХАНИЧЕСКАЯ КПП     •     РУЧНОЕ УПРАВЛЕНИЕ", {
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: `${Math.round(9 * scale)}px`,
        color: "#738895",
        letterSpacing: 0.6 * scale,
      });
    }
  }

  private makeButton(
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    primary: boolean,
    onClick: () => void,
  ): Phaser.GameObjects.Container {
    return createRothmansButton(this, {
      x, y, width, height, label, primary, onClick,
      family: "sans", baseFontSize: primary ? 20 : 19,
    });
  }

  private createStatusPanel(): void {
    const { width, height } = this.scale;
    const compact = width < 900;
    const scale = getUiScale(width, height);
    if (compact && height < 620) return;

    const panelWidth = compact ? width - 48 : 300 * scale;
    const panelHeight = 150 * scale;
    const panelX = compact ? width / 2 : width - panelWidth / 2 - 52 * scale;
    const panelY = compact
      ? Math.min(height - panelHeight / 2 - 48, Math.max(height * 0.72, 500 * scale))
      : height * 0.43;
    drawRothmansPanel(this, panelX - panelWidth / 2, panelY - panelHeight / 2, panelWidth, panelHeight, ROTHMANS_THEME.red);

    const left = panelX - panelWidth / 2 + 20 * scale;
    this.add.text(left, panelY - 56 * scale, "СОСТОЯНИЕ СЕТИ", {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: `${Math.round(11 * scale)}px`,
      fontStyle: "bold",
      color: "#d6b879",
      letterSpacing: 1.1 * scale,
    });
    this.statusText = this.add.text(left, panelY - 25 * scale, this.statusMessage, {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: `${Math.max(11, Math.round(12 * scale))}px`,
      color: "#f3f0e7",
      wordWrap: { width: panelWidth - 42 * scale },
    });
    this.lobbyText = this.add.text(left, panelY + 12 * scale, this.lobbyMessage, {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: `${Math.max(10, Math.round(10 * scale))}px`,
      color: "#a3b3bd",
      lineSpacing: 5 * scale,
      wordWrap: { width: panelWidth - 42 * scale },
    });
  }

  private createFooter(): void {
    const { width, height } = this.scale;
    const scale = getUiScale(width, height);
    this.add.text(24 * scale, height - 24 * scale, "ДИСТАНЦИИ 500 И 1 000 М  •  РУЧНОЕ ПЕРЕКЛЮЧЕНИЕ ПЕРЕДАЧ  •  ИНЖЕНЕРНЫЙ ТЮНИНГ", {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: `${Math.max(8, Math.round(8.5 * scale))}px`,
      color: "#738895",
      letterSpacing: 0.35 * scale,
      wordWrap: { width: width - 48 * scale },
    });
    if (width >= 900) {
      this.add.text(width - 38 * scale, height - 25 * scale, "ROTHMANS RACING", {
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: `${Math.round(9 * scale)}px`,
        color: "#738895",
        letterSpacing: scale,
      }).setOrigin(1, 0);
    }
  }

  private async connectToLobby(): Promise<void> {
    if (this.isConnecting) return;
    if (this.connectionRoom) {
      this.setStatus(`УЖЕ В КОМНАТЕ  /  ${this.connectionRoom.roomId}`);
      return;
    }

    this.isConnecting = true;
    this.setStatus("ПОДКЛЮЧЕНИЕ К ЛОКАЛЬНОМУ СЕРВЕРУ…");
    this.setConnectButtonState("ПОДКЛЮЧЕНИЕ…", false);

    try {
      const { Client, Callbacks } = await import("@colyseus/sdk");
      const client = new Client(SERVER_URL);
      const room = await client.joinOrCreate("lobby", {
        displayName: `Пилот-${Math.floor(Math.random() * 9000 + 1000)}`,
      });
      this.connectionRoom = room;

      const callbacks = Callbacks.get(room);
      const refreshLobby = (state: LobbyStateView): void => {
        const players = Array.from(state.players.values());
        this.setLobbyInfo(`КОМНАТА: ПОДКЛЮЧЕНО\nУЧАСТНИКИ: ${players.length} / ${state.maxPlayers}\n${players.map((player) => player.displayName).join("\n")}`);
      };
      callbacks.onAdd("players", () => refreshLobby(room.state as LobbyStateView));
      callbacks.onRemove("players", () => refreshLobby(room.state as LobbyStateView));
      room.onStateChange((state) => refreshLobby(state as LobbyStateView));
      room.onLeave((code) => {
        if (this.connectionRoom !== room) return;
        this.connectionRoom = null;
        this.setStatus(`СВЯЗЬ ПОТЕРЯНА  /  КОД ${code}`);
        this.setLobbyInfo("КОМНАТА: НЕТ СОЕДИНЕНИЯ\nУЧАСТНИКИ: — / 4");
        this.setConnectButtonState("ПОДКЛЮЧИТЬСЯ К КОМНАТЕ", true);
      });

      refreshLobby(room.state as LobbyStateView);
      this.setStatus(`ПОДКЛЮЧЕНО  /  КОМНАТА ${room.roomId}`);
      this.setConnectButtonState("ПОДКЛЮЧЕНО", false);
    } catch (error) {
      // Keep the player-facing interface fully localized; retain technical details in DevTools.
      console.error("[Rothmans Racing] Lobby connection failed:", error);
      this.setStatus("НЕ УДАЛОСЬ ПОДКЛЮЧИТЬСЯ. ПРОВЕРЬТЕ РАБОТУ СЕРВЕРА.");
      this.setConnectButtonState("ПОВТОРИТЬ ПОДКЛЮЧЕНИЕ", true);
    } finally {
      this.isConnecting = false;
    }
  }

  private setConnectButtonState(label: string, enabled: boolean): void {
    if (!this.connectButton?.active) return;
    const buttonLabel = this.connectButton.getAt(1) as Phaser.GameObjects.Text;
    buttonLabel.setText(label);
    buttonLabel.setFontSize(getButtonFontSize(label, this.connectButton.width, this.scale.width, this.scale.height, "sans", 20));
    if (enabled) this.connectButton.setInteractive({ useHandCursor: true });
    else this.connectButton.disableInteractive();
  }

  private setStatus(message: string): void {
    this.statusMessage = message;
    this.statusText?.setText(message);
  }

  private setLobbyInfo(message: string): void {
    this.lobbyMessage = message;
    this.lobbyText?.setText(message);
  }

  private handleResize(): void {
    this.renderLayout();
  }
}
