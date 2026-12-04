import type { Human, Motion, RecognitionResult, Recognizer } from '../types';
import { clamp01 } from '../math';
import { Trigger } from './util';

/**
 * Uppercut — fist rises fast from waist/hip height up past the shoulder.
 * Distinguished from a normal punch by the dominant vertical component.
 */
export class UppercutRecognizer implements Recognizer {
  readonly name: string;
  private trigger = new Trigger(450);

  constructor(private side: 'left' | 'right') {
    this.name = `rule.uppercut.${side}`;
  }

  recognize(human: Human, motion: Motion): RecognitionResult | null {
    const now = human.skeleton.timestamp;
    const j = human.skeleton.joints;
    const wrist = this.side === 'left' ? j.left_wrist : j.right_wrist;
    const shoulder = this.side === 'left' ? j.left_shoulder : j.right_shoulder;

    // Wrist rising fast (positive Y velocity in body frame = upward)
    const risingSpeed = wrist.velocity.y;
    const handAboveShoulder = wrist.position.y - shoulder.position.y > 0.2;
    const speed = motion.handSpeed[this.side];

    const active = risingSpeed > 2.0 && handAboveShoulder && speed > 1.6;
    const rearm = risingSpeed < 0.4 && !handAboveShoulder;

    if (this.trigger.update(now, active, rearm)) {
      return {
        type: 'attack',
        name: `uppercut_${this.side}`,
        confidence: clamp01(risingSpeed / 5),
        payload: { side: this.side, power: clamp01(speed / 5), subtype: 'uppercut' }
      };
    }
    return null;
  }

  reset(): void { this.trigger.reset(); }
}
