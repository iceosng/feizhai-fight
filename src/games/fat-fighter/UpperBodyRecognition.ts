import {ObservedCroppedFaceTurn} from './ObservedCroppedFaceTurn';
import {ObservedForeshortenedTurnStraight} from './ObservedForeshortenedTurnStraight';
import {SupportedArmTransition} from './SupportedArmTransition';
import {OrdinarySupportEvidence} from './OrdinarySupportEvidence';
import {ReclinedStillArm} from './ReclinedStillArm';
import {ProneArmTransport} from './ProneArmTransport';
import { UpperRearwardArmEvidence } from './UpperRearwardArmEvidence';
import {UpperLateralTransport} from './UpperLateralTransport';
import {UpperStaticPalmCorrection} from './UpperStaticPalmCorrection';
import {UpperPinnedHandTransport} from './UpperPinnedHandTransport';
import { Arbiter } from '../../core/interaction/Arbiter';
import { BlockRecognizer } from '../../core/interaction/BlockRecognizer';
import { PunchRecognizer } from '../../core/interaction/PunchRecognizer';
import { StabRecognizer } from '../../core/interaction/StabRecognizer';
import { UppercutRecognizer } from '../../core/interaction/UppercutRecognizer';
import type { PoseSample } from '../../core/runtime/HumanRuntime';
import { JOINT_NAMES, type GameEvent, type Human, type JointMap, type Motion, type RecognitionResult, type Vec3 } from '../../core/types';
import { dist, emaVec, len, scale, sub, vec } from '../../core/math';
import { BodySweeps, bodyFacingAway } from './BodyGestures';
import type { BodyFrame } from './BodyRecognition';
import { BODY_SIDES as SIDES, bodyPointVisible as visible } from './BodyLegs';
import type { MotionTeacher } from './PersonalMotionModel';
import { ArmMotionEvidence } from './ArmMotionEvidence';
import { UpperProfileStraight } from './UpperProfileStraight';
import { ObservedSideStraight } from './ObservedSideStraight';
import { UpperTorso, UPPER_JOINTS, type UpperReference } from './PoseProfile';

type Side = typeof SIDES[number];
const frame=(v=false,r=false):BodyFrame=>({visible:v,ready:r,guard:false,legs:'disabled',events:[]});
const WINDOW=180;
const WARM=90;

/** Seated evasions: compare the head to a quiet shoulder/face baseline. No
 * simulated pelvis, squat classifier or leg velocity enters this calculation. */
type SlipBaseline={x:number;y:number;shoulders:number;relativeX:number};
type SlipObservation={x:number;y:number;t:number;shoulders:number;centerX:number;unit:number};
type HeldSlip={baseline:SlipBaseline;last:SlipObservation;sign:number};
export class UpperSlip {
  private baseline?:SlipBaseline;
  private last?:SlipObservation;
  private heldSign=0;
  private dipFrames=0;
  private movedAt=-Infinity;
  private usedAt=-Infinity;
  private armed=true;
  reset(){this.baseline=this.last=undefined;this.movedAt=-Infinity;this.armed=true;this.dipFrames=0;this.heldSign=0;}
  // A single slightly late but valid same-pose observation must still
  // restart recognition. Preserve only an already-fired lateral return
  // reservation, never velocity, a candidate, or input-ready state.
  heldAcrossGap(now:number):HeldSlip|undefined {
    const b=this.baseline,p=this.last;
    if(this.armed||!this.heldSign||!b||!p||now-p.t<180||now-p.t>230||
      (p.x-b.x)*this.heldSign<.24*p.unit)return;
    return {baseline:{...b},last:{...p},sign:this.heldSign};
  }
  resumeHeld(hold:HeldSlip|undefined,head:Vec3,ref:UpperReference,now:number):boolean {
    if(!hold)return false;
    const p=hold.last,{center,unit}=ref,x=head.x-.52*center.x;
    // Corroborated head AND torso continuity at the same scale. A real
    // null/interrupt or scene cut never passes a reservation here.
    if(now-p.t<180||now-p.t>230||unit/p.unit<.85||unit/p.unit>1.18||
      Math.abs(x-p.x)>.10*unit||Math.abs(head.y-p.y)>.10*unit||
      Math.abs(center.x-p.centerX)>.10*unit||Math.abs(center.y-p.shoulders)>.10*unit)return false;
    this.baseline={...hold.baseline};this.last={x,y:head.y,t:now,shoulders:center.y,centerX:center.x,unit};
    this.armed=false;this.heldSign=hold.sign;this.movedAt=-Infinity;this.dipFrames=0;
    return true;
  }
  update(head:Vec3, ref:UpperReference, now:number, armed:boolean, lateralTransport=false):GameEvent|undefined {
    const {center,unit}=ref;
    const x=head.x-.52*center.x,y=head.y,relativeX=head.x-center.x;
    if(!this.baseline||!this.last){
      this.baseline={x,y,shoulders:center.y,relativeX};this.last={x,y,t:now,shoulders:center.y,centerX:center.x,unit};return;
    }
    const b=this.baseline;
    const elapsed=Math.max(.012,(now-this.last.t)/1000);
    const vx=(x-this.last.x)/unit/elapsed,vy=(y-this.last.y)/unit/elapsed;
    const dx=(x-b.x)/unit,dy=(y-b.y)/unit,shoulderDrop=(center.y-b.shoulders)/unit;
    const speed=Math.hypot(vx,vy);
    const previous=this.last.t;
    if(vy>.55&&(center.y-this.last.shoulders)>.012*unit)this.dipFrames++;
    else if(vy<-.14||elapsed>.15||Math.abs(vy)<.32)this.dipFrames=0;
    this.last={x,y,t:now,shoulders:center.y,centerX:center.x,unit};
    if(Math.abs(dx)<.13&&Math.abs(dy)<.15&&speed<.66){
      this.armed=true;this.heldSign=0;this.movedAt=-Infinity;
      b.x+=(x-b.x)*.12;b.y+=(y-b.y)*.12;b.shoulders+=(center.y-b.shoulders)*.12;b.relativeX+=(relativeX-b.relativeX)*.12;
      return;
    }
    if(speed>.77&&!Number.isFinite(this.movedAt))this.movedAt=previous;
    // A slow adjustment in a chair becomes the new baseline, not an evade.
    if(now-this.movedAt>520&&speed<.38&&this.armed){
      this.baseline={x,y,shoulders:center.y,relativeX};this.movedAt=-Infinity;return;
    }
    if(!armed||!this.armed||now-this.usedAt<420||now-this.movedAt>430)return;
    const dip=this.dipFrames>=2&&dy>.23&&shoulderDrop>.065&&vy>.65;
    const slip=(relativeX-b.relativeX)*Math.sign(dx)>.085*unit&&Math.abs(dx)>.24&&dx*vx>0&&Math.abs(vx)>.76&&Math.abs(shoulderDrop)<.15&&Math.abs(dy)<.22;
    if(!dip&&!slip)return;
    this.armed=false;this.heldSign=dip?0:Math.sign(dx);this.usedAt=now;
    // Keep the existing held-return reservation: re-centering here would
    // turn the same ordinary translation's later return into a new slip.
    if(slip&&!dip&&lateralTransport)return;
    return {type:'gesture',name:'dodge',timestamp:now,humanId:'human-0',confidence:.86,
      payload:{direction:dip?'down':dx>0?'left':'right'}};
  }
}

// The second pulse may end in a real shoulder turn during its authored
// contact animation. Preserve only that already accepted short presentation,
// never a new attack/guard or stale subject. These are measured image/world
// anchors, not a synthetic profile pose or a widened recognition threshold.
type RepeatRecoveryObservation={at:number;sourceAt?:number;center:{x:number;y:number};nose:{x:number;y:number};span:number};
export function repeatRecoveryObservation(sample:PoseSample,now:number,unit:number):RepeatRecoveryObservation|undefined{
  const {joints:j,worldJoints:w}=sample;
  const sourceAt=sample.observationTime;
  if(!w||sample.observationTimeInvalid||sourceAt!==undefined&&!Number.isFinite(sourceAt)||
    !Number.isFinite(now)||!Number.isFinite(unit)||unit<.085||bodyFacingAway(j,unit)||
    !visible(j.nose,.85)||!visible(j.left_eye,.75)||!visible(j.right_eye,.75)||
    !SIDES.every(s=>['shoulder','elbow','wrist'].every(part=>{
      const key=`${s}_${part}` as keyof typeof j;
      return visible(j[key],.80)&&w[key]?.confidence>=.80&&Object.values(w[key].raw).every(Number.isFinite);
    })))return;
  const l=j.left_shoulder.raw,r=j.right_shoulder.raw,n=j.nose.raw;
  const span=dist(w.left_shoulder.raw,w.right_shoulder.raw);
  if(span<.15||span>.75)return;
  return {at:now,sourceAt,center:{x:(l.x+r.x)*.5,y:(l.y+r.y)*.5},nose:{x:n.x,y:n.y},span};
}
export function repeatRecoveryContinuous(start:RepeatRecoveryObservation,previous:RepeatRecoveryObservation,current:RepeatRecoveryObservation){
  const elapsed=current.at-start.at,gap=current.at-previous.at;
  if(!Number.isFinite(elapsed)||gap<10||gap>70||elapsed>175||elapsed<=0||
    [start,previous,current].some(o=>!Object.values(o.center).every(Number.isFinite)||
      !Object.values(o.nose).every(Number.isFinite)||!Number.isFinite(o.span)||
      (o.sourceAt!==undefined)!==(start.sourceAt!==undefined)))return false;
  if(start.sourceAt!==undefined){
    const srcGap=current.sourceAt!-previous.sourceAt!,srcElapsed=current.sourceAt!-start.sourceAt;
    if(!Number.isFinite(srcGap)||srcGap<15||srcGap>65||Math.abs(srcGap-gap)>35||
      srcElapsed>175||srcElapsed<=0||Math.abs(srcElapsed-elapsed)>45)return false;
  }else if(gap<20||gap>55)return false;
  const delta=(a:{x:number;y:number},b:{x:number;y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
  return current.span/previous.span>=.82&&current.span/previous.span<=1.22&&
    current.span/start.span>=.78&&current.span/start.span<=1.28&&
    delta(current.center,previous.center)<.072&&delta(current.nose,previous.nose)<.050&&
    delta(current.center,start.center)<.14&&delta(current.nose,start.nose)<.12;
}
type RepeatRecovery={start:RepeatRecoveryObservation;previous:RepeatRecoveryObservation;unit:number;turned:boolean};

type Arm={count:number;since:number;returnRequired:boolean;next:number};
const arm=():Arm=>({count:0,since:0,returnRequired:false,next:-Infinity});
/** Standalone boxing strategy: upper landmarks only. Shares event names and
 * rule primitives with the game, but no full-body recognition or state. */
export class UpperBodyRecognition {
  private readonly torso=new UpperTorso();
  private readonly rearwardSwing=new UpperRearwardArmEvidence();
  private readonly profileStraight=new UpperProfileStraight();
  private readonly observedSide=new ObservedSideStraight();
  private readonly croppedFaceTurn=new ObservedCroppedFaceTurn();
  private readonly turnStraight=new ObservedForeshortenedTurnStraight();
  private readonly useProfileStraight:boolean;
  private profileUnit?:number;
  private profileRenderUnit?:number;
  private profileUnitAt=-Infinity;
  private lastNormalReady=-Infinity;
  private readonly lateralTransport=new UpperLateralTransport();
  private readonly pinnedHand=new UpperPinnedHandTransport();
  private readonly staticPalm=new UpperStaticPalmCorrection();
  private readonly proneArm=new ProneArmTransport();
  private readonly supportTransition=new SupportedArmTransition();
  private readonly ordinarySupport=new OrdinarySupportEvidence();
  private readonly reclinedArm=new ReclinedStillArm();
  private readonly slip=new UpperSlip();
  private readonly guard=new BlockRecognizer({raise:.035,speed:1.65,settleMs:115});
  private readonly push=new StabRecognizer();
  private readonly arbiter=new Arbiter();
  private readonly arms={left:arm(),right:arm()};
  private readonly sweeps={left:new BodySweeps('left'),right:new BodySweeps('right')};
  private readonly cues={left:[new PunchRecognizer('left'),new UppercutRecognizer('left')],
    right:[new PunchRecognizer('right'),new UppercutRecognizer('right')]};
  private previous:JointMap|undefined;
  private lastGood=-Infinity;
  private started=-Infinity;
  private count=0;
  private faceFrames=0;
  private faceSince=0;
  private pushLatched=false;
  private evidence:ArmMotionEvidence;
  private pendingGuard?:RecognitionResult;
  private reference?:UpperReference;
  private repeatRecovery?:RepeatRecovery;

  constructor(teacher?:MotionTeacher){
    this.evidence=new ArmMotionEvidence(true,teacher);
    // Respect an explicit personalized decision model, as in the shared
    // evidence profile fallback. Ordinary game camera uses this rule.
    this.useProfileStraight=!teacher;
    for(const rule of [...this.cues.left,...this.cues.right,this.push])this.arbiter.add(rule);
  }

  cameraAxisContactHold(){return this.turnStraight.contactHold();}
  prepareHeldGap(now:number){return this.slip.heldAcrossGap(now);}
  update(sample:PoseSample|null,now:number,observedHold?:HeldSlip):BodyFrame {
    const heldGap=observedHold??(sample&&now-this.lastGood>=WINDOW?this.slip.heldAcrossGap(now):undefined);
    if(now-this.lastGood>=WINDOW)this.reset();
    this.croppedFaceTurn.update(sample,now);
    const ref=sample?this.torso.measure(sample,now):null;
    const facing=!!sample&&!!ref&&!bodyFacingAway(sample.joints,ref.unit);
    let repeatHolding=false;
    if(this.repeatRecovery){
      const hold=this.repeatRecovery,obs=sample?repeatRecoveryObservation(sample,now,hold.unit):undefined;
      if(!obs||!repeatRecoveryContinuous(hold.start,hold.previous,obs)||ref&&!facing)this.repeatRecovery=undefined;
      else{
        hold.previous=obs;
        if(!ref&&sample&&Math.abs(sample.joints.left_shoulder.raw.x-sample.joints.right_shoulder.raw.x)<.039){
          hold.turned=true;
          // Clear all recognition candidates, not the already accepted
          // attack presentation. Re-check current genuine points each frame.
          this.reset(true);this.profileStraight.reset();
          const l=sample.joints.left_shoulder.raw,r=sample.joints.right_shoulder.raw;
          this.reference={center:{x:obs.center.x,y:obs.center.y,z:(l.z+r.z)*.5},unit:hold.unit};
          return frame(true,true);
        }
        repeatHolding=hold.turned;
      }
    }
    if(!sample||ref&&!facing){
      this.profileStraight.reset();this.observedSide.reset();this.profileUnit=this.profileRenderUnit=undefined;this.profileUnitAt=this.lastNormalReady=-Infinity;
    }
    if(!sample||ref&&!facing){this.turnStraight.reset();this.croppedFaceTurn.reset();}
    if(ref&&facing){this.profileUnit=ref.unit;this.profileUnitAt=now;}
    const turnStraight=this.useProfileStraight?this.turnStraight.update(ref&&!facing?null:sample,now):undefined;
    if(sample&&turnStraight&&this.profileUnit!==undefined&&now-this.lastNormalReady<=390&&now>=this.arms[turnStraight].next){
      this.reset();
      const l=sample.joints.left_shoulder.raw,r=sample.joints.right_shoulder.raw;
      this.reference={center:{x:(l.x+r.x)*.5,y:(l.y+r.y)*.5,z:(l.z+r.z)*.5},unit:this.profileUnit};
      this.arms[turnStraight].next=now+205;
      return {...frame(true,true),observedProfileStrike:true,cameraAxisTurnStrike:true,cameraAxisTurnContactHold:true,events:[{type:'attack',name:'punch_'+turnStraight,timestamp:now,humanId:'human-0',confidence:.86,payload:{side:turnStraight,power:.86,subtype:'punch'}}]};
    }
    if(turnStraight)this.turnStraight.cancelContactHold();
    // Follow-through alone does not change recognizer readiness, reset
    // normal tracking, or erase events. The adapter retains only a game
    // admission already accepted for this observed strike.
    // A briefly turned, one-glove close profile can have real visible
    // shoulders but virtually zero projected shoulder width. Use only the
    // narrow independent upper-body proof, never an invented pelvis or
    // previous wrist. A camera cut/null sample still clears everything.
    const profile=this.useProfileStraight?this.profileStraight.update(ref&&!facing?null:sample,now,now-this.profileUnitAt<=260?this.profileUnit:undefined,
      !ref&&now-this.lastNormalReady<=180&&SIDES.every(s=>now>=this.arms[s].next),facing):{active:false,attack:undefined};
    if(sample&&profile.active&&this.profileUnit!==undefined){
      this.reset();
      const l=sample.joints.left_shoulder.raw,r=sample.joints.right_shoulder.raw;
      if(profile.attack||this.profileRenderUnit===undefined)this.profileRenderUnit=this.profileUnit;
      this.reference={center:{x:(l.x+r.x)*.5,y:(l.y+r.y)*.5,z:(l.z+r.z)*.5},unit:this.profileRenderUnit};
      if(profile.attack){
        this.arms[profile.attack].next=now+205;
        return {...frame(true,true),events:[{type:'attack',name:'punch_'+profile.attack,timestamp:now,humanId:'human-0',
          confidence:.84,payload:{side:profile.attack,power:.84,subtype:'punch'}}]};
      }
      return frame(true,true);
    }
    const sidePulse=this.useProfileStraight?this.observedSide.update(ref&&!facing?null:sample,now,
      !ref&&this.profileUnit!==undefined&&now-this.profileUnitAt<=600&&now-this.lastNormalReady<=600&&SIDES.every(side=>now>=this.arms[side].next)):{active:false,attack:undefined};
    if(sample&&sidePulse.active&&this.profileUnit!==undefined){
      this.reset();
      const l=sample.joints.left_shoulder.raw,r=sample.joints.right_shoulder.raw;
      this.reference={center:{x:(l.x+r.x)*.5,y:(l.y+r.y)*.5,z:(l.z+r.z)*.5},unit:this.profileUnit};
      if(sidePulse.attack){this.arms[sidePulse.attack].next=now+205;return {...frame(true,true),observedProfileStrike:true,events:[{type:'attack',name:'punch_'+sidePulse.attack,timestamp:now,humanId:'human-0',confidence:.84,payload:{side:sidePulse.attack,power:.84,subtype:'punch'}}]};}
      return {...frame(true,true),observedProfileStrike:true};
    }
    this.profileRenderUnit=undefined;
    if(!sample||!ref||!facing){
      this.reset();
      return frame();
    }
    const {joints:raw}=sample;
    this.ordinarySupport.update(sample,now);
    this.pinnedHand.update(sample,now);this.staticPalm.update(sample,now);this.proneArm.update(sample,now);this.supportTransition.update(sample,now);this.reclinedArm.update(sample,now);
    if(heldGap&&visible(raw.nose,.55))this.slip.resumeHeld(heldGap,raw.nose.raw,ref,now);
    this.evidence.update(sample,now,{left:this.arms.left.returnRequired,right:this.arms.right.returnRequired});
    const rearwardSwing=this.rearwardSwing.update(sample,now);
    const dt=Math.max(1/120,Math.min(1/8,(now-this.lastGood)/1000));
    if(!this.count)this.started=now;
    this.lastGood=now;this.count++;this.reference=ref;
    const joints={} as JointMap;
    for(const name of JOINT_NAMES){
      const actual=UPPER_JOINTS.has(name)?raw[name]:undefined,old=this.previous?.[name];
      const confidence=actual&&visible(actual,.25)?actual.confidence:0;
      const local=confidence?{x:(actual!.raw.x-ref.center.x)/ref.unit,y:(ref.center.y-actual!.raw.y)/ref.unit,z:(actual!.raw.z-ref.center.z)/ref.unit}:old?.position??vec();
      const position=old&&old.confidence>0&&confidence?emaVec(old.position,local,.60):local;
      const velocity=old&&old.confidence>0&&confidence?emaVec(old.velocity,scale(sub(position,old.position),1/dt),.50):vec();
      joints[name]={name,position,raw:confidence?actual!.raw:vec(),velocity,confidence};
    }
    this.previous=joints;
    const human:Human={id:'human-0',skeleton:{joints,space:'body-normalized',timestamp:sample.timestamp,frame:sample.frame},
      centerOfMass:vec(),state:{name:'idle',since:this.started},metadata:{source:'upper-boxing',space:'body-normalized',confidence:1}};
    const motion:Motion={velocity:vec(),speed:0,acceleration:vec(),comVelocityY:0,comHeightDelta:0,legActivity:0,balance:0,
      handSpeed:{left:0,right:0},handReach:{left:0,right:0},handRaise:{left:0,right:0}};
    const tracking={left:false,right:false};
    const ready={left:false,right:false};
    for(const side of SIDES){
      const a=this.arms[side];
      const w=joints[`${side}_wrist`],s=joints[`${side}_shoulder`];
      motion.handSpeed[side]=len(w.velocity);motion.handReach[side]=dist(w.position,s.position);motion.handRaise[side]=w.position.y-s.position.y;
      if(visible(raw[`${side}_wrist`],.45)&&visible(raw[`${side}_elbow`],.41)){
        if(!a.count)a.since=now;
        a.count++;
        const wrist=raw[`${side}_wrist`].raw,shoulder=s.raw;
        if(a.returnRequired&&a.count>=2){
          if(this.evidence.isResting(side,now)){a.returnRequired=false;this.evidence.rearmStable(side,now);}
          else if(!this.evidence.usesCloseRest&&wrist.z-shoulder.z>-.11*ref.unit&&wrist.y>shoulder.y-ref.unit*.10)a.returnRequired=false;
        }
        tracking[side]=a.count>=3&&now-a.since>=WARM;
        // Only a measured compact three-observation pulse may admit a first
        // visible strike before ordinary warm-up; this is not general per-arm readiness.
        const shortPulse=a.count>=3&&now-a.since>=45&&this.evidence.confirmsShortVisiblePulse(side);
        ready[side]=(tracking[side]&&(!a.returnRequired||this.evidence.recoveredStraight(side)||this.evidence.confirmsSparseTrackingReturnPulse(side)||this.evidence.confirmsNearCadenceGuardPulse(side)||this.evidence.confirmsFarObliqueCompactPulse(side)||this.evidence.confirmsSparseUppercutReturn(side)||this.evidence.confirmsSparseRearStraightReturn(side)))||shortPulse;
      }else{
        if(a.count>=3)a.returnRequired=true;
        a.count=0;
      }
    }
    const hasFace=visible(raw.nose,.48);
    if(hasFace){if(!this.faceFrames)this.faceSince=now;this.faceFrames++;}
    else{this.faceFrames=0;this.slip.reset();}
    const warmed=this.count>=4&&now-this.started>=WARM;
    const faceReady=this.faceFrames>=4&&now-this.faceSince>=WARM;
    const exercise=this.evidence.isBilateralExercise(now);
    if(exercise)this.slip.reset();
    const lateralTransport=this.lateralTransport.update(sample,now);
    const dodge=hasFace&&!exercise?this.slip.update(raw.nose.raw,ref,now,warmed&&faceReady,lateralTransport):undefined;
    // A held guard has its own confirmation window. Begin confirming a
    // visible, steady bilateral pose during camera warm-up; keep strikes
    // gated until their full baseline is stable after skipped frames.
    const bothShield=SIDES.every(side=>this.arms[side].count>=2);
    const block=bothShield?this.guard.recognize(human,motion):null;
    if(!bothShield)this.guard.reset();
    if(!this.guard.isHolding())this.pendingGuard=undefined;
    else if(block)this.pendingGuard=block;
    const canPlay=warmed&&(faceReady||tracking.left||tracking.right);
    if(repeatHolding)return frame(true,true);
    if(!canPlay)return frame(true);
    this.lastNormalReady=now;
    const lv=joints.left_wrist.velocity,rv=joints.right_wrist.velocity;
    const outward=Math.sign(raw.left_shoulder.raw.x-raw.right_shoulder.raw.x);
    // An elbow can be hidden behind a raised glove. Wrist symmetry still
    // identifies a guard adjustment even when that arm cannot attack.
    const wristsVisible=SIDES.every(side=>visible(raw[`${side}_wrist`],.45));
    const adjustingGuard=wristsVisible&&(lv.y>1.3&&rv.y>1.3&&Math.abs(lv.y-rv.y)<1.6
      || motion.handRaise.left>-.12&&motion.handRaise.right>-.12&&lv.x*outward<-.65&&rv.x*outward>.65&&Math.abs(lv.x+rv.x)<1.6);
    // Prefer arm gestures relative to shoulders, never image translation alone.
    for(const side of SIDES){
      if(!ready[side]||adjustingGuard){
        this.sweeps[side].reset();for(const r of this.cues[side])r.reset();
      }
    }
    if(!tracking.left||!tracking.right)this.push.reset();
    if(this.pushLatched&&tracking.left&&tracking.right&&SIDES.every(side=>raw[`${side}_wrist`].raw.z-raw[`${side}_shoulder`].raw.z>-.10*ref.unit))this.pushLatched=false;
    const sweeps=SIDES.map(side=>ready[side]&&!adjustingGuard?this.sweeps[side].update(raw,now,true,ref.unit):{reserve:false});
    const events=this.arbiter.step(human,motion).filter(event=>{
      if(this.pushLatched||adjustingGuard)return false;
      if(event.name==='stab')return ready.left&&ready.right&&lv.z<-1.15&&rv.z<-1.15;
      const side=event.payload.side as Side;
      if(side!=='left'&&side!=='right'||!ready[side]||sweeps[SIDES.indexOf(side)].reserve)return false;
      if(event.name.startsWith('punch_')){
        const w=raw[`${side}_wrist`].raw,s=raw[`${side}_shoulder`].raw;
        return w.z-s.z<-.16*ref.unit&&joints[`${side}_wrist`].velocity.z<-.68;
      }
      return true;
    });
    if(!this.pushLatched)for(const cue of sweeps)if('event' in cue&&cue.event)events.push(cue.event);
    if(this.evidence.available){
      for(let i=events.length-1;i>=0;i--){
        const e=events[i],side=e.payload.side;
        if(e.type!=='attack')continue;
        if(e.name==='stab'){if(!this.evidence.canPush())events.splice(i,1);continue;}
        if(side==='left'||side==='right'){
          // Only explicit strong frontal-straight evidence can overrule
          // the 2D hook cue. The fallback below emits the canonical punch.
          const sparseKind=this.evidence.confirmsCompactGuardStraightSubtype(side)?'punch':this.evidence.confirmedSparseKind(side);
          if(this.evidence.fastRepeatOf(side)!==undefined||!this.evidence.canHit(side)||e.name.startsWith('hook_')&&this.evidence.confirmsStraight(side)||sparseKind&&e.name!==`${sparseKind}_${side}`)events.splice(i,1);
        }
      }
      const observedPush=this.evidence.hasObservedFrontalPush();
      // A rapid rise of both wrists alone is not guard adjustment if
      // one remains a long, low arm and a distinct frontal straight is
      // measured. Only that arm may bypass this particular veto.
      const separated=adjustingGuard&&!observedPush?{left:ready.left&&this.evidence.hasObservedSeparatedGuardLift('left'),
        right:ready.right&&this.evidence.hasObservedSeparatedGuardLift('right')}:ready;
      if((!adjustingGuard||observedPush||separated.left||separated.right)&&!events.some(e=>e.name==='stab')){
        for(const e of this.evidence.fallback(now,separated)){
          if(e.name==='stab'||!events.some(x=>x.type==='attack'&&x.payload.side===e.payload.side))events.push(e);
        }
      }
    }

    // Two-arm push owns both arms; otherwise each arm can emit at most one action.
    const accepted=events.filter(e=>e.type!=='attack');
    const push=events.find(e=>e.name==='stab');
    if(push&&SIDES.every(side=>now>=this.arms[side].next)){
      accepted.push(push);this.pushLatched=!this.evidence.available;
      for(const side of SIDES){this.arms[side].next=now+205;this.evidence.consume(side,now,false);}
    }else for(const side of SIDES){
      // Only a proven second pulse referencing this hand's exact last
      // accepted event may override the recognition timer; ordinary
      // attacks retain 205ms, and both-arm moves never use the exception.
      const repeatOf=this.evidence.fastRepeatOf(side);
      if(now<this.arms[side].next&&(repeatOf===undefined||repeatOf!==this.arms[side].next-205))continue;
      if(events.some(e=>e.type==='attack'&&e.payload.side===side&&/^(punch|uppercut|hook)_/.test(e.name))&&this.evidence.reserveObservedReciprocalWave(side,now,events.some(e=>e.type==='attack'&&e.payload.side===side&&e.name.startsWith('hook_')))){
        this.sweeps[side].reset();for(const r of this.cues[side])r.reset();continue;
      }
      const balanceCandidate=events.find(e=>e.type==='attack'&&e.payload.side===side&&/^(slash|punch|uppercut)_/.test(e.name));
      if(balanceCandidate&&this.evidence.reserveObservedBalanceArm(side,balanceCandidate.name.startsWith('slash_')?'slash':balanceCandidate.name.startsWith('uppercut_')?'uppercut':'punch',now)){
        this.sweeps[side].reset();for(const r of this.cues[side])r.reset();continue;
      }
      const observedCandidate=events.find(e=>e.type==='attack'&&e.payload.side===side&&/^(hook|punch)_/.test(e.name));
      if(observedCandidate?.name.startsWith('punch_')&&this.croppedFaceTurn.blocks(side)){
        this.evidence.discardPinnedScaleAssociation(side);this.arms[side].returnRequired=true;this.sweeps[side].reset();for(const r of this.cues[side])r.reset();continue;
      }
      if(observedCandidate&&this.ordinarySupport.croppedDescent(side)){
        // New evidence of an ordinary excursion invalidates only this
        // arm's pending association, without an attack/cooldown.
        this.evidence.discardPinnedScaleAssociation(side);
        this.arms[side].returnRequired=true;
        this.sweeps[side].reset();for(const r of this.cues[side])r.reset();continue;
      }
      if(observedCandidate&&this.evidence.reserveObservedNonStrike(side,observedCandidate.name.startsWith('hook_')?'hook':'punch',now)){
        this.sweeps[side].reset();for(const r of this.cues[side])r.reset();continue;
      }
      if(events.some(e=>e.type==='attack'&&e.payload.side===side&&e.name.startsWith('punch_'))&&(this.evidence.oppositePinnedScalePunch(side)||this.evidence.oppositeReacquisitionGuardDrop(side))){
        this.evidence.discardPinnedScaleAssociation(side);
        this.sweeps[side].reset();for(const r of this.cues[side])r.reset();
        continue;
      }
      const priority=(e:GameEvent)=>/^(uppercut|hook|slash)_/.test(e.name)?1:0;
      const strike=events.filter(e=>e.type==='attack'&&e.payload.side===side&&(!this.arms[side].returnRequired||!this.evidence.confirmsSparseUppercutReturn(side)||e.name===`uppercut_${side}`)&&(!this.arms[side].returnRequired||!this.evidence.confirmsSparseRearStraightReturn(side)||e.name===`punch_${side}`)&&!this.proneArm.blocksLowAngle(side)&&
        (!/^(punch|hook)_/.test(e.name)||!this.evidence.lowReciprocalTransport(side))&&
        (!e.name.startsWith('hook_')||!this.evidence.lowPairedHookRetreat(side)&&!this.evidence.distantCrossedWristHook(side))&&
        (!e.name.startsWith('uppercut_')||!rearwardSwing)&&
        (!e.name.startsWith('punch_')||!this.evidence.lowPinnedWristTransport(side)&&!this.pinnedHand.blocks(side)&&!this.staticPalm.blocks(side)&&!this.proneArm.blocks(side)&&!this.reclinedArm.blocks(side)))
        .sort((a,b)=>priority(b)-priority(a)||b.confidence-a.confidence)[0];
      if(strike){
        if(/^(punch|uppercut)_/.test(strike.name)&&this.supportTransition.blocks(side,strike.name.startsWith('uppercut_')?'uppercut':'punch')){
          this.evidence.discardPinnedScaleAssociation(side);this.sweeps[side].reset();for(const r of this.cues[side])r.reset();continue;
        }
        if(typeof strike.payload.fastRepeatOf==='number'&&strike.payload.fastRepeatOf===repeatOf){
          const obs=repeatRecoveryObservation(sample,now,ref.unit);
          if(obs)this.repeatRecovery={start:obs,previous:obs,unit:ref.unit,turned:false};
        }
        if(this.evidence.recoveredStraight(side)||this.evidence.confirmsShortVisiblePulse(side)||this.evidence.confirmsSparseTrackingReturnPulse(side)||this.evidence.confirmsFarObliqueCompactPulse(side)||strike.name===`uppercut_${side}`&&this.evidence.confirmsSparseUppercutReturn(side)||strike.name===`punch_${side}`&&this.evidence.confirmsSparseRearStraightReturn(side))this.arms[side].returnRequired=false;
        accepted.push(strike);this.arms[side].next=now+205;this.evidence.consume(side,now);
      }
    }
    if(this.pendingGuard&&bothShield){
      accepted.push({...this.pendingGuard,timestamp:sample.timestamp,humanId:human.id,payload:this.pendingGuard.payload??{}});
      this.pendingGuard=undefined;
    }
    if(dodge)accepted.push(dodge);
    return {visible:true,ready:true,guard:bothShield&&this.guard.isHolding(),legs:'disabled',events:accepted};
  }

  /** Cheap advisory; does not expose candidates, alter evidence, or rearm. */
  armAvailability(now:number,metricExpected=false):NonNullable<BodyFrame['upperArms']>{
    const state=(side:Side)=>{
      const a=this.arms[side];
      const geometry=metricExpected?(this.evidence.hasCurrentMeasuredArm(side,now)?'measured':'missing'):'legacy';
      return {tracking:a.count>=3&&now-a.since>=WARM,returnRequired:a.returnRequired,geometry} as const;
    };
    return {left:state('left'),right:state('right')};
  }

  /** Optional diagnostic snapshots are consumed outside the real-time game loop. */
  diagnosticSnapshot(now:number){
    return {warmed:this.count>=4&&now-this.started>=WARM,
      faceReady:this.faceFrames>=4&&now-this.faceSince>=WARM,
      arms:Object.fromEntries(SIDES.map(side=>{
        const a=this.arms[side];
        return [side,{tracking:a.count>=3&&now-a.since>=WARM,returnRequired:a.returnRequired,
          cooldown:now<a.next,observations:a.count}];
      })),evidence:this.evidence.diagnosticSnapshot(now)};
  }

  avatar(sample:PoseSample):PoseSample|null {
    return this.reference?this.torso.avatar(sample,this.reference):null;
  }

  private reset(preserveRepeat=false){
    this.lateralTransport.reset();this.rearwardSwing.reset();this.pinnedHand.reset();this.staticPalm.reset();this.proneArm.reset();this.supportTransition.reset();this.ordinarySupport.reset();this.reclinedArm.reset();
    if(!preserveRepeat)this.repeatRecovery=undefined;
    if(!this.count)return;
    this.count=0;this.faceFrames=0;this.previous=undefined;this.reference=undefined;
    this.slip.reset();this.pushLatched=false;this.evidence.reset();this.pendingGuard=undefined;this.guard.reset();this.arbiter.reset();this.torso.reset();
    for(const side of SIDES){this.arms[side].returnRequired=true;this.arms[side].count=0;this.sweeps[side].reset();}
  }
}
