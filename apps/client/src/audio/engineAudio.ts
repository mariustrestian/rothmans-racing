import type { VehicleSpec } from "@rothmans/shared";

/** What makes one engine sound unlike another. */
export interface EngineVoiceSpec {
  cylinders: number;
  displacementL: number;
  idleRpm: number;
  redlineRpm: number;
  diesel: boolean;
  induction: "none" | "turbo" | "roots" | "centrifugal";
  sport: boolean;
  coldAir: boolean;
  /** Multipliers on the generic voice; 1 (or absent) leaves it unchanged. */
  lope?: number;
  clatter?: number;
  rasp?: number;
  pipe?: number;
  /** Loudness of successive firings, repeated: the burble of a cross-plane V8. */
  pattern?: readonly number[];
  /** Spacing of successive firings, averaging 1: the rumble of unequal headers. */
  gaps?: readonly number[];
  /** Turbo or blower whistle loudness. */
  whistle?: number;
  /** Moves every exhaust resonance up (above 1) or down. */
  pitch?: number;
  /** Loudness of the pure high note of an engine with many cylinders. */
  scream?: number;
  /** Multiplies the number of beats heard per second. */
  beat?: number;
  /** Height of the screaming note, as a multiple of the firing frequency. */
  note?: number;
  /** Above this the engine changes to its wild cam. */
  vtecRpm?: number;
}

type Character = Pick<EngineVoiceSpec,
  "lope" | "clatter" | "rasp" | "pipe" | "pattern" | "gaps" | "whistle" | "vtecRpm" | "pitch" | "scream" | "beat" | "note">;

/** Cross-plane V8: each bank fires unevenly, heard as a slow burble. */
const CROSS_PLANE = [1, 0.58, 0.66, 1, 0.6, 0.97, 0.92, 0.62];
/** Subaru boxer with unequal-length headers. */
const BOXER_RUMBLE = [1, 0.55, 0.94, 0.62];

/** Engines that would otherwise sound alike: same layout, nearly the same size. */
const CHARACTER: Record<string, Character> = {
  // Eight valves on solid tappets: lumpy idle and an audible tick.
  "vaz-11183": { lope: 1.5, clatter: 2.4, rasp: 1.3, pipe: 1.1 },
  // Sixteen valves breathe higher up and sound thinner and sharper.
  "vaz-21126": { lope: 1.15, clatter: 1.5, rasp: 1.8, pipe: 0.92 },
  // Old long-stroke Opel with hydraulic lifters: soft and deep.
  "opel-c16se": { lope: 0.85, clatter: 1.1, rasp: 0.6, pipe: 1.2 },
  // Old pushrod and chain engines: loud valvetrain, uneven idle.
  "vaz-2106-16-ohv": { lope: 1.8, clatter: 2.8, rasp: 1.1, pipe: 1.18 },
  "dacia-102-14": { lope: 1.65, clatter: 2.6, rasp: 0.85, pipe: 1.3 },
  "renault-k9k-1.5-dci": { clatter: 1.3, rasp: 0.7 },
  "mercedes-m111-e18": { lope: 0.7, clatter: 0.9, rasp: 0.7, pipe: 1.08 },
  "toyota-3zz-fe": { lope: 0.7, clatter: 0.8, rasp: 1.1, pipe: 0.96 },
  "renault-k4m-858-16v": { lope: 0.95, clatter: 1.35, rasp: 0.9, pipe: 1.04 },
  "renault-k4m-r858-16v": { lope: 0.95, clatter: 1.35, rasp: 0.8, pipe: 1.12 },
  "vw-abf-20-16v": { lope: 1.1, clatter: 1.3, rasp: 1.6, pipe: 1.0 },
  // VTEC: thin, hard and very eager at the top.
  "honda-b16a2-16v-vtec": { lope: 1.25, clatter: 1.2, rasp: 2.4, pipe: 0.82, vtecRpm: 5600 },
  // Turbochargers muffle the pulses; each four keeps its own pitch.
  "vw-agu-18t-20v": { lope: 0.8, rasp: 0.9, pipe: 1.02, whistle: 1.2 },
  "vw-aeb-18t-20v": { lope: 0.8, rasp: 0.75, pipe: 1.14, whistle: 0.9 },
  "mitsubishi-4g63-20-turbo": { lope: 1.3, clatter: 1.25, rasp: 1.9, pipe: 0.9, whistle: 1.6 },
  "subaru-ej205-20-boxer": { rasp: 1.1, pipe: 1.15, pattern: BOXER_RUMBLE, gaps: [1.22, 0.78, 0.78, 1.22], whistle: 1.1 },
  // Five cylinders warble on their own; only the tone is set.
  "audi-aar-23-i5": { lope: 1.2, rasp: 1.1, pipe: 1.05, pattern: [1, 0.78, 0.92, 0.7, 0.86] },
  // Straight sixes are smooth.
  "bmw-m54b22": { lope: 0.4, clatter: 0.8, rasp: 0.6, pipe: 1.06 },
  "bmw-m50b25": { lope: 0.5, clatter: 1.0, rasp: 1.3, pipe: 0.98 },
  "mercedes-m256-30-i6": { lope: 0.35, clatter: 0.7, rasp: 0.8, pipe: 1.1, whistle: 0.7 },
  "nissan-rb25det-neo-25-i6": { lope: 0.7, rasp: 1.6, pipe: 0.9, whistle: 1.4 },
  // The narrow-angle VR6 has a rough edge a straight six lacks.
  "vw-baa-32-vr6": { lope: 0.9, rasp: 1.0, pipe: 1.12, pattern: [1, 0.82, 0.96, 0.8, 0.98, 0.84], gaps: [1.08, 0.92] },
  "amg-m159-62-v8": { lope: 1.2, rasp: 1.5, pipe: 1.05, pattern: CROSS_PLANE },
  "amg-m177-40-v8": { rasp: 1.1, pipe: 1.0, pattern: CROSS_PLANE, whistle: 0.6 },
  "gm-lt1-62-v8": { lope: 1.6, clatter: 1.4, rasp: 0.8, pipe: 1.22, pattern: CROSS_PLANE },
  "ford-trinity-58-supercharged-v8": { lope: 1.4, clatter: 1.2, pipe: 1.15, pattern: CROSS_PLANE, whistle: 1.5 },
  "bmw-s63b44t4-44-v8": { rasp: 1.3, pipe: 0.95, pattern: CROSS_PLANE, whistle: 0.7 },
  "audi-crdb-40tfsi-v8": { lope: 0.8, rasp: 0.7, pipe: 1.12, pattern: CROSS_PLANE, whistle: 0.8 },
  "mercedes-m119-50-v8": { lope: 0.6, rasp: 0.5, pipe: 1.3, pattern: CROSS_PLANE },
  // Even-firing V10: a high, clean scream with no burble.
  "lamborghini-l539-52-v10": { lope: 0, clatter: 0.4, rasp: 2, pipe: 0.7, pitch: 0.87, scream: 1, beat: 2, note: 0.59 },
};

export interface EngineFrame {
  rpm: number;
  /** Throttle actually reaching the engine, 0..1. */
  load: number;
  slipMps: number;
  nitrous: boolean;
  limiter: boolean;
  /** 0..1 */
  volume: number;
  /** -1 left .. 1 right */
  pan: number;
}

export function engineVoiceSpec(vehicle: VehicleSpec, partIds: readonly string[] = []): EngineVoiceSpec {
  const { geometry, turbocharger, fuelSystem } = vehicle.engine;
  return {
    cylinders: geometry.cylinders,
    displacementL: geometry.displacementCc / 1_000,
    idleRpm: geometry.idleRpm,
    redlineRpm: geometry.redlineRpm,
    diesel: fuelSystem.fuelDensityKgL > 0.8,
    induction: !turbocharger ? "none"
      : turbocharger.compressor === "roots" || turbocharger.compressor === "centrifugal"
        ? turbocharger.compressor : "turbo",
    sport: partIds.includes("sport-exhaust"),
    coldAir: partIds.includes("cold-air-intake"),
    ...CHARACTER[vehicle.engine.id],
  };
}

const MUTE_KEY = "rothmans-racing:muted:v1";
let context: AudioContext | null = null;
let master: GainNode | null = null;
let processor: Promise<boolean> = Promise.resolve(false);
let muted = readMuted();
let paused = false;

function readMuted(): boolean {
  try { return window.localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; }
}

function applyMaster(): void {
  if (context && master) master.gain.setTargetAtTime(muted || paused ? 0 : 0.6, context.currentTime, 0.03);
}

/** Browsers only allow sound after a gesture, so call this from input handlers. */
function unlock(): void {
  if (!context) {
    if (!window.AudioContext) return;
    // On iPhone this keeps the game audible with the silent switch on.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback";
    // A slightly larger buffer than the default: phones crackle on the smallest one.
    context = new AudioContext({ latencyHint: "balanced" });
    master = context.createGain();
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    master.connect(limiter).connect(context.destination);
    // Phones interrupt audio for calls and notifications without asking.
    context.addEventListener("statechange", resume);
    // AudioWorklet needs https or localhost; without it the game stays silent.
    processor = context.audioWorklet
      ? context.audioWorklet.addModule(`${import.meta.env.BASE_URL}audio/engine-processor.js`)
        .then(() => true, (error) => {
          console.warn("[Rothmans Racing] Engine sound is unavailable:", error);
          return false;
        })
      : Promise.resolve(false);
    applyMaster();
  }
  resume();
}

function resume(): void {
  if (context && context.state !== "running" && context.state !== "closed" && !document.hidden) {
    void context.resume().catch(() => { /* the next tap tries again */ });
  }
}

export function installAudioUnlock(): void {
  for (const type of ["pointerdown", "pointerup", "keydown", "touchend"]) {
    window.addEventListener(type, unlock, { capture: true, passive: true });
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) void context?.suspend();
    else void context?.resume();
  });
}

export const isMuted = (): boolean => muted;

export function toggleMuted(): boolean {
  muted = !muted;
  try { window.localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch { /* optional */ }
  applyMaster();
  return muted;
}

export function setAudioPaused(value: boolean): void {
  paused = value;
  applyMaster();
}

/** One car's sound. Silent until the synthesiser has loaded. */
export class EngineSound {
  private node: AudioWorkletNode | null = null;
  private gain: GainNode | null = null;
  private panner: StereoPannerNode | null = null;
  private boost = 0;
  private disposed = false;
  private restarts = 0;

  constructor(private readonly spec: EngineVoiceSpec) {
    this.connect();
  }

  private connect(): void {
    void processor.then((available) => {
      if (!available || this.disposed || !context || !master) return;
      const node = new AudioWorkletNode(context, "engine-voice", {
        numberOfInputs: 0, outputChannelCount: [1], processorOptions: this.spec,
      });
      const gain = context.createGain();
      gain.gain.value = 0;
      const panner = context.createStereoPanner();
      node.connect(gain).connect(panner).connect(master);
      // A crashed processor stays silent, so replace it.
      node.onprocessorerror = () => {
        this.release();
        if (this.restarts++ < 3) this.connect();
      };
      this.node = node;
      this.gain = gain;
      this.panner = panner;
    });
  }

  update(frame: EngineFrame, dt: number): void {
    resume();
    if (!context || !this.node || !this.gain || !this.panner) return;
    // Boost lags behind the pedal while the turbine spools.
    const spool = this.spec.induction === "turbo"
      ? frame.load * Math.min(1, Math.max(0, (frame.rpm - this.spec.idleRpm * 1.4) / (this.spec.redlineRpm * 0.3))) : 0;
    this.boost += (spool - this.boost) * Math.min(1, dt / (spool > this.boost ? 0.45 : 0.15));
    const now = context.currentTime;
    const set = (name: string, value: number): void => {
      this.node!.parameters.get(name)!.setValueAtTime(value, now);
    };
    set("rpm", frame.rpm);
    set("load", frame.load);
    set("boost", this.boost);
    set("slip", frame.slipMps);
    set("nitrous", frame.nitrous ? 1 : 0);
    set("limiter", frame.limiter ? 1 : 0);
    this.gain.gain.setTargetAtTime(frame.volume, now, 0.05);
    this.panner.pan.setTargetAtTime(frame.pan, now, 0.05);
  }

  /** One exhaust bang of strength 0..1. */
  pop(strength: number): void {
    this.node?.port.postMessage({ pop: strength });
  }

  dispose(): void {
    this.disposed = true;
    this.release();
  }

  /** Fades out (no click), then ends the processor itself. */
  private release(): void {
    const { node, gain, panner } = this;
    this.node = this.gain = this.panner = null;
    if (!node || !gain || !panner || !context) return;
    gain.gain.setTargetAtTime(0, context.currentTime, 0.02);
    window.setTimeout(() => {
      node.port.postMessage("stop");
      node.disconnect();
      gain.disconnect();
      panner.disconnect();
    }, 120);
  }
}
