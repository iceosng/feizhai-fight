import type { Human, Motion, RecognitionResult, Recognizer } from '../types';
import { clamp01 } from '../math';
import { Trigger } from './util';

/**
 * Punch — one wrist snaps outward fast: high wrist speed + arm extending past a
 * reach threshold, hand roughly at/above chest height. One instance per side so
 * left and right can fire independently (a real combo).
 */
export class PunchRecognizer implements Recognizer {
  readonly name: string;
  private trigger = new Trigger(360);
  private prevReach = 0;

  constructor(private side: 'left' | 'right') {
    this.name = `rule.punch.${side}`;
  }

  recognize(human: Human, motion: Motion): RecognitionResult | null {
    const now = human.skeleton.timestamp;
    const speed = motion.handSpeed[this.side];
    const reach = motion.handReach[this.side];
    const raise = motion.handRaise[this.side];
    const extending = reach - this.prevReach > 0;
    this.prevReach = reach;

    const active = speed > 1.7 && reach > 0.8 && extending && raise > -0.55;
    const rearm = reach < 0.7; // arm pulled back

    if (this.trigger.update(now, active, rearm)) {
      return {
        type: 'attack',
        name: `punch_${this.side}`,
        confidence: clamp01(speed / 5),
        payload: { side: this.side, power: clamp01(speed / 5), reach }
      };
    }
    return null;
  }

  reset(): void {
    this.trigger.reset();
    this.prevReach = 0;
  }
}
