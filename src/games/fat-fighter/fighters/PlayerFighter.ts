import * as THREE from 'three';
import type { PoseSample } from '../../../core/runtime/HumanRuntime';
import { LiveBody } from './LiveBody';
import type { GameEvent } from '../../../core/types';
import { createBoxer } from '../characters/BoxerModel';
import { type Look } from '../Campaign';
import { heroAppearance } from '../HeroGrowth';
import { specialMove } from '../attackMoves';
import { ease, gelRebound, recoilMotion, playerStrikeMotion } from './fighterMotion';

type StrikeKind = 'jab' | 'hook' | 'slash' | 'belly' | 'uppercut' | 'kick' | 'knee' | 'clap' | 'spread' | 'circle';
interface Strike {
  event: GameEvent;
  kind: StrikeKind;
  side: number;
  time: number;
  contact: number;
  duration: number;
}

interface SeatFinish {
  time: number;
  origin: THREE.Vector3;
  facing: number;
  target: () => THREE.Vector3;
  onImpact: (point: THREE.Vector3) => void;
  done: ((played: boolean) => void) | null;
}

const SEAT_IMPACT = 0.82;
const SEAT_END = 1.78;

export class PlayerFighter {
  private rig = createBoxer('player');
  readonly model = this.rig.root;
  private readonly spawnX = -1.65;
  private groundX = this.spawnX;
  private walking: -1 | 0 | 1 = 0;
  private bodyWalking: -1 | 0 | 1 = 0;
  private stepPhase = 0;
  private stepBlend = 0;
  private readonly facing = 0.78;
  private time = 0;
  private strike: Strike | null = null;
  private queued: GameEvent | null = null;
  private lastSide = 1;
  private dodgeTime = Infinity;
  private dodgeDirection: 'left' | 'right' | 'down' | 'up' = 'left';
  private hurtTime = Infinity;
  private contactTime = Infinity;
  private guardPulse = 0;
  private guardBlend = 0;
  private preparation = 0;
  private preparationBlend = 0;
  private downTime = 0;
  private winTime = 0;
  private guard = false;
  private fallen = false;
  private victory = false;
  private seat: SeatFinish | null = null;
  private portrait = false;
  private readonly live = new LiveBody();
  liveWeight = 0;
  observeBody(sample: PoseSample | null, aspect?: number, legs?: boolean): void {
    this.live.observe(sample, aspect, legs);
  }
  clearBody(): void { this.live.clear(); this.liveWeight = 0; }

  private growth = 0;
  private look: Look = 'original';
  private styleTarget = heroAppearance(0, 'original');
  private visual = { ...this.styleTarget };

  setLook(look: Look): void { this.setGrowth(this.growth, look); }

  setGrowth(level: number, look = this.look, immediate = false): void {
    this.growth = level;
    this.look = look;
    this.styleTarget = heroAppearance(level, look);
    this.rig.setOutfit(this.styleTarget.outfit);
    this.rig.setGrowthDetails?.(this.styleTarget.t * 13, look);
    if (immediate) this.visual = { ...this.styleTarget };
  }

  setPortrait(active: boolean): void {
    this.reset();
    this.portrait = active;
  }

  init(scene: THREE.Scene): void {
    this.reset();
    scene.add(this.model);
  }

  update(dt: number, follow = false): { event: GameEvent; point: THREE.Vector3; beforeFrameEnd: number } | null {
    this.time += dt;
    const v = this.visual;
    const blend = 1 - Math.exp(-5.4 * dt);
    for (const key of ['silhouette', 'posture', 'depth', 'face', 'slouch'] as const) {
      v[key] = THREE.MathUtils.lerp(v[key], this.styleTarget[key], blend);
    }
    if (this.portrait) {
      this.model.position.set(0, 0, 0.15);
      this.model.rotation.set(0, Math.sin(this.time * 0.9) * 0.14, 0);
      this.rig.expression(this.time, 0);
      this.rig.body.scale.set(v.silhouette, v.posture, v.depth);
      this.rig.head.scale.x *= v.face;
      this.rig.head.rotation.set(0, 0, 0);
      this.rig.deform(0, 0);
      for (const [index, glove] of this.rig.gloves.entries()) {
        const side = index === 0 ? -1 : 1;
        glove.position.set(side * 0.61, 0.89 + Math.sin(this.time * 2.3) * 0.02, 0.23);
        glove.rotation.set(0, 0, -side * 0.16);
      }
      this.rig.connectArms();
      return null;
    }
    if (this.seat) {
      this.updateSeatFinish(this.seat, dt);
      return null;
    }
    this.dodgeTime += dt;
    this.hurtTime += dt;
    this.contactTime += dt;
    this.guardPulse = Math.max(0, this.guardPulse - dt);
    if (this.fallen) this.downTime += dt;
    if (this.victory) this.winTime += dt;
    const strike = this.strike;
    const before = strike?.time ?? 0;
    if (strike) strike.time = Math.min(strike.duration, strike.time + dt);
    const reachedContact = strike !== null && before < strike.contact && strike.time >= strike.contact;
    if (reachedContact) this.contactTime = 0;
    // Camera attacks still retain their timing/KO/interrupt rules. They don't
    // launch a second animated punch underneath the user's real hand motion.
    const sourcePose = follow && strike?.event.payload.input === 'body' ? null : strike;
    const uppercut = sourcePose?.kind === 'uppercut';
    const jab = sourcePose?.kind === 'jab';
    // Sample the impact pose at contact even when one slow frame skips through it.
    const poseTime = reachedContact && sourcePose ? sourcePose.contact : (sourcePose?.time ?? 0);
    const { windup, reach } = sourcePose
      ? playerStrikeMotion(poseTime, sourcePose.contact, sourcePose.duration, uppercut ? 'uppercut' : jab ? 'jab' : 'other')
      : { windup: 0, reach: 0 };
    const direction = sourcePose?.side === 0 ? -1 : 1;
    const slip = recoilMotion(this.dodgeTime, 0.35);
    const lateralSlip = this.dodgeDirection === 'right' ? slip : this.dodgeDirection === 'left' ? -slip : 0;
    const duck = this.dodgeDirection === 'down' ? slip : 0;
    const hopProgress = this.dodgeDirection === 'up' ? Math.min(1, this.dodgeTime / 0.33) : 0;
    const hop = Math.sin(hopProgress * Math.PI);
    const hurt = recoilMotion(this.hurtTime, 0.33);
    const ko = ease(0, 0.50, this.downTime);
    const bounce = Math.sin(this.time * 6.1);
    const celebrate = ease(0.12, 0.34, this.winTime);
    const joy = Math.abs(Math.sin(this.time * 8)) * celebrate;
    const clap = sourcePose?.kind === 'clap';
    const spread = sourcePose?.kind === 'spread';
    const circle = sourcePose?.kind === 'circle';
    const low = sourcePose?.kind === 'belly' || clap;
    const spin = circle ? direction * Math.PI * 2 * ease(0, sourcePose.contact, poseTime) : 0;
    const bodyGel = windup * 0.60 + slip * 0.51 + gelRebound(this.hurtTime) * 0.95
      + gelRebound(this.contactTime) * 0.46 + bounce * 0.11 + (low ? reach * 0.45 : 0);
    const headGel = gelRebound(this.hurtTime - 0.028) * 0.70 + gelRebound(this.contactTime - 0.027) * 0.36;
    const heightScale = 1 - bodyGel * 0.14 + reach * (uppercut ? 0.065 : 0.025) - duck * 0.10;
    const widthScale = 1 / Math.sqrt(heightScale);
    const kick = sourcePose?.kind === 'kick';
    const knee = sourcePose?.kind === 'knee';
    const legStrike = kick || knee;
    this.guardBlend = THREE.MathUtils.lerp(this.guardBlend, Number(this.guard || this.guardPulse > 0), 1 - Math.exp(-24 * dt));
    const block = this.guardBlend * (1 - ko) * (1 - celebrate);
    const offHand = Math.max(windup * 0.65, reach * 0.85);
    this.preparationBlend = THREE.MathUtils.lerp(this.preparationBlend, this.preparation, 1 - Math.exp(-24 * dt));
    const ready = strike ? 0 : this.preparationBlend * (1 - block);
    const previousX = this.groundX;
    if (!strike && !this.guard && slip < 0.1 && hurt < 0.1 && !this.fallen) {
      this.groundX = THREE.MathUtils.clamp(this.groundX + (this.walking || this.bodyWalking) * 1.34 * dt, -2.38, -1.08);
    }
    const moving = Math.abs(previousX - this.groundX) > 0.0001;
    this.stepBlend = THREE.MathUtils.lerp(this.stepBlend, Number(moving), 1 - Math.exp(-15 * dt));
    this.stepPhase += dt * 13;
    const stride = Math.sin(this.stepPhase) * this.stepBlend;

    this.model.position.set(
      this.groundX + reach * (kick ? 1.42 : knee ? 1.56 : uppercut ? 1.21 : 1.08) - windup * 0.18 - hurt * 0.43 + lateralSlip * 0.48 - ko * 0.42,
      (0.026 + bounce * 0.028) * (1 - ko) + joy * 0.135 + Math.sin(ko * Math.PI) * 0.21 + (spread ? reach * 0.22 : 0)
        + (uppercut ? reach * 0.22 - windup * 0.17 : 0) - duck * 0.16 + hop * 0.25 + Math.abs(stride) * 0.07,
      -lateralSlip * 0.65 + ko * 0.27
    );
    this.model.rotation.set(hurt * -0.09 - ko * 0.62 - (legStrike ? reach * 0.18 : 0) + duck * 0.15 + (uppercut ? windup * 0.14 - reach * 0.15 : 0),
      this.facing + spin + reach * 0.20 + direction * (reach * 0.16 - windup * (uppercut ? 0.31 : 0.18)) - ready * 0.10,
      ko * 1.33 - reach * (uppercut ? 0.22 : 0.13) + lateralSlip * 0.31 + hurt * 0.19);
    this.rig.body.scale.set(widthScale * v.silhouette, heightScale * v.posture, widthScale * v.depth);
    this.rig.head.rotation.set(v.slouch - reach * 0.09 - hurt * 0.18 - headGel * 0.12,
      -0.14 + direction * (windup * 0.12 - reach * 0.13), bounce * 0.028 + hurt * 0.20 + headGel * 0.11);
    this.rig.expression(this.time, Math.max(hurt, ko), this.victory);
    this.rig.head.scale.x *= v.face;
    this.rig.deform(bodyGel * 0.56, headGel * 0.58);

    for (const [index, glove] of this.rig.gloves.entries()) {
      const rest = this.rig.gloveRest[index];
      const footRest = this.rig.footRest[index];
      const side = index === 0 ? -1 : 1;
      const punching = (sourcePose?.side === index || clap || spread) && !legStrike;
      const hit = punching ? reach : 0;
      const load = punching ? windup : 0;
      const preparing = index !== this.lastSide ? ready : 0;
      const hook = Number(sourcePose?.kind === 'hook' || circle);
      const upper = Number(sourcePose?.kind === 'uppercut' || spread);
      const arc = Math.sin(hit * Math.PI);
      const handGuard = punching ? block * (1 - hit) * (1 - load) : Math.max(block, offHand);
      const upperHand = uppercut && punching;
      const tucked = (!punching ? slip * 0.22 : 0);
      glove.position.set(
        rest.x - side * (handGuard * 0.22 + tucked) + hit * (index === 0 ? 0.57 : 0.19) + side * (load * 0.16 + arc * hook * 0.42 + preparing * 0.11),
        rest.y + bounce * 0.03 + handGuard * 0.33 + tucked * 0.55 + joy * 0.18 + celebrate * 0.44 + preparing * 0.16
          + hit * (low ? -0.30 : jab ? 0.23 : 0.32) + upper * (hit * (upperHand ? 0.47 : 0.33) - load * (upperHand ? 0.48 : 0.40)) - hurt * 0.20 - ko * 0.40,
        rest.z + handGuard * 0.13 + hit * (upperHand ? 0.82 : jab ? 0.95 : 0.78 + upper * 0.05) - load * (upperHand ? 0.34 : 0.25) - hurt * 0.18 - preparing * 0.20
      );
      glove.rotation.set(-hit * (upperHand ? 1.72 : 1.17) - handGuard * 0.22 + (upperHand ? load * 0.22 : 0),
        hit * hook * -side * 0.52, -side * (0.29 + hit * 0.23 - handGuard * 0.08));
      if (sourcePose?.kind === 'slash' && punching) {
        glove.position.set(rest.x + side * (.35*load-.49*hit), rest.y + .62*load-.37*hit, rest.z+.16*load+.70*hit);
        glove.rotation.set(-1.22*hit,.36*side*hit,-side*(.24+.62*load-.53*hit));
      }
      if (clap || spread) {
        glove.position.x = rest.x + side * (clap ? load * 0.42 - hit * 0.46 : hit * 0.51 - load * 0.32);
        glove.rotation.y = side * (clap ? -hit * 0.82 : hit * 0.42);
      }
      const gloveGel = (punching ? gelRebound(this.contactTime) * 0.085 : 0) + block * 0.025;
      glove.scale.set(1 + gloveGel, 1 - gloveGel * 0.54, 1 + gloveGel * 0.15);
      const drive = sourcePose?.side === index ? reach : 0;
      const boot = this.rig.feet[index];
      const leg = this.rig.legs[index];
      const shin = this.rig.attackShins[index];
      const kicking = legStrike && sourcePose.side === index && drive + windup > .001;
      shin.visible = kicking;
      leg.rotation.set(0, 0, 0);
      leg.scale.setScalar(1);
      boot.position.set(
        footRest.x + lateralSlip * 0.10 + stride * side * 0.11,
        drive * (legStrike ? 0 : 0.06) + load * 0.04 + hop * 0.11 + Math.max(0, stride * side) * 0.15,
        footRest.z + drive * (legStrike ? 0 : 0.15) + stride * side * 0.13
      );
      boot.rotation.set(drive * -0.22, side * .17, 0);
      if (kicking) {
        const bend = new THREE.Vector3(0, -.34 + windup * .41 + drive * (knee ? .56 : .28),
          .36 * windup + drive * (knee ? .58 : .52));
        leg.rotation.x = Math.atan2(-bend.z, -bend.y);
        leg.scale.y = bend.length() / .34;
        const kneecap = bend.add(leg.position);
        boot.position.set(footRest.x, .38 * windup + drive * (knee ? .36 : .49),
          footRest.z + .12 * windup + drive * (knee ? .25 : .95));
        boot.rotation.x = .42 * windup + drive * (knee ? .52 : -.58);
        const ankle = boot.position.clone().add(new THREE.Vector3(0, .16, .022));
        shin.position.copy(kneecap).lerp(ankle, .5);
        shin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), ankle.clone().sub(kneecap).normalize());
        shin.scale.y = Math.max(.10, ankle.distanceTo(kneecap) * .5 + .085);
      }
    }
    this.liveWeight = follow && !this.fallen && !this.victory
      ? this.live.apply(this.rig,dt,this.groundX,this.facing,hurt,v.slouch,[v.silhouette,v.posture,v.depth],this.stepBlend) : 0;
    if (!this.liveWeight) this.rig.connectArms();

    if (!strike) return null;
    const striker = strike.kind === 'kick' ? this.rig.feet[strike.side] : this.rig.gloves[strike.side];
    const impact = reachedContact ? {
      event: strike.event,
      beforeFrameEnd: Math.max(0, before + dt - strike.contact),
      point: strike.kind === 'clap' || strike.kind === 'spread' || (follow && strike.event.name==='stab')
        ? this.rig.gloves[0].getWorldPosition(new THREE.Vector3()).lerp(this.rig.gloves[1].getWorldPosition(new THREE.Vector3()), 0.5)
        : strike.kind === 'knee' ? this.rig.legs[strike.side].localToWorld(new THREE.Vector3(0, -.34, .055))
        : striker.localToWorld(new THREE.Vector3(0, follow && strike.kind !== 'kick' ? .22 : .06, .22))
    } : null;
    if (strike.time >= strike.duration) {
      this.strike = null;
      const next = this.queued;
      this.queued = null;
      if (next) this.onAttack(next);
    }
    return impact;
  }

  onAttack(event: GameEvent): boolean {
    if (this.strike) {
      // Do not turn a second pose reading into a late hit after the move finished.
      if (event.payload.input === 'body') return false;
      this.queued = event;
      return true;
    }
    const special = specialMove(event.name);
    const kind = special ?? (
      event.name.startsWith('uppercut') ? 'uppercut'
        : event.name.startsWith('body_') || event.name === 'stab' ? 'belly'
        : event.name.startsWith('slash') ? 'slash'
        : event.name.startsWith('hook') ? 'hook'
        : event.name.startsWith('kick') ? 'kick' : event.name.startsWith('knee') ? 'knee' : 'jab'
    );
    const side = event.name.endsWith('_left') ? 0 : event.name.endsWith('_right') ? 1 : 1 - this.lastSide;
    this.lastSide = side;
    const contact = kind === 'jab' ? 0.104 : kind === 'circle' ? 0.38 : kind === 'clap' || kind === 'spread' ? 0.23 : kind === 'kick' ? .23 : kind === 'knee' ? .19 : 0.15;
    this.strike = { event, kind, side, time: 0, contact, duration: contact + (special || kind === 'kick' || kind === 'knee' ? 0.27 : 0.17) };
    return true;
  }

  onDodge(direction: unknown): void {
    this.dodgeDirection = direction === 'down' || direction === 'up' || direction === 'right' ? direction : 'left';
    this.dodgeTime = 0;
  }

  setGuard(active: boolean): void { this.guard = active; }
  setWalk(direction: -1 | 0 | 1): void { this.walking = direction; }
  setBodyWalk(direction: -1 | 0 | 1): void { this.bodyWalking = direction; }
  get footworkOffset(): number { return this.groundX - this.spawnX; }
  setPreparation(percentage: number): void { this.preparation = percentage; }
  onBlock(): void { this.guardPulse = 0.26; }
  onHurt(): void { this.hurtTime = 0; }
  onKO(): void { this.fallen = true; this.guard = false; this.guardPulse = 0; this.cancelInputActions(); }
  onVictory(): void { this.victory = true; this.cancelInputActions(); }

  sitOnDefeated(target: () => THREE.Vector3, onImpact: (point: THREE.Vector3) => void): Promise<boolean> {
    this.clearAttacks();
    return new Promise((done) => {
      this.seat = {
        time: 0, origin: this.model.position.clone(), facing: this.model.rotation.y, target, onImpact, done
      };
    });
  }

  private updateSeatFinish(seat: SeatFinish, dt: number): void {
    const previous = seat.time;
    seat.time = Math.min(SEAT_END, seat.time + dt);
    const t = seat.time;
    const point = seat.target();
    const flight = Math.min(1, Math.max(0, (t - 0.21) / (SEAT_IMPACT - 0.21)));
    const travel = ease(0.21, SEAT_IMPACT, t);
    const curl = ease(0.31, 0.72, t);
    const dip = ease(0, 0.16, t) * (1 - ease(0.16, 0.26, t));
    const bounce = gelRebound(t - SEAT_IMPACT);
    const hop = 4 * flight * (1 - flight);
    const showOff = ease(0.91, 1.32, t);
    this.model.position.set(
      THREE.MathUtils.lerp(seat.origin.x, point.x, travel),
      THREE.MathUtils.lerp(seat.origin.y, Math.max(0, point.y - 0.41), travel) + hop * 1.24 - dip * 0.028 - bounce * 0.058,
      THREE.MathUtils.lerp(seat.origin.z, point.z - 0.065, travel)
    );
    this.model.rotation.set(-0.18 * curl + 0.14 * dip + bounce * 0.11, THREE.MathUtils.lerp(seat.facing, 0.12, travel), -hop * 0.12 + bounce * 0.08);
    this.rig.body.scale.set(1 + curl * 0.10 + dip * 0.06 + bounce * 0.14, 1 - curl * 0.24 - dip * 0.12 - bounce * 0.16,
      1 + curl * 0.08 + bounce * 0.10);
    this.rig.head.rotation.set(-0.06 * hop - bounce * 0.14, 0.06 * showOff, -0.11 * showOff + bounce * 0.12);
    this.rig.expression(this.time, Math.max(0, bounce * 0.45), t > SEAT_IMPACT + 0.19);
    this.rig.deform(Math.max(0, bounce) * 0.58 + curl * 0.23, bounce * 0.18);
    for (const [index, foot] of this.rig.feet.entries()) {
      const side = index === 0 ? -1 : 1;
      const leg = this.rig.legs[index];
      const boot = this.rig.footRest[index];
      const angle = curl * (1.04 + side * 0.09);
      leg.rotation.x = -angle;
      foot.position.set(boot.x, leg.position.y - leg.position.y * Math.cos(angle), boot.z + leg.position.y * Math.sin(angle));
      foot.rotation.x = -angle * 0.28;
      const glove = this.rig.gloves[index];
      const rest = this.rig.gloveRest[index];
      glove.position.set(rest.x + side * (hop * 0.29 + showOff * 0.22), rest.y + hop * 0.52 + showOff * (index === 1 ? 0.61 : 0.10) - bounce * 0.19,
        rest.z - hop * 0.18 + showOff * 0.09);
      glove.rotation.set(-hop * 0.65, 0, -side * (0.29 + hop * 0.29));
      glove.scale.setScalar(1);
    }
    this.rig.attackShins.forEach(shin => { shin.visible = false; });
    this.rig.connectArms();
    if (previous < SEAT_IMPACT && t >= SEAT_IMPACT) seat.onImpact(point);
    if (seat.done && t >= SEAT_END) {
      seat.done(true);
      seat.done = null;
    }
  }

  cancelInputActions(): void {
    this.clearAttacks();
    this.dodgeTime = this.contactTime = Infinity;
    this.preparation = this.preparationBlend = 0;
    this.guardPulse = this.guardBlend = 0;
  }

  private clearAttacks(): void {
    this.strike = this.queued = null;
  }

  reset(): void {
    this.clearBody();
    this.groundX = this.spawnX;
    this.walking = this.bodyWalking = 0;
    this.stepPhase = this.stepBlend = 0;
    this.time = this.guardPulse = this.guardBlend = this.downTime = this.winTime = 0;
    this.preparation = this.preparationBlend = 0;
    this.dodgeTime = this.hurtTime = this.contactTime = Infinity;
    this.guard = this.fallen = this.victory = false;
    this.seat?.done?.(false);
    this.seat = null;
    for (const leg of this.rig.legs) leg.rotation.x = 0;
    this.clearAttacks();
    this.update(0);
  }
}
