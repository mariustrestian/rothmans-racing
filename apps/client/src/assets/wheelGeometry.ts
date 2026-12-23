/** Wheel positions measured on the side-view PNGs, in image pixels. */
export interface WheelGeometry {
  rear: { x: number; y: number };
  front: { x: number; y: number };
  tyreRadius: number;
  rimRadius: number;
}

export const WHEEL_GEOMETRY: Record<string, WheelGeometry> = {
  "dacia-duster-i-k9k": { rear: { x: 134, y: 224 }, front: { x: 506, y: 223.5 }, tyreRadius: 50, rimRadius: 34 },
  "mercedes-w202-c180-m111": { rear: { x: 144, y: 157 }, front: { x: 535, y: 157 }, tyreRadius: 45, rimRadius: 36 },
  "bmw-e39-520i-m54b22": { rear: { x: 143, y: 147.5 }, front: { x: 544.5, y: 148 }, tyreRadius: 47, rimRadius: 33 },
  "toyota-corolla-e120-3zzfe": { rear: { x: 93, y: 239.5 }, front: { x: 494.5, y: 238 }, tyreRadius: 47, rimRadius: 32 },
};
