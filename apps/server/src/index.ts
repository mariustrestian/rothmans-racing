import { Server } from "colyseus";
import { LobbyRoom } from "./rooms/LobbyRoom.js";

const port = Number(process.env.PORT ?? 2567);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error(`Invalid PORT value: ${process.env.PORT}`);
}

const gameServer = new Server();
gameServer.define("lobby", LobbyRoom);

await gameServer.listen(port);
console.log(`[Rothmans Racing] Colyseus server listening on http://localhost:${port}`);
