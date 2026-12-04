import type { Human, Motion, RecognitionResult, Recognizer } from '../types';
import { clamp01 } from '../math';
import { Trigger } from './util';

/**
 * Jump — the COM rises fast (upward vertical velocity) past a threshold.
 * Robust to camera distance because everything is in torso units.
 */
export class JumpRecognizer implements Recognizer {
  readonly name = 'rule.jump';
  private trigger = new Trigger(650);

  recognize(human: Human, motion: Motion): RecognitionResult | null {
    const now = human.skeleton.timestamp;
    const rising = motion.comVelocityY > 1.0 && motion.comHeightDelta > 0.08;
    const rearm = motion.comVelocityY < 0.3;
    if (this.trigger.update(now, rising, rearm)) {
      return {
        type: 'jump',
        name: 'jump',
        confidence: clamp01(motion.comVelocityY / 3),
        payload: { power: clamp01(motion.comVelocityY / 3), height: motion.comHeightDelta }
      };
    }
    return null;
  }

  reset(): void {
    this.trigger.reset();
  }
}
