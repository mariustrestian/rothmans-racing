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
  "lada-2114-21114": { rear: { x: 140, y: 185 }, front: { x: 545, y: 178 }, tyreRadius: 49, rimRadius: 40 },
  "lada-priora-21126": { rear: { x: 136, y: 180 }, front: { x: 528, y: 180 }, tyreRadius: 42.5, rimRadius: 37.5 },
  "opel-astra-f-c16se": { rear: { x: 122, y: 184 }, front: { x: 548.5, y: 180 }, tyreRadius: 51, rimRadius: 38.5 },
};


/**
 * Per-vehicle first-pass measurements for the additional side-profile sprites.
 * Values are normalized to each supplied PNG because source resolutions differ.
 * These were re-aligned against the actual sprite previews; in-browser wheel/arch QA
 * is still required before marking any vehicle fully calibrated.
 */
const ADDITIONAL_WHEEL_LAYOUTS: Record<string, [number, number, number, number, number]> = {
  "mercedes-sls-amg-m159": [0.20, 0.78, 0.73, 0.24, 0.16],
  "mercedes-amg-gt43-m256": [0.20, 0.81, 0.70, 0.215, 0.155],
  "audi-100-c4-23e-aar": [0.23, 0.84, 0.75, 0.22, 0.15],
  "bmw-e36-325i-m50b25": [0.23, 0.87, 0.77, 0.21, 0.15],
  "chevrolet-camaro-2ss-lt1": [0.21, 0.83, 0.71, 0.225, 0.16],
  "dacia-1310-14": [0.265, 0.86, 0.78, 0.17, 0.125],
  "mercedes-amg-g63-w463-m177": [0.187, 0.835, 0.775, 0.17, 0.125],
  "volkswagen-golf-3-gti-16v-abf": [0.157, 0.805, 0.842, 0.153, 0.125],
  "honda-civic-ek4-vti-b16a2": [0.17, 0.80, 0.81, 0.185, 0.14],
  "lamborghini-huracan-lp610-4": [0.22, 0.78, 0.70, 0.25, 0.17],
  "mitsubishi-lancer-evo-viii-4g63": [0.223, 0.802, 0.776, 0.214, 0.15],
  "bmw-m5-f90-s63b44t4": [0.22, 0.815, 0.705, 0.20, 0.145],
  "renault-megane-3-16-k4m": [0.168, 0.788, 0.806, 0.17, 0.13],
  "ford-shelby-gt500-2013-trinity": [0.204, 0.78, 0.735, 0.22, 0.16],
  "nissan-skyline-r34-25gt-turbo-rb25det": [0.192, 0.775, 0.762, 0.185, 0.14],
  "skoda-octavia-1u-18t-agu": [0.253, 0.827, 0.782, 0.17, 0.13],
  "volkswagen-passat-b5-18t-aeb": [0.216, 0.81, 0.803, 0.19, 0.14],
  "audi-rs6-c7-40tfsi-v8": [0.214, 0.80, 0.73, 0.21, 0.155],
  "renault-scenic-3-16-k4m": [0.146, 0.793, 0.765, 0.15, 0.115],
  "subaru-impreza-wrx-gd-ej205": [0.201, 0.793, 0.77, 0.195, 0.15],
  "volkswagen-touareg-7l-32-v6": [0.187, 0.82, 0.77, 0.18, 0.135],
  "lada-vaz-2106-16": [0.264, 0.864, 0.785, 0.185, 0.14],
  "mercedes-s500-w140-m119": [0.237, 0.838, 0.762, 0.225, 0.165],
};

/**
 * Returns the vehicle's explicit wheel calibration.
 *
 * Unknown IDs deliberately return undefined: silently assigning generic wheel
 * coordinates makes an uncalibrated vehicle look supported while producing
 * visibly incorrect wheel placement.
 */
export function getWheelGeometry(vehicleId: string, imageWidth: number, imageHeight: number): WheelGeometry | undefined {
  if (!Number.isFinite(imageWidth) || !Number.isFinite(imageHeight) || imageWidth <= 0 || imageHeight <= 0) {
    return undefined;
  }

  const measured = WHEEL_GEOMETRY[vehicleId];
  if (measured) return isValidWheelGeometry(measured, imageWidth, imageHeight) ? measured : undefined;

  const layout = ADDITIONAL_WHEEL_LAYOUTS[vehicleId];
  if (!layout) return undefined;

  const [rearX, frontX, y, tyre, rim] = layout;
  const geometry: WheelGeometry = {
    rear: { x: imageWidth * rearX, y: imageHeight * y },
    front: { x: imageWidth * frontX, y: imageHeight * y },
    tyreRadius: imageHeight * tyre,
    rimRadius: imageHeight * rim,
  };
  return isValidWheelGeometry(geometry, imageWidth, imageHeight) ? geometry : undefined;
}

/** Reject malformed or out-of-image measurements before they reach the renderer. */
export function isValidWheelGeometry(geometry: WheelGeometry, imageWidth: number, imageHeight: number): boolean {
  const values = [
    geometry.rear.x, geometry.rear.y, geometry.front.x, geometry.front.y,
    geometry.tyreRadius, geometry.rimRadius,
  ];
  return values.every(Number.isFinite)
    && geometry.rear.x >= 0 && geometry.rear.x < imageWidth
    && geometry.front.x >= 0 && geometry.front.x < imageWidth
    && geometry.rear.y >= 0 && geometry.rear.y < imageHeight
    && geometry.front.y >= 0 && geometry.front.y < imageHeight
    && geometry.rear.x < geometry.front.x
    && geometry.tyreRadius > 0
    && geometry.rimRadius > 0
    && geometry.rimRadius < geometry.tyreRadius
    && geometry.rear.x - geometry.tyreRadius >= 0
    && geometry.rear.x + geometry.tyreRadius <= imageWidth
    && geometry.front.x - geometry.tyreRadius >= 0
    && geometry.front.x + geometry.tyreRadius <= imageWidth
    && geometry.rear.y - geometry.tyreRadius >= 0
    && geometry.rear.y + geometry.tyreRadius <= imageHeight
    && geometry.front.y - geometry.tyreRadius >= 0
    && geometry.front.y + geometry.tyreRadius <= imageHeight;
}
