import type { Human, Motion, RecognitionResult, Recognizer } from '../types';
import { clamp01 } from '../math';
import { Trigger } from './util';

/**
 * Wave — a hand held above the shoulder while swinging left/right. We count
 * horizontal direction reversals of the raised wrist within a time window.
 */
export class WaveRecognizer implements Recognizer {
  readonly name = 'rule.wave';
  private trigger = new Trigger(1600);
  private prevVelSign = 0;
  private reversals = 0;
  private windowStart = 0;

  recognize(human: Human, motion: Motion): RecognitionResult | null {
    const now = human.skeleton.timestamp;
    const j = human.skeleton.joints;

    // Pick the raised hand (wrist clearly above its shoulder).
    const side = motion.handRaise.right > motion.handRaise.left ? 'right' : 'left';
    const raised = motion.handRaise[side] > 0.45;
    const wrist = side === 'right' ? j.right_wrist : j.left_wrist;

    if (!raised) {
      this.reversals = 0;
      this.prevVelSign = 0;
    } else {
      const vx = wrist.velocity.x;
      const sign = vx > 0.6 ? 1 : vx < -0.6 ? -1 : 0;
      if (sign !== 0 && this.prevVelSign !== 0 && sign !== this.prevVelSign) {
        if (this.reversals === 0) this.windowStart = now;
        this.reversals++;
      }
      if (sign !== 0) this.prevVelSign = sign;
      if (now - this.windowStart > 1400) this.reversals = 0; // window expired
    }

    const active = raised && this.reversals >= 2;
    const rearm = !raised;
    if (this.trigger.update(now, active, rearm)) {
      this.reversals = 0;
      return {
        type: 'gesture',
        name: 'wave',
        confidence: clamp01(0.5 + this.reversals * 0.2),
        payload: { side }
      };
    }
    return null;
  }

  reset(): void {
    this.trigger.reset();
    this.prevVelSign = 0;
    this.reversals = 0;
    this.windowStart = 0;
  }
}
