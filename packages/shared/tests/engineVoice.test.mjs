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

test("a pop message is heard as a short bang over the engine", async () => {
  globalThis.sampleRate = 44_100;
  globalThis.AudioWorkletProcessor = class { constructor() { this.port = {}; } };
  let Processor;
  globalThis.registerProcessor = (_name, type) => { Processor = type; };
  await import("../../../apps/client/public/audio/engine-processor.js?pop");
  const peak = (strength) => {
    const voice = new Processor({ processorOptions: {
      cylinders: 4, displacementL: 2, idleRpm: 800, redlineRpm: 7_000, diesel: false, induction: "none",
      sport: true, coldAir: false,
    } });
    const block = new Float32Array(128);
    const render = (blocks) => {
      let loudest = 0;
      for (let i = 0; i < blocks; i += 1) {
        voice.process([], [[block]], { rpm: [3_000], load: [0], boost: [0], slip: [0], nitrous: [0], limiter: [0] });
        for (const sample of block) loudest = Math.max(loudest, Math.abs(sample));
      }
      return loudest;
    };
    render(300);
    if (strength) voice.port.onmessage({ data: { pop: strength } });
    const hit = render(20);
    render(100);
    return { hit, after: render(100) };
  };
  const quiet = peak(0);
  const bang = peak(1);
  console.log("engine", quiet.hit.toFixed(3), "bang", bang.hit.toFixed(3));
  assert.ok(bang.hit > quiet.hit * 1.5 && bang.hit <= 0.75);
  assert.ok(bang.after < quiet.after * 1.2);
});

test("a pop stands out even over a screaming engine at full throttle", async () => {
  globalThis.sampleRate = 44_100;
  globalThis.AudioWorkletProcessor = class { constructor() { this.port = {}; } };
  let Processor;
  globalThis.registerProcessor = (_name, type) => { Processor = type; };
  await import("../../../apps/client/public/audio/engine-processor.js?loud");
  const render = (pop) => {
    const voice = new Processor({ processorOptions: {
      cylinders: 10, displacementL: 5.2, idleRpm: 900, redlineRpm: 8_500, diesel: false, induction: "none",
      sport: true, coldAir: false, pitch: 2.6, scream: 1, beat: 2,
    } });
    const block = new Float32Array(128);
    const out = [];
    for (let i = 0; i < 360; i += 1) {
      if (i === 340 && pop) voice.port.onmessage({ data: { pop: 1 } });
      voice.process([], [[block]], { rpm: [8_000], load: [1], boost: [0], slip: [0], nitrous: [0], limiter: [0] });
      if (i >= 340) out.push(...block);
    }
    return out;
  };
  const plain = render(false);
  const popped = render(true);
  const added = Math.sqrt(popped.reduce((sum, sample, i) => sum + (sample - plain[i]) ** 2, 0) / popped.length);
  assert.ok(added > 0.1, String(added));
  assert.ok(popped.every((sample) => Math.abs(sample) <= 1));
});

test("no cylinder count makes the voice produce bad numbers and restart", async () => {
  globalThis.sampleRate = 44_100;
  globalThis.AudioWorkletProcessor = class { constructor() { this.port = {}; } };
  let Processor;
  globalThis.registerProcessor = (_name, type) => { Processor = type; };
  await import("../../../apps/client/public/audio/engine-processor.js?cylinders");
  for (const cylinders of [3, 4, 5, 6, 8, 10, 12]) {
    const voice = new Processor({ processorOptions: {
      cylinders, displacementL: 5, idleRpm: 900, redlineRpm: 8_500, diesel: false, induction: "none",
      sport: false, coldAir: false,
    } });
    let restarts = 0;
    voice.reset = () => { restarts += 1; };
    const block = new Float32Array(128);
    for (let i = 0; i < 300; i += 1) {
      voice.process([], [[block]], { rpm: [6_000], load: [1], boost: [0], slip: [0], nitrous: [0], limiter: [0] });
    }
    assert.equal(restarts, 0, `${cylinders} cylinders`);
  }
});
