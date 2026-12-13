import type { Human, Motion, RecognitionResult, Recognizer } from '../types';
import { clamp01 } from '../math';
import { Trigger } from './util';

/**
 * Block / Guard — both hands raised in front of face/chest, close together,
 * relatively still. The classic boxing guard posture.
 */
export class BlockRecognizer implements Recognizer {
  readonly name = 'rule.block';
  private trigger = new Trigger(600);
  private holdFrames = 0;
  private raisedAt: number | null = null;
  private leftAt: number | null = null;
  private holding = false;

  constructor(private readonly stance = { raise: .10, speed: 1.5, settleMs: 130 }) {}

  recognize(human: Human, motion: Motion): RecognitionResult | null {
    const now = human.skeleton.timestamp;
    const j = human.skeleton.joints;

    // Both wrists above chest (raised) and close to each other
    const lRaise = motion.handRaise.left;
    const rRaise = motion.handRaise.right;
    const bothRaised = lRaise > this.stance.raise && rRaise > this.stance.raise;

    // Hands close together horizontally
    const handDist = Math.abs(j.left_wrist.position.x - j.right_wrist.position.x);
    const handsClose = handDist < 0.6;

    // Hands relatively still (blocking = holding position)
    const bothSlow = motion.handSpeed.left < this.stance.speed && motion.handSpeed.right < this.stance.speed;

    const inGuard = bothRaised && handsClose && bothSlow;

    // Real elapsed time keeps the same guard feel on 15 and 60 FPS cameras.
    if (inGuard) {
      this.raisedAt ??= now;
      this.leftAt = null;
      this.holdFrames = Math.min(7, this.holdFrames + 1);
      if (this.holdFrames >= 2 && now - this.raisedAt >= this.stance.settleMs) this.holding = true;
    } else {
      this.leftAt ??= now;
      this.raisedAt = null;
      this.holdFrames = 0;
      if (now - this.leftAt >= 50) this.holding = false;
    }
    const active = this.holding;
    const rearm = !active;

    if (this.trigger.update(now, active, rearm)) {
      return {
        type: 'skill',
        name: 'block',
        confidence: clamp01(0.6 + this.holdFrames * 0.03),
        payload: { holdFrames: this.holdFrames }
      };
    }
    return null;
  }

  isHolding(): boolean {
    return this.holding;
  }

  reset(): void {
    this.trigger.reset();
    this.holdFrames = 0;
    this.raisedAt = null;
    this.leftAt = null;
    this.holding = false;
  }
}
