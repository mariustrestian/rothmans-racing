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
  "mercedes-sls-amg-m159": { key: "racing-sprite-mercedes-sls-amg-m159", file: "additional/2011_sls_amg_gullwing.png", label: "Mercedes SLS AMG" },
  "mercedes-amg-gt43-m256": { key: "racing-sprite-mercedes-amg-gt43-m256", file: "additional/amg_gt43.png", label: "Mercedes-AMG GT 43" },
  "audi-100-c4-23e-aar": { key: "racing-sprite-audi-100-c4-23e-aar", file: "additional/audi_100.png", label: "Audi 100 C4" },
  "bmw-e36-325i-m50b25": { key: "racing-sprite-bmw-e36-325i-m50b25", file: "additional/BMW_E36_325i.png", label: "BMW 325i E36" },
  "chevrolet-camaro-2ss-lt1": { key: "racing-sprite-chevrolet-camaro-2ss-lt1", file: "additional/camaro_2ss.png", label: "Chevrolet Camaro 2SS" },
  "dacia-1310-14": { key: "racing-sprite-dacia-1310-14", file: "additional/dacia_1310.png", label: "Dacia 1310" },
  "mercedes-amg-g63-w463-m177": { key: "racing-sprite-mercedes-amg-g63-w463-m177", file: "additional/g63_amg.png", label: "Mercedes-AMG G 63" },
  "volkswagen-golf-3-gti-16v-abf": { key: "racing-sprite-volkswagen-golf-3-gti-16v-abf", file: "additional/golf_3.png", label: "Volkswagen Golf III GTI 16V" },
  "honda-civic-ek4-vti-b16a2": { key: "racing-sprite-honda-civic-ek4-vti-b16a2", file: "additional/Honda_Civic_EK_VTi.png", label: "Honda Civic EK4 VTi" },
  "lamborghini-huracan-lp610-4": { key: "racing-sprite-lamborghini-huracan-lp610-4", file: "additional/lamborghini_huracan.png", label: "Lamborghini Huracán" },
  "mitsubishi-lancer-evo-viii-4g63": { key: "racing-sprite-mitsubishi-lancer-evo-viii-4g63", file: "additional/lancer_evo_8.png", label: "Mitsubishi Lancer Evolution VIII" },
  "bmw-m5-f90-s63b44t4": { key: "racing-sprite-bmw-m5-f90-s63b44t4", file: "additional/m5_f90.png", label: "BMW M5 F90" },
  "renault-megane-3-16-k4m": { key: "racing-sprite-renault-megane-3-16-k4m", file: "additional/megane_3.png", label: "Renault Mégane III" },
  "ford-shelby-gt500-2013-trinity": { key: "racing-sprite-ford-shelby-gt500-2013-trinity", file: "additional/mustang_shelby_gt500.png", label: "Shelby GT500" },
  "nissan-skyline-r34-25gt-turbo-rb25det": { key: "racing-sprite-nissan-skyline-r34-25gt-turbo-rb25det", file: "additional/Nissan_Skyline_R34_GT-T.png", label: "Nissan Skyline R34 25GT Turbo" },
  "skoda-octavia-1u-18t-agu": { key: "racing-sprite-skoda-octavia-1u-18t-agu", file: "additional/octavia_18t.png", label: "Škoda Octavia I 1.8T" },
  "volkswagen-passat-b5-18t-aeb": { key: "racing-sprite-volkswagen-passat-b5-18t-aeb", file: "additional/passat_b5.png", label: "Volkswagen Passat B5 1.9 TDI" },
  "audi-rs6-c7-40tfsi-v8": { key: "racing-sprite-audi-rs6-c7-40tfsi-v8", file: "additional/rs6_avant.png", label: "Audi RS6 Avant C7" },
  "renault-scenic-3-16-k4m": { key: "racing-sprite-renault-scenic-3-16-k4m", file: "additional/scenic_3.png", label: "Renault Scénic III" },
  "subaru-impreza-wrx-gd-ej205": { key: "racing-sprite-subaru-impreza-wrx-gd-ej205", file: "additional/Subaru_Impreza_WRX.png", label: "Subaru Impreza WRX GD" },
  "volkswagen-touareg-7l-32-v6": { key: "racing-sprite-volkswagen-touareg-7l-32-v6", file: "additional/touareg_1.png", label: "Volkswagen Touareg I" },
  "lada-vaz-2106-16": { key: "racing-sprite-lada-vaz-2106-16", file: "additional/vaz_2106.png", label: "VAZ-2106" },
  "mercedes-s500-w140-m119": { key: "racing-sprite-mercedes-s500-w140-m119", file: "additional/w140.png", label: "Mercedes-Benz S 500 W140" },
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
