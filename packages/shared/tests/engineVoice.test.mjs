import assert from "node:assert/strict";
import test from "node:test";

test("engine voice with firing pattern and gaps stays finite and audible", async () => {
  globalThis.sampleRate = 44_100;
  globalThis.AudioWorkletProcessor = class { constructor() { this.port = {}; } };
  let Processor;
  globalThis.registerProcessor = (_name, type) => { Processor = type; };
  await import("../../../apps/client/public/audio/engine-processor.js");
  const voice = new Processor({ processorOptions: {
    cylinders: 8, displacementL: 4, idleRpm: 800, redlineRpm: 7_000, diesel: false, induction: "turbo",
    sport: true, coldAir: false, pattern: [1, 0.5, 0.9], gaps: [1.2, 0.8], whistle: 1.5, vtecRpm: 5_000,
  } });
  const block = new Float32Array(128);
  let loudest = 0;
  for (let i = 0; i < 700; i += 1) {
    voice.process([], [[block]], { rpm: [6_000], load: [1], boost: [1], slip: [0], nitrous: [0], limiter: [0] });
    for (const sample of block) {
      assert.ok(Number.isFinite(sample));
      loudest = Math.max(loudest, Math.abs(sample));
    }
  }
  assert.ok(loudest > 0.1);
});
