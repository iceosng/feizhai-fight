// ─────────────────────────────────────────────────────────────────────────────
// Motion Analyzer (Bible Part 5)
//
// Pure classical kinematics on top of the Human: velocities, COM vertical motion,
// hand speed/reach/raise, leg activity, balance. No training, deterministic, the
// shared upstream input for every Recognizer. Knows nothing external.
// ─────────────────────────────────────────────────────────────────────────────

import type { Human, Motion, Vec3 } from '../types';
import { clamp, ema, len, scale, sub, vec } from '../math';

export class MotionAnalyzer {
  private prevCom: Vec3 | null = null;
  private prevTime = 0;
  private baselineComY = 0;
  private hasBaseline = false;

  private smoothLegActivity = 0;
  private smoothComVelY = 0;

  reset(): void {
    this.prevCom = null;
    this.prevTime = 0;
    this.baselineComY = 0;
    this.hasBaseline = false;
    this.smoothLegActivity = 0;
    this.smoothComVelY = 0;
  }

  analyze(human: Human): Motion {
    const j = human.skeleton.joints;
    const t = human.skeleton.timestamp;
    const dt = this.prevTime > 0 ? Math.min(Math.max((t - this.prevTime) / 1000, 1 / 120), 1 / 8) : 0;
    const com = human.centerOfMass;

    // COM velocity (torso units/sec).
    let velocity = vec();
    if (this.prevCom && dt > 0) velocity = scale(sub(com, this.prevCom), 1 / dt);
    const comVelYRaw = velocity.y;
    this.smoothComVelY = ema(this.smoothComVelY, comVelYRaw, 0.5);

    // Standing baseline for COM height — only drifts while roughly still & upright.
    const legActivityRaw =
      Math.abs(j.left_ankle.velocity.y) + Math.abs(j.right_ankle.velocity.y) +
      0.5 * (Math.abs(j.left_knee.velocity.y) + Math.abs(j.right_knee.velocity.y));
    this.smoothLegActivity = ema(this.smoothLegActivity, legActivityRaw, 0.4);

    if (!this.hasBaseline) {
      this.baselineComY = com.y;
      this.hasBaseline = true;
    } else if (Math.abs(this.smoothComVelY) < 0.4 && this.smoothLegActivity < 0.8) {
      this.baselineComY = ema(this.baselineComY, com.y, 0.02);
    }
    const comHeightDelta = com.y - this.baselineComY;

    // Hands — speed (motion relative to torso), reach (extension), raise (above shoulder).
    const handSpeed = {
      left: len(j.left_wrist.velocity),
      right: len(j.right_wrist.velocity)
    };
    const handReach = {
      left: len(sub(j.left_wrist.position, j.left_shoulder.position)),
      right: len(sub(j.right_wrist.position, j.right_shoulder.position))
    };
    const handRaise = {
      left: j.left_wrist.position.y - j.left_shoulder.position.y,
      right: j.right_wrist.position.y - j.right_shoulder.position.y
    };

    // Balance: horizontal offset of shoulder center over ankle center.
    const shoulderX = (j.left_shoulder.position.x + j.right_shoulder.position.x) / 2;
    const ankleX = (j.left_ankle.position.x + j.right_ankle.position.x) / 2;
    const balance = clamp(Math.abs(shoulderX - ankleX), 0, 2);

    this.prevCom = com;
    this.prevTime = t;

    return {
      velocity,
      speed: len(velocity),
      acceleration: vec(),
      comVelocityY: this.smoothComVelY,
      comHeightDelta,
      handSpeed,
      handReach,
      handRaise,
      legActivity: this.smoothLegActivity,
      balance
    };
  }
}
