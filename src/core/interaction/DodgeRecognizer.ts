import type { Human, Motion, RecognitionResult, Recognizer } from '../types';
import { clamp01 } from '../math';
import { Trigger } from './util';

/**
 * Dodge — body COM shifts laterally or ducks down rapidly to evade.
 * Covers boxing slips (lateral), ducks (down), and pull-backs (rear lean).
 */
export class DodgeRecognizer implements Recognizer {
  readonly name = 'rule.dodge';
  private trigger = new Trigger(500);
  private prevComX = 0;
  private prevComY = 0;
  private hasPrev = false;
  private prevTime = 0;

  recognize(human: Human, motion: Motion): RecognitionResult | null {
    const now = human.skeleton.timestamp;
    const j = human.skeleton.joints;
    const dt = this.hasPrev && now > this.prevTime && now - this.prevTime <= 180
      ? Math.max((now - this.prevTime) / 1000, 1 / 120) : 0;

    // Track nose (head) lateral movement for slip detection
    const noseX = j.nose.position.x;
    const noseY = j.nose.position.y;

    let lateralSpeed = 0;
    let deltaX = 0;
    let dropSpeed = 0;
    if (this.hasPrev && dt > 0) {
      deltaX = noseX - this.prevComX;
      lateralSpeed = Math.abs(deltaX) / dt;
      dropSpeed = -(noseY - this.prevComY) / dt; // positive = dropping
    }
    this.prevComX = noseX;
    this.prevComY = noseY;
    this.prevTime = now;
    this.hasPrev = true;

    // Slip: head moves sideways fast
    // Duck: head drops fast (COM also drops but we use head for precision)
    const isSlip = lateralSpeed > 1.4 && Math.abs(motion.comVelocityY) < 1.5;
    const isDuck = dropSpeed > 1.2 && motion.comHeightDelta < -0.08;

    const active = isSlip || isDuck;
    const rearm = lateralSpeed < 0.5 && dropSpeed < 0.5;

    if (this.trigger.update(now, active, rearm)) {
      const direction = isDuck ? 'down' : (deltaX > 0 ? 'right' : 'left');
      return {
        type: 'gesture',
        name: 'dodge',
        confidence: clamp01((lateralSpeed + Math.max(0, dropSpeed)) / 5),
        payload: { direction, lateralSpeed, dropSpeed }
      };
    }
    return null;
  }

  reset(): void {
    this.trigger.reset();
    this.hasPrev = false;
    this.prevComX = 0;
    this.prevComY = 0;
    this.prevTime = 0;
  }
}
