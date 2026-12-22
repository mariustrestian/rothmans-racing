import { Client, Room } from "colyseus";
import { LobbyPlayer, LobbyState } from "./LobbyState.js";

type JoinOptions = {
  displayName?: string;
};

type ReadyMessage = {
  ready?: boolean;
};

/** Colyseus 0.18 Room generic uses an options object for state typing. */
export class LobbyRoom extends Room<{ state: LobbyState }> {
  override maxClients = 4;
  override state = new LobbyState();

  override onCreate(): void {
    this.onMessage("set-ready", (client: Client, message: ReadyMessage) => {
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      player.ready = message?.ready === true;
    });
  }

  override onJoin(client: Client, options: JoinOptions): void {
    const player = new LobbyPlayer();
    player.displayName = this.sanitizeDisplayName(options?.displayName);
    player.ready = false;
    this.state.players.set(client.sessionId, player);
  }

  override onLeave(client: Client): void {
    this.state.players.delete(client.sessionId);
  }

  private sanitizeDisplayName(value: unknown): string {
    if (typeof value !== "string") return "Пилот";
    const cleaned = value.replace(/[^\u0400-\u04FFa-zA-Z0-9 _-]/g, "").trim().slice(0, 18);
    return cleaned.length > 0 ? cleaned : "Пилот";
  }
}
