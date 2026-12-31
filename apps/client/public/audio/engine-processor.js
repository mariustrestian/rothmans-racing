/**
 * Real-time engine synthesis. Nothing is sampled: every firing of every cylinder
 * is a pressure pulse that travels through an exhaust pipe and muffler model.
 * Plain JavaScript because an AudioWorklet is loaded as a standalone module.
 */

/** Biquad in transposed direct form II (RBJ cookbook coefficients). */
class Filter {
  constructor(type, hz, q) {
    this.type = type;
    this.z1 = 0;
    this.z2 = 0;
    this.set(hz, q);
  }

  set(hz, q) {
    const w = 2 * Math.PI * Math.min(hz, sampleRate * 0.45) / sampleRate;
    const cos = Math.cos(w);
    const alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    let b0;
    let b1;
    let b2;
    if (this.type === "low") [b0, b1, b2] = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2];
    else if (this.type === "high") [b0, b1, b2] = [(1 + cos) / 2, -1 - cos, (1 + cos) / 2];
    else [b0, b1, b2] = [alpha, 0, -alpha];
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = -2 * cos / a0;
    this.a2 = (1 - alpha) / a0;
  }

  run(x) {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
}

/** Exhaust pipe: a damped echo between the engine and the open tail end. */
class Pipe {
  constructor(seconds, feedback, damping) {
    this.buffer = new Float32Array(Math.max(2, Math.round(seconds * sampleRate)));
    this.index = 0;
    this.feedback = feedback;
    this.damping = damping;
    this.low = 0;
  }

  run(x) {
    this.low += (this.buffer[this.index] - this.low) * this.damping;
    // The open end reflects the wave inverted.
    const y = x - this.low * this.feedback;
    this.buffer[this.index] = y;
    this.index = (this.index + 1) % this.buffer.length;
    return y;
  }
}

/** Fixed unevenness of each cylinder: the source of the lumpy half-orders. */
const UNEVEN = [1, 0.8, 0.93, 0.72, 0.97, 0.85, 0.9, 0.78];

/** Harmonics of the firing frequency of an evenly firing V10. */
const WAIL = [0.7, 1, 0.55, 0.35, 0.15];

const INPUTS = ["rpm", "load", "boost", "slip", "nitrous", "limiter"];

class EngineProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return INPUTS.map((name) => ({ name, defaultValue: name === "rpm" ? 800 : 0, automationRate: "k-rate" }));
  }

  constructor(options) {
    super();
    const voice = options.processorOptions;
    // Without this a finished race's voices keep computing forever and starve the audio thread.
    this.alive = true;
    // Pops come from the game, so that each one is heard and seen at the same moment.
    this.port.onmessage = (event) => {
      if (event.data === "stop") this.alive = false;
      else if (event.data?.pop > 0) this.bang = Math.min(1, event.data.pop);
    };
    this.voice = voice;
    this.seed = 22222;
    this.rpm = voice.idleRpm;
    this.load = 0;
    this.boost = 0;
    this.phase = 0;
    this.cylinder = 0;
    this.firing = 0;
    this.gap = 1;
    this.pulse = 0;
    this.pulseDecay = 0.99;
    this.knock = 0;
    this.bang = 0;
    this.blowOff = 0;
    this.lastBoostLoad = 0;
    this.gate = 0;
    this.whistle = 0;
    this.whine = 0;
    this.dc = 0;
    // A longer engine note for big displacement, a freer pipe with a sport exhaust.
    const size = Math.sqrt(voice.displacementL / 1.6);
    const six = voice.cylinders >= 6;
    const pitch = voice.pitch ?? 1;
    this.pipe = new Pipe((voice.diesel ? 0.0115 : six ? 0.0082 : 0.0096) * size * (voice.pipe ?? 1) / pitch,
      voice.sport ? 0.62 : 0.48, voice.sport ? 0.55 : 0.3);
    this.body = new Filter("band", (voice.diesel ? 95 : six ? 150 : 120) / size * pitch, 1.4);
    this.throat = new Filter("band", (voice.diesel ? 330 : six ? 620 : 430) / size * pitch, 2.2);
    this.muffler = new Filter("low", 900, 0.8);
    this.rasp = new Filter("band", (six ? 2100 : 1700) * pitch, 1.8);
    this.intake = new Filter("band", 420, 1.1);
    this.mechanical = new Filter("high", 3200, 0.7);
    this.diesel = new Filter("band", 2300, 3.5);
    this.air = new Filter("high", 4200, 0.7);
    this.tyreA = new Filter("band", 880, 14);
    this.tyreB = new Filter("band", 1370, 18);
    this.pop = new Filter("band", 430, 0.9);
    this.thump = new Filter("band", 75, 1.1);
    this.song = 0;
    this.hiss = new Filter("band", 2600, 0.9);
  }

  /** A bad number would stay in the filters and mute this voice for good. */
  reset() {
    for (const value of Object.values(this)) {
      if (value instanceof Filter) value.z1 = value.z2 = 0;
      if (value instanceof Pipe) { value.buffer.fill(0); value.low = 0; }
    }
    this.pulse = this.knock = this.bang = this.dc = this.boost = this.load = 0;
    this.rpm = this.voice.idleRpm;
  }

  noise() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 1073741823.5 - 1;
  }

  fire(load, cut) {
    const { cylinders, diesel } = this.voice;
    this.cylinder = (this.cylinder + 1) % cylinders;
    this.firing += 1;
    const { gaps, pattern } = this.voice;
    if (gaps) this.gap = gaps[this.firing % gaps.length];
    if (cut) return;
    const even = cylinders >= 6 ? 0.45 : 1;
    const unevenness = 1 - (1 - UNEVEN[this.cylinder % UNEVEN.length]) * even * (this.voice.lope ?? 1);
    // Idle combustion is irregular; under load it settles.
    const jitter = 1 + this.noise() * (0.22 - 0.16 * load) * (this.voice.scream ? 0 : 1);
    const strength = (diesel ? 0.55 + 0.45 * load : 0.28 + 0.72 * load) * unevenness * jitter
      * (pattern ? pattern[this.firing % pattern.length] : 1);
    this.pulse += strength;
    const period = 2 / (this.rpm / 60 * cylinders * (this.voice.beat ?? 1));
    this.pulseDecay = Math.exp(-1 / (sampleRate * Math.min(0.006, period * 0.28)));
    if (diesel) this.knock += (1.1 - 0.7 * load) * jitter;
  }

  process(_inputs, outputs, parameters) {
    if (!this.alive) return false;
    const out = outputs[0][0];
    const voice = this.voice;
    const targetRpm = Math.max(300, parameters.rpm[0]);
    const targetLoad = parameters.load[0];
    const targetBoost = parameters.boost[0];
    const slip = Math.min(1, Math.max(0, parameters.slip[0] - 0.6) / 5);
    const nitrous = parameters.nitrous[0];
    const limiter = parameters.limiter[0] > 0.5;
    const lifted = this.lastBoostLoad > 0.6 && targetLoad < 0.2;
    if (lifted && this.boost > 0.45 && !voice.diesel && voice.induction === "turbo") this.blowOff = this.boost;
    this.lastBoostLoad = targetLoad;

    const revs = Math.min(1, this.rpm / voice.redlineRpm);
    this.muffler.set((voice.diesel ? 500 : 700) + (voice.sport ? 1500 : 500) * this.load + 2600 * revs * revs
      + ((voice.pitch ?? 1) - 1) * 2500, 0.8);
    this.intake.set(260 + 900 * revs, 1.1);

    const cam = voice.vtecRpm && this.rpm > voice.vtecRpm ? 1 : 0;
    const whistle = voice.whistle ?? 1;

    const smoothing = 1 - Math.exp(-1 / (sampleRate * 0.018));
    for (let i = 0; i < out.length; i += 1) {
      this.rpm += (targetRpm - this.rpm) * smoothing;
      this.load += (targetLoad - this.load) * smoothing;
      this.boost += (targetBoost - this.boost) * smoothing;
      const load = this.load;

      // The limiter cuts the spark about twelve times a second.
      this.gate = (this.gate + 12 / sampleRate) % 1;
      const cut = limiter && this.gate < 0.5;

      this.phase += this.rpm / 60 * voice.cylinders / 2 * (voice.beat ?? 1) / sampleRate;
      if (this.phase >= this.gap) {
        this.phase -= this.gap;
        this.fire(load, cut);
      }

      const noise = this.noise();
      const pulse = this.pulse * (1 + noise * (0.25 + 0.3 * load));
      this.pulse *= this.pulseDecay;
      const wave = this.pipe.run(pulse);
      let exhaust = this.muffler.run(wave) * 0.55 + this.body.run(wave) * 1.9 + this.throat.run(wave) * 1.1
        + this.rasp.run(wave) * (voice.sport ? 0.9 : 0.35) * (voice.rasp ?? 1) * load * revs * (1 + 1.8 * cam);

      // Induction roar, pulsing with the intake strokes.
      const roar = this.intake.run(noise) * load * (0.12 + 0.5 * revs) * (0.5 + pulse)
        * (voice.coldAir ? 1.8 : 1);
      // Valvetrain and accessories.
      const clatter = this.mechanical.run(noise) * (0.008 + 0.03 * revs) * (0.6 + pulse * 0.6)
        * (voice.clatter ?? 1);

      let extra = 0;
      if (voice.diesel) {
        extra += this.diesel.run(this.knock * (0.6 + noise)) * (0.75 - 0.35 * revs);
        this.knock *= 0.985;
      }
      if (voice.induction === "turbo") {
        this.whistle += (900 + 7200 * this.boost) / sampleRate;
        extra += Math.sin(2 * Math.PI * this.whistle) * this.boost * this.boost * 0.05 * whistle
          + this.air.run(noise) * this.boost * load * 0.06 * whistle;
      } else if (voice.induction !== "none") {
        // Gear and lobe whine follows the belt, so it tracks RPM exactly.
        this.whine += this.rpm * (voice.induction === "roots" ? 0.21 : 0.55) / sampleRate;
        const tone = Math.sin(2 * Math.PI * this.whine) + 0.4 * Math.sin(4 * Math.PI * this.whine);
        const amount = voice.induction === "roots" ? 0.3 + 0.7 * load : revs * revs * (0.4 + load);
        extra += tone * amount * 0.055 * whistle;
      }
      if (this.blowOff > 0.001) {
        extra += this.hiss.run(noise) * this.blowOff * 0.55;
        this.blowOff *= 0.99988;
      }
      let crack = 0;
      let duck = 1;
      if (this.bang > 0.001) {
        // A crack with a low thud under it, gone in a tenth of a second; the engine steps back for it.
        crack = Math.tanh((this.pop.run(noise) * 3.5 + this.thump.run(noise) * 11) * this.bang) * 0.6;
        duck = 1 - 0.55 * this.bang;
        this.bang *= 0.9992;
      }
      if (nitrous > 0.5) extra += this.air.run(noise) * 0.13;
      if (slip > 0) {
        const squeal = this.tyreA.run(noise) * 2.2 + this.tyreB.run(noise) * 1.6;
        extra += squeal * slip * 0.55;
      }

      // A screamer is one clean climbing note; the pulse model only adds some body under it.
      let song = 0;
      if (voice.scream) {
        this.song = (this.song + this.rpm / 60 * voice.cylinders / 2 * (voice.note ?? 1) / sampleRate) % 1;
        const angle = 2 * Math.PI * this.song;
        let tone = 0;
        // The upper harmonics are the loudest: that is what makes it wail.
        for (let k = 0; k < WAIL.length; k += 1) tone += WAIL[k] * Math.sin((k + 1) * angle);
        song = Math.tanh(tone * (0.7 + 0.5 * load) * (1 + 0.03 * noise))
          * (0.16 + 0.34 * revs) * (0.55 + 0.45 * load) * voice.scream;
        exhaust *= 1 - 0.92 * voice.scream;
      }

      exhaust *= (1.8 + 0.2 * load + 0.1 * revs) * (voice.sport ? 1.35 : 1) * (1 + 0.25 * cam);
      this.dc += (exhaust - this.dc) * 0.002;
      const sample = Math.tanh((exhaust - this.dc + roar + clatter) * (0.3 + 0.25 * load) + song + extra * 0.55) * 0.75 * duck + crack;
      out[i] = Number.isFinite(sample) ? sample : 0;
      if (!Number.isFinite(sample)) this.reset();
    }
    for (let channel = 1; channel < outputs[0].length; channel += 1) outputs[0][channel].set(out);
    return true;
  }
}

registerProcessor("engine-voice", EngineProcessor);
