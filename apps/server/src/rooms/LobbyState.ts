import { schema, t, type SchemaType } from "@colyseus/schema";

export const LobbyPlayer = schema({
  displayName: t.string(),
  ready: t.boolean(),
}, "LobbyPlayer");

export type LobbyPlayer = SchemaType<typeof LobbyPlayer>;

export const LobbyState = schema({
  players: t.map(LobbyPlayer),
  maxPlayers: t.number().default(4),
}, "LobbyState");

export type LobbyState = SchemaType<typeof LobbyState>;
