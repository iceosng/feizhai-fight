import * as THREE from 'three';
import type { GameEvent } from '../../../core/types';
import { createBoxer } from '../characters/BoxerModel';
import { specialMove } from '../attackMoves';
import { ease, gelRebound, recoilMotion, strikeMotion } from './fighterMotion';

type StrikeKind = 'jab' | 'hook' | 'belly' | 'uppercut' | 'kick' | 'clap' | 'spread' | 'circle';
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
  private stepPhase = 0;
  private stepBlend = 0;
  private readonly facing = 0.78;
  private time = 0;
  private strike: Strike | null = null;
  private queued: GameEvent | null = null;
  private lastSide = 1;
  private dodgeTime = Infinity;
  private dodgeDirection = -1;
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

  init(scene: THREE.Scene): void {
    this.reset();
    scene.add(this.model);
  }

  update(dt: number): { event: GameEvent; point: THREE.Vector3 } | null {
    this.time += dt;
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
    const { windup, reach } = strike ? strikeMotion(strike.time, strike.contact, strike.duration) : { windup: 0, reach: 0 };
    const direction = strike?.side === 0 ? -1 : 1;
    const slip = recoilMotion(this.dodgeTime, 0.35);
    const hurt = recoilMotion(this.hurtTime, 0.33);
    const ko = ease(0, 0.50, this.downTime);
    const bounce = Math.sin(this.time * 6.1);
    const celebrate = ease(0.12, 0.34, this.winTime);
    const joy = Math.abs(Math.sin(this.time * 8)) * celebrate;
    const clap = strike?.kind === 'clap';
    const spread = strike?.kind === 'spread';
    const circle = strike?.kind === 'circle';
    const low = strike?.kind === 'belly' || clap;
    const spin = circle ? direction * Math.PI * 2 * ease(0, strike.contact, strike.time) : 0;
    const bodyGel = windup * 0.60 + slip * 0.51 + gelRebound(this.hurtTime) * 0.95
      + gelRebound(this.contactTime) * 0.46 + bounce * 0.11 + (low ? reach * 0.45 : 0);
    const headGel = gelRebound(this.hurtTime - 0.028) * 0.70 + gelRebound(this.contactTime - 0.027) * 0.36;
    const heightScale = 1 - bodyGel * 0.14 + reach * 0.036;
    const widthScale = 1 / Math.sqrt(heightScale);
    const kick = strike?.kind === 'kick';
    this.guardBlend = THREE.MathUtils.lerp(this.guardBlend, Number(this.guard || this.guardPulse > 0), 1 - Math.exp(-24 * dt));
    const block = this.guardBlend * (1 - reach);
    this.preparationBlend = THREE.MathUtils.lerp(this.preparationBlend, this.preparation, 1 - Math.exp(-24 * dt));
    const ready = strike ? 0 : this.preparationBlend * (1 - block);
    const previousX = this.groundX;
    if (!strike && !this.guard && slip < 0.1 && hurt < 0.1 && !this.fallen) {
      this.groundX = THREE.MathUtils.clamp(this.groundX + this.walking * 1.37 * dt, -2.38, -1.08);
    }
    const moving = Math.abs(previousX - this.groundX) > 0.0001;
    this.stepBlend = THREE.MathUtils.lerp(this.stepBlend, Number(moving), 1 - Math.exp(-15 * dt));
    this.stepPhase += dt * 13;
    const stride = Math.sin(this.stepPhase) * this.stepBlend;

    this.model.position.set(
      this.groundX + reach * (kick ? 1.14 : 1.08) - windup * 0.18 - hurt * 0.43 + slip * this.dodgeDirection * 0.48 - ko * 0.42,
      (0.026 + bounce * 0.028) * (1 - ko) + joy * 0.135 + Math.sin(ko * Math.PI) * 0.21 + (spread ? reach * 0.22 : 0)
        + Math.abs(stride) * 0.07,
      -slip * this.dodgeDirection * 0.65 + ko * 0.27
    );
    this.model.rotation.set(hurt * -0.09 - ko * 0.62, this.facing + spin + reach * 0.20 + direction * (reach * 0.16 - windup * 0.18) - ready * 0.10, ko * 1.33 - reach * 0.13 + slip * this.dodgeDirection * 0.31 + hurt * 0.19);
    this.rig.body.scale.set(widthScale, heightScale, widthScale);
    this.rig.head.rotation.set(-reach * 0.09 - hurt * 0.18 - headGel * 0.12,
      -0.14 + direction * (windup * 0.12 - reach * 0.13), bounce * 0.028 + hurt * 0.20 + headGel * 0.11);
    this.rig.expression(this.time, Math.max(hurt, ko), this.victory);
    this.rig.deform(bodyGel * 0.56, headGel * 0.58);

    for (const [index, glove] of this.rig.gloves.entries()) {
      const rest = this.rig.gloveRest[index];
      const footRest = this.rig.footRest[index];
      const side = index === 0 ? -1 : 1;
      const punching = (strike?.side === index || clap || spread) && !kick;
      const hit = punching ? reach : 0;
      const load = punching ? windup : 0;
      const preparing = index !== this.lastSide ? ready : 0;
      const hook = Number(strike?.kind === 'hook' || circle);
      const upper = Number(strike?.kind === 'uppercut' || spread);
      const arc = Math.sin(hit * Math.PI);
      glove.position.set(
        rest.x - side * block * 0.22 + hit * (index === 0 ? 0.57 : 0.19) + side * (load * 0.16 + arc * hook * 0.42 + preparing * 0.11),
        rest.y + bounce * 0.03 + block * 0.33 + joy * 0.18 + celebrate * 0.44 + preparing * 0.16
          + hit * (low ? -0.30 : 0.32) + upper * (hit * 0.33 - load * 0.40) - hurt * 0.20 - ko * 0.40,
        rest.z + block * 0.13 + hit * (0.78 + upper * 0.05) - load * 0.25 - hurt * 0.18 - preparing * 0.20
      );
      glove.rotation.set(-hit * 1.17 - upper * hit * 0.19, hit * hook * -side * 0.52, -side * (0.29 + hit * 0.23));
      if (clap || spread) {
        glove.position.x = rest.x + side * (clap ? load * 0.42 - hit * 0.46 : hit * 0.51 - load * 0.32);
        glove.rotation.y = side * (clap ? -hit * 0.82 : hit * 0.42);
      }
      const gloveGel = (punching ? gelRebound(this.contactTime) * 0.085 : 0) + block * 0.025;
      glove.scale.set(1 + gloveGel, 1 - gloveGel * 0.54, 1 + gloveGel * 0.15);
      const drive = strike?.side === index ? reach : 0;
      this.rig.feet[index].position.set(
        footRest.x + slip * this.dodgeDirection * 0.10 + stride * side * 0.11,
        drive * (kick ? 0.72 : 0.06) + load * 0.04 + Math.max(0, stride * side) * 0.15,
        footRest.z + drive * (kick ? 0.78 : 0.15) + stride * side * 0.13
      );
      this.rig.feet[index].rotation.x = drive * (kick ? -0.79 : -0.22);
    }
    this.rig.connectArms();

    if (!strike) return null;
    const striker = kick ? this.rig.feet[strike.side] : this.rig.gloves[strike.side];
    const impact = reachedContact ? {
      event: strike.event,
      point: clap || spread
        ? this.rig.gloves[0].getWorldPosition(new THREE.Vector3()).lerp(this.rig.gloves[1].getWorldPosition(new THREE.Vector3()), 0.5)
        : striker.localToWorld(new THREE.Vector3(0, 0.06, 0.22))
    } : null;
    if (strike.time >= strike.duration) {
      this.strike = null;
      const next = this.queued;
      this.queued = null;
      if (next) this.onAttack(next);
    }
    return impact;
  }

  onAttack(event: GameEvent): void {
    if (this.strike) {
      this.queued = event;
      return;
    }
    const special = specialMove(event.name);
    const kind = special ?? (
      event.name.startsWith('uppercut') ? 'uppercut'
        : event.name.startsWith('body_') || event.name === 'stab' ? 'belly'
        : event.name.startsWith('hook') || event.name.startsWith('slash') ? 'hook'
        : event.name.startsWith('kick') ? 'kick' : 'jab'
    );
    const side = event.name.endsWith('_left') ? 0 : event.name.endsWith('_right') ? 1 : 1 - this.lastSide;
    this.lastSide = side;
    const contact = kind === 'jab' ? 0.104 : kind === 'circle' ? 0.38 : kind === 'clap' || kind === 'spread' ? 0.23 : 0.15;
    this.strike = { event, kind, side, time: 0, contact, duration: contact + (special ? 0.27 : 0.17) };
  }

  onDodge(direction: unknown): void {
    this.dodgeDirection = direction === 'right' ? 1 : -1;
    this.dodgeTime = 0;
  }

  setGuard(active: boolean): void { this.guard = active; }
  setWalk(direction: -1 | 0 | 1): void { this.walking = direction; }
  get footworkOffset(): number { return this.groundX - this.spawnX; }
  setPreparation(percentage: number): void { this.preparation = percentage; }
  onBlock(): void { this.guardPulse = 0.26; }
  onHurt(): void { this.hurtTime = 0; }
  onKO(): void { this.fallen = true; this.guard = false; this.guardPulse = 0; this.queued = null; }
  onVictory(): void { this.victory = true; this.queued = null; }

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
    this.rig.connectArms();
    if (previous < SEAT_IMPACT && t >= SEAT_IMPACT) seat.onImpact(point);
    if (seat.done && t >= SEAT_END) {
      seat.done(true);
      seat.done = null;
    }
  }

  private clearAttacks(): void {
    this.strike = this.queued = null;
  }

  reset(): void {
    this.groundX = this.spawnX;
    this.walking = 0;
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
