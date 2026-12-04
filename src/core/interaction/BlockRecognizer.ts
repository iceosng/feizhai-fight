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

  recognize(human: Human, motion: Motion): RecognitionResult | null {
    const now = human.skeleton.timestamp;
    const j = human.skeleton.joints;

    // Both wrists above chest (raised) and close to each other
    const lRaise = motion.handRaise.left;
    const rRaise = motion.handRaise.right;
    const bothRaised = lRaise > 0.1 && rRaise > 0.1;

    // Hands close together horizontally
    const handDist = Math.abs(j.left_wrist.position.x - j.right_wrist.position.x);
    const handsClose = handDist < 0.6;

    // Hands relatively still (blocking = holding position)
    const bothSlow = motion.handSpeed.left < 1.5 && motion.handSpeed.right < 1.5;

    const inGuard = bothRaised && handsClose && bothSlow;

    if (inGuard) this.holdFrames = Math.min(7, this.holdFrames + 1);
    else this.holdFrames = Math.max(0, this.holdFrames - 2);

    // Need to hold guard for a few frames to distinguish from transitions
    const active = this.holdFrames >= 5;
    const rearm = this.holdFrames < 2;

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
    return this.holdFrames >= 5;
  }

  reset(): void {
    this.trigger.reset();
    this.holdFrames = 0;
  }
}
