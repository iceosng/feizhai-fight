import type { PunchMove } from './attackMoves';
import type { HandSample } from './HandControls';

export type HandSide = 'left' | 'right';
export type Hands = Partial<Record<HandSide, HandSample>>;
type Point = HandSample & { at: number };

export class HandSpecials {
  private history: Record<HandSide, Point[]> = { left: [], right: [] };
  private pairs: { left: HandSample; right: HandSample; at: number }[] = [];
  private pairSettledAt = -Infinity;
  private pairLocked = false;
  private modifier: HandSide | undefined;
  private loop: Point[] = [];
  private consumed = new Set<HandSide>();
  private walkOrigin?: Point;
  private walkDirection: -1 | 0 | 1 = 0;
  private walkCandidate: -1 | 0 | 1 = 0;
  private walkSince = 0;
  private walkAnchor?: HandSample;

  update(hands: Hands, pinches: Record<HandSide, boolean>, chord: boolean, now: number): {
    move?: PunchMove; side?: HandSide; reserve?: boolean; walk?: -1 | 0 | 1; consumed: HandSide[];
  } {
    const consumed = [...this.consumed];
    for (const side of ['left', 'right'] as const) {
      const hand = hands[side];
      const points = this.history[side];
      if (!pinches[side]) this.consumed.delete(side);
      if (hand && pinches[side] && !chord) append(points, hand, now, 240);
      else points.length = 0;
    }

    const { left, right } = hands;
    const isOpen = (h: HandSample) => (h.pose === undefined || h.pose === 'open') && h.pinch >= 0.48;
    const modifier = left && right && pinches.left !== pinches.right && !chord
      && isOpen(pinches.left ? right : left) ? pinches.left ? 'left' : 'right' : undefined;
    if (modifier !== this.modifier) {
      this.loop.length = 0;
      this.walkOrigin = undefined;
      this.walkDirection = this.walkCandidate = 0;
    }
    this.modifier = modifier;

    if (chord) {
      this.pairs.length = 0;
      return { consumed };
    }

    if (pinches.left || pinches.right) {
      this.pairs.length = 0;
      const side = pinches.left ? 'left' : 'right';
      const hand = hands[side];
      const hook = hand && this.history[side].some((origin) => {
        const dx = Math.abs(hand.x - origin.x);
        const dt = now - origin.at;
        return dt >= 48 && dx >= Math.max(0.052, hand.palm * 0.70, dt * 0.00042)
          && dx >= Math.abs(hand.y - origin.y) * 1.45;
      });
      if (hook && !this.consumed.has(side)) {
        this.consumed.add(side);
        this.loop.length = 0;
        this.walkOrigin = undefined;
        return { move: 'hook', side, consumed };
      }
      const other = side === 'left' ? 'right' : 'left';
      if (modifier && !this.consumed.has(side)) {
        append(this.loop, hands[other]!, now, 1400);
        if (this.loop.length === 1) {
          this.walkOrigin = this.loop[0];
          this.walkDirection = this.walkCandidate = 0;
        }
      }
      if (modifier && !this.consumed.has(side) && hasLoop(this.loop)) {
        this.consumed.add(side);
        return { move: 'circle', side: other, consumed };
      }
      if (modifier && !this.consumed.has(side)) {
        const walk = this.walk(hands[other]!, now);
        if (walk) this.loop.splice(0, this.loop.length - 1);
        return { reserve: true, walk, consumed };
      }
      return { reserve: !!modifier, consumed };
    }

    if (!left || !right || !isOpen(left) || !isOpen(right)) {
      this.pairs.length = 0;
      return { consumed };
    }
    const previous = this.pairs[this.pairs.length - 1];
    if (previous && (now - previous.at > 150 || jumped(previous.left, left) || jumped(previous.right, right))) {
      this.pairs.length = 0;
    }
    this.pairs.push({ left, right, at: now });
    while (now - this.pairs[0].at > 250) this.pairs.shift();
    const palm = (left.palm + right.palm) / 2;
    if (this.pairLocked) {
      const stable = this.pairs.every((origin) => Math.max(Math.abs(left.x - origin.left.x), Math.abs(right.x - origin.right.x)) < palm * 0.25);
      if (!stable) this.pairSettledAt = now;
      if (now - this.pairSettledAt >= 420) {
        this.pairLocked = false;
        this.pairs.splice(0, this.pairs.length - 1);
      }
      return { reserve: true, consumed };
    }
    let reserve = false;
    for (const origin of this.pairs) {
      if (now - origin.at < 45) break;
      const dx = left.x - origin.left.x;
      const otherDx = right.x - origin.right.x;
      const gap = right.x - left.x;
      const startGap = origin.right.x - origin.left.x;
      if (dx * otherDx >= 0 || gap * startGap <= 0
        || Math.abs(dx) < Math.max(0.015, palm * 0.20, Math.abs(left.y - origin.left.y))
        || Math.abs(otherDx) < Math.max(0.015, palm * 0.20, Math.abs(right.y - origin.right.y))) continue;
      const gain = Math.abs(gap) - Math.abs(startGap);
      reserve = true;
      if (Math.abs(gain) < Math.max(0.075, palm * 0.90)) continue;
      this.pairLocked = true;
      this.pairSettledAt = now;
      return { move: gain < 0 ? 'clap' : 'spread', consumed };
    }
    return { reserve, consumed };
  }

  private walk(hand: HandSample, now: number): -1 | 0 | 1 {
    const origin = this.walkOrigin;
    if (!origin) return 0;
    const dx = hand.x - origin.x;
    const dy = hand.y - origin.y;
    const threshold = Math.max(0.062, hand.palm * 0.67);
    const valid = Math.abs(dx) >= threshold * (this.walkDirection ? 0.64 : 1)
      && Math.abs(dy) < Math.max(0.04, hand.palm * 0.46);
    const direction = valid ? dx < 0 ? -1 : 1 : 0;
    const drifted = this.walkAnchor && Math.hypot(hand.x - this.walkAnchor.x, hand.y - this.walkAnchor.y) > Math.max(0.025, hand.palm * 0.32);
    if (direction !== this.walkCandidate || (!this.walkDirection && drifted)) {
      this.walkCandidate = direction;
      this.walkSince = now;
      this.walkAnchor = hand;
    }
    if (direction !== this.walkDirection) {
      this.walkDirection = direction && now - this.walkSince >= 300 ? direction : 0;
    }
    return this.walkDirection;
  }
}

function jumped(a: HandSample, b: HandSample): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) > Math.max(0.13, a.palm * 1.45);
}

function append(points: Point[], hand: HandSample, now: number, windowMs: number): void {
  const last = points[points.length - 1];
  if (last && (now - last.at > 150 || jumped(last, hand))) points.length = 0;
  points.push({ ...hand, at: now });
  while (now - points[0].at > windowMs) points.shift();
}

function hasLoop(points: Point[]): boolean {
  const last = points[points.length - 1];
  const diameter = Math.max(0.065, last.palm * 0.85);
  for (const [index, first] of points.entries()) {
    if (last.at - first.at < 260) break;
    if (Math.hypot(last.x - first.x, last.y - first.y) > diameter * 0.48) continue;
    const path = points.slice(index);
    const xs = path.map(({ x }) => x);
    const ys = path.map(({ y }) => y);
    const xMin = Math.min(...xs), xMax = Math.max(...xs);
    const yMin = Math.min(...ys), yMax = Math.max(...ys);
    if (Math.min(xMax - xMin, yMax - yMin) < diameter) continue;
    const x = (xMin + xMax) / 2, y = (yMin + yMax) / 2;
    let turn = 0;
    let distance = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      const ax = a.x - x, ay = a.y - y, bx = b.x - x, by = b.y - y;
      turn += Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
      distance += Math.hypot(b.x - a.x, b.y - a.y);
    }
    if (Math.abs(turn) >= 5.1 && distance >= diameter * 2.6) return true;
  }
  return false;
}
