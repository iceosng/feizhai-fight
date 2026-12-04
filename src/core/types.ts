// ─────────────────────────────────────────────────────────────────────────────
// GIE Core — Standard Contracts (Project-Bible Part 4/5/7)
//
// This file is the SINGLE SOURCE OF TRUTH for the data that flows through the
// engine. It has ZERO external dependencies. Runtime / Motion / Interaction /
// Event all speak only these types. No `three`, no `@mediapipe` here — ever.
// ─────────────────────────────────────────────────────────────────────────────

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * GIE canonical joint set. Any Pose Provider (MediaPipe 33 / MoveNet 17 /
 * OpenPose 25) is mapped onto THESE names inside its adapter, so everything
 * above the adapter sees one skeleton vocabulary.
 */
export const JOINT_NAMES = [
  'nose',
  'left_eye', 'right_eye',
  'left_ear', 'right_ear',
  'left_shoulder', 'right_shoulder',
  'left_elbow', 'right_elbow',
  'left_wrist', 'right_wrist',
  'left_hip', 'right_hip',
  'left_knee', 'right_knee',
  'left_ankle', 'right_ankle',
  'left_heel', 'right_heel',
  'left_foot', 'right_foot'
] as const;

export type JointName = (typeof JOINT_NAMES)[number];

export interface Joint {
  name: JointName;
  /** Body-normalized frame: origin = hip center, +Y up, unit ≈ torso length. Scale-invariant. */
  position: Vec3;
  /** Raw normalized image coords (x,y ∈ 0..1, y-down) — for drawing the overlay only. */
  raw: Vec3;
  /** 0..1 detection confidence from the Pose Provider. */
  confidence: number;
  /** Body-frame velocity (units/sec), filled by the Human Runtime via frame differencing. */
  velocity: Vec3;
}

export type JointMap = Record<JointName, Joint>;

export interface Skeleton {
  joints: JointMap;
  space: 'body-normalized';
  /** Capture time in milliseconds. */
  timestamp: number;
  frame: number;
}

export type HumanStateName =
  | 'idle'
  | 'standing'
  | 'walking'
  | 'running'
  | 'jumping'
  | 'squatting';

export interface HumanState {
  name: HumanStateName;
  /** Timestamp (ms) the human entered this state. */
  since: number;
}

/**
 * The Human — GIE's one true model of a person (Bible Part 4).
 * The Runtime maintains exactly this and nothing else.
 */
export interface Human {
  id: string;
  skeleton: Skeleton;
  /** Hip-center-ish center of mass in the body-normalized frame. */
  centerOfMass: Vec3;
  state: HumanState;
  metadata: {
    source: string;
    space: string;
    /** Mean joint confidence this frame. */
    confidence: number;
  };
}

// ── Motion (Bible Part 5) ────────────────────────────────────────────────────

export interface Motion {
  /** Center-of-mass velocity (units/sec). */
  velocity: Vec3;
  speed: number;
  acceleration: Vec3;
  /** Vertical COM velocity — positive = rising. Key for jump detection. */
  comVelocityY: number;
  /** COM height relative to the recent standing baseline (0 ≈ standing). */
  comHeightDelta: number;
  /** Wrist speeds in body units/sec. */
  handSpeed: { left: number; right: number };
  /** Wrist extension away from its shoulder (arm reach). */
  handReach: { left: number; right: number };
  /** Wrist height relative to shoulder (>0 = raised). */
  handRaise: { left: number; right: number };
  /** Alternating-leg activity level — drives walk/run classification. */
  legActivity: number;
  /** Balance indicator (0 = centered over feet, higher = tilted). */
  balance: number;
}

// ── Interaction / Event (Bible Part 6/7) ─────────────────────────────────────

export type EventType = 'jump' | 'attack' | 'grab' | 'skill' | 'gesture' | 'locomotion';

export interface RecognitionResult {
  type: EventType;
  name: string;
  confidence: number;
  payload?: Record<string, unknown>;
}

/** Unified recognizer interface — Rule / ML / AI all implement this (Bible Part 6). */
export interface Recognizer {
  readonly name: string;
  recognize(human: Human, motion: Motion): RecognitionResult | null;
  reset?(): void;
}

/** The one contract engines consume (Bible Part 7). */
export interface GameEvent {
  type: EventType;
  name: string;
  humanId: string;
  confidence: number;
  payload: Record<string, unknown>;
  timestamp: number;
  duration?: number;
}

export type GameEventHandler = (event: GameEvent) => void;
