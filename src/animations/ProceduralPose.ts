// ─────────────────────────────────────────────────────────────────────────────
// ProceduralPose — combat bone overrides for RobotExpressive.glb
//
// RobotExpressive has only ~10 animation clips, yet GIE recognizes 17+ combat
// moves.  Rather than playing the same "Punch" clip for five different attacks,
// this module manipulates individual skeleton bones with spring-driven target
// rotations, applied AFTER AnimationMixer.update() so the override sits on
// top of the current base animation (Idle / Walking / Running).
//
// Bones are the Robot-specific names parsed from the GLB:
//   Spine:     Bone → Body → Hips → Abdomen → Torso → Neck → Head
//   Left arm:  Shoulder.L → UpperArm.L → LowerArm.L  (+ finger helpers)
//   Right arm: Shoulder.R → UpperArm.R → LowerArm.R
//   Left leg:  UpperLeg.L → LowerLeg.L → Foot.L
//   Right leg: UpperLeg.R → LowerLeg.R → Foot.R
//
// Only the bones referenced by a triggered pose are overridden; everything
// else keeps the value set by the mixer.  That means the lower body
// continues to walk/run/idle normally during upper-body combat actions.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';

// ── types ────────────────────────────────────────────────────────────────────

/** Logical bone groups used in pose configs (side-agnostic). */
export type BoneLabel =
  | 'UpperArm' | 'LowerArm' | 'Shoulder'
  | 'UpperLeg' | 'LowerLeg'
  | 'Torso' | 'Neck' | 'Head' | 'Hips' | 'Abdomen' | 'Body';

/** Euler angles in radians [x, y, z] — applied as LOCAL bone rotation. */
export type EulerTriple = readonly [number, number, number];

/** One bone target inside a pose config. */
export interface BoneTarget {
  /** Logical bone group.  The actual bone is resolved at trigger-time by side. */
  bone: BoneLabel;
  /** Euler target rotation for the active/recoil phase. */
  rotation: EulerTriple;
}

/** Configuration for one combat-action pose. */
export interface ActionPoseConfig {
  /** Matched against the *start* of the GameEvent name (e.g. "punch_" matches "punch_left"). */
  actionPrefix: string;
  /** Bones driven by this pose. */
  bones: BoneTarget[];
  /** Spring constant toward the target.  Lower = snappier (≈ half-life). */
  springSpeed: number;
  /** Spring constant back to neutral.  Usually slower than springSpeed. */
  releaseSpeed: number;
  /**
   * Hold duration before auto-releasing (seconds).  0 = manual (must call release()).
   * Timed poses begin releasing as soon as this expires.
   */
  holdDuration: number;
  /**
   * When true: limb bone targets are applied only to the side extracted from
   * the event name suffix ("_left" / "_right").  Side-agnostic bones (Torso,
   * Neck, Head, etc.) always apply to both sides.
   */
  sided: boolean;
}

// ── runtime state ────────────────────────────────────────────────────────────

/** Per-bone spring state, keyed by resolved GLTF bone name like "UpperArm.L". */
interface BoneSpringState {
  boneObj: THREE.Bone;
  current: THREE.Euler;
  neutral: THREE.Euler;   // the mixer's value this frame — return-to target
  target: THREE.Euler;     // the combat-pose target
  springSpeed: number;
  releaseSpeed: number;
  releasing: boolean;
  settled: boolean;
}

interface ActivePose {
  config: ActionPoseConfig;
  /** Keys of the springs owned by this pose (for cleanup). */
  springKeys: Set<string>;
  startTime: number;
  releasing: boolean;
}

// ── built-in pose catalogue ──────────────────────────────────────────────────

/**
 * Default pose configs for every combat action GIE recognizes.  Euler angles
 * are in radians in the bone's LOCAL frame.
 *
 *   X ≈ pitch (forward/back rotation)
 *   Y ≈ yaw   (left/right rotation)
 *   Z ≈ roll  (spin around bone axis)
 *
 * Values are initial estimates — tune visually via the live demo.
 */
const DEFAULT_POSES: ActionPoseConfig[] = [
  // ── punch (jab / cross) — striking arm extends forward ──────────────────
  {
    actionPrefix: 'punch_',
    sided: true,
    springSpeed: 14,
    releaseSpeed: 7,
    holdDuration: 0.35,
    bones: [
      { bone: 'UpperArm',  rotation: [0.6, 0, -1.6] },
      { bone: 'LowerArm',  rotation: [0, 0, -0.3] },
      { bone: 'Torso',     rotation: [0, 0.25, 0] },
      { bone: 'Head',      rotation: [0, 0.10, 0] },
    ],
  },

  // ── uppercut — arm drives upward from a bent-elbow low position ─────────
  {
    actionPrefix: 'uppercut_',
    sided: true,
    springSpeed: 10,
    releaseSpeed: 5,
    holdDuration: 0.40,
    bones: [
      { bone: 'UpperArm',  rotation: [-1.8, 0, -1.2] },
      { bone: 'LowerArm',  rotation: [1.0, 0, -2.2] },
      { bone: 'Torso',     rotation: [-0.3, 0.20, 0] },
      { bone: 'Head',      rotation: [0.1, 0.08, 0] },
    ],
  },

  // ── hook — horizontal sweeping arc with strong torso twist ──────────────
  {
    actionPrefix: 'hook_',
    sided: true,
    springSpeed: 12,
    releaseSpeed: 6,
    holdDuration: 0.38,
    bones: [
      { bone: 'UpperArm',  rotation: [0, -1.6, -0.8] },
      { bone: 'LowerArm',  rotation: [0, 0.8, -1.4] },
      { bone: 'Torso',     rotation: [0, 0.8, 0.15] },
      { bone: 'Neck',      rotation: [0, 0.20, 0] },
      { bone: 'Head',      rotation: [0, 0.15, 0] },
      { bone: 'Abdomen',   rotation: [0, 0.40, 0] },
    ],
  },

  // ── slash — diagonal overhead-to-hip sweeping arc ───────────────────────
  {
    actionPrefix: 'slash_',
    sided: true,
    springSpeed: 10,
    releaseSpeed: 5,
    holdDuration: 0.42,
    bones: [
      { bone: 'UpperArm',  rotation: [-1.0, -0.8, -1.3] },
      { bone: 'LowerArm',  rotation: [0.4, 0, -2.0] },
      { bone: 'Torso',     rotation: [-0.3, 0.55, 0.15] },
      { bone: 'Neck',      rotation: [0, 0.15, 0] },
      { bone: 'Head',      rotation: [0, 0.10, 0] },
    ],
  },

  // ── stab — both arms thrust forward together ────────────────────────────
  {
    actionPrefix: 'stab',
    sided: false,
    springSpeed: 14,
    releaseSpeed: 7,
    holdDuration: 0.35,
    bones: [
      { bone: 'UpperArm',  rotation: [0.4, 0, -1.6] },
      { bone: 'LowerArm',  rotation: [0, 0, -0.4] },
      { bone: 'Torso',     rotation: [-0.25, 0, 0] },
      { bone: 'Head',      rotation: [0.15, 0, 0] },
    ],
  },

  // ── kick — kicking leg extends, upper body counter-rotates ──────────────
  {
    actionPrefix: 'kick_',
    sided: true,
    springSpeed: 11,
    releaseSpeed: 6,
    holdDuration: 0.45,
    bones: [
      // Kicking leg
      { bone: 'UpperLeg',  rotation: [1.2, 0, 0] },
      { bone: 'LowerLeg',  rotation: [-1.5, 0, 0] },
      // Counterbalance — arms swing for balance
      { bone: 'UpperArm',  rotation: [0.4, 0.6, -0.3] },
      { bone: 'Torso',     rotation: [-0.2, -0.20, 0] },
      { bone: 'Head',      rotation: [0, -0.08, 0] },
    ],
  },

  // ── block / guard — both forearms raised in front of face ───────────────
  {
    actionPrefix: 'block',
    sided: false,
    springSpeed: 8,
    releaseSpeed: 4,
    holdDuration: 1.5,      // long hold — re-triggered each frame guard remains up
    bones: [
      { bone: 'UpperArm',  rotation: [-0.8, 0.4, -0.5] },
      { bone: 'LowerArm',  rotation: [0.8, 0.3, -1.8] },
      { bone: 'Torso',     rotation: [-0.18, 0, 0] },
      { bone: 'Neck',      rotation: [0.12, 0, 0] },
      { bone: 'Head',      rotation: [0.1, 0, 0] },
    ],
  },
];

// ── helpers ──────────────────────────────────────────────────────────────────

const sideFromName = (name: string): 'left' | 'right' | null => {
  if (name.endsWith('_left')) return 'left';
  if (name.endsWith('_right')) return 'right';
  return null;
};

/** BoneLabel → the exact bone name in RobotExpressive's skeleton (without side suffix). */
const BONE_NAME_MAP: Record<BoneLabel, string> = {
  UpperArm:  'UpperArm',
  LowerArm:  'LowerArm',
  Shoulder:  'Shoulder',
  UpperLeg:  'UpperLeg',
  LowerLeg:  'LowerLeg',
  Torso:     'Torso',
  Neck:      'Neck',
  Head:      'Head',
  Hips:      'Hips',
  Abdomen:   'Abdomen',
  Body:      'Body',
};

/** Limb-like bone labels that exist as .L and .R versions. */
const LIMB_LABELS = new Set<BoneLabel>(['UpperArm', 'LowerArm', 'Shoulder', 'UpperLeg', 'LowerLeg']);

const SIDES = ['.L', '.R'] as const;

const toBoneName = (label: BoneLabel, side: string): string => BONE_NAME_MAP[label] + side;

const eulerEquals = (a: THREE.Euler, b: THREE.Euler, eps = 0.002): boolean =>
  Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps && Math.abs(a.z - b.z) < eps;

// ── the class ────────────────────────────────────────────────────────────────

export class ProceduralPose {
  /**
   * Bone cache keyed by resolved GLTF name: "UpperArm.L", "UpperArm.R", "Torso", etc.
   * Limb bones get two entries; axial bones get one.
   */
  private boneObj = new Map<string, THREE.Bone>();

  /** Per-bone spring state, keyed by resolved GLTF bone name. */
  private springs = new Map<string, BoneSpringState>();

  /** Currently active poses, keyed by actionPrefix for dedup. */
  private active = new Map<string, ActivePose>();

  /** Registered pose configs (actionPrefix → config). */
  private configs = new Map<string, ActionPoseConfig>();

  /** Accumulated wall-clock seconds (for hold-duration auto-release). */
  private wallTime = 0;

  constructor(custom?: ActionPoseConfig[]) {
    const all = [...DEFAULT_POSES, ...(custom ?? [])];
    for (const c of all) this.configs.set(c.actionPrefix, c);
  }

  // ── lifecycle ────────────────────────────────────────────────────────────

  /** Traverse the loaded model and cache bone references.  Call once after GLB load. */
  init(model: THREE.Object3D): void {
    this.boneObj.clear();

    // Build a lookup: bone name → THREE.Bone
    const nameToBone = new Map<string, THREE.Bone>();
    model.traverse((obj) => {
      if (obj instanceof THREE.Bone && !nameToBone.has(obj.name)) {
        nameToBone.set(obj.name, obj);
      }
    });

    for (const [label, baseName] of Object.entries(BONE_NAME_MAP) as [BoneLabel, string][]) {
      if (LIMB_LABELS.has(label)) {
        for (const side of SIDES) {
          const full = baseName + side;
          const b = nameToBone.get(full);
          if (b) this.boneObj.set(full, b);
          else console.warn(`[ProceduralPose] bone not found: "${full}"`);
        }
      } else {
        const b = nameToBone.get(baseName);
        if (b) this.boneObj.set(baseName, b);
        else console.warn(`[ProceduralPose] bone not found: "${baseName}"`);
      }
    }

    console.debug(`[ProceduralPose] cached ${this.boneObj.size} bones.`);
  }

  // ── trigger / release ────────────────────────────────────────────────────

  /** Fire a combat pose by action name (e.g. "punch_right", "stab", "block"). */
  trigger(actionName: string): void {
    const config = this.findConfig(actionName);
    if (!config) return;

    const side = config.sided ? (sideFromName(actionName) ?? 'right') : null;

    // Remove any existing pose with the same prefix so rapid re-triggers reset.
    const existing = this.active.get(config.actionPrefix);
    if (existing) this.removePose(existing);

    // Create spring entries for every (boneLabel × side) pair.
    const springKeys: Set<string> = new Set();

    for (const bt of config.bones) {
      const names = this.resolveBoneNames(bt.bone, side, config.sided);
      for (const boneName of names) {
        const obj = this.boneObj.get(boneName);
        if (!obj) continue;

        // If this bone is already driven by another pose, evict it.
        this.evictBone(boneName);

        this.springs.set(boneName, {
          boneObj: obj,
          current: obj.rotation.clone(),
          neutral: obj.rotation.clone(),
          target: new THREE.Euler(...bt.rotation),
          springSpeed: config.springSpeed,
          releaseSpeed: config.releaseSpeed,
          releasing: config.holdDuration <= 0,
          settled: false,
        });
        springKeys.add(boneName);
      }
    }

    this.active.set(config.actionPrefix, {
      config,
      springKeys,
      startTime: this.wallTime,
      releasing: config.holdDuration <= 0,
    });
  }

  /** Manually release a specific action pose by its action prefix. */
  release(prefix: string): void {
    const pose = this.active.get(prefix);
    if (!pose) return;
    this.markReleasing(pose);
  }

  /** Release ALL active poses immediately. */
  releaseAll(): void {
    for (const [, pose] of this.active) this.markReleasing(pose);
  }

  /** Whether any pose is currently active. */
  get isActive(): boolean {
    return this.active.size > 0;
  }

  // ── per-frame update (call AFTER mixer.update(dt)) ───────────────────────

  update(dt: number): void {
    if (dt <= 0) return;

    // Clamp dt to avoid huge jumps after tab-switch / lag spike.
    const safeDt = Math.min(dt, 0.2);
    this.wallTime += safeDt;

    // Auto-release timed poses.
    for (const [, pose] of this.active) {
      if (!pose.releasing && pose.config.holdDuration > 0) {
        if (this.wallTime - pose.startTime >= pose.config.holdDuration) {
          this.markReleasing(pose);
        }
      }
    }

    // 1) Refresh neutral from current mixer state for every active bone.
    //    This must happen BEFORE we spring, so that returning to neutral
    //    tracks whatever the base animation is doing.
    for (const [, state] of this.springs) {
      state.neutral.copy(state.boneObj.rotation);
    }

    // 2) Spring each bone.
    for (const [, state] of this.springs) {
      const k = state.releasing ? state.releaseSpeed : state.springSpeed;
      const alpha = 1 - Math.exp(-k * safeDt);

      const goal = state.releasing ? state.neutral : state.target;
      state.current.x += (goal.x - state.current.x) * alpha;
      state.current.y += (goal.y - state.current.y) * alpha;
      state.current.z += (goal.z - state.current.z) * alpha;

      // Apply.
      state.boneObj.rotation.copy(state.current);

      // Mark settled when releasing and close enough to neutral.
      if (state.releasing && eulerEquals(state.current, state.neutral)) {
        state.settled = true;
      }
    }

    // 3) Clean up settled springs.
    for (const [key, state] of this.springs) {
      if (state.settled) this.springs.delete(key);
    }

    // 4) Remove fully-settled poses.
    for (const [key, pose] of this.active) {
      if (!pose.releasing) continue;
      const stillActive = [...pose.springKeys].some(k => this.springs.has(k));
      if (!stillActive) this.active.delete(key);
    }
  }

  dispose(): void {
    this.springs.clear();
    this.active.clear();
    this.boneObj.clear();
  }

  // ── internal ─────────────────────────────────────────────────────────────

  private findConfig(actionName: string): ActionPoseConfig | undefined {
    if (this.configs.has(actionName)) return this.configs.get(actionName);
    for (const [prefix, cfg] of this.configs) {
      if (actionName.startsWith(prefix)) return cfg;
    }
    return undefined;
  }

  /** Expand a BoneLabel + side into concrete GLTF bone name(s). */
  private resolveBoneNames(
    label: BoneLabel,
    side: 'left' | 'right' | null,
    isSided: boolean
  ): string[] {
    if (LIMB_LABELS.has(label)) {
      if (isSided && side) {
        // Apply only to the matching side.
        return [toBoneName(label, side === 'left' ? '.L' : '.R')];
      } else {
        // Un-sided config: apply to BOTH sides (e.g. block raises both arms).
        return [toBoneName(label, '.L'), toBoneName(label, '.R')];
      }
    }
    // Axial bone — one instance.
    return [BONE_NAME_MAP[label]];
  }

  /** Flip a bone to releasing mode. */
  private markReleasing(pose: ActivePose): void {
    pose.releasing = true;
    for (const key of pose.springKeys) {
      const s = this.springs.get(key);
      if (s) {
        s.releasing = true;
        s.springSpeed = pose.config.releaseSpeed;
      }
    }
  }

  /** Remove a pose and its springs immediately (for re-trigger). */
  private removePose(pose: ActivePose): void {
    for (const key of pose.springKeys) this.springs.delete(key);
    this.active.delete(pose.config.actionPrefix);
  }

  /** If a bone is already driven by an existing spring, remove it first. */
  private evictBone(boneName: string): void {
    const old = this.springs.get(boneName);
    if (!old) return;
    // Find which pose owns it and drop the reference.
    for (const [, pose] of this.active) {
      pose.springKeys.delete(boneName);
    }
    this.springs.delete(boneName);
  }
}
