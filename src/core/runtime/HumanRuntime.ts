// ─────────────────────────────────────────────────────────────────────────────
// Human Runtime (Bible Part 4)
//
// The heart of GIE. It consumes a per-frame PoseSample (raw keypoints already
// normalized by an adapter) and MAINTAINS the Human: a stable, scale-invariant,
// body-normalized skeleton with per-joint velocities and a coarse state.
//
// It knows nothing about MediaPipe, Three, or any recognizer. Input is a
// PoseSample; output is a Human. That's the whole contract.
// ─────────────────────────────────────────────────────────────────────────────

import type { Human, HumanStateName, JointName, JointMap, Motion, Vec3 } from '../types';
import { JOINT_NAMES } from '../types';
import { clone, dist, ema, emaVec, mid, scale, sub, vec } from '../math';

/** What a Pose Adapter feeds the runtime: raw image-space keypoints, one per joint. */
export interface PoseSample {
  source: string;
  timestamp: number;
  /** Optional validated observation timeline (ms), separate from wall dispatch time. */
  observationTime?: number;
  /** Presented timing exists but is unreliable; do not bridge source evidence. */
  observationTimeInvalid?: boolean;
  frame: number;
  joints: Record<JointName, { raw: Vec3; confidence: number }>;
  /** Optional model-estimated metric landmarks, independent of image-space depth. */
  worldJoints?: Record<JointName, { raw: Vec3; confidence: number }>;
  /** Optional Pose wrist-to-index landmarks for projected hand scale. Not full hand tracking. */
  handIndex?: Record<'left'|'right', {raw:Vec3;confidence:number}>;
  /** A live adapter that supports metric joints must not silently downgrade on loss. */
  metricExpected?: boolean;
  /** Actual camera width / height for geometrically consistent screen cues. */
  imageAspect?: number;
}

export interface RuntimeConfig {
  /** Position smoothing (0 = none/jumpy, 1 = frozen). */
  smoothing: number;
  /** Velocity smoothing. */
  velocitySmoothing: number;
  /** Min confidence for a joint to be trusted. */
  minConfidence: number;
}

const DEFAULT_CONFIG: RuntimeConfig = {
  smoothing: 0.4,
  velocitySmoothing: 0.5,
  minConfidence: 0.3
};

export class HumanRuntime {
  private cfg: RuntimeConfig;
  private id: string;
  private prevBody = new Map<JointName, Vec3>();
  private prevVel = new Map<JointName, Vec3>();
  private prevTime = 0;
  private scale = 0;
  private hasScale = false;
  private state: HumanStateName = 'idle';
  private stateSince = 0;

  constructor(id = 'human-0', config: Partial<RuntimeConfig> = {}) {
    this.id = id;
    this.cfg = { ...DEFAULT_CONFIG, ...config };
  }

  reset(): void {
    this.prevBody.clear();
    this.prevVel.clear();
    this.prevTime = 0;
    this.scale = 0;
    this.hasScale = false;
    this.state = 'idle';
    this.stateSince = 0;
  }

  /**
   * Build/maintain the Human for this frame.
   * Coordinate convention produced here: +Y up, origin at hip center, unit ≈ torso
   * length (so the skeleton is invariant to how far the user stands from the camera).
   */
  update(sample: PoseSample): Human {
    const t = sample.timestamp;
    const dt = this.prevTime > 0 ? Math.min(Math.max((t - this.prevTime) / 1000, 1 / 120), 1 / 8) : 0;

    // 1) Lift raw image coords (y-down) into a y-up world-ish frame.
    const world: Record<string, Vec3> = {};
    for (const name of JOINT_NAMES) {
      const r = sample.joints[name].raw;
      world[name] = { x: r.x, y: -r.y, z: r.z };
    }

    // 2) Estimate a stable torso scale (shoulder-center ↔ hip-center distance).
    const shoulderCenter = mid(world.left_shoulder, world.right_shoulder);
    const hipCenter = mid(world.left_hip, world.right_hip);
    const torso = dist(shoulderCenter, hipCenter);
    if (torso > 1e-4) {
      this.scale = this.hasScale ? ema(this.scale, torso, 0.08) : torso;
      this.hasScale = true;
    }
    const S = Math.max(this.scale, 1e-3);

    // 3) Body-normalized joints: recenter to hip, divide by torso scale, smooth.
    const joints = {} as JointMap;
    for (const name of JOINT_NAMES) {
      const bodyRaw = scale(sub(world[name], hipCenter), 1 / S);
      const prev = this.prevBody.get(name);
      const smoothed = prev ? emaVec(prev, bodyRaw, 1 - this.cfg.smoothing) : bodyRaw;

      let velocity = vec();
      if (prev && dt > 0) {
        const instant = scale(sub(smoothed, prev), 1 / dt);
        const pv = this.prevVel.get(name) ?? instant;
        velocity = emaVec(pv, instant, 1 - this.cfg.velocitySmoothing);
      }

      this.prevBody.set(name, smoothed);
      this.prevVel.set(name, velocity);

      joints[name] = {
        name,
        position: smoothed,
        raw: clone(sample.joints[name].raw),
        confidence: sample.joints[name].confidence,
        velocity
      };
    }

    this.prevTime = t;

    // Center of mass in absolute torso units (translation preserved → jump is visible).
    const com = scale(hipCenter, 1 / S);

    const confidence = averageConfidence(sample);

    return {
      id: this.id,
      skeleton: { joints, space: 'body-normalized', timestamp: t, frame: sample.frame },
      centerOfMass: com,
      state: { name: this.state, since: this.stateSince },
      metadata: { source: sample.source, space: 'body-normalized', confidence }
    };
  }

  /**
   * Second pass: once Motion is known, resolve the coarse state machine and write
   * it back onto the Human. Recognizers may use richer logic; this is a summary.
   */
  classifyState(human: Human, motion: Motion): void {
    let next: HumanStateName = 'standing';
    if (motion.comVelocityY > 1.2 || motion.comHeightDelta > 0.25) next = 'jumping';
    else if (motion.comHeightDelta < -0.28) next = 'squatting';
    else if (motion.legActivity > 2.4) next = 'running';
    else if (motion.legActivity > 0.9) next = 'walking';
    else if (motion.speed < 0.2 && motion.legActivity < 0.4) next = 'idle';
    else next = 'standing';

    if (next !== this.state) {
      this.state = next;
      this.stateSince = human.skeleton.timestamp;
    }
    human.state = { name: this.state, since: this.stateSince };
  }
}

function averageConfidence(sample: PoseSample): number {
  let sum = 0;
  for (const name of JOINT_NAMES) sum += sample.joints[name].confidence;
  return sum / JOINT_NAMES.length;
}
