import type { Human, Motion, RecognitionResult, Recognizer } from '../types';
import { clamp01 } from '../math';
import { Trigger } from './util';

/**
 * Hook — a lateral sweeping punch. The wrist has high horizontal speed
 * while the arm is semi-extended, moving perpendicular to the body's
 * forward axis. Distinguished from a jab by dominant X velocity.
 */
export class HookRecognizer implements Recognizer {
  readonly name: string;
  private trigger = new Trigger(450);

  constructor(private side: 'left' | 'right') {
    this.name = `rule.hook.${side}`;
  }

  recognize(human: Human, motion: Motion): RecognitionResult | null {
    const now = human.skeleton.timestamp;
    const j = human.skeleton.joints;
    const wrist = this.side === 'left' ? j.left_wrist : j.right_wrist;

    // Lateral velocity dominates vertical
    const lateralSpeed = Math.abs(wrist.velocity.x);
    const verticalSpeed = Math.abs(wrist.velocity.y);
    const totalSpeed = motion.handSpeed[this.side];
    const reach = motion.handReach[this.side];

    // Hook: fast horizontal sweep, arm partially extended, hand at chest/head height
    const raise = motion.handRaise[this.side];
    const active =
      lateralSpeed > 1.7 &&
      lateralSpeed > verticalSpeed * 1.3 &&
      totalSpeed > 1.6 &&
      reach > 0.5 &&
      raise > -0.5;

    const rearm = totalSpeed < 0.8;

    if (this.trigger.update(now, active, rearm)) {
      return {
        type: 'attack',
        name: `hook_${this.side}`,
        confidence: clamp01(lateralSpeed / 5),
        payload: { side: this.side, power: clamp01(totalSpeed / 5), subtype: 'hook' }
      };
    }
    return null;
  }

  reset(): void { this.trigger.reset(); }
}
