import type { Human, Motion, RecognitionResult, Recognizer } from '../types';
import { clamp01 } from '../math';
import { Trigger } from './util';

/**
 * Slash — a large sweeping diagonal arm motion, like swinging a sword.
 * Distinguished from a punch by: longer arc (higher total displacement),
 * diagonal direction (both X and Y velocity significant), and greater reach.
 */
export class SlashRecognizer implements Recognizer {
  readonly name: string;
  private trigger = new Trigger(500);
  private arcAccum = 0;
  private arcStart = 0;

  constructor(private side: 'left' | 'right') {
    this.name = `rule.slash.${side}`;
  }

  recognize(human: Human, motion: Motion): RecognitionResult | null {
    const now = human.skeleton.timestamp;
    const j = human.skeleton.joints;
    const wrist = this.side === 'left' ? j.left_wrist : j.right_wrist;

    const speed = motion.handSpeed[this.side];
    const reach = motion.handReach[this.side];
    const vx = Math.abs(wrist.velocity.x);
    const vy = Math.abs(wrist.velocity.y);

    // Track arc accumulation: only when arm is moving fast enough
    if (speed > 1.5 && reach > 0.9) {
      if (this.arcAccum === 0) this.arcStart = now;
      this.arcAccum += speed * 0.033; // approximate frame dt
    } else {
      // Decay arc if paused
      this.arcAccum = Math.max(0, this.arcAccum - 0.1);
    }

    // Reset arc if too much time passed
    if (now - this.arcStart > 600) this.arcAccum = 0;

    // Slash = large arc, diagonal (both X and Y contribute), extended arm
    const isDiagonal = vx > 0.8 && vy > 0.8;
    const active = this.arcAccum > 1.2 && isDiagonal && reach > 0.9 && speed > 2.0;
    const rearm = speed < 0.8 && reach < 0.7;

    if (this.trigger.update(now, active, rearm)) {
      const direction = wrist.velocity.y > 0 ? 'upward' : 'downward';
      this.arcAccum = 0;
      return {
        type: 'attack',
        name: `slash_${this.side}`,
        confidence: clamp01(speed / 5),
        payload: { side: this.side, power: clamp01(speed / 5), direction, subtype: 'slash' }
      };
    }
    return null;
  }

  reset(): void {
    this.trigger.reset();
    this.arcAccum = 0;
    this.arcStart = 0;
  }
}
