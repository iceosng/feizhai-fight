import type { Human, Motion, RecognitionResult, Recognizer } from '../types';
import { clamp01 } from '../math';
import { Trigger } from './util';

/**
 * Kick — a leg (knee or ankle) swings forward/upward rapidly while the
 * other leg stays planted. Works for front kicks, side kicks, roundhouses.
 */
export class KickRecognizer implements Recognizer {
  readonly name: string;
  private trigger = new Trigger(550);

  constructor(private side: 'left' | 'right') {
    this.name = `rule.kick.${side}`;
  }

  recognize(human: Human, _motion: Motion): RecognitionResult | null {
    const now = human.skeleton.timestamp;
    const j = human.skeleton.joints;

    const knee = this.side === 'left' ? j.left_knee : j.right_knee;
    const ankle = this.side === 'left' ? j.left_ankle : j.right_ankle;
    const otherAnkle = this.side === 'left' ? j.right_ankle : j.left_ankle;

    // Kicking leg: knee or ankle moving fast (upward or forward)
    const kneeSpeed = Math.hypot(knee.velocity.x, knee.velocity.y, knee.velocity.z);
    const ankleSpeed = Math.hypot(ankle.velocity.x, ankle.velocity.y, ankle.velocity.z);
    const legSpeed = Math.max(kneeSpeed, ankleSpeed);

    // Planted leg should be relatively stable
    const otherSpeed = Math.hypot(otherAnkle.velocity.x, otherAnkle.velocity.y, otherAnkle.velocity.z);
    const planted = otherSpeed < 1.5;

    // Knee raised above normal standing position (significant lift)
    const kneeRaised = knee.position.y > -0.3; // body-normalized: hips at 0, knees normally ~-0.6

    const active = legSpeed > 2.0 && planted && kneeRaised;
    const rearm = legSpeed < 0.8;

    if (this.trigger.update(now, active, rearm)) {
      const direction = ankle.velocity.y > ankle.velocity.x ? 'front' : 'side';
      return {
        type: 'attack',
        name: `kick_${this.side}`,
        confidence: clamp01(legSpeed / 5),
        payload: { side: this.side, power: clamp01(legSpeed / 5), direction, subtype: 'kick' }
      };
    }
    return null;
  }

  reset(): void { this.trigger.reset(); }
}
