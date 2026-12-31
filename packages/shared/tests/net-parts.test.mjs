import assert from "node:assert/strict";
import { test } from "node:test";
import { RaceSession, parseParts } from "../dist/index.js";

test("a pilot's parts reach the room, unknown and repeated ones do not", () => {
  assert.deepEqual(parseParts(["sport-exhaust", "sport-exhaust", "no-such-part", 5]), ["sport-exhaust"]);
  assert.deepEqual(parseParts("sport-exhaust"), []);
  const session = new RaceSession();
  session.add("a", "A", "toyota-corolla-e120-3zzfe", undefined, ["sport-exhaust"]);
  assert.deepEqual(session.view().players[0].parts, ["sport-exhaust"]);
  session.setCar("a", "lada-priora-21126");
  assert.deepEqual(session.view().players[0].parts, []);
});
