import Phaser from "phaser";

/**
 * User-supplied side-profile PNGs shared by the garage and future drag-racing scene.
 * Front three-quarter photographs remain a separate visual asset set.
 */
export const VEHICLE_SPRITE_ASSETS = {
  "dacia-duster-i-k9k": {
    key: "racing-sprite-dacia-duster-i",
    file: "dacia-duster-i.png",
    label: "Dacia Duster I 1.5 dCi",
  },
  "mercedes-w202-c180-m111": {
    key: "racing-sprite-mercedes-w202",
    file: "mercedes-w202.png",
    label: "Mercedes-Benz C 180 W202",
  },
  "bmw-e39-520i-m54b22": {
    key: "racing-sprite-bmw-e39",
    file: "bmw-e39.png",
    label: "BMW 520i E39",
  },
  "toyota-corolla-e120-3zzfe": {
    key: "racing-sprite-toyota-corolla-e120",
    file: "toyota-corolla-e120.png",
    label: "Toyota Corolla E120 1.6 Hatchback",
  },
  "lada-2114-21114": { key: "racing-sprite-lada-2114", file: "lada-2114.png", label: "Lada Samara 2114" },
  "lada-priora-21126": { key: "racing-sprite-lada-priora", file: "lada-priora.png", label: "Lada Priora" },
  "opel-astra-f-c16se": { key: "racing-sprite-opel-astra-f", file: "opel-astra-f.png", label: "Opel Astra F Hatchback" },
} as const;

export type VehicleSpriteId = keyof typeof VEHICLE_SPRITE_ASSETS;

/** Preload all local PNGs in a Phaser scene. */
export function preloadVehicleSprites(scene: Phaser.Scene): void {
  for (const asset of Object.values(VEHICLE_SPRITE_ASSETS)) {
    scene.load.image(asset.key, `/assets/vehicles/racing/${asset.file}`);
  }
}

/** Add a sprite and fit it inside a viewport without stretching. */
export function addVehicleSprite(
  scene: Phaser.Scene,
  vehicleId: string,
  centerX: number,
  centerY: number,
  maxWidth: number,
  maxHeight: number,
): Phaser.GameObjects.Image | null {
  const asset = VEHICLE_SPRITE_ASSETS[vehicleId as VehicleSpriteId];
  if (!asset || !scene.textures.exists(asset.key)) return null;

  const sprite = scene.add.image(centerX, centerY, asset.key);
  const sourceWidth = sprite.width;
  const sourceHeight = sprite.height;
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    sprite.destroy();
    return null;
  }

  const fitScale = Math.min(maxWidth / sourceWidth, maxHeight / sourceHeight);
  sprite.setScale(fitScale).setOrigin(0.5, 0.5);
  return sprite;
}

export function vehicleSpriteUrl(vehicleId: string): string {
  const asset = VEHICLE_SPRITE_ASSETS[vehicleId as VehicleSpriteId];
  return asset ? `/assets/vehicles/racing/${asset.file}` : "";
}
