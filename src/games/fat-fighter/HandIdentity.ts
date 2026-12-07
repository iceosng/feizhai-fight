import type { HandSample } from './HandControls';
import type { HandSide } from './HandSpecials';

export interface HandCandidate {
  sample: HandSample;
  label?: HandSide;
  certainty?: number;
}

const SIDES = ['left', 'right'] as const;
type Track = { sample: HandSample; at: number };

export class HandIdentity {
  private tracks: Partial<Record<HandSide, Track>> = {};

  assign<T extends HandCandidate>(candidates: readonly T[], now: number): Partial<Record<HandSide, T>> {
    const hands = candidates.slice(0, 2);
    if (!hands.length) return {};
    const score = (side: HandSide, hand: T): number => {
      const prior = this.tracks[side];
      const labelCost = hand.label && hand.label !== side ? 0.12 * (hand.certainty ?? 0.65) : 0;
      const initial = (hand.sample.x < 0.5) !== (side === 'left') ? (hand.label ? 0.018 : 0.07) : 0;
      if (!prior || now - prior.at > 240) {
        // Prefer a fresh slot over jumping an existing hand across the image.
        const other = this.tracks[side === 'left' ? 'right' : 'left'];
        return labelCost + initial + (other && now - other.at <= 240 ? 0.046 : 0);
      }
      return Math.hypot(prior.sample.x - hand.sample.x, prior.sample.y - hand.sample.y) + labelCost;
    };
    const normal = score('left', hands[0]) + (hands[1] ? score('right', hands[1]) : 0);
    const flipped = score('right', hands[0]) + (hands[1] ? score('left', hands[1]) : 0);
    if (hands[1] && Math.hypot(hands[0].sample.x - hands[1].sample.x, hands[0].sample.y - hands[1].sample.y)
      < Math.min(hands[0].sample.palm, hands[1].sample.palm) * 0.72
      && (Math.abs(normal - flipped) < 0.06 || hands[0].label === hands[1].label)) {
      // Both palms overlap and there's not enough identity evidence: don't
      // forward an ambiguous sample as a swipe/pinch using the other history.
      return {};
    }
    const assignment = normal <= flipped ? SIDES : ['right', 'left'] as const;
    const result: Partial<Record<HandSide, T>> = {};
    hands.forEach((hand, i) => {
      const side = assignment[i];
      this.tracks[side] = {sample: hand.sample, at: now};
      result[side] = hand;
    });
    return result;
  }
}
