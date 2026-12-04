import type { Human, Motion, RecognitionResult, Recognizer } from '../types';
import { clamp01 } from '../math';
import { Trigger } from './util';

/**
 * Stab / Thrust — both hands (or a dominant hand with the other supporting)
 * thrust forward linearly together. Distinguished from a punch by:
 * - Both hands moving forward simultaneously
 * - More linear trajectory (less lateral component)
 * - Often at mid-body height
 */
export class StabRecognizer implements Recognizer {
  readonly name = 'rule.stab';
  private trigger = new Trigger(500);

  recognize(human: Human, motion: Motion): RecognitionResult | null {
    const now = human.skeleton.timestamp;
    const j = human.skeleton.joints;

    const lWrist = j.left_wrist;
    const rWrist = j.right_wrist;

    // Both hands have significant forward (Z) velocity
    // In body frame, Z negative = toward camera = thrusting forward
    const lForward = -lWrist.velocity.z;
    const rForward = -rWrist.velocity.z;

    // Also detect from reach: both arms extending simultaneously
    const bothExtending = motion.handReach.left > 0.8 && motion.handReach.right > 0.8;
    const bothFast = motion.handSpeed.left > 1.5 && motion.handSpeed.right > 1.5;

    // Hands relatively close together (gripping a weapon)
    const handDist = Math.abs(lWrist.position.x - rWrist.position.x) +
                     Math.abs(lWrist.position.y - rWrist.position.y);
    const handsTogether = handDist < 0.8;

    // Primary: both hands thrust forward together
    const zThrust = lForward > 1.5 && rForward > 1.5;
    // Fallback: both extending fast with hands close
    const reachThrust = bothExtending && bothFast && handsTogether;

    const active = zThrust || reachThrust;
    const rearm = motion.handSpeed.left < 0.8 && motion.handSpeed.right < 0.8;

    if (this.trigger.update(now, active, rearm)) {
      const power = Math.max(motion.handSpeed.left, motion.handSpeed.right);
      return {
        type: 'attack',
        name: 'stab',
        confidence: clamp01(power / 5),
        payload: { power: clamp01(power / 5), subtype: 'stab' }
      };
    }
    return null;
  }

  reset(): void { this.trigger.reset(); }
}
