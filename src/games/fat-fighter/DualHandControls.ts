import { HandControls } from './HandControls';
import { HandSpecials, type Hands, type HandSide } from './HandSpecials';
import type { FighterInput } from './TouchInput';

const SIDES = ['left', 'right'] as const;
export class DualHandControls {
  private ready = { left: false, right: false };
  private progress = { left: 0, right: 0 };
  private pending: { side: HandSide; emit: () => void }[] = [];
  private controls: Record<HandSide, HandControls>;
  private specials = new HandSpecials();
  private chord = false;
  private guarding = false;
  private tracking = false;
  private walking: -1 | 0 | 1 = 0;

  constructor(
    private input: FighterInput,
    private onTracking: (tracked: boolean) => void,
    private onPrepare: (progress: number) => void
  ) {
    const create = (side: HandSide) => new HandControls({
      punch: (move) => this.pending.push({ side, emit: () => input.punch(move, side) }),
      dodge: (direction, at) => this.pending.push({ side, emit: () => input.dodge(direction, at) }),
      guard: () => {}
    }, {
      ready: (tracked) => { this.ready[side] = tracked; },
      prepare: (progress) => { this.progress[side] = progress; }
    });
    this.controls = { left: create('left'), right: create('right') };
  }

  update(samples: Hands, now: number): void {
    for (const side of SIDES) this.controls[side].update(samples[side] ?? null, now);
    const left = this.controls.left.pinching;
    const right = this.controls.right.pinching;
    const chord = this.chord || (left && right);
    this.chord = chord && (left || right);
    this.updateFeedback(left && right && this.progress.left >= 1 && this.progress.right >= 1, now);
    const specials = this.specials.update({
      left: this.ready.left ? samples.left : undefined,
      right: this.ready.right ? samples.right : undefined
    }, { left, right }, chord, now);
    this.setWalk(specials.walk ?? 0);
    if (specials.move) this.input.punch(specials.move, specials.side);
    else if (!chord && !specials.reserve) {
      this.pending.find(({ side }) => !specials.consumed.includes(side))?.emit();
    }
    if (chord || specials.move || specials.reserve) {
      for (const side of SIDES) this.controls[side].discardSwipeHistory();
    }
    this.pending.length = 0;
  }

  reset(): void {
    for (const side of SIDES) this.controls[side].reset();
    this.chord = false;
    this.specials = new HandSpecials();
    this.pending.length = 0;
    this.updateFeedback(false, performance.now());
    this.setWalk(0);
  }

  private setWalk(direction: -1 | 0 | 1): void {
    if (direction === this.walking) return;
    this.walking = direction;
    this.input.walk?.(direction);
  }

  private updateFeedback(guarding: boolean, now: number): void {
    const tracking = this.ready.left || this.ready.right;
    if (tracking !== this.tracking) this.onTracking(tracking);
    this.tracking = tracking;
    if (guarding !== this.guarding) this.input.guard(guarding, now);
    this.guarding = guarding;
    this.onPrepare(guarding ? 1 : Math.min(0.95, Math.max(this.progress.left, this.progress.right)));
  }
}
