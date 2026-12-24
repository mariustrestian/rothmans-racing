import { existsSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { fileURLToPath } from "node:url";
import { Server } from "colyseus";
import express from "express";
import { RaceRoom } from "./rooms/RaceRoom.js";

/** `--play` serves the built game too, so friends only need one address. */
const play = process.argv.includes("--play");
// Hosting services set PORT themselves. Locally, the play port matches the Vite dev port, so the host keeps the same saved career.
const port = Number(process.env.PORT ?? (play ? 5173 : 2567));

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error(`Invalid PORT value: ${process.env.PORT}`);
}

const clientDir = fileURLToPath(new URL("../../client/dist/", import.meta.url));
if (play && !existsSync(clientDir)) throw new Error("Game build not found. Run: npm run play");

const gameServer = new Server(play ? { express: (app) => { app.use(express.static(clientDir)); } } : {});
gameServer.define("race", RaceRoom);

await gameServer.listen(port);

if (play) {
  console.log(`\n[Rothmans Racing] Игра запущена: http://localhost:${port}`);
  for (const address of Object.values(networkInterfaces()).flat()) {
    if (address?.family === "IPv4" && !address.internal) {
      console.log(`[Rothmans Racing] Друзьям в той же Wi-Fi сети: http://${address.address}:${port}`);
    }
  }
} else {
  console.log(`[Rothmans Racing] Colyseus server listening on http://localhost:${port}`);
}
