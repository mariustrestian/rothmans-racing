import Phaser from "phaser";
import { VEHICLE_SPRITE_ASSETS, type VehicleSpriteId } from "../assets/vehicleSprites";
import { getWheelGeometry, type WheelGeometry } from "../assets/wheelGeometry";
import { getCarMask } from "../assets/appearanceMasks";
import { stockLook, type Look } from "@rothmans/shared";
import { dressCar, dropPx, lookKey, neonColor } from "./paintCar";

/** Body pitch per g of acceleration. Exaggerated so it reads at side-view scale. */
const PITCH_DEG_PER_G = 4.6;
const SPRING_HZ = 2.1;
const DAMPING_RATIO = 0.26;
/** Above this angular speed spokes would strobe, so the blurred rim takes over. */
const BLUR_FROM_RAD_S = 14;
const BLUR_FULL_RAD_S = 45;

export interface CarFrame {
  x: number;
  groundY: number;
  /** On-screen length of the whole image. */
  width: number;
  accelerationG: number;
  /** Road speed of the rolling wheels, m/s, and of the driven wheels. */
  speedMps: number;
  drivenSpeedMps: number;
  /** Real length of the pictured car, used to turn road speed into wheel rotation. */
  lengthM: number;
  alpha: number;
}

function canvasTexture(scene: Phaser.Scene, key: string, width: number, height: number,
  paint: (context: CanvasRenderingContext2D) => void): void {
  if (scene.textures.exists(key)) return;
  const texture = scene.textures.createCanvas(key, width, height)!;
  paint(texture.context);
  texture.refresh();
}

/** Splits a side-view PNG into a sprung body and two wheels, without changing the file. */
function buildTextures(scene: Phaser.Scene, sourceKey: string, geometry: WheelGeometry): void {
  const source = scene.textures.get(sourceKey).getSourceImage() as HTMLImageElement;
  const { tyreRadius: tyre, rimRadius: rim } = geometry;
  const wheelDetailScale = rim / 33;

  canvasTexture(scene, `${sourceKey}:body`, source.width, source.height, (c) => {
    c.drawImage(source, 0, 0);
    c.globalCompositeOperation = "destination-out";
    for (const wheel of [geometry.rear, geometry.front]) {
      c.beginPath();
      c.arc(wheel.x, wheel.y, tyre + 1.5, 0, Math.PI * 2);
      c.fill();
    }
  });

  const size = tyre * 2;
  for (const [name, wheel] of [["rear", geometry.rear], ["front", geometry.front]] as const) {
    const paintRim = (c: CanvasRenderingContext2D): void => {
      c.save();
      c.beginPath();
      c.arc(0, 0, rim, 0, Math.PI * 2);
      c.clip();
      c.drawImage(source, -wheel.x, -wheel.y);
      c.restore();
    };
    const paint = (blurred: boolean) => (c: CanvasRenderingContext2D): void => {
      c.translate(tyre, tyre);
      c.fillStyle = "#0b0b0c";
      c.beginPath();
      c.arc(0, 0, tyre, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = "#232326";
      c.lineWidth = 2 * wheelDetailScale;
      c.beginPath();
      c.arc(0, 0, (tyre + rim) / 2, 0, Math.PI * 2);
      c.stroke();
      paintRim(c);
      if (blurred) {
        const copies = 24;
        for (let i = 1; i < copies; i += 1) {
          c.rotate(Math.PI * 2 / copies);
          c.globalAlpha = 1 / (i + 1);
          paintRim(c);
        }
      } else {
        // A valve-stem mark keeps rotation readable on symmetric rims.
        c.fillStyle = "#d8d8d8";
        c.fillRect(-2 * wheelDetailScale, -(tyre + rim) / 2 - 2 * wheelDetailScale,
          4 * wheelDetailScale, 4 * wheelDetailScale);
      }
    };
    canvasTexture(scene, `${sourceKey}:${name}`, size, size, paint(false));
    canvasTexture(scene, `${sourceKey}:${name}:blur`, size, size, paint(true));
  }
}

interface Wheel {
  sharp: Phaser.GameObjects.Image;
  blur: Phaser.GameObjects.Image;
  well: Phaser.GameObjects.Arc;
  angle: number;
}

const FLAME_KEY = "backfire-flame";
const FLAME_S = 0.09;

/** A tongue of fire pointing left, its root at the right edge. */
function buildFlameTexture(scene: Phaser.Scene): void {
  canvasTexture(scene, FLAME_KEY, 128, 64, (c) => {
    const tongue = (length: number, half: number, inner: string, outer: string): void => {
      const fill = c.createLinearGradient(128, 0, 128 - length, 0);
      fill.addColorStop(0, inner);
      fill.addColorStop(1, outer);
      c.fillStyle = fill;
      c.beginPath();
      c.moveTo(128, 32);
      c.quadraticCurveTo(128 - length * 0.25, 32 - half * 2, 128 - length, 32);
      c.quadraticCurveTo(128 - length * 0.25, 32 + half * 2, 128, 32);
      c.fill();
    };
    tongue(126, 26, "rgba(255,170,40,1)", "rgba(200,30,0,0)");
    tongue(80, 15, "rgba(255,240,150,1)", "rgba(255,120,0,0)");
    tongue(38, 8, "rgba(255,255,255,1)", "rgba(120,170,255,0)");
  });
}

/** The tail pipe: under the bumper, a little in from the rearmost point of its lower edge. */
function findExhaust(source: CanvasImageSource & { width: number; height: number },
  geometry: WheelGeometry): { x: number; y: number } {
  const { rear, tyreRadius: tyre } = geometry;
  const reach = Math.max(1, Math.floor(rear.x - tyre - 2));
  const top = Math.max(0, Math.floor(rear.y - tyre * 0.8));
  const rows = Math.max(1, Math.min(source.height, Math.ceil(rear.y + tyre * 0.45)) - top);
  const canvas = document.createElement("canvas");
  canvas.width = reach;
  canvas.height = rows;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(source, 0, -top);
  const { data } = context.getImageData(0, 0, reach, rows);
  const lowest = (x: number): number => {
    for (let row = rows - 1; row >= 0; row -= 1) if (data[(row * reach + x) * 4 + 3]! > 128) return row;
    return -1;
  };
  let tail = 0;
  while (tail < reach - 1 && lowest(tail) < 0) tail += 1;
  const x = Math.min(reach - 1, Math.round(tail + tyre * 0.45));
  const row = lowest(x);
  return { x, y: row < 0 ? rear.y : top + row - tyre * 0.1 };
}

export class CarVisual {
  private readonly geometry: WheelGeometry;
  private readonly body: Phaser.GameObjects.Image;
  private readonly neon?: Phaser.GameObjects.Ellipse;
  private readonly drop: number;
  private readonly shadow: Phaser.GameObjects.Ellipse;
  private readonly rear: Wheel;
  private readonly front: Wheel;
  private pitch = 0;
  private pitchVelocity = 0;
  private heave = 0;
  private heaveVelocity = 0;
  private time = 0;
  private readonly sourceWidth: number;
  private readonly pivot: { x: number; y: number };
  private readonly exhaust: { x: number; y: number };
  private readonly flame: Phaser.GameObjects.Image;
  private flameLeftS = 0;
  private flameStrength = 0;
  private frame?: { x: number; groundY: number; scale: number };

  constructor(scene: Phaser.Scene, vehicleId: string, depth: number,
    private readonly drivetrain: "fwd" | "rwd" | "awd", look: Look = stockLook()) {
    const asset = VEHICLE_SPRITE_ASSETS[vehicleId as VehicleSpriteId];
    if (!asset) throw new Error(`Missing racing sprite registry entry for vehicle: ${vehicleId}`);
    const base = asset.key;
    if (!scene.textures.exists(base)) {
      throw new Error(`Racing sprite texture was not preloaded for vehicle: ${vehicleId} (${base})`);
    }
    const sourceImage = scene.textures.get(base).getSourceImage() as HTMLImageElement;
    const geometry = getWheelGeometry(vehicleId, sourceImage.width, sourceImage.height);
    if (!geometry) throw new Error(`Missing or invalid wheel calibration for vehicle: ${vehicleId}`);
    if (!getCarMask(vehicleId)) throw new Error(`Missing appearance mask calibration for vehicle: ${vehicleId}`);
    // Each setup gets textures of its own, so two equal cars can look different.
    const key = `${base}:${lookKey(look)}`;
    if (!scene.textures.exists(key)) {
      scene.textures.addCanvas(key, dressCar(sourceImage, vehicleId, look));
    }
    const source = scene.textures.get(key).getSourceImage();
    this.geometry = geometry;
    this.drop = dropPx(look, this.geometry.tyreRadius);
    buildTextures(scene, key, this.geometry);
    this.sourceWidth = source.width;
    this.pivot = {
      x: (this.geometry.rear.x + this.geometry.front.x) / 2,
      y: (this.geometry.rear.y + this.geometry.front.y) / 2,
    };
    this.shadow = scene.add.ellipse(0, 0, 10, 10, 0x000000, 0.45).setDepth(depth);
    const glow = neonColor(look);
    if (glow) {
      this.neon = scene.add.ellipse(0, 0, 10, 10, Phaser.Display.Color.HexStringToColor(glow).color, 0.55)
        .setDepth(depth + 0.05).setBlendMode(Phaser.BlendModes.ADD);
    }
    const makeWheel = (name: "rear" | "front"): Wheel => ({
      well: scene.add.circle(0, 0, this.geometry.tyreRadius + 1, 0x08080a).setDepth(depth + 0.1),
      sharp: scene.add.image(0, 0, `${key}:${name}`).setDepth(depth + 0.2),
      blur: scene.add.image(0, 0, `${key}:${name}:blur`).setDepth(depth + 0.3),
      angle: 0,
    });
    this.rear = makeWheel("rear");
    this.front = makeWheel("front");
    this.body = scene.add.image(0, 0, `${key}:body`)
      .setOrigin(this.pivot.x / source.width, this.pivot.y / source.height)
      .setDepth(depth + 0.4);
    this.exhaust = findExhaust(source as HTMLImageElement, this.geometry);
    buildFlameTexture(scene);
    this.flame = scene.add.image(0, 0, FLAME_KEY).setOrigin(1, 0.5).setDepth(depth + 0.5)
      .setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
  }

  /** Spits fire from the tail pipe; strength 0..1. */
  backfire(strength: number): void {
    this.flameLeftS = FLAME_S;
    this.flameStrength = strength;
  }

  /** A short jolt, used when a gear engages. */
  kick(strength: number): void {
    this.pitchVelocity += strength * 14;
    this.heaveVelocity += Math.abs(strength) * 22;
  }

  /** Screen position where a tyre touches the road. */
  contact(which: "rear" | "front"): { x: number; y: number } {
    const frame = this.frame!;
    return { x: frame.x + (this.geometry[which].x - this.pivot.x) * frame.scale, y: frame.groundY };
  }

  drivenWheels(): Array<"rear" | "front"> {
    return this.drivetrain === "awd" ? ["rear", "front"] : [this.drivetrain === "rwd" ? "rear" : "front"];
  }

  update(dt: number, frame: CarFrame): void {
    const scale = frame.width / this.sourceWidth;
    const radiusPx = this.geometry.tyreRadius * scale;
    const radiusM = this.geometry.tyreRadius * frame.lengthM / this.sourceWidth;
    this.time += dt;

    // Under-damped springs: the body overshoots and settles like real suspension.
    const omega = Math.PI * 2 * SPRING_HZ;
    const targetPitch = -Phaser.Math.Clamp(frame.accelerationG, -0.9, 0.9) * PITCH_DEG_PER_G;
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    for (let i = 0; i < steps; i += 1) {
      const step = dt / steps;
      this.pitchVelocity += (omega * omega * (targetPitch - this.pitch)
        - 2 * DAMPING_RATIO * omega * this.pitchVelocity) * step;
      this.pitch += this.pitchVelocity * step;
      this.heaveVelocity += (-omega * omega * this.heave - 2 * DAMPING_RATIO * omega * this.heaveVelocity) * step;
      this.heave += this.heaveVelocity * step;
    }
    const roughness = Math.min(1, frame.speedMps / 30);
    const bounce = Math.sin(this.time * 47) * 0.7 * roughness + this.heave;
    const axleY = frame.groundY - radiusPx;

    this.body.setScale(scale).setAngle(this.pitch).setPosition(frame.x, axleY + bounce + this.drop * scale).setAlpha(frame.alpha);
    this.neon?.setPosition(frame.x, frame.groundY - 1).setSize(frame.width * 0.85, Math.max(10, radiusPx * 0.9))
      .setAlpha(0.7 * frame.alpha);
    this.shadow.setPosition(frame.x, frame.groundY - 1).setSize(frame.width * 0.92, Math.max(6, radiusPx * 0.45))
      .setAlpha(frame.alpha);

    const driven = this.drivenWheels();
    const radians = Phaser.Math.DegToRad(this.pitch);
    this.flame.setVisible(this.flameLeftS > 0);
    if (this.flameLeftS > 0) {
      // The pipe turns and sinks with the sprung body.
      const x = (this.exhaust.x - this.pivot.x) * scale;
      const y = (this.exhaust.y - this.pivot.y) * scale;
      const length = frame.width * (0.09 + 0.13 * this.flameStrength) * (0.7 + Math.random() * 0.6);
      this.flame
        .setPosition(frame.x + x * Math.cos(radians) - y * Math.sin(radians),
          axleY + bounce + this.drop * scale + x * Math.sin(radians) + y * Math.cos(radians))
        .setAngle(this.pitch + (Math.random() - 0.5) * 10)
        .setDisplaySize(length, length * (0.35 + Math.random() * 0.2))
        .setAlpha(frame.alpha);
      this.flameLeftS -= dt;
    }
    for (const name of ["rear", "front"] as const) {
      const wheel = this[name];
      const offset = (this.geometry[name].x - this.pivot.x) * scale;
      const x = frame.x + offset;
      const surfaceSpeed = driven.includes(name) ? frame.drivenSpeedMps : frame.speedMps;
      const spin = surfaceSpeed / radiusM;
      wheel.angle += Math.min(spin, BLUR_FROM_RAD_S * 1.3) * dt;
      const blur = Phaser.Math.Clamp((spin - BLUR_FROM_RAD_S) / (BLUR_FULL_RAD_S - BLUR_FROM_RAD_S), 0, 1);
      wheel.sharp.setScale(scale).setPosition(x, axleY).setRotation(wheel.angle).setAlpha(frame.alpha);
      wheel.blur.setScale(scale).setPosition(x, axleY).setRotation(wheel.angle).setAlpha(blur * frame.alpha);
      // The wheel well travels with the body, hiding the gap as the suspension moves.
      wheel.well.setScale(scale).setAlpha(frame.alpha)
        // Never below the axle, or it would show under the tyre as the nose dives.
        .setPosition(frame.x + offset * Math.cos(radians), Math.min(axleY, axleY + bounce + offset * Math.sin(radians)));
    }
    this.frame = { x: frame.x, groundY: frame.groundY, scale };
  }
}
