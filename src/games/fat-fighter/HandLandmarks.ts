import type { HandSample } from './HandControls';

interface Point {
  x: number;
  y: number;
  z?: number;
}

export function sampleHand(image: readonly Point[], world: readonly Point[] | undefined, aspect: number): HandSample | null {
  const [wrist, thumb, across, index, middle, little] = [0, 4, 5, 8, 9, 17];
  const planeDistance = (a: number, b: number) => Math.hypot(
    image[a].x - image[b].x, (image[a].y - image[b].y) * aspect
  );
  const palm = planeDistance(wrist, middle) * 0.6 + planeDistance(across, little) * 0.4;
  if (!Number.isFinite(palm) || palm < 0.042) return null;

  const projected = planeDistance(thumb, index) / palm;
  let pinch = projected;
  if (world && world.length > little && projected < 0.53) {
    const distance = (a: number, b: number) => Math.hypot(
      world[a].x - world[b].x, world[a].y - world[b].y, (world[a].z ?? NaN) - (world[b].z ?? NaN)
    );
    const spatialPalm = distance(wrist, middle) * 0.6 + distance(across, little) * 0.4;
    const spatial = distance(thumb, index) / spatialPalm;
    // The fingertips can overlap in the camera image while still being apart in depth.
    if (spatialPalm > 0.015 && Number.isFinite(spatial)) pinch = projected * 0.24 + spatial * 0.76;
  }
  const x = 1 - (image[wrist].x + image[across].x + image[middle].x + image[little].x) / 4;
  const y = (image[wrist].y + image[across].y + image[middle].y + image[little].y) * aspect / 4;
  return Number.isFinite(pinch) ? { x, y, pinch, palm } : null;
}
