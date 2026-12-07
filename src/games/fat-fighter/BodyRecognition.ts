import { Arbiter } from '../../core/interaction/Arbiter';
import { BlockRecognizer } from '../../core/interaction/BlockRecognizer';
import { PunchRecognizer } from '../../core/interaction/PunchRecognizer';
import { StabRecognizer } from '../../core/interaction/StabRecognizer';
import { UppercutRecognizer } from '../../core/interaction/UppercutRecognizer';
import { MotionAnalyzer } from '../../core/motion/MotionAnalyzer';
import { HumanRuntime, type PoseSample } from '../../core/runtime/HumanRuntime';
import type { GameEvent, JointName } from '../../core/types';

import { BodyEvasion, BodySweeps, bodyFacingAway } from './BodyGestures';
import { BodyLegs, bodyPointVisible as visible } from './BodyLegs';

const TORSO: JointName[] = ['left_shoulder', 'right_shoulder', 'left_hip', 'right_hip'];
const SIDES = ['left', 'right'] as const;
const WARMUP_MS = 90;
const MAX_CAPTURE_GAP_MS = 180;
const PAUSE_GAP_MS = 330;

export interface BodyFrame {
  visible: boolean;
  ready: boolean;
  guard: boolean;
  legs: 'feet' | 'stand' | 'ready';
  events: GameEvent[];
}

/** Fighter-only observation gate; GIE's public SDK and other demos remain unchanged. */
export class BodyRecognition {
  private runtime = new HumanRuntime('human-0');
  private motion = new MotionAnalyzer();
  private legs = new BodyLegs();
  private block = new BlockRecognizer();
  private dodge = new BodyEvasion();
  private sweeps = { left:new BodySweeps('left'), right:new BodySweeps('right') };
  private noseSince = -Infinity;
  private noseFrames = 0;
  private arbiter = new Arbiter();
  private since = -Infinity;
  private lastGood = -Infinity;
  private frames = 0;
  private announced = false;
  private pushLatched = false;
  private wristSince = { left: -Infinity, right: -Infinity };
  private wristFrames = { left: 0, right: 0 };
  private nextArmAt = { left: -Infinity, right: -Infinity };
  private armRules = {
    left: [new PunchRecognizer('left'), new UppercutRecognizer('left')],
    right: [new PunchRecognizer('right'), new UppercutRecognizer('right')]
  };

  constructor() {
    for (const rule of [
      ...this.armRules.left, ...this.armRules.right, this.block, new StabRecognizer()
    ]) this.arbiter.add(rule);
  }

  update(sample: PoseSample | null, now: number): BodyFrame {
    if (now - this.lastGood >= PAUSE_GAP_MS) this.announced = false;
    if (!sample || !TORSO.every(name => visible(sample.joints[name], 0.36)) || bodyFacingAway(sample.joints)) {
      this.resetObservation();
      return { visible: false, ready: this.announced, guard: false, legs: 'feet', events: [] };
    }

    if (now - this.lastGood >= MAX_CAPTURE_GAP_MS) this.resetObservation();
    if (!this.frames) this.since = now;
    this.frames++;
    this.lastGood = now;
    const legs = this.legs.update(sample, now);
    const human = this.runtime.update(sample);
    const motion = this.motion.analyze(human);
    this.runtime.classifyState(human, motion);
    for (const side of SIDES) {
      if (visible(sample.joints[`${side}_wrist`], 0.43)) {
        if (!this.wristFrames[side]) this.wristSince[side] = now;
        this.wristFrames[side]++;
      } else this.wristFrames[side] = 0;
    }

    if (visible(sample.joints.nose, 0.42)) {
      if (!this.noseFrames) this.noseSince = now;
      this.noseFrames++;
    } else this.noseFrames = 0;

    // Build clean baselines first, without consuming gesture triggers.
    if (this.frames < 4 || now - this.since < WARMUP_MS) {
      this.dodge.update(sample.joints,now,false);
      return { visible: true, ready: this.announced, guard: false, legs: legs.status, events: [] };
    }

    this.announced = true;
    const wristReady = (side: typeof SIDES[number]) =>
      this.wristFrames[side] >= 4 && now - this.wristSince[side] >= WARMUP_MS;
    const bothWrists = SIDES.every(wristReady);
    const noseReady = this.noseFrames >= 4 && now - this.noseSince >= WARMUP_MS;
    const dodge = noseReady && !legs.active ? this.dodge.update(sample.joints,now,true) : undefined;
    const sweeps = {
      left:this.sweeps.left.update(sample.joints,now,wristReady('left') && !legs.active),
      right:this.sweeps.right.update(sample.joints,now,wristReady('right') && !legs.active)
    };
    const { left_wrist, right_wrist } = human.skeleton.joints;
    const bothRising = bothWrists && left_wrist.velocity.y > 1.3 && right_wrist.velocity.y > 1.3
      && Math.abs(left_wrist.position.x - right_wrist.position.x) < 0.6
      && Math.abs(left_wrist.velocity.y - right_wrist.velocity.y) < 1.6;
    const scale=Math.max(.075,((sample.joints.left_hip.raw.y+sample.joints.right_hip.raw.y)
      -(sample.joints.left_shoulder.raw.y+sample.joints.right_shoulder.raw.y))*.5);
    if (this.pushLatched && bothWrists && SIDES.every(side=>{
      const wrist=sample.joints[`${side}_wrist`].raw, shoulder=sample.joints[`${side}_shoulder`].raw;
      return wrist.z-shoulder.z>-.10*scale;
    })) this.pushLatched=false;
    const events = this.arbiter.step(human, motion).filter(event => {
      if (event.type==='attack' && this.pushLatched) return false;
      if (event.name === 'block') return bothWrists;
      // The game's two-hand push needs forward motion, not merely two fast hands.
      if (event.name === 'stab') return bothWrists && !bothRising && !legs.active
        && left_wrist.velocity.z < -1.1 && right_wrist.velocity.z < -1.1;
      const side = event.payload.side;
      if (event.type !== 'attack' || (side !== 'left' && side !== 'right')) return true;
      if (event.name.startsWith('punch_')) {
        const wrist=sample.joints[`${side}_wrist`].raw, shoulder=sample.joints[`${side}_shoulder`].raw;
        // Reach alone can increase while raising/lowering the arm. A jab is forward.
        if (wrist.z-shoulder.z>-.13*scale || human.skeleton.joints[`${side}_wrist`].velocity.z>-.64) return false;
      }
      return wristReady(side) && !bothRising && !legs.active && !sweeps[side].reserve;
    });

    for (const side of SIDES) {
      if (!wristReady(side) || bothRising || legs.active) {
        this.sweeps[side].reset();
        for (const rule of this.armRules[side]) rule.reset();
      } else if (!this.pushLatched && sweeps[side].event) events.push(sweeps[side].event);
    }
    if (!bothWrists) this.block.reset();
    if (!noseReady || legs.active) this.dodge.reset();
    if (dodge) events.push(dodge);

    // One rising forearm can satisfy both an outward punch and an uppercut.
    // Prefer the specific gesture for that limb; simultaneous different limbs stay valid.
    const isArm = (event: GameEvent) => event.type === 'attack';
    const armPriority = (event: GameEvent) => event.name.startsWith('uppercut_') ? 3
      : event.name.startsWith('hook_') ? 2 : event.name.startsWith('slash_') ? 1 : 0;
    const arms = events.filter(isArm).sort((a, b) => armPriority(b) - armPriority(a) || b.confidence - a.confidence);
    const accepted = new Set<GameEvent>();
    const push = arms.find(event => event.name === 'stab');
    if (push && SIDES.every(side => now >= this.nextArmAt[side])) {
      // A bilateral action consumes both arm slots, including any overlapping jabs
      // that may only surface in the next video frame.
      accepted.add(push);
      this.pushLatched = true;
      for (const side of SIDES) this.nextArmAt[side] = now + 205;
    } else {
      for (const event of arms) {
        if (event.name === 'stab') continue;
        const side = event.payload.side;
        if (side === 'left' || side === 'right') {
          if (now < this.nextArmAt[side]) continue;
          this.nextArmAt[side] = now + 205;
        }
        accepted.add(event);
      }
    }
    return {
      visible: true, ready: true, legs: legs.status, guard: !legs.active && bothWrists && this.block.isHolding(),
      events: (legs.event ? [legs.event, ...events] : events).flatMap(event => {
        if (event !== legs.event && isArm(event) && !accepted.has(event)) return [];
        return [event];
      })
    };
  }

  private resetObservation(): void {
    if (!this.frames) return;
    this.frames = 0;
    this.pushLatched = false;
    this.noseFrames = 0;
    this.legs.reset();
    this.runtime.reset();
    this.motion.reset();
    this.arbiter.reset();
    this.dodge.reset();
    for (const side of SIDES)this.sweeps[side].reset();
    this.wristFrames = { left: 0, right: 0 };
  }
}
