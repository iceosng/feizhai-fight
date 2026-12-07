import type { HandPose, HandSample } from './HandControls';

export interface HandPoint {
  x: number;
  y: number;
  z?: number;
}

export const HAND_BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8], [5, 9],
  [9, 10], [10, 11], [11, 12], [9, 13],
  [13, 14], [14, 15], [15, 16], [13, 17],
  [0, 17], [17, 18], [18, 19], [19, 20]
] as const;

const FINGERS = [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]] as const;
const PALM = [0, 5, 9, 13, 17] as const;
const pointOk = (p?: HandPoint) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);

export function sampleHand(image: readonly HandPoint[], world: readonly HandPoint[] | undefined, aspect: number): HandSample | null {
  if (!Number.isFinite(aspect) || aspect <= 0
    || !Array.from({ length: 21 }, (_, i) => pointOk(image[i])).every(Boolean)) return null;
  const planeDistance = (a: number, b: number) => Math.hypot(
    image[a].x - image[b].x, (image[a].y - image[b].y) * aspect
  );
  const palm = palmSize(planeDistance);
  if (!Number.isFinite(palm) || palm < 0.042) return null;

  const projected = planeDistance(4, 8) / palm;
  const spatialDistance = (a: number, b: number) => Math.hypot(
    world![a].x - world![b].x, world![a].y - world![b].y, world![a].z! - world![b].z!
  );
  const hasWorld = !!world && Array.from({length: 21}, (_, i) => pointOk(world[i]) && Number.isFinite(world[i].z)).every(Boolean);
  const spatialPalm = hasWorld ? palmSize(spatialDistance) : 0;
  const useWorld = spatialPalm > 0.015;
  // Overlapping on screen is not enough; the two tips may be apart in depth.
  const pinch = useWorld && projected < 0.53 ? projected * 0.24 + (spatialDistance(4, 8) / spatialPalm) * 0.76 : projected;
  const pose = shape(useWorld ? spatialDistance : planeDistance, useWorld ? spatialPalm : palm, pinch);
  const x = 1 - PALM.reduce<number>((sum, i) => sum + image[i].x, 0) / PALM.length;
  const y = PALM.reduce<number>((sum, i) => sum + image[i].y, 0) * aspect / PALM.length;
  return { x, y, pinch, palm, pose };
}

type Distance = (a: number, b: number) => number;
function palmSize(distance: Distance): number {
  return distance(0, 9) * 0.6 + distance(5, 17) * 0.4;
}

function shape(distance: Distance, palm: number, pinch: number): HandPose {
  // A straight finger has a nearly straight segment chain and extends away from
  // the wrist. Use both so foreshortened segments and folded fingers don't count.
  const extension = FINGERS.map(([mcp, pip, dip, tip]) => {
    const sections = [distance(mcp, pip), distance(pip, dip), distance(dip, tip)];
    const length = sections.reduce((sum, n) => sum + n, 0);
    if (length < palm * 0.22 || sections.some(n => n < palm * 0.024) || length > palm * 2.4) return null;
    return { straight: distance(mcp, tip) / length, reach: (distance(0, tip) - distance(0, mcp)) / palm };
  });
  const thumb = distance(1, 2) + distance(2, 3) + distance(3, 4);
  if (thumb < 0.16 * palm || thumb > palm * 1.8 || extension.filter(Boolean).length < 3) return 'uncertain';
  const extended = extension.map(finger => !!finger && finger.straight >= 0.88 && finger.reach >= 0.27);
  const relaxed = extension.slice(1).some(finger => !!finger && finger.straight >= 0.70 && finger.reach >= 0.12);
  if (pinch < 0.38 && extension[0] && relaxed) return 'pinch';
  if (pinch >= 0.38 && extended.filter(Boolean).length >= 3) return 'open';
  // A forming/releasing pinch can pass through a neutral position; a curled
  // fist is a different pose even if its thumb and index happen to meet.
  if (extension[0] && relaxed) return 'neutral';
  return 'other';
}
