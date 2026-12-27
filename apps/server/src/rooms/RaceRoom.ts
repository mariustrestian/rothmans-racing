import { randomInt } from "node:crypto";
import { Room } from "colyseus";
import type { Client } from "colyseus";
import {
  MAX_RACERS, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, RaceSession, readSnapshot,
} from "@rothmans/shared";

type JoinOptions = { name?: unknown; vehicleId?: unknown; look?: unknown; parts?: unknown };

/** Countdown plus the 60 s run limit, with room for a slow client. */
const RACE_DEADLINE_MS = 75_000;

/** Thin network wrapper around the shared race rules. */
export class RaceRoom extends Room {
  override maxClients = MAX_RACERS;
  private readonly session = new RaceSession();
  private deadline?: { clear(): void };
  private startedAt = 0;

  override onCreate(): void {
    this.roomId = Array.from({ length: ROOM_CODE_LENGTH },
      () => ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)]).join("");

    // Sent once the client has attached its handlers.
    this.onMessage("hello", (client: Client) => client.send("room", this.session.view()));
    this.onMessage("car", (client: Client, message: unknown) => {
      const car = (typeof message === "object" && message !== null ? message : {}) as JoinOptions;
      this.session.setCar(client.sessionId, car.vehicleId, car.look, car.parts);
      this.publish();
    });
    this.onMessage("rules", (client: Client, rules: unknown) => {
      this.session.setRules(client.sessionId, rules);
      this.publish();
    });
    this.onMessage("ready", (client: Client, ready: unknown) => {
      this.session.setReady(client.sessionId, ready === true);
      this.startIfReady();
    });
    this.onMessage("snapshot", (client: Client, message: unknown) => {
      const snapshot = readSnapshot(message);
      if (snapshot && this.session.view().players.some((p) => p.id === client.sessionId && p.inRace)) {
        this.broadcast("snapshot", { id: client.sessionId, ...snapshot }, { except: client });
      }
    });
    this.onMessage("result", (client: Client, result: unknown) => {
      this.session.report(client.sessionId, result, (Date.now() - this.startedAt) / 1_000);
      this.publish();
    });
  }

  override onJoin(client: Client, options: JoinOptions): void {
    this.session.add(client.sessionId, options?.name, options?.vehicleId, options?.look, options?.parts);
    this.publish();
  }

  override onLeave(client: Client): void {
    this.session.remove(client.sessionId);
    this.publish();
  }

  private startIfReady(): void {
    if (!this.session.canStart()) return this.publish();
    this.session.start();
    this.startedAt = Date.now();
    this.deadline?.clear();
    this.deadline = this.clock.setTimeout(() => {
      this.session.end();
      this.publish();
    }, RACE_DEADLINE_MS);
    this.publish();
    this.broadcast("start");
  }

  private publish(): void {
    if (this.session.view().phase !== "racing") this.deadline?.clear();
    this.broadcast("room", this.session.view());
  }
}
