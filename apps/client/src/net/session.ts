import type { Room } from "@colyseus/sdk";
import { payoutFor } from "@rothmans/shared";
import type { CarSnapshot, RaceResult, RaceRules, RoomView } from "@rothmans/shared";
import { loadInstalledPartIds, placeStake, settleStake, lookOf } from "../state/career";

const configured: string | undefined = import.meta.env.VITE_GAME_SERVER_URL;
// A localhost address from a developer's .env file must not be baked into the build friends open.
const override = configured && (import.meta.env.DEV || !/\/\/(localhost|127\.0\.0\.1)\b/.test(configured))
  ? configured : "";
/** The built game is served by the game server; in development Vite and the server are separate. */
const SERVER_URL = override
  || (import.meta.env.DEV ? `${window.location.protocol}//${window.location.hostname}:2567` : window.location.origin);
const NAME_KEY = "rothmans-racing:pilot-name:v1";

const SAVE_KEY = "rothmans-racing:save-key:v1";

/** Tells the server that two tabs spend the same money. Empty when storage is blocked. */
function saveKey(): string {
  try {
    let key = window.localStorage.getItem(SAVE_KEY);
    // crypto.randomUUID is missing on plain http, which is how friends join over a LAN.
    if (!key) window.localStorage.setItem(SAVE_KEY, key = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
    return key;
  } catch {
    return "";
  }
}

export interface RemoteSnapshot extends CarSnapshot {
  /** performance.now() on arrival, for dead reckoning. */
  receivedAt: number;
}

interface Listeners {
  onChange?: () => void;
  onStart?: () => void;
  onClose?: () => void;
}

/** One room connection that outlives Phaser scene changes. */
class NetSession {
  private room: Room | null = null;
  view: RoomView | null = null;
  readonly snapshots = new Map<string, RemoteSnapshot>();
  private listeners: Listeners = {};

  get id(): string {
    return this.room?.sessionId ?? "";
  }

  get code(): string {
    return this.room?.roomId ?? "";
  }

  get connected(): boolean {
    return this.room !== null;
  }

  /** Each screen replaces the listeners of the previous one. */
  listen(listeners: Listeners): void {
    this.listeners = listeners;
  }

  loadName(): string {
    try { return window.localStorage.getItem(NAME_KEY) ?? ""; } catch { return ""; }
  }

  saveName(name: string): void {
    try { window.localStorage.setItem(NAME_KEY, name); } catch { /* optional */ }
  }

  /** Creates a room when no code is given. */
  async connect(code: string | null, name: string, vehicleId: string): Promise<void> {
    await this.leave();
    const { Client } = await import("@colyseus/sdk");
    const client = new Client(SERVER_URL);
    const options = { name, vehicleId, look: lookOf(vehicleId), parts: loadInstalledPartIds(vehicleId), saveKey: saveKey() };
    const room = code ? await client.joinById(code, options) : await client.create("race", options);
    this.room = room;
    room.onMessage("room", (view: RoomView) => {
      this.view = view;
      // The stake is gone as soon as the race is on: leaving or losing the connection keeps it charged.
      if (view.phase === "racing") this.takeStake(view);
      // Settled here so it happens whichever screen the player is on.
      if (view.phase === "results") settleStake(this.raceKey(view), payoutFor(view, this.id));
      this.listeners.onChange?.();
    });
    room.onMessage("start", () => {
      this.snapshots.clear();
      if (this.view) this.takeStake(this.view);
      this.listeners.onStart?.();
    });
    room.onMessage("snapshot", (message: CarSnapshot & { id: string }) => {
      this.snapshots.set(message.id, { ...message, receivedAt: performance.now() });
    });
    room.onLeave(() => {
      if (this.room !== room) return;
      this.room = null;
      this.view = null;
      this.listeners.onClose?.();
    });
    room.onReconnect(() => room.send("hello"));
    room.send("hello");
  }

  private takeStake(view: RoomView): void {
    if (view.stakeRc > 0 && view.players.some((p) => p.id === this.id && p.inRace)) {
      placeStake(this.raceKey(view), view.stakeRc);
    }
  }

  private raceKey(view: RoomView): string {
    return `${this.code}:${view.raceNumber}`;
  }

  async leave(): Promise<void> {
    const room = this.room;
    this.room = null;
    this.view = null;
    this.snapshots.clear();
    await room?.leave();
  }

  setCar(vehicleId: string): void { this.room?.send("car", { vehicleId, look: lookOf(vehicleId), parts: loadInstalledPartIds(vehicleId) }); }
  setReady(ready: boolean): void { this.room?.send("ready", ready); }
  setRules(rules: RaceRules): void { this.room?.send("rules", rules); }
  sendSnapshot(snapshot: CarSnapshot): void { this.room?.send("snapshot", snapshot); }
  sendResult(result: RaceResult): void { this.room?.send("result", result); }
}

export const netSession = new NetSession();

/** The room code from an invitation link, if any. */
export function invitedRoomCode(): string | null {
  const code = new URLSearchParams(window.location.search).get("room");
  return code ? code.trim().toUpperCase() : null;
}

export function setInviteInAddressBar(code: string | null): void {
  const url = new URL(window.location.href);
  if (code) url.searchParams.set("room", code);
  else url.searchParams.delete("room");
  window.history.replaceState(null, "", url);
}
