import type { Human, Motion, RecognitionResult, Recognizer } from '../types';
import { clamp01 } from '../math';

/**
 * Turn — body rotation detected by shoulder differential: one shoulder comes
 * significantly forward of the other. Emits 'turn_left' / 'turn_right' as a
 * continuous state (like locomotion) with a deadzone so it doesn't flicker.
 */
export class TurnRecognizer implements Recognizer {
  readonly name = 'rule.turn';
  private current: 'none' | 'turn_left' | 'turn_right' = 'none';
  private stable = 0;

  recognize(human: Human, _motion: Motion): RecognitionResult | null {
    const j = human.skeleton.joints;

    // Shoulder Z differential indicates torso rotation.
    // In body-normalized frame, Z is depth (toward camera = negative).
    // Also use shoulder X spread — when turned, projected spread narrows.
    const lz = j.left_shoulder.position.z;
    const rz = j.right_shoulder.position.z;
    const diff = lz - rz; // positive = left shoulder closer to camera = turning right

    // Also detect via X: shoulder width narrows when turned
    const shoulderWidth = Math.abs(j.left_shoulder.position.x - j.right_shoulder.position.x);

    let candidate: 'none' | 'turn_left' | 'turn_right' = 'none';
    const threshold = 0.12;
    const narrowThreshold = 0.5; // significantly narrower than normal ~0.8-1.0

    if (diff > threshold || shoulderWidth < narrowThreshold) {
      candidate = diff > 0 ? 'turn_right' : 'turn_left';
    } else if (diff < -threshold) {
      candidate = 'turn_left';
    }

    if (candidate === this.current) {
      this.stable = 0;
      return null;
    }

    if (candidate !== 'none') this.stable++;
    else this.stable = Math.max(0, this.stable - 1);

    if (this.stable >= 4 && candidate !== this.current) {
      this.current = candidate;
      return {
        type: 'skill',
        name: candidate,
        confidence: clamp01(Math.abs(diff) / 0.4),
        payload: { rotation: diff, shoulderWidth }
      };
    }

    // Return to neutral
    if (candidate === 'none' && this.current !== 'none' && this.stable === 0) {
      this.current = 'none';
      return {
        type: 'skill',
        name: 'turn_neutral',
        confidence: 0.8,
        payload: { rotation: 0, shoulderWidth }
      };
    }

    return null;
  }

  reset(): void {
    this.current = 'none';
    this.stable = 0;
  }
}
