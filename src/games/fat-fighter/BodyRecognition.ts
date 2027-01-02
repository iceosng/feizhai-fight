import {ObservedHingedLegExtension} from './ObservedHingedLegExtension';
import {ObservedForeshortenedTurnStraight} from './ObservedForeshortenedTurnStraight';
import {ObservedRearTurnKick} from './ObservedRearTurnKick';
import {SupportedArmTransition} from './SupportedArmTransition';
import {ReclinedStillArm} from './ReclinedStillArm';
import {ProneArmTransport} from './ProneArmTransport';
import {unsupportedInvertedTorso,unsupportedCloseHorizontalTorso,unsupportedCloseFootCrop,observedInvertedWeakArmLift} from './FullGeometryAdmission';
import {SplitLandingArmEvidence} from './SplitLandingArmEvidence';
import {RearwardPairedArmEvidence} from './RearwardPairedArmEvidence';
import {PairedGuardEvidence} from './PairedGuardEvidence';
import {SupportedHorizontalStance} from './SupportedHorizontalStance';
import {LowArmTranslationEvidence} from './LowArmTranslationEvidence';
import {LowArmRhythmEvidence} from './LowArmRhythmEvidence';
import { Arbiter } from '../../core/interaction/Arbiter';
import { BlockRecognizer } from '../../core/interaction/BlockRecognizer';
import { PunchRecognizer } from '../../core/interaction/PunchRecognizer';
import { StabRecognizer } from '../../core/interaction/StabRecognizer';
import { UppercutRecognizer } from '../../core/interaction/UppercutRecognizer';
import { MotionAnalyzer } from '../../core/motion/MotionAnalyzer';
import { HumanRuntime, type PoseSample } from '../../core/runtime/HumanRuntime';
import { JOINT_NAMES, type GameEvent, type JointName, type Vec3 } from '../../core/types';

import { BodyEvasion, BodySweeps, bodyFacingAway } from './BodyGestures';
import { BodyLegs, sideLegReservation, bodyPointVisible as visible } from './BodyLegs';
import { ArmMotionEvidence } from './ArmMotionEvidence';

const TORSO: JointName[] = ['left_shoulder', 'right_shoulder', 'left_hip', 'right_hip'];
const SIDES = ['left', 'right'] as const;
const WARMUP_MS = 90;
const MAX_CAPTURE_GAP_MS = 180;
const PAUSE_GAP_MS = 330;

export interface BodyFrame {
  visible: boolean;
  /** Hard geometric discontinuity from the shared capture pipeline. */
  discontinuity?: import('./PoseContinuity').PoseDiscontinuity;
  ready: boolean;
  guard: boolean;
  /** Full mode only: observed horizontal support pose, not combat stance. */
  supportedHorizontal?: boolean;
  /** Hard full-camera admission failure, not an ordinary dropped observation. */
  invalidFullGeometry?: boolean;
  /** Close portrait leaves both shoes below the camera frame. */
  closeFullCrop?: boolean;
  /** Upper mode only: an independently measured same-subject profile strike/short contact hold. */
  observedProfileStrike?:boolean;
  cameraAxisTurnStrike?:boolean;
  cameraAxisTurnContactHold?:boolean;
  /** Full-only: bounded observed follow-through of a measured, already committed turn kick. */
  rearTurnContactHold?:boolean;
  rearTurnStrike?:boolean;
  /** Optional advisory for upper mode; never controls battle readiness. */
  upperArms?: Record<'left'|'right',{tracking:boolean;returnRequired:boolean;geometry?:'measured'|'missing'|'legacy'}>;
  legs: 'feet' | 'stand' | 'ready' | 'disabled';
  events: GameEvent[];
}

/** Fighter-only observation gate; GIE's public SDK and other demos remain unchanged. */
export class BodyRecognition {
  private readonly proneArm=new ProneArmTransport();
  private invertedArmFrames:PoseSample[]=[];
  private readonly supportTransition=new SupportedArmTransition();
  private readonly reclinedArm=new ReclinedStillArm();
  private readonly splitLanding=new SplitLandingArmEvidence();
  private readonly rearwardPair=new RearwardPairedArmEvidence();
  private readonly pairedGuard=new PairedGuardEvidence();
  private readonly supportedHorizontal=new SupportedHorizontalStance();
  private closeHorizontalAt=-Infinity;
  private runtime = new HumanRuntime('human-0');
  private motion = new MotionAnalyzer();
  private legs = new BodyLegs();
  private readonly rearTurnKick=new ObservedRearTurnKick();
  private readonly hingedLeg=new ObservedHingedLegExtension();
  // Accept a steady forehead/shoulder-height guard even if torso-normalized
  // points are noisy. The SDK defaults and the hands-only mode are unchanged.
  private block = new BlockRecognizer({ raise: .035, speed: 1.65, settleMs: 115 });
  private dodge = new BodyEvasion();
  private sweeps = { left:new BodySweeps('left'), right:new BodySweeps('right') };
  private noseSince = -Infinity;
  private noseFrames = 0;
  private arbiter = new Arbiter();
  private readonly lastFinite: Partial<Record<JointName,Vec3>> = {};
  private since = -Infinity;
  private lastGood = -Infinity;
  private frames = 0;
  private announced = false;
  private pushLatched = false;
  private evidence = new ArmMotionEvidence();
  private readonly turnStraight=new ObservedForeshortenedTurnStraight(true);
  private readonly lowArmRhythm=new LowArmRhythmEvidence();
  private readonly lowArmTranslation=new LowArmTranslationEvidence();
  private wristSince = { left: -Infinity, right: -Infinity };
  private wristFrames = { left: 0, right: 0 };
  private nextArmAt = { left: -Infinity, right: -Infinity };
  private armReturn={left:false,right:false};
  private legArmReturn={left:false,right:false};
  private croppedHighRecoveryUntil=-Infinity;
  private foundTrack=false;
  private armRules = {
    left: [new PunchRecognizer('left'), new UppercutRecognizer('left')],
    right: [new PunchRecognizer('right'), new UppercutRecognizer('right')]
  };

  constructor() {
    for (const rule of [
      ...this.armRules.left, ...this.armRules.right, this.block, new StabRecognizer()
    ]) this.arbiter.add(rule);
  }

  interrupt():void {
    this.rearTurnKick.reset();
    this.supportedHorizontal.reset();
    this.closeHorizontalAt=-Infinity;
    this.announced=false;
    this.lastGood=-Infinity;
    this.resetObservation(false);
  }

  update(sample: PoseSample | null, now: number): BodyFrame {
    if (now - this.lastGood >= PAUSE_GAP_MS) this.announced = false;
    const rearKick=this.rearTurnKick.update(sample,now,this.announced&&this.frames>=4&&now-this.since>=WARMUP_MS);
    if (!sample || !TORSO.every(name => visible(sample.joints[name], 0.36)) || bodyFacingAway(sample.joints)) {
      this.supportedHorizontal.reset();
      this.closeHorizontalAt=-Infinity;
      this.resetObservation(now-this.lastGood<PAUSE_GAP_MS);
      const acceptedGeometry=!!(rearKick&&this.announced&&sample&&TORSO.every(name=>visible(sample.joints[name],.85))&&!unsupportedInvertedTorso(sample)&&!unsupportedCloseHorizontalTorso(sample)&&!unsupportedCloseFootCrop(sample));
      if(rearKick&&!acceptedGeometry)this.rearTurnKick.cancelContactHold();
      return { visible: false, ready: this.announced, guard: false, legs: 'feet', ...(this.rearTurnKick.contactHold()?{rearTurnContactHold:true}:{}),...(acceptedGeometry?{rearTurnStrike:true}:{}),
        events: acceptedGeometry&&rearKick?[{type:'attack',name:'kick_'+rearKick,timestamp:now,humanId:'human-0',confidence:.85,payload:{side:rearKick,subtype:'kick'}}]:[] };
    }

    const closeHorizontal=unsupportedCloseHorizontalTorso(sample)||
      (now>this.closeHorizontalAt&&now-this.closeHorizontalAt<=120&&unsupportedCloseHorizontalTorso(sample,true));
    const croppedFeet=unsupportedCloseFootCrop(sample);
    if(unsupportedInvertedTorso(sample)||closeHorizontal||croppedFeet){
      // Revoke warm readiness immediately. Unlike a fleeting missing wrist,
      // this contradictory full-body pose must not inherit a previously
      // released camera admission or continue emitting motions.
      this.interrupt();
      if(closeHorizontal)this.closeHorizontalAt=now;
      return {visible:false,ready:false,guard:false,legs:'feet',events:[],invalidFullGeometry:true,...(croppedFeet?{closeFullCrop:true}:{})};
    }
    this.closeHorizontalAt=-Infinity;
    if(this.supportedHorizontal.update(sample,now)){
      this.announced=false;
      this.resetObservation(false);
      this.lastGood=now;
      return {visible:true,ready:false,guard:false,legs:'stand',events:[],supportedHorizontal:true};
    }
    if (now - this.lastGood >= MAX_CAPTURE_GAP_MS) this.resetObservation(now-this.lastGood<PAUSE_GAP_MS);
    this.invertedArmFrames.push(sample);if(this.invertedArmFrames.length>3)this.invertedArmFrames.shift();
    this.proneArm.update(sample,now);this.supportTransition.update(sample,now);this.reclinedArm.update(sample,now);
    if (!this.frames) this.since = now;
    this.foundTrack=true;
    this.frames++;
    this.lastGood = now;
    const pairedGuard=this.pairedGuard.update(sample,now);
    const rearwardPair=this.rearwardPair.update(sample,now);
    const lowRhythm=this.lowArmRhythm.update(sample,now);
    const hanging=this.lowArmTranslation.update(sample,now);
    const legs = this.legs.update(sample, now);
    if(legs.event?.type==='attack'){if(this.rearTurnKick.suppressNormal(now))legs.event=undefined;else this.rearTurnKick.normalLeg(now);}
    const legWarm=this.announced&&this.frames>=4&&now-this.since>=WARMUP_MS;
    const hinged=this.hingedLeg.update(sample,now,legWarm&&!legs.event&&legs.status!=='feet');
    if(legs.event?.type==='attack'){
      const side=legs.event.payload.side;
      if(legWarm&&legs.event.name.startsWith('kick_')&&(side==='left'||side==='right'))this.hingedLeg.normalLeg(sample,now,side);
    }else if(hinged){
      this.legs.reserveObservedHingedExtension(now);
      this.rearTurnKick.normalLeg(now);
      legs.event={type:'attack',name:'kick_'+hinged,timestamp:now,humanId:'human-0',confidence:.85,payload:{side:hinged,subtype:'kick'}};
      legs.active=true;legs.reserveReturn=true;
    }
    const splitLanding=this.splitLanding.update(sample,now);
    // Once an actual high leg has been observed with a cropped support,
    // don't let the next out-of-frame lower-body swing become a punch.
    // A fully measured floor/quiet stance ends this extra uncertainty.
    if(legs.croppedHigh)this.croppedHighRecoveryUntil=now+2500;
    const j0=sample.joints;
    if(now<this.croppedHighRecoveryUntil&&!legs.active&&legs.status==='ready'&&SIDES.every(side=>
      visible(j0[`${side}_knee`],.55)&&visible(j0[`${side}_ankle`],.55)))this.croppedHighRecoveryUntil=-Infinity;
    const lowerBodyLost=now<this.croppedHighRecoveryUntil&&!!sample.worldJoints&&
      (j0.left_hip.raw.y+j0.right_hip.raw.y)*.5>.70&&
      SIDES.every(side=>!visible(j0[`${side}_knee`],.48)&&!visible(j0[`${side}_ankle`],.51));
    if(lowerBodyLost)this.legArmReturn={left:true,right:true};
    this.evidence.update(sample,now);
    const observedTurnStraight=this.turnStraight.update(sample,now);
    // Discard candidate arm trajectories from an actually measured leg
    // reservation; otherwise a delayed balancing-arm strike can leak
    // through immediately after the leg's recovery.
    if(sample.worldJoints&&(legs.active||lowerBodyLost)){
      const j=sample.joints,hip=(j.left_hip.raw.y+j.right_hip.raw.y)*.5;
      const sy=hip-(j.left_shoulder.raw.y+j.right_shoulder.raw.y)*.5;
      if(legs.fastSide||legs.reserveReturn||legs.croppedHigh||sample.imageAspect&&sideLegReservation(j,hip,Math.max(.065,sy),sample.imageAspect))
        this.legArmReturn={left:true,right:true};
      if(this.legArmReturn.left||this.legArmReturn.right)this.evidence.discardLegMotion(now);
    }
    if(!legs.active&&!lowerBodyLost)for(const side of SIDES){
      if(this.legArmReturn[side]&&this.evidence.isPostLegResting(side,now)){
        this.legArmReturn[side]=false;this.evidence.rearmStable(side,now);
      }
    }
    // Invalid coordinates on a single joint must not poison the runtime's
    // smoothing history indefinitely, or disable the other visible limbs.
    let joints = sample.joints;
    for (const name of JOINT_NAMES) {
      const { raw, confidence } = sample.joints[name];
      if (Number.isFinite(raw.x) && Number.isFinite(raw.y) && Number.isFinite(raw.z) && Number.isFinite(confidence)) {
        this.lastFinite[name] = raw;
        continue;
      }
      if (joints === sample.joints) joints = { ...joints };
      joints[name] = { raw: this.lastFinite[name] ?? sample.joints.left_hip.raw, confidence: 0 };
    }
    const human = this.runtime.update(joints === sample.joints ? sample : { ...sample, joints });
    const motion = this.motion.analyze(human);
    this.runtime.classifyState(human, motion);
    for (const side of SIDES) {
      if (visible(sample.joints[`${side}_wrist`], 0.43)) {
        if (!this.wristFrames[side]) this.wristSince[side] = now;
        this.wristFrames[side]++;
        // A fist that reappears already outstretched is not a new punch.
        if(this.armReturn[side] && this.wristFrames[side]>=2) {
          const wrist=sample.joints[`${side}_wrist`].raw, shoulder=sample.joints[`${side}_shoulder`].raw;
          const chest=Math.max(.075, sample.joints[`${side}_hip`].raw.y-shoulder.y);
          if(this.evidence.isResting(side,now)){this.armReturn[side]=false;this.evidence.rearmStable(side,now);}
          else if(wrist.z-shoulder.z>-.11*chest && wrist.y>shoulder.y-.10*chest&&!this.evidence.blocksScalarReturn(side))this.armReturn[side]=false;
        }
      } else {
        if(this.wristFrames[side]>=3)this.armReturn[side]=true;
        this.wristFrames[side] = 0;
      }
    }

    if (visible(sample.joints.nose, 0.42)) {
      if (!this.noseFrames) this.noseSince = now;
      this.noseFrames++;
    } else this.noseFrames = 0;

    // Build clean baselines first, without consuming gesture triggers.
    if (this.frames < 4 || now - this.since < WARMUP_MS) {
      this.dodge.update(sample.joints,now,false);
      return { visible: true, ready: this.announced, guard: false, legs: legs.status, ...(this.rearTurnKick.contactHold()?{rearTurnContactHold:true}:{}),events: [] };
    }

    this.announced = true;
    const wristReady = (side: typeof SIDES[number]) =>
      this.wristFrames[side] >= 4 && now - this.wristSince[side] >= WARMUP_MS;
    const bothWrists = SIDES.every(wristReady);
    const armReady=(side:typeof SIDES[number])=>wristReady(side)&&!this.armReturn[side]&&!this.legArmReturn[side];
    const returnPulse=(side:typeof SIDES[number])=>wristReady(side)&&this.armReturn[side]&&
      !this.legArmReturn[side]&&!this.pushLatched&&!legs.active&&legs.status==='ready'&&(this.evidence.confirmsFullTrackingReturnPulse(side)||this.evidence.confirmsSparseUppercutReturn(side)||this.evidence.confirmsSparseRearStraightReturn(side));
    const noseReady = this.noseFrames >= 4 && now - this.noseSince >= WARMUP_MS;
    // Let normal duck/slip work with unready gloves; only suppress the
    // downward bob of a cropped-side recovery while both observed feet
    // are actually still at different heights.
    const lj=sample.joints.left_ankle,rj=sample.joints.right_ankle;
    const legScale=Math.max(.065,(sample.joints.left_hip.raw.y+sample.joints.right_hip.raw.y-
      sample.joints.left_shoulder.raw.y-sample.joints.right_shoulder.raw.y)*.5);
    const recoveringSide=(this.legArmReturn.left||this.legArmReturn.right)&&
      visible(lj,.51)&&visible(rj,.51)&&Math.abs(lj.raw.y-rj.raw.y)>.25*legScale;
    const dodge = noseReady && !legs.active && !recoveringSide && !this.evidence.isBilateralExercise(now)
      ? this.dodge.update(sample.joints,now,true) : undefined;
    const sweeps = {
      left:this.sweeps.left.update(sample.joints,now,armReady('left') && !legs.active),
      right:this.sweeps.right.update(sample.joints,now,armReady('right') && !legs.active)
    };
    const { left_wrist, right_wrist } = human.skeleton.joints;
    const bothRising = bothWrists && left_wrist.velocity.y > 1.3 && right_wrist.velocity.y > 1.3
      && Math.abs(left_wrist.velocity.y - right_wrist.velocity.y) < 1.6;
    const outward = Math.sign(sample.joints.left_shoulder.raw.x - sample.joints.right_shoulder.raw.x);
    // Widening the guard and bringing both raised gloves back together are
    // stance adjustments, not two simultaneous uppercuts or hooks.
    const bothClosing = bothWrists && motion.handRaise.left > -.12 && motion.handRaise.right > -.12
      && left_wrist.velocity.x * outward < -.65 && right_wrist.velocity.x * outward > .65
      && Math.abs(left_wrist.velocity.x + right_wrist.velocity.x) < 1.6;
    const adjustingGuard = bothRising || bothClosing;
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
      if (event.name === 'stab') return SIDES.every(armReady) && !adjustingGuard && !legs.active
        && left_wrist.velocity.z < -1.1 && right_wrist.velocity.z < -1.1;
      const side = event.payload.side;
      if (event.type !== 'attack' || (side !== 'left' && side !== 'right')) return true;
      if (event.name.startsWith('punch_')) {
        const wrist=sample.joints[`${side}_wrist`].raw, shoulder=sample.joints[`${side}_shoulder`].raw;
        // Reach alone can increase while raising/lowering the arm. A jab is forward.
        if (wrist.z-shoulder.z>-.13*scale || human.skeleton.joints[`${side}_wrist`].velocity.z>-.64) return false;
      }
      return armReady(side) && !adjustingGuard && !legs.active && !sweeps[side].reserve;
    });

    for (const side of SIDES) {
      if (!armReady(side) || adjustingGuard || legs.active) {
        this.sweeps[side].reset();
        for (const rule of this.armRules[side]) rule.reset();
      } else if (!this.pushLatched && sweeps[side].event) events.push(sweeps[side].event);
    }
    if (!bothWrists) this.block.reset();
    if (!noseReady || legs.active || recoveringSide || this.evidence.isBilateralExercise(now)) this.dodge.reset();
    if (dodge) events.push(dodge);
    if(this.evidence.available){
      for(let i=events.length-1;i>=0;i--){
        const e=events[i],side=e.payload.side;
        if(e.type!=='attack')continue;
        if(e.name==='stab'){if(!this.evidence.canPush())events.splice(i,1);continue;}
        if(side==='left'||side==='right'){
          // Only explicit strong frontal-straight evidence can overrule
          // the 2D hook cue. The fallback below emits the canonical punch.
          const sparseKind=this.evidence.confirmedSparseKind(side);
          if(!this.evidence.canHit(side)||e.name.startsWith('hook_')&&this.evidence.confirmsStraight(side)||sparseKind&&e.name!==`${sparseKind}_${side}`)events.splice(i,1);
        }
      }
      if((!adjustingGuard||this.evidence.hasObservedFrontalPush())&&!legs.active&&!events.some(e=>e.name==='stab')){
        for(const e of this.evidence.fallback(now,{left:armReady('left')||returnPulse('left'),right:armReady('right')||returnPulse('right')})){
          if(e.name==='stab'||!events.some(x=>x.type==='attack'&&x.payload.side===e.payload.side))events.push(e);
        }
      }
    }


    // A separately measured camera-axis straight has a legitimate compact
    // return even while the ordinary image-relative arm gate is held.
    if(observedTurnStraight&&wristReady(observedTurnStraight)&&!this.legArmReturn[observedTurnStraight]&&!this.pushLatched&&
      !legs.active&&legs.status!=='feet'&&!lowerBodyLost&&!adjustingGuard&&!events.some(e=>e.type==='attack')){
      events.push({type:'attack',name:'punch_'+observedTurnStraight,timestamp:now,humanId:'human-0',confidence:.86,payload:{side:observedTurnStraight,power:.86,subtype:'punch'}});
    }
    // One rising forearm can satisfy both an outward punch and an uppercut.
    // Prefer the specific gesture for that limb; simultaneous different limbs stay valid.
    const isArm = (event: GameEvent) => event.type === 'attack';
    const armPriority = (event: GameEvent) => event.name.startsWith('uppercut_') ? 3
      : event.name.startsWith('hook_') ? 2 : event.name.startsWith('slash_') ? 1 : 0;
    const arms = events.filter(e=>isArm(e)&&!((e.payload.side==='left'||e.payload.side==='right')&&this.proneArm.blocksLowAngle(e.payload.side))&&!splitLanding&&!((e.payload.side==='left'||e.payload.side==='right')&&e.name.startsWith('uppercut_')&&rearwardPair[e.payload.side])&&!(pairedGuard&&e.name.startsWith('hook_'))&&!lowRhythm&&!(e.name.startsWith('punch_')&&(e.payload.side==='left'||e.payload.side==='right')&&hanging[e.payload.side])&&!(e.name.startsWith('punch_')&&(e.payload.side==='left'||e.payload.side==='right')&&(this.proneArm.blocks(e.payload.side)||this.reclinedArm.blocks(e.payload.side)))).sort((a, b) => armPriority(b) - armPriority(a) || b.confidence - a.confidence);
    const accepted = new Set<GameEvent>();
    const push = arms.find(event => event.name === 'stab');
    if (push && SIDES.every(side => now >= this.nextArmAt[side])) {
      // A bilateral action consumes both arm slots, including any overlapping jabs
      // that may only surface in the next video frame.
      accepted.add(push);
      this.pushLatched = !this.evidence.available;
      for (const side of SIDES) {this.nextArmAt[side] = now + 205;this.evidence.consume(side,now,false);}
    } else {
      for (const event of arms) {
        if (event.name === 'stab') continue;
        const side = event.payload.side;
        if (side === 'left' || side === 'right') {
          if (now < this.nextArmAt[side]) continue;
          if(event.name.startsWith('uppercut_')&&this.hingedLeg.recovering(side)&&this.evidence.rearwardRecoveryArm(side)){
            this.evidence.discardPinnedScaleAssociation(side);this.sweeps[side].reset();for(const rule of this.armRules[side])rule.reset();continue;
          }
          if(event.name.startsWith('uppercut_')&&observedInvertedWeakArmLift(this.invertedArmFrames,side)){
            this.evidence.discardPinnedScaleAssociation(side);this.sweeps[side].reset();for(const rule of this.armRules[side])rule.reset();continue;
          }
          if(event.name.startsWith('punch_')&&this.evidence.reserveOppositeGuardScaleRebound(side,now)){
            this.sweeps[side].reset();for(const rule of this.armRules[side])rule.reset();continue;
          }
          if(/^(punch|uppercut|hook)_/.test(event.name)&&this.evidence.reserveObservedReciprocalWave(side,now,event.name.startsWith('hook_'))){
            this.sweeps[side].reset();for(const rule of this.armRules[side])rule.reset();continue;
          }
          if(/^(punch|uppercut)_/.test(event.name)&&this.supportTransition.blocks(side,event.name.startsWith('uppercut_')?'uppercut':'punch')){
            this.evidence.discardPinnedScaleAssociation(side);this.sweeps[side].reset();for(const rule of this.armRules[side])rule.reset();continue;
          }
          if(/^(slash|punch|uppercut)_/.test(event.name)&&this.evidence.reserveObservedBalanceArm(side,event.name.startsWith('slash_')?'slash':event.name.startsWith('uppercut_')?'uppercut':'punch',now)){
            this.sweeps[side].reset();for(const rule of this.armRules[side])rule.reset();continue;
          }
          if(/^(hook|punch)_/.test(event.name)&&this.evidence.reserveObservedNonStrike(side,event.name.startsWith('hook_')?'hook':'punch',now)){
            this.sweeps[side].reset();for(const rule of this.armRules[side])rule.reset();continue;
          }
          if(event.name.startsWith('punch_')&&this.evidence.distantLowPairedVerticalFold(side)){
            this.evidence.discardPinnedScaleAssociation(side);
            this.sweeps[side].reset();for(const rule of this.armRules[side])rule.reset();
            continue;
          }
          if(event.name.startsWith('hook_')&&this.evidence.distantOrdinaryHook(side))continue;
          this.nextArmAt[side] = now + 205;
          if(returnPulse(side)&&(event.name===`punch_${side}`||event.name===`uppercut_${side}`&&this.evidence.confirmsSparseUppercutReturn(side)))this.armReturn[side]=false;
          this.evidence.consume(side,now);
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

  /** Read-only diagnostics for offline parity and missed-action analysis. */
  diagnosticSnapshot(now:number){
    return {warmed:this.frames>=4&&now-this.since>=WARMUP_MS,
      croppedHighRecovery:now<this.croppedHighRecoveryUntil,
      arms:Object.fromEntries(SIDES.map(side=>[side,{
        tracking:this.wristFrames[side]>=4&&now-this.wristSince[side]>=WARMUP_MS,
        returnRequired:this.armReturn[side],legReturnRequired:this.legArmReturn[side],
        cooldown:now<this.nextArmAt[side],observations:this.wristFrames[side]
      }])),evidence:this.evidence.diagnosticSnapshot(now)};
  }

  private resetObservation(shortGap:boolean): void {
    this.hingedLeg.reset();
    this.invertedArmFrames=[];
    this.turnStraight.reset();
    // Do not reinterpret a held side slip's return as a new opposite dodge
    // when one slow camera interval interrupted tracking.
    if(shortGap)this.dodge.interrupt();else this.dodge.reset();
    this.pairedGuard.reset();
    this.splitLanding.reset();
    this.rearwardPair.reset();
    this.lowArmRhythm.reset();
    this.lowArmTranslation.reset();
    this.proneArm.reset();this.supportTransition.reset();this.reclinedArm.reset();
    if (!this.frames) return;
    this.frames = 0;
    if(this.foundTrack) this.armReturn={left:true,right:true};
    this.legArmReturn={left:false,right:false};
    this.croppedHighRecoveryUntil=-Infinity;
    this.pushLatched = false;
    this.evidence.reset();
    this.noseFrames = 0;
    this.legs.reset();
    for (const k of JOINT_NAMES) delete this.lastFinite[k];
    this.runtime.reset();
    this.motion.reset();
    this.arbiter.reset();
    for (const side of SIDES)this.sweeps[side].reset();
    this.wristFrames = { left: 0, right: 0 };
  }
}
