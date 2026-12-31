import Phaser from "phaser";

const MAX_PUFFS = 140;
const MAX_MARKS = 260;

interface Puff {
  image: Phaser.GameObjects.Image;
  /** World position: metres along the track, pixels above the contact line. */
  metres: number;
  y: number;
  driftMps: number;
  risePx: number;
  age: number;
  life: number;
  size: number;
  density: number;
}

interface Mark { from: number; to: number; y: number }

/** Tyre smoke and rubber marks. Both live in track coordinates, so the camera leaves them behind. */
export class TyreEffects {
  private readonly puffs: Puff[] = [];
  private readonly marks: Mark[] = [];
  private cursor = 0;
  private debt = new Map<string, number>();

  constructor(scene: Phaser.Scene) {
    if (!scene.textures.exists("smoke")) {
      const texture = scene.textures.createCanvas("smoke", 64, 64)!;
      const gradient = texture.context.createRadialGradient(32, 32, 2, 32, 32, 32);
      gradient.addColorStop(0, "rgba(225,225,228,0.95)");
      gradient.addColorStop(0.55, "rgba(200,200,205,0.5)");
      gradient.addColorStop(1, "rgba(190,190,195,0)");
      texture.context.fillStyle = gradient;
      texture.context.fillRect(0, 0, 64, 64);
      texture.refresh();
    }
    for (let i = 0; i < MAX_PUFFS; i += 1) {
      this.puffs.push({
        image: scene.add.image(0, 0, "smoke").setVisible(false),
        metres: 0, y: 0, driftMps: 0, risePx: 0, age: 1, life: 0, size: 0, density: 0,
      });
    }
  }

  /**
   * Call every frame for each spinning contact patch. `id` identifies the patch so
   * the emission rate stays independent of the frame rate.
   */
  emit(id: string, dt: number, metres: number, previousMetres: number, y: number,
    slipMps: number, speedMps: number, depth: number): void {
    if (slipMps < 0.8) return;
    const intensity = Math.min(1, slipMps / 7);
    const last = this.marks[this.marks.length - 1];
    if (!last || last.y !== y || metres - last.from > 1.5 || last.to < previousMetres - 0.3) {
      this.marks.push({ from: previousMetres, to: metres + 0.15, y });
      if (this.marks.length > MAX_MARKS) this.marks.shift();
    } else {
      last.to = metres + 0.15;
    }
    let owed = (this.debt.get(id) ?? 0) + dt * (18 + 42 * intensity);
    for (; owed >= 1; owed -= 1) {
      const puff = this.puffs[this.cursor = (this.cursor + 1) % MAX_PUFFS]!;
      puff.metres = metres - Math.random() * 0.4;
      puff.y = y - 3 - Math.random() * 6;
      puff.driftMps = speedMps * 0.25 - slipMps * (0.08 + Math.random() * 0.12);
      puff.risePx = 12 + Math.random() * 30;
      puff.age = 0;
      puff.life = 0.7 + Math.random() * 0.8 * (0.5 + intensity);
      puff.size = 0.5 + Math.random() * 0.5 + intensity * 0.5;
      puff.density = 0.18 + 0.34 * intensity;
      puff.image.setDepth(depth).setRotation(Math.random() * Math.PI * 2);
    }
    this.debt.set(id, owed);
  }

  update(dt: number, screenX: (metres: number) => number, pxPerM: number): void {
    for (const puff of this.puffs) {
      puff.age += dt;
      if (puff.age >= puff.life) {
        puff.image.setVisible(false);
        continue;
      }
      const t = puff.age / puff.life;
      puff.metres += puff.driftMps * (1 - t) * dt;
      puff.y -= puff.risePx * dt;
      puff.image.setVisible(true)
        .setPosition(screenX(puff.metres), puff.y)
        .setScale(puff.size * pxPerM / 64 * (0.5 + t * 2.2))
        .setAlpha(puff.density * (1 - t));
    }
  }

  drawMarks(graphics: Phaser.GameObjects.Graphics, screenX: (metres: number) => number, width: number): void {
    graphics.fillStyle(0x0a0a0b, 0.75);
    for (const mark of this.marks) {
      const from = screenX(mark.from);
      const to = screenX(mark.to);
      if (to > 0 && from < width) graphics.fillRect(from, mark.y - 3, to - from, 5);
    }
  }
}
