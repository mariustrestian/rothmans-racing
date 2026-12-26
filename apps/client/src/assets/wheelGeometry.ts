import { CALIBRATION } from "./appearanceCalibration";

/** Wheel positions measured on the side-view PNGs, in image pixels. */
export interface WheelGeometry {
  rear: { x: number; y: number };
  front: { x: number; y: number };
  tyreRadius: number;
  rimRadius: number;
}

/**
 * Returns the vehicle's explicit wheel calibration.
 *
 * Unknown IDs deliberately return undefined: silently assigning generic wheel
 * coordinates makes an uncalibrated vehicle look supported while producing
 * visibly incorrect wheel placement.
 */
export function getWheelGeometry(vehicleId: string, imageWidth: number, imageHeight: number): WheelGeometry | undefined {
  const wheels = CALIBRATION[vehicleId]?.wheels;
  if (!wheels) return undefined;
  const geometry: WheelGeometry = {
    rear: { x: wheels.rear[0], y: wheels.rear[1] },
    front: { x: wheels.front[0], y: wheels.front[1] },
    tyreRadius: wheels.tyre,
    rimRadius: wheels.rim,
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
