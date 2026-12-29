// Headless smoke test: drive synthetic pose frames through the real core pipeline
// (HumanRuntime → MotionAnalyzer → recognizers) and print the GameEvents produced.
// Bundled with esbuild and run under node — no DOM, no camera.
import { HumanRuntime } from '../src/core/runtime/HumanRuntime';
import type { PoseSample } from '../src/core/runtime/HumanRuntime';
import { MotionAnalyzer } from '../src/core/motion/MotionAnalyzer';
import { Arbiter } from '../src/core/interaction/Arbiter';
import { JumpRecognizer } from '../src/core/interaction/JumpRecognizer';
import { PunchRecognizer } from '../src/core/interaction/PunchRecognizer';
import { LocomotionRecognizer } from '../src/core/interaction/LocomotionRecognizer';
import { WaveRecognizer } from '../src/core/interaction/WaveRecognizer';
import { SquatRecognizer } from '../src/core/interaction/SquatRecognizer';
import { UppercutRecognizer } from '../src/core/interaction/UppercutRecognizer';
import { HookRecognizer } from '../src/core/interaction/HookRecognizer';
import { DodgeRecognizer } from '../src/core/interaction/DodgeRecognizer';
import { BlockRecognizer } from '../src/core/interaction/BlockRecognizer';
import { TurnRecognizer } from '../src/core/interaction/TurnRecognizer';
import { SlashRecognizer } from '../src/core/interaction/SlashRecognizer';
import { StabRecognizer } from '../src/core/interaction/StabRecognizer';
import { KickRecognizer } from '../src/core/interaction/KickRecognizer';
import { JOINT_NAMES, type JointName, type Vec3 } from '../src/core/types';

// Neutral standing pose in image coords (y-down, 0..1), hands up in a boxing guard.
function neutral(): Record<JointName, Vec3> {
  const p: Partial<Record<JointName, Vec3>> = {
    nose: v(0.5, 0.14, 0),
    left_eye: v(0.47, 0.12, 0), right_eye: v(0.53, 0.12, 0),
    left_ear: v(0.45, 0.13, 0), right_ear: v(0.55, 0.13, 0),
    left_shoulder: v(0.42, 0.30, 0), right_shoulder: v(0.58, 0.30, 0),
    left_elbow: v(0.40, 0.40, 0), right_elbow: v(0.60, 0.40, 0),
    left_wrist: v(0.44, 0.40, 0), right_wrist: v(0.56, 0.40, 0),
    left_hip: v(0.45, 0.55, 0), right_hip: v(0.55, 0.55, 0),
    left_knee: v(0.45, 0.72, 0), right_knee: v(0.55, 0.72, 0),
    left_ankle: v(0.45, 0.90, 0), right_ankle: v(0.55, 0.90, 0),
    left_heel: v(0.45, 0.92, 0), right_heel: v(0.55, 0.92, 0),
    left_foot: v(0.44, 0.93, 0), right_foot: v(0.56, 0.93, 0)
  };
  return p as Record<JointName, Vec3>;
}
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

function sample(pose: Record<JointName, Vec3>, t: number, frame: number): PoseSample {
  const joints = {} as PoseSample['joints'];
  for (const n of JOINT_NAMES) joints[n] = { raw: pose[n], confidence: 0.95 };
  return { source: 'synthetic', timestamp: t, frame, joints };
}

const runtime = new HumanRuntime();
const motion = new MotionAnalyzer();
const arbiter = new Arbiter({ minConfidence: 0.1 })
  .add(new LocomotionRecognizer())
  .add(new JumpRecognizer())
  .add(new PunchRecognizer('left'))
  .add(new PunchRecognizer('right'))
  .add(new UppercutRecognizer('left'))
  .add(new UppercutRecognizer('right'))
  .add(new HookRecognizer('left'))
  .add(new HookRecognizer('right'))
  .add(new WaveRecognizer())
  .add(new SquatRecognizer())
  .add(new DodgeRecognizer())
  .add(new BlockRecognizer())
  .add(new TurnRecognizer())
  .add(new SlashRecognizer('left'))
  .add(new SlashRecognizer('right'))
  .add(new StabRecognizer())
  .add(new KickRecognizer('left'))
  .add(new KickRecognizer('right'));

const fired: string[] = [];
let t = 0;
let frame = 0;
const DT = 33; // ~30fps
function feed(pose: Record<JointName, Vec3>) {
  t += DT;
  const human = runtime.update(sample(pose, t, frame++));
  const m = motion.analyze(human);
  for (const e of arbiter.step(human, m)) fired.push(`${e.name}@${(t / 1000).toFixed(2)}s (${(e.confidence * 100) | 0}%)`);
}

// 1) Settle standing for ~1s (establishes baseline, should emit locomotion:idle).
for (let i = 0; i < 30; i++) feed(neutral());

// 2) Jump: hips + whole body rise ~0.12 over 3 frames, then land.
for (let i = 0; i < 3; i++) {
  const p = neutral();
  for (const n of JOINT_NAMES) p[n] = v(p[n].x, p[n].y - 0.05 * (i + 1), p[n].z);
  feed(p);
}
for (let i = 0; i < 6; i++) feed(neutral());

// 3) Right punch: wrist shoots forward (toward camera, z→-0.6) at chest height, 2 frames, then retract.
for (let i = 0; i < 2; i++) {
  const p = neutral();
  p.right_wrist = v(0.62, 0.32, -0.3 * (i + 1));
  p.right_elbow = v(0.60, 0.34, -0.15 * (i + 1));
  feed(p);
}
for (let i = 0; i < 8; i++) feed(neutral());

// 4) Running: alternate knees/ankles up-down fast for ~1s.
for (let i = 0; i < 30; i++) {
  const p = neutral();
  const ph = Math.sin(i * 1.2);
  p.left_knee = v(0.45, 0.72 - 0.06 * Math.max(0, ph), 0);
  p.left_ankle = v(0.45, 0.90 - 0.10 * Math.max(0, ph), 0);
  p.right_knee = v(0.55, 0.72 - 0.06 * Math.max(0, -ph), 0);
  p.right_ankle = v(0.55, 0.90 - 0.10 * Math.max(0, -ph), 0);
  feed(p);
}

// 5) Squat: hips/knees drop for a bit.
for (let i = 0; i < 8; i++) {
  const p = neutral();
  const d = 0.10;
  p.left_hip = v(0.45, 0.55 + d, 0); p.right_hip = v(0.55, 0.55 + d, 0);
  p.nose = v(0.5, 0.14 + d, 0);
  p.left_shoulder = v(0.42, 0.30 + d, 0); p.right_shoulder = v(0.58, 0.30 + d, 0);
  feed(p);
}
for (let i = 0; i < 10; i++) feed(neutral());

// 6) Hook (left): wrist sweeps laterally fast at chest height.
for (let i = 0; i < 3; i++) {
  const p = neutral();
  p.left_wrist = v(0.44 + 0.12 * (i + 1), 0.32, 0);
  p.left_elbow = v(0.42 + 0.06 * (i + 1), 0.36, 0);
  feed(p);
}
for (let i = 0; i < 10; i++) feed(neutral());

// 7) Uppercut (right): wrist rises fast from waist to above shoulder.
for (let i = 0; i < 3; i++) {
  const p = neutral();
  p.right_wrist = v(0.56, 0.40 - 0.12 * (i + 1), 0);
  p.right_elbow = v(0.58, 0.38 - 0.08 * (i + 1), 0);
  feed(p);
}
for (let i = 0; i < 10; i++) feed(neutral());

// 8) Dodge (lateral slip): nose shifts sideways rapidly.
for (let i = 0; i < 3; i++) {
  const p = neutral();
  const shift = 0.06 * (i + 1);
  p.nose = v(0.5 + shift, 0.14, 0);
  p.left_shoulder = v(0.42 + shift, 0.30, 0);
  p.right_shoulder = v(0.58 + shift, 0.30, 0);
  feed(p);
}
for (let i = 0; i < 10; i++) feed(neutral());

// 9) Block (guard): both hands raised near face, holding still.
for (let i = 0; i < 10; i++) {
  const p = neutral();
  p.left_wrist = v(0.47, 0.22, 0);
  p.right_wrist = v(0.53, 0.22, 0);
  p.left_elbow = v(0.44, 0.30, 0);
  p.right_elbow = v(0.56, 0.30, 0);
  feed(p);
}
for (let i = 0; i < 10; i++) feed(neutral());

// 10) Turn (right): left shoulder comes forward in Z.
for (let i = 0; i < 8; i++) {
  const p = neutral();
  p.left_shoulder = v(0.42, 0.30, -0.20);
  p.right_shoulder = v(0.58, 0.30, 0.10);
  feed(p);
}
for (let i = 0; i < 10; i++) feed(neutral());

// 11) Kick (right): right knee/ankle shoot upward fast.
for (let i = 0; i < 3; i++) {
  const p = neutral();
  p.right_knee = v(0.55, 0.72 - 0.15 * (i + 1), 0);
  p.right_ankle = v(0.55, 0.90 - 0.25 * (i + 1), 0);
  feed(p);
}
for (let i = 0; i < 10; i++) feed(neutral());

console.log('EVENTS FIRED:');
for (const f of fired) console.log('  •', f);
console.log(`TOTAL: ${fired.length}`);

// Named SDK subscribers must see one event when name and type are identical.
import { EventBus } from '../src/core/event/EventBus';
import type { GameEvent } from '../src/core/types';
const deliveryBus = new EventBus();
const delivered = { jump: 0, once: 0, wild: 0, attack: 0, left: 0 };
const unjump = deliveryBus.on('jump', () => delivered.jump++);
deliveryBus.once('jump', () => delivered.once++);
deliveryBus.on('*', () => delivered.wild++);
deliveryBus.on('attack', () => delivered.attack++);
deliveryBus.on('punch_left', () => delivered.left++);
const deliveryEvent: GameEvent = {type:'jump',name:'jump',timestamp:0,humanId:'test',confidence:1,payload:{}};
deliveryBus.emit(deliveryEvent);
if (delivered.jump !== 1 || delivered.once !== 1 || delivered.wild !== 1)
  throw new Error('Duplicate SDK jump delivery');
unjump();
deliveryBus.emit(deliveryEvent);
deliveryBus.emit({...deliveryEvent,type:'attack',name:'punch_left'});
if (JSON.stringify(delivered) !== JSON.stringify({jump:1,once:1,wild:3,attack:1,left:1}))
  throw new Error('Distinct subscription keys or unsubscribe broken');
console.log('SDK EventBus single delivery, distinct keys and unsubscribe passed');
