import type { Human, Motion, RecognitionResult, Recognizer } from '../types';
import { clamp01 } from '../math';

type Gait = 'idle' | 'walking' | 'running';

/**
 * Locomotion — a CONTINUOUS classifier that emits only when the gait class changes
 * (idle ↔ walking ↔ running), driving the character's base animation. Uses leg
 * activity with hysteresis + a stability window so it doesn't flicker.
 */
export class LocomotionRecognizer implements Recognizer {
  readonly name = 'rule.locomotion';
  private current: Gait | null = null;
  private candidate: Gait = 'idle';
  private stable = 0;

  recognize(_human: Human, motion: Motion): RecognitionResult | null {
    const a = motion.legActivity;

    // Hysteresis thresholds keyed off the current class.
    let next: Gait;
    if (this.current === 'running') next = a > 1.7 ? 'running' : a > 0.8 ? 'walking' : 'idle';
    else if (this.current === 'walking') next = a > 2.4 ? 'running' : a > 0.6 ? 'walking' : 'idle';
    else next = a > 2.4 ? 'running' : a > 1.0 ? 'walking' : 'idle';

    if (next === this.candidate) this.stable++;
    else {
      this.candidate = next;
      this.stable = 0;
    }

    // Require a few consistent frames before committing (idle commits instantly at start).
    const settle = this.candidate === 'idle' ? 3 : 4;
    if (this.candidate !== this.current && (this.stable >= settle || this.current === null)) {
      this.current = this.candidate;
      return {
        type: 'locomotion',
        name: this.current,
        confidence: clamp01(0.5 + a / 6),
        payload: { gait: this.current, activity: a }
      };
    }
    return null;
  }

  reset(): void {
    this.current = null;
    this.candidate = 'idle';
    this.stable = 0;
  }
}
