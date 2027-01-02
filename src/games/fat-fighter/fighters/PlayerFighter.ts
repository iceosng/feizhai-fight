import * as THREE from 'three';
import type { PoseSample } from '../../../core/runtime/HumanRuntime';
import { LiveBody } from './LiveBody';
import type { GameEvent } from '../../../core/types';
import { createBoxer, type BoxerAvatar } from '../characters/BoxerModel';
import { poseSupportLeg } from '../characters/HeroPose';
import { type Look } from '../Campaign';
import { heroAppearance } from '../HeroGrowth';
import { specialMove } from '../attackMoves';
import { ease, gelRebound, recoilMotion, playerStrikeMotion, combatLaneYaw, alignSocketDepth } from './fighterMotion';

type StrikeKind = 'jab' | 'hook' | 'slash' | 'belly' | 'uppercut' | 'kick' | 'knee' | 'clap' | 'spread' | 'circle' | 'push';
interface Strike {
  event: GameEvent;
  kind: StrikeKind;
  side: number;
  time: number;
  contact: number;
  duration: number;
  targetDepth: number;
}

interface BufferedBodyCombo {
  event:GameEvent;
  kind:StrikeKind;
  side:number;
  waited:number;
}
const COMBO_RECOVERY_S=.060;
const MAX_COMBO_WAIT_S=.110;
const MAX_COMBO_AGE_S=.150;

interface ComboRecovery {
  side:number;
  time:number;
  glove:THREE.Vector3;
  gloveRotation:THREE.Quaternion;
  root:THREE.Vector3;
  rootRotation:THREE.Quaternion;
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
  private autoFootworkTarget:number|null=null;
  private stepPhase = 0;
  private stepBlend = 0;
  private readonly facing = combatLaneYaw('player');
  private time = 0;
  private strike: Strike | null = null;
  private queued: GameEvent | null = null;
  private bufferedBodyCombo:BufferedBodyCombo|null=null;
  private comboRecovery:ComboRecovery|null=null;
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
  private strikeTargetDepth = 0;
  private readonly strikeSocket = new THREE.Vector3();
  private readonly punchSocketOffset = new THREE.Vector3(0, .06, .22);
  private readonly kneeSocketOffset = new THREE.Vector3(0, -.34, .055);
  liveWeight = 0;
  observeBody(sample: PoseSample | null, aspect?: number, legs?: boolean): void {
    this.live.observe(sample, aspect, legs);
  }
  setStrikeTargetDepth(z: number): void { this.strikeTargetDepth = Number.isFinite(z) ? z : 0; }
  clearBody(): void { this.live.clear(); this.liveWeight = 0; }

  private growth = 0;
  private look: Look = 'original';
  private styleTarget = heroAppearance(0, 'original');
  private visual = { ...this.styleTarget };

  setAvatar(avatar: BoxerAvatar): void { this.rig.setAvatar(avatar); }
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
    this.portrait = false;
    this.rig.body.position.y = 0;
    this.rig.setPortraitHands(false);
    this.reset();
    this.portrait = active;
    this.rig.setPortraitHands(active);
  }

  init(scene: THREE.Scene): void {
    this.reset();
    scene.add(this.model);
  }

  update(dt: number, follow = false, mapped = true, frameNow?:number): { event: GameEvent; point: THREE.Vector3; beforeFrameEnd: number } | null {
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
      const lift = .23*v.t;
      this.rig.body.position.y = lift;
      this.rig.body.rotation.set(0,0,0);
      this.rig.head.scale.x *= v.face;
      for (const [i,foot] of this.rig.feet.entries()) {
        foot.position.copy(this.rig.footRest[i]);
        foot.position.y -= lift/v.posture;
        foot.rotation.set(0,i===0?-.15:.15,0);
      }
      this.rig.head.rotation.set(0, 0, 0);
      this.rig.deform(0, 0);
      for (const [index, glove] of this.rig.gloves.entries()) {
        const side = index === 0 ? -1 : 1;
        glove.position.set(side * 0.65, .82 + Math.sin(this.time * 2.3) * .014, .095);
        glove.rotation.set(-.18, 0, side * -.25 + Math.PI);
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
    // Camera profiles only choose an action. Game actions use the same authored
    // motion and contact socket, regardless of the incoming landmarks.
    const sourcePose = strike;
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
    const push = sourcePose?.kind === 'push';
    const circle = sourcePose?.kind === 'circle';
    const hookStrike = sourcePose?.kind === 'hook';
    const bodyShot = sourcePose?.kind === 'belly';
    const low = bodyShot || clap;
    const slash = sourcePose?.kind === 'slash';
    const armSweep = hookStrike || slash;
    const followThrough=sourcePose?ease(sourcePose.contact,sourcePose.contact+.07,poseTime)
      *(1-ease(sourcePose.contact+.075,sourcePose.duration,poseTime)):0;
    const twin = clap || spread || push;
    const salute=(.80+.20*Math.sin(this.winTime*8.7))*celebrate;
    const stagger=ease(.065,.19,this.hurtTime)*(1-ease(.19,.33,this.hurtTime));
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
    if (!strike && !this.guard && slip < 0.1 && hurt < 0.1 && !this.fallen && !this.victory) {
      const manual=this.walking||this.bodyWalking;
      const difference=this.autoFootworkTarget===null?0:this.spawnX+this.autoFootworkTarget-this.groundX;
      const step=manual?manual*1.34*dt:Math.abs(difference)<.012?0:Math.sign(difference)*Math.min(Math.abs(difference),.92*dt);
      this.groundX = THREE.MathUtils.clamp(this.groundX + step, -2.38, -1.08);
    }
    const moving = Math.abs(previousX - this.groundX) > 0.0001;
    this.stepBlend = THREE.MathUtils.lerp(this.stepBlend, Number(moving), 1 - Math.exp(-15 * dt));
    this.stepPhase += dt * (moving? 13 : 8);
    const stride = Math.sin(this.stepPhase) * this.stepBlend;
    const turningStep=Math.sign(this.groundX-previousX)*this.stepBlend;
    const braced=block*(1-(strike?Math.max(windup,reach):0));
    const tuckHop=hop*hop;
    const finishDip=.045*ease(.02,.12,this.winTime)*(1-celebrate);
    const raisedFist=this.lastSide;

    this.model.position.set(
      this.groundX + reach * (kick ? 1.42 : knee ? 1.56 : uppercut ? 1.21 : 1.08) - windup * 0.18 - hurt * 0.43 + lateralSlip * 0.48 - ko * 0.42,
      (0.026 + bounce * 0.028) * (1 - ko) + joy * 0.135 + Math.sin(ko * Math.PI) * 0.21 + (spread ? reach * 0.22 : 0)
        + (uppercut ? reach * 0.12 - windup * 0.17 : 0) - duck * 0.16 + hop * 0.25 + Math.abs(stride) * 0.07
        - braced*.048 - finishDip - (bodyShot?reach*.09:0),
      -lateralSlip * 0.65 + ko * 0.27
    );
    this.model.rotation.set(hurt * -0.09 - ko * 0.62 - (legStrike ? reach * 0.18 : 0) + duck * 0.15 + (uppercut ? windup * 0.14 - reach * 0.15 : 0),
      this.facing + spin + direction * (reach * (armSweep ? 0.08 : legStrike ? 0.06 : 0.10)
        - windup * (uppercut ? 0.24 : 0.14)) - ready * 0.10,
      ko * 1.33 - reach * (uppercut ? 0.11 : 0.075) + lateralSlip * 0.31 + hurt * 0.19);
    this.rig.body.scale.set(widthScale * v.silhouette, heightScale * v.posture, widthScale * v.depth);
    // Visible weight transfer without moving the actual combat lane or contact clock.
    const ownsPose=mapped&&(!!strike||slip>.015||this.guard||this.guardPulse>0);
    const usesLive=follow&&!this.fallen&&!this.victory&&!ownsPose;
    const torsoBias=usesLive?0:1;
    this.rig.body.rotation.set(
      torsoBias*(duck*.12+braced*.10+(bodyShot?reach*.16:0)+(push?reach*.10:0)-(spread?reach*.12:0)+stagger*.08),
      torsoBias*((armSweep ? direction*(windup*.18-reach*.16-followThrough*.20):0) - turningStep*.10
        +(legStrike?direction*(reach*.14-windup*.10):0)),
      torsoBias*(stride*.05-lateralSlip*.12+(twin?0:direction*salute*.07)-ko*.15));
    this.rig.head.rotation.set(v.slouch - reach * 0.09 - hurt * 0.18 - headGel * 0.12 - duck*.18 - braced*.12 - salute*.11,
      -0.075 + direction * (windup * 0.10 - reach * 0.08) - lateralSlip*.15 + salute*.13,
      bounce * 0.028 + hurt * 0.20 + headGel * 0.11 - lateralSlip*.16 - ko*.24);
    this.rig.expression(this.time, Math.max(hurt, ko), this.victory, Math.max(reach*.82,windup*.76,braced*.75,slip*.45));
    this.rig.head.scale.x *= v.face;
    this.rig.deform(bodyGel * 0.56, headGel * 0.58);

    for (const [index, glove] of this.rig.gloves.entries()) {
      const rest = this.rig.gloveRest[index];
      const footRest = this.rig.footRest[index];
      const side = index === 0 ? -1 : 1;
      const punching = (sourcePose?.side === index || twin) && !legStrike;
      const hit = punching ? reach : 0;
      const load = punching ? windup : 0;
      const preparing = index !== this.lastSide ? ready : 0;
      const hook = Number(sourcePose?.kind === 'hook' || circle);
      const upper = Number(sourcePose?.kind === 'uppercut' || spread);
      const arc = Math.sin(hit * Math.PI);
      const handGuard = punching ? block * (1 - hit) * (1 - load) : Math.max(block, offHand);
      const upperHand = uppercut && punching;
      const tucked = (!punching ? slip * 0.22 : 0);
      const saluteArm=index===raisedFist?salute:salute*.25;
      const knockOutArm=ko*(index===0?.34:.66);
      glove.position.set(
        rest.x - side * (handGuard * 0.22 + tucked) + hit * (index === 0 ? 0.57 : 0.19) + side * (load * 0.16 + arc * hook * 0.42 + preparing * 0.11
          +saluteArm*.25+knockOutArm*.45+(legStrike?reach*.13:0)),
        rest.y + bounce * 0.03 + handGuard * 0.33 + tucked * 0.55 + joy * 0.12 + saluteArm * .94 - (index===raisedFist?0:celebrate*.14) + preparing * 0.16
          + hit * (low ? -0.30 : jab ? 0.23 : 0.32) + upper * (hit * (upperHand ? 0.30 : 0.33) - load * (upperHand ? 0.48 : 0.40))
          - hurt * 0.20 - knockOutArm*.63 + (!punching?braced*side*.068+duck*.12+tuckHop*.12:0),
        rest.z + handGuard * 0.13 + hit * (upperHand ? 0.82 : jab ? 0.95 : 0.78 + upper * 0.05) - load * (upperHand ? 0.34 : 0.25)
          - hurt * 0.18 - preparing * 0.20-saluteArm*.37+(!punching?braced*.10+duck*.07:0)
      );
      glove.rotation.set(-hit * (upperHand ? 1.72 : 1.17) - handGuard * 0.22 + (upperHand ? load * 0.22 : 0)-saluteArm*.34,
        hit * hook * -side * 0.52, -side * (0.29 + hit * 0.23 - handGuard * 0.08+saluteArm*.30+knockOutArm*.51));
      if (hookStrike && punching) {
        // Wind laterally, sweep inward through contact, then close back to guard.
        glove.position.x += side * (.24 * load + .20 * arc - .24 * hit - .19*followThrough);
        glove.position.y += .15*load-.08*followThrough;
        glove.position.z -= .14 * hit;
        glove.rotation.y -= side * .32 * hit;
      }
      if (sourcePose?.kind === 'slash' && punching) {
        glove.position.set(rest.x + side * (.40*load-.50*hit-.13*followThrough), rest.y + .69*load-.39*hit-.15*followThrough, rest.z+.16*load+.70*hit);
        glove.rotation.set(-1.22*hit,.36*side*hit,-side*(.24+.62*load-.53*hit));
      }
      if (clap || spread) {
        glove.position.x = rest.x + side * (clap ? load * 0.42 - hit * 0.46 : hit * 0.51 - load * 0.32);
        glove.rotation.y = side * (clap ? -hit * 0.82 : hit * 0.42);
        if(clap)glove.position.y+=.15*load-.055*followThrough;
        if(spread)glove.position.y+=.21*hit;
      }
      if(push && punching){
        glove.position.set(side*(.52+.13*load-.17*hit),1.32+.08*load+.04*hit,.50-.22*load+.79*hit);
        glove.rotation.set(-hit*1.12,.15*side,-side*(.21+.09*hit));
      }
      if(bodyShot && punching) {
        glove.position.y-=.09*hit;
        glove.rotation.z-=side*.10*hit;
      }
      const gloveGel = (punching ? gelRebound(this.contactTime) * 0.085 : 0) + block * 0.025;
      glove.scale.set(1 + gloveGel, 1 - gloveGel * 0.54, 1 + gloveGel * 0.15);
      const drive = sourcePose?.side === index ? reach : 0;
      const boot = this.rig.feet[index];
      const leg = this.rig.legs[index];
      const kicking = legStrike && sourcePose.side === index && drive + windup > .001;
      leg.rotation.set(0, 0, 0);
      leg.scale.setScalar(1);
      boot.position.set(
        footRest.x + lateralSlip * 0.14 + stride * side * 0.15 + side*(braced*.060+duck*.085+ko*.18),
        drive * (legStrike ? 0 : 0.06) + load * 0.04 + hop*(index===0?.19:.10)
          + Math.max(0, stride * side) * 0.15+duck*.10+braced*.043+ko*.12*(index+1),
        footRest.z + drive * (legStrike ? 0 : 0.15) + stride * side * 0.19
          + tuckHop*(index===0?.16:-.09)-ko*.21*side+braced*.075*side
      );
      boot.rotation.set(drive * -0.22-tuckHop*.29+stride*side*.15-ko*.30,side*(.17+braced*.10+ko*.33),0);
      if (kicking) {
        const bend = new THREE.Vector3(0, -.34 + windup * .41 + drive * (knee ? .56 : .28),
          .36 * windup + drive * (knee ? .58 : .52));
        leg.rotation.x = Math.atan2(-bend.z, -bend.y);
        leg.scale.y = bend.length() / .34;
        boot.position.set(footRest.x, .38 * windup + drive * (knee ? .36 : .49),
          footRest.z + .12 * windup + drive * (knee ? .25 : .95));
        boot.rotation.x = .42 * windup + drive * (knee ? .52 : -.58);
        const variation=direction*(knee?.048:.11);
        boot.position.x+=variation*drive;
      } else {
        poseSupportLeg(this.rig,index,1+duck*.24+braced*.14);
      }
    }
    if(this.comboRecovery){
      const recover=this.comboRecovery;
      recover.time+=Math.max(0,dt);
      // Blend only the recovering glove/root. The new striking glove
      // keeps its authored contact path and connected arm socket.
      const weight=1-ease(0,.075,recover.time);
      if(weight>0&&!reachedContact){
        const glove=this.rig.gloves[recover.side];
        glove.position.lerp(recover.glove,weight);
        glove.quaternion.slerp(recover.gloveRotation,weight);
        this.model.position.lerp(recover.root,weight);
        this.model.quaternion.slerp(recover.rootRotation,weight);
      }else this.comboRecovery=null;
    }
    if (sourcePose && !twin && !circle && !knee && reach > .5) {
      const side = sourcePose.side;
      const object = kick ? this.rig.feet[side] : this.rig.gloves[side];
      alignSocketDepth(object, this.punchSocketOffset, this.strikeSocket,
        sourcePose.targetDepth, reach, kick ? .85 : 1.22);
    }
    if(ownsPose)this.live.yieldToAction();
    this.liveWeight = usesLive
      ? this.live.apply(this.rig,dt,this.groundX,this.facing,hurt,v.slouch,[v.silhouette,v.posture,v.depth],this.stepBlend) : 0;
    if (!this.liveWeight) this.rig.connectArms();

    if (!strike) return null;
    const striker = strike.kind === 'kick' ? this.rig.feet[strike.side] : this.rig.gloves[strike.side];
    const impact = reachedContact ? {
      event: strike.event,
      beforeFrameEnd: Math.max(0, before + dt - strike.contact),
      point: strike.kind === 'clap' || strike.kind === 'spread' || strike.kind === 'push'
        ? this.rig.gloves[0].getWorldPosition(new THREE.Vector3()).lerp(this.rig.gloves[1].getWorldPosition(new THREE.Vector3()), 0.5)
        : strike.kind === 'knee' ? this.rig.legs[strike.side].localToWorld(this.kneeSocketOffset.clone())
        : striker.localToWorld(this.punchSocketOffset.clone())
    } : null;
    // A separately recognized, very fast opposite-hand strike may arrive
    // before this animation can deliver its first contact. Promote exactly
    // one buffered strike only after contact + recovery, with a strict age
    // bound. The contact above remains authoritative for this frame.
    const buffered=this.bufferedBodyCombo;
    if(buffered){
      buffered.waited+=dt;
      const sourceAge=frameNow===undefined?0:frameNow-buffered.event.timestamp;
      // Rendering dt is clamped after a main-thread stall. The real game
      // also supplies its capture-compatible clock so such a stall cannot
      // extend the lifetime of an old camera input.
      if(buffered.waited>MAX_COMBO_AGE_S||!Number.isFinite(sourceAge)||sourceAge>MAX_COMBO_AGE_S*1000)this.bufferedBodyCombo=null;
      else if(strike.time>=strike.contact+COMBO_RECOVERY_S){
        this.bufferedBodyCombo=null;
        this.captureComboRecovery(strike);
        this.beginStrike(buffered.event,buffered.kind,buffered.side);
        return impact;
      }
    }
    if (strike.time >= strike.duration) {
      this.strike = null;
      this.bufferedBodyCombo=null;
      const next = this.queued;
      this.queued = null;
      if (next) this.onAttack(next);
    }
    return impact;
  }

  onAttack(event: GameEvent): boolean {
    const special = specialMove(event.name);
    const kind = special ?? (
      event.name.startsWith('uppercut') ? 'uppercut'
        : event.name === 'stab' ? 'push'
        : event.name.startsWith('body_') ? 'belly'
        : event.name.startsWith('slash') ? 'slash'
        : event.name.startsWith('hook') ? 'hook'
        : event.name.startsWith('kick') ? 'kick' : event.name.startsWith('knee') ? 'knee' : 'jab'
    );
    const side = event.name.endsWith('_left') ? 0 : event.name.endsWith('_right') ? 1 : 1 - this.lastSide;
    const prior=this.strike;
    if(prior){
      if(event.payload.input!=='body'){
        if(this.bufferedBodyCombo)return false;
        this.queued=event;return true;
      }
      // A fresh opposite-hand normal punch can chain, but must not cancel a
      // pending contact. Real 25fps combinations have distinct recognition
      // events 80ms apart. Reserve one such event briefly; never predict a
      // strike, queue unproven repeats, legs or simultaneous poses. The
      // upper-camera double-pulse proof binds a repeat to the exact prior
      // accepted camera event; it still waits for contact + recovery.
      const normal=(e:GameEvent)=>/^(punch|hook|uppercut)_(left|right)$/.test(e.name);
      const gap=event.timestamp-prior.event.timestamp;
      // A recognized opposite-leg strike may continue an already-contacted
      // arm animation, but never queue it before contact, shorten the
      // recovery clock, or re-emit any previous event.
      if(!this.queued&&!this.bufferedBodyCombo&&prior.event.payload.input==='body'&&prior.kind==='hook'&&/^hook_(left|right)$/.test(prior.event.name)&&
         /^kick_(left|right)$/.test(event.name)&&side!==prior.side&&Number.isFinite(gap)&&gap>=200&&gap<=300&&
         prior.time>=prior.contact+COMBO_RECOVERY_S&&Math.abs(gap-prior.time*1000)<=90){
        this.captureComboRecovery(prior);this.beginStrike(event,kind,side);return true;
      }

      if(this.queued||this.bufferedBodyCombo||prior.event.payload.input!=='body'||!normal(event)||!normal(prior.event)||
        (side===prior.side&&!(event.name.startsWith('punch_')&&event.payload.fastRepeatOf===prior.event.timestamp&&gap>=145&&gap<=230))||
        !Number.isFinite(gap)||gap<75)return false;
      const wait=prior.contact+COMBO_RECOVERY_S-prior.time;
      if(wait>0){
        if(wait>MAX_COMBO_WAIT_S||prior.time<.045||Math.abs(gap-prior.time*1000)>90)return false;
        this.bufferedBodyCombo={event,kind,side,waited:0};
        return true;
      }
      if(gap<110)return false;
      this.captureComboRecovery(prior);
    }
    this.beginStrike(event,kind,side);
    return true;
  }

  private captureComboRecovery(prior:Strike):void{
    const glove=this.rig.gloves[prior.side];
    this.comboRecovery={side:prior.side,time:0,glove:glove.position.clone(),
      gloveRotation:glove.quaternion.clone(),root:this.model.position.clone(),rootRotation:this.model.quaternion.clone()};
  }

  private beginStrike(event:GameEvent,kind:StrikeKind,side:number):void{
    const special=specialMove(event.name);
    this.lastSide = side;
    const contact = kind === 'jab' ? 0.104 : kind === 'circle' ? 0.38 : kind === 'clap' || kind === 'spread' ? 0.23 : kind === 'kick' ? .23 : kind === 'knee' ? .19 : 0.15;
    // Each wind-up commits to its own target; the next queued strike can aim anew.
    this.strike = { event, kind, side, time: 0, contact, targetDepth: this.strikeTargetDepth,
      duration: contact + (special || kind === 'kick' || kind === 'knee' ? 0.27 : 0.17) };
  }

  onDodge(direction: unknown): void {
    this.dodgeDirection = direction === 'down' || direction === 'up' || direction === 'right' ? direction : 'left';
    this.dodgeTime = 0;
  }

  setGuard(active: boolean): void { this.guard = active; }
  setWalk(direction: -1 | 0 | 1): void { this.walking = direction; }
  setBodyWalk(direction: -1 | 0 | 1): void { this.bodyWalking = direction; }
  setAutoFootworkTarget(offset:number|null):void {
    this.autoFootworkTarget=offset===null||!Number.isFinite(offset)?null:THREE.MathUtils.clamp(offset,-.18,.30);
  }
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
    this.rig.body.rotation.set(0,0,0);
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
      leg.rotation.set(-angle,0,0);
      leg.scale.setScalar(1);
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

  cancelInputActions(): void {
    this.autoFootworkTarget=null;
    this.clearAttacks();
    this.dodgeTime = this.contactTime = Infinity;
    this.preparation = this.preparationBlend = 0;
    this.guardPulse = this.guardBlend = 0;
  }

  private clearAttacks(): void {
    this.strike = this.queued = null;
    this.bufferedBodyCombo=null;
    this.comboRecovery=null;
  }

  reset(): void {
    this.clearBody();
    this.groundX = this.spawnX;
    this.walking = this.bodyWalking = 0;
    this.autoFootworkTarget=null;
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
