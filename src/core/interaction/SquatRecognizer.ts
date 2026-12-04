import type { Human, Motion, RecognitionResult, Recognizer } from '../types';
import { clamp01 } from '../math';
import { Trigger } from './util';

/**
 * Squat — the COM drops well below the standing baseline and holds briefly.
 */
export class SquatRecognizer implements Recognizer {
  readonly name = 'rule.squat';
  private trigger = new Trigger(700);

  recognize(human: Human, motion: Motion): RecognitionResult | null {
    const now = human.skeleton.timestamp;
    const active = motion.comHeightDelta < -0.30 && Math.abs(motion.comVelocityY) < 1.0;
    const rearm = motion.comHeightDelta > -0.12;
    if (this.trigger.update(now, active, rearm)) {
      return {
        type: 'gesture',
        name: 'squat',
        confidence: clamp01(-motion.comHeightDelta),
        payload: { depth: -motion.comHeightDelta }
      };
    }
    return null;
  }

  reset(): void {
    this.trigger.reset();
  }
}
