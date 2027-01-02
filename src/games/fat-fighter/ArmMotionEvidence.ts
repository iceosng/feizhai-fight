import type { PoseSample } from '../../core/runtime/HumanRuntime';
import type { MotionTeacher } from './PersonalMotionModel';
import type { GameEvent, Vec3 } from '../../core/types';
import { BODY_SIDES, bodyPointVisible } from './BodyLegs';
import {ProfileStraightCue} from './ProfileStraightCue';

type Side = typeof BODY_SIDES[number];
type Arm = {metric:Vec3; image:{x:number;y:number}; elbowImage:{x:number;y:number}; headScreen:number; borderY:number; elbow:number; projectedElbow:number; reach:number; screenSpan:number; rearmQuality:boolean; segments?:{upper:number;fore:number;confidence:number}; hipImage?:{x:number;y:number}; rawWrist?:{x:number;y:number}; rawShoulder?:{x:number;y:number}; seatedThigh?:true};
type Observation = {at:number; sourceAt?:number; sourceInvalid?:boolean; arms: Partial<Record<Side,Arm>>};
type Evidence = { observedFrontal?:true; recoveredFrontal?:true; shortVisiblePulse?:true; eligible:boolean; forward:boolean; depth:number; score:number; straightConfirmed?:boolean; sparseKindConfirmed?:boolean; fastRepeatOf?:number; kind:'punch'|'hook'|'uppercut'|'slash' };
const empty=():Evidence=>({eligible:false,forward:false,depth:0,score:0,kind:'punch'});
const dist=(a:Vec3,b:Vec3)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const sub=(a:Vec3,b:Vec3,unit=1):Vec3=>({x:(a.x-b.x)/unit,y:(a.y-b.y)/unit,z:(a.z-b.z)/unit});
const angle=(a:Vec3,b:Vec3,c:Vec3)=>{
  const p=sub(a,b),q=sub(c,b),denom=Math.hypot(p.x,p.y,p.z)*Math.hypot(q.x,q.y,q.z);
  return denom<.0001?NaN:Math.acos(Math.max(-1,Math.min(1,(p.x*q.x+p.y*q.y+p.z*q.z)/denom)))*180/Math.PI;
};

function measuredArmGeometry(a:Arm|undefined):a is Arm {
  return !!a?.rawWrist&&!!a.rawShoulder&&!!a.segments&&
    [a.elbow,a.projectedElbow,a.reach,a.screenSpan,a.borderY,
      a.metric.x,a.metric.y,a.metric.z,a.image.x,a.image.y,
      a.rawWrist.x,a.rawWrist.y,a.rawShoulder.x,a.rawShoulder.y,
      a.segments.upper,a.segments.fore,a.segments.confidence].every(Number.isFinite);
}

function measuredDelivery(frames:readonly Observation[],count:number,minGap:number,maxGap:number,minTotal:number,maxTotal:number,wallTotalTolerance=40){
  if(frames.length!==count)return false;
  const dt=frames[count-1].sourceAt!-frames[0].sourceAt!;
  return Number.isFinite(dt)&&dt>=minTotal&&dt<=maxTotal&&Math.abs(frames[count-1].at-frames[0].at-dt)<=wallTotalTolerance&&
    frames.every((f,i)=>!f.sourceInvalid&&Number.isFinite(f.at)&&Number.isFinite(f.sourceAt)&&
      (!i||(f.sourceAt!-frames[i-1].sourceAt!>=minGap&&f.sourceAt!-frames[i-1].sourceAt!<=maxGap&&
      f.at-frames[i-1].at>=12&&f.at-frames[i-1].at<=maxGap+35&&
      Math.abs(f.at-frames[i-1].at-(f.sourceAt!-frames[i-1].sourceAt!))<=35)));
}
function measuredPair(frames:readonly Observation[],side:Side){
  const other=side==='left'?'right':'left',a=frames.map(f=>f.arms[side]),b=frames.map(f=>f.arms[other]);
  return a.every(measuredArmGeometry)&&b.every(measuredArmGeometry)?{a:a as Arm[],b:b as Arm[],sign:side==='left'?1:-1}:undefined;
}
const measuredRange=(a:number[])=>Math.max(...a)-Math.min(...a);
/** Four native, contiguous paired observations of ordinary hand transport.
 * The active excursion must contradict a strike through independent image
 * trajectories, folded/settled joints and measured counterpart motion.
 * A veto only; never infer hand intent from a single pose or missing limb. */
export function observedConversationalFinish(frames:readonly Observation[],side:Side,kind:'punch'|'hook'|'uppercut'|'slash',peak:Arm,rest:Arm):boolean{
 if(!measuredDelivery(frames,4,60,74,190,215,35)||!measuredArmGeometry(peak)||!measuredArmGeometry(rest))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[r,m,h,p]=a,[u,v,w,q]=b,span=r.screenSpan;
 if(span<.25||span>.56||![...a,...b,peak,rest].every(x=>x.segments!.confidence>=.94&&x.screenSpan>=.90*span&&x.screenSpan<=1.10*span))return false;
 if([...a,...b].some(x=>Math.abs((x.rawWrist!.x-x.rawShoulder!.x)/x.screenSpan-x.image.x)>.05||Math.abs((x.rawWrist!.y-x.rawShoulder!.y)/x.screenSpan-x.image.y)>.05))return false;
 const stableShoulders=[a,b].every(xs=>measuredRange(xs.map(x=>x.rawShoulder!.x))<=.035&&measuredRange(xs.map(x=>x.rawShoulder!.y))<=.035);
 if(!stableShoulders)return false;
 const dx=(x:Arm,y:Arm)=>(x.rawWrist!.x-y.rawWrist!.x)/span,dy=(x:Arm,y:Arm)=>(x.rawWrist!.y-y.rawWrist!.y)/span;
 const pairedLower=kind==='punch'&&rest.image.y<.36&&peak.image.y>.94&&peak.metric.z-rest.metric.z>.28&&
   peak.projectedElbow>=112&&peak.elbow>=115&&rest.projectedElbow<=38&&r.projectedElbow>=80&&p.projectedElbow>=95&&
   a.every(x=>Math.abs(x.image.x)<=.14&&x.image.y>=.78&&x.metric.z>=rest.metric.z+.08&&x.elbow<=140&&x.projectedElbow<=151)&&
   b.every(x=>x.image.y>=.78&&x.projectedElbow>=75&&x.metric.z>=-.72)&&
   m.image.y-r.image.y>=.20&&v.image.y-u.image.y>=.14&&p.image.y<h.image.y-.09&&q.image.y<w.image.y-.06&&
   Math.abs(dx(p,r))<=.07&&Math.abs(dy(p,r)-dy(q,u))<=.12&&p.metric.z>=peak.metric.z-.34;
 const crossSettle=kind==='hook'&&rest.image.x*sign>=.24&&peak.image.x*sign<=-.30&&peak.image.y-rest.image.y>=.35&&peak.metric.z-rest.metric.z>=.075&&
   a.every(x=>x.image.x*sign<=-.30&&x.image.y>=.55&&x.projectedElbow>=48&&x.projectedElbow<=83&&x.elbow<=118&&x.metric.z>=-.95)&&
   Math.abs(dx(p,r))<=.055&&Math.abs(dy(p,r))<=.16&&q.image.y<=.08&&u.image.y-q.image.y>=.22&&
   b.every(x=>x.image.x*sign>=.19&&x.projectedElbow<=36)&&dy(q,u)<=-.24&&q.metric.z<=u.metric.z-.055;
 const stationaryHold=kind==='hook'&&rest.image.x*sign<=-.28&&peak.image.x*sign<=-.50&&peak.image.y-rest.image.y>=.43&&
   peak.metric.z>=rest.metric.z+.045&&peak.reach-rest.reach<=.24&&
   a.every(x=>x.image.x*sign<=-.53&&x.image.y>=.48&&x.image.y<=.72&&x.projectedElbow>=48&&x.projectedElbow<=76&&x.elbow<=120&&x.metric.z>=-1.05)&&
   b.every(x=>x.image.x*sign>=.40&&x.image.y>=.67&&x.projectedElbow>=66&&x.projectedElbow<=91&&x.metric.z>=-.52)&&
   [a,b].every(xs=>measuredRange(xs.map(x=>x.rawWrist!.x))<=.065*span&&measuredRange(xs.map(x=>x.rawWrist!.y))<=.065*span)&&
   p.reach<=peak.reach-.015;
 const foldedExchange=kind==='uppercut'&&rest.elbow<=85&&peak.elbow<=87&&peak.projectedElbow<=38&&rest.projectedElbow-peak.projectedElbow>=15&&
   peak.image.y>=.10&&rest.image.y-peak.image.y>=.40&&peak.reach-rest.reach<=.14&&
   a.every(x=>x.elbow<=90&&x.projectedElbow<=39&&x.reach<=1.0&&x.metric.z>=-1.1&&x.image.y>=.12&&x.image.x*sign<=-.20)&&
   b.every(x=>x.elbow<=104&&x.projectedElbow<=50&&x.reach<=1.12)&&
   (p.image.x-r.image.x)*sign<=-.12&&dx(p,r)*sign<=-.12&&
   dx(q,u)*sign>=.19&&dy(p,r)<=-.08&&dy(q,u)>=.075&&q.image.x*sign>=.06&&q.metric.z-u.metric.z>=.15;
 return pairedLower||crossSettle||stationaryHold||foldedExchange;
}
/** A measured folded lateral wrist sweep while the other held hand is
 * elevated. Recover actual central folded rest, not the earlier crossing
 * pose: otherwise a rejected sweep can prematurely rearm a following rise. */
export function observedDistantHeldOtherSweep(frames:readonly Observation[],side:Side):Arm|undefined{
 if(!measuredDelivery(frames,4,60,74,190,215,35))return;
 const pair=measuredPair(frames,side);if(!pair)return;
 const {a,b,sign}=pair,[r,m,h,p]=a,[u,,,q]=b,span=r.screenSpan;
 if(span<.11||span>.24||![...a,...b].every(x=>x.segments!.confidence>=.95&&x.screenSpan>=.90*span&&x.screenSpan<=1.12*span))return;
 if([...a,...b].some(x=>Math.abs((x.rawWrist!.x-x.rawShoulder!.x)/x.screenSpan-x.image.x)>.05||Math.abs((x.rawWrist!.y-x.rawShoulder!.y)/x.screenSpan-x.image.y)>.05))return;
 const wrist=(x:Arm,y:Arm,k:'x'|'y')=>(x.rawWrist![k]-y.rawWrist![k])/span;
 if([a,b].some(xs=>measuredRange(xs.map(x=>x.rawShoulder!.x))>.04||measuredRange(xs.map(x=>x.rawShoulder!.y))>.035))return;
 const sweep=a.every(x=>x.elbow<=106&&x.projectedElbow<=46&&x.reach<=1.15&&Math.abs(x.image.y)<=.24&&x.metric.z<=-.88)&&
   r.image.x*sign>=.40&&p.image.x*sign<=-.38&&wrist(p,r,'x')*sign<=-.85&&Math.abs(wrist(p,r,'y'))<=.23&&
   p.metric.z>=r.metric.z-.06&&b.every(x=>x.image.y>=1.18&&x.projectedElbow>=55&&x.projectedElbow<=86&&x.elbow<=115)&&
   Math.abs(wrist(q,u,'x'))<=.10&&Math.abs(wrist(q,u,'y'))<=.14&&q.metric.z-u.metric.z>=.15&&
   m.projectedElbow<=18&&h.projectedElbow<=18&&m.elbow<=95&&h.elbow<=95&&m.image.x*sign>=.08&&h.image.x*sign<=-.08&&
   m.reach<=1.03&&Math.abs(m.image.y)<=.12;
 return sweep?m:undefined;
}
/** A measured compact hand-to-face gesture without independent
 * extension or forward depth, with the other hand remaining low. At 12.5Hz
 * require four consecutive actual paired observations; do not use inferred
 * hands or a single projected angle to veto a true uppercut. */
export function observedCloseCompactFaceLiftFinish(frames:readonly Observation[],side:Side,peak:Arm,rest:Arm):boolean{
 if(!measuredDelivery(frames,4,74,86,228,252,35)||!measuredArmGeometry(peak)||!measuredArmGeometry(rest))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,[r,m,h,p]=a,[u,,,q]=b,span=r.screenSpan;
 if(span<.25||span>.40||![...a,...b,peak,rest].every(x=>x.segments!.confidence>=.94&&x.screenSpan>=.91*span&&x.screenSpan<=1.10*span))return false;
 if([...a,...b].some(x=>Math.abs((x.rawWrist!.x-x.rawShoulder!.x)/x.screenSpan-x.image.x)>.05||Math.abs((x.rawWrist!.y-x.rawShoulder!.y)/x.screenSpan-x.image.y)>.05))return false;
 const rise=(rest.rawWrist!.y-peak.rawWrist!.y)-(rest.rawShoulder!.y-peak.rawShoulder!.y);
 const noExtension=peak.reach-rest.reach<=.04&&Math.abs(peak.metric.z-rest.metric.z)<=.13&&peak.elbow<=112&&peak.projectedElbow<=30&&
   rest.image.y>=.24&&peak.image.y<=-.11&&rise>=.13&&rest.image.y-peak.image.y>=.42;
 const compact=a.every(x=>x.elbow<=116&&x.projectedElbow<=34&&x.reach<=1.10&&x.metric.z>=-1.12&&x.image.y<=.26)&&
   b.every(x=>x.elbow>=96&&x.elbow<=125&&x.projectedElbow>=55&&x.projectedElbow<=92&&x.image.y>=.60&&x.reach<=1.25)&&
   p.image.y<=-.06&&Math.abs(q.image.y-u.image.y)<=.17&&Math.abs(q.rawWrist!.y-u.rawWrist!.y)<=.045&&
   measuredRange(b.map(x=>x.rawShoulder!.x))<=.025&&measuredRange(a.map(x=>x.rawShoulder!.y))<=.03&&
   Math.abs(p.image.y-h.image.y)<=.12&&Math.abs(m.image.y-h.image.y)<=.26;
 return noExtension&&compact;
}
export function observedDistantCompactFaceLift(frames:readonly Observation[],side:Side):Arm|undefined{
 if(!measuredDelivery(frames,4,74,86,228,252,35))return;
 const pair=measuredPair(frames,side);if(!pair)return;
 const {a,b,sign}=pair,[r,m,h,p]=a,[u,,,q]=b,span=r.screenSpan;
 if(span<.12||span>.24||![...a,...b].every(x=>x.segments!.confidence>=.95&&x.screenSpan>=.93*span&&x.screenSpan<=1.08*span))return;
 if([...a,...b].some(x=>Math.abs((x.rawWrist!.x-x.rawShoulder!.x)/x.screenSpan-x.image.x)>.05||Math.abs((x.rawWrist!.y-x.rawShoulder!.y)/x.screenSpan-x.image.y)>.05))return;
 const rise=r.rawWrist!.y-p.rawWrist!.y-r.rawShoulder!.y+p.rawShoulder!.y;
 const compact=a.every(x=>x.elbow<=115&&x.projectedElbow<=41&&x.reach<=1.15&&x.metric.z>=-1.05)&&
   r.image.y>=.70&&m.image.y>=.45&&h.image.y<=.16&&p.image.y<=-.24&&p.projectedElbow<=25&&r.projectedElbow-p.projectedElbow>=13&&
   rise>=.18&&p.reach<=r.reach-.065&&Math.abs(p.metric.z-r.metric.z)<=.085&&
   Math.abs(p.image.x-r.image.x)<=.27&&Math.abs(p.rawShoulder!.y-r.rawShoulder!.y)<=.015&&
   b.every(x=>x.image.y>=1.0&&x.elbow>=95&&x.elbow<=123&&x.projectedElbow>=36&&x.projectedElbow<=90)&&
   q.image.y-u.image.y>=.23&&q.rawWrist!.y-u.rawWrist!.y>=.045&&q.metric.z>=u.metric.z+.07&&
   Math.abs(q.rawShoulder!.x-u.rawShoulder!.x)<=.015&&(q.image.x-u.image.x)*sign>=.08;
 return compact?r:undefined;
}
/** A low cross-body palm lift while the other wrist remains pinned by
 * the chest. The active wrist never reaches the high strike zone and both
 * metric depths change in concert despite the pinned counterpart. */
export function observedDistantLowCrossedPalmRise(frames:readonly Observation[],side:Side):Arm|undefined{
 if(!measuredDelivery(frames,4,74,86,228,252,35))return;
 const pair=measuredPair(frames,side);if(!pair)return;
 const {a,b,sign}=pair,[r,m,h,p]=a,[u,v,w,q]=b,span=r.screenSpan;
 if(span<.12||span>.23||![...a,...b].every(x=>x.segments!.confidence>=.95&&x.screenSpan>=.92*span&&x.screenSpan<=1.08*span))return;
 if([...a,...b].some(x=>Math.abs((x.rawWrist!.x-x.rawShoulder!.x)/x.screenSpan-x.image.x)>.05||Math.abs((x.rawWrist!.y-x.rawShoulder!.y)/x.screenSpan-x.image.y)>.05))return;
 const wrist=(x:Arm,y:Arm,k:'x'|'y')=>(x.rawWrist![k]-y.rawWrist![k])/span;
 const paired=a.every(x=>x.elbow>=98&&x.elbow<=130&&x.projectedElbow>=54&&x.projectedElbow<=88&&x.image.y>=.70&&x.image.x*sign<=-.27&&x.reach>=1.02&&x.reach<=1.34)&&
   r.image.y>=1.35&&p.image.y<=.92&&r.image.y-p.image.y>=.57&&m.image.y>=1.25&&h.image.y<=1.15&&
   wrist(p,r,'y')<=-.64&&wrist(p,r,'x')*sign<=-.32&&p.metric.z<=r.metric.z-.29&&p.reach-r.reach<=.18&&
   b.every(x=>x.projectedElbow<=16&&x.elbow<=123&&Math.abs(x.image.y)<=.20)&&
   q.metric.z<=u.metric.z-.18&&w.metric.z<=v.metric.z-.07&&Math.abs(wrist(q,u,'y'))<=.09&&
   measuredRange(a.map(x=>x.rawShoulder!.x))<=.015&&measuredRange(a.map(x=>x.rawShoulder!.y))<=.015&&
   measuredRange(b.map(x=>x.rawShoulder!.x))<=.015;
 return paired?r:undefined;
}
/** Distant, independently observed simultaneous folded high-hand lift. Both
 * limbs are measured and move upwards without forward depth or extending
 * into a strike. Reserve the paired excursion together. */
export function observedDistantPairedHighLift(frames:readonly Observation[],side:Side):boolean{
 if(!measuredDelivery(frames,4,60,74,190,215,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[r,,,p]=a,[u,,,q]=b,span=r.screenSpan;
 if(span<.11||span>.24||![...a,...b].every(x=>x.segments!.confidence>=.95&&x.screenSpan>=.90*span&&x.screenSpan<=1.12*span))return false;
 if([...a,...b].some(x=>Math.abs((x.rawWrist!.x-x.rawShoulder!.x)/x.screenSpan-x.image.x)>.05||Math.abs((x.rawWrist!.y-x.rawShoulder!.y)/x.screenSpan-x.image.y)>.05))return false;
 const wrist=(x:Arm,y:Arm,k:'x'|'y')=>(x.rawWrist![k]-y.rawWrist![k])/span;
 if([a,b].some(xs=>measuredRange(xs.map(x=>x.rawShoulder!.x))>.04||measuredRange(xs.map(x=>x.rawShoulder!.y))>.035))return false;
 const lift=[...a,...b].every(x=>x.elbow<=102&&x.projectedElbow<=46&&x.reach<=1.06)&&
   r.image.y>=.12&&u.image.y>=.36&&p.image.y<=-.68&&q.image.y<=-.43&&
   wrist(p,r,'y')<=-.85&&wrist(q,u,'y')<=-.85&&Math.abs(wrist(p,r,'y')-wrist(q,u,'y'))<=.22&&
   wrist(p,r,'x')*sign>=.23&&wrist(q,u,'x')*sign<=-.23&&
   p.metric.z>=r.metric.z-.075&&q.metric.z>=u.metric.z-.075;
 return lift;
}
/** A high rising strike from a folded, measured low-angle guard. Five
 * actual observations show wrist upward travel independent of the
 * shoulder, opening in both spaces and consecutive high extension peaks.
 * This only helps a return-blocked, otherwise eligible straight; no new
 * recognition from a guessed or skipped arm, no readiness bypass. */
export function observedLowAngleRisingStraightReturn(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,5,35,90,195,225,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[r,u,v,w,p]=a,[o,,,,q]=b;
 return a.every(x=>x.segments!.confidence>=.90&&x.screenSpan>=.058&&x.screenSpan<=.085&&x.metric.z<=-.77&&x.metric.z>=-1.20)&&
  b.every(x=>x.segments!.confidence>=.92&&x.projectedElbow<=20&&x.elbow>=75&&x.elbow<=118&&x.reach>=.80&&x.reach<=1.25&&x.image.y<=.2&&x.metric.z<=-.75)&&
  r.elbow<=95&&r.projectedElbow<=25&&r.reach<=.96&&r.image.y>=-.2&&u.elbow<103&&u.reach<.98&&
  v.elbow>=100&&v.elbow<=120&&v.image.y<=-.70&&v.image.y>=-1.20&&
  w.elbow>=125&&w.projectedElbow>=120&&w.reach>=1.23&&w.image.y<=-1.65&&
  p.elbow>=135&&p.projectedElbow>=140&&p.reach>=1.35&&p.image.y<=-2.0&&p.metric.y<=-.80&&
  p.metric.z<=r.metric.z-.14&&p.reach-r.reach>=.45&&p.elbow-r.elbow>=45&&
  r.rawWrist!.y-p.rawWrist!.y>=.155&&r.rawWrist!.y-p.rawWrist!.y-r.rawShoulder!.y+p.rawShoulder!.y>=.13&&
  measuredRange(a.map(x=>x.rawShoulder!.x))<=.018&&measuredRange(a.map(x=>x.rawShoulder!.y))<=.040&&
  measuredRange(b.map(x=>x.rawWrist!.x))<=.015&&q.rawWrist!.y-o.rawWrist!.y>=.025&&
  (p.rawWrist!.x-r.rawWrist!.x)*sign<=-.02;
}

/** A low side-on cross can start with both wrists visually overlapping the
 * torso. Require five consecutive observed paired frames, physical wrist
 * displacement independent of shoulder turn, actual elbow reopening from
 * the folded phase, and the opposite wrist retreat. No interpolated limbs. */
export function observedSideCrossReopen(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,5,58,78,250,285,35))return undefined;
 const pair=measuredPair(frames,side);if(!pair)return undefined;
 const {a,b,sign}=pair,[r,f,m,h,p]=a,[o,,q,,z]=b;
 const dx=(p.rawWrist!.x-r.rawWrist!.x)*-sign,ds=(p.rawShoulder!.x-r.rawShoulder!.x)*-sign;
 const dy=r.rawWrist!.y-p.rawWrist!.y,sy=r.rawShoulder!.y-p.rawShoulder!.y;
 if(!a.every(x=>x.segments!.confidence>=.92&&x.metric.z<=-.92&&x.metric.z>=-1.45)||
    !b.every(x=>x.segments!.confidence>=.80)||r.screenSpan<.072||r.screenSpan>.11||p.screenSpan/r.screenSpan>.84||
    r.image.y<1.15||r.projectedElbow<85||r.projectedElbow>105||f.projectedElbow>82||f.elbow>110||
    m.projectedElbow<95||m.elbow<113||h.elbow<135||h.projectedElbow<112||h.reach<1.39||
    p.elbow<140||p.projectedElbow<122||p.reach<1.48||p.image.y<.42||p.image.y>.85||
    p.elbow-f.elbow<35||p.reach-f.reach<.25||p.metric.z-f.metric.z>-.15||
    dx<.065||dx-ds<.060||dy<.055||dy-sy<.050||
    q.metric.z-o.metric.z<.55||z.metric.z-o.metric.z<.23||
    (z.rawWrist!.x-o.rawWrist!.x)*sign<.018||z.reach>o.reach+.03)return undefined;
 return {rest:f,score:2.1};
}

/** The previously extended lead wrist remains in nearly the same image
 * location while a narrow side-on torso turns and the opposite arm begins
 * to move. A shrinking shoulder denominator must not turn the pinned,
 * relatively low-confidence lead wrist into a second straight candidate.
 * Requires a contiguous measured 15Hz episode and corroborating opposite
 * wrist motion; never used to acquire readiness. */
export function observedDistantPinnedLeadDuringTurn(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,60,75,180,225,40))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[r,,,p]=a,[o,,,q]=b;
 return a.every(x=>x.segments!.confidence>=.59&&x.segments!.confidence<=.72&&x.screenSpan>=.055&&x.screenSpan<=.10&&x.image.x*sign>=.90&&x.image.y>=.24&&x.image.y<=.53&&x.metric.z>=-1.05&&x.metric.z<=-.62&&x.reach>=.94&&x.reach<=1.15)&&
  b.every(x=>x.segments!.confidence>=.94&&x.image.y>=1.40&&x.metric.y>=.80&&x.metric.z>=-.4&&x.metric.z<=0)&&
  measuredRange(a.map(x=>x.rawWrist!.x))<=.012&&measuredRange(a.map(x=>x.rawWrist!.y))<=.016&&
  measuredRange(a.map(x=>x.rawShoulder!.x))<=.010&&measuredRange(a.map(x=>x.rawShoulder!.y))<=.008&&
  p.screenSpan<=.80*r.screenSpan&&p.screenSpan>=.65*r.screenSpan&&p.projectedElbow-r.projectedElbow>=28&&p.elbow-r.elbow>=17&&
  Math.abs(p.reach-r.reach)<=.10&&p.metric.z-r.metric.z>=.10&&
  (q.rawWrist!.x-o.rawWrist!.x)*sign>=.042&&(q.rawWrist!.x-o.rawWrist!.x-q.rawShoulder!.x+o.rawShoulder!.x)*sign>=.022&&
  q.image.y>=o.image.y+.38&&q.metric.z<=o.metric.z-.12;
}

/** In a distant side-on handle pull, the candidate wrist is already
 * projected-straight but its metric reach is short; the opposite wrist stays
 * low and behind with no forward strike. Require four delivered observations
 * and the low-confidence, deeply foreshortened association. */
export function observedRearHandlePullReturn(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,60,75,180,225,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[r,,,p]=a,[o,,,q]=b;
 return a.every(x=>x.segments!.confidence>=.69&&x.segments!.confidence<=.79&&x.screenSpan>=.10&&x.screenSpan<=.13&&x.projectedElbow>=150&&x.elbow>=105&&x.reach<1.07&&x.metric.z>=0&&x.metric.y>=.33&&x.image.x*sign>=.15&&x.image.y>=.27)&&
  b.every(x=>x.segments!.confidence>=.79&&x.reach>=1.27&&x.metric.z>=.90&&x.metric.y>=.70&&x.image.y>=.90)&&
  measuredRange(b.map(x=>x.rawWrist!.x))<.013&&measuredRange(b.map(x=>x.rawShoulder!.x))<.009&&
  measuredRange(a.map(x=>x.rawShoulder!.x))<.012&&measuredRange(a.map(x=>x.rawShoulder!.y))<.016&&
  Math.abs(p.rawWrist!.x-r.rawWrist!.x)>.038&&p.metric.x*sign-r.metric.x*sign>.24&&
  (p.rawWrist!.x-r.rawWrist!.x)*sign>.038&&q.rawWrist!.y<o.rawWrist!.y-.015&&p.metric.z-r.metric.z<.25;
}
/** A lateral open-hand sweep is returning inward after two observed
 * extension peaks, while the other arm remains below the chest. Neither
 * peak gains forward depth; do not release a queued straight on this return. */
export function observedCloseLateralPalmReturn(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,75,85,225,255,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[r,u,v,p]=a;
 return a.every(x=>x.segments!.confidence>=.88&&x.screenSpan>=.32&&x.screenSpan<=.39&&x.image.y>=-.15&&x.image.y<=.25&&x.metric.z<-.65&&x.metric.z> -1.05)&&
  b.every(x=>x.segments!.confidence>=.90&&x.image.y>=1.09&&x.metric.y>=.98&&x.metric.z>-.40&&x.elbow>=115)&&
  measuredRange(b.map(x=>x.rawWrist!.x))<.035&&measuredRange(b.map(x=>x.rawWrist!.y))<.035&&
  measuredRange(a.map(x=>x.rawShoulder!.x))<.025&&measuredRange(a.map(x=>x.rawShoulder!.y))<.020&&
  u.projectedElbow>=133&&v.projectedElbow>=130&&p.projectedElbow<100&&v.reach>=r.reach+.09&&v.reach>=p.reach+.15&&
  u.metric.x*sign>=r.metric.x*sign+.33&&v.metric.x*sign>=r.metric.x*sign+.30&&p.metric.x*sign<=v.metric.x*sign-.28&&
  u.metric.z>=r.metric.z+.09&&v.metric.z>=r.metric.z+.08&&p.metric.z>=r.metric.z-.04;
}
/** A vertically folded seated arm rises from the lap then sweeps while
 * its opposing wrist is pinned much lower, and the active elbow is still
 * below the shoulder. This is not a confirmed hook arc at the reference. */
export function observedFoldedLapPalmLift(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,75,85,225,255,45))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[r,u,v,p]=a;
 return a.every(x=>x.segments!.confidence>=.94&&x.screenSpan>=.19&&x.screenSpan<=.23&&x.elbow>=65&&x.elbow<105&&x.projectedElbow<75&&x.elbowImage.y>=1.10&&x.metric.z> -1.05)&&
  b.every(x=>x.segments!.confidence>=.91&&x.image.y>=1.9&&x.headScreen>=2.9&&x.metric.y>=1.0&&x.elbow>=125&&x.projectedElbow>=145)&&
  measuredRange(b.map(x=>x.rawWrist!.x))<.016&&measuredRange(b.map(x=>x.rawWrist!.y))<.030&&
  measuredRange(a.map(x=>x.rawShoulder!.x))<.019&&r.rawShoulder!.y-p.rawShoulder!.y>=.04&&
  r.rawWrist!.y-p.rawWrist!.y>=.155&&p.image.y<=.28&&r.image.y>=.63&&
  (p.rawWrist!.x-r.rawWrist!.x)*sign<-.105&&p.metric.x*sign<=r.metric.x*sign-.38&&
  u.elbow<=r.elbow&&v.metric.z<=r.metric.z-.16&&p.metric.z>=v.metric.z+.07;
}

/** A first visible compact upper-body cross has an independently observed
 * folded rest, native-cadence opening and forward depth. The opposing wrist
 * drops instead of moving on the same upward/forward projection; neither a
 * missing wrist nor motion inferred from a cut supplies this proof. */
export function observedCloseNativeFirstCrossOpening(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,29,37,95,110,25))return;
 const pair=measuredPair(frames,side);if(!pair)return;
 const {a,b,sign}=pair,[r,u,v,p]=a,[o,,,q]=b;
 if(!a.every(x=>x.segments!.confidence>=.96&&x.screenSpan>=.245&&x.screenSpan<=.322&&x.headScreen<=.56&&x.image.y<=.04)||
  !b.every(x=>x.segments!.confidence>=.875&&x.screenSpan>=.245&&x.screenSpan<=.322))return;
 if(r.elbow<60||r.elbow>75||r.projectedElbow>12||r.reach>.76||r.image.x*sign>-.14||
  p.elbow<130||p.projectedElbow<83||p.reach<1.13||p.image.x*sign> -1.05||
  p.elbow-r.elbow<62||p.projectedElbow-r.projectedElbow<78||p.reach-r.reach<.44||r.metric.z-p.metric.z<.38||
  u.elbow<r.elbow||v.elbow-u.elbow<18||p.elbow-v.elbow<35||u.projectedElbow>13||v.projectedElbow>14||
  !a.slice(1).every((x,i)=>x.reach>a[i].reach)||!a.slice(1).every((x,i)=>x.screenSpan<a[i].screenSpan)||
  (p.rawWrist!.x-r.rawWrist!.x)*sign>-.205||r.rawWrist!.y-p.rawWrist!.y<.080||
  Math.abs(p.rawShoulder!.x-r.rawShoulder!.x)>.015||Math.abs(p.rawShoulder!.y-r.rawShoulder!.y)>.039||
  p.screenSpan/r.screenSpan<.77||p.screenSpan/r.screenSpan>.86)return;
 if(q.rawWrist!.y-o.rawWrist!.y<.215||Math.abs(q.rawWrist!.x-o.rawWrist!.x)>.030||q.image.y-o.image.y<.70||
  q.headScreen<1.65||q.rawShoulder!.y-o.rawShoulder!.y<.035)return;
 return {rest:r,peak:p,score:Math.abs(p.image.x-r.image.x)+p.reach-r.reach};
}

/** An already extended unilateral low arm has no independently observed
 * launch: the raw wrist remains almost fixed while shoulder span changes.
 * The opposite arm is absent, and the active wrist stays far below and
 * across the torso. Reject only the final distant straight candidate. */
export function observedFarSinglePinnedAcrossTorso(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,60,75,180,225,40))return false;
 const other=side==='left'?'right':'left',sign=side==='left'?1:-1;
 const aa=frames.map(f=>f.arms[side]);if(!aa.every(measuredArmGeometry)||frames.some(f=>!!f.arms[other]))return false;
 const a=aa as Arm[],[r,,v,p]=a;
 if(!a.every(x=>x.segments!.confidence>=.83&&x.segments!.confidence<=.90&&x.screenSpan>=.13&&x.screenSpan<=.16&&x.elbow>=125&&x.projectedElbow>=115&&x.reach>=1.48&&x.image.x*sign<=-2.0&&x.image.y>=1.5&&x.headScreen>=3.25&&x.metric.y>=.50&&x.metric.z<=-1.40&&!!x.hipImage&&x.hipImage.x*sign<=-3.8))return false;
 return measuredRange(a.map(x=>x.rawWrist!.x))<=.007&&measuredRange(a.map(x=>x.rawWrist!.y))<=.048&&
  measuredRange(a.map(x=>x.rawShoulder!.x))<=.025&&measuredRange(a.map(x=>x.rawShoulder!.y))<=.009&&
  v.screenSpan>=r.screenSpan*1.10&&p.screenSpan<v.screenSpan&&Math.abs(p.rawWrist!.x-r.rawWrist!.x)<=.006&&
  p.metric.y>=r.metric.y+.12&&p.elbow>=r.elbow+8;
}
/** A weak, dropping, already folded wrist approaches the torso while its
 * opposite wrist stays pinned low. The projected elbow spike is not
 * accompanied by independent extension or forward depth. Reject only
 * the final proposed close straight, preserving independent arm tracking. */
export function observedCloseWeakInwardWristSettle(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,5,29,37,125,144,25))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[r,,v,,p]=a;
 if(!a.every(x=>x.segments!.confidence>=.60&&x.segments!.confidence<=.74&&x.screenSpan>=.40&&x.screenSpan<=.42&&x.elbow>=105&&x.elbow<=128&&x.projectedElbow>=90&&x.reach<=1.03&&x.metric.z>=-.64&&x.image.y>=.21)||
  !b.every(x=>x.segments!.confidence>=.91&&x.elbow>=106&&x.elbow<=114&&x.projectedElbow>=107&&x.reach>=1.27&&x.rawWrist!.y>=.93&&x.image.y>=1.25))return false;
 return measuredRange(a.map(x=>x.rawWrist!.y))<=.14&&measuredRange(a.map(x=>x.rawShoulder!.x))<=.007&&measuredRange(a.map(x=>x.rawShoulder!.y))<=.005&&
  measuredRange(b.map(x=>x.rawWrist!.x))<=.012&&measuredRange(b.map(x=>x.rawWrist!.y))<=.005&&measuredRange(b.map(x=>x.rawShoulder!.y))<=.005&&
  a.slice(1).every((x,i)=>x.segments!.confidence<a[i].segments!.confidence)&&r.segments!.confidence-p.segments!.confidence>=.07&&
  r.image.x*sign>=.62&&p.image.x*sign<=.57&&(p.rawWrist!.x-r.rawWrist!.x)*sign<=-.042&&p.rawWrist!.y-r.rawWrist!.y>=.060&&
  p.reach-r.reach<=.08&&v.reach>=p.reach+.07&&p.metric.z>=r.metric.z&&p.image.y-r.image.y>=.14&&v.projectedElbow>=r.projectedElbow+18&&p.projectedElbow<v.projectedElbow-7;
}

/** An upper-only distant low guard can re-enter with a genuine newly
 * observed straight drive despite the generic return latch. The existing
 * attack evidence still has to propose a straight and pass canHit.
 * Require five contiguous observations, own elbow/metric depth extension,
 * independent wrist versus shoulder translation, and a measured opposite
 * wrist returning toward the face (not a simultaneous paired push). */
export function observedFarNativeLowGuardReentry(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,5,29,37,125,144,25))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[r,u,v,w,p]=a,[o,,,q,z]=b;
 if(!a.every(x=>x.segments!.confidence>=.93&&x.screenSpan>=.092&&x.screenSpan<=.116&&x.metric.z<=-.64)||
  !b.every(x=>x.segments!.confidence>=.80&&x.screenSpan>=.092&&x.screenSpan<=.116))return false;
 return r.elbow>=76&&r.elbow<=90&&r.projectedElbow>=42&&r.projectedElbow<=57&&r.reach<=.91&&r.image.y>=1.10&&r.image.x*sign<=-.32&&
  u.elbow>=108&&v.elbow>=130&&w.elbow>=138&&p.elbow>=140&&v.projectedElbow>=90&&w.projectedElbow>=114&&p.projectedElbow>=105&&
  p.reach-r.reach>=.32&&r.metric.z-p.metric.z>=.39&&a.slice(2).every((x,i)=>x.reach>a[i+1].reach)&&
  p.image.y<=.80&&p.image.y>=.55&&r.image.y-p.image.y>=.40&&p.image.x*sign>=.43&&p.metric.y<=r.metric.y-.10&&
  (p.rawWrist!.x-r.rawWrist!.x)*sign>=.030&&(p.rawShoulder!.x-r.rawShoulder!.x)*sign<=-.040&&
  (z.rawShoulder!.x-o.rawShoulder!.x)*sign<=-.040&&Math.abs((p.rawShoulder!.x-r.rawShoulder!.x)-(z.rawShoulder!.x-o.rawShoulder!.x))<=.012&&
  r.rawWrist!.y-p.rawWrist!.y>=.040&&measuredRange(a.map(x=>x.rawShoulder!.y))<=.008&&
  p.screenSpan/r.screenSpan>=.95&&p.screenSpan/r.screenSpan<=1.08&&
  o.rawWrist!.y-z.rawWrist!.y>=.115&&o.image.y>=1.0&&z.image.y<=-.12&&q.projectedElbow<=18&&z.projectedElbow<=18&&z.headScreen<=.46;
}
/** Both measured arms descend together at a close range while the
 * active arm remains already long and essentially lateral. The observed
 * wrist and metric reach do not independently launch; the other arm opens
 * while following the same lowering direction. Reserve only a false
 * straight candidate, not ordinary guard or true independent punch. */
export function observedClosePairedDescendingExtension(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,60,75,180,225,40))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[r,,,p]=a,[o,,,q]=b;
 if(!a.every(x=>x.segments!.confidence>=.83&&x.screenSpan>=.23&&x.screenSpan<=.27&&x.elbow>=110&&x.elbow<=132&&x.projectedElbow>=125&&x.image.x*sign>=1.25)||
  !b.every(x=>x.segments!.confidence>=.94&&x.elbow>=90&&x.elbow<=118&&x.image.x*sign>=.54&&x.image.y>=.50))return false;
 return measuredRange(a.map(x=>x.rawShoulder!.x))<=.022&&measuredRange(b.map(x=>x.rawShoulder!.x))<=.012&&
  measuredRange(a.map(x=>x.image.x))<=.10&&p.reach-r.reach<=.10&&Math.abs(p.elbow-r.elbow)<=9&&
  p.rawWrist!.y-r.rawWrist!.y>=.043&&q.rawWrist!.y-o.rawWrist!.y>=.048&&
  a.slice(1).every((x,i)=>x.rawWrist!.y>a[i].rawWrist!.y)&&b.slice(1).every((x,i)=>x.rawWrist!.y>b[i].rawWrist!.y)&&
  p.image.y-r.image.y>=.14&&q.image.y-o.image.y>=.13&&q.projectedElbow-o.projectedElbow>=27&&q.reach-o.reach>=.13&&
  Math.abs(p.rawWrist!.x-r.rawWrist!.x)<=.03&&Math.abs(q.rawWrist!.x-o.rawWrist!.x)<=.045&&
  (p.metric.x-r.metric.x)*sign<=-.06;
}
/** Weak close wrist stays physically near a fixed height while the
 * apparent shoulder/span reassociates; the opposite actual arm remains
 * folded near the face. This does not corroborate an uppercut launch. */
export function observedCloseWeakFixedWristArc(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,60,75,180,225,40))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[r,u,v,p]=a,[o,,,q]=b;
 if(!a.every(x=>x.segments!.confidence>=.50&&x.segments!.confidence<=.64&&x.screenSpan>=.20&&x.screenSpan<=.27&&x.metric.z<=-.80&&x.image.x*sign>=.90)||
  !b.every(x=>x.segments!.confidence>=.86&&x.elbow>=63&&x.elbow<=80&&x.projectedElbow>=38&&x.projectedElbow<=55&&x.headScreen<=.47&&x.image.y<=-.23))return false;
 return measuredRange(a.map(x=>x.rawWrist!.y))<=.017&&measuredRange(a.map(x=>x.rawWrist!.x))<=.045&&
  p.rawShoulder!.y<=r.rawShoulder!.y-.050&&measuredRange(a.map(x=>x.rawShoulder!.x))<=.012&&
  p.screenSpan>=v.screenSpan*1.15&&p.screenSpan>=r.screenSpan*1.12&&
  u.elbow>=r.elbow+15&&v.elbow<=u.elbow-16&&p.elbow<=u.elbow-10&&
  u.projectedElbow>=r.projectedElbow+20&&v.projectedElbow<=u.projectedElbow-14&&
  Math.abs(p.reach-r.reach)<=.08&&Math.abs(q.reach-o.reach)<=.10&&Math.abs(q.rawWrist!.y-o.rawWrist!.y)<=.025;
}
/** Full-body distant paired machine motion: a visibly folded wrist rises
 * near its own shoulder while the other arm stays independently long.
 * The folded arm never shows an actual reach or forward depth gain. */
export function observedFarFoldedPairedHandleLift(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,60,75,180,225,40))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[r,,,p]=a,[o,,,q]=b;
 if(!a.every(x=>x.segments!.confidence>=.96&&x.screenSpan>=.16&&x.screenSpan<=.18&&x.elbow>=74&&x.elbow<=102&&x.projectedElbow<=60&&x.reach<=.82&&Math.abs(x.image.x)<=.20)||
  !b.every(x=>x.segments!.confidence>=.93&&x.elbow>=140&&x.projectedElbow>=158&&x.reach>=1.20&&x.image.x*sign<=-1.35))return false;
 return measuredRange(a.map(x=>x.screenSpan))<=.006&&measuredRange(a.map(x=>x.rawShoulder!.x))<=.008&&measuredRange(b.map(x=>x.rawShoulder!.x))<=.008&&
  p.rawWrist!.y<=r.rawWrist!.y-.050&&q.rawWrist!.y<=o.rawWrist!.y-.020&&
  a.slice(1).every((x,i)=>x.rawWrist!.y<a[i].rawWrist!.y)&&b.slice(1).every((x,i)=>x.rawWrist!.y<b[i].rawWrist!.y)&&
  measuredRange(a.map(x=>x.rawWrist!.x))<=.030&&measuredRange(b.map(x=>x.rawWrist!.x))<=.012&&
  p.reach-r.reach<=.04&&Math.abs(p.metric.z-r.metric.z)<=.04&&p.projectedElbow-r.projectedElbow>=20&&
  p.image.y<=r.image.y-.27&&q.image.y<=o.image.y-.12;
}
/** After an actual tracking return, a compact close arm may visibly
 * cross the torso while the shoulders rotate. The independently measured
 * projected AND metric elbow opening, reach and transverse wrist motion
 * describe a new extension, not an isolated lateral velocity cue.
 * No interpolated joints, only a contiguous four-observation proof. */
export function observedCloseReentryCrossExtension(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,60,75,180,225,40))return;
 const aa=frames.map(f=>f.arms[side]);if(!aa.every(measuredArmGeometry))return;
 const a=aa as Arm[],[r,u,v,p]=a,sign=side==='left'?1:-1;
 if(!a.every(x=>x.segments!.confidence>=.84&&x.screenSpan>=.39&&x.screenSpan<=.58&&x.image.y>=.045&&x.image.y<=.25&&x.metric.z<=-.84&&x.rawWrist!.x>=.10&&x.rawWrist!.x<=1.25))return;
 if(r.elbow<70||r.elbow>95||r.projectedElbow>60||r.reach>1.10||r.image.x*sign<-.80||r.image.x*sign>-.30||
  p.elbow<134||p.projectedElbow<130||p.reach<1.40||p.image.x*sign> -1.43||
  r.elbow+43>p.elbow||r.projectedElbow+70>p.projectedElbow||p.reach-r.reach<.39||
  (p.metric.x-r.metric.x)*sign>-.60||p.metric.z-r.metric.z>.025||
  (p.rawWrist!.x-r.rawWrist!.x)*sign>-.29||Math.abs(p.rawWrist!.y-r.rawWrist!.y)>.040||
  p.screenSpan/r.screenSpan<.77||p.screenSpan/r.screenSpan>.85||!a.slice(1).every((x,i)=>x.screenSpan<a[i].screenSpan)||
  Math.abs(p.rawShoulder!.x-r.rawShoulder!.x)>.075||Math.abs(p.rawShoulder!.y-r.rawShoulder!.y)>.055||
  u.projectedElbow-r.projectedElbow<28||v.projectedElbow<u.projectedElbow||p.projectedElbow-v.projectedElbow<12||
  p.reach<v.reach+.055||u.reach-r.reach<.19||v.reach<u.reach-.015)return;
 // The counterpart need not be visible after cropping, but a measured
 // synchronous forward push, large upward motion or shoulder translation
 // cannot supply this unilateral crossing proof.
 const other=side==='left'?'right':'left',b=frames.map(f=>f.arms[other]);
 if(b.every(measuredArmGeometry)){
  const q=b[3] as Arm,o=b[0] as Arm;if(q.metric.z-o.metric.z<-.15&&q.reach-o.reach>.18)return;
 }
 return {rest:r,peak:p,score:Math.abs(p.image.x-r.image.x)+p.reach-r.reach};
}
/** Two measured compact arms exchange height in front of the face/chest.
 * The active forearm remains folded with no independent forward extension;
 * both wrists travel inward, the opposite wrist lowers, and both metric
 * depths retreat. A lateral cue alone is not a new hook. Veto only a
 * non-close hook after four contiguous actual observations. */
export function observedFoldedHandExchange(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,78,90,235,270,36))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[,u,,p]=a,[o,,,q]=b;
 if(![...a,...b].every(x=>x.segments!.confidence>=.94&&x.screenSpan>=.185&&x.screenSpan<=.295)||
   measuredRange(a.map(x=>x.screenSpan))>.012||measuredRange(a.map(x=>x.rawShoulder!.x))>.012||
   measuredRange(b.map(x=>x.rawShoulder!.x))>.012||measuredRange(a.map(x=>x.elbowImage.x))>.10||
   measuredRange(a.map(x=>x.elbowImage.y))>.13)return false;
 if(!a.every(x=>x.elbow>=75&&x.elbow<=103&&x.projectedElbow<=17&&x.metric.z<=-.70&&x.image.y>=-.05&&x.image.y<=.30)||
   !a.slice(0,3).every(x=>x.projectedElbow<=10&&x.headScreen>=.84&&x.headScreen<=1.18)||
   !b.every(x=>x.elbow>=74&&x.elbow<=104&&x.image.y>=.42&&x.metric.z<=-.66))return false;
 return measuredRange(a.map(x=>x.reach))<=.075&&measuredRange(a.map(x=>x.metric.z))<=.095&&
   p.headScreen<=.90&&u.headScreen-p.headScreen>=.16&&u.metric.z<=p.metric.z-.020&&
   p.image.x*sign<=-.13&&(p.image.x-u.image.x)*sign<=-.16&&(p.metric.x-u.metric.x)*sign<=-.22&&
   p.rawWrist!.y-u.rawWrist!.y<=-.025&&q.rawWrist!.y-o.rawWrist!.y>=.043&&
   q.image.x*sign>=.25&&(q.image.x-o.image.x)*sign>=.25&&q.projectedElbow-o.projectedElbow>=27&&
   q.metric.z-o.metric.z>=.075&&q.image.y-o.image.y>=.18&&Math.abs(q.reach-o.reach)<=.08;
}

/** During the measured leg recovery, the only visible hand stretches
 * backward with an almost straight elbow. It is a balancing motion, not
 * an independently driven rising punch. Both pose streams corroborate
 * the straightened arm; the other arm is never inferred. */
export function observedRearwardRecoveryArm(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,60,75,180,225,40))return false;
 const o=side==='left'?'right':'left',a=frames.map(f=>f.arms[side]);
 if(a.some(x=>!measuredArmGeometry(x))||frames.some(f=>f.arms[o]))return false;
 const [r,u,v,p]=a as Arm[];
 return a.every(x=>x!.segments!.confidence>=.84&&x!.screenSpan>=.042&&x!.screenSpan<=.18)&&
  r.elbow>=125&&u.elbow>=115&&v.elbow>=158&&p.elbow>=158&&v.projectedElbow>=165&&p.projectedElbow>=165&&
  r.metric.z>=.0&&u.metric.z>=.20&&v.metric.z>=.95&&p.metric.z>=.95&&p.metric.z-r.metric.z>=.70&&
  p.headScreen-r.headScreen>=.85&&v.reach-u.reach>=.55&&p.reach>=1.40&&p.reach-r.reach>=.55&&
  p.metric.y<=.20&&r.metric.y>=.70&&p.rawWrist!.y-r.rawWrist!.y<=-.075;
}

/** Close, paired inward gestures can satisfy a lateral hook candidate
 * without forward extension. Require the actual compact chest-level wrist
 * convergence and a settled two-frame endpoint; both measured depths retreat
 * from earlier evidence, not a new hook traveling through the target. */
export function observedCloseCrossedHandHold(frames:readonly Observation[],side:Side,peak:Arm,rest:Arm){
 if(!measuredDelivery(frames,4,75,85,225,255,35)||!measuredArmGeometry(peak)||!measuredArmGeometry(rest))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[,u,v,p]=a,[o,,w,q]=b;
 const near=(x:Arm,y:Arm)=>Math.hypot(x.rawWrist!.x-y.rawWrist!.x,x.rawWrist!.y-y.rawWrist!.y)/x.screenSpan;
 if(![...a,...b,rest,peak].every(x=>x.segments!.confidence>=.94&&x.screenSpan>=.34&&x.screenSpan<=.49)||
  measuredRange(a.map(x=>x.rawShoulder!.x))>.018||measuredRange(b.map(x=>x.rawShoulder!.x))>.022||
  measuredRange(a.map(x=>x.screenSpan))>.025||!a.every(x=>x.elbow>=85&&x.elbow<=110&&x.projectedElbow>=45&&x.projectedElbow<=70)||
  !b.every(x=>x.elbow>=90&&x.elbow<=115&&x.projectedElbow>=45&&x.projectedElbow<=80&&x.image.y>=.62))return false;
 return rest.projectedElbow<=32&&rest.image.x*sign>=-.14&&peak.image.x*sign<=-.56&&
  rest.metric.z<=peak.metric.z-.065&&peak.reach-rest.reach<=.10&&p.metric.z>=rest.metric.z+.055&&
  p.reach-rest.reach<=.10&&p.image.y>=.24&&p.image.y<=.45&&p.image.x*sign<=-.55&&
  q.image.x*sign>=.28&&(q.image.x-o.image.x)*sign>=.08&&q.metric.z-o.metric.z>=.015&&w.metric.z-o.metric.z>=.05&&
  near(u,b[1])<=.41&&near(v,w)<=.51&&near(p,q)<=.48&&Math.abs(p.rawWrist!.x-v.rawWrist!.x)<=.026&&
  Math.abs(p.rawWrist!.y-v.rawWrist!.y)<=.023&&Math.abs(p.reach-v.reach)<=.055&&
  Math.abs(p.metric.z-v.metric.z)<=.045&&q.rawWrist!.y-p.rawWrist!.y>=.12;
}
/** A distant hand releases a low handle and hangs at its own hip during
 * a body turn. Both arms are actually visible through the full window;
 * the working wrist opens down/out while its anatomical depth retreats.
 * This is a veto-only source window, not a way to generate an attack. */
export function observedDistantLowHandleRelease(frames:readonly Observation[],side:Side){
 if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||!Number.isFinite(f.sourceAt)||!Number.isFinite(f.at)||i>0&&(
   f.sourceAt!-frames[i-1].sourceAt!<60||f.sourceAt!-frames[i-1].sourceAt!>75||f.at-frames[i-1].at<32||f.at-frames[i-1].at>124||
   Math.abs(f.at-frames[i-1].at-(f.sourceAt!-frames[i-1].sourceAt!))>52)))return false;
 const dt=frames[3].sourceAt!-frames[0].sourceAt!;
 if(dt<180||dt>225||Math.abs(frames[3].at-frames[0].at-dt)>55)return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,r=a[0],p=a[3],o=b[0],q=b[3];
 if(!a.every(x=>x.segments!.confidence>=.91&&x.screenSpan>=.070&&x.screenSpan<=.106&&x.elbow>=119&&x.projectedElbow>=125&&x.image.y>=1.80&&x.metric.y>=1.08&&x.hipImage&&Number.isFinite(x.hipImage.x)&&Number.isFinite(x.hipImage.y))||
   !b.every(x=>x.segments!.confidence>=.68&&x.screenSpan>=.070&&x.screenSpan<=.106&&x.elbow>=127&&x.projectedElbow>=160&&x.image.y>=1.48&&x.metric.y>=1.06&&x.image.x*sign<=-.65))return false;
 return r.image.x*sign<=-.35&&p.image.x*sign>=.43&&p.metric.x*sign>=.43&&p.elbow>=145&&p.projectedElbow>=162&&p.projectedElbow-r.projectedElbow>=24&&
  p.reach-r.reach>=.16&&p.metric.z>=-.16&&p.metric.z-r.metric.z>=.30&&a.slice(1).every((x,i)=>x.metric.z>=a[i].metric.z+.025)&&
  p.rawWrist!.y-r.rawWrist!.y>=.014&&(p.rawWrist!.x-r.rawWrist!.x)*sign>=.044&&(p.rawShoulder!.x-r.rawShoulder!.x)*sign<=-.020&&
  r.hipImage!.y<=-.34&&p.hipImage!.y>=-.25&&p.hipImage!.y<=.15&&p.hipImage!.y-r.hipImage!.y>=.22&&
  r.hipImage!.x*sign<=-.25&&p.hipImage!.x*sign>=.70&&q.metric.z-o.metric.z>=.12&&
  measuredRange(b.map(x=>x.reach))<=.07&&measuredRange(b.map(x=>x.metric.x))<=.08&&measuredRange(b.map(x=>x.rawWrist!.y))<=.014;
}

/** Distinguish a non-guarded shelf lift from an uppercut. The wrist travels
 * upward across its shoulder in the real image while the other arm is
 * visibly long below the trunk. Require observed elbow opening and a
 * downward/static opposite wrist (not a compact guard). */
export function observedShelfReachWithLowCounterarm(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,3,78,96,160,192,38))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;const {a,b}=pair,[p,q,r]=a,[u,,w]=b;
 const dx=(x:Arm)=>x.rawWrist!.x-x.rawShoulder!.x,dy=(x:Arm)=>x.rawWrist!.y-x.rawShoulder!.y,dir=Math.sign(dx(r));
 if(!dir||!a.every(x=>x.screenSpan>=.050&&x.screenSpan<=.12&&x.segments!.confidence>=.53&&x.elbow>=48&&x.elbow<=146&&dir*dx(x)>=.012)||
    !b.every(x=>x.segments!.confidence>=.47&&x.elbow>=134&&x.projectedElbow>=139&&x.image.y>=1.39&&dy(x)>=.109))return false;
 return dy(p)-dy(q)>=.033&&dy(q)-dy(r)>=.036&&dy(r)<=-.039&&dir*(dx(r)-dx(p))>=.012&&r.image.y<=-.65&&p.image.y-r.image.y>=.98&&
   r.projectedElbow>=110&&r.projectedElbow-Math.min(p.projectedElbow,q.projectedElbow)>=23&&r.elbow>=122&&r.headScreen<=1.33&&
   w.image.y>=1.85&&dy(w)>=dy(u)-.023&&w.screenSpan<=u.screenSpan*1.04;
}
/** The low arm travels sideways in a placement while the opposite wrist
 * lifts: the supposedly striking hand remains well below its shoulder in
 * all samples. A true reaching/forward low punch still needs evidence. */
export function observedLowArmDuringOppositeLift(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,3,78,96,160,192,38))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;const {a,b,sign}=pair,[p,q,r]=a,[u,v,w]=b;
 const dx=(x:Arm)=>x.rawWrist!.x-x.rawShoulder!.x,dy=(x:Arm)=>x.rawWrist!.y-x.rawShoulder!.y;
 if(!a.every(x=>x.screenSpan>=.065&&x.screenSpan<=.125&&x.segments!.confidence>=.85&&x.image.y>=1.35&&dy(x)>=.13&&x.elbow>=112)||
 !b.every(x=>x.segments!.confidence>=.48&&x.segments!.confidence<=.72))return false;
 return measuredRange(a.map(dy))<=.024&&sign*(dx(r)-dx(p))>=.026&&sign*(dx(q)-dx(p))>=.017&&r.projectedElbow>=167&&r.elbow>=150&&
  dy(u)-dy(w)>=.075&&dy(u)>dy(v)&&dy(v)>dy(w)&&u.image.y-w.image.y>=.80&&w.image.y<=.81;
}
/** Low hanging arm remains next to the hip while the other arm is already
 * fully lifted above shoulder. No substantial independent forward advance. */
export function observedLowHeldArmUnderShelfReach(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,3,78,96,160,192,38))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;const {a,b,sign}=pair,[p,,r]=a;
 const dx=(x:Arm)=>x.rawWrist!.x-x.rawShoulder!.x,dy=(x:Arm)=>x.rawWrist!.y-x.rawShoulder!.y;
 if(!a.every(x=>x.screenSpan>=.05&&x.screenSpan<=.075&&x.segments!.confidence>=.80&&x.image.y>=2.1&&dy(x)>=.14&&x.elbow>=131&&x.projectedElbow>=134)||
 !b.every(x=>x.segments!.confidence>=.87&&x.elbow>=155&&x.projectedElbow>=165&&x.image.y<=-1.5&&dy(x)<=-.095))return false;
 return measuredRange(a.map(dy))<=.012&&measuredRange(a.map(x=>x.metric.z))<=.12&&sign*(dx(r)-dx(p))>=.014&&
  r.projectedElbow-p.projectedElbow>=14&&r.elbow>=150&&r.screenSpan>=p.screenSpan*1.08;
}
/** Both hands carry/transport down and sideways as shoulder span contracts.
 * Independent hook geometry is absent in the other arm, so reserve the
 * candidate only with four real paired measurements. */
export function observedDistantPairedCarryRetreat(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,78,96,240,288,38))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;const {a,b,sign}=pair,[p,,,r]=a,[u,,,w]=b;
 const dx=(x:Arm)=>x.rawWrist!.x-x.rawShoulder!.x,dy=(x:Arm)=>x.rawWrist!.y-x.rawShoulder!.y;
 const dir=-sign;
 if(![...a,...b].every(x=>x.screenSpan>=.043&&x.screenSpan<=.082&&x.segments!.confidence>=.59&&x.image.y>=1.15&&dy(x)>=.09&&x.elbow>=106&&x.elbow<=125&&x.projectedElbow>=85&&x.projectedElbow<=115&&dir*dx(x)>=.026))return false;
 return r.screenSpan<=p.screenSpan*.67&&a.every((x,i)=>!i||x.screenSpan<=a[i-1].screenSpan+.002)&&
  dir*(dx(r)-dx(p))>=.036&&dir*(dx(w)-dx(u))>=.009&&r.image.y-p.image.y>=1.05&&w.image.y-u.image.y>=1.10&&
  measuredRange(a.map(dy))<=.012&&w.metric.z-u.metric.z>=.14&&r.metric.z-p.metric.z<=-.20;
}

/** A fully observed close high diagonal strike: the wrist rises independently
 * out of a compact fold, makes a real depth-supported opening, and at the
 * next contiguous observation the projected elbow opens sharply. The other
 * glove stays folded near the chest. This protects an early strike when
 * the pending peak is ambiguous across camera crops, never a hidden glove. */
/** A measured side-and-up ordinary arc returns into the face line while
 * the opposite long arm stays low. No unobserved wrist is inferred. */
export function observedSparseOuterArcReturn(frames:readonly Observation[],side:Side,peak:Arm,rest:Arm){
 if(frames.length!==4||frames.some(f=>f.sourceInvalid||!Number.isFinite(f.at)||!Number.isFinite(f.sourceAt)))return false;
 const gaps=frames.slice(1).map((f,i)=>f.sourceAt!-frames[i].sourceAt!),wall=frames.slice(1).map((f,i)=>f.at-frames[i].at);
 if(gaps[0]<76||gaps[0]>90||gaps[1]<150||gaps[1]>168||gaps[2]<76||gaps[2]>90||
    wall.some((v,i)=>v<40||v>168||Math.abs(v-gaps[i])>60)||
    Math.abs(frames[3].at-frames[0].at-(frames[3].sourceAt!-frames[0].sourceAt!))>45)return false;
 const pair=measuredPair(frames,side);if(!pair||!measuredArmGeometry(peak)||!measuredArmGeometry(rest))return false;
 const {a,b,sign}=pair,[p,m,k,e]=a,u=p.screenSpan;
 if(u<.24||u>.32||![...a,...b].every(v=>v.screenSpan>=.93*u&&v.screenSpan<=1.10*u&&v.segments!.confidence>=.86)||
  !b.every(v=>v.projectedElbow>=105&&v.elbow>=118&&v.image.y>=1.12&&v.headScreen>=1.62))return false;
 return rest.projectedElbow<=15&&rest.headScreen<=.80&&Math.abs(rest.image.x)<.16&&
  p.image.x*sign>=.28&&m.image.x*sign>=.48&&m.image.y>=.30&&m.headScreen>=1.18&&
  m.projectedElbow>=62&&k.projectedElbow>=62&&k.image.x*sign>=.43&&k.image.y<=-.32&&k.headScreen>=.86&&
  m.image.y-k.image.y>=.63&&e.headScreen<=.76&&e.projectedElbow<=27&&
  Math.abs(e.image.x)<=.19&&e.elbow<108&&k.image.x*sign-e.image.x*sign>=.32&&
  dist(k.metric,peak.metric)<.08&&Math.abs(k.image.y-peak.image.y)<.08;
}
/** Both compact hands cross and lower without opening or true forward drive. */
export function observedSparseCompactCrossDown(frames:readonly Observation[],side:Side,peak:Arm,rest:Arm){
 if(!measuredDelivery(frames,4,76,90,228,265,48))return false;
 const pair=measuredPair(frames,side);if(!pair||!measuredArmGeometry(peak)||!measuredArmGeometry(rest))return false;
 const {a,b,sign}=pair,[p,,,e]=a,k=a[2],q=b[0],w=b[3],u=p.screenSpan;
 if(u<.24||u>.32||![...a,...b].every(v=>v.screenSpan>=.91*u&&v.screenSpan<=1.08*u&&v.segments!.confidence>=.91&&v.elbow<=98&&v.projectedElbow<=35))return false;
 return rest.elbow<=82&&rest.projectedElbow<=20&&rest.image.y<.0&&peak.elbow<=90&&peak.projectedElbow<=35&&
  peak.image.y>=.27&&peak.image.y-rest.image.y>=.31&&peak.metric.y-rest.metric.y>=.31&&
  rest.metric.z-peak.metric.z<.10&&peak.reach-rest.reach<.17&&p.image.x*sign>=.04&&
  k.image.x*sign<=-.21&&e.image.x*sign<=-.16&&e.image.y>=.23&&e.headScreen>=.92&&
  q.image.x*sign<=-.20&&w.image.x*sign>=.24&&w.image.y-q.image.y>=.25&&q.metric.z-w.metric.z<.07&&
  Math.abs(k.image.x-peak.image.x)<.04&&Math.abs(k.image.y-peak.image.y)<.04;
}
/** Measured low wrist visibly descending and retreating toward the lap
 * while the other compact wrist rises to the face. This never creates a hit. */
export function observedSparseLapReturn(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,76,90,228,265,48))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[p,m,k,e]=a,[u,v,w,z]=b,span=p.screenSpan;
 if(span<.24||span>.32||![...a,...b].every(q=>q.screenSpan>=.92*span&&q.screenSpan<=1.10*span&&q.segments!.confidence>=.92))return false;
 return p.elbow<=90&&p.projectedElbow<=32&&p.image.y>=.28&&p.image.y<=.50&&
  m.image.y>=.43&&m.projectedElbow<=45&&k.image.y>=.95&&k.projectedElbow>=89&&e.image.y>=1.15&&e.projectedElbow>=105&&e.elbow>=118&&
  e.metric.z-p.metric.z>=.30&&e.image.y-p.image.y>=.70&&k.metric.y-m.metric.y>=.45&&
  a.every(q=>q.image.x*sign<=-.17)&&measuredRange(a.map(q=>q.image.x))<=.22&&
  b.every(q=>q.elbow<=95&&q.projectedElbow<=20)&&u.image.y>=.15&&v.image.y<=.08&&w.image.y<=-.10&&z.image.y<=-.10&&z.headScreen<=.74&&u.image.y-z.image.y>=.30;
}

/** Seated compact vertical hand lift with opposite wrist returning to
 * the lap. One explicitly delivered source gap, no interpolation. Veto
 * uppercut only when the active elbow remains folded and depth/reach
 * provide no independent drive while the opposite arm visibly retreats. */
export function observedSeatedVerticalFoldLift(frames:readonly Observation[],side:Side,peak:Arm,rest:Arm){
 if(frames.length!==5||frames.some(f=>f.sourceInvalid||!Number.isFinite(f.at)||!Number.isFinite(f.sourceAt)))return false;
 const gaps=frames.slice(1).map((f,i)=>f.sourceAt!-frames[i].sourceAt!),wall=frames.slice(1).map((f,i)=>f.at-frames[i].at);
 if(gaps[0]<127||gaps[0]>140||gaps.slice(1).some(v=>v<61||v>73)||wall.some((v,i)=>v<40||v>125||Math.abs(v-gaps[i])>40)||
   Math.abs(frames[4].at-frames[0].at-(frames[4].sourceAt!-frames[0].sourceAt!))>35)return false;
 const pair=measuredPair(frames,side);if(!pair||!measuredArmGeometry(peak)||!measuredArmGeometry(rest))return false;
 const {a,b}=pair,[p,m,k,q,e]=a,[u,v,,,z]=b,span=p.screenSpan;
 if(span<.24||span>.32||![...a,...b,peak,rest].every(x=>x.seatedThigh===true&&x.segments!.confidence>=.94&&x.screenSpan>=.91*span&&x.screenSpan<=1.09*span))return false;
 if(!a.every(x=>x.projectedElbow<=31&&x.elbow<=101&&Math.abs(x.image.x)<=.11)||measuredRange(a.map(x=>x.metric.z))>.13||
    !b.slice(1).every(x=>x.projectedElbow>=110&&x.elbow>=130&&x.image.y>=.96))return false;
 return rest.projectedElbow<=24&&rest.elbow<=88&&rest.image.y>=.25&&rest.headScreen>=.80&&rest.reach<=.90&&
   p.projectedElbow<=24&&p.image.y>=.28&&p.image.y<=.43&&p.headScreen>=.80&&
   m.image.y<=-.08&&k.image.y<=-.29&&q.image.y<=-.35&&e.image.y<=-.32&&e.headScreen<=.66&&p.image.y-e.image.y>=.64&&
   e.reach-p.reach<=.14&&Math.abs(peak.metric.z-rest.metric.z)<=.12&&dist(peak.metric,q.metric)<.045&&
   u.projectedElbow<=50&&u.image.y>=.32&&u.image.y<=.55&&v.image.y-u.image.y>=.47&&z.metric.z-u.metric.z>=.34&&z.image.y-u.image.y>=.65;
}
/** Measured coordinated body lean and paired balance-arm transport
 * in upper-only tracking. The extended arm moves sideways while its
 * measured depth retreats, both hip-relative axes shift and the opposite
 * folded wrist rises. This is a veto, not a leg action. */
/** Earlier observed stage of the same visible upper-only side-balance
 * motion. A real folded arm unfolds laterally without forward depth
 * while the opposite arm rises during a measured shoulder tilt. The
 * decision uses only the four already delivered observations. */
export function observedDistantEarlySideLeanBalance(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,76,90,228,265,48))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[p,m,k,e]=a,[u,v,w,z]=b,span=p.screenSpan;
 if(span<.077||span>.113||![...a,...b].every(q=>q.screenSpan>=.94*span&&q.screenSpan<=1.14*span&&q.segments!.confidence>=.88&&!!q.hipImage&&[q.hipImage.x,q.hipImage.y].every(Number.isFinite))||
  !b.every(q=>q.segments!.confidence>=.94&&q.image.x*sign>=.43&&q.image.x*sign<=1.08&&q.projectedElbow>=45&&q.projectedElbow<=93))return false;
 return p.elbow<=108&&m.elbow<=100&&k.elbow<=101&&p.projectedElbow<=25&&m.projectedElbow<=22&&k.projectedElbow<=18&&
  p.image.x*sign>=.30&&p.image.x*sign<=.49&&m.image.x*sign>=.20&&m.image.x*sign<=.41&&k.image.x*sign<=.51&&e.image.x*sign>=1.04&&
  e.projectedElbow>=145&&e.elbow>=140&&m.reach<=1.02&&e.reach-m.reach>=.40&&Math.abs(e.metric.z-m.metric.z)<=.06&&
  u.image.y>=.70&&v.image.y<=.38&&w.image.y<=.10&&z.image.y<=-.08&&u.image.y-z.image.y>=.80&&u.metric.z-z.metric.z>=.27&&
  z.rawShoulder!.y-u.rawShoulder!.y>=.035&&Math.abs(e.rawShoulder!.y-p.rawShoulder!.y)<=.012&&
  e.hipImage!.y-p.hipImage!.y>=.30&&e.hipImage!.x*sign-m.hipImage!.x*sign>=.55;
}
export function observedDistantSideLeanBalance(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,76,90,228,265,48))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[p,m,k,e]=a,[u,,w,z]=b,span=p.screenSpan;
 if(span<.077||span>.113||![...a,...b].every(q=>q.screenSpan>=.94*span&&q.screenSpan<=1.14*span&&q.segments!.confidence>=.84&&!!q.hipImage&&[q.hipImage.x,q.hipImage.y].every(Number.isFinite))||
  !b.every(q=>q.segments!.confidence>=.94&&q.image.x*sign>=.52&&q.image.x*sign<=1.07&&q.projectedElbow>=45&&q.projectedElbow<=92))return false;
 return p.elbow<=100&&p.projectedElbow<=25&&m.elbow<=101&&m.projectedElbow<=15&&
  p.image.x*sign>=.20&&p.image.x*sign<=.41&&m.image.x*sign<=.51&&k.image.x*sign>=.95&&e.image.x*sign>=1.1&&
  k.projectedElbow>=145&&e.projectedElbow>=161&&k.elbow>=140&&e.elbow>=145&&p.reach<=1.02&&e.reach-p.reach>=.40&&
  e.metric.z-p.metric.z>=.20&&e.metric.z-k.metric.z>=.18&&
  u.image.y-w.image.y>=.37&&z.image.y-w.image.y>=.23&&w.reach-u.reach>=.18&&u.metric.z-w.metric.z>=.23&&
  z.rawShoulder!.y-u.rawShoulder!.y>=.045&&Math.abs(e.rawShoulder!.y-p.rawShoulder!.y)<=.012&&
  e.hipImage!.y-p.hipImage!.y>=.36&&z.hipImage!.y-u.hipImage!.y>=.35;
}
/** Both hands open low and retreat together, then remain in a measured
 * stable paired pose. No independent forward hook is supported. */
export function observedPairedLowPalmRelease(frames:readonly Observation[],side:Side,peak:Arm,rest:Arm){
 if(!measuredDelivery(frames,5,61,74,248,282,40))return false;
 const pair=measuredPair(frames,side);if(!pair||!measuredArmGeometry(peak)||!measuredArmGeometry(rest))return false;
 const {a,b,sign}=pair,[p,,,q,e]=a,span=p.screenSpan;
 if(span<.36||span>.45||![...a,...b].every(v=>v.screenSpan>=.97*span&&v.screenSpan<=1.04*span&&v.segments!.confidence>=.97&&
  v.elbow>=85&&v.elbow<=110&&v.projectedElbow>=59&&v.projectedElbow<=85&&v.image.y>=.72&&v.headScreen>=1.25)||
  !a.every(v=>v.image.x*sign<=-.15)||!b.every(v=>v.image.x*sign>=.13)||
  measuredRange(a.map(v=>v.image.x))>.16||measuredRange(b.map(v=>v.image.x))>.14||measuredRange(a.map(v=>v.image.y))>.16||measuredRange(b.map(v=>v.image.y))>.16)return false;
 return rest.projectedElbow<=16&&rest.elbow<=95&&rest.image.x*sign>=.18&&rest.image.y>=.40&&rest.image.y<=.60&&
  peak.projectedElbow>=60&&peak.projectedElbow<=85&&peak.image.y>=.76&&peak.image.y-rest.image.y>=.25&&
  peak.metric.z-rest.metric.z>=.12&&e.metric.z-rest.metric.z>=.14&&peak.reach-rest.reach<=.13&&dist(peak.metric,q.metric)<.05;
}
/** A compact hand lowers from the face to the chest and settles
 * for five actual observations; the opposite compact wrist remains low.
 * Require a known folded high rest and no independent forward drive,
 * not a blanket low-arm veto. */
export function observedSparseFaceToChestSettle(frames:readonly Observation[],side:Side,peak:Arm,rest:Arm){
 if(!measuredDelivery(frames,5,61,74,248,282,40))return false;
 const pair=measuredPair(frames,side);if(!pair||!measuredArmGeometry(peak)||!measuredArmGeometry(rest))return false;
 const {a,b,sign}=pair,[p,,k,,e]=a,span=p.screenSpan;
 if(span<.18||span>.23||![...a,...b].every(x=>x.screenSpan>=.96*span&&x.screenSpan<=1.07*span&&x.segments!.confidence>=.98)||
  !a.every(x=>x.elbow>=98&&x.elbow<=115&&x.projectedElbow>=37&&x.projectedElbow<=55&&x.image.y>=.37&&x.image.y<=.58&&x.image.x*sign<=-.24)||
  !b.every(x=>x.elbow>=87&&x.elbow<=108&&x.projectedElbow<=29&&x.image.y>=.44&&x.image.y<=.64&&x.headScreen>=1.10)||
  measuredRange(a.map(x=>x.image.x))>.10||measuredRange(a.map(x=>x.image.y))>.14||measuredRange(a.map(x=>x.metric.z))>.12||
  measuredRange(b.map(x=>x.image.y))>.09||measuredRange(b.map(x=>x.metric.z))>.07)return false;
 return rest.projectedElbow<=12&&rest.elbow<=110&&rest.image.y<=-.30&&rest.headScreen<=.45&&
  peak.projectedElbow>=40&&peak.projectedElbow<=55&&peak.image.y>=.45&&peak.headScreen>=.95&&peak.image.y-rest.image.y>=.80&&
  Math.abs(peak.metric.z-rest.metric.z)<=.07&&peak.reach-rest.reach<=.23&&
  e.image.y>=.44&&e.metric.y>=.48&&dist(k.metric,peak.metric)<.045;
}
/** Measured compact face-to-chest/outward lowering. The elbow stays
 * folded in the projection while the wrist moves down and sideways; the
 * observed opposite low arm remains still and depth never drives forward.
 * No sign-language semantic classifier, no use of a future sample. */
export function observedCloseFoldedOutwardLowering(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,76,90,228,265,48))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[p,m,k,e]=a,span=p.screenSpan;
 if(span<.17||span>.37||![...a,...b].every(x=>x.segments!.confidence>=.98&&x.screenSpan>=.96*span&&x.screenSpan<=1.05*span)||
   !a.every(x=>x.elbow>=85&&x.elbow<=116&&x.projectedElbow<=20&&x.metric.z<=-.80&&x.metric.z>=-1.02)||
   !b.every(x=>x.elbow>=118&&x.elbow<=135&&x.projectedElbow>=111&&x.projectedElbow<=130&&x.image.y>=1.22&&x.metric.y>=1.05&&x.metric.z>=-.42&&x.metric.z<=-.20))return false;
 if(measuredRange(b.map(x=>x.image.x))>.085||measuredRange(b.map(x=>x.image.y))>.10||measuredRange(b.map(x=>x.metric.z))>.08||
   measuredRange(a.map(x=>x.metric.z))>.11||e.metric.z<p.metric.z-.025||e.reach-p.reach>.115)return false;
 return p.elbow<=99&&p.projectedElbow>=8&&m.projectedElbow<=15&&k.projectedElbow<=12&&e.projectedElbow<=10&&
   e.elbow-p.elbow>=12&&e.elbow-p.elbow<=27&&p.image.x*sign>=.13&&p.image.x*sign<=.23&&
   e.image.x*sign>=.38&&(e.image.x-p.image.x)*sign>=.22&&
   p.image.y>=-.25&&p.image.y<=-.025&&m.image.y>=.015&&k.image.y>=.20&&e.image.y>=.30&&e.image.y-p.image.y>=.36&&
   e.metric.y-p.metric.y>=.28&&a.slice(1).every((x,i)=>x.image.y>=a[i].image.y-.01);
}
/** Both measured hands travel to the same side in a compact gesture.
 * Depth is shared by the paired arms, not an independently driven strike. */
export function observedPairedCompactLateralGesture(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,76,90,228,265,48))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[p,m,k,e]=a,[u,,w,z]=b,span=p.screenSpan;
 if(span<.16||span>.22||![...a,...b].every(x=>x.segments!.confidence>=.98&&x.screenSpan>=.97*span&&x.screenSpan<=1.03*span)||
   !a.every(x=>x.elbow>=75&&x.elbow<=103&&x.projectedElbow<=58&&x.image.y>=-.31&&x.image.y<=.02)||
   !b.every(x=>x.elbow>=91&&x.elbow<=108&&x.projectedElbow>=64&&x.projectedElbow<=85&&x.image.y>=1.10&&x.image.y<=1.30))return false;
 return p.projectedElbow<=14&&m.projectedElbow>=25&&k.projectedElbow>=40&&e.projectedElbow>=45&&
   p.image.x*sign>=.08&&p.image.x*sign<=.18&&e.image.x*sign>=.58&&(e.image.x-p.image.x)*sign>=.47&&
   (z.image.x-u.image.x)*sign>=.17&&Math.abs(z.image.y-u.image.y)<=.085&&
   p.metric.x*sign<=-.19&&e.metric.x*sign>=.28&&
   p.metric.z-e.metric.z>=.18&&u.metric.z-z.metric.z>=.12&&
   Math.abs((p.metric.z-e.metric.z)-(u.metric.z-z.metric.z))<=.10&&
   Math.abs(w.metric.z-k.metric.z)>=.18&&e.metric.y-p.metric.y<=-.18&&z.metric.y-u.metric.y<=-.10;
}
/** Two compact palms lower together while one folds away across the
 * chest. An apparent hook has measured depth retreat, not a forward arc. */
export function observedPairedChestReleaseCross(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,76,90,228,265,48))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[p,m,k,e]=a,[u,v,w,z]=b,span=p.screenSpan;
 if(span<.18||span>.39||![...a,...b].every(x=>x.segments!.confidence>=.98&&x.screenSpan>=.96*span&&x.screenSpan<=1.04*span)||
  !a.every(x=>x.elbow>=87&&x.elbow<=107&&x.projectedElbow>=28&&x.projectedElbow<=75&&x.image.x*sign<=-.23)||
  !b.every(x=>x.elbow>=82&&x.elbow<=109&&x.projectedElbow>=42&&x.projectedElbow<=66&&x.image.x*sign>=.23))return false;
 return p.projectedElbow<=39&&m.projectedElbow>=35&&k.projectedElbow>=52&&e.projectedElbow>=60&&
  p.image.x*sign>=-.34&&e.image.x*sign<=-.65&&(p.image.x-e.image.x)*sign>=.36&&
  e.metric.z-p.metric.z>=.19&&e.metric.z-k.metric.z>=.10&&z.metric.z>=u.metric.z-.025&&e.reach-p.reach<=.12&&
  e.metric.y-p.metric.y>=.12&&z.metric.y-u.metric.y>=.12&&e.image.y-p.image.y>=.10&&z.image.y-u.image.y>=.09&&
  w.metric.y-v.metric.y>=.02&&measuredRange(b.map(x=>x.image.x))<=.09;
}
/** A folded wrist moves down across the chest with a measured, low
 * resting counterpart; both metric and projection lack forward opening. */
export function observedFoldedCrossDownRelease(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,76,90,228,265,48))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[p,m,k,e]=a,span=p.screenSpan;
 if(span<.17||span>.23||![...a,...b].every(x=>x.segments!.confidence>=.98&&x.screenSpan>=.95*span&&x.screenSpan<=1.06*span)||
  !a.every(x=>x.elbow>=82&&x.elbow<=103&&x.projectedElbow<=28&&x.metric.z>=-1&&x.metric.z<=-.77)||
  !b.every(x=>x.elbow>=118&&x.elbow<=143&&x.projectedElbow>=112&&x.projectedElbow<=135&&x.image.y>=2.10&&x.metric.y>=1.10))return false;
 return p.image.x*sign>=.18&&m.image.x*sign>=.18&&k.projectedElbow<=8&&Math.abs(k.image.x)<=.07&&
   e.image.x*sign<=-.10&&(p.image.x-e.image.x)*sign>=.32&&e.image.y-p.image.y>=.48&&e.metric.y-p.metric.y>=.19&&
   e.metric.z>=p.metric.z-.02&&measuredRange(a.map(x=>x.metric.z))<=.055&&e.reach-p.reach<=.15&&
   measuredRange(b.map(x=>x.image.x))<=.11&&measuredRange(b.map(x=>x.image.y))<=.13&&measuredRange(b.map(x=>x.metric.z))<=.07;
}
export function observedCloseHighDiagonalOpening(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,38,46,118,134,36))return undefined;
 const pair=measuredPair(frames,side);if(!pair)return undefined;
 const {a,b}=pair,[p,q,k,e]=a,[u,,,w]=b;
 const span=p.screenSpan,dir=Math.sign(e.image.x);
 if(!dir||span<.25||span>.33||[...a,...b].some(v=>v.segments!.confidence<.96||!v.rearmQuality||v.screenSpan<.90*span||v.screenSpan>1.10*span)||
   p.elbow<67||p.elbow>86||p.projectedElbow>22||p.image.y<-.28||p.image.y>.08||
   q.elbow-p.elbow<15||k.elbow-q.elbow<8||k.projectedElbow<25||k.projectedElbow>65||
   e.elbow<115||e.elbow-p.elbow<30||e.projectedElbow<130||e.projectedElbow-k.projectedElbow<75||
   k.reach-p.reach<.32||e.reach-p.reach<.23||k.metric.z>p.metric.z-.17||
   e.metric.y>p.metric.y-.35||e.image.y>-.64||e.image.y-p.image.y>-.48||e.headScreen<.32||e.headScreen>.62||
   !a.every(v=>dir*v.image.x>.15)||dir*(e.image.x-p.image.x)<.43||
   !b.every(v=>v.elbow>=70&&v.elbow<=96&&v.projectedElbow<=20&&v.image.y>-.12&&v.image.y<.35))return undefined;
 const rel=(v:Arm,key:'x'|'y')=>(v.rawWrist![key]-v.rawShoulder![key])/span;
 return dir*(rel(e,'x')-rel(p,'x'))>=.40&&rel(p,'y')-rel(e,'y')>=.47&&
  rel(p,'y')-rel(q,'y')>=.20&&rel(q,'y')-rel(k,'y')>=.13&&
  measuredRange(b.map(v=>rel(v,'y')))<=.33&&measuredRange(b.map(v=>rel(v,'x')))<=.23&&
  Math.abs(w.metric.z-u.metric.z)<=.15?{rest:p,score:Math.hypot(e.image.x-p.image.x,e.image.y-p.image.y)+.32}:undefined;
}

/** Very close camera, one newly visible glove moves along the depth axis
 * while the other glove visibly drops back towards the chest. A compact-to-
 * extended world elbow and successive projected opening corroborate the
 * independent stroke; never infer a missing wrist or reopen a used glove. */
/** Measured inward glove crossover after a real opposite punch. A close
 * camera can foreshorten the elbow; require coherent raw wrist/shoulder
 * crossing + rising elbow, a genuine local folded rest, and reciprocal
 * opposite guard lowering. Never infer a hidden hand or use rhythm alone. */
export function observedCloseInwardGuardCross(frames:readonly Observation[],side:Side,acceptedOtherSourceAt:number|undefined){
 if(acceptedOtherSourceAt===undefined||!Number.isFinite(acceptedOtherSourceAt)||!measuredDelivery(frames,6,38,46,198,222,38))return;
 const pair=measuredPair(frames,side);if(!pair)return;const {a,b,sign}=pair,p=a[0],e=a[5],q=b[0],w=b[5],u=p.screenSpan;
 const gap=frames[0].sourceAt!-acceptedOtherSourceAt,elapsed=frames[5].sourceAt!-acceptedOtherSourceAt;
 if(gap<30||gap>70||elapsed<230||elapsed>285||u<.29||u>.36||
    ![...a,...b].every(v=>v.screenSpan>=.90*u&&v.screenSpan<=1.09*u&&v.segments!.confidence>=.97))return;
 const dx=(v:Arm)=>-sign*(v.rawWrist!.x-v.rawShoulder!.x)/u,dy=(v:Arm)=>(v.rawWrist!.y-v.rawShoulder!.y)/u;
 if(p.elbow<62||p.elbow>80||p.projectedElbow>18||p.reach>.76||p.reach<.60||
    p.image.y<.27||p.image.y>.42||p.headScreen<.94||p.headScreen>1.14||dx(p)<0||dx(p)>.12||dy(p)<.27||
    e.elbow<93||e.elbow>106||e.projectedElbow<20||e.projectedElbow>32||e.elbow-p.elbow<21||e.reach-p.reach<.14||
    e.metric.z-p.metric.z>-.05||e.image.y>-.29||e.image.y<-.43||e.headScreen>.32||
    dx(e)-dx(p)<.40||dy(p)-dy(e)<.64||p.elbowImage.y-e.elbowImage.y<.82||
    a.some((v,i)=>i>0&&(dx(v)-dx(a[i-1])<.015||dy(a[i-1])-dy(v)<.010))||
    q.projectedElbow<24||q.projectedElbow>40||w.projectedElbow>10||
    dy(w)-dy(q)<.65||w.image.y-q.image.y<.48||w.headScreen-q.headScreen<.26||
    b.some((v,i)=>i>0&&dy(v)<dy(b[i-1])-.015))return;
 return {rest:p,score:Math.hypot(e.image.x-p.image.x,e.image.y-p.image.y,e.reach-p.reach)+.25};
}
export function observedCloseReciprocalDepthReacquire(frames:readonly Observation[],side:Side){
 const n=frames.length;if(n!==3&&n!==4||!measuredDelivery(frames,n,38,46,n===3?78:118,n===3?90:134,36))return undefined;
 const pair=measuredPair(frames,side);if(!pair)return undefined;
 const {a,b,sign}=pair,p=a[0],e=a[n-1],q=b[0],w=b[n-1],u=p.screenSpan;
 if(u<.50||u>.59||[...a,...b].some(v=>v.screenSpan<.90*u||v.screenSpan>1.06*u)||
  !a.every(v=>v.segments!.confidence>=.90)||!b.every(v=>v.segments!.confidence>=.96&&v.projectedElbow<=45)||
  p.elbow<83||p.elbow>100||p.projectedElbow>35||p.reach<.85||p.reach>.99||
  e.elbow<130||e.elbow>139||e.projectedElbow<60||e.projectedElbow>75||e.elbow-p.elbow<33||
  e.reach-p.reach<.38||e.metric.z-p.metric.z>-.38||e.metric.z> -1.28||
  !a.every((v,i)=>!i||v.elbow>a[i-1].elbow+7&&v.projectedElbow>a[i-1].projectedElbow+6&&v.reach>a[i-1].reach+.035)||
  p.headScreen<.60||p.headScreen>.83||e.headScreen<.63||e.headScreen>.84||Math.abs(e.image.y-p.image.y)>.15||
  e.image.x*sign<.31||e.image.x*sign>.50||
  q.projectedElbow>20||w.projectedElbow>42||w.image.y-q.image.y<.30||
  p.metric.z-e.metric.z-(q.metric.z-w.metric.z)<.13||e.reach-p.reach-(w.reach-q.reach)<.09)return undefined;
 const rel=(v:Arm,key:'x'|'y')=>(v.rawWrist![key]-v.rawShoulder![key])/u;
 return sign*(rel(e,'x')-rel(p,'x'))>=.065&&Math.abs(rel(e,'y')-rel(p,'y'))<=.17&&
   rel(w,'y')-rel(q,'y')>=.32&&rel(w,'y')>=.44&&
   a.every((v,i)=>!i||v.metric.z<a[i-1].metric.z-.032)?
   {rest:p,peak:e,score:Math.hypot(e.reach-p.reach,e.metric.z-p.metric.z,e.image.x-p.image.x)+.25}:undefined;
}

/** Low box/shelf placement can open the projected elbow as both wrists
 * descend and the shoulder span expands, without forward reach. Require
 * three consecutive observed samples and both arms; do not reject a low
 * punch that actually advances. Only reserve this candidate, not readiness. */
export function observedSparseLowPlacementCross(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,3,119,131,242,258,32))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,[p,q,r]=a,[u,,w]=b;
 if(!a.every(x=>x.segments!.confidence>=.89&&x.image.y>=1.62&&x.image.y<=2.15&&x.metric.y>=1.18&&x.headScreen>=1.9&&x.borderY>=.73&&x.borderY<=.85&&x.elbow>=108&&x.elbow<=150&&x.projectedElbow>=100&&x.projectedElbow<=149)||
    !b.every(x=>x.segments!.confidence>=.5&&x.segments!.confidence<=.74&&x.image.y>=1.42&&x.image.y<=1.91&&x.metric.y>=1.02&&x.elbow>=130&&x.projectedElbow>=150&&x.borderY>=.73&&x.borderY<=.85))return false;
 if(p.screenSpan<.075||p.screenSpan>.105||r.screenSpan<1.16*p.screenSpan||r.screenSpan>1.35*p.screenSpan||q.screenSpan<p.screenSpan||r.screenSpan<q.screenSpan||
    b.some((x,i)=>Math.abs(x.screenSpan-a[i].screenSpan)>.003))return false;
 const rel=(x:Arm)=>x.rawWrist!.x-x.rawShoulder!.x,dy=(x:Arm,z:Arm)=>z.rawWrist!.y-x.rawWrist!.y;
 return sign*(r.metric.x-p.metric.x)>=.45&&sign*(rel(r)-rel(p))>=.060&&sign*(rel(q)-rel(p))>=.028&&sign*(rel(r)-rel(q))>=.028&&
   sign*(w.metric.x-u.metric.x)>=.11&&sign*(rel(w)-rel(u))>=.025&&dy(p,r)>=.017&&dy(u,w)>=.010&&
   r.metric.z-p.metric.z>=.17&&q.metric.z-p.metric.z>=.045&&r.metric.z-q.metric.z>=.055&&w.metric.z-u.metric.z>=.23&&
   r.reach<=p.reach-.065&&r.elbow-p.elbow>=13&&r.projectedElbow-p.projectedElbow>=18&&
   Math.abs(r.metric.y-p.metric.y)<=.085&&Math.abs(w.metric.y-u.metric.y)<=.10;
}
/** Distant unilateral shelf-reaching: an arm opens gradually while the
 * visible opposite arm stays long and hangs. Require actual wrist motion
 * relative to shoulder, not apparent projection alone. A normal guarded
 * uppercut/punch is not blocked by this limited observed pattern. */
export function observedDistantShelfLift(frames:readonly Observation[],side:Side){
 const n=frames.length;if(n!==3&&n!==4||!measuredDelivery(frames,n,78,96,n===3?163:245,n===3?190:284,38))return false;
 const p=measuredPair(frames,side);if(!p)return false;const {a,b}=p,first=a[0],last=a[n-1],rel=(x:Arm,k:'x'|'y')=>x.rawWrist![k]-x.rawShoulder![k];
 if(!a.every(x=>x.screenSpan>=.042&&x.screenSpan<=.10&&x.segments!.confidence>=.88&&x.elbow>=85&&x.elbow<=140&&x.projectedElbow>=40&&x.projectedElbow<=137)||
    !b.every(x=>x.segments!.confidence>=.58&&x.elbow>=128&&x.projectedElbow>=120&&x.image.y>=1.75&&x.metric.y>=1.02&&x.headScreen>=2.65&&rel(x,'y')>=.093))return false;
 const dir=Math.sign(rel(first,'x'));if(!dir||!a.every(x=>dir*rel(x,'x')>=.023)||!a.every((x,i)=>!i||rel(x,'y')<rel(a[i-1],'y')-.012))return false;
 return Math.abs(rel(last,'x'))>=.045&&dir*(rel(last,'x')-rel(first,'x'))>=.005&&rel(first,'y')-rel(last,'y')>=.065&&
   first.image.y-last.image.y>=.85&&last.image.y<=-.15&&Math.abs(last.image.x)>=.75&&last.headScreen<=1.42&&
   last.projectedElbow-Math.min(...a.map(x=>x.projectedElbow))>=25&&last.elbow>=117&&last.reach-Math.min(...a.map(x=>x.reach))>=.066&&
   measuredRange(b.map(x=>rel(x,'y')))<=.022&&last.screenSpan<=first.screenSpan*1.02;
}
/** Two low hands traveling together as the upper body turns/places a
 * carried object. Both hands must independently translate relative to
 * their shoulders in the same direction; the opposite is not a guard. */
export function observedDistantPairedLowPlacement(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,86,96,266,280,38))return false;
 const p=measuredPair(frames,side);if(!p)return false;const {a,b}=p,[x,,,z]=a,[u,,,w]=b,rel=(v:Arm,k:'x'|'y')=>v.rawWrist![k]-v.rawShoulder![k];
 if(![...a,...b].every(v=>v.screenSpan>=.065&&v.screenSpan<=.10&&v.segments!.confidence>=.55&&v.image.y>=.50&&v.image.y<=1.75&&v.metric.y>=.53&&v.metric.y<=1.15&&rel(v,'y')>=.035&&v.borderY>=.54&&v.borderY<=.82))return false;
 const dir=Math.sign(rel(x,'x'));if(!dir||![...a,...b].every(v=>dir*rel(v,'x')>=.012&&dir*v.image.x>=.14))return false;
 return dir*(rel(z,'x')-rel(x,'x'))>=.040&&dir*(rel(w,'x')-rel(u,'x'))>=.015&&dir*(z.rawShoulder!.x-x.rawShoulder!.x)>=.023&&dir*(w.rawShoulder!.x-u.rawShoulder!.x)>=.007&&
   dir*(z.image.x-x.image.x)>=.55&&dir*(w.image.x-u.image.x)>=.27&&z.metric.z<=x.metric.z-.22&&w.metric.z<=u.metric.z-.10&&
   z.elbow-x.elbow>=7&&z.reach-x.reach>=.10&&w.reach-u.reach>=.15&&z.screenSpan<=x.screenSpan*1.02&&
   measuredRange(a.map(v=>rel(v,'y')))<=.030&&measuredRange(b.map(v=>rel(v,'y')))<=.045;
}
/** Paired high folded arms near the image border. A seated/reclined
 * body motion can rotate both shoulder-relative wrist vectors without an
 * independently extended arm. Demand all four measured observations. */
export function observedCloseHighFoldedPair(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,65,95,225,255,35))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,all=[...a,...b],u=Math.min(...all.map(v=>v.screenSpan));
  if(u<.19||Math.max(...all.map(v=>v.screenSpan))>.29||Math.max(...all.map(v=>v.screenSpan))>1.22*u)return false;
  if(!all.every(v=>v.segments!.confidence>=.81&&v.borderY>=.025&&v.borderY<=.17&&
      v.headScreen>=.52&&v.headScreen<=.83&&v.elbow>=76&&v.elbow<=125&&v.projectedElbow<=82&&
      v.reach>=.75&&v.reach<=1.33&&v.metric.z<=-.57&&v.image.y<=-.18))return false;
  if(!a.every((v,i)=>v.image.x*b[i].image.x>0&&Math.abs(v.image.x)>=.03&&Math.abs(b[i].image.x)>=.03&&
      Math.abs(Math.hypot(v.rawShoulder!.x-b[i].rawShoulder!.x,v.rawShoulder!.y-b[i].rawShoulder!.y)-v.screenSpan)<=.025*v.screenSpan))return false;
  // A final frontal alignment marker may appear as the torso settles.
  // Permit that one endpoint only when both actual wrists are pinned and
  // the candidate arm has no additional extension.
  if(all.some(v=>v.rearmQuality)&&!(a.slice(0,3).concat(b.slice(0,3)).every(v=>!v.rearmQuality)&&
    a[3].rearmQuality&&b[3].rearmQuality&&[a,b].every(xs=>Math.hypot(xs[3].rawWrist!.x-xs[2].rawWrist!.x,xs[3].rawWrist!.y-xs[2].rawWrist!.y)<=.085*u)&&
    a[3].elbow<=a[2].elbow&&a[3].reach<=a[2].reach))return false;
  const folded=[a,b].find(xs=>xs.every(v=>v.projectedElbow<=45)&&xs[3].projectedElbow<=12&&xs[3].reach<=1.08);
  if(!folded||a[3].reach>1.25||a[3].elbow>115)return false;
  return folded.every((v,i)=>!i||Math.abs(v.rawWrist!.x-folded[i-1].rawWrist!.x)<=.27*u&&
      Math.abs(v.rawWrist!.y-folded[i-1].rawWrist!.y)<=.27*u)&&
    (a[3].projectedElbow<=12||a[3].projectedElbow-a[1].projectedElbow<=7)&&
    (a[3].elbow-a[1].elbow<=15||a[3].projectedElbow<=12);
}
/** A far weak projected slash from a wrist that reverses its image path
 * behind the shoulder while the independently visible counterpart holds
 * its position. No inferred missing joint or generalized slash ban. */
export function observedWeakRearRowSlash(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,60,75,185,215,30))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,[p,m,n,e]=a,u=Math.min(...a.map(v=>v.screenSpan));
  if(u<.053||Math.max(...a.map(v=>v.screenSpan))>.082||Math.max(...a.map(v=>v.screenSpan))>1.25*u)return false;
  if(!a.every(v=>v.segments!.confidence>=.43&&v.segments!.confidence<=.60&&!v.rearmQuality&&v.metric.z>=.20&&
    v.elbow>=135&&v.reach>=1.10&&v.reach<=1.55)||!b.every(v=>v.segments!.confidence>=.90&&v.image.y>=1.55&&
      v.elbow>=76&&v.elbow<=102&&v.projectedElbow>=62&&v.projectedElbow<=85&&v.metric.z>=.15))return false;
  const fixed=b[0].rawWrist!;
  return b.every(v=>Math.abs(v.rawWrist!.x-fixed.x)<=.06*u&&Math.abs(v.rawWrist!.y-fixed.y)<=.14*u)&&
    p.projectedElbow>=140&&m.projectedElbow>=155&&n.projectedElbow>=155&&e.projectedElbow<=95&&
    p.image.y<=-.25&&m.image.y>=.55&&n.image.y<=m.image.y-.18&&e.image.y>=.75&&
    Math.sign(p.image.x)===Math.sign(n.image.x)&&n.image.x*p.image.x>0&&e.image.x*p.image.x<0&&
    e.metric.z>=p.metric.z+.35&&e.elbow-p.elbow<=10;
}
/** A sparse observed balancing excursion may produce phantom arm extension.
 * Require actual paired observations and a physical contradiction, rather
 * than infer legs or reject every lateral movement. No future frames. */
export function observedSparseBalanceArm(frames:readonly Observation[],side:Side,kind:'punch'|'slash'|'uppercut'){
  const n=frames.length;
  if(n===5){
    if(kind!=='punch'||!measuredDelivery(frames,5,50,82,245,285,45))return false;
    const pair=measuredPair(frames,side);if(!pair)return false;
    const {a,b}=pair,p=a[0],e=a[4],u=p.screenSpan,q=b[0],z=b[4];
    const dx=e.rawShoulder!.x-p.rawShoulder!.x,wx=e.rawWrist!.x-p.rawWrist!.x;
    // Both compact arms translate together, while projected shoulder
    // scale collapses. Weak depth expansion alone is not a forward launch.
    const complementary=u>=.09&&u<=.12&&e.screenSpan<=.86*u&&e.screenSpan>=.70*u&&
      a.every(x=>x.segments!.confidence>=.92&&x.projectedElbow<=22&&x.elbow<=100)&&
      b.every(x=>x.segments!.confidence>=.87&&x.projectedElbow<=30&&x.elbow<=108)&&
      p.elbow<=80&&e.elbow>=91&&e.elbow-p.elbow>=16&&e.projectedElbow<=8&&
      p.metric.z-e.metric.z>=.16&&p.metric.z-e.metric.z<=.30&&e.reach-p.reach>=.19&&
      Math.abs(dx)>=.55*u&&dx*wx>0&&Math.abs(wx-dx)<=.20*u&&
      Math.abs(z.rawShoulder!.x-q.rawShoulder!.x-dx)<=.18*u&&
      Math.abs(z.rawWrist!.x-q.rawWrist!.x-dx)<=.24*u&&Math.abs(e.metric.x-p.metric.x)<=.25;
    return complementary||u>=.105&&u<=.15&&e.screenSpan<=.80*u&&e.screenSpan>=.65*u&&
      a.every(x=>x.segments!.confidence>=.87&&x.projectedElbow<=30&&x.elbow<=100)&&
      b.every(x=>x.segments!.confidence>=.91&&x.projectedElbow<=22&&x.elbow<=92)&&
      p.projectedElbow<=14&&p.elbow<=85&&e.elbow>=91&&e.elbow-p.elbow>=15&&
      p.metric.z-e.metric.z>=.23&&p.metric.z-e.metric.z<=.39&&e.reach-p.reach>=.23&&
      Math.abs(dx)>=.40*u&&dx*wx>0&&Math.abs(wx-dx)<=.20*u&&
      Math.abs(z.rawShoulder!.x-q.rawShoulder!.x-dx)<=.18*u&&
      Math.abs(z.rawWrist!.x-q.rawWrist!.x-dx)<=.18*u&&
      Math.abs(e.metric.x-p.metric.x)<=.12&&Math.abs(e.metric.y-p.metric.y)<=.10;
  }
  if(!measuredDelivery(frames,4,50,82,180,225,45))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,p=a[0],m=a[1],q=a[2],e=a[3],u=p.screenSpan;
  if(a.some(x=>x.screenSpan<.045||x.screenSpan>.16||x.segments!.confidence<.65))return false;
  if(kind==='uppercut'){
    return u>=.08&&u<=.11&&m.screenSpan<=.70*u&&e.screenSpan>=1.0*u&&
      p.projectedElbow>=155&&m.projectedElbow>=120&&q.projectedElbow>=90&&e.projectedElbow>=150&&
      a.every(x=>x.elbow>=130&&x.segments!.confidence>=.72&&x.segments!.confidence<=.86)&&
      b.every(x=>x.projectedElbow>=140&&x.elbow>=155&&x.metric.z>=.85&&x.segments!.confidence>=.83)&&
      m.metric.z>=.85&&q.metric.z>=.25&&e.metric.z>=.3&&e.metric.z>=q.metric.z-.08&&
      p.image.y>=1.5&&e.image.y>=.4&&e.image.y<=.8&&e.reach<=p.reach-.25&&
      Math.abs(e.rawWrist!.x-m.rawWrist!.x)>=1.5*u;
  }
  if(kind==='slash'){
    // No true slash: an already long arm retreats through depth, the
    // final projected opening comes from an abrupt association change.
    return u>=.082&&u<=.12&&a.every(x=>x.segments!.confidence>=.82)&&
      b.every(x=>x.projectedElbow>=155&&x.elbow>=130&&x.image.y>=1.75&&x.segments!.confidence>=.79)&&
      p.projectedElbow<=90&&p.elbow>=122&&p.reach>=1.10&&p.metric.z<=-.50&&
      m.metric.z-p.metric.z>=.15&&q.metric.z-m.metric.z>=.12&&e.metric.z-q.metric.z>=.85&&
      e.metric.z>=.65&&e.projectedElbow>=140&&e.elbow>=158&&e.reach<=p.reach-.08&&
      Math.abs(e.rawShoulder!.x-p.rawShoulder!.x)<=.20*u&&
      e.rawWrist!.y-p.rawWrist!.y>=.32*u;
  }
  const dx=e.rawShoulder!.x-p.rawShoulder!.x,wx=e.rawWrist!.x-p.rawWrist!.x;
  const compactContinuation=u>=.085&&u<=.105&&e.screenSpan>=.86*u&&e.screenSpan<=1.0*u&&
    a.every(x=>x.segments!.confidence>=.93&&x.projectedElbow<=18&&x.elbow<=100)&&
    b.every(x=>x.segments!.confidence>=.89&&x.projectedElbow<=28&&x.elbow<=108)&&
    p.elbow<=80&&e.elbow>=91&&e.projectedElbow<=8&&p.metric.z-e.metric.z>=.12&&p.metric.z-e.metric.z<=.30&&
    e.reach-p.reach>=.15&&Math.abs(dx)>=.55*u&&dx*wx>0&&Math.abs(wx-dx)<=.18*u&&
    Math.abs(b[3].rawShoulder!.x-b[0].rawShoulder!.x-dx)<=.15*u&&
    Math.abs(b[3].rawWrist!.x-b[0].rawWrist!.x-dx)<=.21*u&&
    Math.abs(e.metric.x-p.metric.x)<=.23;
  const pairedRetreat=u>=.105&&u<=.135&&e.screenSpan<=.82*u&&
    b.every(x=>x.projectedElbow>=150&&x.elbow>=130&&x.image.y>=1.0&&x.segments!.confidence>=.79)&&
    a.every(x=>x.segments!.confidence>=.88)&&p.projectedElbow<=65&&p.elbow>=110&&p.metric.z<=-.5&&
    m.metric.z-p.metric.z>=.35&&q.metric.z-m.metric.z>=.35&&e.metric.z-q.metric.z>=.5&&
    e.metric.z>=.85&&e.projectedElbow>=150&&e.elbow>=160&&e.image.y>=.05&&
    e.rawWrist!.y-p.rawWrist!.y>=.30*u;
  const retreat=u>=.10&&u<=.14&&e.screenSpan<=.80*u&&e.screenSpan>=.60*u&&
    a.every(x=>x.segments!.confidence>=.87)&&p.projectedElbow>=115&&p.elbow>=125&&p.metric.z>=-.35&&
    m.projectedElbow>=125&&q.projectedElbow<=55&&q.metric.z<=-.40&&
    e.projectedElbow>=105&&e.elbow>=150&&e.metric.z>=.95&&e.metric.z-q.metric.z>=1.3&&
    e.reach>=1.55&&e.segments!.upper>=.88&&e.segments!.fore>=.70&&
    b[0].projectedElbow>=145&&b[1].reach<=.35&&b[1].projectedElbow<=20&&b[2].projectedElbow>=120;
  const collapse=u>=.058&&u<=.085&&p.projectedElbow>=150&&p.reach>=1.85&&p.metric.z>=.85&&
    m.reach<=.13&&m.elbow<=35&&m.segments!.upper<=.24&&m.segments!.fore<=.23&&
    m.segments!.confidence>=.65&&m.segments!.confidence<=.85&&
    q.projectedElbow>=145&&e.projectedElbow>=150&&q.elbow>=140&&e.elbow>=145&&
    q.reach>=1.25&&e.reach>=1.45&&q.image.y>=.75&&e.image.y>=1.40&&
    e.rawWrist!.y-q.rawWrist!.y>=.85*q.screenSpan&&e.metric.z>=q.metric.z-.13&&
    e.screenSpan>=1.55*u&&b[2].projectedElbow<=15&&b[3].projectedElbow<=50;
  return compactContinuation||pairedRetreat||retreat||collapse;
}
/** Both hands remain physically attached to the hips while a bend turns
 * the trunk; no independent glove travel. Only use visible hips (not required
 * for upper profile and never guessed), stable arms and measured timing. */
export function observedHipPinnedTrunkHook(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,55,78,185,215,45))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,p=a[0],e=a[3],q=b[0],z=b[3],u=p.screenSpan;
  const offset=(x:Arm,k:'x'|'y')=>x.hipImage![k]*x.screenSpan;
  if(![...a,...b].every(x=>!!x.hipImage&&Number.isFinite(x.hipImage.x)&&Number.isFinite(x.hipImage.y)&&
      x.screenSpan>=.075&&x.screenSpan<=.11&&x.segments!.confidence>=.90&&x.image.y>=1.60&&
      x.metric.y>=.95&&x.metric.y<=1.30&&Math.abs(x.metric.z)<=.22&&
      Math.abs(x.hipImage.x)>=.44&&Math.abs(x.hipImage.x)<=.80&&x.hipImage.y<=-.35&&x.hipImage.y>=-.98))return false;
  if(!a.every(x=>x.projectedElbow>=93&&x.projectedElbow<=120&&x.elbow>=98&&x.elbow<=125)||
     !b.every(x=>x.projectedElbow>=80&&x.projectedElbow<=103&&x.elbow>=85&&x.elbow<=115))return false;
  const s=Math.sign(p.hipImage!.x);
  if(!s||a.some(x=>x.hipImage!.x*s<=0)||b.some(x=>x.hipImage!.x*s>=0))return false;
  return measuredRange(a.map(x=>x.reach))<=.08&&measuredRange(b.map(x=>x.reach))<=.17&&
    Math.abs(e.metric.z-p.metric.z)<=.12&&Math.abs(z.metric.z-q.metric.z)<=.15&&
    [a,b].every(seq=>measuredRange(seq.map(x=>offset(x,'x')))<=.20*u&&
      measuredRange(seq.map(x=>offset(x,'y')))<=.20*u)&&
    Math.abs(e.rawWrist!.x-p.rawWrist!.x)<=.23*u&&Math.abs(z.rawWrist!.x-q.rawWrist!.x)<=.10*u&&
    Math.abs(e.rawWrist!.y-p.rawWrist!.y)<=.26*u&&Math.abs(z.rawWrist!.y-q.rawWrist!.y)<=.20*u&&
    e.screenSpan<=.97*u&&s*(e.metric.x-p.metric.x)<=-.20&&s*(z.metric.x-q.metric.x)<=-.13&&
    s*(e.rawShoulder!.x-p.rawShoulder!.x)>=.045*u&&s*(z.rawShoulder!.x-q.rawShoulder!.x)>=.08*u;
}
/** Low-confidence folded-to-open projection during a paired cross-body
 * exercise: an already long opposing arm sweeps with a sharp camera/torso
 * scale change. A narrow final strike veto, not a universal confidence gate. */
export function observedWeakCrossSweepPunch(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,55,78,185,215,45))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,p=a[0],e=a[3],q=b[0],z=b[3],u=p.screenSpan,sgn=Math.sign(q.image.x);
  if(!sgn||u<.043||u>.056||e.screenSpan<1.27*u||e.screenSpan>1.60*u||
    a.some(x=>x.segments!.confidence<.44||x.segments!.confidence>.57||x.screenSpan<.039||x.screenSpan>.080||
      x.metric.y<.28||x.metric.y>.85||x.image.x*sgn<.12||x.image.y<.45)||
    b.some(x=>x.segments!.confidence<.88||x.projectedElbow<157||x.elbow<125||x.reach<1.20||
      x.metric.z> -1.05||x.image.x*sgn<1.75))return false;
  return p.reach<=.70&&e.reach-p.reach>=.42&&p.segments!.fore<=.34&&e.segments!.fore>=.59&&
    p.metric.z-e.metric.z>=.40&&e.metric.z<=-.80&&
    e.projectedElbow>=82&&e.elbow>=124&&
    (e.rawWrist!.x-p.rawWrist!.x)*sgn>=.73*u&&
    p.rawShoulder!.y-e.rawShoulder!.y>=.26*u&&q.rawShoulder!.y-z.rawShoulder!.y>=.65*u&&
    Math.abs(z.rawWrist!.x-q.rawWrist!.x)<=.25*u;
}
/** Opposed bilateral hand opening of a carried/resistance object.
 * Only late straight candidates with actual paired outward glove travel,
 * stable shoulders and insufficient independent depth/extension qualify.
 * No blanket ban on lateral punches or high guard, no future samples. */
export function observedPairedBandOpening(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,55,78,185,215,55))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,p=a[0],e=a[3],q=b[0],z=b[3],u=p.screenSpan;
  const sign=Math.sign(p.rawShoulder!.x-q.rawShoulder!.x);
  if(!sign||u<.14||u>.26||[...a,...b].some(x=>x.segments!.confidence<.93||
    x.screenSpan<.13||x.screenSpan>.28)||measuredRange(a.map(x=>x.screenSpan))>.25*u)return false;
  if(e.image.x*sign<.24||z.image.x*sign>-.22||
    (p.image.x*sign>-.14&&q.image.x*sign<.28)||
    (e.rawWrist!.x-p.rawWrist!.x)*sign<.27*u||(z.rawWrist!.x-q.rawWrist!.x)*sign>-.20*u||
    (e.rawWrist!.x-z.rawWrist!.x-p.rawWrist!.x+q.rawWrist!.x)*sign<.85*u||
    Math.abs(e.rawShoulder!.x-p.rawShoulder!.x)>.15*u||
    Math.abs(z.rawShoulder!.x-q.rawShoulder!.x)>.26*u||e.reach-p.reach>.20)return false;
  const lowOpening=p.image.y>=.48&&p.image.y<=.95&&e.image.y>=.40&&e.image.y<=.88&&
    q.image.y>=.35&&q.image.y<=.72&&z.image.y>=.10&&z.image.y<=.46&&
    p.projectedElbow<=68&&e.projectedElbow>=145&&p.metric.z<=-.65&&e.metric.z>=p.metric.z-.06&&
    Math.abs(e.reach-p.reach)<=.13&&z.reach<=q.reach-.11&&z.metric.z>=q.metric.z+.08&&
    (e.rawWrist!.x-p.rawWrist!.x)*sign>=.72*u;
  const highOpening=[p,q].every(x=>x.image.y>=-.16&&x.image.y<=.22&&x.projectedElbow<=32&&x.metric.z<=-.78&&x.reach>=.90)&&
    [e,z].every(x=>x.image.y>=-.70&&x.image.y<=.15&&x.metric.z<=-.78)&&
    e.projectedElbow<=65&&p.metric.z-e.metric.z<=.24&&q.metric.z-z.metric.z<=.26&&
    a.every(x=>x.metric.y<=.30)&&b.every(x=>x.metric.y<=.35)&&
    Math.abs(e.rawWrist!.y-p.rawWrist!.y)<=.52*u&&Math.abs(z.rawWrist!.y-q.rawWrist!.y)<=.45*u;
  return lowOpening||highOpening;
}
/** Real paired suspension clock-press, split-fly and inverted-row
 * contradictions. Require the exact observed temporal shape and raw
 * pinned hand/shoulder evidence, not a direction or confidence veto
 * alone; independent measured sparse true punches remain available. */
export function observedPairedSuspensionTransport(frames:readonly Observation[],side:Side,kind:'punch'|'uppercut'){
  const n=frames.length;
  if(n===3?!measuredDelivery(frames,3,85,115,185,215,40):n===4?!measuredDelivery(frames,4,55,79,185,215,40):true)return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,p=a[0],e=a[n-1],q=b[0],z=b[n-1],u=p.screenSpan;
  const x=(v:Arm)=>v.image.x*sign;
  const pin=(v:Arm[],role:'rawWrist'|'rawShoulder',rx:number,ry:number)=>
    measuredRange(v.map(t=>t[role]!.x))<=rx*u&&measuredRange(v.map(t=>t[role]!.y))<=ry*u;
  if(u<.055||u>.09||a.some(t=>t.rearmQuality||t.screenSpan<.055||t.screenSpan>.095)||b.some(t=>t.rearmQuality)||a.some((t,i)=>Math.abs(Math.hypot(t.rawShoulder!.x-b[i].rawShoulder!.x,t.rawShoulder!.y-b[i].rawShoulder!.y)-t.screenSpan)>.025*t.screenSpan))return false;
  if(kind==='punch'&&u>=.078&&u<=.088){
    // Far already-long arm barely changes reach and moves rearward/laterally
    // relative to an actual pinned, folded, reliably observed near glove.
    if(n===3&&a.every(t=>t.segments!.confidence>=.71&&t.segments!.confidence<=.77&&t.elbow>=145&&t.projectedElbow>=121&&t.reach>=.87&&t.reach<=.94&&t.metric.z>=.12&&t.metric.z<=.38&&x(t)>=.44&&x(t)<=.84)&&
      b.every(t=>t.segments!.confidence>=.95&&t.elbow>=49&&t.elbow<=66&&t.projectedElbow>=45&&t.projectedElbow<=57&&t.image.y>=.85&&t.image.y<=1.04)&&
      pin(b,'rawWrist',.025,.035)&&pin(b,'rawShoulder',.04,.05)&&pin(a,'rawShoulder',.035,.04)&&
      e.elbow>=169&&e.projectedElbow>=155&&Math.abs(e.reach-p.reach)<=.035&&p.metric.z-e.metric.z>=.13&&
      (e.rawWrist!.x-p.rawWrist!.x)*sign>=.17*u&&(e.rawWrist!.x-p.rawWrist!.x)*sign<=.31*u&&
      Math.abs(e.rawWrist!.y-p.rawWrist!.y)<=.20*u)return true;
    // The near long arm opens laterally while the opposite weak handle
    // association stays physically pinned. Depth is posterior, not a
    // genuine independent forward or sparse return pulse.
    if(a.every(t=>t.segments!.confidence>=.93&&t.segments!.confidence<=.98&&t.elbow>=123&&t.projectedElbow>=120&&t.reach>=1.04&&t.metric.z>=.08&&x(t)>=1.12)&&
      b.every(t=>t.segments!.confidence>=.46&&t.segments!.confidence<=.69&&t.image.y>=.70&&t.image.y<=.79)&&
      pin(a,'rawShoulder',.06,.06)&&pin(b,'rawWrist',.12,.045)&&pin(b,'rawShoulder',.045,.055)&&
      e.metric.z>=.65&&e.metric.z>=p.metric.z+.06&&e.elbow>=148&&e.projectedElbow>=164&&
      e.reach-p.reach>=.15&&x(e)-x(p)>=.22&&x(e)>=1.54&&e.image.y<=.42&&
      (e.rawWrist!.x-p.rawWrist!.x)*sign>=.23*u&&e.rawWrist!.y<=p.rawWrist!.y-.16*u)return true;
    // Far segment geometry collapses and re-associates while the
    // other near arm is verifiably long, opposite and held rearward.
    if(n===4&&a.every(t=>t.segments!.confidence>=.49&&t.segments!.confidence<=.54&&t.image.y>=.64&&t.image.y<=.82)&&
      b.every(t=>t.segments!.confidence>=.93&&t.elbow>=145&&t.projectedElbow>=160&&t.reach>=1.30&&t.metric.z>=.68)&&
      pin(a,'rawShoulder',.055,.045)&&pin(b,'rawShoulder',.065,.065)&&
      p.elbow>=168&&a[1].elbow<=114&&a[1].reach<=.63&&p.reach-a[1].reach>=.28&&e.elbow>=160&&
      e.reach-a[1].reach>=.38&&a[1].metric.z<=-.07&&e.metric.z>=.55&&e.projectedElbow<=130&&
      e.image.x*sign<=.23&&(e.rawWrist!.x-p.rawWrist!.x)*sign<=-.25*u)return true;
    // Separate far arm re-association: an already extended projected
    // silhouette abruptly folds then becomes long, low absolute reach,
    // while the opposing compact hand remains pinned.
    if(n===3&&a.every(t=>t.segments!.confidence>=.82&&t.segments!.confidence<=.88&&t.reach<=.85&&t.metric.z<=-.10)&&
      b.every(t=>t.segments!.confidence>=.95&&t.elbow>=48&&t.elbow<=77&&t.projectedElbow<=58&&t.image.y>=.9)&&
      pin(b,'rawWrist',.035,.045)&&pin(a,'rawShoulder',.035,.20)&&
      p.projectedElbow>=135&&a[1].projectedElbow<=16&&a[1].elbow<=75&&a[1].reach<=.46&&
      p.reach-a[1].reach>=.22&&e.reach-a[1].reach>=.35&&e.projectedElbow>=172&&
      e.segments!.fore-a[1].segments!.fore>=.19&&a[1].metric.z-e.metric.z>=.14&&
      (e.rawWrist!.x-a[1].rawWrist!.x)*sign<=.54*u&&Math.abs(e.rawWrist!.y-a[1].rawWrist!.y)<=.14*u)return true;
  }
  // In a supported sprinter-row, a vertical pull and shoulder travel
  // produce a transient collapsed projected elbow. Both raw hands stay
  // horizontally pinned, and the candidate moves posterior in body space.
  if(kind==='punch'&&n===4&&u>=.075&&u<=.085&&
      a.every(t=>t.segments!.confidence>=.56&&t.segments!.confidence<=.78&&Math.abs(t.image.x)<=.18)&&
      b.every(t=>t.segments!.confidence>=.58&&t.segments!.confidence<=.78&&Math.abs(t.image.x)<=.26)&&
      pin(a,'rawWrist',.16,1.15)&&pin(b,'rawWrist',.16,1.45)&&pin(a,'rawShoulder',.10,1.55)&&pin(b,'rawShoulder',.15,1.55)&&
      p.elbow>=105&&p.projectedElbow>=108&&p.image.y>=1.85&&
      a[1].elbow<=35&&a[1].projectedElbow<=9&&a[1].reach<=.24&&a[1].image.y<0&&
      a[2].elbow>=110&&a[2].projectedElbow<=23&&a[2].metric.z>=.72&&
      e.elbow>=123&&e.projectedElbow>=115&&e.reach>=1.0&&e.metric.z>=.79&&e.image.y>=.88&&
      b[1].image.y<=-1.05&&b[2].image.y<=-.95&&z.image.y>=.15&&z.reach<=.44&&
      e.rawShoulder!.y-p.rawShoulder!.y>=.95*u&&
      Math.abs(e.rawWrist!.x-p.rawWrist!.x)<=.15*u&&Math.abs(z.rawWrist!.x-q.rawWrist!.x)<=.15*u)return true;
  // Reclined inverted-row: two weak arms near vertical projection,
  // physically pinned candidate wrist X in raw camera space, but large
  // contradictory depth/geometry changes, not outward punch or lift.
  if(u>=.071&&u<=.086&&a.every(t=>t.segments!.confidence>=.47&&t.segments!.confidence<=.69&&Math.abs(t.image.x)<=.24)&&
    b.every(t=>t.segments!.confidence>=.45&&t.segments!.confidence<=.69&&Math.abs(t.image.x)<=.27)){
    if(kind==='punch'&&n===4&&pin(a,'rawWrist',.025,.26)&&pin(a,'rawShoulder',.045,.30)&&
      a.every(t=>t.projectedElbow>=38&&t.projectedElbow<=61&&t.image.y<=-.61&&t.metric.y<=-.30)&&
      p.elbow<=43&&e.elbow>=86&&e.elbow<=100&&e.reach-p.reach>=.23&&e.reach-p.reach<=.31&&
      a[2].metric.z>=-.01&&e.metric.z<=-.35&&a[2].metric.z-e.metric.z>=.39&&
      b[1].reach<=.29&&b[2].reach>=.95&&b[2].segments!.confidence<=.51&&b[2].image.y>=1.1&&
      Math.abs(e.rawWrist!.x-a[2].rawWrist!.x)<=.025*u)return true;
    if(kind==='uppercut'&&n===3&&pin(a,'rawWrist',.035,.52)&&pin(a,'rawShoulder',.055,.68)&&pin(b,'rawWrist',.055,.055)&&
      p.projectedElbow>=53&&a[1].projectedElbow>=48&&e.projectedElbow<=10&&
      p.elbow<=74&&e.elbow>=109&&e.reach-p.reach>=.45&&e.reach-p.reach<=.57&&e.metric.z<=-.75&&
      p.image.y>=.43&&e.image.y<=-.40&&e.metric.y<=-.26&&p.metric.y-e.metric.y>=.44&&
      b.every(t=>t.image.y<=-.8)&&q.reach-z.reach>=.24&&z.rawShoulder!.y-q.rawShoulder!.y>=.36*u&&
      Math.abs(e.rawWrist!.x-p.rawWrist!.x)<=.03*u)return true;
  }
  // Split squat T fly: one real high-confidence arm is fully extended
  // and both handles nearly fixed. Other arm's elbow/forearm association
  // changes from very folded to long with almost no raw wrist travel.
  return kind==='punch'&&n===4&&u>=.057&&u<=.065&&a.every(t=>t.segments!.confidence>=.85&&t.segments!.confidence<=.90&&x(t)>=.32&&x(t)<=.52)&&
    b.every(t=>t.segments!.confidence>=.985&&t.elbow>=164&&t.projectedElbow>=157&&t.reach>=1.55&&t.metric.z>=.52&&t.image.x*(-sign)>=2.05)&&
    pin(a,'rawWrist',.06,.31)&&pin(a,'rawShoulder',.06,.32)&&pin(b,'rawWrist',.07,.035)&&pin(b,'rawShoulder',.05,.32)&&
    p.elbow>=155&&p.projectedElbow>=111&&a[1].projectedElbow<=12&&a[2].elbow<=65&&a[2].reach<=.37&&
    e.elbow>=115&&e.projectedElbow<=61&&e.reach-a[2].reach>=.17&&e.metric.z>=.10&&e.metric.z-a[2].metric.z>=.30;
}
/** A suspended handle can stay almost fixed during a body press while
 * the uncertain far wrist and forearm change apparent association. Require
 * paired raw image and body-relative geometry rather than reject rearward
 * or side-view strikes globally. Only observed 15Hz/10Hz trajectories. */
export function observedFarHandlePressReturn(frames:readonly Observation[],side:Side,kind:'punch'|'uppercut'){
  const n=frames.length;
  if(n===5?!measuredDelivery(frames,5,55,79,252,282,45):n===4?!measuredDelivery(frames,4,55,79,185,215,40):n===3?!measuredDelivery(frames,3,85,115,185,215,40):true)return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,p=a[0],e=a[n-1],q=b[0],z=b[n-1],u=p.screenSpan;
  const sign=Math.sign(q.rawShoulder!.x-p.rawShoulder!.x);
  if(!sign||u<.059||u>.080||a.some(x=>x.rearmQuality||x.screenSpan<.058||x.screenSpan>.091||x.image.x*sign>-.06||!Number.isFinite(x.headScreen))||
    b.some(x=>x.segments!.confidence<.95||x.elbow<49||x.elbow>91||x.projectedElbow<38||x.projectedElbow>63||x.image.x*sign<.27||x.image.x*sign>.79)||Math.abs(z.rawWrist!.x-q.rawWrist!.x)>.25*u)return false;
  if(n===5){
    // The wrists don't rise; both shoulders descend and translate below
    // them. An apparent rearward far-arm lengthening is not an uppercut.
    return a.every(x=>x.segments!.confidence>=.70&&x.segments!.confidence<=.87&&x.elbow>=130&&x.projectedElbow>=118&&x.image.x*sign<=-.58)&&
      p.metric.z>=-.64&&p.metric.z<=-.40&&e.metric.z>=.14&&e.metric.z<=.32&&e.metric.z-p.metric.z>=.61&&
      e.elbow>=151&&e.elbow-p.elbow>=12&&e.projectedElbow>=151&&e.projectedElbow-p.projectedElbow>=17&&
      e.reach-p.reach>=.16&&e.reach-p.reach<=.39&&q.reach-z.reach>=.14&&q.reach-z.reach<=.30&&
      q.elbow-z.elbow>=14&&p.image.y-e.image.y>=.39&&e.image.y<.45&&p.headScreen-e.headScreen>=.48&&
      e.rawWrist!.y>=p.rawWrist!.y-.015*u&&e.rawWrist!.y-p.rawWrist!.y<=.18*u&&
      Math.abs(e.rawWrist!.x-p.rawWrist!.x)<=.18*u&&z.rawWrist!.y-q.rawWrist!.y>=.15*u&&z.rawWrist!.y-q.rawWrist!.y<=.32*u&&
      e.rawShoulder!.y-p.rawShoulder!.y>=.49*u&&z.rawShoulder!.y-q.rawShoulder!.y>=.42*u&&
      (p.rawShoulder!.x-e.rawShoulder!.x)*sign>=.19*u&&(q.rawShoulder!.x-z.rawShoulder!.x)*sign>=.19*u&&
      e.screenSpan>=.98*u&&e.screenSpan<=1.19*u;
  }
  if(n===4){
    return kind==='uppercut'&&a.every(x=>x.segments!.confidence>=.74&&x.segments!.confidence<=.82&&x.elbow>=140&&x.projectedElbow>=140&&x.image.x*sign<=-.72)&&
      p.metric.z>=-.36&&p.metric.z<=-.23&&e.metric.z>=.15&&e.metric.z<=.28&&e.metric.z-p.metric.z>=.42&&
      e.elbow>=152&&e.projectedElbow>=154&&e.projectedElbow-p.projectedElbow>=12&&e.reach-p.reach>=.075&&e.reach-p.reach<=.14&&
      q.reach-z.reach>=.20&&q.reach-z.reach<=.29&&q.elbow-z.elbow>=20&&
      p.image.y-e.image.y>=.31&&e.image.y<=.45&&p.headScreen-e.headScreen>=.36&&
      e.rawWrist!.y>=p.rawWrist!.y-.01*u&&e.rawWrist!.y-p.rawWrist!.y<=.10*u&&Math.abs(e.rawWrist!.x-p.rawWrist!.x)<=.15*u&&
      z.rawWrist!.y-q.rawWrist!.y>=.09*u&&z.rawWrist!.y-q.rawWrist!.y<=.18*u&&
      e.rawShoulder!.y-p.rawShoulder!.y>=.40*u&&z.rawShoulder!.y-q.rawShoulder!.y>=.35*u&&
      (p.rawShoulder!.x-e.rawShoulder!.x)*sign>=.12*u&&(q.rawShoulder!.x-z.rawShoulder!.x)*sign>=.15*u&&
      e.screenSpan>=.94*u&&e.screenSpan<=1.06*u;
  }
  // At 10Hz the far handle appears to swap its association in a single
  // delivered frame; the opposing folded arm's raw hand remains pinned.
  if(a.some(x=>x.segments!.confidence<.46||x.segments!.confidence>.60)||Math.abs(z.rawWrist!.y-q.rawWrist!.y)>.07*u||
    e.rawShoulder!.y>=p.rawShoulder!.y-.25*u||z.rawShoulder!.y>=q.rawShoulder!.y-.23*u||
    e.image.x*sign>-.57||e.image.y<.18||e.image.y>.46||e.metric.x*sign>-.90||e.metric.z<-.06||e.metric.z>.35||
    e.projectedElbow<137||e.elbow<135)return false;
  const r=a[1];
  if(kind==='uppercut'){
    return b.every(x=>x.elbow<=67&&x.projectedElbow<=53)&&p.image.y>=1.25&&r.image.y>=1.45&&
      p.reach>=.9&&r.reach>=1.05&&e.reach>=1.07&&e.elbow>=151&&e.projectedElbow>=168&&
      r.metric.z>=.29&&e.metric.z>=.17&&r.image.x*sign>=-.27&&e.metric.y<=.15&&
      r.metric.y-e.metric.y>=.62&&r.rawWrist!.y-e.rawWrist!.y>=1.65*u&&
      Math.abs(r.rawShoulder!.y-e.rawShoulder!.y)<=.36*u&&r.headScreen-e.headScreen>=1.0&&e.screenSpan>=1.03*u&&e.screenSpan<=1.14*u;
  }
  return p.metric.z>=.31&&r.metric.z>=.01&&r.metric.z<=.15&&
    p.image.y>=1.08&&p.image.x*sign>=-.18&&r.image.y<=.40&&e.image.y>=.33&&
    p.projectedElbow>=115&&r.projectedElbow<=80&&p.projectedElbow-r.projectedElbow>=48&&e.projectedElbow-r.projectedElbow>=65&&
    p.reach>=.90&&r.reach<=.74&&e.reach-r.reach>=.26&&r.rawWrist!.y<=p.rawWrist!.y-.95*u&&
    r.segments!.fore<=p.segments!.fore-.09&&e.segments!.fore>=r.segments!.fore+.15&&
    z.elbow-q.elbow>=17&&z.reach-q.reach>=.14&&e.screenSpan>=1.08*u&&e.screenSpan<=1.18*u;
}
/** Far-wrist re-association during a compact paired chest-press return.
 * The near folded arm remains physically pinned while projected scale
 * grows. A weak far arm acquires apparent depth and forearm length without
 * independent strong reach/elbow extension. Only a fully observed paired
 * 200 ms sequence can veto the provisional straight, at either 15 or 10 Hz. */
export function observedFarFoldedPressAssociation(frames:readonly Observation[],side:Side){
  const n=frames.length;
  if(n===4?!measuredDelivery(frames,4,55,79,185,215,40):n===3?!measuredDelivery(frames,3,85,115,185,215,40):true)return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,p=a[0],e=a[n-1],q=b[0],z=b[n-1],u=p.screenSpan;
  const sign=Math.sign(q.rawShoulder!.x-p.rawShoulder!.x);
  const off=(x:Arm)=>x.rawWrist!.x-x.rawShoulder!.x;
  if(!sign||u<.069||u>.085||e.screenSpan<1.07*u||e.screenSpan>1.21*u||
    a.some(x=>x.segments!.confidence<.44||x.segments!.confidence>.62||x.rearmQuality||
      x.elbow<88||x.elbow>120||x.projectedElbow<73||x.projectedElbow>132||
      x.metric.y<.48||x.metric.y>.92||x.image.y<.86||x.image.y>1.55||x.image.x*sign>-.33||x.image.x*sign<-.80||
      !Number.isFinite(x.headScreen))||
    b.some(x=>x.segments!.confidence<.96||x.elbow<74||x.elbow>97||x.projectedElbow<29||x.projectedElbow>56||
      x.image.y<1.03||x.image.y>1.70||off(x)*sign<.08*x.screenSpan||off(x)*sign>.29*x.screenSpan))return false;
  return p.metric.z>=-.58&&p.metric.z<=-.16&&e.metric.z<=-.72&&e.metric.z>=-1.12&&
    p.metric.z-e.metric.z>=.36&&p.metric.z-e.metric.z<=.69&&
    e.reach-p.reach>=.07&&e.reach-p.reach<=.29&&p.reach>=.78&&p.reach<=.98&&
    e.elbow-p.elbow>=12&&e.elbow-p.elbow<=27&&e.projectedElbow-p.projectedElbow>=23&&
    e.segments!.fore>=p.segments!.fore*1.20&&e.segments!.fore-p.segments!.fore>=.11&&e.segments!.upper<=p.segments!.upper+.03&&
    p.headScreen-e.headScreen>=.16&&Math.abs(e.metric.x-p.metric.x)<=.17&&
    (off(p)-off(e))*sign>=.18*u&&(off(p)-off(e))*sign<=.37*u&&
    Math.abs(e.rawWrist!.y-p.rawWrist!.y)<=.20*u&&
    Math.abs(z.rawWrist!.x-q.rawWrist!.x)<=.10*u&&Math.abs(z.rawShoulder!.x-q.rawShoulder!.x)<=.11*u&&
    measuredRange(b.map(off))<=.10*u&&q.reach-z.reach>=.09&&q.reach-z.reach<=.25&&
    z.metric.z<=q.metric.z+.04&&z.metric.z>=q.metric.z-.22&&Math.abs(z.metric.x-q.metric.x)>=.13&&
    z.segments!.fore<=q.segments!.fore+.02;
}
/** Low reciprocal arm pump: the projected glove remains horizontally
 * attached to its shoulder while the opposite arm lowers and extends.
 * Depth-only forward motion during this paired swing is ambiguous;
 * require a coherent visible opposing retreat and folded active arm. */
export function observedReciprocalMarchArm(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,55,79,185,215,55))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,p=a[0],e=a[3],q=b[0],z=b[3],u=p.screenSpan;
  const offset=(x:Arm)=>x.rawWrist!.x-x.rawShoulder!.x;
  return a.every(x=>x.projectedElbow<=25&&x.elbow>=70&&x.elbow<=112&&
      x.segments!.confidence>=.78&&x.image.y>=.45&&x.image.y<=1.05&&Math.abs(offset(x))<=.12*x.screenSpan)&&
    measuredRange(a.map(offset))<=.13*u&&e.screenSpan>=.98*u&&e.screenSpan<=1.22*u&&
    p.metric.z-e.metric.z>=.35&&p.metric.z-e.metric.z<=.68&&e.reach-p.reach>=.18&&e.reach-p.reach<=.43&&
    Math.abs(e.rawWrist!.x-p.rawWrist!.x-e.rawShoulder!.x+p.rawShoulder!.x)<=.10*u&&
    z.projectedElbow>=145&&z.elbow>=140&&z.image.y>=1.30&&z.metric.z>=.1&&
    z.metric.z-q.metric.z>=.65&&z.projectedElbow-q.projectedElbow>=45&&
    b.every(x=>x.segments!.confidence>=.87)&&z.rawWrist!.y-q.rawWrist!.y>=.40*u;
}
/** A folded wrist lift alongside a lower balancing arm, rather than an
 * independent upward strike: small projected elbow throughout and no
 * late forward impulse or actual arm extension. */
export function observedFoldedBalanceLift(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,55,79,185,215,55))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,p=a[0],m=a[2],e=a[3],u=p.screenSpan;
  const off=(x:Arm)=>x.rawWrist!.x-x.rawShoulder!.x;
  return a.every(x=>x.segments!.confidence>=.92&&x.projectedElbow<=14&&x.elbow>=74&&x.elbow<=105&&Math.abs(off(x))<=.16*x.screenSpan)&&
    b.every(x=>x.segments!.confidence>=.93&&x.projectedElbow>=58&&x.projectedElbow<=86&&x.image.y>=.69&&x.image.y<=1.02&&x.elbow>=80&&x.elbow<=103)&&
    p.image.y>=.46&&e.image.y<=.25&&p.metric.y-e.metric.y>=.26&&
    p.rawWrist!.y-e.rawWrist!.y>=.49*u&&Math.abs(e.rawShoulder!.x-p.rawShoulder!.x)<=.12*u&&
    e.reach-p.reach<=.12&&e.reach<=m.reach-.07&&e.metric.z>=m.metric.z+.03&&
    e.screenSpan>=.83*u&&e.screenSpan<=1.06*u;
}
/** A reciprocal lateral running arm exchange: the rising arm folds
 * rather than extends while the other arm unfolds downward. Require the
 * observed depth exchange and both actual shoulders translating together. */
export function observedNativeReciprocalSkipLift(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,7,29,40,190,210,35))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,p=a[0],m=a[2],e=a[6],q=b[0],z=b[6],u=p.screenSpan;
  if(u<.062||u>.076||!a.every(x=>x.segments!.confidence>=.94&&x.screenSpan>=.82*u&&x.screenSpan<=1.08*u&&x.elbow>=78&&x.elbow<=120)||
      !b.every(x=>x.segments!.confidence>=.76&&x.screenSpan>=.82*u&&x.screenSpan<=1.08*u))return false;
  const ds=e.rawShoulder!.x-p.rawShoulder!.x,os=z.rawShoulder!.x-q.rawShoulder!.x;
  return Math.abs(ds)>=.46*u&&ds*os>0&&Math.abs(ds-os)<=.20*u&&e.screenSpan<=.94*u&&
    p.projectedElbow>=87&&m.projectedElbow>=85&&e.projectedElbow<=43&&p.elbow-e.elbow>=12&&
    p.reach-e.reach>=.075&&p.image.y>=1.45&&m.image.y>=1.75&&e.image.y<=-.26&&
    p.metric.z>=.32&&e.metric.z<=-.93&&m.rawWrist!.y-e.rawWrist!.y>=2.15*u&&
    q.projectedElbow<=48&&q.metric.z<=-.95&&z.projectedElbow>=165&&z.elbow>=140&&z.image.y>=2.15&&z.metric.z>=-.16&&
    z.rawWrist!.y-q.rawWrist!.y>=1.65*u&&Math.abs(z.rawWrist!.x-q.rawWrist!.x-os)>=.21*u;
}
/** A long low arm is carried downward with the torso while its opposing
 * arm remains folded by the face. Its depth retreats, not a punch. */
export function observedNativeSkipHangingTransport(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,6,29,40,157,179,38))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,p=a[0],e=a[5],q=b[0],z=b[5],u=p.screenSpan;
  const ds=e.rawShoulder!.x-p.rawShoulder!.x,os=z.rawShoulder!.x-q.rawShoulder!.x;
  if(u<.058||u>.073||!a.every(x=>x.segments!.confidence>=.66&&x.segments!.confidence<=.85&&
    x.projectedElbow>=150&&x.elbow>=138&&x.image.y>=1.78&&x.metric.z>=-.04&&Math.abs(x.rawWrist!.x-x.rawShoulder!.x)<=.12*x.screenSpan)||
    !b.every(x=>x.segments!.confidence>=.95&&x.projectedElbow<=49&&x.elbow>=93&&x.elbow<=113&&x.image.y<=-.35&&x.metric.z<=-.98))return false;
  return e.screenSpan>=1.14*u&&e.screenSpan<=1.28*u&&Math.abs(ds)>=.44*u&&ds*os>0&&Math.abs(ds-os)<=.30*u&&
    Math.abs(e.rawWrist!.x-p.rawWrist!.x-ds)<=.12*u&&z.rawWrist!.y-q.rawWrist!.y>=.58*u&&
    e.rawWrist!.y-p.rawWrist!.y>=1.15*u&&e.metric.z-p.metric.z>=.13&&e.reach-p.reach>=.15&&
    e.projectedElbow>=170&&e.elbow>=154&&e.segments!.confidence<=p.segments!.confidence-.075;
}
/** Experimental cadence-normalized reciprocal locomotion controls.
 * These are not production until exact historical and new real-source QA. */
export function observedReciprocalLocomotionLift(frames:readonly Observation[],side:Side){
  const n=frames.length;
  if(n===8?!measuredDelivery(frames,8,29,40,225,245,35):n===3?!measuredDelivery(frames,3,85,115,185,215,35):true)return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,p=a[0],e=a[n-1],q=b[0],z=b[n-1],u=p.screenSpan;
  if(u<.06||u>.105||![...a,...b].every(x=>x.segments!.confidence>=.74&&x.screenSpan>=.8*u&&x.screenSpan<=1.16*u)||!a.every(x=>x.segments!.confidence>=.94))return false;
  const ds=e.rawShoulder!.x-p.rawShoulder!.x,os=z.rawShoulder!.x-q.rawShoulder!.x;
  return Math.abs(ds)>=.42*u&&ds*os>0&&Math.abs(ds-os)<=.28*u&&
    p.projectedElbow>=95&&e.projectedElbow<=47&&p.elbow-e.elbow>=9&&e.elbow<=115&&e.reach<=p.reach-.015&&
    p.image.y>=1.40&&e.image.y<=.38&&p.rawWrist!.y-e.rawWrist!.y>=.65*u&&e.metric.z-p.metric.z<=-.72&&
    q.projectedElbow<=60&&q.metric.z<=-.85&&z.projectedElbow>=148&&z.elbow>=140&&z.image.y>=1.8&&z.metric.z>=-.15&&z.metric.z-q.metric.z>=.70;
}
export function observedPriorReciprocalBorderLift(frames:readonly Observation[],side:Side){
 const native=measuredDelivery(frames,8,29,40,225,245,35),oneGap=measuredDelivery(frames,8,29,72,255,280,45)&&frames.slice(1).filter((f,i)=>f.sourceAt!-frames[i].sourceAt!>48).length===1;
 if(!native&&!oneGap)return false;
 const other=side==='left'?'right':'left',as=frames.map(f=>f.arms[side]),bs=frames.map(f=>f.arms[other]);
 if(!as.every(measuredArmGeometry)||!bs.slice(0,5).every(measuredArmGeometry)||bs.slice(5).some(Boolean))return false;
 const a=as as Arm[],b=bs.slice(0,5) as Arm[],p=a[0],e=a[7],q=b[0],z=b[4],u=p.screenSpan;
 const border=(x:Arm)=>Math.min(x.rawWrist!.x,1-x.rawWrist!.x);
 return u>=.085&&u<=.11&&a.every(x=>x.segments!.confidence>=.90&&x.screenSpan>=.82*u&&x.screenSpan<=1.08*u)&&
 b.every(x=>x.segments!.confidence>=.95&&x.projectedElbow>=165&&x.elbow>=135&&x.image.y>=2.0&&x.metric.z>=-.30&&x.metric.z<=.15)&&
 border(q)<.085&&border(z)<.025&&border(z)<border(q)-.025&&p.image.y>=1.75&&e.image.y<-.22&&p.projectedElbow>=115&&e.projectedElbow<=40&&
 (native&&p.elbow-e.elbow>=5&&e.reach-p.reach<=-.18&&e.metric.z-p.metric.z>=-.35||
  oneGap&&p.elbow-e.elbow>=11&&e.reach-p.reach<=-.15&&p.projectedElbow>=125&&e.projectedElbow<=35&&e.metric.z-p.metric.z>=-.65)&&p.rawWrist!.y-e.rawWrist!.y>=2.2*u&&
 Math.abs(e.rawShoulder!.x-p.rawShoulder!.x)>=.38*u&&Math.abs(e.rawWrist!.x-p.rawWrist!.x)>=.55*u;
}
/** Experimental measured 10Hz reciprocal locomotion phase. Require
 * four actual visible arms, candidate folds/retracts strongly as the
 * counterpart drops into a long low rear arm during shared shoulder
 * translation. Veto only, never an inferred hit or blanket locomotion rule. */
export function observedSparseReciprocalLowGuardSwing(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,85,115,285,315,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[3],q=b[0],z=b[3],u=p.screenSpan;
 if(u<.060||u>.080||a.some(v=>v.segments!.confidence<.94||v.screenSpan<.80*u||v.screenSpan>1.10*u)||b.some(v=>v.segments!.confidence<.60||v.screenSpan<.80*u||v.screenSpan>1.10*u))return false;
 const ds=e.rawShoulder!.x-p.rawShoulder!.x,os=z.rawShoulder!.x-q.rawShoulder!.x;
 return ds*os>0&&Math.abs(ds)>=.65*u&&Math.abs(ds-os)<=.25*u&&
  p.projectedElbow>=90&&e.projectedElbow<=65&&p.elbow>=115&&e.elbow<=110&&p.elbow-e.elbow>=12&&p.reach-e.reach>=.10&&
  p.image.y>=1.50&&e.image.y<=-.55&&p.metric.z>=.40&&e.metric.z<=-.85&&e.metric.z-p.metric.z<=-1.25&&p.rawWrist!.y-e.rawWrist!.y>=2.2*u&&
  q.projectedElbow<=50&&q.metric.z<=-.95&&z.projectedElbow>=165&&z.elbow>=145&&z.image.y>=2.4&&z.metric.z>=.10&&z.metric.z-q.metric.z>=1.0&&
  z.rawWrist!.y-q.rawWrist!.y>=1.0*u&&Math.abs((z.rawWrist!.x-q.rawWrist!.x)-os)<=.45*u;
}
export function observedSparseReciprocalLongRetreat(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,85,115,285,315,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[3],q=b[0],z=b[3],u=p.screenSpan;
 return u>=.08&&u<=.10&&a.every(x=>x.segments!.confidence>=.81&&x.projectedElbow>=145&&x.elbow>=130&&x.image.y>=1.35&&x.metric.z>=-.12)&&
 b.every(x=>x.segments!.confidence>=.94)&&p.reach-e.reach>=.10&&e.metric.z-p.metric.z>=.12&&
 q.projectedElbow>=140&&q.image.y>=1.55&&q.metric.z>=-.18&&z.projectedElbow<=36&&z.image.y<=-.8&&z.metric.z<=-1.0&&
 q.rawWrist!.y-z.rawWrist!.y>=2.6*u&&p.rawWrist!.y-e.rawWrist!.y>=1.3*u&&
 Math.abs(e.rawShoulder!.x-p.rawShoulder!.x)>=.75*u;
}
/** Experimental reciprocal skip observed at a real 15Hz delivery.
 * Veto only: the low long candidate travels backward or along the
 * common shoulder transport while the other observed glove rises. */
/** Measured low rearward arm sweep while the opposite wrist rises.
 * At regular 15 Hz the candidate is consistently hanging and finishes
 * behind the body; the opposite arm, not this arm, supplies the lift.
 * Veto only, with three real paired observations. */
/** Sparse delivered observations span a lateral guard transport. This
 * veto never grants an attack across a delivery gap: both hands must
 * actually be visible and the projected candidate stays folded, with
 * wrist pinned to its moving shoulder and no measured forward gain. */
/** Veto at the first delivery gap after a measured reciprocal arm
 * sweeps toward the image edge. Three previous real paired samples and
 * the current visible candidate must exist. No absent arm is constructed
 * and no earlier evidence is ever used to grant an attack. */
/** A raised weakly observed extended arm travels with the shoulder
 * through abrupt projected scale change. Neither relative wrist lift
 * nor forward reach is measured; only reject a claimed uppercut. */
export function observedUnstableElevatedShoulderTransport(frames:readonly Observation[],side:Side):boolean{
 if(!measuredDelivery(frames,5,29,105,250,285,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[4],u=p.screenSpan,min=Math.min(...a.map(v=>v.screenSpan)),max=Math.max(...a.map(v=>v.screenSpan));
 if(u<.075||u>.095||min>.72*u||max<1.30*u||!a.every(v=>v.segments!.confidence>=.50&&v.segments!.confidence<=.70&&v.elbow>=140&&v.projectedElbow>=130)||
   !b.every(v=>v.segments!.confidence>=.85&&v.projectedElbow>=135)||e.projectedElbow<165||e.metric.z-p.metric.z<.25||p.reach-e.reach<.20||
   p.image.y>-.95||e.image.y>-.95)return false;
 const ds=e.rawShoulder!.x-p.rawShoulder!.x,dy=e.rawShoulder!.y-p.rawShoulder!.y;
 return Math.abs(ds)>=.90*u&&Math.abs(dy)>=.65*u&&Math.abs(e.rawWrist!.x-p.rawWrist!.x-ds)<=.10*u&&
   Math.abs(e.rawWrist!.y-p.rawWrist!.y-dy)<=.14*u;
}
/** A very extended weak arm lifts outward while measured depth retreats
 * and reach collapses. All current candidate measurements are required;
 * an absent counterpart is not synthesized. */
export function observedUnpairedExtendedRearwardLift(frames:readonly Observation[],side:Side):boolean{
 if(!measuredDelivery(frames,4,29,105,190,215,35))return false;
 const other=side==='left'?'right':'left',as=frames.map(f=>f.arms[side]);
 if(!as.every(measuredArmGeometry)||frames.some(f=>f.arms[other]))return false;
 const a=as as Arm[],[p,,,e]=a,u=p.screenSpan;
 if(u<.055||u>.070||!a.every(v=>v.segments!.confidence>=.66&&v.segments!.confidence<=.79&&v.elbow>=145&&v.projectedElbow>=144&&Math.abs(v.image.x)>=1.65&&v.image.x*p.image.x>0)||
   e.elbow<155||e.projectedElbow<150||e.metric.z-p.metric.z<.60||p.reach-e.reach<.30||e.image.y> -1.50)return false;
 return p.rawWrist!.y-e.rawWrist!.y>=2.8*u&&Math.abs(e.rawShoulder!.y-p.rawShoulder!.y)<=.27*u&&
  Math.abs(e.rawWrist!.x-p.rawWrist!.x)>=.60*u;
}
export function observedPriorGapBorderRetreat(frames:readonly Observation[],side:Side):boolean{
 if(!measuredDelivery(frames,4,60,145,250,285,35)||
   frames[1].sourceAt!-frames[0].sourceAt!>75||frames[2].sourceAt!-frames[1].sourceAt!>75||frames[3].sourceAt!-frames[2].sourceAt!<125)return false;
 const other=side==='left'?'right':'left',as=frames.map(f=>f.arms[side]),bs=frames.map(f=>f.arms[other]);
 if(!as.every(measuredArmGeometry)||!bs.slice(0,3).every(measuredArmGeometry)||bs[3])return false;
 const a=as as Arm[],b=bs.slice(0,3) as Arm[],[p,,,e]=a,[q,,z]=b,u=p.screenSpan;
 const border=(v:Arm)=>Math.min(v.rawWrist!.x,1-v.rawWrist!.x);
 if(u<.085||u>.11||!a.every(v=>v.segments!.confidence>=.90&&v.screenSpan>=.82*u&&v.screenSpan<=1.10*u)||
   !b.every(v=>v.segments!.confidence>=.96&&v.projectedElbow>=165&&v.elbow>=140&&v.image.y>=2.0&&v.metric.z>=-.30&&v.metric.z<=.08)||
   border(q)<.035||border(q)>.080||border(z)<0||border(z)>.025||border(q)-border(z)<.031||
   p.image.y<1.75||e.image.y>-.35||p.projectedElbow<115||e.projectedElbow>38||
   p.elbow-e.elbow<9||e.reach-p.reach>-.18||e.metric.z-p.metric.z<-.28)return false;
 return p.rawWrist!.y-e.rawWrist!.y>=2.40*u&&Math.abs(e.rawShoulder!.x-p.rawShoulder!.x)>=.48*u&&
   Math.abs(e.rawWrist!.x-p.rawWrist!.x)>=.68*u;
}
export function observedSparsePinnedGuardAcrossGap(frames:readonly Observation[],side:Side):boolean{
 if(frames.length!==3||frames.some(v=>v.sourceInvalid||!Number.isFinite(v.at)||!Number.isFinite(v.sourceAt)))return false;
 const source=frames[2].sourceAt!-frames[0].sourceAt!,wall=frames[2].at-frames[0].at;
 if(source<245||source>285||source-wall<35||source-wall>90||
   frames.slice(1).some((v,i)=>v.sourceAt!-frames[i].sourceAt!<118||v.sourceAt!-frames[i].sourceAt!>146||v.at-frames[i].at<72||v.at-frames[i].at>150))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,[p,,e]=a,[q,,z]=b,u=p.screenSpan;
 if(u<.065||u>.085||![...a,...b].every(v=>v.screenSpan>=.88*u&&v.screenSpan<=1.15*u&&v.rawWrist!.x>.03&&v.rawWrist!.x<.97&&v.rawWrist!.y>.03&&v.rawWrist!.y<.97)||
   !a.every(v=>v.segments!.confidence>=.96&&v.projectedElbow<=55&&v.elbow<=130&&v.reach>=1.02&&v.reach<=1.17&&v.metric.z<=-.94)||
   !b.every(v=>v.segments!.confidence>=.75&&v.elbow>=140&&v.projectedElbow>=160&&v.reach>=1.15&&v.image.y>=1.70)||
   e.reach>p.reach+.03||e.metric.z<p.metric.z-.05||measuredRange(a.map(v=>v.metric.z))>.14||measuredRange(a.map(v=>v.reach))>.10||z.metric.z<0)return false;
 const rel=(v:Arm,k:'x'|'y')=>v.rawWrist![k]-v.rawShoulder![k],
  dx=e.rawShoulder!.x-p.rawShoulder!.x,ox=z.rawShoulder!.x-q.rawShoulder!.x;
 return Math.abs(dx)>=.70*u&&dx*ox>0&&Math.abs(ox/dx)>=.75&&Math.abs(ox/dx)<=1.25&&
  measuredRange(a.map(v=>rel(v,'x')))<=.18*u&&measuredRange(a.map(v=>rel(v,'y')))<=.90*u;
}
export function observedRearwardHangingCross15Hz(frames:readonly Observation[],side:Side):boolean{
 if(!measuredDelivery(frames,3,60,75,125,145,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,[p,,e]=a,[q,,z]=b,u=p.screenSpan;
 if(u<.055||u>.085||![...a,...b].every(v=>v.screenSpan>=.93*u&&v.screenSpan<=1.20*u&&v.rawWrist!.x>.03&&v.rawWrist!.x<.97&&v.rawWrist!.y>.03&&v.rawWrist!.y<.97)||
   !a.every(v=>v.segments!.confidence>=.93&&v.metric.y>=1.13&&v.image.y>=1.98&&v.reach>=1.24&&v.projectedElbow>=115)||
   !b.every(v=>v.segments!.confidence>=.48)||e.elbow<145||e.projectedElbow<130||e.metric.z<.10||e.metric.z<p.metric.z-.04||
   z.elbow>100||z.metric.z>-.90||z.image.y>.25||q.image.y-z.image.y<1.40)return false;
 const relativeX=(v:Arm)=>v.rawWrist!.x-v.rawShoulder!.x;
 return Math.abs(relativeX(e)-relativeX(p))>=.72*u&&Math.abs(relativeX(e))>=.65*u&&
  Math.abs((e.rawWrist!.y-e.rawShoulder!.y)-(p.rawWrist!.y-p.rawShoulder!.y))<=.23*u&&
  q.rawWrist!.y-z.rawWrist!.y-Math.abs(q.rawShoulder!.y-z.rawShoulder!.y)>=1.40*u;
}
export function observedCadenceReciprocalLowArmTransport(frames:readonly Observation[],side:Side){
 const n=frames.length;
 if(n===4?!measuredDelivery(frames,4,60,75,185,215,45):n===5?!measuredDelivery(frames,5,60,75,250,282,45):true)return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[n-1],q=b[0],z=b[n-1],u=p.screenSpan;
 if(u<.050||u>.085||[...a,...b].some(v=>v.screenSpan<.80*u||v.screenSpan>1.33*u)||e.elbow<145||e.image.y<2.0||e.metric.z<.035||z.image.y>-.24)return false;
 if(n===4){
  // Lower-confidence other arm must nevertheless be actually observed
  // rising in successive frames, not guessed from disappearance.
  return u<=.060&&a.every(v=>v.segments!.confidence>=.94&&v.elbow>=105&&v.image.y>=1.85)&&
    b.every(v=>v.segments!.confidence>=.49)&&b.slice(1).every((v,i)=>v.rawWrist!.y<b[i].rawWrist!.y)&&
    p.metric.z<=-.60&&e.metric.z-p.metric.z>=.70&&e.projectedElbow>=125&&e.reach-p.reach>=.25&&
    q.projectedElbow>=135&&q.image.y>=2.5&&z.projectedElbow<=36&&z.metric.z<=-.85&&q.rawWrist!.y-z.rawWrist!.y>=3.8*u&&
    Math.abs(e.rawWrist!.x-p.rawWrist!.x)>=1.9*u&&Math.abs(e.rawWrist!.y-p.rawWrist!.y)<=.35*u;
 }
 const ds=e.rawShoulder!.x-p.rawShoulder!.x,os=z.rawShoulder!.x-q.rawShoulder!.x;
 return u>=.065&&a.every(v=>v.segments!.confidence>=.73&&v.projectedElbow>=155&&v.elbow>=125&&v.image.y>=1.95)&&
   b.every(v=>v.segments!.confidence>=.95)&&p.metric.z<=-.06&&e.metric.z-p.metric.z>=.13&&p.reach-e.reach>=.07&&
   q.projectedElbow>=95&&q.image.y>=1.5&&z.projectedElbow<=45&&z.metric.z<=-.95&&q.rawWrist!.y-z.rawWrist!.y>=2.8*u&&
   ds*os>0&&Math.abs(ds)>=.55*u&&Math.abs(ds-os)<=.22*u&&
   Math.abs((e.rawWrist!.x-p.rawWrist!.x)-ds)<=.35*u&&p.rawWrist!.y-e.rawWrist!.y>=.95*u;
}
/** A paired low folded arm retreat plus a phantom depth expansion.
 * A real hook swings the glove independently; here its screen movement
 * is down while the shoulder follows and both compact arms regain depth. */
export function observedPairedFoldedBalanceHook(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,55,79,185,215,55))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,p=a[0],e=a[3],q=b[0],z=b[3],u=p.screenSpan;
  return a.every(x=>x.segments!.confidence>=.93&&x.projectedElbow>=35&&x.projectedElbow<=67&&x.elbow>=55&&x.elbow<=105&&x.image.y>=.46&&x.image.y<=.90)&&
    b.every(x=>x.segments!.confidence>=.93&&x.elbow>=55&&x.elbow<=108&&x.projectedElbow<=45&&x.image.y>=.45&&x.image.y<=.85)&&
    p.reach<=.65&&e.reach-p.reach>=.25&&e.reach-p.reach<=.54&&p.metric.z-e.metric.z>=.60&&p.metric.z-e.metric.z<=1.0&&
    z.metric.z-q.metric.z<=-.32&&z.reach-q.reach>=.30&&
    e.rawWrist!.y-p.rawWrist!.y>=.14*u&&Math.abs(e.rawWrist!.x-p.rawWrist!.x)<=.16*u&&
    Math.abs(e.rawShoulder!.x-p.rawShoulder!.x)>=.07*u&&Math.abs(e.image.x)<=.45&&
    Math.abs(z.rawWrist!.x-z.rawShoulder!.x)<=.10*z.screenSpan&&e.screenSpan>=.84*u&&e.screenSpan<=1.06*u;
}
/** A wrist rises during an ordinary squat release: the visible other
 * arm remains low and stable, the active arm is already long and its
 * reach shortens while metric depth retreats. This is not a forward
 * uppercut or a blanket restriction on raised hands. */
export function observedRearwardSquatRelease(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,55,79,185,215,50))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,p=a[0],e=a[3],u=p.screenSpan;
  return a.every(x=>x.segments!.confidence>=.93&&x.projectedElbow>=84&&x.projectedElbow<=119&&x.elbow>=123&&x.metric.z>=.25&&x.image.y>=.30)&&
    b.every(x=>x.segments!.confidence>=.94&&x.projectedElbow>=72&&x.projectedElbow<=96&&x.image.y>=.84&&x.metric.y>=.73&&x.metric.z>=.15)&&
    measuredRange(a.map(x=>x.screenSpan))<=.08*u&&
    measuredRange(a.map(x=>x.rawShoulder!.x))<=.075*u&&measuredRange(a.map(x=>x.rawWrist!.x))<=.11*u&&
    measuredRange(b.map(x=>x.rawWrist!.x))<=.07*u&&measuredRange(b.map(x=>x.rawWrist!.y))<=.09*u&&
    p.image.y-e.image.y>=.56&&p.metric.y-e.metric.y>=.32&&p.rawWrist!.y-e.rawWrist!.y>=.53*u&&
    e.metric.z-p.metric.z>=.13&&e.reach<=p.reach-.04&&e.reach<=a[2].reach-.14&&
    e.projectedElbow<=p.projectedElbow-10&&e.segments!.fore<=p.segments!.fore-.06;
}
/** Two independently visible opposing long-arm sweeps during a split
 * step. An already long active arm either retreats while the opposite
 * rises, or follows the reciprocal downward swing and body scale shift.
 * No new genuine extension occurs; reject only the specific candidate. */
export function observedLongReciprocalSwing(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,55,79,185,215,55))return false;
  const other=side==='left'?'right':'left',active=frames.map(f=>f.arms[side]),opposite=frames.map(f=>f.arms[other]);
  if(!active.every(measuredArmGeometry))return false;
  const a=active as Arm[],p=a[0],e=a[3],u=p.screenSpan;
  if(!a.every(x=>x.segments!.confidence>=.94&&x.projectedElbow>=140&&x.elbow>=140&&x.reach>=1.32&&x.image.y>=1.95)||
    Math.abs(e.reach-p.reach)>.12)return false;
  // The other arm may be genuinely occluded early. Only the independently
  // measured two final elevated poses are evidence, never infer a missing
  // wrist. The active hand itself is visibly descending and retracting
  // continuously rather than producing a new forward impulse.
  const high=opposite.slice(-2);
  const backSwing=high.every(measuredArmGeometry)&&high.every(x=>x!.projectedElbow>=145&&x!.elbow>=130&&x!.reach>=1.24&&x!.image.y<=-1.5&&
      x!.segments!.confidence>=.45&&x!.segments!.confidence<=.66&&x!.metric.z<=-.50)&&
    a.every(x=>x.metric.z>=-.05)&&a.slice(1).every((x,i)=>x.metric.z>=a[i].metric.z-.025)&&
    e.metric.z-p.metric.z>=.21&&e.projectedElbow>=165&&
    e.rawWrist!.y-p.rawWrist!.y>=.80*u&&p.image.y-e.image.y>=1.0&&
    e.screenSpan>=1.08*u&&e.screenSpan<=1.2*u;
  if(backSwing)return true;
  if(!opposite.every(measuredArmGeometry))return false;
  const b=opposite as Arm[],q=b[0],z=b[3];
  return b.every(x=>x.projectedElbow>=145&&x.elbow>=130&&x.reach>=1.15&&x.segments!.confidence>=.68)&&
    q.image.y<=-1.4&&z.image.y>=3.05&&z.image.y-q.image.y>=4.5&&
    e.screenSpan<=.78*u&&e.screenSpan>=.65*u&&
    p.metric.z-e.metric.z>=.75&&e.metric.z<=-.60&&
    p.rawShoulder!.y-e.rawShoulder!.y>=1.65*u&&q.rawShoulder!.y-z.rawShoulder!.y>=1.50*u&&
    p.rawWrist!.y-e.rawWrist!.y>=1.9*u&&z.rawWrist!.y-q.rawWrist!.y>=2.2*u;
}
/** Low lateral balancing arm is moving backwards in metric space while
 * the other arm stays curled and retreats. Stable physical reach and
 * two visible arms distinguish this from actual forward punching. */
export function observedLateralRearwardReturn(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,55,79,185,215,55))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,p=a[0],e=a[3],q=b[0],z=b[3],u=p.screenSpan;
  return a.every(x=>x.segments!.confidence>=.82&&x.image.y>=1.04&&x.projectedElbow>=76&&x.projectedElbow<=132&&x.reach>=.75&&x.reach<=1.05)&&
    b.every(x=>x.segments!.confidence>=.86&&x.image.y>=.50&&x.projectedElbow<=66&&x.metric.z<=-.35)&&
    e.metric.z-p.metric.z>=.68&&e.metric.z>=.62&&Math.abs(e.reach-p.reach)<=.11&&
    e.projectedElbow<=p.projectedElbow-25&&e.metric.y<=p.metric.y-.24&&
    q.reach-z.reach>=.11&&z.metric.z>=q.metric.z+.05&&
    p.rawWrist!.y-e.rawWrist!.y>=.34*u&&q.rawWrist!.y-z.rawWrist!.y>=.31*u&&
    e.screenSpan>=.85*u&&e.screenSpan<=1.02*u;
}
/** Compact arm association collapse/reacquisition during a side shuffle.
 * The middle measured arm momentarily shrinks and rebounds while the
 * opposing hand stays in the low balancing pose. Do not infer a glove
 * strike from the one-frame depth sign reversal. */
export function observedLateralCompactReassociation(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,55,79,185,215,55))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,p=a[0],m=a[2],e=a[3],q=b[0],z=b[3],u=p.screenSpan;
  return a.every(x=>x.segments!.confidence>=.72&&x.segments!.confidence<=.89&&x.projectedElbow<=45&&x.image.y>=.23&&x.image.y<=.79)&&
    b.every(x=>x.segments!.confidence>=.78&&x.projectedElbow>=55&&x.projectedElbow<=105&&x.image.y>=.56&&x.image.y<=.96&&x.image.x*Math.sign(q.image.x)>=.53)&&
    m.reach<=.36&&m.elbow<=45&&m.metric.z>=.03&&e.reach-m.reach>=.28&&e.reach<=.83&&
    m.metric.z-e.metric.z>=.60&&e.metric.z<=-.52&&e.elbow-m.elbow>=32&&e.projectedElbow>=29&&
    Math.abs(e.rawShoulder!.x-p.rawShoulder!.x)<=.12*u&&
    (e.rawWrist!.x-p.rawWrist!.x)*Math.sign(e.image.x)>=.52*u&&
    p.image.x*e.image.x<0&&Math.abs(z.rawWrist!.x-q.rawWrist!.x)<=.15*u&&
    Math.abs(z.rawShoulder!.x-q.rawShoulder!.x)<=.12*u;
}
/** Both arms move with a lateral body shift. The nominal hook arm moves
 * downward and rearward while its reach contracts then returns; the
 * opposing visible bent arm also translates down. Do not suppress a
 * true transverse glove swing with forward depth. */
export function observedLateralRetreatHook(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,55,79,185,215,55))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,p=a[0],m=a[2],e=a[3],q=b[0],z=b[3],u=p.screenSpan;
  const dx=e.rawShoulder!.x-p.rawShoulder!.x,wx=e.rawWrist!.x-p.rawWrist!.x;
  return a.every(x=>x.segments!.confidence>=.68&&x.segments!.confidence<=.88&&x.image.y>=.74&&x.reach>=.85&&x.reach<=1.25)&&
    b.every(x=>x.segments!.confidence>=.84&&x.projectedElbow>=35&&x.projectedElbow<=60&&x.metric.z<=-.84&&Math.abs(x.image.x)>=.45)&&
    p.projectedElbow>=125&&e.projectedElbow>=78&&e.projectedElbow<=125&&m.projectedElbow<=85&&
    e.metric.z-p.metric.z>=.52&&e.metric.z>=-.23&&e.metric.y-p.metric.y>=.19&&e.reach>=m.reach+.10&&Math.abs(e.reach-p.reach)<=.12&&
    Math.abs(dx)>=.51*u&&dx*wx>0&&Math.abs(wx)<=.48*u&&Math.abs(dx-wx)>=.20*u&&
    Math.abs(z.rawShoulder!.x-q.rawShoulder!.x)>=.60*u&&
    e.rawWrist!.y-p.rawWrist!.y>=.63*u&&z.rawWrist!.y-q.rawWrist!.y>=.80*u&&
    e.screenSpan<=.94*u&&e.screenSpan>=.78*u;
}
/** A pair of extended outward arms can trace ordinary lateral circles.
 * Bilateral visible sweep, a long projected arm throughout, and late depth
 * retreat distinguish this particular false straight from a real launch.
 * Only use actual contiguous observations and the final candidate's side.
 * Do not suppress isolated lateral motion or a genuinely advancing fist. */
export function observedDistantOutwardCircle(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,50,82,175,225,55))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,p=a[0],e=a[3],q=b[0],z=b[3],u=p.screenSpan;
  const imageSign=Math.sign(p.rawShoulder!.x-q.rawShoulder!.x);
  if(!imageSign||u<.055||u>.105||a.some(x=>x.screenSpan<.05||x.screenSpan>.11||
    x.segments!.confidence<.80||x.projectedElbow<140||x.elbow<115||x.image.x*imageSign<1.12||
    x.metric.x*sign<.80||x.reach<1.04||x.metric.z<-.75)||
    b.some(x=>x.segments!.confidence<.92||x.projectedElbow<135||x.elbow<135||x.image.x*imageSign>-.96||
      x.metric.x*sign> -1.1||x.reach<1.25)||
    measuredRange(a.map(x=>x.screenSpan))>.12*u||
    measuredRange(a.map(x=>x.rawShoulder!.x))>.16*u||measuredRange(a.map(x=>x.rawShoulder!.y))>.14*u||
    measuredRange(a.map(x=>x.rawWrist!.x))>.20*u||
    e.metric.z-p.metric.z<.065||a.some(x=>x.metric.z<p.metric.z-.06)||
    e.elbow-p.elbow<11||e.reach-p.reach<.06||
    p.rawWrist!.y-e.rawWrist!.y<.16*u||q.rawWrist!.y-z.rawWrist!.y<.22*u||
    e.image.y<-.24||e.image.y>.18||z.image.y>-.55||
    (z.image.x-q.image.x)*imageSign<.30||
    z.metric.z-q.metric.z>-.30)return false;
  return true;
}
/** A distant ordinary overhead reach can be measured as a transient
 * folded "guard" while the active wrist rises. The opposite long arm
 * is independently observed throughout. Reject only the verified rising
 * uppercut candidate, retaining the arm return lifecycle. Two measured
 * delivery patterns distinguish weak active association and a tightly
 * collapsed projected arm with no late forward impulse. */
export function observedDistantHangingOverheadRise(frames:readonly Observation[],side:Side){
  const n=frames.length;
  if(n<4||n>8||!measuredDelivery(frames,n,27,75,150,285,55))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,p=a[0],e=a[n-1],u=p.screenSpan,q=b[0],z=b[n-1];
  if(u<.05||u>.09||a.some(x=>x.screenSpan<.05||x.screenSpan>.09||x.rearmQuality)||
    measuredRange(a.map(x=>x.screenSpan))>.18*u||
    !b.every(x=>x.elbow>=138&&x.projectedElbow>=160&&x.image.y>=2.35&&x.metric.z>=-.45&&x.segments!.confidence>=.58)||
    measuredRange(b.map(x=>x.rawWrist!.x))>.22*u||measuredRange(b.map(x=>x.rawWrist!.y))>.24*u||
    measuredRange(a.map(x=>x.rawShoulder!.x))>.18*u||measuredRange(a.map(x=>x.rawShoulder!.y))>.25*u||
    p.rawWrist!.y-e.rawWrist!.y<1.65*u||p.image.y-e.image.y<2.0||
    e.image.y>-.45||e.elbow>124||e.metric.y>-.20||e.projectedElbow>75||
    a.slice(1).some((x,i)=>x.rawWrist!.y>a[i].rawWrist!.y+.018*u))return false;
  // An initially long, descending-confidence arm reacquires during a
  // near vertical lift, then folds and opens slightly. Opposite glove
  // remains a long, high-confidence hanging arm, not a fighting guard.
  const weak=p.segments!.confidence<.58&&p.projectedElbow>=125&&p.image.y>=1.9&&
    e.segments!.confidence<=.70&&e.projectedElbow>=48&&
    a.slice(1).some(x=>x.projectedElbow<=90&&x.segments!.confidence<=.60)&&
    e.segments!.confidence-p.segments!.confidence>=.055&&
    b.every(x=>x.segments!.confidence>=.89)&&
    Math.abs(p.rawWrist!.x-e.rawWrist!.x)<=.12*u&&
    Math.abs(q.rawWrist!.x-z.rawWrist!.x)<=.10*u&&
    Math.abs(q.rawWrist!.y-z.rawWrist!.y)<=.12*u;
  // In a fully visible reaching arm, the last projection collapses
  // while the wrist ascends almost vertically; both late depth and
  // shoulder-relative lateral travel are small. The opposite limb stays
  // long and low. Do not veto a genuinely opening or advancing fist.
  const late=a[n-2],compact=p.projectedElbow>=88&&p.image.y>=1.55&&
    a.every(x=>x.segments!.confidence>=.95)&&b.every(x=>x.segments!.confidence<=.73)&&
    e.projectedElbow<=18&&late.projectedElbow<=18&&
    e.elbow<=108&&Math.abs(p.rawWrist!.x-e.rawWrist!.x)<=.23*u&&
    Math.abs(e.rawWrist!.x-late.rawWrist!.x)<=.08*u&&
    late.metric.z-e.metric.z<=.055&&Math.abs(e.metric.x-late.metric.x)<=.15&&
    p.metric.y-e.metric.y>=.88;
  return weak||compact;
}
/** Very distant near-frontal measured projection opening can contradict
 * an estimated shortening of metric depth. Two separate extended samples,
 * stable opposite compact guard, and visible wrist displacement relative
 * to the shoulder are needed. Never infer the missing forward depth. */
export function observedDistantProjectedGuardStraight(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,6,30,55,195,235,55))return undefined;
  const pair=measuredPair(frames,side);if(!pair)return undefined;
  const {a,b}=pair,r=a[2],mid=a[3],q=a[4],e=a[5],u=r.screenSpan;
  if(u<.055||u>.085||a.some(x=>x.segments!.confidence<.95||x.screenSpan<.05||x.screenSpan>.085)||
    b.some(x=>x.segments!.confidence<.94||x.projectedElbow>24||x.elbow<87||x.elbow>113||
      x.image.y>-.20)||a.slice(0,3).some(x=>x.projectedElbow>18||x.elbow<90||x.elbow>112||x.metric.z>-.90)||
    mid.projectedElbow<115||q.projectedElbow<145||e.projectedElbow<140||e.elbow<118||
    e.elbow-r.elbow<12||e.reach<.82||e.reach>1.1||r.reach-mid.reach<.19||
    e.image.y>-.90||r.image.y-e.image.y<.60||r.rawWrist!.y-e.rawWrist!.y<.38*u||
    Math.abs(e.rawWrist!.x-r.rawWrist!.x)>.18*u||Math.abs(e.rawShoulder!.x-r.rawShoulder!.x)>.12*u||
    measuredRange(b.map(x=>x.rawWrist!.x))>.20*u||
    Math.abs(b[5].rawWrist!.y-b[2].rawWrist!.y)>.26*u||
    e.metric.z<r.metric.z-.12||e.headScreen>1.50||e.metric.y>-.37)return undefined;
  return {rest:r,score:Math.hypot(e.image.x-r.image.x,e.image.y-r.image.y)+.30};
}
/** A distant rear straight can rise early during torso rotation and
 * then drive forward at nearly fixed metric wrist height. Require a real
 * compact origin, sustained low projected fold, separate late depth and
 * elbow opening, and a stationary-height opposite guard. A rising
 * uppercut without this forward finish retains its own classification. */
export function observedDistantDepthFinishStraight(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,30,55,115,140,55))return undefined;
  const pair=measuredPair(frames,side);if(!pair)return undefined;
  const {a,b}=pair,p=a[0],mid=a[2],e=a[3],u=p.screenSpan;
  if(u<.06||u>.08||a.some(x=>x.segments!.confidence<.98||x.screenSpan<.055||x.screenSpan>.085||x.projectedElbow>33)||
    b.some(x=>x.segments!.confidence<.96||x.elbow<85||x.elbow>108||x.projectedElbow>19||x.image.y>-.46)||
    p.elbow<88||p.elbow>98||p.image.y<-.22||p.image.y>.02||p.metric.z>-.87||
    mid.elbow<94||mid.elbow>104||mid.metric.y>-.27||e.elbow<109||e.elbow-mid.elbow<13||
    e.reach-mid.reach<.155||mid.metric.z-e.metric.z<.18||
    Math.abs(e.metric.y-mid.metric.y)>.06||e.image.y>-.48||
    Math.abs(e.metric.x-mid.metric.x)>.08||
    Math.abs(b[3].rawWrist!.y-b[0].rawWrist!.y)>.10*u||
    Math.abs(b[3].rawWrist!.y-b[2].rawWrist!.y)>.06*u||
    Math.abs(e.rawWrist!.x-p.rawWrist!.x)<.45*u||
    p.rawWrist!.y-e.rawWrist!.y<.50*u||
    Math.abs(e.rawWrist!.x-e.rawShoulder!.x)>.28*u||
    Math.abs(e.rawWrist!.x-p.rawWrist!.x)-Math.abs(e.rawShoulder!.x-p.rawShoulder!.x)<.25*u)return undefined;
  return {rest:p,score:Math.hypot(e.image.x-p.image.x,e.image.y-p.image.y)+.30};
}
/** Experimental close paired hand-wrap transport. The observed candidate
 * hand glides beside a nearly stationary counterpart at the image border,
 * then retracts in actual measured depth. Reject only a hook endpoint.
 * The counterpart's out-of-frame coordinate is never used to authorize
 * any strike; this is a veto based on the visible hand's own geometry. */
export function observedCloseWrapCrossContactTransport(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,7,29,72,250,282,45))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b,sign}=pair,p=a[0],e=a[6],q=b[0],z=b[6],u=p.screenSpan;
 const dir=-sign,edge=(x:Arm)=>dir*(x.rawWrist!.x-.5),peak=a[4];
 return u>=.36&&u<=.44&&a.every(x=>x.segments!.confidence>=.98&&x.projectedElbow>=60&&x.projectedElbow<=95&&x.elbow>=105&&x.elbow<=132&&x.image.y>=.40&&x.image.y<=.70&&x.image.x*sign<=-.90&&x.reach>=1.22&&x.metric.z<=-.78&&x.rawWrist!.x>.025&&x.rawWrist!.x<.975)&&
 b.every(x=>x.segments!.confidence>=.94&&x.image.y>=.45&&x.image.y<=.64&&x.reach>=1.0&&x.reach<=1.20&&edge(x)>=.45)&&
 edge(q)>=.47&&edge(b[5])>=.505&&edge(z)>=.505&&
 measuredRange(a.map(x=>x.screenSpan))<=.08*u&&
 measuredRange(a.map(x=>x.rawShoulder!.x))<=.035*u&&measuredRange(a.map(x=>x.rawShoulder!.y))<=.06*u&&
 measuredRange(b.map(x=>x.rawShoulder!.x))<=.04*u&&
 measuredRange(a.map(x=>x.rawWrist!.y))<=.15*u&&measuredRange(b.map(x=>x.rawWrist!.x))<=.12*u&&measuredRange(b.map(x=>x.rawWrist!.y))<=.10*u&&
 dir*(e.rawWrist!.x-p.rawWrist!.x)>=.20*u&&dir*(peak.rawWrist!.x-e.rawWrist!.x)>=.04*u&&
 Math.abs(e.rawWrist!.x-z.rawWrist!.x)<=.32*u&&Math.abs(e.rawWrist!.y-z.rawWrist!.y)<=.30*u&&
 e.metric.z-p.metric.z>=.075&&e.metric.z-a[3].metric.z>=.10&&a[3].reach-e.reach>=.035;
}
/** A close low crossed wrist glides laterally while the other hand lifts
 * nearly vertically and the active elbow never straightens. A plausible
 * hook peak from earlier above-waist movement must not fire after the
 * measured low paired reset. Only reject that endpoint, not all low hooks. */
export function observedCloseCrossedLowSlideHook(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,8,29,39,215,250))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,p=a[0],e=a[7],q=b[0],o=b[7],u=p.screenSpan;
  return u>=.24&&u<=.36&&a.every(x=>x.segments!.confidence>=.97&&x.image.y>=1.08&&x.image.x*sign<=-.47&&
    x.metric.y>=.85&&x.metric.x*sign<=-.27&&x.elbow>=100&&x.elbow<=130&&x.projectedElbow>=88&&x.projectedElbow<=116)&&
    b.every(x=>x.segments!.confidence>=.94&&x.image.y>=.47&&x.image.y<=.86&&x.reach>=1.0&&x.elbow>=96)&&
    measuredRange(a.map(x=>x.screenSpan))<=.12*u&&
    measuredRange(a.map(x=>x.rawWrist!.y))<=.095*u&&
    measuredRange(a.map(x=>x.rawShoulder!.x))<=.05*u&&
    (p.rawWrist!.x-e.rawWrist!.x)*sign>=.27*u&&
    Math.abs(e.rawWrist!.x-a[4].rawWrist!.x)<=.10*u&&
    e.projectedElbow-a[2].projectedElbow<=7&&e.metric.z<=p.metric.z-.12&&
    measuredRange(b.map(x=>x.rawWrist!.x))<=.10*u&&
    q.rawWrist!.y-o.rawWrist!.y>=.18*u&&o.image.y<q.image.y-.10;
}
/** During a low opposing hand lift/drop, camera-relative shoulder
 * scale changes while the low active wrist primarily rises. Depth alone
 * cannot establish a frontal straight. Full-profile single punches only. */
export function observedDistantLowPairedVerticalFold(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,9,29,39,255,280))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,p=a[0],e=a[8],q=b[0],o=b[8],u=p.screenSpan;
  const minSpan=Math.min(...a.map(x=>x.screenSpan));
  return u>=.12&&u<=.23&&a.every(x=>x.segments!.confidence>=.96&&x.image.y>=1.60&&x.image.x*sign<=-.56&&
    x.metric.y>=.78&&x.elbow>=95&&x.elbow<=135&&x.projectedElbow>=76&&x.projectedElbow<=110)&&
    b.every(x=>x.segments!.confidence>=.87&&x.image.x*sign<=-.68&&x.reach>=.87&&x.elbow>=90)&&
    minSpan<=.85*u&&e.screenSpan>=minSpan*1.035&&e.screenSpan<=.91*u&&
    measuredRange(a.map(x=>x.rawShoulder!.x))<=.05*u&&
    measuredRange(a.map(x=>x.rawWrist!.x))<=.20*u&&p.rawWrist!.y-e.rawWrist!.y>=.32*u&&
    Math.abs(e.rawWrist!.x-a[5].rawWrist!.x)<=.08*u&&
    p.metric.z-e.metric.z>=.36&&q.metric.z-o.metric.z>=.22&&
    o.rawWrist!.y-q.rawWrist!.y>=.44*u&&measuredRange(b.map(x=>x.rawWrist!.x))<=.08*u&&
    q.image.y<=.15&&o.image.y>=.60;
}
/** An already folded arm suddenly crosses the torso in one measured
 * image step as the shoulder drops, then reverses. The other long arm
 * remains nearly pinned. No coherent hook trajectory is established. */
export function observedDistantCrossedWristJumpHook(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,29,39,92,108))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,[p,m,n,e]=a,[q,,,o]=b,u=p.screenSpan;
  return u>=.12&&u<=.22&&a.every(x=>x.segments!.confidence>=.94)&&b.every(x=>x.segments!.confidence>=.84&&x.projectedElbow>=110&&x.reach>=1.0)&&
    p.projectedElbow<=28&&m.projectedElbow<=34&&n.projectedElbow>=65&&e.projectedElbow>=60&&
    p.image.x*sign>=.06&&m.image.x*sign>=-.08&&n.image.x*sign<=-.75&&e.image.x*sign<=-.55&&
    (m.rawWrist!.x-n.rawWrist!.x)*sign>=.85*u&&n.rawWrist!.y-m.rawWrist!.y>=.42*u&&
    (e.rawWrist!.x-n.rawWrist!.x)*sign>=.16*u&&Math.abs(e.rawWrist!.y-n.rawWrist!.y)<=.05*u&&
    n.rawShoulder!.y-m.rawShoulder!.y>=.15*u&&e.image.y>=.94&&
    measuredRange(b.map(x=>x.rawWrist!.x))<=.12*u&&o.rawWrist!.y-q.rawWrist!.y>=.12*u;
}
/** A delayed compact glove candidate outlives a visible opposite-glove
 * reassignment. The active projection stays folded while its image
 * wrist first settles then retreats with its shoulder. Reject only the
 * late stale straight candidate and keep the opposite hand intact. */
export function observedLateCompactGuardReturn(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,6,17,65,145,175))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,p=a[0],e=a[5],q=b[0],o=b[5],u=p.screenSpan;
  return u>=.25&&u<=.40&&a.every(x=>x.segments!.confidence>=.96&&x.elbow>=65&&x.elbow<=85&&
    x.projectedElbow<=36&&x.image.x*sign<=-.24&&x.image.y>=.40&&x.image.y<=.64)&&
    b.every(x=>x.segments!.confidence>=.69&&x.segments!.confidence<=.87&&x.projectedElbow<=45)&&
    measuredRange(a.map(x=>x.screenSpan))<=.09*u&&
    measuredRange(a.map(x=>x.rawWrist!.x))<=.09*u&&measuredRange(a.map(x=>x.rawWrist!.y))<=.08*u&&
    e.reach<=p.reach-.025&&Math.abs(e.metric.z-p.metric.z)<=.08&&
    (a[2].rawWrist!.x-e.rawWrist!.x)*sign>=.04*u&&a[2].rawWrist!.y-e.rawWrist!.y>=.045*u&&
    (a[2].rawShoulder!.x-e.rawShoulder!.x)*sign>=.035*u&&
    q.image.y<=.34&&o.image.y>=.55&&o.rawWrist!.y-q.rawWrist!.y>=.29*u&&
    Math.abs(o.rawWrist!.x-q.rawWrist!.x)<=.06*u&&o.segments!.confidence>=q.segments!.confidence+.07;
}


/** A slower actual delivery still shows a compact hand held in place
 * through opposite-wrist loss/reacquisition. The candidate has settled
 * by the endpoint and the active wrist retreats with its shoulder. */
export function observedSparseLateGuardSettle(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,6,35,65,222,255))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,[p,m,n,,,e]=a,[q,w,,,v,o]=b,u=p.screenSpan;
  return u>=.25&&u<=.38&&a.every(x=>x.segments!.confidence>=.95&&x.elbow>=58&&x.elbow<=85&&
    x.projectedElbow<=39&&x.image.x*sign<=-.29&&x.image.y>=.35&&x.image.y<=.67)&&
    b.every(x=>x.segments!.confidence>=.62&&x.segments!.confidence<=.84)&&
    measuredRange(a.map(x=>x.rawWrist!.x))<=.065*u&&Math.abs(e.rawWrist!.y-n.rawWrist!.y)<=.06*u&&
    m.rawWrist!.y-p.rawWrist!.y>=.21*u&&e.rawWrist!.y<a[3].rawWrist!.y-.025*u&&
    e.rawWrist!.x*sign<=a[3].rawWrist!.x*sign-.018*u&&e.reach<=a[3].reach-.025&&
    Math.abs(e.metric.z-a[3].metric.z)<=.05&&q.projectedElbow>=92&&w.projectedElbow<=58&&o.projectedElbow<=20&&
    q.rawWrist!.y-w.rawWrist!.y>=.49*u&&o.rawWrist!.y-w.rawWrist!.y>=.22*u&&
    o.segments!.confidence>=q.segments!.confidence+.07&&e.screenSpan>=1.10*u&&
    (q.rawShoulder!.x-o.rawShoulder!.x)*sign>=.12*u&&o.image.y>=v.image.y+.09;
}
/** A bent torso rises while the low hand is lifted toward the body,
 * not driven away. Opposite arm remains hanging, torso width changes
 * sharply, and positive metric depth does not corroborate a punch. */
export function observedDistantRisingLowHand(frames:readonly Observation[],side:Side){
  // The producer may deliver four real frames at a regular wall cadence
  // despite alternating source gaps. Keep every per-frame bound; only
  // the cumulative wall/source skew allowance is widened to 75 ms.
  if(!measuredDelivery(frames,4,29,72,120,150,75))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,[p,m,n,e]=a,[q,,,o]=b,u=p.screenSpan;
  return u>=.10&&u<=.17&&a.every(x=>x.segments!.confidence>=.88&&x.image.x*sign>=.12&&x.metric.z>=.10)&&
    b.every(x=>x.segments!.confidence>=.52&&x.segments!.confidence<=.66&&x.image.y>=1.23&&x.projectedElbow>=135)&&
    p.image.y>=1.5&&m.image.y>=1.6&&n.image.y<=.95&&e.image.y<=.55&&
    e.screenSpan>=1.29*u&&a.every((x,i)=>!i||x.screenSpan>a[i-1].screenSpan)&&
    m.rawWrist!.y-e.rawWrist!.y>=1.60*u&&Math.abs(e.rawWrist!.x-m.rawWrist!.x)<=.65*u&&
    m.rawWrist!.y-p.rawWrist!.y>=.25*u&&q.image.y-o.image.y>=.65&&
    p.rawShoulder!.y-e.rawShoulder!.y>=.32*u&&e.reach<=m.reach+.025&&
    e.metric.z>=p.metric.z+.035&&e.projectedElbow>=125&&e.metric.y<=.40;
}
/** A distant, hanging hand slides across the waist while the other
 * hand stays compact almost pinned. Sparse source intervals still show
 * the same continuous lateral path and no upward/forward extension. */
export function observedSparseHangingPairSlide(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,60,105,220,250))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,p=a[0],e=a[3],q=b[0],o=b[3],u=p.screenSpan;
  return u>=.13&&u<=.23&&a.every(x=>x.segments!.confidence>=.965&&x.image.y>=1.96&&x.projectedElbow>=98&&x.projectedElbow<=125&&x.metric.y>=.95&&x.image.x*sign<=-.18)&&
    b.every(x=>x.segments!.confidence>=.94&&x.image.y>=.46&&x.image.y<=.78&&x.projectedElbow<=30)&&
    measuredRange(a.map(x=>x.screenSpan))<=.09*u&&
    [1,2,3].every(i=>(a[i-1].rawWrist!.x-a[i].rawWrist!.x)*sign>=.06*u&&a[i].metric.z<a[i-1].metric.z-.06)&&
    (p.rawWrist!.x-e.rawWrist!.x)*sign>=.42*u&&measuredRange(a.map(x=>x.rawWrist!.y))<=.19*u&&
    measuredRange(a.map(x=>x.rawShoulder!.x))<=.06*u&&p.metric.z-e.metric.z>=.28&&
    measuredRange(b.map(x=>x.rawWrist!.x))<=.10*u&&Math.abs(o.rawWrist!.y-q.rawWrist!.y)<=.20*u;
}
/** A small, weakly observed elbow collapses into an almost zero
 * projected fold while the same low wrist drifts down, not through a
 * lateral hook. Both shoulder anchors and the sharply folded opposing
 * hand remain fixed; metric depth retreats at the candidate. Limit the
 * veto to this measured far-field contradiction, not low confidence alone. */
export function observedDistantFoldedPlacementHook(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,6,25,55,145,210))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,p=a[0],e=a[5],u=p.screenSpan;
  return u>=.038&&u<=.080&&a.every(x=>x.segments!.confidence>=.48&&x.segments!.confidence<=.72&&
    x.elbow>=75&&x.elbow<=112&&x.image.y>=.92&&x.metric.y>=.49&&
    x.reach>=.62&&x.reach<=1.12&&x.image.x*sign>=.04)&&
    b.every(x=>x.segments!.confidence>=.90&&x.projectedElbow<=32&&x.image.y>=.90&&x.image.y<=1.25)&&
    measuredRange(a.map(x=>x.screenSpan))<=.11*u&&
    measuredRange(a.map(x=>x.rawShoulder!.x))<=.07*u&&measuredRange(a.map(x=>x.rawShoulder!.y))<=.07*u&&
    measuredRange(b.map(x=>x.rawWrist!.x))<=.055*u&&measuredRange(b.map(x=>x.rawWrist!.y))<=.055*u&&
    measuredRange(b.map(x=>x.rawShoulder!.x))<=.07*u&&
    p.projectedElbow>=40&&e.projectedElbow<=12&&p.projectedElbow-e.projectedElbow>=35&&
    e.rawWrist!.y-p.rawWrist!.y>=.16*u&&measuredRange(a.map(x=>x.rawWrist!.x))<=.31*u&&
    e.metric.z-Math.min(...a.map(x=>x.metric.z))>=.15&&
    a.slice(3).every((x,i)=>x.rawWrist!.y>=a[i+2].rawWrist!.y-.02*u);
}

/** A long low arm moves diagonally down to an object while the other
 * very low long arm is almost static. A folded settling hook
 * candidate cannot represent that continuous measured placement. */
export function observedDistantDownwardPlacementHook(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,7,29,72,220,250))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,p=a[0],e=a[6],q=b[0],o=b[6],u=p.screenSpan;
  return u>=.10&&u<=.17&&a.every(x=>x.segments!.confidence>=.89&&x.image.y>=1.75&&x.projectedElbow>=114&&x.elbow>=116&&x.reach>=1.25)&&
    b.every(x=>x.segments!.confidence>=.42&&x.segments!.confidence<=.61&&x.image.y>=2.50&&x.projectedElbow>=145)&&
    p.image.x*sign>=1.1&&Math.abs(e.image.x)<=.13&&e.image.y>=3.2&&
    a.every((x,i)=>!i||(a[i-1].rawWrist!.x-x.rawWrist!.x)*sign>=.055*u&&x.rawWrist!.y-a[i-1].rawWrist!.y>=.07*u)&&
    e.rawWrist!.y-p.rawWrist!.y>=1.65*u&&(p.rawWrist!.x-e.rawWrist!.x)*sign>=.85*u&&
    e.projectedElbow<=p.projectedElbow-35&&e.metric.z>=-.03&&a[2].metric.z-e.metric.z>=.38&&
    measuredRange(b.map(x=>x.rawWrist!.y))<=.09*u&&Math.abs(o.image.y-q.image.y)<=.20;
}
/** A sustained folded cross-body gesture has finished moving inward; the
 * other hand is extending while this hand is already returning. The peak
 * itself is not a forward extension from the observed anchor. Evaluate the
 * full measured gesture at pending confirmation, rather than inventing a
 * new hit from its quiet endpoint. */
export function observedSettledCrossedGesture(frames:readonly Observation[],side:Side,peak:Arm,rest:Arm){
  if(!measuredDelivery(frames,7,29,72,230,290)||!measuredArmGeometry(peak)||!measuredArmGeometry(rest))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,p=a[0],e=a[6],q=b[0],o=b[6],u=p.screenSpan;
  return u>=.33&&u<=.49&&a.every(x=>x.segments!.confidence>=.96&&x.projectedElbow<=55&&x.image.x*sign<=-.30&&x.image.y>=.25&&x.image.y<=.43)&&
    b.every(x=>x.segments!.confidence>=.94&&x.projectedElbow>=100&&x.image.y>=1.0)&&
    measuredRange(a.map(x=>x.screenSpan))<=.07*u&&measuredRange(a.map(x=>x.rawShoulder!.x))<=.035*u&&
    measuredRange(a.map(x=>x.rawWrist!.y))<=.035*u&&measuredRange(a.map(x=>x.projectedElbow))<=19&&
    (p.rawWrist!.x-a[3].rawWrist!.x)*sign>=.09*u&&(e.rawWrist!.x-a[3].rawWrist!.x)*sign>=.025*u&&
    a.slice(3).every((x,i)=>!i||(x.rawWrist!.x-a[i+2].rawWrist!.x)*sign>=0)&&
    (o.rawWrist!.x-q.rawWrist!.x)*sign>=.18*u&&o.reach>=q.reach+.12&&
    peak.projectedElbow<=55&&peak.metric.z>=rest.metric.z+.10&&peak.reach<=rest.reach+.15;
}
/** Sparse real observations of a compact wrist traversing downward across
 * the torso during a shoulder drop; the opposite long wrist barely moves
 * during the final interval. Match the direction and opening of the whole
 * observed path, not a fabricated intermediate sample or a fixed frame rate. */
export function observedSparseCrossedDescent(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,3,60,105,125,180,55))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,[p,m,e]=a,[q,v,o]=b,u=p.screenSpan;
  return u>=.13&&u<=.22&&a.every(x=>x.segments!.confidence>=.94)&&
    b.every(x=>x.segments!.confidence>=.76&&x.projectedElbow>=110&&x.reach>=1.0)&&
    p.projectedElbow<=35&&m.projectedElbow<=37&&e.projectedElbow>=58&&e.projectedElbow<=85&&
    p.image.x*sign>=.03&&m.image.x*sign>=-.22&&e.image.x*sign<=-.60&&e.image.y>=.78&&
    (p.rawWrist!.x-e.rawWrist!.x)*sign>=.78*u&&(m.rawWrist!.x-e.rawWrist!.x)*sign>=.49*u&&
    e.rawWrist!.y-m.rawWrist!.y>=.30*u&&e.rawShoulder!.y-m.rawShoulder!.y>=.10*u&&
    e.reach>=m.reach+.14&&e.metric.z<=m.metric.z-.12&&
    Math.abs(o.rawWrist!.x-v.rawWrist!.x)<=.05*u&&o.rawWrist!.y-q.rawWrist!.y>=.24*u;
}
/** Distant low-hand lift and partial return alongside a rising torso.
 * The active wrist rises in the image as shoulder scale grows, then
 * lowers again while depth moves away. No actual forward drive. */
export function observedDistantTorsoLiftReturn(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,29,72,155,180,45))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,[p,m,n,e]=a,[q,,,o]=b,u=p.screenSpan;
  return u>=.12&&u<=.18&&a.every(x=>x.segments!.confidence>=.88&&x.image.x*sign>=.20&&x.metric.z>=.30)&&
    b.every(x=>x.segments!.confidence>=.52&&x.segments!.confidence<=.70&&x.image.y>=1.25&&x.projectedElbow>=135)&&
    p.image.y>=1.35&&m.image.y<=.95&&n.image.y<=.65&&e.image.y>=n.image.y+.10&&
    m.screenSpan>=1.06*u&&n.screenSpan>=1.17*u&&e.screenSpan>=1.14*u&&e.screenSpan<=n.screenSpan*1.015&&
    p.rawWrist!.y-n.rawWrist!.y>=.90*u&&e.rawWrist!.y-n.rawWrist!.y>=.16*u&&
    p.rawShoulder!.y-e.rawShoulder!.y>=.20*u&&Math.abs(e.rawWrist!.x-p.rawWrist!.x)<=.53*u&&
    e.metric.z>=p.metric.z+.22&&e.metric.z>=n.metric.z+.18&&e.reach<=n.reach+.03&&e.projectedElbow<=n.projectedElbow-6&&
    q.image.y-o.image.y>=.40;
}
/** Weak limb identity changes cannot establish a strike from repeated
 * elbow open/fold reversals while the measured image wrist stays in the
 * same narrow lateral corridor. Require independent opposite-limb
 * corroboration, observed source time, and a final return, not merely
 * low confidence or a single noisy elbow angle. */
export function observedUncorroboratedWristAssociation(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,8,29,39,220,250))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,p=a[0],e=a[7],u=p.screenSpan;
  if(!a.every(x=>x.segments!.confidence>=.50&&x.segments!.confidence<=.77)||
    measuredRange(a.map(x=>x.rawWrist!.x))>.34*u||measuredRange(a.map(x=>x.rawShoulder!.x))>.20*u||
    measuredRange(a.map(x=>x.projectedElbow))<105||measuredRange(a.map(x=>x.metric.z))<.60||
    Math.max(...a.slice(0,-1).map(x=>x.rawWrist!.y))-e.rawWrist!.y<.15*u)return false;
  const fold=a.findIndex((x,i)=>i>0&&x.projectedElbow<=30&&a[i-1].projectedElbow-x.projectedElbow>=65);
  const reopen=fold>=0&&a.slice(fold+1).some(x=>x.projectedElbow>=85);
  if(!reopen||Math.max(...a.slice(-4).map(x=>x.projectedElbow))-e.projectedElbow<20)return false;
  const tightOpposite=u>=.085&&u<=.17&&b.every(x=>x.segments!.confidence>=.87&&x.projectedElbow<=66)&&
    measuredRange(b.map(x=>x.metric.z))<=.16&&measuredRange(b.map(x=>x.rawWrist!.y))<=.20*u&&e.projectedElbow<=35;
  const unstablePair=u>=.40&&u<=.65&&a.every(x=>x.image.x*(side==='left'?1:-1)>=0)&&
    b.every(x=>x.segments!.confidence>=.55&&x.segments!.confidence<=.76&&x.projectedElbow>=125)&&
    measuredRange(b.map(x=>x.metric.z))>=.65&&measuredRange(a.map(x=>x.rawWrist!.x))<=.09*u&&
    a[3].metric.z-a[4].metric.z>=.50&&b[3].metric.z-b[4].metric.z>=.55;
  return tightOpposite||unstablePair;
}
/** An unpaired far wrist has a momentary, measured shoulder-scale
 * collapse and reopening; normalized reach cannot be interpreted as
 * a punch while the actual wrist stays below the shoulder and its
 * horizontal path is almost pinned. */
/** A measured low hanging wrist remains below its shoulder while
 * the projected shoulder span collapses at the endpoint. The absolute
 * wrist travels downward, not across the torso; the apparent normalized
 * long-arm extension is not sufficient evidence for a hook. */
export function observedUnpairedDownwardScaleHook(frames:readonly Observation[],side:Side):boolean{
 if(!measuredDelivery(frames,4,60,75,185,215,35))return false;
 const other=side==='left'?'right':'left',as=frames.map(f=>f.arms[side]);
 if(!as.every(measuredArmGeometry)||frames.some(f=>f.arms[other]))return false;
 const a=as as Arm[],[p,m,k,e]=a,u=p.screenSpan;
 if(u<.085||u>.115||!a.every(v=>v.segments!.confidence>=.84&&v.metric.y>=1.30&&v.image.y>=3.0&&v.rawWrist!.y>=.70)||
   m.screenSpan<.95*u||m.screenSpan>1.30*u||k.screenSpan<.95*u||k.screenSpan>1.15*u||e.screenSpan>.68*u||
   e.image.y<6.5||e.reach<1.58||e.reach-p.reach<.18||e.projectedElbow<120||e.metric.z< p.metric.z-.24||
   e.rawWrist!.y<p.rawWrist!.y+1.10*u)return false;
 const rel=(v:Arm)=>v.rawWrist!.x-v.rawShoulder!.x;
 return Math.abs(e.rawWrist!.x-p.rawWrist!.x)<=.14*u&&Math.abs(rel(e)-rel(p))<=.35*u&&
   e.rawWrist!.y-p.rawWrist!.y-Math.abs(e.rawShoulder!.y-p.rawShoulder!.y)>=.75*u;
}
export function observedUnpairedScaleCollapse(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,6,36,45,190,210))return false;
  const other=side==='left'?'right':'left',a=frames.map(f=>f.arms[side]);
  if(!a.every(measuredArmGeometry)||frames.some(f=>f.arms[other]))return false;
  const v=a as Arm[],p=v[0],e=v[5],u=p.screenSpan,min=Math.min(...v.map(x=>x.screenSpan));
  return u>=.085&&u<=.14&&v.every(x=>x.segments!.confidence>=.55&&x.segments!.confidence<=.72&&x.image.y>=2.4&&x.metric.y>=1.33&&x.projectedElbow>=135)&&
    min<=.53*u&&v[2].screenSpan===min&&v[3].screenSpan>=2.7*min&&v[4].screenSpan>=2.7*min&&e.screenSpan>=.92*u&&e.screenSpan<=1.25*u&&
    measuredRange(v.map(x=>x.rawWrist!.x))<=.23*u&&measuredRange(v.map(x=>x.rawShoulder!.y))<=.22*u&&
    e.rawWrist!.y>=v[2].rawWrist!.y+.55*u&&e.metric.z>=p.metric.z-.08;
}
/** Object handling at a mid-distance with weak paired hands: the low
 * crossing hand settles in the last observations while the other wrist
 * and shoulder continue transporting. No independent hook acceleration
 * is visible at the classified endpoint. */
export function observedPairedObjectTransportFinish(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,8,29,39,220,250))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,p=a[0],e=a[7],q=b[0],o=b[7],u=p.screenSpan;
  return u>=.24&&u<=.36&&a.every(x=>x.segments!.confidence>=.52&&x.segments!.confidence<=.66&&x.image.y>=.66&&x.image.y<=.90&&x.projectedElbow>=74&&x.projectedElbow<=119)&&
    b.every(x=>x.segments!.confidence>=.45&&x.segments!.confidence<=.68&&x.image.y>=.35&&x.image.y<=.60&&x.projectedElbow>=42&&x.projectedElbow<=96)&&
    a[2].image.x*sign<0&&e.image.x*sign<=-.22&&(p.rawWrist!.x-e.rawWrist!.x)*sign>=.27*u&&
    Math.abs(e.rawWrist!.x-a[5].rawWrist!.x)<=.04*u&&measuredRange(a.map(x=>x.rawWrist!.y))<=.13*u&&
    Math.abs(e.metric.z-a[4].metric.z)<=.065&&p.projectedElbow>=e.projectedElbow+12&&e.reach>=a[1].reach+.15&&
    (q.rawWrist!.x-o.rawWrist!.x)*(-sign)>=.20*u&&q.rawWrist!.y-o.rawWrist!.y>=.20*u&&
    Math.abs(e.rawShoulder!.x-p.rawShoulder!.x)<=.10*u;
}

/** After a proved paired object-handling episode, the other hand can
 * open outward while both estimated wrists recede together. This
 * independently observed return is not a second forward attack. The
 * caller also requires the first hand's actual non-strike reservation;
 * an accepted opposite punch cannot create this condition. */
export function observedPairedOutwardReturn(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,29,39,92,108))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,p=a[0],e=a[3],q=b[0],o=b[3],u=p.screenSpan;
  return u>=.24&&u<=.36&&a.every(x=>x.segments!.confidence>=.52&&x.segments!.confidence<=.69&&x.image.y>=.35&&x.image.y<=.67)&&
    b.every(x=>x.segments!.confidence>=.50&&x.segments!.confidence<=.68&&x.image.y>=.72&&x.image.y<=.90&&x.projectedElbow>=86)&&
    p.projectedElbow<=75&&e.projectedElbow>=105&&e.elbow>=p.elbow+35&&e.reach<=p.reach+.14&&
    p.image.x*sign<=.14&&e.image.x*sign>=.42&&(e.rawWrist!.x-p.rawWrist!.x)*sign>=.40*u&&
    a.every((x,i)=>!i||(x.rawWrist!.x-a[i-1].rawWrist!.x)*sign>=.025*u&&x.metric.z>=a[i-1].metric.z)&&
    e.metric.z>=p.metric.z+.18&&o.metric.z>=q.metric.z+.30&&b.every((x,i)=>!i||x.metric.z>b[i-1].metric.z+.035)&&
    measuredRange(a.map(x=>x.rawShoulder!.x))<=.05*u&&measuredRange(a.map(x=>x.rawWrist!.y))<=.21*u&&
    measuredRange(b.map(x=>x.rawWrist!.x))<=.11*u&&measuredRange(b.map(x=>x.rawWrist!.y))<=.11*u;
}

/** Four genuine consecutive 24 Hz observations. Never infer a wrist
 * trajectory from the metric skeleton if the delivered source clock broke. */
function measured24HzWindow(frames:readonly Observation[]){
  if(frames.length!==4)return false;
  const dt=frames[3].sourceAt!-frames[0].sourceAt!;
  return Number.isFinite(dt)&&dt>=117&&dt<=132&&Math.abs(frames[3].at-frames[0].at-dt)<=38&&
    frames.every((f,i)=>!f.sourceInvalid&&Number.isFinite(f.at)&&Number.isFinite(f.sourceAt)&&
      (!i||(f.sourceAt!-frames[i-1].sourceAt!>=39&&f.sourceAt!-frames[i-1].sourceAt!<=44&&
      f.at-frames[i-1].at>=15&&f.at-frames[i-1].at<=71&&
      Math.abs(f.at-frames[i-1].at-(f.sourceAt!-frames[i-1].sourceAt!))<=31)));
}

/** When one real glove has just fired, the other can falsely appear
 * to extend as the monocular torso width changes rapidly. Require an
 * actual collapse/reopening of the folded metric arm, a pinned image
 * wrist, bilateral depth excursion, and the still moving accepted glove.
 * No general cooldown between hands; a genuinely moving second glove
 * or a stable scale cannot satisfy this proof. */
export function observedOppositePinnedScalePunch(frames:readonly Observation[],side:Side,acceptedOtherSourceAt:number|undefined){
  if(!measured24HzWindow(frames)||acceptedOtherSourceAt!==frames[0].sourceAt)return false;
  const other=side==='left'?'right':'left',aa=frames.map(f=>f.arms[side]),bb=frames.map(f=>f.arms[other]);
  if(aa.some(a=>!measuredArmGeometry(a)||a.segments!.confidence<.45||a.segments!.confidence>.65)||
    bb.some(a=>!measuredArmGeometry(a)||a.segments!.confidence<.60))return false;
  const a=aa as Arm[],b=bb as Arm[],[p,m,n,e]=a,[q,,,o]=b;
  const rawTravel=(x:Arm,y:Arm)=>Math.hypot(x.rawWrist!.x-y.rawWrist!.x,x.rawWrist!.y-y.rawWrist!.y);
  return p.screenSpan>=.16&&p.screenSpan<=.25&&e.screenSpan>=p.screenSpan*1.40&&e.screenSpan<=p.screenSpan*1.80&&
    a.every((v,i)=>!i||v.screenSpan>a[i-1].screenSpan)&&
    m.elbow<=35&&m.reach<=.26&&n.elbow>=m.elbow+28&&e.elbow>=n.elbow+12&&e.elbow<=100&&
    m.projectedElbow<=37&&n.projectedElbow<=18&&e.projectedElbow<=25&&
    e.reach-m.reach>=.60&&m.metric.z-e.metric.z>=.73&&q.metric.z-o.metric.z>=.58&&
    rawTravel(m,n)<=.10*m.screenSpan&&rawTravel(m,e)<=.11*m.screenSpan&&
    rawTravel(n,e)<=.055*n.screenSpan&&rawTravel(q,o)>=.38*q.screenSpan&&
    o.elbow<=100&&o.projectedElbow<=20&&o.reach>=q.reach+.12;
}

/** A low straight arm with its wrist nearly pinned in the image can
 * acquire a false hook vector from the translating shoulder. Both
 * actually measured wrists are low; the active projected elbow and
 * reach stay nearly constant even as the shoulder moves. Hook only. */
export function observedClosePinnedShoulderHook(frames:readonly Observation[],side:Side){
  if(!measured24HzWindow(frames))return false;
  const other=side==='left'?'right':'left',sign=side==='left'?1:-1;
  const aa=frames.map(f=>f.arms[side]),bb=frames.map(f=>f.arms[other]);
  if(aa.some(a=>!measuredArmGeometry(a)||a.segments!.confidence<.70||a.screenSpan<.16||a.screenSpan>.25||
    a.image.y<1.15||a.metric.y<1.10||a.projectedElbow<138||a.elbow<115||a.reach<1.12||a.reach>1.32)||
    bb.some(a=>!measuredArmGeometry(a)||a.segments!.confidence<.55||a.image.y<.95||a.metric.y<.90||
    a.elbow<110||a.projectedElbow<130))return false;
  const a=aa as Arm[],b=bb as Arm[],[p,m,n,e]=a,[q,,,o]=b;
  const range=(xs:number[])=>Math.max(...xs)-Math.min(...xs);
  return Math.max(...a.map(x=>x.screenSpan))<=1.05*Math.min(...a.map(x=>x.screenSpan))&&
    range(a.map(x=>x.projectedElbow))<=10&&range(a.map(x=>x.reach))<=.10&&range(a.map(x=>x.metric.z))<=.17&&
    range(a.map(x=>x.rawWrist!.x))<=.065*p.screenSpan&&range(a.map(x=>x.rawWrist!.y))<=.075*p.screenSpan&&
    (e.rawShoulder!.x-p.rawShoulder!.x)*sign>=.10*p.screenSpan&&
    (p.image.x-e.image.x)*sign>=.15&&(p.metric.x-e.metric.x)*sign>=.11&&
    (p.image.x-m.image.x)*sign>0&&(m.image.x-n.image.x)*sign>0&&(n.image.x-e.image.x)*sign>0&&
    Math.hypot(o.rawWrist!.x-q.rawWrist!.x,o.rawWrist!.y-q.rawWrist!.y)>=.20*q.screenSpan&&
    q.metric.z-o.metric.z>=.18;
}

/** Raw monocular wrist depth may temporarily cross the return threshold
 * while a reacquired arm is still travelling extended across the torso.
 * Require the current real trajectory to corroborate a return; never
 * unlock a queued hook on this scalar alone. */
export function observedCrossedExtensionInsteadOfReturn(frames:readonly Observation[],side:Side):boolean{
  if(!measuredDelivery(frames,3,25,80,50,150,55))return false;
  const a=frames.map(f=>f.arms[side]);
  if(!a.every(measuredArmGeometry))return false;
  const [p,m,e]=a as Arm[],sign=side==='left'?1:-1;
  return a.every(x=>x!.segments!.confidence>=.85&&x!.image.x*sign<=-1.25&&x!.metric.x*sign<=-.5&&
    x!.image.y>=.85&&x!.reach>=1.3&&x!.elbow>=112)&&
    e.metric.z<=-.75&&e.reach>=p.reach-.10&&
    e.image.x*sign<=p.image.x*sign+.12&&
    e.metric.x*sign<=p.metric.x*sign+.12&&m.reach>=p.reach-.12;
}

/** A delayed hook from the preflight guard can be a rotation of both
 * folded gloves, not an independent strike. Observe the peak and return
 * with the torso-scale contraction and the opposite glove, at source cadence. */
export function observedSparseTurningGuardFinish(frames:readonly Observation[],side:Side,peak:Arm,rest:Arm){
  if(!measuredDelivery(frames,4,60,75,180,225,55)||!measuredArmGeometry(peak)||!measuredArmGeometry(rest))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,[p,m,n,e]=a,[q,,,o]=b;
  return rest.elbow<=90&&rest.projectedElbow<=25&&rest.reach<=.95&&
    peak.elbow<=100&&peak.projectedElbow<=85&&peak.reach<=1.20&&peak.metric.z>=rest.metric.z-.16&&
    rest.image.x*sign>=.12&&peak.image.x*sign<=-.80&&
    a.every(x=>x.segments!.confidence>=.95&&x.elbow<=112&&x.projectedElbow<=90&&x.reach<=1.22)&&
    b.every(x=>x.segments!.confidence>=.93&&x.elbow<=110&&x.projectedElbow<=65&&x.reach<=1.15)&&
    e.screenSpan<=.83*p.screenSpan&&m.screenSpan<p.screenSpan&&n.screenSpan<=.86*p.screenSpan&&
    (e.rawWrist!.x-n.rawWrist!.x)*sign>=.025*p.screenSpan&&e.reach<n.reach&&
    Math.abs(e.rawWrist!.y-n.rawWrist!.y)<=.08*p.screenSpan&&
    Math.abs(o.metric.z-q.metric.z)<=.15&&Math.abs(o.reach-q.reach)<=.17;
}
/** Both arms descend from a raised exercise position, the proposed
 * straight ends in outward lateral transport while its depth is already
 * recovering. Weak active limb geometry cannot convert this paired
 * lowering into a delayed strike. */
export function observedSparsePairedLoweringFinish(frames:readonly Observation[],side:Side,peak:Arm,rest:Arm){
  if(!measuredDelivery(frames,4,60,75,180,225,55)||!measuredArmGeometry(peak)||!measuredArmGeometry(rest))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,[p,,n,e]=a,[q,,,o]=b;
  return rest.image.y<=-.42&&rest.metric.y<=-.35&&rest.segments!.confidence<.81&&
    peak.image.x*sign>=.80&&peak.image.y>=.33&&peak.metric.y>=.34&&peak.metric.z>=rest.metric.z-.13&&
    a.every(x=>x.segments!.confidence>=.53&&x.segments!.confidence<.85&&x.image.y>=.24&&x.metric.y>=.18)&&
    b.every(x=>x.segments!.confidence>=.90&&x.image.y>=.35&&x.metric.y>=.25)&&
    (n.rawWrist!.x-p.rawWrist!.x)*sign>=.55*p.screenSpan&&
    (o.rawWrist!.x-q.rawWrist!.x)*sign<=-.55*p.screenSpan&&
    o.rawWrist!.y-q.rawWrist!.y>=.20*p.screenSpan&&
    e.metric.z>=n.metric.z+.10&&e.reach<n.reach-.09&&e.elbow<n.elbow;
}

/** Camera-scale collapse with a narrow raised glove and opposite long
 * arm relocation, both shoulders rising together. Depth alone cannot
 * admit this measured paired overhead fitness movement as a punch. */
export function observedSparseOverheadPairedMotion(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,60,75,180,225,55))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,[p,,,e]=a,[q,,w,o]=b,u=p.screenSpan;
  return u>=.10&&u<=.20&&a.every(x=>x.segments!.confidence>=.90&&x.projectedElbow<=20)&&
    b.every(x=>x.segments!.confidence>=.78&&x.projectedElbow>=140&&x.elbow>=140)&&
    p.image.y>=-.12&&e.image.y<=-.25&&e.elbow<=110&&e.screenSpan<=.85*u&&
    p.rawShoulder!.y-e.rawShoulder!.y>=.43*u&&q.rawShoulder!.y-o.rawShoulder!.y>=.43*u&&
    Math.abs(e.rawWrist!.x-p.rawWrist!.x)<=.12*u&&p.rawWrist!.y-e.rawWrist!.y>=.50*u&&
    Math.abs(o.rawWrist!.x-w.rawWrist!.x)>=1.6*u&&o.image.y>=1.8&&o.metric.z>=q.metric.z+.20;
}
/** An extended balancing hand drops far below the shoulder while its
 * opposite long arm remains lowered. Both the projected and metric
 * paths show downward/retreating transport, not forward extension. */
export function observedLowBalanceArmDrop(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,5,29,39,125,145,55))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,[p,m,n,,e]=a,[q,,,,o]=b,u=p.screenSpan;
  return u>=.07&&u<=.15&&a.every(x=>x.segments!.confidence>=.94)&&
    b.every(x=>x.segments!.confidence>=.75&&x.projectedElbow>=140&&x.image.y>=1.8)&&
    p.image.y>=1.1&&m.image.y>=2.65&&n.image.y>=2.65&&e.image.y>=2.8&&e.projectedElbow>=125&&e.elbow>=142&&
    e.rawWrist!.y-p.rawWrist!.y>=1.8*u&&e.metric.z>=p.metric.z+.40&&e.metric.z>=-.38&&
    e.metric.y>p.metric.y+.40&&e.screenSpan>=1.05*u&&o.rawShoulder!.y>=q.rawShoulder!.y+.20*u;
}
/** Low-confidence pair manipulating an object: the active hand moves
 * along its normal low path while the other hand remains low/partly
 * occluded. Neither side corroborates an independent strike. Distinguish
 * a steady long-arm downward slide from low paired scale contraction. */
export function observedWeakPairedLowTransport(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,7,29,39,190,215,55))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,p=a[0],e=a[6],q=b[0],o=b[6],u=p.screenSpan;
  if(!a.every(x=>x.segments!.confidence>=.48&&x.segments!.confidence<=.80&&x.image.y>=.64&&x.metric.y>=.76)||
     !b.every(x=>x.segments!.confidence>=.41&&x.segments!.confidence<=.68))return false;
  const longSlide=a.every(x=>x.projectedElbow>=112&&x.elbow>=108&&x.image.y>=.87)&&
    e.reach<=p.reach+.09&&e.metric.z>=p.metric.z-.06&&e.rawWrist!.y-p.rawWrist!.y>=.11*u&&
    (e.rawWrist!.x-p.rawWrist!.x)*sign>=.17*u&&e.segments!.confidence>=p.segments!.confidence+.08&&
    o.rawWrist!.y<Math.max(...b.map(x=>x.rawWrist!.y))-.14*u;
  const compactTransport=a.every(x=>x.segments!.confidence<=.65&&x.image.y<=1.15&&x.elbow>=85&&x.elbow<=121)&&
    b.every(x=>x.image.y>=.22&&x.image.y<=.92&&x.elbow<=115)&&
    (p.rawWrist!.x-e.rawWrist!.x)*sign>=.15*u&&e.metric.z<=p.metric.z-.15&&
    Math.abs(e.rawWrist!.y-p.rawWrist!.y)<=.28*u&&
    (o.rawWrist!.x-q.rawWrist!.x)*sign>=.13*u&&
    o.metric.z<=q.metric.z-.07;
  return longSlide||compactTransport;
}
/** A proposed low hook came from lowering a compact glove, with its
 * actual peak less forward than the rest. Both measured hands settle
 * low; no lateral strike trajectory is corroborated. */
export function observedSettledLowLoweringFinish(frames:readonly Observation[],side:Side,peak:Arm,rest:Arm){
  if(!measuredDelivery(frames,7,29,39,190,215,55)||!measuredArmGeometry(rest)||!measuredArmGeometry(peak))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,p=a[0],e=a[6],q=b[0],o=b[6],u=p.screenSpan;
  return rest.image.y<=.30&&rest.elbow<=100&&rest.projectedElbow<=50&&
    peak.image.y>=.90&&peak.metric.y>=rest.metric.y+.55&&peak.metric.z>=rest.metric.z+.08&&peak.projectedElbow>=90&&
    (peak.rawWrist!.y-rest.rawWrist!.y)>=.8*u&&
    a.every(x=>x.segments!.confidence>=.94&&x.image.y>=1.02&&x.image.x*sign<=-.57&&x.elbow>=105&&x.elbow<=130)&&
    b.every(x=>x.segments!.confidence>=.93&&x.image.y>=.40&&x.image.y<=.82&&x.elbow>=98)&&
    measuredRange(a.map(x=>x.rawWrist!.x))<=.19*u&&measuredRange(a.map(x=>x.rawWrist!.y))<=.12*u&&
    measuredRange(a.map(x=>x.rawShoulder!.x))<=.055*u&&
    q.rawWrist!.y-o.rawWrist!.y>=.17*u&&e.metric.z>=peak.metric.z-.08;
}
/** Very weak low hook peak moves toward the body while a second weak
 * hand performs reciprocal transport; the low excursion is not an
 * independently measured strike. */
export function observedWeakPairedHookFinish(frames:readonly Observation[],side:Side,peak:Arm,rest:Arm){
  if(!measuredDelivery(frames,7,29,39,190,215,55)||!measuredArmGeometry(rest)||!measuredArmGeometry(peak))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,p=a[0],e=a[6],q=b[0],o=b[6],u=p.screenSpan;
  return rest.segments!.confidence>=.70&&peak.segments!.confidence<=rest.segments!.confidence-.14&&
    peak.reach<=rest.reach+.03&&peak.elbow<=rest.elbow-8&&peak.image.y<rest.image.y-.25&&
    a.every(x=>x.segments!.confidence>=.48&&x.segments!.confidence<=.66&&x.image.y>=.68&&x.metric.y>=.70&&x.elbow>=85)&&
    b.every(x=>x.segments!.confidence>=.44&&x.segments!.confidence<=.67&&x.image.y>=.35&&x.metric.y>=.40)&&
    (p.rawWrist!.x-e.rawWrist!.x)*sign>=.16*u&&
    (q.rawWrist!.x-o.rawWrist!.x)*sign<=-.15*u&&
    e.metric.z<=p.metric.z-.12&&o.metric.z<=q.metric.z+.06;
}

/** A real 15-FPS side-line punch has an observed compact lead glove,
 * then a large projected AND metric opening while the other glove stays
 * folded. No interpolated peak or assumed return from lost landmarks. */
export function observedMidCadenceSideStraight(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,3,60,75,120,145,45))return undefined;
  const pair=measuredPair(frames,side);if(!pair)return undefined;
  const {a,b,sign}=pair,[p,m,e]=a,[q,,o]=b,u=p.screenSpan;
  if(!(u>=.12&&u<=.30&&a.every(x=>x.segments!.confidence>=.90)&&
    b.every(x=>x.segments!.confidence>=.92&&x.elbow<=122&&x.projectedElbow<=75&&x.image.y>=.12&&x.image.y<=.55)&&
    p.projectedElbow<=40&&p.elbow<=112&&m.projectedElbow<=80&&m.elbow<=119&&
    e.projectedElbow>=118&&e.elbow>=138&&e.elbow-m.elbow>=27&&e.projectedElbow-m.projectedElbow>=54&&
    e.reach>=m.reach+.19&&e.image.y>=-.12&&e.image.y<=.38&&
    (e.image.x-m.image.x)*sign>=.30&&(e.metric.x-m.metric.x)*sign>=.28&&
    (e.rawWrist!.x-m.rawWrist!.x-(e.rawShoulder!.x-m.rawShoulder!.x))*sign>=.24*u&&
    Math.abs(e.rawWrist!.y-m.rawWrist!.y)<=.16*u&&
    Math.abs(e.image.y-m.image.y)<=.26&&e.metric.z<=m.metric.z+.08&&
    measuredRange(a.map(x=>x.screenSpan))<=.17*u&&
    Math.abs(o.image.x-q.image.x)<=.15&&Math.abs(o.image.y-q.image.y)<=.13))return undefined;
  return {rest:m,score:Math.hypot(e.image.x-m.image.x,e.image.y-m.image.y,dist(e.metric,m.metric))};
}
/** A slow camera may first reveal the rising preparation of an outward
 * lead hand. It is still folded and travels mainly sideways. Wait for
 * the next *observed* extension instead of awarding a premature uppercut. */
export function observedMidCadenceSidePreparation(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,3,60,75,120,145,45))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,[p,m,e]=a,[q,,o]=b,u=p.screenSpan;
  return u>=.12&&u<=.30&&a.every(x=>x.segments!.confidence>=.92)&&
    b.every(x=>x.segments!.confidence>=.93&&x.elbow<=115&&x.projectedElbow<=70&&x.image.y>=.15&&x.image.y<=.5)&&
    p.projectedElbow<=30&&m.projectedElbow<=40&&e.projectedElbow>=45&&e.projectedElbow<=95&&e.elbow>=103&&e.elbow<=125&&
    e.image.y>=-.15&&e.image.y<=.12&&p.image.y>=.12&&
    (m.image.x-p.image.x)*sign>=.12&&(e.image.x-m.image.x)*sign>=.18&&
    (e.metric.x-p.metric.x)*sign>=.22&&(e.image.x-p.image.x)*sign>=Math.abs(e.image.y-p.image.y)*1.30&&
    Math.abs(e.rawWrist!.x-p.rawWrist!.x)>=.43*u&&
    Math.abs(e.metric.z-p.metric.z)<=.20&&Math.abs(o.image.x-q.image.x)<=.12&&Math.abs(o.image.y-q.image.y)<=.1;
}
/** Confirm a new compact lead guard from an accepted measured striking
 * peak over three actual mid-cadence frames. This closes the gap between
 * the normal fast-return and 8–10 FPS paths without accepting a held or
 * missed endpoint. */
export function observedMidCadenceSideReturn(frames:readonly Observation[],side:Side,hit:Arm){
  if(!measuredDelivery(frames,3,60,75,120,145,45)||!measuredArmGeometry(hit))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,[p,m,e]=a,[q,,o]=b;
  return hit.elbow>=135&&hit.projectedElbow>=118&&hit.reach>=1.23&&hit.image.x*sign>=.63&&
    a.every(x=>x.segments!.confidence>=.91&&x.elbow<=114&&x.projectedElbow<=42&&x.image.y>=.02&&x.image.y<=.45)&&
    b.every(x=>x.segments!.confidence>=.93&&x.elbow<=115&&x.projectedElbow<=75)&&
    e.elbow<=105&&e.projectedElbow<=26&&hit.elbow-e.elbow>=29&&hit.reach-e.reach>=.20&&
    (hit.image.x-e.image.x)*sign>=.40&&(hit.metric.x-e.metric.x)*sign>=.30&&
    e.reach<=p.reach-.07&&e.metric.z>=hit.metric.z+.06&&
    Math.abs(o.image.x-q.image.x)<=.15&&Math.abs(o.image.y-q.image.y)<=.12&&m.reach<=p.reach+.035;
}

/** In a far seated/standing view a folded, weak wrist can acquire a
 * large world-depth jump while its observed image barely moves. The
 * opposite bent arm lowers as the body balances. Reject only that
 * incoherent paired trajectory, not a legitimate independently opened fist. */
export function observedSparseFoldedBalance(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,60,75,180,215,55))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,[p,m,n,e]=a,[q,v,w,o]=b,u=p.screenSpan;
  if(!(u>=.065&&u<=.13&&a.every(x=>x.elbow<=102&&x.projectedElbow<=43)&&
     b.every(x=>x.elbow<=110&&x.projectedElbow<=55)))return false;
  const weakSwap=a.every(x=>x.segments!.confidence>=.50&&x.segments!.confidence<=.77)&&
    b.every(x=>x.segments!.confidence>=.92)&&p.reach<.55&&m.reach<.55&&n.reach>=m.reach+.28&&
    n.metric.z<=m.metric.z-.30&&e.metric.z<=p.metric.z-.32&&
    measuredRange(a.map(x=>x.rawWrist!.x))<=.11*u&&Math.abs(e.rawWrist!.y-n.rawWrist!.y)<=.10*u&&
    m.rawWrist!.y-p.rawWrist!.y>=.18*u&&q.image.y>=.70&&v.image.y>=.95&&o.image.y<v.image.y-.18&&
    o.rawWrist!.y<v.rawWrist!.y-.20*u;
  const foldedCarry=a.every(x=>x.segments!.confidence>=.93&&x.image.y>=.68)&&
    b.every(x=>x.segments!.confidence>=.60&&x.segments!.confidence<=.79&&x.image.y>=.38)&&
    p.reach<=.79&&e.reach>=p.reach+.20&&e.metric.z<=p.metric.z-.15&&
    measuredRange(a.map(x=>x.rawWrist!.y))<=.12*u&&measuredRange(a.map(x=>x.rawWrist!.x))<=.16*u&&
    Math.abs(e.image.x-p.image.x)<=.20&&o.rawWrist!.y<=w.rawWrist!.y-.02*u&&
    measuredRange(b.map(x=>x.rawWrist!.x))<=.12*u;
  return weakSwap||foldedCarry;
}
/** A close seated object-transport sequence produces an apparent
 * extended peak on one limb, then that landmark abruptly collapses while
 * the other hand moves toward it. The peak has no independent depth drive.
 * Reserve the observed trajectory, without treating the false hit as used. */
export function observedReciprocalRowCollapse(frames:readonly Observation[],side:Side,peak:Arm,rest:Arm){
  if(!measuredDelivery(frames,4,36,48,120,140,55)||!measuredArmGeometry(peak)||!measuredArmGeometry(rest))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,[p,,n,e]=a,[,,w,o]=b,u=p.screenSpan;
  return u>=.30&&u<=.49&&a.every(x=>x.segments!.confidence>=.75)&&b.every(x=>x.segments!.confidence>=.80)&&
    rest.image.y>=.42&&rest.elbow>=100&&peak.elbow>=128&&peak.projectedElbow>=145&&peak.reach>=1.23&&
    peak.image.x*sign>=1.05&&peak.metric.x*sign>=.80&&peak.metric.z>=rest.metric.z-.10&&
    (n.rawWrist!.x-p.rawWrist!.x)*sign>=.45*u&&
    (n.rawWrist!.x-e.rawWrist!.x)*sign>=.28*u&&n.reach-e.reach>=.30&&
    (n.metric.x-e.metric.x)*sign>=.58&&e.elbow<n.elbow-15&&
    (o.rawWrist!.x-w.rawWrist!.x)*sign>=.24*u&&(o.metric.x-w.metric.x)*sign>=.19&&
    o.projectedElbow>=w.projectedElbow+20&&w.projectedElbow<=40&&
    o.image.x*sign>=.43&&Math.abs(o.rawWrist!.y-e.rawWrist!.y)<=.24*u;
}
/** The paired object episode is already reserved on the opposite limb.
 * This subsequent hook candidate is the same weak inward/low transport:
 * observe the second hand's own peak and retreat plus the fading opposite
 * hand. It is not enough to reject merely because the other hand was used. */
export function observedReciprocalRowFinish(frames:readonly Observation[],side:Side,peak:Arm,rest:Arm){
  if(!measuredDelivery(frames,4,36,48,120,140,55)||!measuredArmGeometry(peak)||!measuredArmGeometry(rest))return false;
  const a=frames.map(f=>f.arms[side]),other=side==='left'?'right':'left',b=frames.map(f=>f.arms[other]);
  if(!a.every(measuredArmGeometry)||!b.slice(0,3).every(measuredArmGeometry)||b[3])return false;
  const [p,m,,e]=a as Arm[],[q,v,w]=b as Arm[],u=p.screenSpan,sign=side==='left'?1:-1;
  return u>=.34&&u<=.52&&rest.segments!.confidence>=.88&&peak.segments!.confidence<=.86&&peak.segments!.confidence>=.65&&
    rest.projectedElbow<=45&&peak.projectedElbow>=115&&peak.reach>=1.23&&peak.metric.z>=rest.metric.z-.19&&
    a.every(x=>x!.segments!.confidence>=.60&&x!.segments!.confidence<=.88&&x!.image.x*sign<=-.95&&x!.image.y>=.55)&&
    [q,v,w].every(x=>x.segments!.confidence<=.85&&x.segments!.confidence>=.50&&x.projectedElbow>=150&&x.image.y>=.55)&&
    w.segments!.confidence<=q.segments!.confidence-.06&&w.image.y>=q.image.y+.22&&
    e.metric.z>=m.metric.z+.15&&e.reach<m.reach-.12&&e.screenSpan>=m.screenSpan*1.08&&
    (e.rawWrist!.x-m.rawWrist!.x)*sign>=.08*u&&e.rawWrist!.y-m.rawWrist!.y>=.19*u;
}

/** A low crossed object handle can look like a hook if shoulder-relative
 * rotation is mistaken for an independent wrist excursion. Require an
 * observed paired low trajectory and no independent peak depth drive:
 * either both hands and shoulders co-translate, or the opposite landmark
 * suddenly collapses/re-expands while the candidate wrist stays pinned. */
export function observedLowRowHandleTransport(frames:readonly Observation[],side:Side,peak:Arm,rest:Arm){
  if(!measuredDelivery(frames,4,29,70,97,170,55)||!measuredArmGeometry(peak)||!measuredArmGeometry(rest))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,[p,,,e]=a,[q,,w,o]=b,u=p.screenSpan;
  if(!(u>=.27&&u<=.39&&a.every(x=>x.image.y>=.80&&x.image.x*sign<=-.57&&x.metric.y>=.65)&&
    b.every(x=>x.image.y>=.84&&x.image.x*sign<=-.49&&x.metric.y>=.76)&&rest.image.y>=.80&&
    peak.image.y>=.88&&peak.metric.z>=rest.metric.z-.04&&peak.reach<=rest.reach+.21))return false;
  const dx=(x:Arm,y:Arm)=>(y.rawWrist!.x-x.rawWrist!.x)*-sign;
  const offset=(x:Arm)=>(x.rawWrist!.x-x.rawShoulder!.x)*-sign;
  const coTranslation=a.every(x=>x.segments!.confidence>=.94&&x.projectedElbow>=95&&x.projectedElbow<=120)&&
    b.every(x=>x.segments!.confidence>=.90&&x.projectedElbow>=162)&&rest.projectedElbow<=86&&
    dx(p,e)>=.09*u&&dx(q,o)>=.19*u&&
    measuredRange(a.map(offset))<=.12*u&&measuredRange(b.map(offset))<=.13*u&&
    measuredRange(a.map((x,i)=>dx(x,b[i])))<=.14*u&&
    e.rawWrist!.y>=p.rawWrist!.y+.04*u&&o.rawWrist!.y>=q.rawWrist!.y+.025*u;
  const association=a.every(x=>x.segments!.confidence>=.76&&x.segments!.confidence<=.89&&x.projectedElbow>=110&&x.projectedElbow<=140)&&
    b.every(x=>x.segments!.confidence>=.75&&x.segments!.confidence<=.88)&&rest.projectedElbow>=115&&
    measuredRange(a.map(x=>x.rawWrist!.x))<=.12*u&&measuredRange(a.map(offset))<=.13*u&&
    dx(q,w)<=-.60*u&&dx(w,o)>=.40*u&&o.reach>=w.reach+.25&&o.projectedElbow>=w.projectedElbow+22&&
    e.reach<=peak.reach&&e.metric.z<peak.metric.z-.14;
  return coTranslation||association;
}

/** Low two-hand transport can move both fists beneath the shoulder line
 * without an independent strike. Require actual paired wrist/shoulder
 * trajectories: a conserved inter-wrist gap during shared displacement,
 * or a pinned crossed wrist with its counterpart and both shoulders
 * retreating. Do not infer seated posture from missing lower landmarks. */
export function observedDistantPairedHandleTransport(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,29,105,95,255,55))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,[p,,,e]=a,[q,,,o]=b,u=p.screenSpan;
  const dir=Math.sign(p.image.x);if(!dir||u<.14||u>.21||
    !a.every(x=>x.image.y>=1.23&&x.image.x*dir>=.25&&x.metric.z<=-.48)||
    !b.every(x=>x.image.y>=1.23&&x.image.x*dir>=.25&&x.metric.z<=-.48))return false;
  const dx=(x:Arm,y:Arm)=>(y.rawWrist!.x-x.rawWrist!.x)*dir;
  const ds=(x:Arm,y:Arm)=>(y.rawShoulder!.x-x.rawShoulder!.x)*dir;
  const gap=a.map((x,i)=>dx(x,b[i]));
  const coupled=a.every(x=>x.segments!.confidence>=.90)&&b.every(x=>x.segments!.confidence>=.90)&&
    measuredRange(gap)<=.18*u&&dx(p,e)>=.17*u&&dx(q,o)>=.17*u&&
    Math.abs(dx(p,e)-dx(q,o))<=.18*u&&ds(p,e)>=.035*u&&ds(q,o)>=.035*u&&
    e.projectedElbow>=p.projectedElbow+7&&o.projectedElbow>=q.projectedElbow+7&&
    e.metric.z>=p.metric.z-.15&&o.metric.z>=q.metric.z-.15&&
    e.rawWrist!.y>=p.rawWrist!.y-.02*u&&o.rawWrist!.y>=q.rawWrist!.y-.02*u;
  const pinnedCrossed=dir===-sign&&a.every(x=>x.segments!.confidence>=.78&&x.segments!.confidence<=.90&&x.projectedElbow>=112&&x.projectedElbow<=138)&&
    b.every(x=>x.segments!.confidence>=.75&&x.segments!.confidence<=.88&&x.projectedElbow>=168)&&
    measuredRange(a.map(x=>x.rawWrist!.x))<=.10*u&&dx(q,o)<=-.38*u&&
    ds(p,e)<=-.32*u&&ds(q,o)<=-.29*u&&e.image.y<=p.image.y-.12&&o.image.y<=q.image.y-.15&&
    e.metric.z<=p.metric.z-.12&&o.metric.z<=q.metric.z-.10;
  return coupled||pinnedCrossed;
}

/** Both measured thighs show seated support and both low hands move the
 * same direction while their inter-wrist gap is conserved. The paired
 * handle descends with the torso, without an independent depth or reach
 * drive. This is stronger than sitting alone; seated players can still
 * punch independently. */
export function observedBilateralSeatedHandleDrop(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,29,70,95,170,55))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,[p,,,e]=a,[q,,,o]=b,u=p.screenSpan,dir=Math.sign(p.image.x);
  const low=(x:Arm)=>x.seatedThigh===true&&x.segments!.confidence>=.78&&x.image.y>=1.20&&x.image.x*dir>=.15&&
    !!x.hipImage&&x.hipImage.y<=-.30&&Number.isFinite(x.hipImage.x);
  if(!dir||u<.08||u>.15||!a.every(low)||!b.every(low))return false;
  const dx=(x:Arm,y:Arm)=>(y.rawWrist!.x-x.rawWrist!.x)*dir;
  const ds=(x:Arm,y:Arm)=>(y.rawShoulder!.x-x.rawShoulder!.x)*dir;
  return dx(p,e)>=.14*u&&dx(q,o)>=.14*u&&measuredRange(a.map((x,i)=>dx(x,b[i])))<=.16*u&&
    Math.abs(dx(p,e)-dx(q,o))<=.17*u&&ds(p,e)>=.035*u&&ds(q,o)>=.035*u&&
    e.rawWrist!.y>=p.rawWrist!.y+.08*u&&o.rawWrist!.y>=q.rawWrist!.y+.08*u&&
    e.rawShoulder!.y>=p.rawShoulder!.y+.055*u&&o.rawShoulder!.y>=q.rawShoulder!.y+.055*u&&
    e.reach<=p.reach+.20&&o.reach<=q.reach+.20&&e.metric.z>=p.metric.z-.08&&o.metric.z>=q.metric.z-.08;
}

/** When only one low arm is measured, a body-and-handle slide may create
 * a lateral hook from image scale. Require an actually observed thigh at
 * the beginning, a low wrist beneath the hip, shoulder co-translation,
 * retreating metric depth and a shortening reach; absence of the other
 * arm is not itself evidence of an ordinary action. */
export function observedSparseSeatedHandleSlide(frames:readonly Observation[],side:Side){
  if(!measuredDelivery(frames,4,29,40,95,110,45))return false;
  const other=side==='left'?'right':'left',sign=side==='left'?1:-1;
  const a=frames.map(f=>f.arms[side]);if(!a.every(measuredArmGeometry)||frames.some(f=>f.arms[other]))return false;
  const [p,m,n,e]=a as Arm[],u=p.screenSpan;
  return u>=.07&&u<=.10&&p.seatedThigh===true&&
    [p,m,n,e].every(x=>x.segments!.confidence>=.94&&x.image.y>=1.90&&x.image.x*sign<=-.85&&
      x.projectedElbow>=74&&x.projectedElbow<=102&&x.hipImage&&x.hipImage.y<=-1.55&&x.metric.z<=-.88)&&
    e.screenSpan<=.84*u&&m.screenSpan<p.screenSpan&&n.screenSpan<m.screenSpan&&
    e.reach<=p.reach-.20&&m.reach<p.reach&&n.reach<m.reach&&e.metric.z>=p.metric.z+.12&&
    (p.rawWrist!.x-e.rawWrist!.x)*sign>=.75*u&&
    (p.rawShoulder!.x-e.rawShoulder!.x)*sign>=.34*u&&
    e.rawWrist!.y<=p.rawWrist!.y-.15*u&&e.hipImage!.y<=p.hipImage!.y-.80;
}

/** Real sparse source delivery may contain only a compact guard, a launch
 * and a single elongated peak before the next return. This proves an
 * independently classified straight at a still-latched return gate; never
 * creates an attack, substitutes a joint, or clears an already used strike. */
export function observedSparseTrackingReturnPulse(frames:readonly Observation[],side:Side,allowObliqueFar=false):boolean{
  const n=frames.length;
  if(n===3?!measuredDelivery(frames,3,105,135,228,252,40):n===4&&allowObliqueFar?!measuredDelivery(frames,4,72,95,235,265,40):true)return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b,sign}=pair,p=a[0],m=a[n-2],e=a[n-1],q=b[0],z=b[n-1],u=p.screenSpan;
  const x=(v:Arm)=>v.image.x*sign, mx=(v:Arm)=>v.metric.x*sign;
  const independent=((e.rawWrist!.x-m.rawWrist!.x)-(e.rawShoulder!.x-m.rawShoulder!.x))*sign/u;
  if(n===3){
    if(u<.096||u>.125||a.some(t=>t.segments!.confidence<.75||t.segments!.confidence>.97||t.rearmQuality||t.metric.z>-.68||t.image.y<-.32||t.image.y>.16)||
      b.some(t=>t.segments!.confidence<.97)||p.elbow<84||p.elbow>110||m.elbow<99||m.elbow>113||
      p.projectedElbow>37||m.projectedElbow>85||e.elbow<135||e.elbow>153||e.projectedElbow<153||
      e.projectedElbow-m.projectedElbow<80||e.reach-m.reach<.17||e.reach-m.reach>.36||
      e.reach<1.15||e.reach>1.28||mx(p)>-.22||mx(p)<-.39||mx(m)<-.32||mx(m)>.10||mx(e)<.75||mx(e)>1.04||
      x(p)<.12||x(p)>.52||x(m)<.28||x(m)>.95||x(e)<1.18||x(e)>1.41||x(e)-x(m)<.40||
      independent<.49||independent>1.15||e.rawWrist!.y-m.rawWrist!.y<-.42*u||e.rawWrist!.y-m.rawWrist!.y>.10*u||
      e.screenSpan<1.01*u||e.screenSpan>1.17*u||z.image.x*sign>q.image.x*sign-.58||
      z.metric.x*sign>q.metric.x*sign-.36||e.headScreen-p.headScreen<.61)return false;
    // Either the high-confidence other glove folds/retracts into the
    // horizontal guard, or it visibly lowers away from the active strike.
    return z.projectedElbow<=24&&z.elbow<=126&&z.metric.z<-.90&&z.image.y<=.15||
      z.elbow>=146&&z.projectedElbow>=151&&z.metric.y>=.9&&z.image.y>=1.25&&z.metric.z>-.17;
  }
  // Separate 83ms oblique far glove — actual four observed samples.
  // Although far wrist confidence is modest, the raw independent travel,
  // true projected elbow opening and depth agree, and the other arm is
  // continuously visible but never independently launches a straight.
  const v=a[1];
  return u>=.058&&u<=.069&&a.every(t=>t.segments!.confidence>=.46&&t.segments!.confidence<=.57&&!t.rearmQuality)&&
    b.every(t=>t.segments!.confidence>=.92&&t.projectedElbow>=62&&t.projectedElbow<=86&&t.metric.z<=-.80)&&
    p.elbow>=96&&p.elbow<=107&&v.elbow>=109&&v.elbow<=122&&m.elbow>=103&&m.elbow<=116&&
    p.projectedElbow<=10&&v.projectedElbow<=12&&m.projectedElbow<=24&&e.projectedElbow>=158&&e.elbow>=129&&e.elbow<=143&&
    p.metric.z<=-.95&&v.metric.z<=-1.02&&m.metric.z>=-.80&&m.metric.z<=-.64&&e.metric.z<=-1.08&&e.metric.z>=-1.24&&
    m.metric.z-e.metric.z>=.36&&mx(m)<=-.42&&mx(e)>=.05&&mx(e)<=.19&&
    x(m)>=-.02&&x(m)<=.15&&x(e)>=.96&&x(e)<=1.14&&e.image.y>=.36&&e.image.y<=.54&&
    e.reach-m.reach>=.15&&e.reach-m.reach<=.25&&independent>=.95&&independent<=1.30&&
    (e.rawWrist!.x-m.rawWrist!.x)*sign>=1.58*u&&
    Math.abs(e.rawWrist!.y-m.rawWrist!.y)<=.65*u&&e.screenSpan>=1.06*u&&e.screenSpan<=1.17*u&&
    z.image.y<=.65&&z.elbow>=122&&z.elbow<=135&&Math.abs(z.reach-q.reach)<=.12;
}
/** A side-on alternating vertical handle wave is not an uppercut or
 * straight. Both independently observed wrists travel oppositely through
 * long low-to-high / high-to-low arcs almost entirely vertically relative
 * to their own shoulders. Only veto an existing candidate, never infer
 * the object, the hands, or an attack. */
export function observedObliqueReciprocalWave(frames:readonly Observation[],side:Side):boolean{
 const n=frames.length;
 if(n!==4&&n!==5||!measuredDelivery(frames,n,60,75,n===4?190:250,n===4?215:280,45))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[n-1],q=b[0],z=b[n-1],u=Math.min(...a.map(x=>x.screenSpan)),dir=Math.sign(z.image.x);
 if(!dir||u<.050||u>.075||Math.max(...a.map(x=>x.screenSpan))>.087||Math.max(...a.map(x=>x.screenSpan))>1.42*u||
    [...a,...b].some(x=>x.rearmQuality||x.segments!.confidence<.59)||
    !(a.every(x=>x.segments!.confidence>=.89)||b.every(x=>x.segments!.confidence>=.89))||
    p.image.x*dir<.25||e.image.x*dir<.60||b.some(x=>x.image.x*dir<.12)||
    p.image.y<1.70||e.image.y>.85||e.image.y<-.48||p.image.y-e.image.y<1.45||
    q.image.y>1.05||z.image.y<2.40||z.image.y-q.image.y<1.65||
    p.elbow<130||p.projectedElbow<118||e.projectedElbow>126||p.metric.y-e.metric.y<.70||e.metric.y>.48||
    z.elbow<135||z.projectedElbow<130||z.metric.y-q.metric.y<.86||z.metric.y<1.12||
    p.metric.z-e.metric.z<.16||z.metric.z-q.metric.z<.25)return false;
 const delta=(v:Arm[],k:'x'|'y')=>((v[n-1].rawWrist![k]-v[n-1].rawShoulder![k])-(v[0].rawWrist![k]-v[0].rawShoulder![k]))/u;
 if(delta(a,'y')> -2.18||delta(b,'y')<2.25||Math.abs(delta(a,'x'))>.83||Math.abs(delta(b,'x'))>.76)return false;
 const exceptions=a.slice(1,-1).map((x,i)=>({x,i:i+1})).filter(v=>v.x.image.x*dir<.10);
 if(exceptions.length){
   if(exceptions.length!==1)return false;
   const {x,i}=exceptions[0];
   // One contradictory internal association must reverse immediately,
   // while the paired low arm continues independently. Never bridge an
   // invisible wrist or accept an actual sustained horizontal stroke.
   if(x.image.x*dir>-.80||a[i-1].image.x*dir<.40||a[i+1].image.x*dir<.40||
     Math.abs(x.rawWrist!.x-a[i-1].rawWrist!.x)<1.6*u||
     Math.abs(x.rawWrist!.x-a[i+1].rawWrist!.x)<1.6*u||
     x.metric.z<-.20||a[i+1].metric.z>-.90)return false;
 }
 return true;
}

/** Dense 30Hz and sparse 10Hz evidence of the same non-strike
 * reciprocal vertical exercise. Require the measured opposite wrist to
 * travel from near the shoulder to far below it, not merely a guard shift.
 * Only actual frames and pre-existing attack candidates can use this veto. */
export function observedCadenceReciprocalWave(frames:readonly Observation[],side:Side):boolean{
 const n=frames.length,dense=n===9;
 if(!dense&&n!==4||!(dense?measuredDelivery(frames,9,30,39,255,280,35):measuredDelivery(frames,4,90,110,285,315,35)))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[n-1],q=b[0],z=b[n-1],u=Math.min(...a.map(x=>x.screenSpan)),dir=Math.sign(z.image.x);
 if(!dir||u<(dense?.057:.070)||u>(dense?.064:.077)||Math.max(...a.map(x=>x.screenSpan))>1.12*u||
   [...a,...b].some(x=>x.rearmQuality)||a.some(x=>x.segments!.confidence<.89||x.image.x*dir<.41)||
   b.some(x=>x.segments!.confidence<(dense?.60:.81)||x.image.x*dir<.15)||
   p.image.y<2.95||p.elbow<140||p.projectedElbow<140||e.image.y>.12||e.image.y<-.24||
   e.projectedElbow>105||e.metric.y>.25||p.metric.y-e.metric.y<1.05||p.metric.z-e.metric.z<.85||
   q.image.y>.4||q.image.y<-.5||z.image.y<2.85||z.metric.y<1.4||z.elbow<150||z.projectedElbow<165||
   z.metric.y-q.metric.y<1.12||z.metric.z-q.metric.z<.30)return false;
 const d=(x:Arm,y:Arm,k:'x'|'y')=>((y.rawWrist![k]-y.rawShoulder![k])-(x.rawWrist![k]-x.rawShoulder![k]))/u;
 if(d(p,e,'y')>(dense?-3.6:-3.0)||d(q,z,'y')<(dense?4.0:2.5)||
   a.some(x=>Math.abs(d(p,x,'x'))>.71)||b.some(x=>Math.abs(d(q,x,'x'))>.82)||
   a.some((x,i)=>i>0&&d(a[i-1],x,'y')>.035))return false;
 const dips=b.slice(1).filter((x,i)=>d(b[i],x,'y')<-.06);
 if(dips.length>1||dips.some(x=>d(q,x,'y')<(dense?2.1:-.42)))return false;
 // Endpoints must both continue the observed directions instead of a
 // one-frame association jump following a missing or contradictory wrist.
 return d(a[n-2],e,'y')<-.12&&d(b[n-2],z,'y')>.10&&
   z.image.y-q.image.y>=2.6&&p.image.y-e.image.y>=2.9;
}
/** A phase-shifted 8/12Hz reciprocal vertical exercise. The far arm is
 * less certain but independently visible throughout; its measured low
 * endpoint, raw travel and metric extension corroborate the veto. */
export function observedPhaseReciprocalWave(frames:readonly Observation[],side:Side):boolean{
 const n=frames.length,slow=n===3;
 if(!slow&&n!==4||!(slow?measuredDelivery(frames,3,95,138,225,245,30):measuredDelivery(frames,4,64,104,255,275,35)))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[n-1],q=b[0],z=b[n-1],u=Math.min(...a.map(x=>x.screenSpan)),dir=Math.sign(z.image.x);
 if(!dir||u<.056||u>.064||Math.max(...a.map(x=>x.screenSpan))>1.15*u||
   a.some(x=>x.rearmQuality||x.segments!.confidence<.92||x.image.x*dir<.45)||
   b.some(x=>x.rearmQuality||x.segments!.confidence<.55||x.segments!.confidence>.64||x.image.x*dir<.22)||
   p.image.y<3.18||p.projectedElbow<144||p.elbow<145||e.image.y>.01||e.image.y<-.18||
   e.projectedElbow>78||e.metric.y>.20||p.metric.y-e.metric.y<1.10||p.metric.z-e.metric.z<.80||
   q.image.y<-.32||q.image.y>-.15||z.image.y<3.45||z.metric.y<1.39||z.elbow<150||z.projectedElbow<172||
   z.metric.y-q.metric.y<1.30||z.metric.z-q.metric.z<.45)return false;
 const d=(x:Arm,y:Arm,k:'x'|'y')=>((y.rawWrist![k]-y.rawShoulder![k])-(x.rawWrist![k]-x.rawShoulder![k]))/u;
 if(d(p,e,'y')>-3.5||d(q,z,'y')<3.7||a.some(x=>Math.abs(d(p,x,'x'))>.67)||b.some(x=>Math.abs(d(q,x,'x'))>.72)||
   a.some((x,i)=>i>0&&d(a[i-1],x,'y')>-.40))return false;
 const dips=b.slice(1).map((x,i)=>({d:d(b[i],x,'y'),v:d(q,x,'y')})).filter(x=>x.d<-.04);
 return dips.length<=(slow?0:1)&&dips.every(x=>x.d>=-.85&&x.v>=1.2)&&d(b[n-2],z,'y')>=1.10&&
   d(a[n-2],e,'y')<=-.6&&z.image.y-q.image.y>=3.5;
}
/** Reciprocal rope motion with a single missing 15Hz observation.
 * The source/wall clocks corroborate the gap; both arms are actually
 * visible before and after it. Reversal into an extended low opposite
 * hand distinguishes it from a guarded straight punch. */
export function observedMixedReciprocalWave(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,5,60,138,325,340,30))return false;
 const gaps=frames.slice(1).map((f,i)=>f.sourceAt!-frames[i].sourceAt!);
 if(!gaps.slice(0,3).every(x=>x>=63&&x<=72)||gaps[3]<128||gaps[3]>138)return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,[p,m,k,v,e]=a,[q,w,j,h,z]=b,u=Math.min(...a.map(x=>x.screenSpan)),dir=Math.sign(z.image.x);
 if(!dir||u<.055||u>.067||Math.max(...a.map(x=>x.screenSpan))>1.10*u||
  a.some(x=>x.rearmQuality||x.segments!.confidence<.94||x.image.x*dir<.50)||
  b.some(x=>x.rearmQuality||x.segments!.confidence<.78||x.image.x*dir<.36)||
  p.image.y<2.7||m.image.y<3.1||k.image.y<2.95||m.elbow<138||
  v.image.y<1.7||v.image.y>2.2||e.image.y<-.15||e.image.y>.10||
  e.projectedElbow>80||e.metric.y>.22||m.metric.y-e.metric.y<1.08||m.metric.z-e.metric.z<.72||
  q.image.y<.5||q.image.y>.9||w.image.y>.85||j.image.y>.75||h.image.y<1.15||
  z.image.y<3.0||z.elbow<140||z.projectedElbow<168||z.metric.y-j.metric.y<1.10)return false;
 const d=(x:Arm,y:Arm,key:'x'|'y')=>((y.rawWrist![key]-y.rawShoulder![key])-(x.rawWrist![key]-x.rawShoulder![key]))/u;
 return d(m,e,'y')<=-3.20&&d(k,v,'y')<=-1.0&&d(v,e,'y')<=-1.8&&d(j,z,'y')>=2.65&&
  d(h,z,'y')>=1.75&&Math.abs(d(m,e,'x'))<=.70&&Math.abs(d(j,z,'x'))<=.50;
}
/** Lateral locomotion with both arms already extended outward.
 * Each wrist travels with its own shoulder; the candidate's depth
 * withdraws rather than drives forward. Do not count a change in
 * estimated elbow angle caused by the shifting torso as a straight. */
export function observedExtendedLateralTransport(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,63,72,195,205,25))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[3],q=b[0],z=b[3],u=Math.min(...a.map(x=>x.screenSpan)),dir=Math.sign(p.image.x);
 if(!dir||u<.054||u>.075||Math.max(...a.map(x=>x.screenSpan))>1.18*u||
  [...a,...b].some(x=>x.rearmQuality||x.segments!.confidence<.95||x.projectedElbow<164||x.headScreen<1.60)||
  a.some(x=>x.image.x*dir<1.06||x.metric.x*dir<.99||Math.abs(x.image.y)>.24||x.metric.z<-.47||x.elbow<132)||
  b.some(x=>x.image.x*dir> -1.04||x.metric.x*dir>-.95||x.image.y>-.78||x.image.y<-1.25||x.elbow<142)||
  e.elbow-p.elbow<30||e.elbow<168||e.metric.z-p.metric.z<.20||e.metric.z<-.25||
  e.reach-p.reach>.10||Math.abs(e.metric.y-p.metric.y)>.20)return false;
 const raw=(x:Arm,y:Arm,key:'x'|'y')=>((y.rawWrist![key]-y.rawShoulder![key])-(x.rawWrist![key]-x.rawShoulder![key]))/u;
 const shift=(x:Arm,y:Arm,key:'x'|'y')=>(y.rawShoulder![key]-x.rawShoulder![key])/u;
 const w=(x:Arm,y:Arm)=>(y.rawWrist!.x-x.rawWrist!.x)/u;
 const t=Math.sign(shift(p,e,'x'));
 return !!t&&shift(p,e,'x')*t>=.61&&shift(q,z,'x')*t>=.61&&w(p,e)*t>=.45&&w(q,z)*t>=.81&&
  Math.abs(raw(p,e,'x'))<=.25&&Math.abs(raw(q,z,'x'))<=.30&&
  a.every(x=>Math.abs(raw(p,x,'y'))<=.28&&Math.abs(raw(p,x,'x'))<=.27)&&
  b.every(x=>Math.abs(raw(q,x,'x'))<=.32&&Math.abs(raw(q,x,'y'))<=.31)&&
  a.every((x,i)=>i===0||shift(a[i-1],x,'x')*t>0)&&b.every((x,i)=>i===0||shift(b[i-1],x,'x')*t>0);
}
/** During a low lateral shuffle one wrist is fixed in screen space
 * as the shoulders and other wrist translate past it. The apparent
 * arm-length/depth rebound cannot be interpreted as a new forward drive. */
export function observedLowShufflePinnedArm(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,5,63,72,260,275,30))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,[p,,k,m,e]=a,q=b[0],z=b[4],u=p.screenSpan,dir=Math.sign(e.image.x);
 if(!dir||u<.072||u>.085||Math.max(...a.map(x=>x.screenSpan))>1.15*u||
  a.some(x=>x.rearmQuality||x.segments!.confidence<.92||x.image.y<1.43||x.headScreen<2.17||x.metric.y<.72)||
  b.some(x=>x.rearmQuality||x.segments!.confidence<.95||x.image.y<.88||x.headScreen<1.60||x.projectedElbow>87||x.elbow>112)||
  p.image.x*dir>=-.06||e.image.x*dir<.60||p.projectedElbow<87||p.projectedElbow>106||
  e.projectedElbow<142||e.elbow<133||e.reach-p.reach<.39||k.metric.z<.18||(m.metric.z<.10&&!(m.metric.z>=-.025&&e.elbow>=137&&e.segments!.fore>=.70&&e.reach-p.reach>=.43))||
  e.metric.z>-.20||k.metric.z-e.metric.z<.45||e.metric.z-p.metric.z<.20||
  e.segments!.upper-p.segments!.upper<.17||e.segments!.fore-k.segments!.fore<.27||
  k.segments!.fore>.42||e.segments!.fore<.66)return false;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 const t=Math.sign(d(p,e,'rawShoulder','x'));
 return !!t&&d(p,e,'rawShoulder','x')*t>=.82&&d(q,z,'rawShoulder','x')*t>=.88&&d(q,z,'rawWrist','x')*t>=.77&&
  a.every(x=>Math.abs(d(p,x,'rawWrist','x'))<=.075)&&
  Math.abs(d(m,e,'rawWrist','x'))<=.085&&Math.abs(d(m,e,'rawWrist','y'))<=.04&&
  Math.abs(d(p,e,'rawShoulder','y'))<=.11&&
  Math.abs(d(q,z,'rawWrist','x')-d(q,z,'rawShoulder','x'))<=.18&&
  d(q,z,'rawWrist','y')<=-.12&&d(q,z,'rawWrist','y')>=-.24&&
  d(q,z,'rawWrist','y')-d(q,z,'rawShoulder','y')<=-.35&&d(q,z,'rawWrist','y')-d(q,z,'rawShoulder','y')>=-.48&&
  a.every((x,i)=>!i||d(a[i-1],x,'rawShoulder','x')*t>0)&&b.every((x,i)=>!i||d(b[i-1],x,'rawShoulder','x')*t>0);
}
/** Sparse frontal opening when monocular metric reach shrinks during
 * a shoulder scale change. Two independently observed projected opening
 * frames, an actual wrist excursion and a compact stationary other
 * glove establish a guarded straight. No interpolated depth is used. */
export function observedSparseScaleGuardStraight(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,78,90,245,255,30))return undefined;
 const pair=measuredPair(frames,side);if(!pair)return undefined;
 const {a,b}=pair,[p,m,k,e]=a,[q,,w,z]=b,u=p.screenSpan,dir=Math.sign(e.image.x);
 if(!dir||u<.091||u>.106||m.screenSpan/u<.99||m.screenSpan/u>1.06||
  k.screenSpan/u<.81||k.screenSpan/u>.90||e.screenSpan/u<.64||e.screenSpan/u>.73||
  a.some(x=>x.rearmQuality||x.segments!.confidence<.96||x.image.x*dir<.21||x.metric.y>.02)||
  b.some(x=>x.rearmQuality||x.segments!.confidence<.92||x.projectedElbow>28||x.elbow<86||x.elbow>111||x.image.y>-.20)||
  p.elbow<89||p.elbow>99||m.elbow<91||m.elbow>102||p.projectedElbow>15||m.projectedElbow>13||
  k.projectedElbow<108||e.projectedElbow<142||e.projectedElbow-k.projectedElbow<27||
  k.elbow<98||k.elbow>110||e.elbow<97||e.elbow>110||e.elbow-p.elbow<6||
  p.metric.z>-.96||k.metric.z-p.metric.z<.27||e.metric.z-p.metric.z<.28||
  p.reach-k.reach<.21||p.reach-e.reach<.21||k.reach<.73||k.reach>.84||e.reach<.73||e.reach>.84||
  p.headScreen<.65||p.headScreen>.82||m.headScreen>.46||k.headScreen>.22||e.headScreen>.22||
  e.image.y>-.98||k.image.y>-.53||p.image.y<-.24||p.image.y>-.10)return undefined;
 const d=(x:Arm,y:Arm,key:'x'|'y')=>((y.rawWrist![key]-y.rawShoulder![key])-(x.rawWrist![key]-x.rawShoulder![key]))/u;
 const raw=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 if(raw(p,k,'rawWrist','y')>-.51||raw(p,e,'rawWrist','y')>-.51||
  raw(p,k,'rawWrist','x')*dir<.29||raw(p,e,'rawWrist','x')*dir<.29||
  Math.abs(raw(p,e,'rawShoulder','y'))>.10||Math.abs(raw(p,e,'rawShoulder','x'))>.17||
  Math.abs(raw(k,e,'rawWrist','y'))>.045||Math.abs(raw(k,e,'rawWrist','x'))>.045||
  d(p,k,'y')>-.30||d(p,e,'y')>-.55||d(p,e,'x')*dir<.16||
  b.some(x=>Math.abs(raw(q,x,'rawWrist','x'))>.06||Math.abs(raw(q,x,'rawWrist','y'))>.08)||
  Math.abs(d(q,z,'y'))>.09||Math.abs(d(q,w,'y'))>.06)return undefined;
 return {rest:p,score:Math.hypot(e.image.x-p.image.x,e.image.y-p.image.y)+.30};
}
/** Low-arm lateral travel at native camera cadence. A planted wrist,
 * moving shoulder and opposite low wrist explain apparent extension. */
export function observedNativeShuffleTransport(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,6,30,37,163,172,25))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[5],q=b[0],z=b[5],u=p.screenSpan,dir=Math.sign(e.image.x);
 if(!dir||u<.075||u>.083||Math.max(...a.map(x=>x.screenSpan))>1.12*u||
 a.some(x=>x.rearmQuality||x.segments!.confidence<.93||x.image.y<1.5||x.headScreen<2.25||x.metric.y<.74)||
 b.some(x=>x.rearmQuality||x.segments!.confidence<.95||x.image.y<1.10||x.headScreen<1.80||x.projectedElbow>82||x.elbow>108)||
 p.image.x*dir>-.06||e.image.x*dir<.50||e.projectedElbow<145||e.elbow<130||
 a[1].metric.z<.30||e.metric.z>-.24||a[1].metric.z-e.metric.z<.58||e.reach-p.reach<.43||
 a[2].segments!.fore>.43||e.segments!.fore<.55)return false;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 const t=Math.sign(d(p,e,'rawShoulder','x'));
 return !!t&&d(p,e,'rawShoulder','x')*t>=.59&&d(q,z,'rawShoulder','x')*t>=.62&&d(q,z,'rawWrist','x')*t>=.49&&
 a.every(x=>Math.abs(d(p,x,'rawWrist','x'))<=.15)&&Math.abs(d(a[3],e,'rawWrist','x'))<=.055&&Math.abs(d(a[3],e,'rawWrist','y'))<=.055&&
 Math.abs(d(p,e,'rawShoulder','y'))<=.17&&Math.abs(d(q,z,'rawWrist','x')-d(q,z,'rawShoulder','x'))<=.17&&
 a.every((x,i)=>!i||d(a[i-1],x,'rawShoulder','x')*t>0)&&b.every((x,i)=>!i||d(b[i-1],x,'rawShoulder','x')*t>0);
}
/** A low elbow folds back toward the hip during exercise. The end
 * observation is not an extension, despite the transient depth swing. */
export function observedNativeLowFoldReturn(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,7,30,37,196,205,25))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[6],q=b[0],z=b[6],u=p.screenSpan;
 if(u<.064||u>.071||Math.max(...a.map(x=>x.screenSpan))>1.08*u||
 a.some(x=>x.rearmQuality||x.segments!.confidence<.85||x.image.y<1.03||x.headScreen<1.72||Math.abs(x.image.x)>.12)||
 b.some(x=>x.rearmQuality||x.segments!.confidence<.93||x.image.y<2.06||x.headScreen<2.82||x.elbow<103)||
 p.projectedElbow<155||e.projectedElbow>57||e.elbow>114||p.projectedElbow-e.projectedElbow<100||
 p.metric.z<.48||a[2].metric.z<.44||a[5].metric.z>-.80||e.metric.z>-.60||e.reach>p.reach-.32)return false;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 return a.every(x=>Math.abs(d(p,x,'rawWrist','x'))<=.20&&Math.abs(d(p,x,'rawShoulder','x'))<=.11)&&
 d(p,e,'rawWrist','y')<-.98&&Math.abs(d(p,e,'rawShoulder','y'))<=.08&&
 Math.abs(d(q,z,'rawWrist','y'))<=.06&&Math.abs(d(q,z,'rawShoulder','y'))<=.08&&
 b.every(x=>Math.abs(d(q,x,'rawWrist','y'))<=.07);
}
/** Crossed low extended arms swing reciprocally as both shoulders
 * translate laterally. No independent forward drive is evidenced. */
export function observedLateralCrossSwing(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,5,63,72,260,275,30))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[4],q=b[0],z=b[4],u=p.screenSpan,t=Math.sign(e.image.x);
 if(!t||u<.085||u>.095||a.some(x=>x.rearmQuality||x.segments!.confidence<.87||x.image.y<.69||x.headScreen<1.65||x.projectedElbow<119)||
 b.some(x=>x.rearmQuality||x.segments!.confidence<.92||x.image.y<1.60||x.headScreen<2.25||x.projectedElbow<115)||
 p.image.x*t>-.48||e.image.x*t<1.34||q.image.x*t<.60||z.image.x*t>-.98||
 p.projectedElbow<165||q.projectedElbow<163||e.elbow<128||e.elbow>140||e.metric.z>-.28||
 e.metric.x*t<1.43||e.metric.y>.67||z.metric.z>-.27)return false;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 const drift=Math.sign(d(p,e,'rawShoulder','x'));
 return !!drift&&drift===t&&d(p,e,'rawShoulder','x')*t>=.94&&d(q,z,'rawShoulder','x')*t>=.83&&
 d(p,e,'rawWrist','x')*t>=2.6&&d(q,z,'rawWrist','x')*t<-.62&&
 d(p,e,'rawWrist','y')< -2.15&&d(q,z,'rawWrist','y')< -1.5&&
 a.every((x,i)=>!i||d(a[i-1],x,'rawShoulder','x')*t>0)&&b.every((x,i)=>!i||d(b[i-1],x,'rawShoulder','x')*t>0);
}
/** Native cadence reciprocal crossing: both low extended arms fold,
 * cross and rise together as the body translates; not an uppercut. */
export function observedNativeCrossSwingRise(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,10,30,37,296,305,30))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[9],q=b[0],z=b[9],u=p.screenSpan,t=Math.sign(e.image.x);
 if(!t||u<.074||u>.084||e.screenSpan/u<.75||e.screenSpan/u>.84||
 a.some(x=>x.rearmQuality||x.segments!.confidence<.89||x.image.y<.07||x.headScreen<1.16)||
 b.some(x=>x.rearmQuality||x.segments!.confidence<.87||x.image.y<.59||x.headScreen<1.42)||
 p.projectedElbow<173||q.projectedElbow<169||p.image.x*t>-.54||e.image.x*t<1.10||q.image.x*t<.34||z.image.x*t> -1.25||
 a[7].metric.z> -1.04||b[7].metric.z> -1.12||a[7].projectedElbow>100||b[7].projectedElbow>58||
 e.elbow<128||e.elbow>139||z.elbow<120||e.metric.y>.04||z.metric.y>.31)return false;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 const drift=Math.sign(d(p,e,'rawShoulder','x'));
 return !!drift&&drift!==t&&d(p,e,'rawShoulder','x')*drift>=1.04&&d(q,z,'rawShoulder','x')*drift>=1.24&&
 d(p,e,'rawWrist','x')*t>=.35&&d(q,z,'rawWrist','x')*drift>=2.6&&
 d(p,e,'rawWrist','y')<=-1.73&&d(q,z,'rawWrist','y')<=-1.46&&
 a.every((x,i)=>!i||d(a[i-1],x,'rawShoulder','x')*drift>0)&&b.every((x,i)=>!i||d(b[i-1],x,'rawShoulder','x')*drift>0);
}
/** A guarded frontal extension is observable before a severe monocular
 * normalization collapse. Use actual wrist progression and folded
 * opposite glove, not the inferred depth after the collapse. */
export function observedNativeGuardOpening(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,5,38,46,160,172,25))return undefined;
 const pair=measuredPair(frames,side);if(!pair)return undefined;
 const {a,b}=pair,p=a[0],e=a[4],q=b[0],z=b[4],u=p.screenSpan,t=Math.sign(e.image.x);
 if(!t||u<.094||u>.105||e.screenSpan/u<.89||e.screenSpan/u>.96||
 a.some(x=>x.rearmQuality||x.segments!.confidence<.96||x.image.x*t<.23||x.metric.y>.01||x.metric.z>-.92)||
 b.some(x=>x.rearmQuality||x.segments!.confidence<.93||x.projectedElbow>13||x.elbow<83||x.elbow>104||x.image.y>-.20)||
 a.slice(0,4).some(x=>x.projectedElbow>16)||p.elbow<89||p.elbow>99||e.elbow<114||e.elbow>123||e.projectedElbow<98||e.projectedElbow>115||
 p.headScreen<.69||p.headScreen>.78||a[2].headScreen>.50||a[3].headScreen>.31||e.headScreen>.22||
 e.image.y>-.49||p.reach-e.reach>.12||e.metric.z-p.metric.z<.035)return undefined;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 return d(p,e,'rawWrist','y')<=-.54&&d(p,e,'rawWrist','x')*t>=.24&&
 Math.abs(d(p,e,'rawShoulder','x'))<=.12&&d(p,e,'rawShoulder','y')>=-.30&&d(p,e,'rawShoulder','y')<=-.20&&
 a.slice(1).every((x,i)=>d(a[i],x,'rawWrist','y')<-.035)&&
 b.every(x=>Math.abs(d(q,x,'rawWrist','x'))<=.075&&Math.abs(d(q,x,'rawWrist','y'))<=.06)&&
 Math.abs(d(q,z,'rawShoulder','y'))<=.06?{rest:p,score:Math.hypot(e.image.x-p.image.x,e.image.y-p.image.y)+.32}:undefined;
}

/** Three true sparse observations, not an interpolated trajectory.
 * Guarded wrist leads upward and laterally, and the actual projected
 * elbow opens at the final observation while the other glove stays put. */
export function observedVerySparseGuardOpening(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,3,120,130,245,255,30))return undefined;
 const pair=measuredPair(frames,side);if(!pair)return undefined;
 const {a,b}=pair,[p,m,e]=a,[q,,z]=b,u=p.screenSpan,t=Math.sign(e.image.x);
 if(!t||u<.062||u>.071||m.screenSpan/u<1.02||m.screenSpan/u>1.08||e.screenSpan/u<.90||e.screenSpan/u>.96||
 a.some(x=>x.rearmQuality||x.segments!.confidence<.96||x.image.x*t<.20||x.metric.y>.05||x.metric.z>-.90)||
 b.some(x=>x.rearmQuality||x.segments!.confidence<.95||x.projectedElbow>21||x.elbow<89||x.elbow>109||x.image.y>-.20)||
 p.elbow<86||p.elbow>95||p.projectedElbow>15||m.projectedElbow>15||m.elbow<105||m.elbow>114||
 e.projectedElbow<136||e.elbow<120||e.elbow>131||p.headScreen<.87||m.headScreen>.37||e.headScreen>.23||
 e.image.y>-.90||m.metric.z-p.metric.z>-.07||Math.abs(e.metric.z-p.metric.z)>.08)return undefined;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 return d(p,m,'rawWrist','x')*t>=.19&&d(p,e,'rawWrist','x')*t>=.30&&d(p,m,'rawWrist','y')<=-.50&&d(p,e,'rawWrist','y')<=-.82&&
 d(m,e,'rawWrist','y')<=-.29&&Math.abs(d(p,e,'rawShoulder','x'))<=.11&&d(p,m,'rawShoulder','y')<-.25&&Math.abs(d(p,e,'rawShoulder','y'))<=.10&&
 b.every(x=>Math.abs(d(q,x,'rawWrist','x'))<=.045&&Math.abs(d(q,x,'rawWrist','y'))<=.02)&&
 d(q,z,'rawShoulder','y')>=.16&&d(q,z,'rawShoulder','y')<=.22?{rest:p,score:Math.hypot(e.image.x-p.image.x,e.image.y-p.image.y)+.32}:undefined;
}

/** Immediately after a proven opposite-hand straight, the stationary
 * glove stays folded while both arms' estimated depth/length rebound
 * from a shoulder-span collapse. This is not a reciprocal punch. */
export function observedNativeOppositeGuardRebound(frames:readonly Observation[],side:Side,lastSource:number|undefined):boolean{
 if(!Number.isFinite(lastSource)||frames[0]?.sourceAt!==lastSource||!measuredDelivery(frames,4,38,46,120,130,30))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,[p,m,k,e]=a,[q,w,y,z]=b,u=p.screenSpan;
 if(u<.087||u>.097||m.screenSpan/u<.59||m.screenSpan/u>.66||k.screenSpan/u<.62||k.screenSpan/u>.68||e.screenSpan/u<.78||e.screenSpan/u>.86||
 a.some(x=>x.rearmQuality||x.segments!.confidence<.87||x.projectedElbow>30||x.image.y>-.20||x.image.y<- .71)||
 b.some(x=>x.rearmQuality||x.segments!.confidence<.95||x.image.y>-.51||x.headScreen>.23)||
 p.projectedElbow>12||p.elbow<93||p.elbow>101||m.elbow>97||e.elbow<110||e.elbow-m.elbow<20||
 e.reach-m.reach<.27||m.metric.z-e.metric.z<.25||w.metric.z-z.metric.z<.43||z.reach-w.reach<.37||
 q.projectedElbow<96||w.projectedElbow<115||y.projectedElbow<150||z.projectedElbow<149||z.elbow<112)return false;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 return a.every(x=>Math.abs(d(p,x,'rawWrist','x'))<=.035&&Math.abs(d(p,x,'rawWrist','y'))<=.075)&&
 Math.abs(d(p,e,'rawShoulder','x'))>=.12&&Math.abs(d(p,e,'rawShoulder','y'))>=.13&&
 Math.abs(d(q,w,'rawWrist','x'))>=.17&&Math.abs(d(q,z,'rawWrist','x'))>=.10;
}

/** During an extended-arm hopping crossover both shoulders drop
 * faster than either wrist moves down. Shoulder-relative lift alone
 * is not an uppercut: the wrist is not actually rising. */
export function observedDownwardExtendedCross(frames:readonly Observation[],side:Side){
 // A single delayed presentation of an otherwise genuine native PTS
 // sequence is allowed: never synthesize intermediate poses or treat a
 // duplicate source timestamp as evidence.
 const ordinary=measuredDelivery(frames,5,30,37,130,139,26);
 const total=frames[4]?.sourceAt!-frames[0]?.sourceAt!,wall=frames[4]?.at-frames[0]?.at;
 const delayed=frames.length===5&&total>=130&&total<=139&&Math.abs(wall-total)<=38&&
 frames.every((f,i)=>!f.sourceInvalid&&Number.isFinite(f.sourceAt)&&Number.isFinite(f.at)&&(!i||
  (f.sourceAt!-frames[i-1].sourceAt!>=30&&f.sourceAt!-frames[i-1].sourceAt!<=37&&
   f.at-frames[i-1].at>=12&&f.at-frames[i-1].at<=90)))&&
 frames.slice(1).filter((f,i)=>f.at-frames[i].at>67).length===1;
 if(!ordinary&&!delayed)return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[4],q=b[0],z=b[4],u=p.screenSpan,t=Math.sign(p.image.x);
 if(!t||u<.076||u>.089||Math.max(...a.map(x=>x.screenSpan))>1.12*u||
 a.some(x=>x.rearmQuality||x.segments!.confidence<.70||x.segments!.confidence>.84||x.projectedElbow<166||x.elbow<144||x.image.x*t<1.10||x.headScreen<1.65)||
 b.some(x=>x.rearmQuality||x.segments!.confidence<.96||x.elbow<140||x.image.x*t>-.21)||
 p.image.y<.42||e.image.y>-.04||e.elbow<165||z.elbow<165||z.projectedElbow<170||
 e.metric.z-p.metric.z<.48||e.metric.y>0||z.image.x*t>-1.22||z.metric.z-q.metric.z<.92)return false;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 return d(p,e,'rawShoulder','y')>=1.20&&d(q,z,'rawShoulder','y')>=1.30&&
 d(p,e,'rawWrist','y')>=.40&&d(q,z,'rawWrist','y')>=.67&&
 d(p,e,'rawShoulder','y')-d(p,e,'rawWrist','y')>=.69&&d(q,z,'rawShoulder','y')-d(q,z,'rawWrist','y')>=.40&&
 Math.abs(d(p,e,'rawShoulder','x'))<=.11&&Math.abs(d(q,z,'rawShoulder','x'))<=.08&&
 a.slice(1).every((x,i)=>d(a[i],x,'rawWrist','y')>=-.002)&&b.slice(1).every((x,i)=>d(b[i],x,'rawWrist','y')>0);
}
/** Low-cadence crossing exercise: shoulder descent creates apparent lift
 * of a long arm even though neither actual wrist rises over the interval. */
export function observedSparseDownwardCross(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,5,60,75,255,280,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[4],q=b[0],z=b[4],u=p.screenSpan,t=Math.sign(p.image.x);
 if(!t||u<.055||u>.14||a.some(x=>x.rearmQuality||x.segments!.confidence<.65||x.segments!.confidence>.90||x.projectedElbow<160||x.elbow<140||x.image.x*t<1.05)||
 b.some(x=>x.rearmQuality||x.segments!.confidence<.94)||p.image.y<.65||e.image.y>.08||e.elbow<150||z.elbow<150||
 e.metric.z-p.metric.z<.60||z.metric.z-q.metric.z<.75||q.image.x*t<.9||z.image.x*t>-.9)return false;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 return d(p,e,'rawShoulder','y')>1.25&&d(q,z,'rawShoulder','y')>1.40&&
 d(p,e,'rawWrist','y')>.30&&d(q,z,'rawWrist','y')>.50&&
 d(p,e,'rawShoulder','y')-d(p,e,'rawWrist','y')>.85&&
 d(q,z,'rawShoulder','y')-d(q,z,'rawWrist','y')>.85&&
 Math.abs(d(p,e,'rawShoulder','x'))<.25&&Math.abs(d(q,z,'rawShoulder','x'))<.18&&
 Math.min(...a.map(x=>d(p,x,'rawWrist','y')))>-.15;
}
/** Projected arm folding during crossing at sparse cadence. Unlike a
 * hook, the selected arm retracts while the extended opposite arm crosses. */
export function observedSparseCrossFold(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,5,60,75,255,280,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[4],q=b[0],z=b[4],u=p.screenSpan,t=Math.sign(p.image.x);
 if(!t||u<.055||u>.14||e.screenSpan/u<.45||e.screenSpan/u>.70||
 a.some(x=>x.rearmQuality||x.segments!.confidence<.65||x.segments!.confidence>.93||x.image.x*t<.20||x.headScreen<1.5)||
 b.some(x=>x.rearmQuality||x.segments!.confidence<.95||x.projectedElbow<160||x.elbow<130||x.image.x*t<.95)||
 p.projectedElbow<160||p.elbow<145||e.projectedElbow>30||p.reach-e.reach<.45||e.metric.z-p.metric.z<.35||z.image.x*t<2.50)return false;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 return d(p,e,'rawWrist','x')*t< -1.65&&d(p,e,'rawWrist','y')>.45&&
 d(p,e,'rawShoulder','y')>.55&&d(q,z,'rawWrist','y')>1.25&&d(q,z,'rawShoulder','y')>.80&&
 d(q,z,'rawWrist','x')*t>.48&&Math.abs(d(q,z,'rawShoulder','x'))<.14;
}
/** Native skater cross-step, low confidence folded balance arm near hip.
 * The candidate never opens and the other arm is kept low. */
export function observedFoldedSkaterLift(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,7,30,37,195,205,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[6],q=b[0],z=b[6],u=p.screenSpan;
 if(u<.055||u>.14||a.some(x=>x.rearmQuality||x.segments!.confidence<.58||x.segments!.confidence>.85||x.elbow>85||x.projectedElbow>78||x.image.y<.12)||
 b.some(x=>x.rearmQuality||x.segments!.confidence<.70||x.image.y<.48||x.projectedElbow>105)||
 p.image.y<1.0||e.image.y>.35||e.elbow>70||e.reach>p.reach||e.projectedElbow>25||e.headScreen>1.0)return false;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 return d(p,e,'rawWrist','y')<-.75&&Math.abs(d(p,e,'rawWrist','x'))<.32&&
 Math.abs(d(p,e,'rawShoulder','y'))<.22&&Math.abs(d(q,z,'rawWrist','y'))<.30&&
 d(q,z,'rawShoulder','x')>-.35&&d(q,z,'rawShoulder','x')<.35;
}
/** A low-confidence folded joint suddenly opens as the wrist drops
 * during the skater step. Positive metric depth indicates retraction. */
export function observedSkaterFoldReacquisition(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,30,37,96,105,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,[p,m,k,e]=a,q=b[0],z=b[3],u=p.screenSpan;
 if(u<.055||u>.14||!e.rearmQuality||!z.rearmQuality||a.slice(0,3).some(x=>x.rearmQuality)||b.slice(0,3).some(x=>x.rearmQuality)||a.some(x=>x.segments!.confidence<.55||x.segments!.confidence>.75||x.image.y<.20)||
 b.some(x=>x.segments!.confidence<.72||x.image.y<.60||x.projectedElbow>100)||
 [p,m,k].some(x=>x.elbow>45||x.projectedElbow>35)||e.elbow<100||e.projectedElbow<80||e.metric.z<.30||e.metric.z-k.metric.z<.30||
 e.image.y<.50||e.headScreen<1.10)return false;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 return d(p,e,'rawWrist','y')>.20&&d(k,e,'rawWrist','y')>.20&&Math.abs(d(p,e,'rawShoulder','y'))<.12&&Math.abs(d(q,z,'rawWrist','x'))<.20;
}
/** Lateral transport plus a downward wrist placement, not a hook. Both
 * shoulders travel together while the opposite wrist descends too. */
export function observedSkaterDownwardPlacement(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,6,30,37,163,172,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[5],q=b[0],z=b[5],u=p.screenSpan;
 if(u<.055||u>.15||a.slice(-3).some(x=>x.rearmQuality)||b.slice(-3).some(x=>x.rearmQuality)||a.some((x,i)=>x.rearmQuality!==b[i].rearmQuality||x.segments!.confidence<.60||x.segments!.confidence>.90||x.image.y<.45)||
 b.some(x=>x.segments!.confidence<.86||x.projectedElbow>65||x.image.y<-.10)||
 e.image.y<1.0||e.headScreen<1.7||e.elbow<115||e.metric.z-p.metric.z<.50||e.screenSpan/u>.94)return false;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 const t=Math.sign(d(p,e,'rawShoulder','x'));
 return !!t&&d(p,e,'rawShoulder','x')*t>.45&&d(q,z,'rawShoulder','x')*t>.55&&
 d(p,e,'rawWrist','y')>.60&&d(q,z,'rawWrist','y')>.90&&d(p,e,'rawShoulder','y')>.65&&d(q,z,'rawShoulder','y')>.70&&
 a.slice(1).every((x,i)=>d(a[i],x,'rawShoulder','x')*t>0)&&b.slice(1).every((x,i)=>d(b[i],x,'rawShoulder','x')*t>0);
}

/** Opposite long arm after a descending crossover. The estimated depth
 * moves backwards and both actual wrists travel down; a relative rise
 * caused by dropping shoulders cannot supply a reciprocal straight. */
export function observedCrossDownwardOpposite(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,60,75,192,210,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[3],q=b[0],z=b[3],u=p.screenSpan,t=Math.sign(e.image.x);
 if(!t||u<.055||u>.14||a.some(x=>x.rearmQuality||x.segments!.confidence<.94)||
 b.some(x=>x.rearmQuality||x.segments!.confidence<.65||x.segments!.confidence>.90||x.elbow<145||x.projectedElbow<160||x.image.x*t>-.9)||
 p.projectedElbow>35||e.projectedElbow<165||e.elbow<155||e.metric.z-p.metric.z<.90||e.metric.z<.05||z.metric.z-q.metric.z<.65)return false;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 return d(p,e,'rawWrist','x')*t>.9&&d(p,e,'rawWrist','y')>.9&&
 d(q,z,'rawWrist','y')>.60&&d(p,e,'rawShoulder','y')>1.5&&d(q,z,'rawShoulder','y')>1.4&&
 a.slice(1).every((x,i)=>d(a[i],x,'rawWrist','y')>0)&&b.slice(1).every((x,i)=>d(b[i],x,'rawWrist','y')>0);
}

/** During a balance reach, projected elbows already remain extended.
 * A nearly stationary raw wrist plus moving shoulder and unstable metric
 * elbow/depth cannot constitute a freshly chambered straight. This rule
 * requires the opposite arm to visibly stay long, outward and behind
 * the shoulder plane; do not infer an absent arm from interpolation. */
export function observedBalanceStraightProjection(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,6,30,37,162,174,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[5],q=b[0],z=b[5],u=p.screenSpan,t=Math.sign(p.image.x);
 if(!t||u<.045||u>.16||
 a.some(x=>x.rearmQuality||x.segments!.confidence<.80||x.projectedElbow<150||x.image.x*t<.38||x.image.y<.42||x.headScreen<1.0)||
 b.some(x=>x.rearmQuality||x.segments!.confidence<.96||x.projectedElbow<165||x.elbow<150||x.image.x*t> -1.25||x.image.y<.45||x.metric.z<.20||x.headScreen<2.35)||
 p.elbow>123||e.elbow-p.elbow<25||e.projectedElbow<150||e.reach-p.reach<.10||
 Math.max(...a.map(x=>x.screenSpan))-Math.min(...a.map(x=>x.screenSpan))>.16*u)return false;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 const sy=d(p,e,'rawShoulder','y'),oy=d(q,z,'rawShoulder','y');
 return Math.abs(sy)>.26&&Math.abs(oy)>.26&&sy*oy>0&&
 a.every(x=>Math.hypot(d(p,x,'rawWrist','x'),d(p,x,'rawWrist','y'))<.32)&&
 Math.abs(d(p,e,'rawWrist','y'))<Math.abs(sy)*.75&&
 Math.abs(d(p,e,'rawWrist','x'))<.16&&Math.abs(d(q,z,'rawWrist','x'))<.20&&
 Math.abs(d(q,z,'rawShoulder','y')-sy)<.23;
}

/** A close frontal pulse from a lower folded guard. In a foreshortened
 * straight the projected elbow may remain folded while the metric
 * elbow and reach open, but only a measured independent raw wrist
 * advance and stable other glove can support it. Both wrists must
 * remain inside the observed image. Never use an extrapolated wrist. */
export function observedCloseLowGuardPulse(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,3,60,75,125,142,35))return undefined;
 const pair=measuredPair(frames,side);if(!pair)return undefined;
 const {a,b}=pair,[p,m,e]=a,[q,,z]=b,u=p.screenSpan;
 const inImage=(x:Arm)=>x.rawWrist!.x>.025&&x.rawWrist!.x<.975&&x.rawWrist!.y>.025&&x.rawWrist!.y<.975;
 if(u<.18||u>.35||[...a,...b].some(x=>!inImage(x)||x.segments!.confidence<.96)||
 a.some(x=>x.projectedElbow>45)||b.some(x=>x.projectedElbow>42||x.image.y<.02||x.image.y>.65)||
 p.elbow>95||m.elbow>97||e.elbow<94||e.elbow-p.elbow<20||e.elbow-m.elbow<15||e.projectedElbow>28||
 p.image.y<.15||e.image.y>.04||p.headScreen<.70||e.headScreen>.75||p.headScreen-e.headScreen<.27||
 e.reach-p.reach<.10||e.metric.z-p.metric.z>-.13||e.metric.z>-.88||e.screenSpan/u<.82||e.screenSpan/u>1.12||
 (e.screenSpan/u<.84&&(e.elbow<104||e.elbow-p.elbow<30||e.metric.z-p.metric.z>-.23||e.reach-p.reach<.20)))return undefined;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 const raw=d(p,e,'rawWrist','y'),sh=d(p,e,'rawShoulder','y');
 return raw<-.45&&raw-sh<-.32&&d(p,m,'rawWrist','y')<-.16&&d(m,e,'rawWrist','y')<-.12&&
 Math.abs(d(p,e,'rawWrist','x'))<.20&&Math.abs(d(p,e,'rawShoulder','x'))<.18&&Math.abs(sh)<.28&&
 b.every(x=>Math.hypot(d(q,x,'rawWrist','x'),d(q,x,'rawWrist','y'))<.16)&&
 Math.abs(d(q,z,'rawShoulder','y'))<.10&&
 Math.hypot(e.rawWrist!.x-z.rawWrist!.x,e.rawWrist!.y-z.rawWrist!.y)>.50*u?
 {rest:p,score:Math.hypot(e.image.x-p.image.x,e.image.y-p.image.y)+.32}:undefined;
}

/** First close-guard launch after tracking warmup. Four actual 15Hz
 * observations preserve the initial low folded glove, then the same
 * observed three-frame pulse used by ordinary close guard. This may
 * clear initial return-required only when the other arm stays visible. */
export function observedCloseInitialLowGuardLaunch(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,60,75,185,215,35))return undefined;
 const pair=measuredPair(frames,side);if(!pair)return undefined;
 const {a,b}=pair,p=a[0],m=a[1],e=a[3],q=b[0],z=b[3],u=p.screenSpan;
 const proof=observedCloseLowGuardPulse(frames.slice(-3),side);if(!proof)return undefined;
 if(u<.235||u>.315||[...a,...b].some(v=>!v.rearmQuality||v.segments!.confidence<.98||v.rawWrist!.x<=.025||v.rawWrist!.x>=.975||v.rawWrist!.y<=.025||v.rawWrist!.y>=.975))return undefined;
 if(p.projectedElbow>35||p.elbow>82||p.image.y<.40||p.image.y>.58||p.headScreen<1.0||m.image.y>p.image.y-.10||e.projectedElbow>24||e.elbow<106||e.elbow-p.elbow<35||e.reach-m.reach<.25||e.metric.z-m.metric.z>-.31||e.metric.z>-.99)return undefined;
 const dx=(e.rawWrist!.x-p.rawWrist!.x)/u,dy=(e.rawWrist!.y-p.rawWrist!.y)/u,sh=(e.rawShoulder!.y-p.rawShoulder!.y)/u;
 if(Math.abs(dx)>.22||dy>-.76||dy-sh>-.51||Math.abs((e.rawShoulder!.x-p.rawShoulder!.x)/u)>.19||Math.abs(sh)>.32)return undefined;
 if(b.some(v=>v.projectedElbow>30||v.image.y<.12||v.image.y>.42)||Math.hypot(z.rawWrist!.x-q.rawWrist!.x,z.rawWrist!.y-q.rawWrist!.y)>.24*u)return undefined;
 return proof;
}

/** After a proven opposite-hand straight, a folded glove near the
 * image border moves downward, not toward the target. Its estimated
 * depth and reach both retreat; do not admit a false reciprocal punch. */
export function observedCloseBorderGuardRetreat(frames:readonly Observation[],side:Side,oppositeSource:number|undefined){
 if(!Number.isFinite(oppositeSource)||frames[0]?.sourceAt!==oppositeSource||!measuredDelivery(frames,3,60,75,125,142,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,[p,,e]=a,[q,v,z]=b,u=p.screenSpan;
 if(u<.17||u>.36||[...a,...b].some(x=>x.rearmQuality||x.segments!.confidence<.95)||
 a.some(x=>x.projectedElbow>25||x.image.y<.24||Math.min(x.rawWrist!.x,1-x.rawWrist!.x)>.055)||
 p.elbow<100||e.elbow>100||e.reach-p.reach>-.10||e.metric.z-p.metric.z<.10||
 q.image.y>-.15||z.image.y<.15||q.elbow-z.elbow<25||z.metric.z-q.metric.z<.10||
 q.headScreen>.85||z.headScreen-q.headScreen<.10)return false;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 const compactRetreat=p.elbow-e.elbow>=8&&a.every(x=>x.projectedElbow<=10&&x.segments!.confidence>=.98)&&
   p.screenSpan>=.21&&p.screenSpan<=.25&&e.screenSpan>=1.04*u&&e.screenSpan<=1.12*u&&
   e.metric.z-p.metric.z>=.115&&q.elbow-z.elbow>=29&&z.metric.z-q.metric.z>=.14&&
   Math.abs(d(p,e,'rawWrist','x'))<.105&&d(q,z,'rawWrist','y')>.51;
 return (p.elbow-e.elbow>=12&&Math.abs(d(p,e,'rawWrist','x'))<.08||compactRetreat)&&d(p,e,'rawWrist','y')>.16&&
 d(p,e,'rawWrist','y')-d(p,e,'rawShoulder','y')>.12&&
 d(q,z,'rawWrist','y')>.46&&d(q,v,'rawWrist','y')>.17&&d(v,z,'rawWrist','y')>.22;
}

/** A close, foreshortened forward straight can resemble an uppercut
 * in the screen projection. Classify an already accepted peak only:
 * a compact folded elbow opens with forward depth/reach, the actual
 * wrist moves independently toward the line, then the elbow folds
 * during measured return. The other glove stays close to its guard.
 * This is not an admission rule and cannot create a new strike. */
export function observedCloseStraightFinishSubtype(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,60,75,192,210,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,[p,m,k,e]=a,[q,,,z]=b,u=p.screenSpan;
 const inImage=(x:Arm)=>x.rawWrist!.x>.02&&x.rawWrist!.x<.985&&x.rawWrist!.y>.02&&x.rawWrist!.y<.985;
 if(u<.18||u>.36||[...a,...b].some(x=>!inImage(x)||x.segments!.confidence<.97)||
 a.some(x=>x.projectedElbow>30)||b.some(x=>x.projectedElbow>25||x.image.y<.12||x.image.y>.62)||
 p.elbow>85||m.elbow>90||k.elbow<94||k.elbow-p.elbow<20||k.elbow-m.elbow<12||
 p.image.y<.095||k.image.y>-.08||k.metric.z>-.88||k.metric.z-p.metric.z>-.13||k.reach-p.reach<.095||
 k.headScreen>.82||p.headScreen-k.headScreen<.15||e.elbow>k.elbow-5||e.image.y<k.image.y||
 k.screenSpan/u<.83||k.screenSpan/u>1.12)return false;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 const raw=d(p,k,'rawWrist','y'),sh=d(p,k,'rawShoulder','y');
 return raw<-.22&&raw-sh<-.18&&d(p,m,'rawWrist','y')<-.16&&d(m,k,'rawWrist','y')<.025&&
 d(k,e,'rawWrist','y')>.035&&Math.abs(d(p,k,'rawWrist','x'))<.15&&Math.abs(d(p,k,'rawShoulder','x'))<.18&&Math.abs(sh)<.18&&
 b.slice(0,3).every(x=>Math.hypot(d(q,x,'rawWrist','x'),d(q,x,'rawWrist','y'))<.13)&&
 Math.abs(d(q,z,'rawShoulder','y'))<.12;
}

/** During vertical camera transport, a compact frontal straight may
 * be present before the shoulder-relative trajectory separates. A true
 * four-observation window must show common shoulder transport and a
 * distinct final raw wrist excursion inward, with forward metric
 * reach, while the opposite glove mostly rides its shoulder. */
export function observedMovingCameraCompactStraight(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,38,46,120,132,32))return undefined;
 const pair=measuredPair(frames,side);if(!pair)return undefined;
 const {a,b}=pair,[p,m,k,e]=a,[q,,w,z]=b,u=p.screenSpan,t=Math.sign(q.rawShoulder!.x-p.rawShoulder!.x);
 const inside=(x:Arm)=>x.rawWrist!.x>.04&&x.rawWrist!.x<.96&&x.rawWrist!.y>.04&&x.rawWrist!.y<.96;
 if(!t||u<.075||u>.16||[...a,...b].some(x=>!x.rearmQuality||!inside(x)||x.segments!.confidence<.97)||
 a.some(x=>x.projectedElbow>38||x.elbow<90||x.elbow>120||x.metric.z>-.86)||
 b.some(x=>x.projectedElbow>25||x.elbow<90||x.elbow>120)||p.image.x*t>-.23||Math.abs(e.image.x)>.11||
 p.image.y<0||p.image.y>.15||e.image.y>-.26||e.headScreen>.80||p.headScreen-e.headScreen<.25||
 e.reach-p.reach<.15||e.metric.z-p.metric.z>-.17||e.screenSpan/u<.90||e.screenSpan/u>1.12||
 m.projectedElbow<23||k.projectedElbow<23)return undefined;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 const sh=d(p,e,'rawShoulder','y'),os=d(q,z,'rawShoulder','y');
 return sh>1.0&&os>1.0&&Math.abs(sh-os)<.14&&
 d(k,e,'rawWrist','x')*t>.23&&Math.abs(d(k,e,'rawShoulder','x'))<.055&&
 Math.abs(d(w,z,'rawWrist','x'))<.065&&Math.abs(d(w,z,'rawShoulder','x'))<.065&&
 d(p,e,'rawWrist','x')*t>.29&&d(p,e,'rawWrist','y')-sh<-.29&&
 Math.abs(d(q,z,'rawWrist','x'))<.12&&
 (d(p,e,'rawWrist','x')-d(p,e,'rawShoulder','x'))*t>.20&&
 Math.abs(d(q,z,'rawWrist','y')-os)<.25?
 {rest:p,score:Math.hypot(e.image.x-p.image.x,e.image.y-p.image.y)+.32}:undefined;
}

/** A previously accepted close straight with a foreshortened peak
 * can return to a lower folded guard while the torso keeps moving.
 * Release only that already accepted single-hand reservation,
 * after four genuine visible return observations and after cooldown;
 * never emit a new attack from this proof. */
export function observedCloseShallowGuardReturn(peak:Arm,frames:readonly Observation[],side:Side,acceptedSource:number|undefined){
 if(!Number.isFinite(acceptedSource)||!measuredDelivery(frames,4,60,75,192,210,35)||
 frames[0].sourceAt!-acceptedSource!<60||frames[0].sourceAt!-acceptedSource!>75||!measuredArmGeometry(peak))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[3],u=peak.screenSpan;
 const inside=(x:Arm)=>x.rawWrist!.x>.025&&x.rawWrist!.x<.975&&x.rawWrist!.y>.025&&x.rawWrist!.y<.975;
 if(u<.18||u>.35||peak.elbow<94||peak.elbow>112||peak.projectedElbow>20||peak.headScreen<.30||peak.headScreen>.85||
 peak.image.y>-.065||peak.metric.z>-.88||!inside(peak)||[...a,...b].some(x=>!inside(x)||x.segments!.confidence<.97)||
 a.some(x=>x.elbow>94||x.projectedElbow>45||x.image.y<.40||x.headScreen<.90||x.metric.z-peak.metric.z<.11)||
 b.some(x=>x.projectedElbow>25||x.image.y<.10||x.image.y>.58)||
 e.elbow>peak.elbow-17||e.reach>peak.reach-.075||e.metric.z-peak.metric.z<.17||
 e.screenSpan/u>1.23||p.screenSpan/u<.90)return false;
 const ry=(x:Arm)=>((x.rawWrist!.y-x.rawShoulder!.y)-(peak.rawWrist!.y-peak.rawShoulder!.y))/u;
 return a.every(x=>ry(x)>.50&&(x.rawWrist!.y-peak.rawWrist!.y)/u>.55)&&ry(e)>.62;
}

/** A low-confidence long arm collapses in projected scale during
 * repeated crossing exercise, while the opposite long arm stays open.
 * The final folded candidate has not delivered a hook. */
export function observedCollapsingCrossHook(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,8,30,37,229,239,28))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[7],q=b[0],z=b[7],u=p.screenSpan,t=Math.sign(p.image.x);
 if(!t||u<.068||u>.078||e.screenSpan/u<.57||e.screenSpan/u>.67||
 a.some(x=>x.rearmQuality||x.segments!.confidence<.65||x.segments!.confidence>.89||x.image.x*t<.10||x.headScreen<2.0)||
 b.some(x=>x.rearmQuality||x.segments!.confidence<.96||x.projectedElbow<162||x.elbow<135||x.image.x*t<1.55)||
 p.projectedElbow<163||p.elbow<145||a[5].projectedElbow>15||a[6].projectedElbow<150||e.projectedElbow>35||e.elbow>122||
 p.reach-e.reach<.61||e.metric.z-p.metric.z<.40||e.image.y<.65||e.headScreen<2.4||
 z.image.x*t<3.0||z.metric.z> -1.20||z.reach<1.30)return false;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 return d(p,e,'rawWrist','x')*t< -2.05&&d(p,e,'rawWrist','y')>.87&&
 d(p,e,'rawShoulder','y')>.92&&d(q,z,'rawWrist','y')>1.60&&d(q,z,'rawShoulder','y')>1.10&&
 d(q,z,'rawWrist','x')*t>.29&&Math.abs(d(q,z,'rawShoulder','x'))<.10;
}
/** Sparse observations of an already extended pair crossing in front
 * of the torso: a projected fold alone is not a chambered straight. */
export function observedSparseExtendedCross(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,96,105,295,305,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,[p,m,k,e]=a,q=b[0],z=b[3],u=p.screenSpan,t=Math.sign(e.image.x);
 if(!t||u<.075||u>.086||e.screenSpan/u<.71||e.screenSpan/u>.81||
 a.some(x=>x.rearmQuality||x.segments!.confidence<.95||x.elbow<135||x.image.y<-.4||x.image.y>.26||x.headScreen<1.40)||
 b.some(x=>x.rearmQuality||x.segments!.confidence<.65||x.segments!.confidence>.74||x.projectedElbow<164||x.elbow<128||x.image.x*t<1.16||x.headScreen<2.10)||
 p.image.x*t> -1.15||e.image.x*t<2.27||p.projectedElbow<156||m.projectedElbow>20||k.projectedElbow<115||e.projectedElbow<166||
 p.elbow<155||e.elbow<149||e.reach>p.reach-.20||z.reach>q.reach-.24||
 m.metric.z> -1.08||k.metric.z> -1.31||e.metric.z> -1.27)return false;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 return d(p,e,'rawWrist','x')*t>=2.95&&d(p,e,'rawWrist','y')<=-1.15&&
 Math.abs(d(p,e,'rawShoulder','x'))<.065&&d(p,e,'rawShoulder','y')< -1.48&&
 d(q,z,'rawShoulder','y')< -1.42&&d(q,z,'rawWrist','x')*t<-.43&&d(q,z,'rawWrist','y')<-.68;
}
/** The same independent guarded opening may be observed before any
 * shoulder-scale collapse. Require a real forward metric excursion in
 * addition to the projected opening and independently moving wrist. */
export function observedNativeForwardGuardOpening(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,5,38,46,160,172,28))return undefined;
 const pair=measuredPair(frames,side);if(!pair)return undefined;
 const {a,b}=pair,p=a[0],e=a[4],q=b[0],z=b[4],u=p.screenSpan,t=Math.sign(e.image.x);
 if(!t||u<.096||u>.109||e.screenSpan/u<.96||e.screenSpan/u>1.05||
 a.some(x=>x.rearmQuality||x.segments!.confidence<.96||x.image.x*t<.20||x.metric.y>.015||x.metric.z>-.86)||
 b.some(x=>x.rearmQuality||x.segments!.confidence<.96||x.projectedElbow>12||x.elbow<80||x.elbow>110||x.image.y>-.19)||
 a.slice(0,4).some(x=>x.projectedElbow>14)||p.elbow<81||p.elbow>91||e.elbow<120||e.elbow>129||e.projectedElbow<106||e.projectedElbow>119||
 p.headScreen<.68||p.headScreen>.79||a[2].headScreen>.52||a[3].headScreen>.34||e.headScreen>.25||
 e.image.y>-.44||e.reach-p.reach<.10||e.metric.z-p.metric.z>-.07)return undefined;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 return d(p,e,'rawWrist','y')<=-.56&&d(p,e,'rawWrist','x')*t>=.23&&
 Math.abs(d(p,e,'rawShoulder','x'))<=.065&&d(p,e,'rawShoulder','y')>=-.31&&d(p,e,'rawShoulder','y')<=-.22&&
 d(p,e,'rawWrist','y')-d(p,e,'rawShoulder','y')<=-.29&&
 a.slice(1).every((x,i)=>d(a[i],x,'rawWrist','y')<-.065)&&
 b.every(x=>Math.abs(d(q,x,'rawWrist','x'))<=.05&&Math.abs(d(q,x,'rawWrist','y'))<=.065)&&
 Math.abs(d(q,z,'rawShoulder','y'))<=.035?{rest:p,score:Math.hypot(e.image.x-p.image.x,e.image.y-p.image.y)+.32}:undefined;
}
/** A high-confidence frontal guarded opening after an actual independent
 * wrist advance. Evaluate the same 160–175ms physical interval with
 * either three or five measured source observations; no interpolated
 * frames, no screen-size-specific ceiling. */
export function observedCadenceGuardOpening(frames:readonly Observation[],side:Side){
 const n=frames.length;
 if(n!==3&&n!==5||!measuredDelivery(frames,n,n===3?78:38,n===3?90:46,160,175,35))return undefined;
 const pair=measuredPair(frames,side);if(!pair)return undefined;
 const {a,b}=pair,p=a[0],e=a[n-1],q=b[0],z=b[n-1],u=p.screenSpan,t=Math.sign(e.image.x);
 if(!t||u<.055||u>.18||e.screenSpan/u<.89||e.screenSpan/u>1.06||
 a.some(x=>x.rearmQuality||x.segments!.confidence<.96||x.image.x*t<.18||x.metric.y>.015||x.metric.z>-.85)||
 b.some(x=>x.rearmQuality||x.segments!.confidence<.96||x.projectedElbow>15||x.elbow<78||x.elbow>111||x.image.y>-.18)||
 a.slice(0,-1).some(x=>x.projectedElbow>17)||p.elbow<84||p.elbow>98||e.elbow<116||e.elbow-p.elbow<23||e.projectedElbow<100||
 p.headScreen<.62||p.headScreen>.84||e.headScreen>.31||e.image.y>-.40||e.reach-p.reach<.085||e.metric.z-p.metric.z>-.07)return undefined;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 return d(p,e,'rawWrist','y')<-.48&&d(p,e,'rawWrist','x')*t>.18&&
 Math.abs(d(p,e,'rawShoulder','x'))<.13&&d(p,e,'rawShoulder','y')>-.32&&d(p,e,'rawShoulder','y')<-.10&&
 d(p,e,'rawWrist','y')-d(p,e,'rawShoulder','y')<-.25&&
 a.slice(1).every((x,i)=>d(a[i],x,'rawWrist','y')<-.045)&&
 b.every(x=>Math.abs(d(q,x,'rawWrist','x'))<.05&&Math.abs(d(q,x,'rawWrist','y'))<.065)&&
 Math.abs(d(q,z,'rawShoulder','y'))<.09?{rest:p,score:Math.hypot(e.image.x-p.image.x,e.image.y-p.image.y)+.32}:undefined;
}

/** A sparsely sampled closer guarded opening. Three actual observations
 * corroborate a forward excursion and stable opposite wrist. */
export function observedVerySparseForwardGuardOpening(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,3,120,130,245,255,30))return undefined;
 const pair=measuredPair(frames,side);if(!pair)return undefined;
 const {a,b}=pair,[p,m,e]=a,[q,,z]=b,u=p.screenSpan,t=Math.sign(e.image.x);
 if(!t||u<.098||u>.112||m.screenSpan/u<.93||m.screenSpan/u>1.02||e.screenSpan/u<.79||e.screenSpan/u>.87||
 a.some(x=>x.rearmQuality||x.segments!.confidence<.96||x.image.x*t<.24||x.metric.y>.015||x.metric.z>-.83)||
 b.some(x=>x.rearmQuality||x.segments!.confidence<.95||x.projectedElbow>20||x.elbow<84||x.elbow>112||x.image.y>-.22)||
 p.elbow<79||p.elbow>88||p.projectedElbow>15||m.projectedElbow>10||m.elbow<102||m.elbow>114||
 e.projectedElbow<155||e.elbow<116||e.elbow>129||p.headScreen<.61||p.headScreen>.72||m.headScreen>.37||e.headScreen>.34||
 e.image.y>-.71||m.metric.z-p.metric.z>-.14||e.metric.z-p.metric.z>-.08||e.reach-p.reach<.13)return undefined;
 const d=(x:Arm,y:Arm,part:'rawWrist'|'rawShoulder',key:'x'|'y')=>(y[part]![key]-x[part]![key])/u;
 return d(p,m,'rawWrist','x')*t>=.12&&d(p,e,'rawWrist','x')*t>=.18&&d(p,m,'rawWrist','y')<=-.32&&d(p,e,'rawWrist','y')<=-.56&&
 d(m,e,'rawWrist','y')<=-.23&&Math.abs(d(p,e,'rawShoulder','x'))<=.11&&d(p,m,'rawShoulder','y')<-.14&&Math.abs(d(p,e,'rawShoulder','y'))<=.115&&
 d(p,e,'rawWrist','y')-d(p,e,'rawShoulder','y')<=-.45&&
 b.every(x=>Math.abs(d(q,x,'rawWrist','x'))<=.035&&Math.abs(d(q,x,'rawWrist','y'))<=.025)&&
 d(q,z,'rawShoulder','y')>=.035&&d(q,z,'rawShoulder','y')<=.09?{rest:p,score:Math.hypot(e.image.x-p.image.x,e.image.y-p.image.y)+.32}:undefined;
}

/** A straight from an already high compact guard. The terminal
 * projected forearm opens while the wrist approaches the head's screen
 * position; the opposite guard remains compact. A low rising chamber
 * is absent. This only resolves a disagreement with an already eligible
 * metric punch, not a new hit or a general uppercut veto. */
export function observedCompactGuardStraightSubtype(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,6,38,46,200,213,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[5],u=Math.min(...a.map(x=>x.screenSpan)),dir=Math.sign(e.image.x);
 if(!dir||u<.060||u>.073||Math.max(...a.map(x=>x.screenSpan))>1.12*u||
  [...a,...b].some(x=>x.rearmQuality||x.segments!.confidence<.95)||
  a.some(x=>x.image.x*dir<.18||x.metric.y>.04||x.metric.z>-.92||x.image.y>.01)||
  a.slice(0,-1).some(x=>x.elbow<87||x.elbow>112||x.projectedElbow>16)||
  b.some(x=>x.elbow<85||x.elbow>112||x.projectedElbow>15||x.image.y>-.24||x.image.y<-.46)||
  p.headScreen<.80||p.headScreen>.97||e.headScreen>.29||e.headScreen<.12||
  e.elbow<117||e.elbow>131||e.elbow-p.elbow<25||e.projectedElbow<115||
  e.projectedElbow-a[4].projectedElbow<100||e.metric.y>-.25||e.metric.y<-.35||
  p.image.y<-.22||e.image.y>-.55||e.image.y<-.76)return false;
 const d=(x:Arm,y:Arm,key:'x'|'y')=>((y.rawWrist![key]-y.rawShoulder![key])-(x.rawWrist![key]-x.rawShoulder![key]))/u;
 return d(p,e,'y')<=-.47&&d(p,e,'y')>=-.62&&Math.abs(d(p,e,'x'))<=.20&&
  Math.abs(d(b[0],b[5],'y'))<=.10&&Math.abs(d(b[0],b[5],'x'))<=.12&&
  (e.rawWrist!.y-p.rawWrist!.y)/u<=-.75&&Math.abs(e.rawShoulder!.y-p.rawShoulder!.y)/u<=.36&&
  e.image.y-p.image.y<=-.43&&a[4].headScreen-e.headScreen>=.08;
}
/** A wider framing phase of the already eligible 12Hz uppercut. Three
 * current measured observations actually cover low preparation, then
 * an independent wrist lift and elbow reopening near the head. The
 * other arm moves much less; no replay of an old candidate. */
/** First rising strike at a measured mixed-cadence low-angle delivery.
 * Both arms are actually visible, only one wrist rises independently,
 * and a missed observation is never filled by synthetic geometry. */
export function observedLowAngleFirstRisingArm(frames:readonly Observation[],side:Side):boolean{
 if(!measuredDelivery(frames,3,38,88,115,140,35))return false;
 if(frames.slice(1).filter((v,i)=>v.sourceAt!-frames[i].sourceAt!>65).length!==1)return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,[p,,e]=a,[q,,z]=b,u=p.screenSpan,all=[...a,...b];
 if(u<.085||u>.115||
   !all.every(v=>v.screenSpan>=.86*u&&v.screenSpan<=1.10*u&&v.rawWrist!.x>.03&&v.rawWrist!.x<.97&&v.rawWrist!.y>.03&&v.rawWrist!.y<.97)||
   !a.every(v=>v.segments!.confidence>=.92)||!b.every(v=>v.segments!.confidence>=.96&&v.projectedElbow<=12)||
   p.projectedElbow>35||e.projectedElbow<110||p.elbow>105||e.elbow<130||e.elbow-p.elbow<30||
   p.image.y<-.60||e.image.y> -1.30||e.reach-p.reach<.38||e.metric.z>-.90||e.metric.z>p.metric.z-.04)return false;
 const rise=p.rawWrist!.y-e.rawWrist!.y,sy=Math.abs(e.rawShoulder!.y-p.rawShoulder!.y);
 return rise>=u&&rise-sy>=.90*u&&Math.abs(e.rawShoulder!.x-p.rawShoulder!.x)<=.16*u&&sy<=.22*u&&
  Math.abs(e.rawWrist!.x-p.rawWrist!.x)<=.60*u&&Math.abs(z.rawWrist!.x-q.rawWrist!.x)<=.11*u&&
  Math.abs(z.rawWrist!.y-q.rawWrist!.y)<=.42*u&&z.metric.z<=-1.05;
}
export function observedWidePhaseUppercutReturn(frames:readonly Observation[],side:Side):boolean{
 if(!measuredDelivery(frames,3,78,90,160,175,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,[p,k,e]=a,[q,w,z]=b,u=e.screenSpan,dir=Math.sign(e.image.x);
 if(!dir||!Number.isFinite(e.headScreen)||!Number.isFinite(z.headScreen)||u<.065||u>.078||
   p.screenSpan<1.14*u||p.screenSpan>1.27*u||k.screenSpan<1.04*u||k.screenSpan>1.12*u||
   [...a,...b].some(x=>x.rearmQuality||x.segments!.confidence<.95)||
   p.image.x*dir>-.15||Math.abs(k.image.x)>.065||e.image.x*dir<.065||e.image.x*dir>.13||
   p.image.y<.46||p.image.y>.83||k.image.y<.60||k.image.y>.92||e.image.y>-.78||e.image.y<-1.02||
   e.metric.y>-.35||e.metric.y<-.51||k.metric.y<.35||k.metric.y>.55||k.metric.y-e.metric.y<.82||
   k.metric.z-e.metric.z<.21||e.metric.z>-1.08||k.elbow<89||k.elbow>98||e.elbow-k.elbow<17||
   k.projectedElbow>15||e.projectedElbow-k.projectedElbow<11||e.headScreen>.39||k.headScreen<1.53||
   q.image.y<.01||q.image.y>.14||w.image.y>0||w.image.y<-.24||z.image.y>-.39||z.image.y<-.69||
   z.headScreen<.40||z.headScreen>.62||z.metric.y>-.09||z.metric.y<-.29||z.elbow-w.elbow>21)return false;
 const d=(x:Arm,y:Arm,key:'x'|'y')=>((y.rawWrist![key]-y.rawShoulder![key])-(x.rawWrist![key]-x.rawShoulder![key]))/u;
 return d(p,k,'y')>=-.22&&d(p,k,'y')<=.18&&d(k,e,'y')<=-1.48&&
   d(w,z,'y')>=-.47&&d(w,z,'y')<=-.36&&d(k,e,'y')-d(w,z,'y')<=-1.08&&
   Math.abs(d(k,e,'x'))<=.20&&Math.abs(d(w,z,'x'))<=.10&&
   (e.rawWrist!.y-k.rawWrist!.y)/u<=-1.58&&Math.abs(e.rawShoulder!.y-k.rawShoulder!.y)/u<=.24;
}
/** Sparse frontal straight measured after a guarded start: the selected
 * forearm visibly opens, actual wrist advances relative to its own
 * moving shoulder, and the opposite glove remains a folded guard. The
 * return exception applies only to the already classified punch. */
export function observedSparseRearStraightReturn(frames:readonly Observation[],side:Side):boolean{
 if(!measuredDelivery(frames,4,78,90,240,260,25))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,[p,m,k,e]=a,[q,,w,z]=b,u=e.screenSpan,dir=Math.sign(e.image.x);
 if(!dir||u<.076||u>.081||p.screenSpan<1.15*u||p.screenSpan>1.21*u||
   m.screenSpan<1.18*u||m.screenSpan>1.24*u||k.screenSpan<1.08*u||k.screenSpan>1.13*u||
   a.some(x=>x.rearmQuality||x.segments!.confidence<.97)||b.some(x=>x.rearmQuality||x.segments!.confidence<.95)||
   p.image.x*dir>-.09||m.image.x*dir>-.13||k.image.x*dir<.02||e.image.x*dir<.12||e.image.x*dir>.19||
   p.image.y<-.16||p.image.y>-.08||m.image.y<-.15||m.image.y>-.07||e.image.y<-.47||e.image.y>-.39||
   p.elbow<86||p.elbow>92||m.elbow<87||m.elbow>93||k.elbow-m.elbow<7||e.elbow-k.elbow<14||
   p.projectedElbow>14||m.projectedElbow>17||k.projectedElbow>20||e.projectedElbow<36||e.projectedElbow>46||
   e.metric.z>-1.06||m.metric.z-e.metric.z<.19||e.reach-m.reach<.23||
   q.image.y>-.30||q.image.y<-.36||z.image.y>-.46||z.image.y<-.54||
   b.some(x=>x.projectedElbow>16)||z.elbow-w.elbow>9||
   !Number.isFinite(e.headScreen)||!Number.isFinite(z.headScreen)||e.headScreen<.43||e.headScreen>.55||z.headScreen<.49||z.headScreen>.58)return false;
 const d=(x:Arm,y:Arm,key:'x'|'y')=>((y.rawWrist![key]-y.rawShoulder![key])-(x.rawWrist![key]-x.rawShoulder![key]))/u;
 return d(p,e,'y')<=-.26&&d(p,e,'y')>=-.34&&d(q,z,'y')>=-.14&&d(q,z,'y')<=-.07&&
   d(p,e,'y')-d(q,z,'y')<=-.15&&d(p,e,'x')*dir>.26&&d(p,e,'x')*dir<.33&&
   (e.rawWrist!.y-p.rawWrist!.y)/u<=-.63&&Math.abs(e.rawShoulder!.y-p.rawShoulder!.y)/u<.43;
}
/** After an actual accepted opposite straight, both arms share a
 * shoulder-span collapse/rebound while the candidate hand stays pinned
 * in the folded guard. Suppress only this measured false second punch. */
export function observedOppositeGuardScaleRebound(frames:readonly Observation[],side:Side,lastSource:number|undefined):boolean{
 if(!Number.isFinite(lastSource)||frames[0]?.sourceAt!==lastSource||!measuredDelivery(frames,8,38,46,280,305,35))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,[p,,m,,,k,v,e]=a,[q,,r,,,w,y,z]=b,u=Math.min(...a.map(x=>x.screenSpan));
 if(u<.048||u>.053||p.screenSpan<1.24*u||p.screenSpan>1.31*u||e.screenSpan<1.20*u||e.screenSpan>1.28*u||
   k.screenSpan>1.07*u||v.screenSpan<1.18*u||a.some(x=>x.rearmQuality||x.segments!.confidence<.87||x.projectedElbow>30||x.image.y>-.55||x.image.y<-1.08)||
   b.some(x=>x.rearmQuality||x.segments!.confidence<.96||x.image.y>-.57)||
   p.elbow<100||p.elbow>108||m.elbow>88||k.elbow>86||e.elbow-k.elbow<28||
   e.projectedElbow>23||e.metric.z>-1.10||e.reach-k.reach<.44||z.reach-w.reach<.18||
   k.metric.z-e.metric.z<.46||w.metric.z-z.metric.z<.28||
   Math.abs((k.metric.z-e.metric.z)-(w.metric.z-z.metric.z))>.24||
   Math.abs(e.image.x)>.04||!Number.isFinite(e.headScreen)||e.headScreen>.58||
   q.elbow<115||r.elbow>83||w.projectedElbow<80||y.projectedElbow<125||z.elbow<110)return false;
 const d=(x:Arm,y:Arm,key:'x'|'y')=>((y.rawWrist![key]-y.rawShoulder![key])-(x.rawWrist![key]-x.rawShoulder![key]))/u;
 return a.every(x=>Math.abs(d(p,x,'x'))<.18&&Math.abs(d(p,x,'y'))<.31)&&
    Math.abs(d(k,e,'x'))<.2&&Math.abs(d(k,e,'y'))<.10&&
    Math.abs(d(w,z,'x'))<.13&&d(w,z,'y')>.27;
}
/** An already eligible sparse uppercut can begin directly from a high
 * guard after camera warmup/reacquisition. Four true 12Hz observations
 * show measured preparation (lowered hand), then independently rising
 * wrist and elbow reopening. The other wrist stays near guard and rises
 * far less. This does not infer a missing strike, nor enable any other kind. */
export function observedSparseUppercutReturn(frames:readonly Observation[],side:Side):boolean{
 if(!measuredDelivery(frames,4,78,90,240,260,30))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,[p,m,k,e]=a,[q,v,w,z]=b,u=e.screenSpan,dir=Math.sign(e.image.x);
 if(!dir||!Number.isFinite(e.headScreen)||!Number.isFinite(z.headScreen)||u<.082||u>.087||p.screenSpan<1.21*u||p.screenSpan>1.28*u||
   m.screenSpan<1.15*u||m.screenSpan>1.23*u||k.screenSpan<1.04*u||k.screenSpan>1.09*u||
   [...a,...b].some(x=>x.rearmQuality||x.segments!.confidence<.94)||
   p.image.x*dir>-.20||m.image.x*dir>-.22||Math.abs(k.image.x)>.05||e.image.x*dir<.07||e.image.x*dir>.12||
   p.image.y<.10||p.image.y>.16||m.image.y<.58||k.image.y<.71||k.image.y>.82||
   e.image.y>-.74||e.image.y<-.83||e.metric.y>-.44||e.metric.y<-.54||
   k.metric.y<.35||k.metric.y>.50||k.metric.y-e.metric.y<.81||k.metric.z-e.metric.z<.24||
   e.metric.z> -1.12||k.elbow<87||k.elbow>99||k.projectedElbow>14||e.elbow-k.elbow<25||
   e.projectedElbow-k.projectedElbow<14||e.headScreen>.27||
   q.image.y<.05||q.image.y>.16||Math.abs(v.image.y)>.07||w.image.y>-.16||w.image.y<-.21||
   z.image.y>-.51||z.image.y<-.58||z.headScreen<.49||z.headScreen>.63||
   z.elbow-w.elbow>21||z.metric.y>-.23||z.metric.y<-.29)return false;
 const d=(x:Arm,y:Arm,j:'x'|'y')=>((y.rawWrist![j]-y.rawShoulder![j])-(x.rawWrist![j]-x.rawShoulder![j]))/u;
 return d(p,k,'y')>=.60&&d(p,k,'y')<=.70&&d(k,e,'y')<=-1.50&&
   d(w,z,'y')>=-.39&&d(w,z,'y')<=-.31&&d(k,e,'y')-d(w,z,'y')<=-1.12&&
   Math.abs(d(k,e,'x'))<=.16&&Math.abs(d(w,z,'x'))<=.08&&
   (e.rawWrist!.y-k.rawWrist!.y)/u<=-1.68&&
   Math.abs(e.rawShoulder!.y-k.rawShoulder!.y)/u<=.17;
}
/** A small hook-like rebound after a measured reciprocal vertical wave
 * remains ordinary transport: the other glove is still low, and the
 * raised hand folds and reverses by a short distance. Only a hook
 * candidate can use this corroborated return veto. */
export function observedObliqueWaveSettledReturn(frames:readonly Observation[],side:Side):boolean{
 if(!measuredDelivery(frames,5,60,75,250,280,45))return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,[p,m,,k,e]=a,[q,,,v,z]=b,u=Math.min(...a.map(x=>x.screenSpan)),dir=Math.sign(z.image.x);
 if(!dir||u<.054||u>.061||Math.max(...a.map(x=>x.screenSpan))>1.30*u||
   a.some(x=>x.rearmQuality||x.segments!.confidence<.79||x.segments!.confidence>.88||x.image.x*dir<.25)||
   b.some(x=>x.rearmQuality||x.segments!.confidence<.87||x.segments!.confidence>.94||x.image.x*dir<.65)||
   p.image.y<2.55||p.metric.y<1.30||p.projectedElbow<165||p.elbow<135||
   m.image.y<.65||m.image.y>1.05||a[2].image.y>-.12||k.image.y>-.20||e.image.y<.15||e.image.y>.40||
   e.metric.y>.40||e.metric.y-k.metric.y<.20||k.projectedElbow>100||e.projectedElbow>65||
   q.image.y>.55||v.image.y<3.35||z.image.y<2.65||z.image.y>3.15||z.metric.y<1.0||
   z.elbow<130||z.projectedElbow<125)return false;
 const delta=(x:Arm,y:Arm,key:'x'|'y')=>((y.rawWrist![key]-y.rawShoulder![key])-(x.rawWrist![key]-x.rawShoulder![key]))/u;
 return delta(p,k,'y')<=-3.25&&delta(q,v,'y')>=3.1&&Math.abs(delta(p,e,'x'))<=.43&&
   delta(k,e,'y')>=.45&&delta(k,e,'y')<=.72&&Math.abs(delta(k,e,'x'))<=.43&&
   delta(v,z,'y')<-.45&&Math.abs(delta(v,z,'x'))<=.43&&delta(q,z,'y')>=2.0&&
   k.metric.z<=-.85&&e.metric.z<=-.85&&z.metric.z>=-.65;
}

/** A measured, already-classified far glove can be briefly hidden by the
 * near glove in a strongly oblique upper view. The subsequent visible
 * low-to-compact lift and two small outward openings are corroborated by
 * independent image travel and both shoulders. Admit only the existing
 * candidate; never infer the less visible arm or revive an old peak. */
export function observedFarObliqueCompactPulse(frames:readonly Observation[],side:Side):boolean{
  if(!measuredDelivery(frames,4,60,75,190,215,35))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,[l,p,m,e]=a,[q,v,w,z]=b,u=p.screenSpan;
  const dir=Math.sign(e.image.x);
  if(!dir||u<.054||u>.065||l.screenSpan<.045||l.screenSpan>u*.90||
    m.screenSpan<1.14*u||m.screenSpan>1.30*u||e.screenSpan<1.10*u||e.screenSpan>1.27*u||
    a.some(x=>x.rearmQuality||x.segments!.confidence<.46||x.segments!.confidence>.56)||
    b.some(x=>x.rearmQuality||x.segments!.confidence<.88)||
    a.some(x=>x.image.x*dir<1.35)||l.image.y<3.8||l.elbow<94||l.projectedElbow<92||
    p.elbow<77||p.elbow>91||p.projectedElbow<52||p.projectedElbow>72||p.reach>.86||
    m.elbow-p.elbow<12||m.projectedElbow-p.projectedElbow<17||m.reach-p.reach<.09||
    e.elbow<102||e.elbow>113||e.projectedElbow<92||e.projectedElbow>108||
    e.elbow-p.elbow<18||e.projectedElbow-p.projectedElbow<27||e.reach-p.reach<.14||
    e.metric.z>p.metric.z-.10||e.image.y>.95||e.image.y<.55||
    e.segments!.confidence-p.segments!.confidence<.025)return false;
  const advance=(x:Arm,y:Arm)=>((y.rawWrist!.x-x.rawWrist!.x)-(y.rawShoulder!.x-x.rawShoulder!.x))*dir;
  const dx=advance(p,e);
  if(dx<.66*u||dx>.90*u||advance(p,m)<.58*u||advance(m,e)<.045*u||
    l.rawWrist!.y-p.rawWrist!.y<2.15*u||
    p.rawWrist!.y-e.rawWrist!.y<.26*u||p.rawWrist!.y-e.rawWrist!.y>.48*u||
    Math.abs(e.rawShoulder!.x-p.rawShoulder!.x)>.11*u||
    Math.abs(e.rawShoulder!.y-p.rawShoulder!.y)>.15*u||
    (e.metric.x-p.metric.x)*dir<.30||(m.metric.x-p.metric.x)*dir<.12||
    e.image.x*dir-p.image.x*dir<.35)return false;
  // The other independently measured glove lowers far below the compact
  // glove, then retreats slightly, without a concurrent forward launch.
  return q.image.y<2.05&&v.image.y>4.9&&w.image.y>4.2&&z.image.y>3.7&&
    v.rawWrist!.y-q.rawWrist!.y>3.25*u&&v.metric.y-q.metric.y>.60&&
    z.rawWrist!.y>e.rawWrist!.y+3.0*u&&z.reach<=v.reach+.04&&
    z.metric.z<=v.metric.z-.12&&z.projectedElbow>=110&&z.elbow>=112;
}

/** A close, already classified straight can begin at the face guard while
 * camera motion prevents the old depth-only return latch from clearing.
 * Verify three real 80ms observations: compact guard -> independent glove
 * travel -> projected and metric extension. Both raw shoulders must agree
 * with measured scale and the other glove must remain folded or genuinely
 * retract downward. This is a one-strike proof, not a general rearm. */
export function observedNearCadenceGuardPulse(frames:readonly Observation[],side:Side):boolean{
  if(!measuredDelivery(frames,3,65,95,145,175,35))return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,[p,m,e]=a,[,v,z]=b,u=m.screenSpan;
  if(a.some((t,i)=>t.segments!.confidence<.81||t.rearmQuality||t.screenSpan<.125||t.screenSpan>.29||
      Math.abs(Math.hypot(t.rawShoulder!.x-b[i].rawShoulder!.x,t.rawShoulder!.y-b[i].rawShoulder!.y)-t.screenSpan)>.025*t.screenSpan)||
    b.some(t=>t.segments!.confidence<.82||t.rearmQuality)||Math.max(...a.map(t=>t.screenSpan))>1.30*Math.min(...a.map(t=>t.screenSpan)))return false;
  if(p.elbow>105||p.projectedElbow>85||p.reach>1.02||m.elbow>115||m.projectedElbow>105||m.reach>1.10||
      Math.min(p.projectedElbow,m.projectedElbow)>65||e.elbow<120||e.projectedElbow<108||
      e.elbow-Math.min(p.elbow,m.elbow)<24||e.projectedElbow-Math.min(p.projectedElbow,m.projectedElbow)<45||
      e.reach-Math.min(p.reach,m.reach)<.32||e.reach-m.reach<.28||
      e.metric.z>-.55||e.image.y<-.40||e.image.y>.22||Math.abs(e.image.x)<1.03||Math.abs(e.metric.x)<.72)return false;
  const dir=Math.sign(e.image.x),dx=((e.rawWrist!.x-m.rawWrist!.x)-(e.rawShoulder!.x-m.rawShoulder!.x))*dir/u;
  const dy=((e.rawWrist!.y-m.rawWrist!.y)-(e.rawShoulder!.y-m.rawShoulder!.y))/u;
  if(dx<.44||dx>1.30||dy>-.08||dy<-1.15||(e.image.x-m.image.x)*dir<.25||(e.metric.x-m.metric.x)*dir<.22||
      Math.abs((e.rawWrist!.x-e.rawShoulder!.x)/e.screenSpan-e.image.x)>.045)return false;
  const folded=z.projectedElbow<=95&&z.elbow<=108&&z.metric.z<=-.40&&z.image.y<1.05;
  const returning=z.image.y>=1.15&&z.metric.y>=.60&&v.reach>=.85&&
    z.rawWrist!.y-v.rawWrist!.y-(z.rawShoulder!.y-v.rawShoulder!.y)>=.80*u;
  return (folded||returning)&&(e.metric.z<=m.metric.z-.15||folded&&dx>=.50&&
    (e.metric.x-m.metric.x)*dir>=.50);
}
/** Source timestamps still advance normally when a browser callback is
 * briefly delayed. Preserve only an already accepted strike's provenance,
 * never a launch/return decision, through one bounded, actually measured
 * bilateral continuation. The subsequent compact return still requires
 * the separate strict three-observation proof. */
export function nearCadenceProvenanceContinuation(previous:Observation|undefined,current:Observation,side:Side):boolean{
  if(!previous||previous.sourceInvalid||current.sourceInvalid||!Number.isFinite(previous.sourceAt)||!Number.isFinite(current.sourceAt)||
    !Number.isFinite(previous.at)||!Number.isFinite(current.at))return false;
  const sourceGap=current.sourceAt!-previous.sourceAt!,wallGap=current.at-previous.at,jitter=Math.abs(wallGap-sourceGap);
  if(sourceGap<65||sourceGap>95)return false;
  if(jitter<=35)return true;
  if(jitter>45||wallGap<45||wallGap>125)return false;
  const pair=measuredPair([previous,current],side);if(!pair)return false;
  const {a,b}=pair;
  if(Math.max(a[0].screenSpan,a[1].screenSpan)>1.25*Math.min(a[0].screenSpan,a[1].screenSpan))return false;
  return a.every((t,i)=>{
    const z=b[i],u=t.screenSpan;
    return u>=.125&&u<=.29&&t.segments!.confidence>=.82&&z.segments!.confidence>=.82&&!t.rearmQuality&&!z.rearmQuality&&
      Math.abs(Math.hypot(t.rawShoulder!.x-z.rawShoulder!.x,t.rawShoulder!.y-z.rawShoulder!.y)-u)<=.025*u&&
      [t,z].every(v=>Math.abs((v.rawWrist!.x-v.rawShoulder!.x)/v.screenSpan-v.image.x)<=.045&&
        Math.abs((v.rawWrist!.y-v.rawShoulder!.y)/v.screenSpan-v.image.y)<=.045);
  });
}
/** Only a strike accepted through the near-cadence proof owns this
 * return reservation. A new compact observed guard must be clearly
 * separated from the accepted peak, not inferred from a timer. */
export function observedNearCadenceCompactReturn(frames:readonly Observation[],side:Side,hit:Arm,hitSourceAt:number,hitAt:number):boolean{
  if(!measuredArmGeometry(hit)||!measuredDelivery(frames,3,65,95,145,175,35)||
      !Number.isFinite(hitSourceAt)||!Number.isFinite(hitAt)||frames[0].sourceAt!<=hitSourceAt||frames[0].at<=hitAt||
      frames[2].sourceAt!-hitSourceAt<240||frames[2].sourceAt!-hitSourceAt>1000||
      Math.abs(frames[2].at-hitAt-(frames[2].sourceAt!-hitSourceAt))>45)return false;
  const pair=measuredPair(frames,side);if(!pair)return false;
  const {a,b}=pair,[p,m,e]=a,u=e.screenSpan,dir=Math.sign(hit.image.x);
  if(hit.elbow<120||hit.projectedElbow<108||hit.reach<1.10||a.some((t,i)=>t.segments!.confidence<.81||t.rearmQuality||
      t.screenSpan<.125||t.screenSpan>.29||t.elbow>110||t.projectedElbow>80||t.reach>1.03||
      Math.abs(Math.hypot(t.rawShoulder!.x-b[i].rawShoulder!.x,t.rawShoulder!.y-b[i].rawShoulder!.y)-t.screenSpan)>.025*t.screenSpan)||
      b.some(t=>t.segments!.confidence<.82||t.rearmQuality)||Math.max(...a.map(t=>t.screenSpan))>1.27*Math.min(...a.map(t=>t.screenSpan)))return false;
  return e.elbow<=90&&e.projectedElbow<=45&&e.reach<=.95&&hit.elbow-e.elbow>=35&&
    hit.projectedElbow-e.projectedElbow>=60&&hit.reach-e.reach>=.23&&
    (hit.image.x-e.image.x)*dir>=.45&&e.projectedElbow<=p.projectedElbow+20&&m.projectedElbow<=70&&
    Math.abs((e.rawWrist!.x-e.rawShoulder!.x)/u-e.image.x)<=.045;
}
/** An already-warmed distant full-camera guard can survive a camera
 * watchdog with raw wrist depth permanently forward of both shoulders.
 * Admit only an actual independent, outward, folded-to-extended pulse:
 * three consecutive measured frames, a clearly folded opposite glove,
 * and projected as well as metric opening. The current frame must
 * already satisfy the normal full-mode strike classifier. */
export function observedFullTrackingReturnPulse(frames:readonly Observation[],side:Side):boolean{
  if(frames.length!==3)return false;
  const other=side==='left'?'right':'left',sign=side==='left'?1:-1;
  if(frames.some((f,i)=>f.sourceInvalid||!Number.isFinite(f.sourceAt)||!Number.isFinite(f.at)||
    i>0&&(f.sourceAt!-frames[i-1].sourceAt!<28||f.sourceAt!-frames[i-1].sourceAt!>40||
      f.at-frames[i-1].at<14||f.at-frames[i-1].at>62||
      Math.abs(f.at-frames[i-1].at-(f.sourceAt!-frames[i-1].sourceAt!))>29)))return false;
  const a=frames.map(f=>f.arms[side]),b=frames.map(f=>f.arms[other]);
  if(a.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.85||x.screenSpan<.05||x.screenSpan>.12)||
    b.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.85))return false;
  const [p,m,e]=a as Arm[],[q,,o]=b as Arm[];
  if(Math.max(...a.map(x=>x!.screenSpan))>1.12*Math.min(...a.map(x=>x!.screenSpan)))return false;
  return p.elbow>=75&&p.elbow<=110&&p.projectedElbow<=45&&
    m.elbow>=p.elbow+12&&m.projectedElbow<=80&&e.elbow>=130&&e.elbow>=m.elbow+8&&
    e.projectedElbow>=150&&e.projectedElbow-p.projectedElbow>=105&&
    (m.image.x-p.image.x)*sign>=.06&&(e.image.x-m.image.x)*sign>=.22&&
    (e.image.x-p.image.x)*sign>=.32&&(e.metric.x-p.metric.x)*sign>=.29&&
    e.reach-p.reach>=.15&&e.image.y>=.15&&e.image.y<=.75&&
    (e.rawWrist!.x-p.rawWrist!.x)*sign>=.35*p.screenSpan&&
    b.every(x=>x!.elbow<=125&&x!.projectedElbow<=80)&&
    Math.abs(o.reach-q.reach)<=.13&&(o.image.x-q.image.x)*sign<=.09&&
    (o.metric.x-q.metric.x)*sign<=.09;
}

/** A slow paired low lateral exchange can generate a delayed hook or
 * straight candidate after both arms have moved in the same side of the
 * image. Require two actually observed arms, reciprocal lateral travel
 * in BOTH measured spaces, no independent forward depth excursion, and
 * a settled active endpoint. This is not a generic low-punch veto. */
export function observedCloseLowReciprocalTransport(frames:readonly Observation[],side:Side){
  if(frames.length<7||frames.length>9)return false;
  const first=frames[0],last=frames[frames.length-1],other=side==='left'?'right':'left';
  const span=(v:readonly number[])=>Math.max(...v)-Math.min(...v);
  if(last.sourceAt===undefined||first.sourceAt===undefined||last.sourceAt-first.sourceAt<195||
    last.sourceAt-first.sourceAt>270||frames.some((f,i)=>f.sourceInvalid||!Number.isFinite(f.at)||
      !Number.isFinite(f.sourceAt)||i>0&&(f.sourceAt!-frames[i-1].sourceAt!<23||f.sourceAt!-frames[i-1].sourceAt!>46||
      f.at-frames[i-1].at<12||f.at-frames[i-1].at>65||
      Math.abs(f.at-frames[i-1].at-(f.sourceAt!-frames[i-1].sourceAt!))>32)))return false;
  const p=first.arms[side],q=first.arms[other];if(!p||!q)return false;
  const sign=Math.sign(p.image.x);if(!sign)return false;
  for(const s of BODY_SIDES){
    const a=frames.map(f=>f.arms[s]);
    if(a.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.52||x.screenSpan<.16||
      x.image.x*sign<.65||x.metric.x*sign<.19||x.image.y<.64||x.image.y>1.18||
      x.metric.y<.62||x.metric.y>.95||x.elbow<80||x.elbow>155))return false;
    const v=a as Arm[],base=v[0];
    if(Math.max(...v.map(x=>x.screenSpan))>Math.min(...v.map(x=>x.screenSpan))*1.10||
      span(v.map(x=>x.image.y))>(s===side?.16:.21)||span(v.map(x=>x.metric.y))>.17||span(v.map(x=>x.metric.z))>.17||
      v.some(x=>Math.hypot(x.rawShoulder!.x-base.rawShoulder!.x,x.rawShoulder!.y-base.rawShoulder!.y)>.12*base.screenSpan))return false;
  }
  const a=frames.map(f=>f.arms[side]!),b=frames.map(f=>f.arms[other]!),end=a[a.length-1],otherEnd=b[b.length-1];
  return (end.image.x-p.image.x)*sign>=.19&&(q.image.x-otherEnd.image.x)*sign>=.17&&
    (end.metric.x-p.metric.x)*sign>=.23&&(q.metric.x-otherEnd.metric.x)*sign>=.11&&
    Math.abs(end.metric.z-p.metric.z)<=.12&&Math.abs(otherEnd.metric.z-q.metric.z)<=.12&&
    span(a.slice(-3).map(x=>x.image.x))<=.065&&span(a.slice(-3).map(x=>x.metric.x))<=.09;
}

/** Low paired non-strike exchanges that finish with a hook-shaped twitch.
 * The supported observations cover either a nearly motionless low wrist
 * with a late metric correction, or an actual retreat toward the torso
 * while the other low wrist moves out. Hook-only proof: an axial punch
 * could have little projected travel and is deliberately not vetoed. */
export function observedCloseLowPairedHookRetreat(frames:readonly Observation[],side:Side){
  if(frames.length<7||frames.length>9)return false;
  const first=frames[0],last=frames[frames.length-1],other=side==='left'?'right':'left';
  const span=(v:readonly number[])=>Math.max(...v)-Math.min(...v);
  if(first.sourceAt===undefined||last.sourceAt===undefined||last.sourceAt-first.sourceAt<195||
    last.sourceAt-first.sourceAt>270||frames.some((f,i)=>f.sourceInvalid||!Number.isFinite(f.at)||!Number.isFinite(f.sourceAt)||
      i>0&&(f.sourceAt!-frames[i-1].sourceAt!<23||f.sourceAt!-frames[i-1].sourceAt!>46||
      f.at-frames[i-1].at<12||f.at-frames[i-1].at>65||
      Math.abs(f.at-frames[i-1].at-(f.sourceAt!-frames[i-1].sourceAt!))>32)))return false;
  const p=first.arms[side],q=first.arms[other];if(!p||!q)return false;
  const sign=Math.sign(p.image.x);if(!sign)return false;
  for(const s of BODY_SIDES){
    const ar=frames.map(f=>f.arms[s]);
    if(ar.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.70||x.screenSpan<.19||
      x.image.x*sign<.66||x.metric.x*sign<.42||x.image.y<.64||x.image.y>1.10||
      x.metric.y<.60||x.metric.y>1.00||x.elbow<95||x.elbow>139||x.projectedElbow<88||x.projectedElbow>147))return false;
    const a=ar as Arm[],v=a[0];
    if(Math.max(...a.map(x=>x.screenSpan))>Math.min(...a.map(x=>x.screenSpan))*1.12||
      a.some(x=>Math.hypot(x.rawShoulder!.x-v.rawShoulder!.x,x.rawShoulder!.y-v.rawShoulder!.y)>.095*v.screenSpan))return false;
  }
  const a=frames.map(f=>f.arms[side]!),b=frames.map(f=>f.arms[other]!);
  const end=a[a.length-1],oe=b[b.length-1],prev=a[a.length-2],pre2=a[a.length-3],otherPre=b[b.length-3];
  const rawRange=(xs:Arm[],key:'x'|'y')=>span(xs.map(x=>x.rawWrist![key]))/xs[0].screenSpan;
  // The current active wrist is still low and nearly stationary; only the
  // other wrist makes a real outward motion while the metric active wrist
  // corrects inward. No geometric transverse swing or elbow reconfiguration.
  const staticCorrection=a.every(x=>x.image.y>=.87&&x.metric.y>=.82&&x.reach>=1.30)&&
    b.every(x=>x.image.y>=.78&&x.metric.y>=.80)&&
    rawRange(a,'x')<=.14&&rawRange(a,'y')<=.10&&span(a.map(x=>x.projectedElbow))<=6&&span(a.map(x=>x.elbow))<=7&&
    span(a.map(x=>x.metric.z))<=.23&&span(b.map(x=>x.metric.z))<=.13&&
    (pre2.metric.x-end.metric.x)*sign>=.14&&(pre2.rawWrist!.x-end.rawWrist!.x)*sign>=.055*p.screenSpan&&
    (oe.rawWrist!.x-otherPre.rawWrist!.x)*sign>=.095*q.screenSpan&&
    (oe.image.x-otherPre.image.x)*sign>=.085;
  // Both hands remain low. The active hand has actually travelled INWARD
  // and BACKWARD, dropping toward a low rest, whereas its paired hand
  // slowly travels outward. The final wrist reversal alone is not a hook.
  const retreat=(p.image.x-end.image.x)*sign>=.36&&(p.metric.x-end.metric.x)*sign>=.26&&
    end.metric.z-p.metric.z>=.18&&end.image.y-p.image.y>=.17&&end.metric.y-p.metric.y>=.18&&
    (oe.image.x-q.image.x)*sign>=.15&&(oe.metric.x-q.metric.x)*sign>=.21&&
    (p.rawWrist!.x-end.rawWrist!.x)*sign>=.30*p.screenSpan&&
    (oe.rawWrist!.x-q.rawWrist!.x)*sign>=.12*q.screenSpan&&
    span(b.map(x=>x.rawWrist!.y))<=.09*q.screenSpan&&
    end.reach<=p.reach-.08&&end.metric.z>=prev.metric.z-.09&&
    (end.rawWrist!.x-prev.rawWrist!.x)*sign>=.07*p.screenSpan&&
    (end.image.x-prev.image.x)*sign>=.055;
  return staticCorrection||retreat;
}

/** A low, relaxed glove can reverse direction during a two-hand
 * guard lift and create a late hook-shaped world excursion.  At 24 Hz
 * use the real eight-frame window, not interpolated 30 Hz points:
 * the active arm remains low and mostly extended while the opposite
 * wrist independently rises and both depth estimates move forward.
 * This is a hook-only final veto, never a general low-hand exclusion. */
export function observedCloseLowGuardLiftHook(frames:readonly Observation[],side:Side){
  if(frames.length!==8)return false;
  const first=frames[0],last=frames[7],other=side==='left'?'right':'left',sign=side==='left'?1:-1;
  const dt=last.sourceAt!-first.sourceAt!;
  if(!Number.isFinite(dt)||dt<280||dt>307||Math.abs(last.at-first.at-dt)>38||
    frames.some((f,i)=>f.sourceInvalid||!Number.isFinite(f.at)||!Number.isFinite(f.sourceAt)||
      i>0&&(f.sourceAt!-frames[i-1].sourceAt!<39||f.sourceAt!-frames[i-1].sourceAt!>44||
      f.at-frames[i-1].at<15||f.at-frames[i-1].at>71||
      Math.abs(f.at-frames[i-1].at-(f.sourceAt!-frames[i-1].sourceAt!))>31)))return false;
  const aa=frames.map(f=>f.arms[side]),bb=frames.map(f=>f.arms[other]);
  if(aa.some(a=>!measuredArmGeometry(a)||a.segments!.confidence<.78||a.screenSpan<.16||a.screenSpan>.25||
      a.image.y<1.10||a.metric.y<1.10||Math.abs(a.image.x)>.29||a.elbow<116||a.elbow>150||
      a.projectedElbow<122||a.projectedElbow>165)||
     bb.some(a=>!measuredArmGeometry(a)||a.segments!.confidence<.58||a.image.y<.88||
      a.metric.y<.80||a.elbow<115||a.projectedElbow<145))return false;
  const a=aa as Arm[],b=bb as Arm[],p=a[0],q=b[0],e=a[7],o=b[7],turn=a[5],oppTurn=b[5];
  const range=(xs:number[])=>Math.max(...xs)-Math.min(...xs);
  if(Math.max(...a.map(z=>z.screenSpan))>1.15*Math.min(...a.map(z=>z.screenSpan))||
    range(a.map(z=>z.projectedElbow))>22||range(a.map(z=>z.elbow))>24||
    range(a.map(z=>z.reach))>.16)return false;
  return (p.image.x-turn.image.x)*sign>=.16&&(e.image.x-turn.image.x)*sign>=.13&&
    Math.abs(e.image.x-p.image.x)<=.13&&(e.metric.x-turn.metric.x)*sign>=.14&&
    e.projectedElbow<=turn.projectedElbow&&Math.abs(e.rawWrist!.y-turn.rawWrist!.y)<=.075*p.screenSpan&&
    (e.rawWrist!.x-turn.rawWrist!.x)*sign>=.15*p.screenSpan&&
    (oppTurn.image.x-o.image.x)*sign>=.12&&q.image.y-o.image.y>=.16&&
    oppTurn.image.y-o.image.y>=.20&&oppTurn.metric.y-o.metric.y>=.21&&
    oppTurn.rawWrist!.y-o.rawWrist!.y>=.20*q.screenSpan&&
    turn.metric.z-e.metric.z>=.34&&oppTurn.metric.z-o.metric.z>=.48;
}

/** A paired low lateral exchange can finish a little later than the
 * standard 260ms attack window. A measured settled hook endpoint has
 * no transverse motion left; both elbows maintain shape, with the other
 * wrist retreating. The extra observations are only a veto, never used
 * to award a strike. One late callback is allowed on a verified 30Hz
 * source if the total wall and source spans still agree. */
export function observedCloseLowSettledHookExchange(frames:readonly Observation[],side:Side){
  if(frames.length<8||frames.length>10)return false;
  const first=frames[0],last=frames[frames.length-1],other=side==='left'?'right':'left';
  const span=(v:readonly number[])=>Math.max(...v)-Math.min(...v);
  const dt=last.sourceAt!-first.sourceAt!;
  if(!Number.isFinite(dt)||dt<230||dt>310||Math.abs(last.at-first.at-dt)>36||
    frames.some((f,i)=>f.sourceInvalid||!Number.isFinite(f.at)||!Number.isFinite(f.sourceAt)||
      i>0&&(f.sourceAt!-frames[i-1].sourceAt!<29||f.sourceAt!-frames[i-1].sourceAt!>39||
      f.at-frames[i-1].at<12||f.at-frames[i-1].at>74||
      Math.abs(f.at-frames[i-1].at-(f.sourceAt!-frames[i-1].sourceAt!))>42))||
    frames.filter((f,i)=>i>0&&f.at-frames[i-1].at>62).length>1)return false;
  const p=first.arms[side],q=first.arms[other];if(!p||!q)return false;
  const sign=Math.sign(p.image.x);if(!sign)return false;
  for(const s of BODY_SIDES){
    const ar=frames.map(f=>f.arms[s]);
    if(ar.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.78||x.screenSpan<.19||
      x.image.x*sign<.83||x.metric.x*sign<.44||x.image.y<.64||x.image.y>1.10||
      x.metric.y<.60||x.metric.y>1.02||x.elbow<99||x.elbow>132||x.projectedElbow<98||x.projectedElbow>143))return false;
    const a=ar as Arm[],v=a[0];
    if(Math.max(...a.map(x=>x.screenSpan))>Math.min(...a.map(x=>x.screenSpan))*1.08||
      span(a.map(x=>x.elbow))>10||span(a.map(x=>x.projectedElbow))>(s===side?10:12)||
      span(a.map(x=>x.metric.z))>.17||
      a.some(x=>Math.hypot(x.rawShoulder!.x-v.rawShoulder!.x,x.rawShoulder!.y-v.rawShoulder!.y)>.087*v.screenSpan))return false;
  }
  const a=frames.map(f=>f.arms[side]!),b=frames.map(f=>f.arms[other]!);
  const e=a[a.length-1],o=b[b.length-1],tail=a.slice(-3);
  return (e.image.x-p.image.x)*sign>=.19&&(q.image.x-o.image.x)*sign>=.15&&
    (e.metric.x-p.metric.x)*sign>=.28&&(q.metric.x-o.metric.x)*sign>=.12&&
    (e.rawWrist!.x-p.rawWrist!.x)*sign>=.18*p.screenSpan&&
    (q.rawWrist!.x-o.rawWrist!.x)*sign>=.15*q.screenSpan&&
    e.metric.z-p.metric.z>=-.045&&o.metric.z-q.metric.z>=.035&&
    e.image.y>=.88&&e.metric.y>=.84&&p.image.y>=.96&&
    span(a.map(x=>x.image.y))<=.17&&span(b.map(x=>x.image.y))<=.23&&
    span(tail.map(x=>x.image.x))<=.045&&span(tail.map(x=>x.metric.x))<=.075&&
    span(tail.map(x=>x.rawWrist!.x))<=.045*p.screenSpan&&
    span(tail.map(x=>x.rawWrist!.y))<=.055*p.screenSpan;
}

/** An already lowered glove can look like a newly extended punch
 * when its shoulder and elbow move past a nearly screen-pinned wrist.
 * Require a measured retreat in depth over the actual observed window,
 * plus independent same-direction shoulder/other-arm travel. Only the
 * distant upper-mode straight candidate can be rejected by this proof. */
export function observedDistantLowPinnedWristTransport(frames:readonly Observation[],side:Side){
  if(frames.length<6||frames.length>8)return false;
  const first=frames[0],last=frames[frames.length-1],other=side==='left'?'right':'left';
  const elapsed=last.sourceAt!-first.sourceAt!,span=(xs:readonly number[])=>Math.max(...xs)-Math.min(...xs);
  if(!Number.isFinite(elapsed)||elapsed<165||elapsed>245||Math.abs(last.at-first.at-elapsed)>35||
    frames.some((f,i)=>f.sourceInvalid||!Number.isFinite(f.at)||!Number.isFinite(f.sourceAt)||
      i>0&&(f.sourceAt!-frames[i-1].sourceAt!<29||f.sourceAt!-frames[i-1].sourceAt!>39||
      f.at-frames[i-1].at<12||f.at-frames[i-1].at>65||
      Math.abs(f.at-frames[i-1].at-(f.sourceAt!-frames[i-1].sourceAt!))>32)))return false;
  const a=frames.map(f=>f.arms[side]),b=frames.map(f=>f.arms[other]);
  if([...a,...b].some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.76||x.screenSpan<.19))return false;
  const aa=a as Arm[],bb=b as Arm[],p=aa[0],q=bb[0],end=aa[aa.length-1],oe=bb[bb.length-1];
  const scale=p.screenSpan,dir=Math.sign(end.rawShoulder!.x-p.rawShoulder!.x);if(!dir)return false;
  if(aa.some(x=>x.image.y<.80||x.image.y>1.10||x.metric.y<.95||x.metric.y>1.25||
      Math.abs(x.image.x)>.18||Math.abs(x.metric.x)>.14||x.elbow<115||x.elbow>148||x.projectedElbow<138||
      x.metric.z<p.metric.z-.065)||bb.some(x=>x.image.y<.98||x.metric.y<1.18||x.metric.y>1.45||
      x.metric.z<-.04||x.metric.z>.16||x.elbow<135||x.projectedElbow<145))return false;
  if(Math.max(...aa.map(x=>x.screenSpan))>Math.min(...aa.map(x=>x.screenSpan))*1.09||
    span(aa.map(x=>x.rawShoulder!.y))>.075*scale||span(bb.map(x=>x.rawShoulder!.y))>.075*scale||
    span(aa.map(x=>x.rawWrist!.x))>.095*scale||span(aa.map(x=>x.rawWrist!.y))>.165*scale)return false;
  const sh=(end.rawShoulder!.x-p.rawShoulder!.x)*dir,osh=(oe.rawShoulder!.x-q.rawShoulder!.x)*dir;
  return sh>=.185*scale&&osh>=.185*scale&&Math.abs(sh-osh)<=.055*scale&&
    (oe.rawWrist!.x-q.rawWrist!.x)*dir>=.235*scale&&
    Math.abs(end.rawWrist!.x-p.rawWrist!.x)<=.085*scale&&
    aa.slice(1).every((x,i)=>(x.rawShoulder!.x-aa[i].rawShoulder!.x)*dir>=-.015*scale)&&
    end.metric.z-p.metric.z>=.10&&Math.max(...aa.map(x=>x.metric.z))-p.metric.z>=.20&&end.metric.z>=-.24&&
    end.elbow-p.elbow>=13&&end.projectedElbow-p.projectedElbow>=15&&end.projectedElbow>=165&&
    end.reach-p.reach>=.04&&end.reach-p.reach<=.20;
}

/** A very low, already-extended glove that retracts in screen/reach
 * while the torso moves sideways is not a new straight. Unlike the
 * pinned-wrist check, require substantial actual inward wrist travel,
 * a shortening arm after an extended outward rest, and no depth
 * beyond the shoulder. The opposite low arm corroborates the body drift.
 * Use only measured delivery gaps (at most one missing 30Hz frame). */
export function observedDistantLowRetractingArm(frames:readonly Observation[],side:Side){
  if(frames.length!==4)return false;
  const first=frames[0],last=frames[3],other=side==='left'?'right':'left',sign=side==='left'?1:-1;
  const dt=last.sourceAt!-first.sourceAt!;
  if(!Number.isFinite(dt)||dt<125||dt>185||Math.abs(last.at-first.at-dt)>32||
    frames.some((f,i)=>f.sourceInvalid||!Number.isFinite(f.at)||!Number.isFinite(f.sourceAt)||
      i>0&&(f.sourceAt!-frames[i-1].sourceAt!<29||f.sourceAt!-frames[i-1].sourceAt!>70||
      f.at-frames[i-1].at<15||f.at-frames[i-1].at>88||Math.abs(f.at-frames[i-1].at-(f.sourceAt!-frames[i-1].sourceAt!))>35)))return false;
  const a=frames.map(f=>f.arms[side]),b=frames.map(f=>f.arms[other]);
  if(a.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.88||x.screenSpan<.12||x.screenSpan>.20||
     x.image.y<1.18||x.metric.y<1.40||x.elbow<137||x.projectedElbow<138||x.reach<1.39||x.metric.z<-.06)||
     b.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.65||x.image.y<.98||x.metric.y<1.03||
     x.projectedElbow<145||x.elbow<115))return false;
  const aa=a as Arm[],bb=b as Arm[],[p,m,n,e]=aa,[q,,,o]=bb;
  const range=(xs:number[])=>Math.max(...xs)-Math.min(...xs);
  return Math.max(...aa.map(x=>x.screenSpan))<=1.10*Math.min(...aa.map(x=>x.screenSpan))&&
    p.image.x*sign>=.92&&e.image.x*sign>=.25&&
    [m,n,e].every((x,i)=>(aa[i].image.x-x.image.x)*sign>=.09&&aa[i].reach-x.reach>=.015&&aa[i].metric.z-x.metric.z>=.03)&&
    (p.image.x-e.image.x)*sign>=.58&&(p.metric.x-e.metric.x)*sign>=.32&&
    p.reach-e.reach>=.18&&p.metric.z-e.metric.z>=.30&&e.metric.z>=-.06&&
    (p.rawWrist!.x-e.rawWrist!.x)*sign>=.76*p.screenSpan&&
    range(aa.map(x=>x.rawWrist!.y))<=.08*p.screenSpan&&
    (p.rawShoulder!.x-e.rawShoulder!.x)*sign>=.18*p.screenSpan&&
    (q.rawShoulder!.x-o.rawShoulder!.x)*sign>=.15*q.screenSpan&&
    (q.rawWrist!.x-o.rawWrist!.x)*sign>=.10*q.screenSpan&&
    Math.abs(o.image.x-q.image.x)<=.12;
}

/** During a rapid opposite-wrist reassignment, an otherwise compact
 * glove can acquire a false forward vector as shoulder width increases.
 * The measured active glove moves down, not toward the target; it stays
 * folded and the opposite wrist jumps from very low to shoulder height.
 * No prior accepted hit is required, and no missing frame is invented. */
export function observedOppositeReacquisitionGuardDrop(frames:readonly Observation[],side:Side){
  if(frames.length!==4)return false;
  const [f,,,e]=frames,other=side==='left'?'right':'left',sign=side==='left'?1:-1;
  const dt=e.sourceAt!-f.sourceAt!;
  if(!Number.isFinite(dt)||dt<90||dt>125||Math.abs(e.at-f.at-dt)>35||
    frames.some((x,i)=>x.sourceInvalid||!Number.isFinite(x.at)||!Number.isFinite(x.sourceAt)||
      i>0&&(x.sourceAt!-frames[i-1].sourceAt!<17||x.sourceAt!-frames[i-1].sourceAt!>65||
      x.at-frames[i-1].at<12||x.at-frames[i-1].at>75||Math.abs(x.at-frames[i-1].at-(x.sourceAt!-frames[i-1].sourceAt!))>32)))return false;
  const a=frames.map(x=>x.arms[side]),b=frames.map(x=>x.arms[other]);
  if(a.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.94||x.screenSpan<.12||x.screenSpan>.22||
      x.elbow>82||x.projectedElbow>44||x.image.y<.70||x.metric.y<.30||x.image.x*sign>-.32)||
    b.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.56||x.segments!.confidence>.76))return false;
  const aa=a as Arm[],bb=b as Arm[],[p,u,,z]=aa,[q,w,,o]=bb;
  return z.screenSpan/p.screenSpan>=1.17&&z.screenSpan/p.screenSpan<=1.33&&
    aa.every((x,i)=>i===0||x.screenSpan>aa[i-1].screenSpan)&&
    Math.abs(z.rawShoulder!.x-p.rawShoulder!.x)<=.045*p.screenSpan&&
    Math.abs(z.rawWrist!.x-p.rawWrist!.x)<=.10*p.screenSpan&&
    z.rawWrist!.y-u.rawWrist!.y>=.28*p.screenSpan&&
    z.image.y>=p.image.y&&z.metric.z<=p.metric.z-.16&&
    q.image.y>=2.2&&w.image.y<.65&&o.image.y<.5&&
    q.rawWrist!.y-w.rawWrist!.y>=1.8*q.screenSpan&&
    w.metric.z<=q.metric.z-.26&&q.projectedElbow>=95&&w.projectedElbow<=55&&
    (q.rawShoulder!.x-o.rawShoulder!.x)*sign>=.13*q.screenSpan&&
    Math.abs(w.rawWrist!.x-o.rawWrist!.x)<=.08*q.screenSpan;
}

/** A low paired exchange can leave a nearly static hooked elbow as
 * the two wrists settle or reverse. Observed projected shape and paired
 * translation must corroborate the weak metric correction; a single
 * missing or newly extended arm cannot establish it. Hook-only veto. */
export function observedCloseLowHookEndpointCorrection(frames:readonly Observation[],side:Side){
  if(frames.length<7||frames.length>10)return false;
  const first=frames[0],last=frames[frames.length-1],other=side==='left'?'right':'left';
  const elapsed=last.sourceAt!-first.sourceAt!,span=(v:readonly number[])=>Math.max(...v)-Math.min(...v);
  if(!Number.isFinite(elapsed)||elapsed<195||elapsed>310||Math.abs(last.at-first.at-elapsed)>40||
    frames.some((f,i)=>f.sourceInvalid||!Number.isFinite(f.at)||!Number.isFinite(f.sourceAt)||
      i>0&&(f.sourceAt!-frames[i-1].sourceAt!<29||f.sourceAt!-frames[i-1].sourceAt!>74||
      f.at-frames[i-1].at<12||f.at-frames[i-1].at>88||
      Math.abs(f.at-frames[i-1].at-(f.sourceAt!-frames[i-1].sourceAt!))>39))||
    frames.filter((f,i)=>i>0&&f.sourceAt!-frames[i-1].sourceAt!>39).length>2)return false;
  const a=frames.map(f=>f.arms[side]),b=frames.map(f=>f.arms[other]);
  if([...a,...b].some(x=>!measuredArmGeometry(x)||x.screenSpan<.20))return false;
  const aa=a as Arm[],bb=b as Arm[],p=aa[0],q=bb[0],e=aa[aa.length-1],o=bb[bb.length-1],sgn=Math.sign(p.image.x),t=p.screenSpan;
  if(!sgn||aa.some(x=>x.segments!.confidence<.90||x.image.x*sgn<.95||x.metric.x*sgn<.50||
      x.image.y<.87||x.image.y>1.10||x.metric.y<.82||x.metric.y>1.00||x.elbow<105||x.elbow>123||x.projectedElbow<98||x.projectedElbow>116)||
    bb.some(x=>x.segments!.confidence<.78||x.image.x*sgn<.83||x.metric.x*sgn<.55||
      x.image.y<.65||x.image.y>.94||x.metric.y<.67||x.metric.y>.92||x.elbow<112||x.elbow>132||x.projectedElbow<115||x.projectedElbow>141))return false;
  for(const ar of [aa,bb]){
    const start=ar[0];
    if(Math.max(...ar.map(x=>x.screenSpan))>Math.min(...ar.map(x=>x.screenSpan))*1.10||
      ar.some(x=>Math.hypot(x.rawShoulder!.x-start.rawShoulder!.x,x.rawShoulder!.y-start.rawShoulder!.y)>.095*t)||
      span(ar.map(x=>x.elbow))>10)return false;
  }
  const tail=aa.slice(-3),ot=bb.slice(-3),pre=tail[0],op=ot[0];
  if(span(tail.map(x=>x.projectedElbow))>5||span(tail.map(x=>x.rawWrist!.y))>.065*t||
    span(bb.map(x=>x.metric.z))>.20||span(aa.map(x=>x.metric.z))>.25)return false;
  // The visible lateral paired travel has ended; projected endpoint barely
  // moves while the active metric position can correct. A genuine new
  // forward drive is not admissible under this branch.
  const settled=(e.image.x-p.image.x)*sgn>=.15&&(q.image.x-o.image.x)*sgn>=.14&&
    (e.metric.x-p.metric.x)*sgn>=.23&&(q.metric.x-o.metric.x)*sgn>=.10&&
    (e.rawWrist!.x-p.rawWrist!.x)*sgn>=.13*t&&(q.rawWrist!.x-o.rawWrist!.x)*sgn>=.13*t&&
    span(tail.map(x=>x.rawWrist!.x))<=.052*t&&span(tail.map(x=>x.image.x))<=.045&&
    e.metric.z>=p.metric.z-.05&&o.metric.z>=q.metric.z+.025;
  // A low wrist stays essentially in its projected location while both
  // hands then visibly reverse in opposite directions. At least one
  // independent metric lateral change confirms the reversal.
  const reversal=span(aa.map(x=>x.rawWrist!.x))<=.17*t&&
    span(aa.map(x=>x.projectedElbow))<=7&&
    (pre.rawWrist!.x-e.rawWrist!.x)*sgn>=.048*t&&
    (o.rawWrist!.x-op.rawWrist!.x)*sgn>=.060*t&&
    (pre.image.x-e.image.x)*sgn>=.045&&(o.image.x-op.image.x)*sgn>=.04&&
    ((pre.metric.x-e.metric.x)*sgn>=.065||(o.metric.x-op.metric.x)*sgn>=.065)&&
    (pre.metric.x-e.metric.x)*sgn>=-.045&&(o.metric.x-op.metric.x)*sgn>=-.045&&
    e.reach<=Math.max(...aa.slice(0,-1).map(x=>x.reach))+.025;
  return settled||reversal;
}
/** A longer independently measured paired retreat can finish a frame later
 * than the short hook-return proof. Ten actual normal-rate samples, both
 * low arms, a backwards/downwards active return and its real endpoint
 * reversal are necessary; no extension of the strike acceptance window. */
export function observedCloseLowLongHookRetreat(frames:readonly Observation[],side:Side){
  if(frames.length!==10)return false;
  const first=frames[0],last=frames[9],other=side==='left'?'right':'left',dt=last.sourceAt!-first.sourceAt!;
  if(!Number.isFinite(dt)||dt<285||dt>310||Math.abs(last.at-first.at-dt)>35||
    frames.some((f,i)=>f.sourceInvalid||!Number.isFinite(f.at)||!Number.isFinite(f.sourceAt)||
      i>0&&(f.sourceAt!-frames[i-1].sourceAt!<29||f.sourceAt!-frames[i-1].sourceAt!>39||
      f.at-frames[i-1].at<12||f.at-frames[i-1].at>65||Math.abs(f.at-frames[i-1].at-(f.sourceAt!-frames[i-1].sourceAt!))>32)))return false;
  const a=frames.map(f=>f.arms[side]),b=frames.map(f=>f.arms[other]);
  if([...a,...b].some(x=>!measuredArmGeometry(x)||x.screenSpan<.21))return false;
  const aa=a as Arm[],bb=b as Arm[],p=aa[0],q=bb[0],e=aa[9],o=bb[9],pre=aa[7],sgn=Math.sign(p.image.x),t=p.screenSpan;
  if(!sgn||aa.some(x=>x.segments!.confidence<.70||x.image.x*sgn<.65||x.metric.x*sgn<.54||
      x.image.y<.63||x.image.y>.96||x.metric.y<.60||x.metric.y>.97||x.elbow<115||x.elbow>135||x.projectedElbow<125||x.projectedElbow>148)||
    bb.some(x=>x.segments!.confidence<.89||x.image.x*sgn<.85||x.metric.x*sgn<.48||
      x.image.y<.90||x.image.y>1.08||x.metric.y<.79||x.metric.y>.99||x.elbow<96||x.elbow>111||x.projectedElbow<88||x.projectedElbow>100))return false;
  for(const ar of [aa,bb])if(ar.some(x=>Math.hypot(x.rawShoulder!.x-ar[0].rawShoulder!.x,x.rawShoulder!.y-ar[0].rawShoulder!.y)>.065*t||
    Math.abs(x.screenSpan/ar[0].screenSpan-1)>.06))return false;
  return (p.image.x-e.image.x)*sgn>=.34&&(p.metric.x-e.metric.x)*sgn>=.26&&
    e.metric.z-p.metric.z>=.18&&e.image.y-p.image.y>=.18&&e.metric.y-p.metric.y>=.22&&
    (p.rawWrist!.x-e.rawWrist!.x)*sgn>=.33*t&&(o.rawWrist!.x-q.rawWrist!.x)*sgn>=.20*t&&
    (o.image.x-q.image.x)*sgn>=.20&&(o.metric.x-q.metric.x)*sgn>=.25&&
    e.reach<=p.reach-.09&&(e.rawWrist!.x-pre.rawWrist!.x)*sgn>=.075*t&&
    (e.image.x-pre.image.x)*sgn>=.075&&e.metric.z>=pre.metric.z-.10&&
    Math.abs(e.projectedElbow-p.projectedElbow)<=8;
}

/** The actual low reciprocal exchange can span one missing source
 * observation. No invented frame and no wider attack acceptance: require
 * both raw wrist paths to reciprocate, non-forward endpoint depth, and
 * an independently measured settled terminal wrist at the regular three
 * source observations after the gap. Only the final low straight/hook. */
export function observedCloseOneGapLowReciprocal(frames:readonly Observation[],side:Side){
  if(frames.length!==8)return false;
  const first=frames[0],last=frames[7],other=side==='left'?'right':'left',dt=last.sourceAt!-first.sourceAt!,span=(v:readonly number[])=>Math.max(...v)-Math.min(...v);
  const gaps=frames.slice(1).map((f,i)=>f.sourceAt!-frames[i].sourceAt!);
  if(!Number.isFinite(dt)||dt<260||dt>276||Math.abs(last.at-first.at-dt)>35||
    gaps.filter(x=>x>=62&&x<=72).length!==1||gaps[5]>39||gaps[6]>39||
    frames.some((f,i)=>f.sourceInvalid||!Number.isFinite(f.at)||!Number.isFinite(f.sourceAt)||
      i>0&&(!(gaps[i-1]>=29&&gaps[i-1]<=39||gaps[i-1]>=62&&gaps[i-1]<=72)||
        f.at-frames[i-1].at<12||f.at-frames[i-1].at>85||Math.abs(f.at-frames[i-1].at-gaps[i-1])>38)))return false;
  const a=frames.map(f=>f.arms[side]),b=frames.map(f=>f.arms[other]);
  if([...a,...b].some(x=>!measuredArmGeometry(x)||x.screenSpan<.21))return false;
  const aa=a as Arm[],bb=b as Arm[],p=aa[0],q=bb[0],e=aa[7],o=bb[7],sgn=Math.sign(p.image.x),t=p.screenSpan;
  if(!sgn||aa.some(x=>x.segments!.confidence<.57||x.image.x*sgn<.80||x.metric.x*sgn<.39||
      x.image.y<.78||x.image.y>.93||x.metric.y<.65||x.metric.y>.82||x.elbow<112||x.elbow>145||x.projectedElbow<118||x.projectedElbow>153)||
    bb.some(x=>x.segments!.confidence<.90||x.image.x*sgn<.96||x.metric.x*sgn<.53||
      x.image.y<.83||x.image.y>1.11||x.metric.y<.63||x.metric.y>.89||x.elbow<99||x.elbow>118||x.projectedElbow<92||x.projectedElbow>116))return false;
  for(const ar of [aa,bb])if(ar.some(x=>Math.hypot(x.rawShoulder!.x-ar[0].rawShoulder!.x,x.rawShoulder!.y-ar[0].rawShoulder!.y)>.070*t||
    Math.abs(x.screenSpan/ar[0].screenSpan-1)>.06)||span(ar.map(x=>x.metric.z))>.14)return false;
  const tail=aa.slice(-3);
  return (e.image.x-p.image.x)*sgn>=.27&&(q.image.x-o.image.x)*sgn>=.17&&
    (e.metric.x-p.metric.x)*sgn>=.22&&(q.metric.x-o.metric.x)*sgn>=.13&&
    (e.rawWrist!.x-p.rawWrist!.x)*sgn>=.27*t&&(q.rawWrist!.x-o.rawWrist!.x)*sgn>=.16*t&&
    e.metric.z>=p.metric.z-.05&&o.metric.z>=q.metric.z+.055&&
    span(tail.map(x=>x.image.x))<=.04&&span(tail.map(x=>x.metric.x))<=.06&&
    span(tail.map(x=>x.rawWrist!.x))<=.04*t&&span(tail.map(x=>x.projectedElbow))<=5;
}
/** A sparse, observed paired low sway has a shared early opposite-wrist
 * excursion and a late quiet active endpoint. This narrow six-observation
 * cadence is not a general missing-frame relaxation or low-hook rule. */
export function observedCloseSparseLowHookSway(frames:readonly Observation[],side:Side){
  if(frames.length!==6)return false;
  const first=frames[0],last=frames[5],other=side==='left'?'right':'left',dt=last.sourceAt!-first.sourceAt!;
  const gaps=frames.slice(1).map((f,i)=>f.sourceAt!-frames[i].sourceAt!),span=(v:readonly number[])=>Math.max(...v)-Math.min(...v);
  if(!Number.isFinite(dt)||dt<260||dt>276||Math.abs(last.at-first.at-dt)>40||
    gaps.filter(x=>x>=62&&x<=72).length!==3||gaps[4]>39||
    frames.some((f,i)=>f.sourceInvalid||!Number.isFinite(f.at)||!Number.isFinite(f.sourceAt)||
      i>0&&(!(gaps[i-1]>=29&&gaps[i-1]<=39||gaps[i-1]>=62&&gaps[i-1]<=72)||
        f.at-frames[i-1].at<12||f.at-frames[i-1].at>85||Math.abs(f.at-frames[i-1].at-gaps[i-1])>38)))return false;
  const a=frames.map(f=>f.arms[side]),b=frames.map(f=>f.arms[other]);
  if([...a,...b].some(x=>!measuredArmGeometry(x)||x.screenSpan<.20))return false;
  const aa=a as Arm[],bb=b as Arm[],p=aa[0],q=bb[0],k=aa[2],ok=bb[2],e=aa[5],o=bb[5],sgn=Math.sign(p.image.x),t=p.screenSpan;
  if(!sgn||aa.some(x=>x.segments!.confidence<.94||x.image.x*sgn<1.08||x.metric.x*sgn<.53||x.image.y<.85||x.image.y>1.08||
      x.metric.y<.65||x.metric.y>.83||x.elbow<97||x.elbow>115||x.projectedElbow<93||x.projectedElbow>105)||
    bb.some(x=>x.segments!.confidence<.57||x.image.x*sgn<.69||x.metric.x*sgn<.26||x.image.y<.80||x.image.y>.93||
      x.metric.y<.69||x.metric.y>.80||x.elbow<107||x.elbow>123||x.projectedElbow<110||x.projectedElbow>134))return false;
  for(const ar of [aa,bb])if(ar.some(x=>Math.hypot(x.rawShoulder!.x-ar[0].rawShoulder!.x,x.rawShoulder!.y-ar[0].rawShoulder!.y)>.10*t||
    Math.abs(x.screenSpan/ar[0].screenSpan-1)>.09)||span(ar.map(x=>x.metric.z))>.13)return false;
  const tail=aa.slice(-3);
  return (k.rawWrist!.x-p.rawWrist!.x)*sgn>=.115*t&&(q.rawWrist!.x-ok.rawWrist!.x)*sgn>=.19*t&&
    (o.rawWrist!.x-ok.rawWrist!.x)*sgn>=.13*t&&
    (e.metric.x-p.metric.x)*sgn>=.15&&e.metric.z>=p.metric.z-.10&&
    span(tail.map(x=>x.rawWrist!.x))<=.035*t&&span(tail.map(x=>x.metric.x))<=.035&&
    span(tail.map(x=>x.image.x))<=.045&&span(tail.map(x=>x.projectedElbow))<=5;
}

/** A crossed, held shoulder stretch can make the pose model track
 * both wrist names on the same visible hand. Require a measured two-wrist
 * overlap, folded active elbow, opposite wrist across the torso and still
 * physically near its resting location even when its world elbow/depth
 * changes. Only the weak, independently jumping wrist is reserved. */
export function crossedStretchTether(frames:readonly Observation[],side:Side):{rest:Arm;otherRest:Arm}|undefined{
  const other:Side=side==='left'?'right':'left';
  if(frames.length<3)return;
  const peak=frames[frames.length-1]!;
  const p=peak.arms[side],q=peak.arms[other];
  const valid=(a:Arm|undefined):a is Arm=>measuredArmGeometry(a)&&
    a.segments!.confidence>=.58&&a.segments!.confidence<=.91&&
    a.screenSpan>=.075&&[a.elbow,a.projectedElbow,a.reach,a.metric.x,a.metric.y,a.metric.z,
      a.image.x,a.image.y,a.rawWrist!.x,a.rawWrist!.y,a.rawShoulder!.x,a.rawShoulder!.y].every(Number.isFinite);
  if(!valid(p)||!valid(q)||peak.sourceInvalid)return;
  const delta=(x:{x:number;y:number},y:{x:number;y:number})=>Math.hypot(x.x-y.x,x.y-y.y);
  for(let i=0;i<frames.length-2;i++){
    const window=frames.slice(i);
    if(window.length>6||window.some((f,j)=>f.sourceInvalid||j>0&&
      (f.at-window[j-1].at<40||f.at-window[j-1].at>92)))continue;
    const src=window.map(f=>f.sourceAt);
    if(src.some(t=>t!==undefined)&&src.some((t,j)=>t===undefined||j>0&&
      (t-src[j-1]!<48||t-src[j-1]!>86)))continue;
    const a=window[0].arms[side],b=window[0].arms[other],c=window[1].arms[side],d=window[1].arms[other];
    if(!valid(a)||!valid(b)||!valid(c)||!valid(d)||window.some(f=>!valid(f.arms[side])||!valid(f.arms[other])))continue;
    const span=c.screenSpan,sign=Math.sign(d.rawShoulder!.x-c.rawShoulder!.x);
    // A weak hand can settle back into the same tether between two
    // samples. Allow the slightly wider observed correction only if the
    // other hand is nearly stationary and both streams are low-confidence.
    const settling=delta(b.rawWrist!,d.rawWrist!)<=.10*span&&
      a.segments!.confidence<=.72&&c.segments!.confidence<=.72&&
      b.segments!.confidence<=.75&&d.segments!.confidence<=.75;
    if(!sign||span<.075||delta(a.rawWrist!,c.rawWrist!)>(settling?.26:.20)*span||delta(b.rawWrist!,d.rawWrist!)>.15*span)continue;
    const held=(v:Arm,w:Arm)=>v.elbow<=100&&v.projectedElbow<=42&&v.reach<=1.07&&
      Math.abs(v.image.y)<=.29&&Math.abs(w.image.y)<=.29&&w.image.x*sign<=-.60&&
      w.metric.x*(other==='left'?1:-1)<=-.55&&w.elbow<=112&&w.projectedElbow<=78&&
      delta(v.rawWrist!,w.rawWrist!)<=.40*v.screenSpan;
    if(!held(a,b)||!held(c,d)||p.elbow<c.elbow+10||p.reach<c.reach+.025)continue;
    // Both depth estimates can jump forward together while the two
    // measured wrists and shoulders barely move. The projected elbows
    // remain folded. Reserve the shared observation before a delayed
    // pending straight can borrow its false world-space extension.
    const staticSharedDepth=window.length===3&&
      delta(p.rawWrist!,c.rawWrist!)<=.12*span&&delta(q.rawWrist!,d.rawWrist!)<=.14*span&&
      delta(p.rawShoulder!,c.rawShoulder!)<=.06*span&&delta(q.rawShoulder!,d.rawShoulder!)<=.06*span&&
      p.projectedElbow<=38&&q.projectedElbow<=75&&
      Math.abs(p.projectedElbow-c.projectedElbow)<=8&&Math.abs(q.projectedElbow-d.projectedElbow)<=7&&
      p.elbow-c.elbow>=13&&q.elbow-d.elbow>=13&&p.reach-c.reach>=.18&&q.reach-d.reach>=.18&&
      c.metric.z-p.metric.z>=.24&&d.metric.z-q.metric.z>=.30&&
      Math.abs((c.metric.z-p.metric.z)-(d.metric.z-q.metric.z))<=.16&&
      delta(p.rawWrist!,q.rawWrist!)<=.33*span&&
      Math.abs(p.metric.y-c.metric.y)<=.12&&Math.abs(q.metric.y-d.metric.y)<=.12;
    if(staticSharedDepth)return {rest:c,otherRest:d};
    if(delta(p.rawWrist!,c.rawWrist!)<.42*span||delta(p.rawShoulder!,c.rawShoulder!)>.27*span||
      delta(q.rawWrist!,d.rawWrist!)>.30*span||delta(q.rawShoulder!,d.rawShoulder!)>.20*span||
      q.elbow-d.elbow<13&&d.metric.z-q.metric.z<.22)continue;
    if(p.projectedElbow>102||p.elbow>143||p.metric.y>.67||p.image.y>.55)continue;
    return {rest:c,otherRest:d};
  }
}

/** Several measured already-open arms return downward together during
 * a squat/standing transition. Require absolute wrist travel, not solely
 * shoulder-normalized rotation, and retreat in both metric streams. */
export function bilateralLongLoweringVeto(frames:readonly Observation[]){
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||i>0&&
    (f.at-frames[i-1].at<45||f.at-frames[i-1].at>90)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<50||t-src[i-1]!>85)))return false;
  const span=frames[0].arms.left?.screenSpan??0;
  if(span<.16||span>.32)return false;
  let direction=0;
  return BODY_SIDES.every(side=>{
    const a=frames.map(f=>f.arms[side]);
    if(a.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.78||
      x.screenSpan<span*.88||x.screenSpan>span*1.18||x.elbow<117||x.projectedElbow<105||
      x.reach<1.15||x.image.y<.48||x.metric.y<.78))return false;
    const [first,,,last]=a as Arm[];
    const dx=last.rawWrist!.x-first.rawWrist!.x,dy=last.rawWrist!.y-first.rawWrist!.y;
    if(!direction)direction=Math.sign(dx);
    return direction!==0&&dx*direction>=.42*span&&dy>=.17*span&&
      Math.hypot(last.rawShoulder!.x-first.rawShoulder!.x,last.rawShoulder!.y-first.rawShoulder!.y)<=.16*span&&
      last.elbow>=129&&last.projectedElbow>=129&&last.metric.y>=1.20&&last.metric.y-first.metric.y>=.30&&
      last.image.y-first.image.y>=.19&&last.metric.z-first.metric.z>=.36&&
      last.metric.z>-.39&&last.reach-first.reach<=.20&&
      (a as Arm[]).slice(1).every((x,i)=>x.rawWrist!.x*direction>=a[i]!.rawWrist!.x*direction-.012&&
        x.rawWrist!.y>=a[i]!.rawWrist!.y-.005&&x.metric.z>=a[i]!.metric.z-.03);
  });
}

/** A delayed candidate may arrive one frame after an established
 * lowering proof, but only while BOTH measured arms continue the same
 * return. The original four-frame proof is not reconstructed after prune. */
export function continuedBilateralLoweringVeto(previous:readonly Observation[],now:Observation){
  if(now.sourceInvalid||!bilateralLongLoweringVeto(previous))return false;
  const last=previous[3];
  if(now.at-last.at<45||now.at-last.at>92||
    (now.sourceAt!==undefined||last.sourceAt!==undefined)&&
    (now.sourceAt===undefined||last.sourceAt===undefined||now.sourceAt-last.sourceAt<50||now.sourceAt-last.sourceAt>85))return false;
  return BODY_SIDES.every(hand=>{
    const prev=last.arms[hand],cur=now.arms[hand],start=previous[0].arms[hand];
    if(!measuredArmGeometry(prev)||!measuredArmGeometry(cur)||!measuredArmGeometry(start))return false;
    const dir=Math.sign(prev.rawWrist!.x-start.rawWrist!.x);
    return dir!==0&&cur.elbow>=prev.elbow-1&&cur.projectedElbow>=prev.projectedElbow-1&&cur.metric.y>=prev.metric.y-.035&&
      cur.metric.z>=prev.metric.z+.035&&cur.rawWrist!.x*dir>=prev.rawWrist!.x*dir&&
      cur.rawWrist!.y>=prev.rawWrist!.y-.005&&cur.rawShoulder!.y>=prev.rawShoulder!.y-.015;
  });
}

/** Both nearly straight arms follow a rising torso. Shoulder-relative
 * coordinates drift even though both observed wrists move upward, less
 * than the shoulders, with little independent lateral travel. */
export function bilateralTorsoRiseVeto(frames:readonly Observation[]){
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||i>0&&
    (f.at-frames[i-1].at<45||f.at-frames[i-1].at>92)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&
    (t-src[i-1]!<50||t-src[i-1]!>85)))return false;
  const span=frames[0].arms.left?.screenSpan??0;
  if(span<.16||span>.28)return false;
  const dir=Math.sign(frames[0].arms.left?.image.x??0);
  return BODY_SIDES.every(side=>{
    const values=frames.map(f=>f.arms[side]);
    if(values.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.78||
      x.screenSpan<span*.90||x.screenSpan>span*1.12||x.elbow<118||x.projectedElbow<90||x.reach<1.30||
      x.image.x*dir<.90||x.image.y<0||x.image.y>.48))return false;
    const [a,,,p]=values as Arm[];
    const shoulderRise=a.rawShoulder!.y-p.rawShoulder!.y,wristRise=a.rawWrist!.y-p.rawWrist!.y;
    return shoulderRise>=.28*span&&wristRise>=.12*span&&shoulderRise-wristRise>=.10*span&&
      Math.abs(p.rawWrist!.x-a.rawWrist!.x)<=.20*span&&
      Math.abs(p.rawShoulder!.x-a.rawShoulder!.x)<=.14*span&&
      p.image.y-a.image.y>=.12&&p.metric.y-a.metric.y>=.17&&
      Math.abs(p.image.x-a.image.x)<=.28&&a.metric.z-p.metric.z<=.20&&p.reach-a.reach<=.20&&
      (values as Arm[]).slice(1).every((x,i)=>x.rawShoulder!.y<=values[i]!.rawShoulder!.y+.004&&
        x.rawWrist!.y<=values[i]!.rawWrist!.y+.004);
  });
}

/** Ordinary low arm opening: both long forearms spread away from
 * each other, near waist height, with no forward depth drive.
 * Confine this to the weak, measured, synchronized opening wave. */
export function pairedLowOutwardOpeningVeto(frames:readonly Observation[]){
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||i>0&&
    (f.at-frames[i-1].at<45||f.at-frames[i-1].at>92)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&
    (t-src[i-1]!<50||t-src[i-1]!>85)))return false;
  const span=frames[0].arms.left?.screenSpan??0;
  if(span<.24||span>.34)return false;
  return BODY_SIDES.every(side=>{
    const v=frames.map(f=>f.arms[side]),opp=side==='left'?'right':'left';
    if(v.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.60||x.segments!.confidence>.82||
      x.screenSpan<span*.91||x.screenSpan>span*1.12||x.elbow<105||x.projectedElbow<115||
      x.metric.y<.88||x.metric.y>1.12||x.metric.z<-.39||x.metric.z>-.16))return false;
    const [a,,,p]=v as Arm[],q=frames[0].arms[opp];
    if(!measuredArmGeometry(q))return false;
    const sign=Math.sign(a.rawShoulder!.x-q.rawShoulder!.x);
    return sign!==0&&(p.rawWrist!.x-a.rawWrist!.x)*sign>=.27*span&&
      (p.metric.x-a.metric.x)*(side==='left'?1:-1)>=.32&&
      Math.abs(p.rawWrist!.y-a.rawWrist!.y)<=.07*span&&
      Math.abs(p.rawShoulder!.x-a.rawShoulder!.x)<=.10*span&&
      Math.abs(p.rawShoulder!.y-a.rawShoulder!.y)<=.06*span&&
      p.elbow-a.elbow>=15&&p.projectedElbow-a.projectedElbow>=35&&p.elbow>=125&&p.projectedElbow>=150&&
      p.metric.z>=a.metric.z-.03&&Math.abs(p.metric.y-a.metric.y)<=.10&&p.reach-a.reach<=.16;
  });
}

/** Low confidence, almost vertical, already-extended arm near the
 * lower edge. A narrow shoulder denominator expands as the person/camera
 * moves; neither the real wrist nor the depth shows a new forward strike.
 * Refuse only when the recent actual measurements establish this. */
export function lowEdgeArmTranslationVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||i>0&&
    (f.at-frames[i-1].at<15||f.at-frames[i-1].at>52)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&
      (t-src[i-1]!<30||t-src[i-1]!>36)))return false;
  const other=side==='left'?'right':'left';
  const v=frames.map(f=>f.arms[side]);const opp=frames.map(f=>f.arms[other]);
  if(v.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.45||x.segments!.confidence>.84||
    x.screenSpan<.075||x.screenSpan>.17||x.borderY<.85||x.elbow<135||x.projectedElbow<140||
    x.metric.y<1.14||x.metric.z<-.46||x.metric.z>.05||x.image.y<2.75))return false;
  const [a,b,c,p]=v as Arm[],span=a.screenSpan;
  if(p.elbow<160||p.projectedElbow<155||p.reach-b.reach<.26||p.metric.y-b.metric.y<.30||
    p.metric.z<a.metric.z-.035||p.metric.z<c.metric.z-.035)return false;
  const pairedReappearance=(v as Arm[]).every(x=>x.borderY>=.885&&x.metric.z>=-.44)&&!opp[0]&&!opp[1]&&measuredArmGeometry(opp[2])&&measuredArmGeometry(opp[3])&&
    opp[2].segments!.confidence>=.80&&opp[3].segments!.confidence>=.80&&
    p.segments!.confidence<=.58&&p.screenSpan>=span*1.30&&
    Math.abs(p.rawWrist!.y-a.rawWrist!.y)<=.17*span&&
    Math.abs((p.rawWrist!.x-a.rawWrist!.x)-(p.rawShoulder!.x-a.rawShoulder!.x))<=.10*span&&
    Math.abs((p.rawWrist!.x-c.rawWrist!.x)-(p.rawShoulder!.x-c.rawShoulder!.x))<=.10*span;
  const lateReappearance=!opp[0]&&!opp[1]&&!opp[2]&&measuredArmGeometry(opp[3])&&
    opp[3].segments!.confidence>=.83&&p.segments!.confidence<=.58&&p.screenSpan>=span*1.40&&
    [b,c,p].every(x=>x.borderY>=.89)&&
    Math.abs(p.rawWrist!.x-b.rawWrist!.x)<=.15*span&&Math.abs(p.rawWrist!.y-b.rawWrist!.y)<=.10*span&&
    Math.abs(p.rawShoulder!.x-b.rawShoulder!.x)<=.10*span&&p.metric.z-b.metric.z>=.15;
  const soloDropping=(v as Arm[]).every(x=>x.borderY>=.885&&x.metric.z>=-.44)&&opp.every(x=>!x)&&p.borderY>=.96&&p.segments!.confidence>=.76&&
    p.rawWrist!.y-c.rawWrist!.y>=.40*span&&p.rawShoulder!.y<=c.rawShoulder!.y+.005&&
    Math.abs(p.rawWrist!.x-c.rawWrist!.x)<=.17*span&&p.metric.z>=-.19&&p.metric.y>=1.50;
  return pairedReappearance||lateReappearance||soloDropping;
}

/** At a fast cadence a low, swinging exercise arm can acquire a
 * false close-mode depth pulse while both wrists and shoulders actually
 * rise together. The active projected elbow collapses instead of opening,
 * and the other elbow folds. Do not reserve a real high/independent punch. */
export function closeLowSynchronizedRise(frames:readonly Observation[],side:Side):Arm|undefined{
  if(frames.length!==5||frames.some((f,i)=>f.sourceInvalid||i>0&&
    (f.at-frames[i-1].at<20||f.at-frames[i-1].at>48)))return;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&
    (t-src[i-1]!<30||t-src[i-1]!>36)))return;
  const other=side==='left'?'right':'left';
  const v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  if(v.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.96||x.screenSpan<.32||x.screenSpan>.42||
    x.metric.y<.63||x.image.y<.52)||
    o.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.73||x.metric.y<.45||x.image.y<.32))return;
  const [a,,,,p]=v as Arm[],[b,,,,q]=o as Arm[],span=a.screenSpan;
  if(a.elbow<88||a.elbow>107||a.projectedElbow<80||p.elbow-a.elbow<20||p.projectedElbow>38||
    a.projectedElbow-p.projectedElbow<45||p.reach-a.reach>.12||p.reach-a.reach<-.06||
    a.metric.z-p.metric.z<.42||a.metric.y-p.metric.y<.21||
    b.elbow-q.elbow<18||q.projectedElbow>15||b.metric.y-q.metric.y<.12||
    Math.abs(q.metric.z-b.metric.z)>.11||
    a.rawWrist!.y-p.rawWrist!.y<.55*span||b.rawWrist!.y-q.rawWrist!.y<.26*span||
    a.rawShoulder!.y-p.rawShoulder!.y<.19*span||b.rawShoulder!.y-q.rawShoulder!.y<.19*span||
    Math.abs(p.rawShoulder!.x-a.rawShoulder!.x)>.09*span||Math.abs(q.rawShoulder!.x-b.rawShoulder!.x)>.09*span||
    Math.abs(p.rawWrist!.x-a.rawWrist!.x)>.32*span||Math.abs(q.rawWrist!.x-b.rawWrist!.x)>.21*span)return;
  return a;
}

/** A high guard lowers while a side turn collapses shoulder span.
 * The peak has unchanged depth and shorter reach, and the measured
 * wrist descends to the shoulder. At the alleged hook the counterpart
 * is weak or absent, rather than a corroborated new strike. */
export function closeHighGuardScaleReturn(peak:Arm,rest:Arm,frames:readonly Observation[],side:Side){
  if(!measuredArmGeometry(peak)||!measuredArmGeometry(rest)||frames.length!==4||
    frames.some((f,i)=>f.sourceInvalid||i>0&&(f.at-frames[i-1].at<20||f.at-frames[i-1].at>48)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<30||t-src[i-1]!>36)))return false;
  const other=side==='left'?'right':'left',span=rest.screenSpan;
  if(span<.27||span>.35||peak.screenSpan<.10||peak.screenSpan/span>.45||
    rest.metric.y>-.45||rest.image.y>-.85||rest.elbow>112||peak.elbow>110||peak.projectedElbow>105||
    peak.reach-rest.reach>-.14||Math.abs(peak.metric.z-rest.metric.z)>.12||
    peak.rawWrist!.y-rest.rawWrist!.y<.95*span||peak.rawWrist!.y-peak.rawShoulder!.y>.14*span||
    peak.rawWrist!.y-peak.rawShoulder!.y<-.10*span)return false;
  return frames.every(f=>{
    const a=f.arms[side],b=f.arms[other];
    return measuredArmGeometry(a)&&a.segments!.confidence>=.90&&
      a.screenSpan<span*.57&&a.elbow<=110&&a.projectedElbow<=105&&
      a.reach<=rest.reach-.08&&a.metric.z>=rest.metric.z-.13&&
      a.rawWrist!.y>=rest.rawWrist!.y+.85*span&&(!b||measuredArmGeometry(b)&&b.segments!.confidence<=.54);
  })&&!frames[3].arms[other];
}

/** A nearly out-of-picture, unpaired hand drops with the shoulder in
 * a narrow crop. Its projected angle fluctuates but the low glove never
 * returns upward or drives forward during the observed hook candidate. */
export function isolatedBottomDropHookVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||i>0&&(f.at-frames[i-1].at<20||f.at-frames[i-1].at>48)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<30||t-src[i-1]!>36)))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]);
  if(frames.some(f=>f.arms[other])||v.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.88||
    x.screenSpan<.075||x.screenSpan>.10||x.borderY<.89||x.image.y<5.0||x.metric.y<1.2||
    x.elbow<110||x.projectedElbow<90))return false;
  const [a,b,c,p]=v as Arm[],span=a.screenSpan;
  return p.borderY>=.96&&p.rawWrist!.y-a.rawWrist!.y>=.65*span&&
    p.rawShoulder!.y-a.rawShoulder!.y>=1.10*span&&Math.abs(p.rawShoulder!.x-a.rawShoulder!.x)<=.10*span&&
    p.metric.z>=-.25&&p.metric.z-b.metric.z>=.18&&p.metric.z-c.metric.z>=.035&&
    p.reach-b.reach<=-.20&&p.projectedElbow>=c.projectedElbow+12&&
    (v as Arm[]).slice(1).every((x,i)=>x.rawWrist!.y>=v[i]!.rawWrist!.y-.004&&x.rawShoulder!.y>=v[i]!.rawShoulder!.y-.004);
}

/** A newly reacquired guard can produce a phantom horizontal arc
 * from an older reference. Four measured nearly collinear folded
 * forearms, stationary active wrist relative to its shoulder, and
 * retreating world reach/depth contradict a new hook. */
export function foldedGuardPlateauHookVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||i>0&&(f.at-frames[i-1].at<15||f.at-frames[i-1].at>52)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<30||t-src[i-1]!>36)))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  if([...v,...o].some(a=>!measuredArmGeometry(a)||a.segments!.confidence<.90||
    a.screenSpan<.145||a.screenSpan>.22||a.elbow<78||a.elbow>99||a.projectedElbow>7||
    Math.abs(a.image.x)>.16||Math.abs(a.image.y)>.30||Math.abs(a.metric.y)>.20))return false;
  const [a,,,p]=v as Arm[],[b,,,q]=o as Arm[],span=a.screenSpan;
  return Math.abs(p.rawWrist!.x-a.rawWrist!.x)<=.08*span&&Math.abs(p.rawWrist!.y-a.rawWrist!.y)<=.11*span&&
    Math.abs((p.rawWrist!.x-a.rawWrist!.x)-(p.rawShoulder!.x-a.rawShoulder!.x))<=.065*span&&
    Math.abs((p.rawWrist!.y-a.rawWrist!.y)-(p.rawShoulder!.y-a.rawShoulder!.y))<=.065*span&&
    p.reach<=a.reach+.02&&p.metric.z>=a.metric.z+.02&&a.elbow>=92&&p.elbow>=90&&
    q.reach<=b.reach-.07&&q.metric.z>=b.metric.z+.06;
}

/** After returning to guard, two folded arms can recenter together.
 * An older reference makes the small across-shoulder travel look like a
 * hook/straight. Require a recent, complete bilateral measured return,
 * no projected opening, no independent forward drive and very limited
 * reach change. A real punch remains free to leave that compact guard. */
export function bilateralFoldedRecenterVeto(a:Arm,old:Arm,frames:readonly Observation[],side:Side){
  if(!measuredArmGeometry(a)||!measuredArmGeometry(old)||frames.length!==4||
    frames.some((f,i)=>f.sourceInvalid||i>0&&(f.at-frames[i-1].at<15||f.at-frames[i-1].at>52)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<30||t-src[i-1]!>36)))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  if(v.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.83||x.screenSpan<.145||x.screenSpan>.20||
    x.elbow>100||x.projectedElbow>50||Math.abs(x.image.y)>.31||Math.abs(x.metric.y)>.30)||
    o.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.72||x.elbow>101||
    x.projectedElbow>51||Math.abs(x.image.y)>.38||Math.abs(x.metric.y)>.30))return false;
  const [b,,,p]=o as Arm[],span=old.screenSpan;
  return span>=.145&&span<=.20&&old.elbow<=84&&a.elbow<=95&&
    a.projectedElbow<=30&&a.projectedElbow-old.projectedElbow<=2&&
    a.reach-old.reach<=.12&&old.metric.z-a.metric.z<=.16&&
    a.metric.y-old.metric.y>=.08&&Math.abs(a.image.x)<=.37&&
    Math.abs(a.image.y)<=.13&&a.headScreen<=.66&&Math.abs(old.image.y)<=.28&&
    Math.abs(a.rawWrist!.x-old.rawWrist!.x)<=.47*span&&Math.abs(a.rawWrist!.y-old.rawWrist!.y)<=.34*span&&
    Math.abs(a.rawShoulder!.x-old.rawShoulder!.x)<=.20*span&&
    Math.abs(b.image.x)-Math.abs(p.image.x)>=.05&&b.projectedElbow>=p.projectedElbow+3&&
    a.elbow-old.elbow<=18&&Math.abs(a.image.x)-Math.abs(old.image.x)<=.10;
}

/** A stationary compact glove can inherit a world-depth/reach pulse
 * as the other folded hand recenters. Actual wrist/shoulder movement
 * stays tiny while both projected elbows remain almost collinear.
 * This veto requires all four observed frames, not a pose guess. */
export function bilateralStaticFoldedPulseVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||i>0&&(f.at-frames[i-1].at<15||f.at-frames[i-1].at>52)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<30||t-src[i-1]!>36)))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  if([...v,...o].some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.90||
    x.screenSpan<.145||x.screenSpan>.20||x.elbow>99||x.projectedElbow>7||Math.abs(x.image.x)>.16||
    Math.abs(x.image.y)>.25||Math.abs(x.metric.y)>.22))return false;
  const [a,,,p]=v as Arm[],[b,,,q]=o as Arm[],span=a.screenSpan;
  return p.elbow-a.elbow>=10&&p.reach-a.reach>=.17&&a.metric.z-p.metric.z>=.16&&
    Math.abs(p.projectedElbow-a.projectedElbow)<=5&&
    Math.hypot(p.rawWrist!.x-a.rawWrist!.x,p.rawWrist!.y-a.rawWrist!.y)<=.12*span&&
    Math.hypot(p.rawShoulder!.x-a.rawShoulder!.x,p.rawShoulder!.y-a.rawShoulder!.y)<=.14*span&&
    Math.abs((p.rawWrist!.x-a.rawWrist!.x)-(p.rawShoulder!.x-a.rawShoulder!.x))<=.06*span&&
    Math.abs((p.rawWrist!.y-a.rawWrist!.y)-(p.rawShoulder!.y-a.rawShoulder!.y))<=.13*span&&
    Math.abs(q.metric.z-b.metric.z)<=.07&&Math.abs(q.reach-b.reach)<=.05&&
    Math.abs(q.projectedElbow-b.projectedElbow)<=5&&q.elbow<=92;
}

/** A high blocking forearm is held above its own shoulder during a
 * torso turn. Four real points establish the wrist is still high and
 * the other weakly observed arm hangs low, with no new forward drive. */
export function highGuardTurnStraightVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||i>0&&(f.at-frames[i-1].at<15||f.at-frames[i-1].at>52)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<30||t-src[i-1]!>36)))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  if(v.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.95||x.screenSpan<.23||x.screenSpan>.30||
    x.elbow>118||x.projectedElbow>67||x.image.y>-1.10||x.metric.y>-.50||x.rawShoulder!.y-x.rawWrist!.y<.29)||
    o.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.58||x.segments!.confidence>.71||
    x.image.y<.40||x.metric.y<.22||x.reach>.83))return false;
  const [a,,,p]=v as Arm[],[b,,,q]=o as Arm[],span=a.screenSpan;
  return p.reach-a.reach<=.08&&a.metric.z-p.metric.z<=.09&&
    p.elbow-a.elbow<=16&&Math.abs(p.projectedElbow-a.projectedElbow)<=6&&
    Math.abs(p.rawWrist!.x-a.rawWrist!.x)<=.18*span&&Math.abs(p.rawShoulder!.x-a.rawShoulder!.x)<=.07*span&&
    Math.abs(p.rawWrist!.y-a.rawWrist!.y)<=.09*span&&Math.abs(p.rawShoulder!.y-a.rawShoulder!.y)<=.035*span&&
    Math.abs(q.rawWrist!.x-b.rawWrist!.x)<=.09*span&&Math.abs(q.rawWrist!.y-b.rawWrist!.y)<=.06*span&&
    Math.abs(q.metric.z-b.metric.z)<=.09;
}

/** A lone visible folded hand follows its own shoulder as a side-on
 * view opens. The relative wrist position stays almost fixed while the
 * apparent scale grows, and the hand moves DOWN and retreats in depth. */
export function loneGuardPanStraightVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||i>0&&(f.at-frames[i-1].at<15||f.at-frames[i-1].at>52)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<30||t-src[i-1]!>36)))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]);
  if(frames.some(f=>f.arms[other])||v.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.84||x.segments!.confidence>.90||
    x.screenSpan<.075||x.screenSpan>.18||x.elbow<76||x.elbow>106||x.projectedElbow<54||x.projectedElbow>78||
    x.reach<1.0||x.reach>1.17||Math.abs(x.image.x)<1.5||x.image.y<-.28||x.image.y>.10))return false;
  const [a,,,p]=v as Arm[],span=a.screenSpan;
  const sx=(x:Arm)=>x.rawWrist!.x-x.rawShoulder!.x;
  return p.screenSpan>=1.45*span&&p.reach-a.reach<=.055&&p.metric.z-a.metric.z>=.10&&
    Math.abs(p.rawWrist!.x-a.rawWrist!.x)>=.40*span&&Math.abs(p.rawShoulder!.x-a.rawShoulder!.x)>=.55*span&&
    Math.abs(sx(p)-sx(a))<=.22*span&&p.rawWrist!.y-a.rawWrist!.y>=.26*span&&
    Math.abs(p.rawShoulder!.y-a.rawShoulder!.y)<=.08*span&&
    p.image.y-a.image.y>=.23&&p.metric.y-a.metric.y>=.10&&
    (v as Arm[]).slice(1).every((x,i)=>x.metric.z>=v[i]!.metric.z-.015);
}

/** A body bounce moves the shoulders and guarded gloves together.
 * Do not confuse the shared vertical image motion with a new strike:
 * the ascent must actually retreat in world depth, while the descent
 * requires both folded elbows and a shared world reach/depth pulse.
 * These are separate physical proofs, and never use inferred joints. */
export function guardedBilateralBounceVeto(frames:readonly Observation[],side:Side,kind:'uppercut'|'punch'){
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||i>0&&(f.at-frames[i-1].at<15||f.at-frames[i-1].at>52)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<30||t-src[i-1]!>36)))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  if([...v,...o].some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.77||
    x.screenSpan<.145||x.screenSpan>.19||x.elbow>102||x.projectedElbow>51))return false;
  const [a,,,p]=v as Arm[],[b,,,q]=o as Arm[],span=a.screenSpan;
  const wy=(x:Arm,y:Arm)=>y.rawWrist!.y-x.rawWrist!.y,sy=(x:Arm,y:Arm)=>y.rawShoulder!.y-x.rawShoulder!.y;
  const wx=(x:Arm,y:Arm)=>y.rawWrist!.x-x.rawWrist!.x,sx=(x:Arm,y:Arm)=>y.rawShoulder!.x-x.rawShoulder!.x;
  if(Math.abs(sy(a,p)-sy(b,q))>.20*span||Math.abs(wx(a,p)-sx(a,p))>.13*span||
    Math.abs(wy(a,p)-sy(a,p))>.22*span)return false;
  if(kind==='uppercut')return sy(a,p)<=-.35*span&&sy(b,q)<=-.20*span&&
    wy(a,p)<=-.45*span&&wy(b,q)<=-.35*span&&Math.abs(wx(a,p))<=.16*span&&
    a.image.y>=.30&&p.image.y>=.12&&p.metric.z-a.metric.z>=.18&&p.reach-a.reach<=-.18&&
    q.metric.z-b.metric.z>=.23&&q.reach-b.reach<=-.15&&
    (v as Arm[]).slice(1).every((x,i)=>x.metric.z>=v[i]!.metric.z-.02);
  return (v as Arm[]).every(x=>x.projectedElbow<=12&&x.segments!.confidence>=.95&&x.image.y>=.35)&&
    sy(a,p)>=.30*span&&sy(b,q)>=.30*span&&wy(a,p)>=.35*span&&wy(b,q)>=.18*span&&
    Math.abs(wx(a,p))<=.10*span&&Math.abs(wx(b,q))<=.08*span&&Math.abs(wy(b,q)-sy(b,q))<=.19*span&&
    p.metric.y-a.metric.y>=.15&&p.reach-a.reach>=.23&&q.reach-b.reach>=.19&&
    a.metric.z-p.metric.z>=.16&&b.metric.z-q.metric.z>=.27&&
    Math.abs(p.projectedElbow-a.projectedElbow)<=4&&Math.abs(q.projectedElbow-b.projectedElbow)<=8;
}

/** The far low glove can unfold almost a straight projected line
 * during the same upward body bounce. Its actual reach is unchanged
 * from the beginning and its depth retreats, not advances. */
export function risingBounceLowUnfoldVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||i>0&&(f.at-frames[i-1].at<15||f.at-frames[i-1].at>52)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<30||t-src[i-1]!>36)))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  if(v.some((x,i)=>!measuredArmGeometry(x)||x.segments!.confidence<.95||x.screenSpan<.15||x.screenSpan>.18||
    (i<3&&(x.elbow>80||x.projectedElbow>30)))||
    o.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.76||x.elbow>96||x.projectedElbow>51))return false;
  const [a,,,p]=v as Arm[],[b,,,q]=o as Arm[],span=a.screenSpan;
  const wy=(x:Arm,y:Arm)=>y.rawWrist!.y-x.rawWrist!.y,sy=(x:Arm,y:Arm)=>y.rawShoulder!.y-x.rawShoulder!.y;
  return p.projectedElbow>=145&&p.elbow>=120&&a.image.y>=.85&&p.image.y>=.80&&
    p.reach-a.reach<=.09&&p.metric.z-a.metric.z>=.32&&p.metric.y-a.metric.y>=0&&
    sy(a,p)<=-.35*span&&sy(b,q)<=-.48*span&&wy(a,p)<=-.35*span&&wy(b,q)<=-.65*span&&
    Math.abs(wy(a,p)-sy(a,p))<=.06*span&&Math.abs(wy(b,q)-sy(b,q))<=.24*span&&
    q.metric.z-b.metric.z>=-.04&&q.reach<=b.reach-.04;
}

/** The torso can translate vertically during a guarded exercise bounce.
 * Independently measured hips and shoulders must move together, and the
 * active glove must remain folded and attached to its own shoulder.
 * The opposite arm is not reserved: genuine independent travel remains free.
 * Use only observed samples, including a single skipped source frame. */
export function torsoTranslatedGuardVeto(frames:readonly Observation[],side:Side,kind:'punch'|'uppercut'){
  if(frames.length<4||frames.length>6||frames.some((f,i)=>f.sourceInvalid||i>0&&
    (f.at-frames[i-1].at<12||f.at-frames[i-1].at>120)))return false;
  const elapsed=frames[frames.length-1].at-frames[0].at;if(elapsed<90||elapsed>230)return false;
  const src=frames.map(f=>f.sourceAt);
  const gaps=src.slice(1).map((t,i)=>t===undefined||src[i]===undefined?Infinity:t-src[i]!);
  const sparse=src.some(t=>t!==undefined)&&gaps.some(g=>g>69);
  if(src.some(t=>t!==undefined)&&(src.some(t=>t===undefined)||gaps.some(g=>g<28||g>105)||sparse&&(frames.length<5||gaps.filter(g=>g>69).length!==1||gaps.some(g=>g>69&&g<95))))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  const measured=(x:Arm|undefined):x is Arm=>measuredArmGeometry(x)&&!!x.hipImage&&Number.isFinite(x.hipImage.y)&&
    x.segments!.confidence>=.72&&x.screenSpan>=.135&&x.screenSpan<=.21;
  if(v.some(x=>!measured(x)||x.elbow>110||x.projectedElbow>66||x.image.y<-.10||x.image.y>.90)||
    o.some(x=>!measured(x)))return false;
  const a=v[0]!,p=v[v.length-1]!,b=o[0]!,q=o[o.length-1]!,span=a.screenSpan;
  const outward=Math.sign(p.rawShoulder!.x-q.rawShoulder!.x);
  if(!outward||p.image.x*outward<.04||a.image.x*outward<-.12)return false;
  const wy=(x:Arm,y:Arm)=>(y.rawWrist!.y-x.rawWrist!.y)/span,sy=(x:Arm,y:Arm)=>(y.rawShoulder!.y-x.rawShoulder!.y)/span;
  const wx=(x:Arm,y:Arm)=>(y.rawWrist!.x-x.rawWrist!.x)/span,sx=(x:Arm,y:Arm)=>(y.rawShoulder!.x-x.rawShoulder!.x)/span;
  const hy=(x:Arm)=>x.rawWrist!.y-x.hipImage!.y*x.screenSpan;
  const h1=(hy(p)-hy(a))/span,h2=(hy(q)-hy(b))/span,s1=sy(a,p),s2=sy(b,q),d=Math.sign(s1);
  if(!d||s1*d<.32||s2*d<.30||h1*d<.19||h2*d<.19||
    Math.abs(s1-s2)>.22||Math.abs(h1-h2)>.12||
    Math.abs(s1-h1)>.32||Math.abs(s2-h2)>.32||
    Math.abs(wx(a,p)-sx(a,p))>.22||Math.abs(wy(a,p)-s1)>.36||
    wy(a,p)*d<.18)return false;
  // Actual shoulder and hip steps remain directionally consistent.
  // A turn, crouch reversal or independently thrown arm is not this proof.
  if(v.some((x,i)=>i>0&&((x!.rawShoulder!.y-v[i-1]!.rawShoulder!.y)*d<-.07*span||
    (hy(x!)-hy(v[i-1]!))*d<-.07*span))||
    o.some((x,i)=>i>0&&((x!.rawShoulder!.y-o[i-1]!.rawShoulder!.y)*d<-.07*span||
    (hy(x!)-hy(o[i-1]!))*d<-.07*span)))return false;
  if(sparse&&(!o.every(x=>x!.elbow<=105&&x!.projectedElbow<=55)||v.some(x=>x!.image.y<.02)))return false;
  if(d<0)return p.metric.y>=-.08&&p.reach-a.reach<=.15&&a.metric.z-p.metric.z<=.19&&
    Math.abs(p.projectedElbow-a.projectedElbow)<=25&&p.elbow-a.elbow<=30;
  return kind==='punch'&&v.every(x=>x!.image.y>=.02)&&p.elbow<=102&&p.projectedElbow<=48&&p.metric.y-a.metric.y>=-.15&&
    wy(b,q)>=.18&&
    (o.every(x=>x!.projectedElbow<=60&&x!.elbow<=110)||q.metric.z-b.metric.z>=-.03)&&
    Math.abs(p.projectedElbow-a.projectedElbow)<=(Math.abs(wy(a,p)-s1)<=.045&&Math.abs(h1-h2)<=.045&&p.projectedElbow<=48?22:18);
}

/** During low guard bouncing/turning, an elbow association can flip from
 * folded to a long, outward line and back in a single measured sequence.
 * Reject the purported straight only if the real excursion is away from
 * the midline and below the shoulder, with no independent forward proof.
 * Require the other arm to remain recognizably folded. */
export function lowGuardOutwardAssociationVeto(frames:readonly Observation[],side:Side){
  if(frames.length<4||frames.length>6||frames.some((f,i)=>f.sourceInvalid||i>0&&
    (f.at-frames[i-1].at<12||f.at-frames[i-1].at>120)))return false;
  const elapsed=frames[frames.length-1].at-frames[0].at;if(elapsed<85||elapsed>230)return false;
  const src=frames.map(f=>f.sourceAt),gaps=src.slice(1).map((t,i)=>t===undefined||src[i]===undefined?Infinity:t-src[i]!);
  if(src.some(t=>t!==undefined)&&(src.some(t=>t===undefined)||gaps.some(g=>g<28||g>105)||
    gaps.filter(g=>g>69).length>1||gaps.some(g=>g>69&&g<95)))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  if(v.some(x=>!measuredArmGeometry(x)||!x.hipImage||x.segments!.confidence<.94||x.screenSpan<.135||x.screenSpan>.21)||
    o.some(x=>!measuredArmGeometry(x)||!x.hipImage||x.segments!.confidence<.72||x.segments!.confidence>.91||
      x.elbow>110||x.projectedElbow>66||x.image.y<-.15||x.image.y>.64||Math.abs(x.image.x)>.68))return false;
  const p=v[v.length-1]!,q=o[o.length-1]!,sign=Math.sign(p.rawShoulder!.x-q.rawShoulder!.x);
  if(!sign||p.image.y<.45||p.metric.y<.32)return false;
  for(let i=0;i<v.length-1;i++){
    const a=v[i]!,b=o[i]!;
    if(a.projectedElbow>65||a.elbow>112||a.image.y<.18||a.image.y>.95||
      Math.abs(q.image.x-b.image.x)>.15||p.metric.z-a.metric.z<-.055)continue;
    const out=(p.image.x-a.image.x)*sign;
    // A low, outward extension while depth retreats, including a
    // visibly low return from a more extreme earlier peak.
    const peak=v.slice(i+1).find(x=>x!.projectedElbow>=100&&x!.elbow>=115&&
      x!.metric.z-a.metric.z>=.08&&x!.image.y>=.58&&x!.metric.y-a.metric.y>=.14&&
      (x!.image.x-a.image.x)*sign>=.20);
    if(peak&&p.image.x*sign>=.20&&out>=.08&&
      (p.metric.z-a.metric.z>=.08||p.reach-a.reach<=.12)&&
      (p.projectedElbow>=100||p.projectedElbow<=55))return true;
    // Smaller opening pulse: the wrist remains low and goes outwards
    // without increasing reach; the apparent extension is not a punch.
    if(p.projectedElbow>=100&&p.elbow>=115&&p.image.x*sign>=.50&&out>=.16&&
      p.reach-a.reach<=.12&&p.metric.z-a.metric.z>=-.035&&
      p.image.y>=.50&&p.metric.y-a.metric.y>=-.10)return true;
    if(p.projectedElbow<=30&&p.elbow>=110&&out>=.30&&p.image.y>=.50&&p.metric.y-a.metric.y>=.20&&
      p.metric.z-a.metric.z>=.19&&p.reach-a.reach<=.30)return true;
  }
  return false;
}

/** At genuine 15 FPS, hands resting beside the waist can appear to
 * reach when the shoulder reference turns. Normalize the two actual
 * wrist-to-hip offsets by reconstructed observed torso height, rather
 * than the rapidly changing projected shoulder width. */
export function observedWaistTorsoTurnVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||i>0&&
    (f.at-frames[i-1].at<35||f.at-frames[i-1].at>95)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<60||t-src[i-1]!>72)))return false;
  if(!src.some(t=>t!==undefined)&&frames.some((f,i)=>i>0&&(f.at-frames[i-1].at<55||f.at-frames[i-1].at>80)))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  const offset=(a:Arm)=>({x:a.hipImage!.x*a.screenSpan,y:a.hipImage!.y*a.screenSpan});
  const torso=(a:Arm)=>a.rawWrist!.y-offset(a).y-a.rawShoulder!.y;
  const valid=(a:Arm|undefined,own:boolean):a is Arm=>measuredArmGeometry(a)&&!!a.hipImage&&
    Number.isFinite(a.hipImage.x)&&Number.isFinite(a.hipImage.y)&&a.segments!.confidence>=(own?.87:.60)&&
    a.screenSpan>=.065&&a.screenSpan<=.24&&torso(a)>=.12&&torso(a)<=.27&&
    Math.abs(offset(a).x)<=.55*torso(a)&&offset(a).y<=-.15*torso(a)&&offset(a).y>=-.49*torso(a)&&a.image.y>=.45;
  if(v.some(a=>!valid(a,true))||o.some(a=>!valid(a,false)))return false;
  const [a,,,p]=v as Arm[],u=torso(a);
  if(p.metric.y<.65||Math.abs(p.rawShoulder!.x-a.rawShoulder!.x)<.20*u)return false;
  const bounded=(xs:Arm[])=>xs.every((x,i)=>i===0||
      Math.abs(offset(x).x-offset(xs[i-1]).x)<=.17*torso(xs[0])&&
      Math.abs(offset(x).y-offset(xs[i-1]).y)<=.16*torso(xs[0]))&&
    Math.abs(offset(xs[3]).x-offset(xs[0]).x)<=.28*torso(xs[0])&&
    Math.abs(offset(xs[3]).y-offset(xs[0]).y)<=.20*torso(xs[0]);
  return bounded(v as Arm[])&&bounded(o as Arm[])&&
    Math.abs(p.rawWrist!.x-a.rawWrist!.x)>=.15*u&&
    (p.rawWrist!.x-a.rawWrist!.x)*(p.rawShoulder!.x-a.rawShoulder!.x)>0&&
    Math.abs((p.rawWrist!.x-a.rawWrist!.x)-(p.rawShoulder!.x-a.rawShoulder!.x))<=.28*u;
}

/** Oblique high guard: a narrow projected shoulder width grows as a
 * torso turns. In the actual picture the glove remains high and compact
 * relative to the observed shoulder/hip, even as world reach surges. */
export function narrowHighGuardScalePulseVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||i>0&&
    (f.at-frames[i-1].at<35||f.at-frames[i-1].at>95)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<60||t-src[i-1]!>72)))return false;
  if(!src.some(t=>t!==undefined)&&frames.some((f,i)=>i>0&&(f.at-frames[i-1].at<55||f.at-frames[i-1].at>80)))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  const offset=(x:Arm)=>({x:x.hipImage!.x*x.screenSpan,y:x.hipImage!.y*x.screenSpan});
  const torso=(x:Arm)=>x.rawWrist!.y-offset(x).y-x.rawShoulder!.y;
  const valid=(x:Arm|undefined):x is Arm=>measuredArmGeometry(x)&&!!x.hipImage&&
    Number.isFinite(x.hipImage.x)&&Number.isFinite(x.hipImage.y)&&x.segments!.confidence>=.78&&
    x.screenSpan>=.065&&x.screenSpan<=.155&&torso(x)>=.13&&torso(x)<=.25;
  if(v.some(x=>!valid(x)||x.projectedElbow>47||x.elbow>(x.projectedElbow<=30&&torso(x)<.17?130:124)||x.image.y>.10||
      offset(x).y>-.90*torso(x))||o.some(x=>!valid(x)||offset(x).y>-.72*torso(x)))return false;
  const [a,,,p]=v as Arm[],[b,,,q]=o as Arm[],u=torso(a),min=Math.min(...(v as Arm[]).map(x=>x.screenSpan));
  const rel=(x:Arm,k:'x'|'y')=>x.rawWrist![k]-x.rawShoulder![k];
  const tightShortTorso=u<.17&&(v as Arm[]).every(x=>x.projectedElbow<=30)&&p.screenSpan>=1.10*min&&offset(p).y<=-1.1*torso(p);
  return (p.screenSpan>=1.25*min||tightShortTorso)&&a.metric.z-p.metric.z>=.23&&p.reach-a.reach>=.25&&
    p.image.y<-.03&&Math.abs(rel(p,'x')-rel(a,'x'))<=(tightShortTorso?.19:.14)*u&&Math.abs(rel(p,'y')-rel(a,'y'))<=.21*u&&
    Math.abs(offset(p).x-offset(a).x)<=.14*u&&Math.abs(offset(p).y-offset(a).y)<=.20*u&&
    Math.abs(torso(p)-u)<=.035&&Math.abs(torso(q)-torso(b))<=.035;
}

/** At sparse real-frame cadence an apparent world-reach surge can
 * occur on both arms while their actual wrists stay attached to their
 * shoulders. Require simultaneous measured depth/extension pulses
 * and the absence of independent image motion before vetoing. */
export function observedBilateralCompactDepthPulseVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||i>0&&(f.at-frames[i-1].at<35||f.at-frames[i-1].at>95)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<60||t-src[i-1]!>72)))return false;
  if(!src.some(t=>t!==undefined)&&frames.some((f,i)=>i>0&&(f.at-frames[i-1].at<55||f.at-frames[i-1].at>80)))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  const compact=(x:Arm|undefined):x is Arm=>measuredArmGeometry(x)&&!!x.hipImage&&x.segments!.confidence>=.94&&
    x.screenSpan>=.10&&x.screenSpan<=.19&&x.projectedElbow<=55&&x.image.y>=.02&&x.image.y<=.37;
  if(v.some(x=>!compact(x))||o.some(x=>!compact(x)))return false;
  const attached=(xs:Arm[])=>{
    const a=xs[0],p=xs[3],b=xs[2],span=a.screenSpan;
    const rel=(x:Arm,k:'x'|'y')=>x.rawWrist![k]-x.rawShoulder![k];
    const hip=(x:Arm,k:'x'|'y')=>x.hipImage![k]*x.screenSpan;
    return xs.every(x=>Math.abs(rel(x,'x')-rel(a,'x'))<=.10*span&&Math.abs(rel(x,'y')-rel(a,'y'))<=.09*span&&
        Math.abs(hip(x,'x')-hip(a,'x'))<=.12*span&&Math.abs(hip(x,'y')-hip(a,'y'))<=.10*span)&&
      p.reach-b.reach>=.14&&b.metric.z-p.metric.z>=.16&&p.elbow-b.elbow>=12&&
      Math.abs(p.projectedElbow-b.projectedElbow)<=12;
  };
  return attached(v as Arm[])&&attached(o as Arm[])&&Math.max(v[3]!.reach-v[2]!.reach,o[3]!.reach-o[2]!.reach)>=.22;
}

/** A bilateral guard lift at a measured, sparse frame rate is not an
 * uppercut: both real wrists rise together, both projected arms fold,
 * and the candidate hand loses reach instead of extending. */
export function observedBilateralGuardRaiseVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||i>0&&
    (f.at-frames[i-1].at<35||f.at-frames[i-1].at>95)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<60||t-src[i-1]!>72)))return false;
  if(!src.some(t=>t!==undefined)&&frames.some((f,i)=>i>0&&(f.at-frames[i-1].at<55||f.at-frames[i-1].at>80)))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  const valid=(x:Arm|undefined):x is Arm=>measuredArmGeometry(x)&&!!x.hipImage&&x.segments!.confidence>=.88&&x.screenSpan>=.10&&x.screenSpan<=.20;
  if(v.some(x=>!valid(x))||o.some(x=>!valid(x)))return false;
  const [a,,,p]=v as Arm[],[b,,,q]=o as Arm[],span=a.screenSpan;
  const rise=(x:Arm,y:Arm)=>(x.rawWrist!.y-y.rawWrist!.y)/span;
  const shoulderRise=(x:Arm,y:Arm)=>(x.rawShoulder!.y-y.rawShoulder!.y)/span;
  return a.image.y>=.40&&b.image.y>=.40&&p.image.y<=.12&&q.image.y<=.12&&
    p.projectedElbow<=30&&q.projectedElbow<=30&&a.projectedElbow-p.projectedElbow>=55&&b.projectedElbow-q.projectedElbow>=40&&
    rise(a,p)>=.50&&rise(b,q)>=.50&&Math.abs(rise(a,p)-rise(b,q))<=.13&&
    Math.abs(shoulderRise(a,p))<=.23&&Math.abs(shoulderRise(b,q))<=.23&&
    (p.reach<=a.reach-.17&&q.reach<=b.reach-.10||p.reach<=a.reach-.15&&q.reach<=b.reach-.035&&a.projectedElbow-p.projectedElbow>=75&&b.projectedElbow-q.projectedElbow>=60)&&p.elbow-a.elbow<=15&&q.elbow-b.elbow<=15;
}

/** Four independent samples of a genuine 15 FPS stream. Legacy
 * native PTS can use its actual cadence but mixed clocks cannot qualify. */
function observedSparseFour(frames:readonly Observation[]){
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||i>0&&(f.at-frames[i-1].at<35||f.at-frames[i-1].at>95)))return false;
  const src=frames.map(f=>f.sourceAt);
  return src.some(t=>t!==undefined)?!src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<60||t-src[i-1]!>72)):
    !frames.some((f,i)=>i>0&&(f.at-frames[i-1].at<55||f.at-frames[i-1].at>80));
}

/** Torso turn with lateral translation of both shoulders. A projected
 * elbow collapses in one sample while the actual wrist traces its own
 * shoulder and reach does not grow. The opposite arm stays spread.
 * Thus the world vertical pulse is not an independent rising strike. */
export function observedTorsoTurnUppercutVeto(frames:readonly Observation[],side:Side){
  if(!observedSparseFour(frames))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  const valid=(x:Arm|undefined,own:boolean):x is Arm=>measuredArmGeometry(x)&&!!x.hipImage&&x.segments!.confidence>=(own?.94:.85)&&x.screenSpan>=.14&&x.screenSpan<=.22;
  if(v.some(x=>!valid(x,true))||o.some(x=>!valid(x,false)))return false;
  const [a,,b,p]=v as Arm[],[q,,,w]=o as Arm[],span=a.screenSpan;
  const sh=(x:Arm,y:Arm,k:'x'|'y')=>(y.rawShoulder![k]-x.rawShoulder![k])/span;
  const wrist=(x:Arm,y:Arm,k:'x'|'y')=>(y.rawWrist![k]-x.rawWrist![k])/span;
  return a.elbow>=108&&p.elbow>=120&&Math.abs(p.elbow-a.elbow)<=23&&
    b.projectedElbow>=105&&p.projectedElbow<=15&&p.image.y>=.12&&p.image.y<=.35&&
    a.metric.y-p.metric.y>=.28&&p.reach<=a.reach+.03&&
    Math.abs(sh(a,p,'x'))>=.35&&sh(a,p,'x')*sh(q,w,'x')>0&&
    Math.abs(sh(a,p,'x')-sh(q,w,'x'))<=.12&&Math.abs(wrist(a,p,'x')-sh(a,p,'x'))<=.10&&
    Math.abs(wrist(a,p,'y')-sh(a,p,'y'))<=.26&&
    q.projectedElbow>=110&&w.projectedElbow>=145&&w.elbow>=140&&w.image.y>=.24;
}

/** Compact side hand traces its shoulder while the opposite wrist
 * spreads outward and loses world depth. It is not a forward punch; the
 * actual hip-relative wrist and projected fold independently disagree. */
export function observedCompactOppositeSpreadVeto(frames:readonly Observation[],side:Side){
  if(!observedSparseFour(frames))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  const valid=(x:Arm|undefined):x is Arm=>measuredArmGeometry(x)&&!!x.hipImage&&x.segments!.confidence>=.90&&x.screenSpan>=.10&&x.screenSpan<=.19;
  if(v.some(x=>!valid(x)||x.projectedElbow>32||x.elbow>110)||o.some(x=>!valid(x)||x.projectedElbow<88))return false;
  const [a,,,p]=v as Arm[],[q,,,w]=o as Arm[],span=a.screenSpan,sign=Math.sign(a.rawShoulder!.x-q.rawShoulder!.x);
  const rel=(x:Arm,k:'x'|'y')=>x.rawWrist![k]-x.rawShoulder![k];
  const hip=(x:Arm,k:'x'|'y')=>x.hipImage![k]*x.screenSpan;
  return !!sign&&a.image.y>=.08&&p.image.y>=.25&&p.image.y<=.45&&
    p.reach<=a.reach+.055&&p.metric.z-a.metric.z>=.13&&
    (p.rawWrist!.x-a.rawWrist!.x)*(p.rawShoulder!.x-a.rawShoulder!.x)>0&&
    Math.abs(rel(p,'x')-rel(a,'x'))<=.19*span&&Math.abs(p.rawWrist!.y-a.rawWrist!.y)<=.13*span&&
    Math.abs(hip(p,'y')-hip(a,'y'))<=.17*span&&
    (rel(w,'x')-rel(q,'x'))*sign<=-.24*span&&w.metric.z-q.metric.z>=.42&&w.projectedElbow>=95;
}

/** Coordinated depth spike while one wrist remains almost projected-folded
 * and the other is physically tethered. No independent forward opening:
 * both metric arms surge at the same observed frame. */
export function observedPairedDepthBurstVeto(frames:readonly Observation[],side:Side){
  if(!observedSparseFour(frames))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  const valid=(x:Arm|undefined):x is Arm=>measuredArmGeometry(x)&&!!x.hipImage&&x.segments!.confidence>=.90&&x.screenSpan>=.12&&x.screenSpan<=.21;
  if([...v,...o].some(x=>!valid(x)))return false;
  const [a,,b,p]=v as Arm[],[q,,u,w]=o as Arm[],span=a.screenSpan;
  const rel=(x:Arm,k:'x'|'y')=>x.rawWrist![k]-x.rawShoulder![k];
  const hip=(x:Arm,k:'x'|'y')=>x.hipImage![k]*x.screenSpan;
  const compact=(xs:Arm[])=>xs.every(x=>x.projectedElbow<=12&&x.image.y>=.02&&x.image.y<=.25);
  const attached=(xs:Arm[],x:Arm,y:Arm)=>xs.every(z=>Math.abs(rel(z,'x')-rel(x,'x'))<=.23*span&&
    Math.abs(rel(z,'y')-rel(x,'y'))<=.16*span&&Math.abs(hip(z,'x')-hip(x,'x'))<=.20*span&&
    Math.abs(hip(z,'y')-hip(x,'y'))<=.15*span)&&Math.abs(x.rawShoulder!.x-y.rawShoulder!.x)<=.09*span;
  return (compact(v as Arm[])||compact(o as Arm[]))&&
    [...v,...o].every(x=>x!.projectedElbow<=85&&x!.image.y>=.02&&x!.image.y<=.34)&&
    p.reach-b.reach>=.17&&w.reach-u.reach>=.17&&Math.max(p.reach-b.reach,w.reach-u.reach)>=.19&&b.metric.z-p.metric.z>=.20&&u.metric.z-w.metric.z>=.20&&
    attached(v as Arm[],a,p)&&attached(o as Arm[],q,w);
}

/** An adjacent observation after the measured pair pulse may otherwise
 * emit a deferred false punch on the opposite arm. Require no fresh
 * reach/depth acceleration and an actual inward wrist return. */
export function observedPairedDepthReturnVeto(frames:readonly Observation[],side:Side){
  // At 15 FPS the fifth frame is older than the 260ms history budget.
  // The three measured precursor samples already establish a shared
  // burst, then the fourth proves no renewed independent drive.
  if(!observedSparseFour(frames))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  const valid=(x:Arm|undefined):x is Arm=>measuredArmGeometry(x)&&!!x.hipImage&&x.segments!.confidence>=.90&&x.screenSpan>=.12&&x.screenSpan<=.21;
  if([...v,...o].some(x=>!valid(x)))return false;
  const [a,b,c,p]=v as Arm[],[q,u,w,z]=o as Arm[],span=a.screenSpan,sign=Math.sign(p.rawShoulder!.x-z.rawShoulder!.x);
  const compact=(xs:Arm[])=>xs.slice(0,3).every(x=>x.projectedElbow<=12&&x.image.y>=.02&&x.image.y<=.25);
  const stationary=(x:Arm,y:Arm)=>Math.abs(y.rawShoulder!.x-x.rawShoulder!.x)<=.08*span&&
    Math.abs(y.rawWrist!.x-x.rawWrist!.x)<=.16*span&&Math.abs(y.rawWrist!.y-x.rawWrist!.y)<=.13*span;
  return !!sign&&(compact(v as Arm[])||compact(o as Arm[]))&&
    [...v.slice(0,3),...o.slice(0,3)].every(x=>x!.projectedElbow<=85&&x!.image.y>=.02&&x!.image.y<=.34)&&
    c.reach-b.reach>=.17&&w.reach-u.reach>=.17&&Math.max(c.reach-b.reach,w.reach-u.reach)>=.19&&
    b.metric.z-c.metric.z>=.20&&u.metric.z-w.metric.z>=.20&&stationary(a,c)&&stationary(q,w)&&
    p.segments!.confidence>=.94&&p.reach-c.reach<=.035&&c.metric.z-p.metric.z<=.065&&p.projectedElbow<=c.projectedElbow-15&&
    (p.rawWrist!.x-c.rawWrist!.x)*sign<=-.15*span&&p.image.y>=.015&&p.image.y<=.20;
}

/** An obliquely viewed folded hand closes toward the face while the
 * other wrist stays tucked at the shoulder. A depth change alone must
 * not transform this physical covering movement into a straight. */
export function observedObliqueFaceGuardVeto(frames:readonly Observation[],side:Side){
  if(!observedSparseFour(frames))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  const valid=(x:Arm|undefined,own:boolean):x is Arm=>measuredArmGeometry(x)&&!!x.hipImage&&x.segments!.confidence>=(own?.95:.86)&&x.screenSpan>=.065&&x.screenSpan<=.15;
  if(v.some(x=>!valid(x,true)||x.projectedElbow>33||x.elbow>112)||o.some(x=>!valid(x,false)||x.projectedElbow<40||x.projectedElbow>70))return false;
  const [a,b,c,p]=v as Arm[],[q,,,w]=o as Arm[],span=a.screenSpan,sign=Math.sign(a.rawShoulder!.x-q.rawShoulder!.x);
  const rel=(x:Arm,k:'x'|'y')=>x.rawWrist![k]-x.rawShoulder![k];
  return !!sign&&a.projectedElbow<=8&&a.headScreen>=.70&&p.headScreen<=.43&&a.headScreen-p.headScreen>=.38&&
     a.headScreen>=b.headScreen&&b.headScreen>=c.headScreen&&c.headScreen>=p.headScreen&&p.image.y<=-.18&&
     p.reach-a.reach<=.28&&p.metric.y<=-.10&&a.metric.z-p.metric.z>=.18&&
     (p.rawWrist!.x-a.rawWrist!.x)*sign<=-.28*span&&p.rawWrist!.y<a.rawWrist!.y-.15*span&&
     Math.abs(p.rawShoulder!.x-a.rawShoulder!.x)<=.09*span&&
     Math.abs(w.rawWrist!.x-q.rawWrist!.x)<=.12*span&&Math.abs(w.rawWrist!.y-q.rawWrist!.y)<=.12*span&&
     Math.abs(rel(w,'x')-rel(q,'x'))<=.10*span&&w.headScreen>=.80&&
     p.screenSpan>=.90*span&&p.screenSpan<=1.10*span;
}

/** Returning the crossed wrist laterally to its own side: both world
 * arms surge at the last sample but the opposite wrist is stationary.
 * The measured active direction is outward, not a new straight. */
export function observedOutwardPairedDepthReturnVeto(frames:readonly Observation[],side:Side){
  if(!observedSparseFour(frames))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  const valid=(x:Arm|undefined):x is Arm=>measuredArmGeometry(x)&&!!x.hipImage&&x.segments!.confidence>=.95&&x.screenSpan>=.12&&x.screenSpan<=.19;
  if(v.some(x=>!valid(x)||x.projectedElbow>70||x.image.y<.12||x.image.y>.43)||o.some(x=>!valid(x)||x.projectedElbow>55||x.image.y<.02||x.image.y>.18))return false;
  const [a,b,c,p]=v as Arm[],[q,,u,w]=o as Arm[],span=a.screenSpan,sign=Math.sign(a.rawShoulder!.x-q.rawShoulder!.x);
  if(!sign)return false;
  const rel=(x:Arm,k:'x'|'y')=>x.rawWrist![k]-x.rawShoulder![k];
  const oppositeAttached=(o as Arm[]).every(x=>Math.abs(rel(x,'x')-rel(q,'x'))<=.14*span&&Math.abs(rel(x,'y')-rel(q,'y'))<=.10*span);
  return oppositeAttached&&a.image.x*sign<=-.20&&b.image.x*sign<=-.18&&c.image.x*sign<=-.035&&p.image.x*sign>=.16&&
    (p.rawWrist!.x-a.rawWrist!.x)*sign>=.42*span&&Math.abs(p.rawShoulder!.x-a.rawShoulder!.x)<=.13*span&&
    w.reach-u.reach>=.29&&p.reach-c.reach>=.17&&u.metric.z-w.metric.z>=.30&&c.metric.z-p.metric.z>=.18&&
    p.metric.z-a.metric.z>=-.20&&w.image.x*sign<=-.24;
}

/** A very oblique waist turn expands projected shoulder width more
 * than twofold. Both wrists remain next to observed hips and the active
 * hand actually loses depth. This is the changing torso basis, not a hit. */
export function observedExtremeNarrowWaistTurnVeto(frames:readonly Observation[],side:Side){
  if(!observedSparseFour(frames))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  const hip=(a:Arm,k:'x'|'y')=>a.hipImage![k]*a.screenSpan,torso=(a:Arm)=>a.rawWrist!.y-hip(a,'y')-a.rawShoulder!.y;
  const valid=(x:Arm|undefined,own:boolean):x is Arm=>measuredArmGeometry(x)&&!!x.hipImage&&
    x.segments!.confidence>=(own?.80:.62)&&x.screenSpan>=.04&&x.screenSpan<=.16&&torso(x)>=.12&&torso(x)<=.19&&
    Math.abs(hip(x,'x'))<=(own?.35:.80)*torso(x)&&hip(x,'y')<=0&&hip(x,'y')>=-.48*torso(x);
  if(v.some(x=>!valid(x,true))||o.some(x=>!valid(x,false)))return false;
  const [a,b,c,p]=v as Arm[],[q,,,w]=o as Arm[];
  return a.screenSpan<=.08&&b.screenSpan<=.08&&p.screenSpan>=2*a.screenSpan&&p.screenSpan>c.screenSpan&&
    (v as Arm[]).every(x=>x.metric.y>=.90)&&p.metric.z-a.metric.z>=.30&&w.metric.z-q.metric.z>=.20&&
    Math.abs(hip(p,'y'))<=.14*torso(p)&&p.projectedElbow>=105&&p.image.y>=.65&&
    Math.abs(p.rawShoulder!.x-a.rawShoulder!.x)>=.20*torso(a)&&
    (p.rawWrist!.x-a.rawWrist!.x)*(p.rawShoulder!.x-a.rawShoulder!.x)>0;
}

/** In a close frontal exchange one glove may be returning downward
 * while the other independently moves across its own shoulder into a
 * new excursion. The retracting glove is not itself a hook. Two real
 * measured candidate peaks are needed; no attack is assigned to the
 * opposite arm by this veto. */
export function reciprocalRetractingHookVeto(peak:Arm,rest:Arm,otherPeak:Arm|undefined,otherRest:Arm|undefined,side:Side){
  if(!measuredArmGeometry(peak)||!measuredArmGeometry(rest)||!measuredArmGeometry(otherPeak)||!measuredArmGeometry(otherRest))return false;
  const span=rest.screenSpan,opp=side==='left'?'right':'left';
  const sign=Math.sign(rest.rawShoulder!.x-otherRest.rawShoulder!.x);
  if(!sign||span<.31||span>.52||[peak,rest,otherPeak,otherRest].some(x=>x.segments!.confidence<.86))return false;
  return rest.image.y>=.25&&peak.image.y>=.70&&peak.metric.y-rest.metric.y>=.24&&
    peak.metric.z-rest.metric.z>=.18&&peak.reach-rest.reach<=.12&&
    peak.rawWrist!.y-rest.rawWrist!.y>=.16*span&&
    (peak.rawWrist!.x-rest.rawWrist!.x)*sign<-.25*span&&
    otherRest.image.y>=.55&&otherPeak.metric.y-otherRest.metric.y<=.20&&
    (otherPeak.rawWrist!.x-otherRest.rawWrist!.x)*sign>=.30*span&&
    otherPeak.reach-otherRest.reach>=.09&&otherPeak.elbow>=100&&
    (otherPeak.metric.x-otherRest.metric.x)*(opp==='left'?-1:1)>=.22&&
    otherPeak.metric.z-otherRest.metric.z<=.10;
}

/** A returned glove can complete its pending sweep before the other
 * observed hand has reached its own candidate peak. A real independent
 * opposite-wrist excursion can disprove that returning sweep, but cannot
 * create an attack. Inspect the actual recent sequence, not a future frame. */
export function observedReciprocalRetractionVeto(peak:Arm,rest:Arm,frames:readonly Observation[],side:Side){
  if(!measuredArmGeometry(peak)||!measuredArmGeometry(rest)||frames.length<4||frames.length>7||
    frames.some((f,i)=>f.sourceInvalid||i>0&&(f.at-frames[i-1].at<12||f.at-frames[i-1].at>80)))return false;
  const elapsed=frames[frames.length-1].at-frames[0].at;if(elapsed<95||elapsed>240)return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<28||t-src[i-1]!>69)))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[other]);
  if(v.some(a=>!measuredArmGeometry(a)||a.segments!.confidence<.86))return false;
  const b=v[0]!,q=v[v.length-1]!,span=rest.screenSpan,sign=Math.sign(rest.rawShoulder!.x-b.rawShoulder!.x);
  if(!sign||span<.31||span>.52||[peak,rest].some(a=>a.segments!.confidence<.90)||
    rest.image.y<.25||peak.image.y<.68||peak.metric.y-rest.metric.y<.24||
    peak.reach-rest.reach>.12||(peak.rawWrist!.x-rest.rawWrist!.x)*sign>-.28*span||
    q.elbow<105||b.image.y<.55||q.image.y<.50||
    (q.rawWrist!.x-b.rawWrist!.x)*sign<.30*span||
    Math.abs(q.rawShoulder!.x-b.rawShoulder!.x)>.11*span||
    Math.abs(q.rawWrist!.y-b.rawWrist!.y)>.24*span||
    q.metric.y-b.metric.y>.17||q.metric.z-b.metric.z>.06)return false;
  const forward=b.metric.z-q.metric.z,gain=q.reach-b.reach,lower=(peak.rawWrist!.y-rest.rawWrist!.y)/span,retreat=peak.metric.z-rest.metric.z;
  return retreat>=.28&&lower>=.31&&(forward>=.12||gain>=.14)||
    retreat>=.12&&lower>=.16&&gain>=.10&&(q.rawWrist!.x-b.rawWrist!.x)*sign>=.34*span;
}

/** A foreshortened body straight can be independently confirmed by
 * an actual folded-to-opening trajectory when a simultaneous opposite
 * return has already been disproved. The four tracked points themselves
 * must show coherent extension and a physical wrist crossing; the opposite
 * return alone is never an attack. */
export function independentlyOpeningBodyStraight(frames:readonly Observation[],side:Side){
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||i>0&&
    (f.at-frames[i-1].at<15||f.at-frames[i-1].at>60)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<30||t-src[i-1]!>36)))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  if([...v,...o].some(a=>!measuredArmGeometry(a)||a.segments!.confidence<.90))return false;
  const [a,b,c,p]=v as Arm[],q=o[0]!,span=a.screenSpan,sign=Math.sign(a.rawShoulder!.x-q.rawShoulder!.x);
  if(!sign||span<.31||span>.52||a.elbow>100||b.elbow>100||a.projectedElbow>62||b.projectedElbow>62||
    a.reach>1.0||b.reach>1.04||a.image.y<.40||a.image.y>.68||p.projectedElbow<85||p.elbow<112||
    c.elbow<108||c.projectedElbow<75||p.reach-a.reach<.21||c.reach-a.reach<.12||p.reach-c.reach<.035||
    p.elbow-a.elbow<18||p.projectedElbow-a.projectedElbow<32||
    p.metric.z-a.metric.z>.045||p.image.y<.72||p.image.y>1.04||p.metric.y-a.metric.y<.22)return false;
  const wx=(p.rawWrist!.x-a.rawWrist!.x)*sign/span,wy=(p.rawWrist!.y-a.rawWrist!.y)/span;
  return wx<=-.25&&wy>=.20&&wy<=.50&&Math.abs(p.rawShoulder!.x-a.rawShoulder!.x)<=.11*span&&
    Math.abs(p.rawShoulder!.y-a.rawShoulder!.y)<=.13*span&&a.image.x*sign>=.04&&p.image.x*sign<=-.10&&
    b.image.x*sign<=-.10&&c.image.x*sign<=-.10&&
    b.reach<=c.reach&&c.reach<=p.reach;
}

/** A close body-level extension after an independently observed
 * opposite-hand return. This path does not require a previously rejected
 * pending hook: its own six consecutive samples must prove both the
 * physical crossing and the fold-to-extension. No hidden apex is fitted. */
export function observedCrossingBodyStraight(frames:readonly Observation[],side:Side){
  if(frames.length!==6||frames.some((f,i)=>f.sourceInvalid||i>0&&(f.at-frames[i-1].at<15||f.at-frames[i-1].at>60)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t===undefined)||src.some((t,i)=>i>0&&(t!-src[i-1]!<30||t!-src[i-1]!>36)))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  if([...v,...o].some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.90||x.screenSpan<.32||x.screenSpan>.51))return false;
  const [pre,,a,b,c,p]=v as Arm[],[q,r,t,,u,w]=o as Arm[],span=a.screenSpan,sign=Math.sign(a.rawShoulder!.x-t.rawShoulder!.x);
  if(!sign||pre.image.y<.72||a.elbow>101||b.elbow>101||a.projectedElbow>64||b.projectedElbow>65||
     a.image.y<.43||a.image.y>.65||a.image.x*sign<.025||b.image.x*sign>-.10||
     c.image.x*sign>-.10||p.image.x*sign>-.10||p.elbow<112||
     c.elbow<108||c.projectedElbow<75||p.projectedElbow<85||p.elbow-a.elbow<16||
     p.projectedElbow-a.projectedElbow<(c.projectedElbow>=85&&p.projectedElbow>=85?28:32)||p.reach-a.reach<.20||c.reach-a.reach<.13||
     p.reach<c.reach-.015||p.metric.z-a.metric.z>.05||p.image.y<.75||p.image.y>1.0||
     p.metric.y-a.metric.y<.22)return false;
  const delta=(x:Arm,y:Arm,k:'x'|'y')=>(y.rawWrist![k]-x.rawWrist![k])/span;
  const sh=(x:Arm,y:Arm,k:'x'|'y')=>(y.rawShoulder![k]-x.rawShoulder![k])/span;
  if(delta(a,p,'x')*sign>-.20||delta(a,p,'y')<.28||delta(b,c,'y')<.25||
     Math.abs(sh(a,p,'x'))>.10||Math.abs(sh(a,p,'y'))>.13||
     Math.abs(sh(a,b,'x'))>.08||b.reach>a.reach+.04)return false;
  return q.image.y>=.40&&q.image.y<=.65&&q.projectedElbow<=20&&q.image.x*sign<=-.28&&
     r.image.y>=q.image.y&&t.image.y>=.75&&w.image.y>=.80&&
     delta(q,w,'x')*sign>=.35&&delta(q,w,'y')>=.30&&
     Math.abs(sh(q,w,'x'))<=.10&&Math.abs(sh(q,w,'y'))<=.10&&
     w.metric.z-q.metric.z>=.15&&w.reach-q.reach<=.18&&
     t.projectedElbow>=78&&u.projectedElbow>=78&&w.projectedElbow>=78;
}

/** The same independently measured opening can have a delayed
 * unambiguous depth sample. Seven consecutive source observations
 * prove the crossed wrist before extension and a sustained later peak;
 * an isolated delayed model-angle jump is not sufficient. */
export function observedSustainedCrossingBodyStraight(frames:readonly Observation[],side:Side){
  if(frames.length!==7||frames.some((f,i)=>f.sourceInvalid||i>0&&(f.at-frames[i-1].at<15||f.at-frames[i-1].at>60)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t===undefined)||src.some((t,i)=>i>0&&(t!-src[i-1]!<30||t!-src[i-1]!>36)))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  if([...v,...o].some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.90||x.screenSpan<.32||x.screenSpan>.51))return false;
  const [pre,,a,b,c,d,p]=v as Arm[],[q,r,t,,u,,w]=o as Arm[],span=a.screenSpan,sign=Math.sign(a.rawShoulder!.x-t.rawShoulder!.x);
  const delta=(x:Arm,y:Arm,k:'x'|'y')=>(y.rawWrist![k]-x.rawWrist![k])/span;
  const sh=(x:Arm,y:Arm,k:'x'|'y')=>(y.rawShoulder![k]-x.rawShoulder![k])/span;
  if(!sign||pre.image.y<.72||a.elbow>101||b.elbow>103||a.projectedElbow>64||b.projectedElbow>67||
     a.image.y<.43||a.image.y>.65||a.image.x*sign<.035||b.image.x*sign>-.25||
     delta(a,b,'x')*sign>-.33||Math.abs(delta(a,b,'y'))>.10||b.reach>a.reach+.08||
     c.elbow<110||c.projectedElbow<80||c.reach-a.reach<.16||delta(b,c,'y')<.16||
     c.image.x*sign>-.17||d.image.x*sign>-.10||p.image.x*sign>-.10||
     p.elbow<113||p.elbow-a.elbow<16||p.projectedElbow<90||p.projectedElbow-a.projectedElbow<32||
     p.reach-a.reach<.23||d.reach-a.reach<.14||a.metric.z-p.metric.z<.04||p.image.y<.72||p.image.y>1.0||
     p.metric.y-a.metric.y<.21||delta(a,p,'x')*sign>-.20||delta(a,p,'y')<.16||
     Math.abs(sh(a,p,'x'))>.10||Math.abs(sh(a,p,'y'))>.13||Math.abs(sh(a,b,'x'))>.08)return false;
  return q.image.y>=.40&&q.image.y<=.65&&q.projectedElbow<=20&&q.image.x*sign<=-.28&&
     r.image.y>=q.image.y&&t.image.y>=.75&&w.image.y>=.80&&delta(q,w,'x')*sign>=.45&&delta(q,w,'y')>=.30&&
     Math.abs(sh(q,w,'x'))<=.10&&Math.abs(sh(q,w,'y'))<=.10&&w.metric.z-q.metric.z>=.25&&
     w.reach-q.reach<=.10&&t.projectedElbow>=78&&u.projectedElbow>=78&&w.projectedElbow>=78;
}

/** One delivered frame can be absent during the crossing itself.
 * Do not interpolate it. The measured pre-fold and three subsequent
 * independent crossings must prove a progressive extension, and the
 * opposite hand must demonstrate its own return. Source timestamps
 * explicitly certify the single skipped observation. */
export function observedSparseCrossingBodyStraight(frames:readonly Observation[],side:Side){
  if(frames.length!==6||frames.some((f,i)=>f.sourceInvalid||i>0&&(f.at-frames[i-1].at<15||f.at-frames[i-1].at>95)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t===undefined)||src.some((t,i)=>i>0&&(i===3?t!-src[i-1]!<64||t!-src[i-1]!>69:t!-src[i-1]!<30||t!-src[i-1]!>36)))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  if([...v,...o].some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.90||x.screenSpan<.32||x.screenSpan>.51))return false;
  const [pre,,a,b,c,p]=v as Arm[],[q,r,t,,,w]=o as Arm[],span=a.screenSpan,sign=Math.sign(a.rawShoulder!.x-t.rawShoulder!.x);
  const delta=(x:Arm,y:Arm,k:'x'|'y')=>(y.rawWrist![k]-x.rawWrist![k])/span;
  const sh=(x:Arm,y:Arm,k:'x'|'y')=>(y.rawShoulder![k]-x.rawShoulder![k])/span;
  if(!sign||pre.image.y<.72||a.elbow>101||a.projectedElbow>65||a.image.y<.43||a.image.y>.65||a.image.x*sign<.04||
     b.image.x*sign>-.12||c.image.x*sign>-.20||p.image.x*sign>-.15||
     b.elbow<110||c.elbow<110||p.elbow<113||b.projectedElbow<80||c.projectedElbow<85||p.projectedElbow<96||
     p.projectedElbow-a.projectedElbow<35||b.reach-a.reach<.09||c.reach-a.reach<.15||p.reach-a.reach<.21||
     b.reach>c.reach||c.reach>p.reach||p.metric.y-a.metric.y<.30||p.metric.z-a.metric.z>.06||b.metric.z-p.metric.z<.06||
     delta(a,c,'x')*sign>-.27||delta(a,p,'x')*sign>-.20||delta(a,c,'y')<.27||delta(a,p,'y')<.20||
     Math.abs(sh(a,p,'x'))>.10||Math.abs(sh(a,p,'y'))>.13||p.image.y<.75||p.image.y>1.0)return false;
  return q.image.y>=.40&&q.image.y<=.65&&q.projectedElbow<=20&&q.image.x*sign<=-.28&&
     r.image.y>=q.image.y&&t.image.y>=.75&&w.image.y>=.80&&delta(q,w,'x')*sign>=.45&&delta(q,w,'y')>=.35&&
     Math.abs(sh(q,w,'x'))<=.10&&Math.abs(sh(q,w,'y'))<=.10&&w.metric.z-q.metric.z>=.25&&
     w.reach-q.reach<=.10&&t.projectedElbow>=78&&w.projectedElbow>=78;
}

/** A visible crossed-wrist onset can precede the stable world reach.
 * Anchor the opposite return at the moment it is physically observed,
 * not its later rebound. Confirm the active arm independently across
 * the onset, the vertical excursion and the later measured depth peak.
 * A single missing presentation after the observed crossing is allowed;
 * no observations are interpolated. */
export function observedSettledCrossingBodyStraight(frames:readonly Observation[],side:Side){
  if((frames.length!==6&&frames.length!==7)||frames.some((f,i)=>f.sourceInvalid||i>0&&(f.at-frames[i-1].at<15||f.at-frames[i-1].at>95)))return false;
  const src=frames.map(f=>f.sourceAt);
  const early=frames.length===6&&src[5]!==undefined&&src[4]!==undefined&&src[5]-src[4]>=30&&src[5]-src[4]<=36;
  if(src.some(t=>t===undefined)||src.some((t,i)=>i>0&&(frames.length===6&&!early&&i===5?t!-src[i-1]!<64||t!-src[i-1]!>69:t!-src[i-1]!<30||t!-src[i-1]!>36)))return false;
  const other=side==='left'?'right':'left',v=frames.map(f=>f.arms[side]),o=frames.map(f=>f.arms[other]);
  if([...v,...o].some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.90||x.screenSpan<.32||x.screenSpan>.51))return false;
  const [pre,,a,b,c]=v as Arm[],p=v[v.length-1]!,[q,r,t,u]=o as Arm[],span=a.screenSpan,sign=Math.sign(a.rawShoulder!.x-t.rawShoulder!.x);
  if(!sign||pre.image.y<.72||a.elbow>102||b.elbow>103||a.projectedElbow>64||b.projectedElbow>67||
     a.image.y<.43||a.image.y>.65||a.image.x*sign<.025||b.image.x*sign>-.10||c.image.x*sign>-.16||p.image.x*sign>-.075||
     c.elbow<107||c.projectedElbow<75||c.reach-a.reach<.12||p.elbow<(early?112:114)||p.elbow-a.elbow<(p.projectedElbow-a.projectedElbow>=50?12:15)||
     p.projectedElbow<90||p.projectedElbow-a.projectedElbow<(early?39:30)||
     p.reach-a.reach<(!early&&p.projectedElbow-a.projectedElbow>=50&&p.metric.z-a.metric.z<=.02&&c.reach-a.reach>=.14&&p.metric.y-a.metric.y>=.30?.21:.23)||
     p.metric.y-a.metric.y<.24||p.metric.z-a.metric.z>.025||p.image.y<.72||p.image.y>1.0)return false;
  const delta=(x:Arm,y:Arm,k:'x'|'y')=>(y.rawWrist![k]-x.rawWrist![k])/span;
  const sh=(x:Arm,y:Arm,k:'x'|'y')=>(y.rawShoulder![k]-x.rawShoulder![k])/span;
  if(delta(a,c,'x')*sign>-.22||delta(a,c,'y')<(!early&&c.projectedElbow<=82&&p.projectedElbow-c.projectedElbow>=20&&p.reach-a.reach>=.23?.13:.17)||delta(b,c,'y')<.20||
     delta(a,p,'x')*sign>-.135||delta(a,p,'y')<.15||
     early&&(delta(a,p,'x')*sign>-.25||delta(a,p,'y')<.29)||
     Math.abs(sh(a,p,'x'))>.10||Math.abs(sh(a,p,'y'))>.13||Math.abs(sh(a,b,'x'))>.08||b.reach>a.reach+.09)return false;
  return q.image.y>=.40&&q.image.y<=.65&&q.projectedElbow<=20&&q.image.x*sign<=-.28&&
     r.image.y>=q.image.y&&t.image.y>=.75&&u.image.y>=.80&&delta(q,u,'x')*sign>=.35&&delta(q,u,'y')>=.30&&
     Math.abs(sh(q,u,'x'))<=.13&&Math.abs(sh(q,u,'y'))<=.13&&u.metric.z-q.metric.z>=.28&&
     u.reach-q.reach<=.15&&t.projectedElbow>=78&&u.projectedElbow>=78;
}

/** Clasped hands held in front during a stand-up: the shoulders
 * actually rise while each wrist stays nearly level in the picture. The
 * model's apparent single elbow opening is not independent forward drive. */
export function pairedClaspRiseVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==5||frames.some((f,i)=>f.sourceInvalid||i>0&&
    (f.at-frames[i-1].at<45||f.at-frames[i-1].at>92)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<50||t-src[i-1]!>85)))return false;
  const other=side==='left'?'right':'left',own=frames.map(f=>f.arms[side]),opp=frames.map(f=>f.arms[other]);
  if([...own,...opp].some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.94||x.screenSpan<.17))return false;
  const [a,b,,,p]=own as Arm[],[c,d,,,q]=opp as Arm[],span=b.screenSpan;
  const delta=(x:{x:number;y:number},y:{x:number;y:number})=>Math.hypot(x.x-y.x,x.y-y.y);
  if([a,b].some(v=>v.elbow>100||v.projectedElbow>35||v.reach>1.10||Math.abs(v.metric.y)>.12)||
    [c,d].some(v=>v.elbow>100||v.projectedElbow>90||Math.abs(v.image.x)<.90||Math.abs(v.metric.y)>.13)||
    delta(a.rawWrist!,c.rawWrist!)>.38*span||delta(b.rawWrist!,d.rawWrist!)>.38*span||
    delta(a.rawWrist!,b.rawWrist!)>.08*span||delta(c.rawWrist!,d.rawWrist!)>.08*span)return false;
  if(p.elbow-b.elbow<13||p.projectedElbow-b.projectedElbow<30||p.projectedElbow>100||
    p.reach-b.reach>.20||b.metric.z-p.metric.z>.18||p.metric.y-b.metric.y<.20||
    q.metric.y-d.metric.y<.14||p.metric.y>.42||q.metric.y>.45||
    Math.abs(p.rawWrist!.x-b.rawWrist!.x)>.26*span||Math.abs(q.rawWrist!.x-d.rawWrist!.x)>.12*span||
    Math.abs(p.rawWrist!.y-b.rawWrist!.y)>.09*span||Math.abs(q.rawWrist!.y-d.rawWrist!.y)>.09*span||
    b.rawShoulder!.y-p.rawShoulder!.y<.055*span||d.rawShoulder!.y-q.rawShoulder!.y<.055*span||
    p.rawWrist!.y<p.rawShoulder!.y||q.rawWrist!.y<q.rawShoulder!.y)return false;
  return own.slice(2).every((x,i)=>x!.metric.y>=own[i+1]!.metric.y-.08)&&
    opp.slice(2).every((x,i)=>x!.metric.y>=opp[i+1]!.metric.y-.08);
}

/** A weak, isolated near-camera arm falls toward the waist, while
 * the observed elbow opens but depth actually retreats. No unseen
 * opposite arm is substituted, and no new motion is inferred. */
export function isolatedDownwardRelease(frames:readonly Observation[],side:Side):Arm|undefined{
  const other=side==='left'?'right':'left';
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||f.arms[other]||i>0&&
    (f.at-frames[i-1].at<45||f.at-frames[i-1].at>90)))return;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<50||t-src[i-1]!>85)))return;
  const own=frames.map(f=>f.arms[side]);
  if(own.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.60||
    x.segments!.confidence>.76||x.screenSpan<.16))return;
  const [a,b,c,p]=own as Arm[],span=a.screenSpan;
  if(a.elbow>100||b.elbow>105||a.projectedElbow>40||b.projectedElbow>42||
    a.image.y>.18||b.image.y>.25||a.metric.y>.24||b.metric.y>.26||p.image.y<.76||
    p.metric.y<.69||p.elbow<130||p.projectedElbow<150||p.reach>1.16||
    p.metric.z-a.metric.z<.035||p.metric.z-b.metric.z<.035||
    p.rawWrist!.y-a.rawWrist!.y<.65*span||p.rawWrist!.y-c.rawWrist!.y<.16*span||
    Math.hypot(p.rawShoulder!.x-a.rawShoulder!.x,p.rawShoulder!.y-a.rawShoulder!.y)>.18*span||
    p.metric.y-a.metric.y<.48||p.image.y-a.image.y<.60)return;
  return a;
}

/** An almost out-of-frame bottom-edge glove drifts laterally while
 * its estimated depth remains behind the shoulder and its physical
 * vertical position is stationary. The other arm is not observed at
 * the alleged peak; do not fabricate its geometry. This is not evidence
 * of a new straight. */
export function bottomEdgeSpreadVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||i>0&&
    (f.at-frames[i-1].at<45||f.at-frames[i-1].at>90)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<50||t-src[i-1]!>85)))return false;
  const other=side==='left'?'right':'left',own=frames.map(f=>f.arms[side]),opp=frames.map(f=>f.arms[other]);
  if(own.some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.48||
    x.segments!.confidence>.65||x.screenSpan<.22||x.elbow<105||x.projectedElbow<105||
    x.image.y<1.70||x.metric.y<.98||x.metric.z<-.10||x.borderY<.95))return false;
  if(opp[2]||opp[3]||opp.slice(0,2).some(x=>x&&(x.image.y<1.55||x.metric.y<.9||
    x.metric.z<-.15||x.borderY<.90)))return false;
  const [a,,,p]=own as Arm[],span=a.screenSpan;
  return p.elbow>=125&&p.projectedElbow>=140&&p.metric.z-a.metric.z>=.12&&p.metric.z>=.10&&
    Math.abs(p.metric.y-a.metric.y)<.12&&Math.abs(p.rawWrist!.y-a.rawWrist!.y)<=.04*span&&
    Math.abs(p.rawWrist!.x-a.rawWrist!.x)>.47*span&&
    Math.abs(p.rawShoulder!.y-a.rawShoulder!.y)<.04*span&&p.reach-a.reach<.14;
}

/** A low, bilaterally widening gesture under changing camera scale
 * must not become a punch from a transient projected elbow angle.
 * Both hands stay low in measured world/image geometry and the active
 * arm retreats in depth, rather than extending independently. */
export function pairedLowRetreatVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==4||frames.some((f,i)=>f.sourceInvalid||i>0&&
    (f.at-frames[i-1].at<45||f.at-frames[i-1].at>90)))return false;
  const src=frames.map(f=>f.sourceAt);
  if(src.some(t=>t!==undefined)&&src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<50||t-src[i-1]!>85)))return false;
  const other=side==='left'?'right':'left',own=frames.map(f=>f.arms[side]),opp=frames.map(f=>f.arms[other]);
  if([...own,...opp].some(x=>!measuredArmGeometry(x)||x.segments!.confidence<.84||
    x.screenSpan<.23||x.metric.y<.55||x.image.y<.70))return false;
  const [a,b,c,p]=own as Arm[],[d,,,q]=opp as Arm[],span=a.screenSpan;
  const sign=Math.sign(a.rawShoulder!.x-d.rawShoulder!.x);
  return sign!==0&&p.screenSpan<=span*.90&&p.screenSpan>=span*.80&&
    a.image.y>=1.02&&a.metric.y>=.72&&b.projectedElbow<=45&&c.projectedElbow>=155&&
    p.projectedElbow>=170&&p.elbow>=130&&p.image.y>=.86&&p.metric.y>=.78&&
    q.metric.y>=.86&&q.image.y>=.95&&p.metric.z-a.metric.z>=.25&&
    p.reach-a.reach<=.10&&p.metric.z>=-.30&&d.metric.z-q.metric.z<.12&&
    (p.rawWrist!.x-a.rawWrist!.x)*sign>=.14*span&&
    (q.rawWrist!.x-d.rawWrist!.x)*sign<=-.15*span&&
    a.rawWrist!.y-p.rawWrist!.y>=.25*span&&d.rawWrist!.y-q.rawWrist!.y>=.18*span;
}

/** Treat the projected direction as secondary to verified elbow extension.
 * These predicates are only applied to the close-camera confirmed trajectory,
 * after the existing presence, velocity and bilateral guards. */
export function closeStrikeGeometry(peak:Pick<Arm,'elbow'|'reach'|'image'|'metric'|'headScreen'>,
  rest:Pick<Arm,'elbow'|'reach'|'image'|'metric'>,best:Evidence['kind']){
  const bodyStraight=best==='punch'&&peak.elbow>=125&&peak.elbow-rest.elbow>=35&&
    peak.reach-rest.reach>=.12&&peak.image.y-rest.image.y>.25&&peak.metric.y-rest.metric.y>.20;
  const nearFaceCover=peak.headScreen<.48&&peak.elbow<105&&rest.metric.z-peak.metric.z<.22;
  return {bodyStraight,nearFaceCover};
}

/** Turning or lowering a compact guard changes the projected horizontal
 * position dramatically. A folded hand and dropping elbow in both views,
 * without independent forward extension, cannot confirm a hook. */
export function loweringGuardHookVeto(pk:Pick<Arm,'image'|'metric'|'elbowImage'|'elbow'|'reach'>,
  rest:Pick<Arm,'image'|'metric'|'elbowImage'|'elbow'|'reach'>){
  return pk.elbow<=90&&rest.elbow<=95&&pk.reach-rest.reach<.17&&
    rest.metric.z-pk.metric.z<.10&&pk.image.y-rest.image.y>.55&&
    pk.metric.y-rest.metric.y>.18&&pk.elbowImage.y-rest.elbowImage.y>.45;
}

type QuickRestArm=Pick<Arm,'image'|'metric'|'elbow'|'reach'>;
/** At least three real compact observations spanning 80–110ms. */
export function quickCompactReacquire(recent:readonly {at:number;arm?:QuickRestArm}[],now:number){
  if(recent.length!==3||recent[2].at!==now||now-recent[0].at<80||now-recent[0].at>110||
    !recent.slice(1).every((f,i)=>f.at-recent[i].at>=25&&f.at-recent[i].at<=60))return false;
  const a=recent[0].arm;
  return !!a&&recent.every(f=>{
    const x=f.arm;
    return !!x&&x.elbow<=90&&x.reach<=.90&&dist(x.metric,a.metric)<.20&&
      Math.hypot(x.image.x-a.image.x,x.image.y-a.image.y)<.16;
  });
}

/** At 12–16 FPS, three consecutive compact observations span 124–164
 * ms, but four observations cannot fit in the existing 185ms anchor
 * window. Require all three observed, folded and tightly clustered.
 * This is the missing cadence between the existing normal/sparse paths. */
export function midCadenceCompactRest(recent:readonly {at:number;arm?:QuickRestArm}[],now:number){
  if(recent.length!==3||recent[2].at!==now||recent[2].at-recent[0].at<124||
    recent[2].at-recent[0].at>164||recent.slice(1).some((f,i)=>f.at-recent[i].at<62||f.at-recent[i].at>82))return false;
  const first=recent[0].arm;
  return !!first&&recent.every(f=>{const a=f.arm;return !!a&&a.elbow<=90&&a.reach<=.95&&
    dist(a.metric,first.metric)<.22&&Math.hypot(a.image.x-first.image.x,a.image.y-first.image.y)<.22;});
}

/** 11.988 FPS delivers alternating 83/84ms integer PTS gaps. The
 * prior 85ms sparse lower bound and 82ms medium upper bound left this
 * exact cadence unsupported. Only the close path admits those 83/84ms
 * intervals; all independent compact/stable-arm checks stay in callers. */
export function sparseRestCadence(times:readonly number[],close:boolean){
  const min=close?83:85;
  return times.length===3&&times.every(Number.isFinite)&&times.slice(1).every((t,i)=>t-times[i]>=min&&t-times[i]<=150);
}
/** A close, occluded glove can return toward the shoulder and settle
 * in the final two of three real near-12FPS observations. Reacquisition does
 * not require the first returning position to already be stationary.
 * The contraction and the final two compact frames must be observed. */
export function sparseSettledReturn(frames:readonly {at:number;arm?:QuickRestArm}[],now:number){
  if(frames.length!==3||frames[2].at!==now||
    frames.slice(1).some((f,i)=>f.at-frames[i].at<80||f.at-frames[i].at>95))return false;
  const [a,b,c]=frames.map(f=>f.arm);
  if(!a||!b||!c)return false;
  return a.elbow<=100&&a.reach<=1.10&&b.elbow<=90&&c.elbow<=90&&b.reach<=.95&&c.reach<=.95&&
    a.reach-c.reach>=.12&&a.reach-b.reach>=.08&&c.reach<=b.reach+.025&&
    b.metric.z-a.metric.z>=.10&&c.metric.z-a.metric.z>=.14&&
    dist(b.metric,c.metric)<.10&&Math.hypot(b.image.x-c.image.x,b.image.y-c.image.y)<.12&&
    Math.hypot(a.image.x-c.image.x,a.image.y-c.image.y)<.26;
}
/** A 50–80 FPS capture can observe the same real 80–110 ms folded
 * guard with five or more consecutive frames, rather than exactly three.
 * Every frame must actually support the compact rest and no gap may be
 * bridged. The existing normal/sparse paths are unchanged. */
export function highCadenceCompactReacquire(recent:readonly {at:number;arm?:QuickRestArm}[],now:number){
  if(recent.length<5||recent.length>10||recent[recent.length-1].at!==now||
    now-recent[0].at<80||now-recent[0].at>110||
    !recent.slice(1).every((f,i)=>f.at-recent[i].at>=10&&f.at-recent[i].at<=24))return false;
  const a=recent[0].arm;
  return !!a&&recent.every(f=>!!f.arm&&f.arm.elbow<=90&&f.arm.reach<=.90&&
    dist(f.arm.metric,a.metric)<.20&&Math.hypot(f.arm.image.x-a.image.x,f.arm.image.y-a.image.y)<.16);
}

/** A seated/standing boxer may return a folded arm slightly upward
 * without a perfectly still guard. Four consecutive low compact frames
 * with stable horizontal and depth geometry prove an actual held-short
 * arm, not a new extension. Keep a strict depth/side motion bound; the
 * later stroke still needs the ordinary independent attack proof. */
export function lowCompactReturnProof(recent:readonly {at:number;arm?:QuickRestArm}[],now:number){
  if(recent.length!==4||recent[3].at!==now||now-recent[0].at<115||now-recent[0].at>160||
    recent.slice(1).some((f,i)=>f.at-recent[i].at<30||f.at-recent[i].at>55))return false;
  const a=recent[0].arm,last=recent[3].arm;
  if(!a||!last||a.image.y-last.image.y<.17||a.metric.y-last.metric.y<.07)return false;
  return recent.every(f=>{const x=f.arm;return !!x&&x.elbow<=90&&x.reach<=.95&&
    x.image.y>.25&&x.image.y<.65&&x.metric.y>.25&&x.metric.y<.55&&
    Math.abs(x.image.x-a.image.x)<.12&&Math.abs(x.metric.x-a.metric.x)<.12&&
    Math.abs(x.metric.z-a.metric.z)<.10&&Math.abs(x.metric.y-a.metric.y)<.17&&
    Math.abs(x.image.y-a.image.y)<.33;});
}
type ReturnProofArm=Pick<Arm,'image'|'metric'|'elbow'|'projectedElbow'|'reach'|'screenSpan'>;
/** At normal/high camera cadence, a boxer can return into a slightly
 * different guard without ever matching the starting glove coordinates.
 * Require BOTH the measured open peak and a sustained folded return,
 * with no missing intermediate observations in the rest window. */
export function observedCompactReturn(peak:ReturnProofArm,frames:readonly {at:number;arm?:ReturnProofArm}[],now:number){
  if(frames.length<4||frames.length>14||frames[frames.length-1].at!==now||
    now-frames[0].at<100||now-frames[0].at>160||
    frames.slice(1).some((f,i)=>f.at-frames[i].at<10||f.at-frames[i].at>45))return false;
  const first=frames[0].arm;
  if(!first||peak.elbow<120||peak.projectedElbow<100)return false;
  return frames.every(f=>{
    const a=f.arm;
    return !!a&&a.elbow<=98&&a.projectedElbow<=48&&a.reach<=1.05&&
      peak.elbow-a.elbow>=28&&peak.projectedElbow-a.projectedElbow>=55&&peak.reach-a.reach>=.08&&
      Math.hypot(peak.image.x,peak.image.y)-Math.hypot(a.image.x,a.image.y)>=.30&&
      a.screenSpan/peak.screenSpan>=.65&&a.screenSpan/peak.screenSpan<=1.55&&
      dist(a.metric,first.metric)<.22&&Math.hypot(a.image.x-first.image.x,a.image.y-first.image.y)<.23;
  });
}

/** Medium-rate delivery still shows a folded recovery after a clearly
 * opened strike, even when fast peak frames were skipped. Require a
 * longer complete resting sequence and a substantially open measured
 * peak; this is a re-arm only, never an inferred or interpolated hit. */
export function mediumObservedCompactReturn(peak:ReturnProofArm,frames:readonly {at:number;arm?:ReturnProofArm}[],now:number){
  if(frames.length<4||frames.length>14||frames[frames.length-1].at!==now||
    now-frames[0].at<145||now-frames[0].at>235||
    frames.slice(1).some((f,i)=>f.at-frames[i].at<10||f.at-frames[i].at>75))return false;
  const first=frames[0].arm;
  if(!first||peak.elbow<130||peak.projectedElbow<120||peak.reach<1.24)return false;
  return frames.every(f=>{
    const a=f.arm;
    return !!a&&a.elbow<=95&&a.projectedElbow<=50&&a.reach<=1.05&&
      peak.elbow-a.elbow>=35&&peak.projectedElbow-a.projectedElbow>=65&&peak.reach-a.reach>=.18&&
      Math.hypot(peak.image.x,peak.image.y)-Math.hypot(a.image.x,a.image.y)>=.60&&
      a.screenSpan/peak.screenSpan>=.65&&a.screenSpan/peak.screenSpan<=1.55&&
      dist(a.metric,first.metric)<.22&&Math.hypot(a.image.x-first.image.x,a.image.y-first.image.y)<.23;
  });
}

/** Newly recovered arm slot: a folded glove adjustment is not a new
 * stroke. At least one independent elbow stream must actually open. */
export function compactRestartDeparture(a:Pick<Arm,'elbow'|'projectedElbow'>){
  return a.elbow>=105||a.projectedElbow>=60;
}

/** A full arm hanging down at/behind the body's shoulder plane cannot
 * establish a forward straight merely because its elbow has unfolded.
 * Require the real image and metric streams to show downward excursion
 * from the measured reference, or already very low geometry with no
 * forward drive. This addresses lowering weights
 * and rising from squats, without rejecting a forward body-height punch. */
export function danglingStraightVeto(a:Pick<Arm,'image'|'metric'|'elbow'|'screenSpan'>,old:Pick<Arm,'image'|'metric'|'screenSpan'>){
  return a.screenSpan>=.085&&old.screenSpan>=.085&&a.elbow>=130&&a.image.y>.40&&a.metric.y>.72&&a.metric.z>-.12&&
    (a.image.y-old.image.y>.15&&a.metric.y-old.metric.y>.20||
     a.image.y>.65&&old.metric.z-a.metric.z<.12);
}
/** A laterally drifting, still-folded forearm dropping from a curl
 * alongside an actually stationary dangling opposite arm is a return,
 * not an independent forward straight. Require both observed streams. */
export function loweringCurlVeto(a:Pick<Arm,'image'|'metric'|'elbow'|'screenSpan'>,
  old:Pick<Arm,'image'|'metric'|'screenSpan'>,other:Pick<Arm,'image'|'metric'|'elbow'|'screenSpan'>|undefined,
  oldOther:Pick<Arm,'image'|'metric'|'elbow'|'screenSpan'>|undefined,sign:number){
  return !!other&&!!oldOther&&a.screenSpan>=.14&&old.screenSpan>=.14&&
    a.elbow<120&&old.image.y<.18&&old.metric.y<.37&&a.image.y>.20&&a.metric.y>.40&&
    a.image.y-old.image.y>.10&&a.metric.y-old.metric.y>.18&&
    (a.image.x-old.image.x)*sign>.13&&old.metric.z-a.metric.z<.12&&
    other.image.y>.55&&other.metric.y>.85&&other.metric.z>-.12&&other.elbow>135&&
    oldOther.image.y>.55&&oldOther.metric.y>.85&&oldOther.elbow>135&&
    Math.hypot(other.image.x-oldOther.image.x,other.image.y-oldOther.image.y)<.15&&dist(other.metric,oldOther.metric)<.20;
}
/** An already straight trailing arm behind the shoulder plane and low in
 * both streams cannot generate a new straight by further unfolding or
 * by a small change in estimated depth. Never apply to a narrow shoulder
 * projection or an actual observed forward reach. */
export function trailingStraightVeto(a:Pick<Arm,'image'|'metric'|'elbow'|'screenSpan'>,
  old:Pick<Arm,'image'|'metric'|'elbow'|'screenSpan'>,recent:Pick<Arm,'image'|'metric'|'elbow'|'screenSpan'>){
  const trailing=(p:typeof a)=>p.screenSpan>=.14&&p.image.y>.85&&p.metric.y>.85&&p.metric.z>.20&&p.elbow>=130;
  return trailing(a)&&trailing(old)&&trailing(recent)&&a.elbow-old.elbow<35;
}
/** Both low hands manipulating wraps or equipment can open an elbow
 * while the actual wrist retracts in estimated depth, not extends.
 * Require independent opposite-hand corroboration and no actual forward
 * motion. This is only a non-close straight-candidate veto, not a
 * prohibition on a low body punch or on one-armed motion. */
export function lowBilateralRetractionVeto(a:Pick<Arm,'image'|'metric'|'elbow'|'reach'>,
  old:Pick<Arm,'image'|'metric'|'elbow'|'reach'>,recent:Pick<Arm,'image'|'metric'|'elbow'>,
  other:Pick<Arm,'image'|'metric'>|undefined,oldOther:Pick<Arm,'image'|'metric'>|undefined){
  return !!other&&!!oldOther&&a.image.y>1.20&&old.image.y>1.20&&recent.image.y>1.15&&
    a.metric.y>.65&&old.metric.y>.55&&recent.metric.y>.60&&
    other.image.y>1.20&&oldOther.image.y>1.20&&other.metric.y>.65&&oldOther.metric.y>.65&&
    old.elbow<115&&a.reach-old.reach<.20&&a.metric.z-old.metric.z>.18&&a.metric.y-old.metric.y>.16&&
    (a.elbow<125&&a.metric.z-recent.metric.z>.025||
      a.elbow<135&&a.metric.z-recent.metric.z>-.08&&other.metric.z-oldOther.metric.z>.20&&other.metric.y-oldOther.metric.y>.15);
}

type CompactGuardArm=Pick<Arm,'image'|'metric'|'elbow'|'projectedElbow'|'reach'|'headScreen'>;
/** A folded guard bob can resemble depth extension on the monocular model.
 * Both elbows remain compact in both streams, and the candidate glove
 * mostly travels upward toward the head, without independent lateral
 * or open-elbow extension evidence.
 * Restrict this to non-close punch/hook labels: actual rising uppercut
 * evidence is handled separately. */
export function compactBilateralGuardVeto(a:CompactGuardArm,old:CompactGuardArm,recent:CompactGuardArm,
  other:CompactGuardArm|undefined,oldOther:CompactGuardArm|undefined){
  const compact=(p:CompactGuardArm)=>p.elbow<=83&&p.projectedElbow<=20&&p.reach<=.88;
  return !!other&&!!oldOther&&[a,old,recent,other,oldOther].every(compact)&&
    Math.abs(a.image.x)<.18&&Math.abs(a.image.x-old.image.x)<.24&&
    a.image.y<-.12&&old.image.y-a.image.y>.34&&old.metric.y-a.metric.y>.17&&
    old.headScreen-a.headScreen>.20&&a.headScreen<.88&&Math.abs(other.image.x)<.30;
}

/** Low folded gloves returning upward and inward to guard after a
 * combination. An apparent depth drift with negligible actual reach
 * gain and a folding projected elbow is not a new straight. The opposite
 * compact glove must independently return upward too. */
export function bilateralGuardReturnVeto(a:CompactGuardArm,old:CompactGuardArm,recent:CompactGuardArm,
  other:CompactGuardArm|undefined,oldOther:CompactGuardArm|undefined){
  return !!other&&!!oldOther&&a.elbow<=100&&old.elbow<=95&&recent.elbow<=100&&
    a.projectedElbow<=38&&old.projectedElbow>=45&&old.projectedElbow-a.projectedElbow>=20&&
    a.reach<=.98&&a.reach-old.reach<.10&&old.metric.z-a.metric.z<.20&&
    a.image.y>.50&&old.image.y>.78&&old.image.y-a.image.y>.24&&a.metric.y>.30&&
    Math.hypot(old.image.x,old.image.y)-Math.hypot(a.image.x,a.image.y)>.25&&
    Math.abs(old.metric.x)-Math.abs(a.metric.x)>.22&&Math.abs(a.metric.x)<.20&&
    other.elbow<100&&oldOther.elbow<100&&other.projectedElbow<48&&
    oldOther.image.y-other.image.y>.25&&oldOther.metric.y-other.metric.y>.10;
}

/** Bilateral low equipment/wrap manipulation at sparse cadence: a
 * seemingly opening elbow actually accompanies inward motion and
 * retreating world depth, with both wrists still low. The previous
 * frame can be the deepest retraction and the last sample can move
 * locally forward again; it is the full measured excursion, not the
 * last noisy derivative, that contradicts a straight. */
export function bilateralLowInwardRetractionVeto(a:CompactGuardArm,old:CompactGuardArm,recent:CompactGuardArm,
  other:CompactGuardArm|undefined,oldOther:CompactGuardArm|undefined){
  return !!other&&!!oldOther&&a.image.y>1.40&&old.image.y>1.40&&recent.image.y>1.40&&
    other.image.y>1.40&&oldOther.image.y>1.25&&a.metric.y>.95&&old.metric.y>.65&&recent.metric.y>.90&&
    other.metric.y>.95&&oldOther.metric.y>.65&&old.elbow<120&&a.elbow>=120&&
    a.metric.z-old.metric.z>.12&&a.metric.y-old.metric.y>.10&&a.reach-old.reach<.13&&
    Math.abs(old.image.x)-Math.abs(a.image.x)>.22&&other.metric.z-oldOther.metric.z>.08;
}

/** A distant, partly occluded limb may be reassigned to a neighbouring
 * person. Its measured *bone lengths* suddenly collapse while both elbow
 * angles still say the arm is nearly straight, and the opposite limb stays
 * long and independently confident. This is a per-arm observation break,
 * not a guessed return pose or a whole-player reset. */
export function collapsedArmAssociation(current:Arm,previous:Arm|undefined,other:Arm|undefined,gap:number){
  if(!previous||!other||!current.segments||!previous.segments||!other.segments)return false;
  const a=current.segments,b=previous.segments,o=other.segments;
  return gap>=10&&gap<=85&&current.screenSpan>=.045&&current.screenSpan<.12&&
    current.screenSpan/previous.screenSpan>=.72&&current.screenSpan/previous.screenSpan<=1.30&&
    current.elbow>=105&&current.projectedElbow>=110&&previous.reach>=.90&&current.reach<.66&&
    a.confidence<.74&&b.confidence>=.58&&o.confidence>=.90&&other.reach>1.10&&
    a.upper+a.fore<(b.upper+b.fore)*.57&&a.upper+a.fore<.71&&
    o.upper+o.fore>1.22&&b.upper+b.fore>=.98;
}

/** A previously measured arm can be attached to another person or limb
 * during a crowded view. Reject a contradictory association only when
 * independent image translation, two model-estimated bone lengths and
 * actual source timing agree. Do not infer identity from speed alone. */
export function observedDistantArmIdentityBreak(frames:readonly Observation[],side:Side){
  if(frames.length!==3)return false;
  const a=frames.map(f=>f.arms[side]),other=side==='left'?'right':'left',b=frames.map(f=>f.arms[other]);
  if(!a.every(measuredArmGeometry))return false;
  const [p,m,e]=a as Arm[],u=m.screenSpan;
  if(u<.10||u>.24||e.screenSpan/u<.85||e.screenSpan/u>1.25)return false;
  const step=(x:Arm,y:Arm,key:'rawWrist'|'rawShoulder')=>Math.hypot(x[key]!.x-y[key]!.x,x[key]!.y-y[key]!.y)/u;
  const inflation=measuredDelivery(frames,3,36,48,72,96,45)&&
    p.elbow>=145&&m.elbow>=145&&e.elbow>=145&&p.projectedElbow>=155&&m.projectedElbow>=155&&e.projectedElbow>=140&&
    [p,m,e].every(x=>x.image.y>=1.20&&x.segments!.confidence>=.68&&x.segments!.confidence<=.88)&&
    !b[0]&&!b[1]&&measuredArmGeometry(b[2])&&b[2].segments!.confidence<=.55&&
    e.segments!.upper>=m.segments!.upper*1.65&&e.segments!.fore>=m.segments!.fore*1.60&&
    e.segments!.upper>=p.segments!.upper*1.35&&e.segments!.fore>=p.segments!.fore*1.45&&
    step(m,e,'rawWrist')>=2.1&&step(m,e,'rawShoulder')>=.70&&step(p,m,'rawWrist')<=.45&&
    e.metric.z<=m.metric.z-1.0&&e.reach>=m.reach+.65&&e.seatedThigh===true;
  // Adjacent sparse observations can expose a different contradiction:
  // previously measured raised thighs and two long low arm observations,
  // then an abrupt folded reassignment with bone/torso inconsistency, not
  // just a quick voluntary retraction. This breaks the arm observation;
  // it does not consume a punch or invent a missing counterpart.
  const collapse=measuredDelivery(frames,3,75,95,150,190,55)&&b.every(x=>!x)&&
    p.seatedThigh===true&&m.seatedThigh===true&&
    p.elbow>=145&&m.elbow>=145&&p.projectedElbow>=140&&m.projectedElbow>=140&&
    p.reach>=1.9&&m.reach>=2.4&&p.image.y>=1.25&&m.image.y>=1.25&&
    e.elbow<=85&&e.projectedElbow<=85&&e.reach<=m.reach*.55&&
    e.segments!.upper<=m.segments!.upper*.65&&e.segments!.fore<=m.segments!.fore*.94&&
    [p,m,e].every(x=>x.segments!.confidence>=.72&&x.segments!.confidence<=.90)&&
    step(m,e,'rawWrist')>=2.05&&step(m,e,'rawShoulder')>=.82&&
    m.metric.z< -1.8&&e.metric.z>=m.metric.z+1.0&&
    Math.abs(m.image.x)-Math.abs(e.image.x)>=1.0&&
    !!m.hipImage&&!!e.hipImage&&Math.abs(m.hipImage.x-e.hipImage.x)>=2.5;
  return !!(inflation||collapse);
}

/** A low seated handle track has already collapsed into a different
 * folded association. Reopening it immediately while the shoulder and
 * wrist translate together is not evidence for an independent rising
 * strike. Use a measured earlier raised thigh, the actual sparse source
 * sequence and the endpoint's lack of reach/depth gain. */
export function observedDistantSeatedAssociationRise(frames:readonly Observation[],side:Side){
  if(frames.length!==4||frames.some(f=>f.sourceInvalid||!Number.isFinite(f.sourceAt)||!Number.isFinite(f.at)))return false;
  const src=frames.slice(1).map((f,i)=>f.sourceAt!-frames[i].sourceAt!),wall=frames.slice(1).map((f,i)=>f.at-frames[i].at);
  if(src[0]<75||src[0]>95||src[1]<35||src[1]>50||src[2]<110||src[2]>140||
    wall.some(v=>v<12||v>160)||Math.abs(wall.reduce((a,b)=>a+b,0)-src.reduce((a,b)=>a+b,0))>50)return false;
  const other=side==='left'?'right':'left',track=frames.map(f=>f.arms[side]);
  if(!track.every(measuredArmGeometry)||frames.some(f=>f.arms[other]))return false;
  const [p,m,n,e]=track as Arm[],u=m.screenSpan;
  if(u<.09||u>.19||p.screenSpan/u<.85||p.screenSpan/u>1.20||e.screenSpan/u<.95||e.screenSpan/u>1.25)return false;
  const ds=(x:Arm,y:Arm)=>y.rawShoulder!.x-x.rawShoulder!.x,dx=(x:Arm,y:Arm)=>y.rawWrist!.x-x.rawWrist!.x;
  return p.seatedThigh===true&&p.elbow>=145&&p.projectedElbow>=140&&p.reach>=2.4&&p.image.y>=1.25&&
    m.elbow<=85&&m.projectedElbow<=85&&m.reach<=p.reach*.55&&m.segments!.upper<=p.segments!.upper*.65&&
    p.metric.z<=-1.8&&m.metric.z>=p.metric.z+1.0&&Math.abs(dx(p,m))>=1.8*u&&Math.abs(ds(p,m))>=.60*u&&
    [p,m,n,e].every(x=>x.segments!.confidence>=.72&&x.segments!.confidence<=.9)&&
    n.elbow>=85&&n.elbow<=115&&n.projectedElbow<=90&&e.elbow>=85&&e.elbow<=115&&e.projectedElbow<=90&&
    e.image.y>=.45&&e.image.y<=.95&&e.image.y<n.image.y-.15&&
    Math.abs(dx(n,e))>=.40*u&&Math.abs(dx(n,e)-ds(n,e))<=.16*u&&
    e.reach<=n.reach+.04&&e.metric.z>=n.metric.z-.13&&
    e.rawWrist!.y<n.rawWrist!.y-.40*u&&e.rawShoulder!.y<n.rawShoulder!.y-.12*u;
}

/** In a near-side-profile view the shoulder denominator shrinks while
 * the glove remains by the face. Verify the actual unnormalized screen
 * displacement and depth, rather than treating the scale change as a hook. */
export function profileGuardScaleVeto(a:Arm,old:Arm,recent:Arm){
  const physicalImageTravel=Math.hypot(a.image.x*a.screenSpan-old.image.x*old.screenSpan,
    a.image.y*a.screenSpan-old.image.y*old.screenSpan)/old.screenSpan;
  const nearCollapsed=old.screenSpan>=.05&&a.screenSpan>=.045&&a.screenSpan<.060&&a.screenSpan<old.screenSpan*.90&&
    a.elbow<=95&&old.elbow<=95&&recent.elbow<=95&&a.projectedElbow<=70&&old.projectedElbow<=75&&physicalImageTravel<.28;
  // A strongly folded sideways guard at normal camera cadence can
  // collapse from a wider starting denominator. Demand even more actual
  // folding and near-constant raw head distance, not just scale change.
  const turningGuard=old.screenSpan>=.075&&a.screenSpan>=.060&&a.screenSpan<.080&&a.screenSpan<old.screenSpan*.76&&
    a.elbow<=78&&old.elbow<=75&&recent.elbow<=78&&a.projectedElbow<=60&&old.projectedElbow<=65&&
    physicalImageTravel<.39&&Math.abs(a.headScreen*a.screenSpan-old.headScreen*old.screenSpan)<.028;
  return (nearCollapsed||turningGuard)&&Math.abs(a.metric.z-old.metric.z)<.13&&Math.abs(a.metric.z-recent.metric.z)<.12&&
    Math.abs(a.headScreen*a.screenSpan-old.headScreen*old.screenSpan)<.035;
}

/** A low, nearly extended arm crosses the torso while retreating in
 * world depth. The independently observed opposite arm stays at its side;
 * the apparent sweep can originate from a briefly mistracked wrist. */
export function loweringExtendedSweepVeto(a:Arm,old:Arm,recent:Arm,other:Arm|undefined,oldOther:Arm|undefined){
  return !!other&&!!oldOther&&a.elbow>=130&&old.elbow>=120&&recent.elbow>=120&&
    a.projectedElbow>=135&&old.projectedElbow>=130&&a.reach<=1.08&&a.reach-old.reach<.10&&
    a.image.y>1.10&&a.metric.y>.60&&a.image.y-old.image.y>.50&&a.metric.y-old.metric.y>.32&&
    a.metric.z-old.metric.z>.38&&Math.abs(a.metric.x-old.metric.x)>.55&&
    other.image.y>1.8&&oldOther.image.y>1.8&&other.metric.y>.95&&oldOther.metric.y>.95;
}

/** Narrow shoulder projection can hide a fully dangling arm. Raw
 * projected wrist displacement stays tiny and depth does not advance. */
export function narrowDanglingVeto(a:Arm,old:Arm,recent:Arm){
  return [a,old,recent].every(x=>x.screenSpan>=.045&&x.screenSpan<.085&&x.elbow>=140&&
    x.projectedElbow>=140&&x.image.y>3.0&&x.metric.y>1.10&&x.metric.z>-.18)&&
    old.metric.z-a.metric.z<.10&&Math.abs(a.metric.x-old.metric.x)<.15&&
    Math.hypot(a.image.x*a.screenSpan-old.image.x*old.screenSpan,
    a.image.y*a.screenSpan-old.image.y*old.screenSpan)<.025;
}

/** Final kata/rest posture: both observed long low arms open outward
 * while actually retracting in depth. Narrow-scale image drift is not
 * forward striking; require opposite-arm corroboration and stable scale. */
export function bilateralLowRestSpreadVeto(a:Arm,old:Arm,recent:Arm,other:Arm|undefined,oldOther:Arm|undefined,side:Side,sign:number){
  if(!other||!oldOther||Math.abs(sign)!==1)return false;
  const low=(x:Arm)=>x.screenSpan>=.055&&x.screenSpan<=.11&&x.image.y>.90&&x.metric.y>.88&&x.elbow>=110;
  if(![a,old,recent,other,oldOther].every(low)||a.elbow<135||other.elbow<130||
    a.projectedElbow<140||other.projectedElbow<150||oldOther.elbow<125||
    Math.max(a.screenSpan,old.screenSpan,recent.screenSpan)/Math.min(a.screenSpan,old.screenSpan,recent.screenSpan)>1.15)return false;
  const direction=side==='left'?1:-1;
  const retreat=(p:Arm,r:Arm,d:number)=>p.metric.z-r.metric.z>.15&&p.reach-r.reach<.12&&
    (p.image.x-r.image.x)*d*sign>.18&&(p.metric.x-r.metric.x)*d>.12&&
    Math.abs(p.image.y-r.image.y)<.25&&Math.abs(p.metric.y-r.metric.y)<.18;
  return retreat(a,old,direction)&&retreat(other,oldOther,-direction)&&
    recent.metric.z-old.metric.z>.12&&a.metric.z-recent.metric.z>-.04&&a.reach-recent.reach<.10;
}

/** Two observed arms rising out of a fitness posture, not an isolated
 * uppercut. The active arm is already long, the opposite also rises
 * substantially during the recent contiguous real observation sequence.
 * This only vetoes individual straight/uppercut candidates; other movement remains. */
export function bilateralConditioningRise(a:Arm,other:Arm|undefined,
  observations:readonly Observation[],side:Side,now:number){
  const opposite=side==='left'?'right':'left';
  const finite=(x:Arm)=>[x.elbow,x.projectedElbow,x.reach,x.screenSpan,...Object.values(x.image),...Object.values(x.metric)].every(Number.isFinite);
  if(!other||!finite(a)||!finite(other)||!Number.isFinite(now)||a.elbow<125||a.projectedElbow<105||a.screenSpan<.045||a.screenSpan>.13||a.image.y>.80||a.metric.y>.47||
    other.image.y>.55||other.metric.y>.48||a.metric.z>-.65||other.metric.z>-.65||a.reach<1.0||
    observations.length<3||observations.some((f,i)=>!Number.isFinite(f.at)||f.at>=now||!f.arms[side]||!f.arms[opposite]||!finite(f.arms[side]!)||!finite(f.arms[opposite]!)||i>0&&
      (f.at<=observations[i-1].at||f.at-observations[i-1].at>65))||now-observations[observations.length-1].at>65)return false;
  if(other.elbow<100&&!observations.some(f=>now-f.at<=95&&f.arms[opposite]!.elbow>=110))return false;
  return BODY_SIDES.every(s=>{
    const cur=s===side?a:other;
    return observations.some(f=>{
      const prev=f.arms[s]!;
      return now-f.at>=95&&now-f.at<=210&&prev.screenSpan>=.045&&prev.screenSpan<=.15&&prev.elbow>=100&&
        prev.image.y>1.0&&prev.metric.y>.7&&prev.image.y-cur.image.y>.65&&prev.metric.y-cur.metric.y>.35&&
        prev.image.y*prev.screenSpan-cur.image.y*cur.screenSpan>.065;
    });
  });
}

/** An opening projected forearm still close to its compact 3D guard can
 * be a lateral parry instead of a straight. No independent depth drive
 * or extension, and the opposite remains compact and observed. */
export function compactParryStraightVeto(a:Arm,old:Arm,recent:Arm,other:Arm|undefined,
  oldOther:Arm|undefined,latest:Arm|undefined,gap:number){
  if(!other||!oldOther||!latest||old.elbow>95||old.projectedElbow>15||recent.elbow>105||
    other.elbow>100||oldOther.elbow>100||a.elbow>112||a.projectedElbow>75||
    old.metric.z-a.metric.z>=.23||a.reach-old.reach>=.20)return false;
  const rising=a.elbow<105&&a.reach-old.reach<.08&&old.metric.z-a.metric.z<.08&&
    old.image.y-a.image.y>.30&&old.metric.y-a.metric.y>.25&&
    Math.abs(a.image.x-old.image.x)>.34&&Math.abs(a.metric.x-old.metric.x)>.34;
  // A single abrupt apparent elbow opening in the otherwise held guard
  // is not enough to accept a straight at high cadence.
  const jump=gap>=10&&gap<=25&&a.projectedElbow-latest.projectedElbow>38&&
    a.elbow-latest.elbow>15&&a.image.y-latest.image.y>.30&&
    Number.isFinite(a.headScreen)&&Number.isFinite(old.headScreen)&&a.headScreen>1.0&&old.headScreen>.95&&a.metric.y-latest.metric.y>.15;
  return rising||jump;
}

/** A raised arm retracts tightly back toward the face after a parry.
 * A diagonal image path alone is not a slash when both elbow streams
 * fold, reach shortens substantially and world depth retreats. */
export function foldedDiagonalReturnVeto(a:Arm,old:Arm,recent:Arm,other:Arm|undefined){
  return !!other&&a.elbow<=75&&a.projectedElbow<=25&&old.elbow>=105&&old.projectedElbow>=65&&
    old.reach-a.reach>.43&&old.metric.z<a.metric.z-.35&&a.headScreen<.65&&old.headScreen>.90&&
    old.headScreen-a.headScreen>.35&&a.image.y-old.image.y>.28&&a.metric.y-old.metric.y>.18&&
    other.elbow<95&&recent.reach>a.reach+.22;
}

/** A pair of hands held at the waist may acquire false shoulder-relative
 * extension while the torso bounces. Require independently visible hips
 * and three actual bilateral samples with small hip-relative motion.
 * This is never applied to a cropped/unknown hip or a real forward drive. */
export function handsOnWaistVeto(a:Arm,old:Arm,recent:Arm,other:Arm|undefined,oldOther:Arm|undefined,recentOther:Arm|undefined,frames:readonly Observation[],side:Side,now:number){
  const opposite=side==='left'?'right':'left';
  const elapsed=now-frames[0]?.at,gap=now-frames[frames.length-1]?.at;
  if(!other||!oldOther||!recentOther||frames.length<2||gap<45||gap>85||elapsed<115||elapsed>235||
    frames.some((f,i)=>!Number.isFinite(f.at)||!f.arms[side]||!f.arms[opposite]||i>0&&(f.at<=frames[i-1].at||f.at-frames[i-1].at>85)))return false;
  const low=(x:Arm)=>!!x.hipImage&&[x.hipImage.x,x.hipImage.y,x.metric.y,x.metric.z,x.image.y,x.elbow,x.projectedElbow,x.screenSpan].every(Number.isFinite)&&
    x.image.y>1.25&&x.metric.y>.96&&x.metric.z>-.48&&x.elbow>=90&&x.elbow<135&&x.hipImage.y<-.15&&x.hipImage.y>-.79&&Math.hypot(x.hipImage.x,x.hipImage.y)<.85;
  if(![a,old,recent,other,oldOther,recentOther].every(low)||frames.some(f=>!low(f.arms[side]!)||!low(f.arms[opposite]!)))return false;
  const shift=(x:Arm,y:Arm)=>Math.hypot(x.hipImage!.x-y.hipImage!.x,x.hipImage!.y-y.hipImage!.y);
  return a.screenSpan>=.075&&a.screenSpan<=.16&&a.screenSpan/old.screenSpan>.82&&a.screenSpan/old.screenSpan<1.22&&
    old.metric.z-a.metric.z<.16&&recent.metric.z-a.metric.z<.14&&oldOther.metric.z-other.metric.z<.19&&
    Math.abs(a.image.y-old.image.y)<.24&&a.projectedElbow-old.projectedElbow<14&&
    a.metric.y>=old.metric.y-.04&&shift(a,old)<.30&&shift(a,recent)<.14&&shift(other,oldOther)<.20&&shift(other,recentOther)<.14;
}

/** A low lateral shift toward the original hip is not an attacking arc.
 * Both real hips and both arms must remain observed through the short
 * interval, the candidate wrist must move DOWN toward its own hip, and
 * neither the shoulder-relative depth nor reach may drive forward.
 * Preserve a low hook that actually departs the hip or sweeps upward. */
export function waistReturnHookVeto(a:Arm,old:Arm,recent:Arm,other:Arm|undefined,oldOther:Arm|undefined,recentOther:Arm|undefined,frames:readonly Observation[],side:Side,now:number){
  const opposite=side==='left'?'right':'left';
  const elapsed=now-frames[0]?.at,gap=now-frames[frames.length-1]?.at;
  if(!other||!oldOther||!recentOther||frames.length<2||gap<45||gap>85||elapsed<115||elapsed>235||
    frames.some((f,i)=>!Number.isFinite(f.at)||!f.arms[side]||!f.arms[opposite]||i>0&&(f.at<=frames[i-1].at||f.at-frames[i-1].at>85)))return false;
  const low=(x:Arm)=>!!x.hipImage&&[x.hipImage.x,x.hipImage.y,x.metric.y,x.metric.z,x.image.y,x.elbow,x.projectedElbow,x.screenSpan,x.reach].every(Number.isFinite)&&
    x.image.y>1.45&&x.metric.y>1.00&&x.metric.z>-.32&&x.elbow>=105&&x.elbow<150&&x.hipImage.y<-.15&&x.hipImage.y>-.85&&
    Math.hypot(x.hipImage.x,x.hipImage.y)<1.08;
  if(![a,old,recent,other,oldOther,recentOther].every(low)||frames.some(f=>!low(f.arms[side]!)||!low(f.arms[opposite]!)))return false;
  const near=(x:Arm)=>Math.hypot(x.hipImage!.x,x.hipImage!.y);
  return a.screenSpan>=.05&&a.screenSpan<.12&&a.screenSpan/old.screenSpan>.82&&a.screenSpan/old.screenSpan<1.22&&
    near(a)<.53&&near(old)-near(a)>.28&&near(recent)-near(a)>.24&&
    a.hipImage!.y-old.hipImage!.y>.16&&a.hipImage!.y-recent.hipImage!.y>.08&&
    a.image.y-old.image.y>.12&&a.metric.y-old.metric.y>-.025&&
    old.metric.z-a.metric.z<.07&&recent.metric.z-a.metric.z<.08&&a.reach-old.reach<.04&&recent.reach-a.reach>.045&&
    a.projectedElbow-old.projectedElbow<12&&oldOther.metric.z-other.metric.z<.13;
}

/** A seated player can slide a resting palm sideways across the lap.
 * A hip-relative image excursion and uncertain 3-D reach may resemble
 * a hook even while the wrist remains at the same actual lap height.
 * Require a genuinely visible near-horizontal opposite thigh, both
 * observed hips and a continuous low bilateral arm history. A cropped
 * thigh is unknown, not evidence of sitting. */
export function seatedThighProof(shoulder:Vec3,hip:Vec3,knee:Vec3){
  const thigh=sub(knee,hip),len=Math.hypot(thigh.x,thigh.y,thigh.z),bend=angle(shoulder,hip,knee);
  return Number.isFinite(len)&&len>=.12&&len<=.75&&Number.isFinite(bend)&&bend>=55&&bend<=110&&Math.abs(thigh.y)/len<.25;
}
export function lapSlideNonStrikeVeto(a:Arm,old:Arm,recent:Arm,other:Arm|undefined,oldOther:Arm|undefined,recentOther:Arm|undefined,frames:readonly Observation[],side:Side,now:number,screenOutward:number,sourceAt?:number,sourceInvalid=false){
  const opposite=side==='left'?'right':'left';
  if(Math.abs(screenOutward)!==1||!other||!oldOther||!recentOther||frames.length<5||sourceInvalid||
    frames.some(f=>!Number.isFinite(f.at)||!f.arms[side]||!f.arms[opposite]))return false;
  // A real 30fps media stream can arrive on alternating 16.7/50ms
  // callbacks. Only if EVERY sample carries consistent actual source
  // provenance may that source cadence corroborate the resting interval.
  // Never bridge a hard wall gap, mix clocks, or pad a missing observation.
  const wallTimes=[...frames.map(f=>f.at),now];
  const hasSource=sourceAt!==undefined||frames.some(f=>f.sourceAt!==undefined);
  const times=hasSource?[...frames.map(f=>f.sourceAt),sourceAt]:wallTimes;
  if(times.some(t=>t===undefined||!Number.isFinite(t))||!Number.isFinite(now))return false;
  const elapsed=times[times.length-1]!-times[0]!;
  if(elapsed<155||elapsed>260||times.some((t,i)=>i>0&&(t!-times[i-1]!<18||t!-times[i-1]!>50)))return false;
  if(hasSource&&(Math.abs(now-frames[0].at-elapsed)>50||wallTimes.some((t,i)=>i>0&&
    (t-wallTimes[i-1]<10||t-wallTimes[i-1]>75||Math.abs(t-wallTimes[i-1]-(times[i]!-times[i-1]!))>40))))return false;
  const lap=(x:Arm)=>!!x.hipImage&&[x.hipImage.x,x.hipImage.y,x.metric.y,x.metric.z,x.image.y,x.projectedElbow,x.screenSpan,x.reach,x.borderY].every(Number.isFinite)&&
    x.image.y>.66&&x.image.y<1.15&&x.metric.y>1.08&&x.borderY>.73&&x.hipImage.y>-.24&&x.hipImage.y<.08&&Math.hypot(x.hipImage.x,x.hipImage.y)<.56;
  const slide=(x:Arm)=>lap(x)&&x.projectedElbow>=65&&x.projectedElbow<104&&Math.abs(x.borderY-old.borderY)<.019&&
    Math.abs(x.hipImage!.y-old.hipImage!.y)<.09&&Math.abs(x.screenSpan/old.screenSpan-1)<.14;
  const rest=(x:Arm)=>lap(x)&&x.seatedThigh===true&&Math.abs(x.borderY-oldOther.borderY)<.035&&
    Math.hypot(x.hipImage!.x-oldOther.hipImage!.x,x.hipImage!.y-oldOther.hipImage!.y)<.16;
  if(![a,old,recent].every(slide)||![other,oldOther,recentOther].every(rest)||
    frames.some(f=>!slide(f.arms[side]!)||!rest(f.arms[opposite]!)))return false;
  const hipAcross=(old.hipImage!.x-a.hipImage!.x)*screenOutward;
  return a.screenSpan>=.23&&a.screenSpan<.46&&hipAcross>.16&&Math.abs(a.image.y-old.image.y)<.09&&
    a.metric.y>=old.metric.y-.035&&old.metric.z-a.metric.z<.31&&recent.metric.z-a.metric.z<.15&&
    a.reach-old.reach<.22&&a.projectedElbow-old.projectedElbow<12&&oldOther.metric.z-other.metric.z<.14;
}

/** A short reference can reclassify the same already-proved lap
 * excursion as a straight. Only reject that reference as well when its
 * own measured geometry has no separate strong arm departure. */
export function lapSlideCandidateCompatible(a:Arm,old:Arm,recent:Arm){
  return Math.abs(a.borderY-old.borderY)<.019&&a.metric.y>=old.metric.y-.05&&
    a.projectedElbow-old.projectedElbow<15&&a.projectedElbow-recent.projectedElbow<15&&
    old.metric.z-a.metric.z<.31&&a.reach-old.reach<.22;
}

/** Lateral up-parry with a still folded elbow and no independent
 * forward reach; may be above the shoulder without being a punch. A
 * separate very tight face-cover case needs the opposite glove to retreat
 * downward at the same time, and no strongly open projected elbow. */
export function lateralParryRiseVeto(a:Arm,old:Arm,recent:Arm,other:Arm|undefined,oldOther:Arm|undefined){
  if(!other||!oldOther)return false;
  const weakDrive=a.elbow<100&&old.elbow<97&&recent.elbow<105&&a.projectedElbow<50&&
    a.reach-old.reach<.04&&old.metric.z-a.metric.z<.10&&
    old.image.y-a.image.y>.35&&old.metric.y-a.metric.y>.35&&
    Math.abs(a.metric.x-old.metric.x)>.24&&a.headScreen<.95&&
    other.elbow<105&&other.projectedElbow<55&&oldOther.elbow<105;
  const faceShift=a.headScreen<.16&&old.headScreen<.90&&old.headScreen-a.headScreen>.5&&
    a.elbow<125&&old.elbow<95&&a.projectedElbow<90&&a.reach-old.reach<.36&&old.metric.z-a.metric.z<.40&&
    old.image.y-a.image.y>.50&&old.metric.y-a.metric.y>.45&&Math.abs(a.metric.x-old.metric.x)<.16&&
    other.image.y-oldOther.image.y>.25&&other.metric.y-oldOther.metric.y>.28;
  return weakDrive||faceShift;
}

/** Close-mode outward up-parry with compact initial arm, limited reach
 * and depth, and independently held compact opposite glove. A true
 * upward strike with substantial forward or medial motion is unblocked. */
export function closeOutwardParryVeto(pk:Arm,rest:Arm,other:Arm|undefined,side:Side,sign:number){
  if(!other||Math.abs(sign)!==1)return false;
  const direction=side==='left'?1:-1;
  return rest.elbow<105&&pk.elbow<=122&&pk.projectedElbow<95&&pk.reach-rest.reach<.15&&
    rest.metric.z-pk.metric.z<.19&&pk.metric.y<-.25&&rest.metric.y-pk.metric.y>.65&&
    (pk.image.x-rest.image.x)*sign*direction>.45&&(pk.metric.x-rest.metric.x)*direction>.42&&
    pk.headScreen>=rest.headScreen-.14&&other.elbow<102&&other.projectedElbow<35&&other.image.y<.20;
}

/** Cover parry just independently disproved on the other arm. A
 * concurrent compact guard drift or low retreating adjustment is not
 * an independent opposite-hand strike. Require current visible geometry. */
export function pairedParryOtherVeto(a:Arm,old:Arm,other:Arm|undefined,kind:Evidence['kind']){
  if(!other)return false;
  const folded=kind==='punch'&&a.elbow<105&&old.elbow<95&&a.projectedElbow<60&&
    old.projectedElbow-a.projectedElbow>8&&a.reach-old.reach<.02&&old.metric.z-a.metric.z<.18&&
    a.headScreen<.60&&old.headScreen<.85&&a.image.y<.20&&a.metric.y<.30;
  const dropping=(kind==='hook'||kind==='punch')&&a.elbow>=116&&a.image.y>.70&&a.metric.y>.75&&
    a.image.y-old.image.y>.20&&a.metric.y-old.metric.y>.23&&a.metric.z-old.metric.z>.20&&a.reach-old.reach<.12&&
    other.headScreen<.22&&other.metric.y<-.10;
  return folded||dropping;
}

/** Close frontal guard lowering isn't a body shot if the measured peak
 * is still bent and physically retreating with no reach gain, and the
 * opposite arm is an observed compact guard. */
export function closeSingleLoweringVeto(pk:Arm,rest:Arm,other:Arm|undefined){
  return !!other&&pk.elbow<=95&&rest.elbow<=110&&pk.elbow-rest.elbow<2&&
    pk.projectedElbow-rest.projectedElbow<22&&pk.reach-rest.reach<.07&&
    pk.metric.z-rest.metric.z>.12&&pk.image.y-rest.image.y>.35&&pk.metric.y-rest.metric.y>.35&&
    other.elbow<=100&&other.projectedElbow<40;
}

/** A stationary low guard may be encoded as almost overlapping
 * wrist/elbow coordinates while its 3-D elbow rotates toward extension.
 * Demand a measured quiet excursion plateau, weak independent depth and
 * the raw projected forearm collapse, not simply a low punch posture. */
export function closeCompressedGuardPlateau(pk:Arm,rest:Arm,other:Arm|undefined,frames:readonly {at:number;arm?:Arm}[],now:number,start:number){
  const fore=(a:Arm)=>Math.hypot(a.image.x-a.elbowImage.x,a.image.y-a.elbowImage.y);
  if(!other||now-start<105||frames.length<5||frames[0].at!==start||frames[frames.length-1]?.at!==now||
    frames.some((f,i)=>!f.arm||!Number.isFinite(f.at)||i>0&&(f.at<=frames[i-1].at||f.at-frames[i-1].at>65))||rest.projectedElbow>25||
    pk.projectedElbow<120||pk.elbow<110||pk.elbow>130||fore(pk)>.21||fore(rest)<.40||
    rest.metric.z-pk.metric.z>=.23||Math.abs(pk.metric.x-rest.metric.x)>.13||
    pk.image.y-rest.image.y<.35||pk.metric.y-rest.metric.y<.26||
    other.elbow>100||other.projectedElbow>70)return false;
  const first=frames[0].arm!;
  return frames.every(f=>{const a=f.arm!;return a.image.y>.44&&a.metric.y>.43&&
    Math.abs(a.image.x-first.image.x)<.20&&Math.abs(a.image.y-first.image.y)<.24&&
    Math.abs(a.metric.z-first.metric.z)<.15;});
}

/** Close shoulder-turn ambiguity: a rising arm with weak depth, reach
 * contraction and a large scale collapse, plus a genuinely observed
 * extended opposite arm displaced across the projected torso. */
export function closeTurningRiseVeto(pk:Arm,rest:Arm,other:Arm|undefined){
  return !!other&&rest.screenSpan>=.17&&pk.screenSpan<rest.screenSpan*.68&&
    other.screenSpan<rest.screenSpan*.72&&Math.abs(other.image.x)>1.8&&other.elbow>=120&&other.projectedElbow>=145&&
    pk.reach<rest.reach-.10&&rest.metric.z-pk.metric.z<.12&&Math.abs(pk.metric.x-rest.metric.x)<.18&&
    rest.metric.y-pk.metric.y>.55&&pk.metric.y<-.12;
}

/** A compact wrist rising directly onto the face in both streams is a
 * cover/parry, not an upward attack. Independent reach/forward drive
 * takes precedence, as does an observed open elbow. */
export function compactFaceCoverRiseVeto(a:Arm,old:Arm,other:Arm|undefined){
  return !!other&&a.headScreen<.28&&old.headScreen<.9&&a.elbow<110&&old.elbow<95&&
    a.projectedElbow<70&&old.metric.z-a.metric.z<.26&&a.reach-old.reach<.20&&
    old.image.y-a.image.y>.35&&old.metric.y-a.metric.y>.38&&
    Math.abs(a.metric.x-old.metric.x)<.12&&other.elbow<105&&other.projectedElbow<25;
}

/** In close mode both raised, folded gloves may descend together in a
 * dance or guard reset. A genuine low straight opens independently;
 * explicitly require folded peaks and weak reach/depth of BOTH arms. */
export function closeBilateralLoweringVeto(pk:Arm,rest:Arm,otherPeak:Arm|undefined,otherRest:Arm|undefined){
  if(!otherPeak||!otherRest)return false;
  const lowering=(p:Arm,r:Arm)=>p.elbow<=105&&r.elbow<=108&&p.projectedElbow<32&&
    r.image.y<-.10&&r.metric.y<-.20&&p.image.y-r.image.y>.54&&p.metric.y-r.metric.y>.53&&
    r.metric.z-p.metric.z<.13&&p.reach-r.reach<.20;
  return pk.projectedElbow<15&&pk.elbow-rest.elbow<10&&lowering(pk,rest)&&lowering(otherPeak,otherRest);
}

/** Close-mode guard lift: a compact glove can move toward the forehead
 * as the elbow lifts, fooling the projected straight-drive cue. Both views
 * still show a deeply bent arm and little independent forward travel. */
export function closeFoldedGuardVeto(peak:CompactGuardArm,rest:CompactGuardArm,other:CompactGuardArm|undefined){
  const compact=(p:CompactGuardArm)=>p.elbow<=85&&p.projectedElbow<=20&&p.reach<=.90;
  return !!other&&[peak,rest,other].every(compact)&&peak.headScreen<.82&&
    Math.abs(peak.image.x-rest.image.x)<.20&&peak.image.y<-.15&&rest.image.y-peak.image.y>=.20&&
    rest.metric.z-peak.metric.z<.20;
}

/** A low forearm moving outward during a rising/lunging exercise can
 * look like a straight in the metric estimate even as the image forearm
 * overlaps the upper arm. Require repeated low projected folding and
 * non-forward depth in BOTH the old reference and recent real sample.
 * A genuine foreshortened straight with independent forward extension
 * or a substantially open metric elbow is deliberately not vetoed. */
export function foldedLowOutwardVeto(a:Pick<Arm,'image'|'metric'|'elbow'|'projectedElbow'>,
  old:Pick<Arm,'image'|'metric'>,recent:Pick<Arm,'image'|'metric'|'elbow'|'projectedElbow'>,outward:number){
  return a.projectedElbow<25&&recent.projectedElbow<25&&a.elbow<125&&recent.elbow<105&&
    a.image.y>.55&&recent.image.y>.40&&a.metric.y>.25&&recent.metric.y>.20&&
    old.metric.z-a.metric.z<.08&&recent.metric.z-a.metric.z<.08&&
    (a.image.x-old.image.x)*outward>.12&&
    (a.image.x-recent.image.x)*outward>.06;
}
/** A protecting glove can approach/cover a face as the shoulders turn.
 * The veto is deliberately only for bent, weakly driven non-close candidates. */
export function nonCloseCoverVeto(kind:Evidence['kind'],elbow:number,head:number,oldHead:number,projected:number,forward:number){
  return kind==='hook'&&elbow<105&&head<.18&&forward<.22||
    kind==='punch'&&(elbow<80&&projected<.23&&head<.72||
      elbow<85&&head<.65&&oldHead-head>.18&&forward<.22);
}

type CoverSample={at:number;headScreen:number;elbow:number};
/** Do not interpret a held protective glove as the other hand's next punch.
 * Require multiple observed frames after the first punch, not a blind delay. */
export function heldCoverAfterOtherHit(now:number,current:CoverSample,history:readonly CoverSample[]){
  return current.elbow<110&&current.headScreen<.65&&history.length>=2&&now-history[0].at>=80&&
    history.every(f=>f.headScreen<.70&&f.elbow<115);
}
/** Strong independent extension through the face projection is a straight,
 * even when a 2D arm sweep overlaps. A wide hook origin stays a hook. */
export function foreshortenedStraightEvidence(peak:Pick<Arm,'elbow'|'reach'|'headScreen'>,
  rest:Pick<Arm,'elbow'|'reach'|'headScreen'>,forward:number,horizontal:boolean,depth:boolean){
  return horizontal&&depth&&peak.elbow>=135&&peak.elbow-rest.elbow>=35&&peak.reach-rest.reach>=.25&&
    forward>=.30&&rest.headScreen<.70&&peak.headScreen<.40;
}

/** A nearly overlapping 2D arm and a folded 3D estimate jointly
 * contradict a straight. A face-level folded cover is not an uppercut.
 * A genuinely extended metric elbow may still project as a small angle. */
export function foldedStrikeVeto(kind:Evidence['kind'],elbow:number,projectedElbow:number,headScreen:number,close:boolean){
  return projectedElbow<12&&(kind==='punch'&&elbow<95||
    close&&kind==='uppercut'&&elbow<90&&headScreen<.35);
}

type EdgeArm=Pick<Arm,'borderY'|'headScreen'|'image'|'metric'|'elbowImage'|'elbow'|'reach'>;
/** A high shot that will leave a close frame must be proven while still
 * visible. A low rising arc and a high opening straight are separate paths;
 * don't classify the unseen return or replace an existing hook trajectory. */
export function edgeRiseProof(a:EdgeArm,r:EdgeArm,otherY:number,oldOtherY:number){
  return a.borderY>.015&&a.borderY<.14&&Number.isFinite(a.headScreen)&&a.headScreen>.65&&
    a.image.y<-.85&&a.metric.y<-.65&&r.image.y>.40&&r.metric.y>.35&&
    r.image.y-a.image.y>1.25&&r.metric.y-a.metric.y>1.0&&
    r.image.y-a.image.y>Math.abs(a.image.x-r.image.x)*1.25&&
    r.elbowImage.y-a.elbowImage.y>.40&&Math.abs(otherY-oldOtherY)<.60;
}
export function edgeStraightProof(a:EdgeArm,r:EdgeArm,elapsed:number){
  return a.borderY>.015&&a.borderY<.11&&r.image.y<.30&&r.metric.y<.30&&a.image.y<-.9&&
    a.elbow>=125&&a.elbow-r.elbow>=35&&a.reach-r.reach>=.25&&
    r.image.y-a.image.y>.85&&r.metric.y-a.metric.y>.65&&elapsed>=25&&elapsed<=160;
}

/** Sparse close-camera observations can contain only one visible high
 * extension peak before retraction. A strongly opening projected AND
 * metric elbow plus an independent quiet opposite hand is enough to
 * confirm that observed straight. Never extrapolate a missing wrist. */
export function sparseHighStraightProof(a:Pick<Arm,'borderY'|'elbow'|'projectedElbow'|'reach'|'image'|'metric'>,
  rest:Pick<Arm,'elbow'|'projectedElbow'|'reach'|'image'|'metric'>,
  other:Pick<Arm,'elbow'|'image'>|undefined,previousOther:Pick<Arm,'image'>|undefined,gap:number){
  return gap>=85&&gap<=150&&a.borderY>.015&&a.borderY<.24&&rest.elbow<=105&&
    a.elbow>=125&&a.elbow-rest.elbow>=35&&a.projectedElbow>=105&&a.projectedElbow-rest.projectedElbow>=55&&
    a.reach-rest.reach>=.20&&rest.image.y-a.image.y>.70&&rest.metric.y-a.metric.y>.60&&
    a.image.y<-.75&&a.metric.y<-.45&&!!other&&!!previousOther&&other.elbow<112&&
    Math.abs(other.image.y-previousOther.image.y)<.42;
}
/** A sparse body straight is not an upward high punch. Confirm a real
 * downward opening from a compact guard and reject simultaneous lowering
 * unless the OTHER hand is actually folded/non-extending. Two observed
 * strong openings may prove a foreshortened (smaller 2D angle) body shot. */
export function sparseBodyStraightProof(a:Pick<Arm,'borderY'|'elbow'|'projectedElbow'|'reach'|'image'|'metric'>,
  rest:Pick<Arm,'elbow'|'projectedElbow'|'reach'|'image'|'metric'>,
  previous:Pick<Arm,'elbow'|'projectedElbow'|'reach'|'image'|'metric'>|undefined,
  other:Pick<Arm,'elbow'|'projectedElbow'|'reach'>|undefined,previousOther:Pick<Arm,'reach'>|undefined,gap:number){
  if(gap<85||gap>150||!other||!previousOther||!previous||a.borderY<=.015||a.borderY>=.985||
    rest.elbow>105||rest.image.y>.45||rest.metric.y>.45||
    a.elbow<125||a.elbow-rest.elbow<32||a.reach-rest.reach<.25||
    a.image.y-rest.image.y<.30||a.metric.y-rest.metric.y<.25||
    other.elbow>=112||other.projectedElbow>=35||other.reach>previousOther.reach+.05)return false;
  const strongProjection=a.projectedElbow>=105&&a.projectedElbow-rest.projectedElbow>=50;
  const consecutiveOpening=a.projectedElbow>=60&&a.projectedElbow-rest.projectedElbow>=45&&
    previous.elbow>=115&&previous.elbow-rest.elbow>=25&&previous.projectedElbow>=60&&
    previous.reach-rest.reach>=.20&&previous.image.y-rest.image.y>.25&&previous.metric.y-rest.metric.y>.20;
  return strongProjection||consecutiveOpening;
}
/** A low outward arm swing that has already started folding is not
 * a new forward straight, even if an older local depth comparison jumps.
 * An actually opening elbow or increasing reach preserves the candidate. */
export function lowReturnVeto(a:Pick<Arm,'image'|'metric'|'projectedElbow'|'elbow'|'reach'>,
  latest:Pick<Arm,'image'|'metric'|'projectedElbow'|'elbow'|'reach'>,outward:number){
  return a.image.y>.75&&a.metric.y>.65&&latest.image.y>.75&&latest.metric.y>.65&&
    latest.projectedElbow-a.projectedElbow>25&&a.elbow<=latest.elbow+2&&
    a.reach<=latest.reach+.02&&(a.image.x-latest.image.x)*outward>.15;
}

/** A close camera rope swing with already extended low arms can
 * appear to sweep when the shoulder projection contracts. Require
 * actual bilateral low-arm history and compare raw image displacement. */
export function lowRopeHookVeto(peak:Arm,rest:Arm,frames:readonly Observation[],side:Side){
  const other=side==='left'?'right':'left';
  if(frames.length<3||frames.length>5||rest.elbow<120||peak.elbow<120||
    rest.projectedElbow<110||peak.projectedElbow<110||rest.image.y<1.30||peak.image.y<1.70||
    rest.metric.y<.95||peak.metric.y<.90||rest.reach-peak.reach<.15||rest.metric.z-peak.metric.z>.10||
    !Number.isFinite(rest.screenSpan)||!Number.isFinite(peak.screenSpan)||rest.screenSpan<.12||
    Math.abs(peak.image.x*peak.screenSpan-rest.image.x*rest.screenSpan)>.15*rest.screenSpan||
    peak.screenSpan/rest.screenSpan>.83)return false;
  return frames[frames.length-1].at-frames[0].at>=60&&frames[frames.length-1].at-frames[0].at<=150&&
    continuousArmSamples(frames,18,55)&&frames.every(f=>{
      const a=f.arms[side],b=f.arms[other];
      return !!a&&!!b&&a.elbow>=115&&b.elbow>=115&&a.image.y>=1.60&&b.image.y>=1.65&&
        a.metric.y>=.90&&b.metric.y>=.95&&a.reach>=1.05&&b.reach>=1.10;
    });
}
function continuousArmSamples(frames:readonly Observation[],min:number,max:number){
  const has=frames[0]?.sourceAt!==undefined;
  return frames.length>1&&frames.every((f,i)=>{
    if(f.sourceInvalid||!Number.isFinite(f.at)||(f.sourceAt!==undefined)!==has)return false;
    if(!i)return !has||Number.isFinite(f.sourceAt);
    const wall=f.at-frames[i-1].at,src=has?f.sourceAt!-frames[i-1].sourceAt!:wall;
    return Number.isFinite(src)&&src>=min&&src<=max&&wall>=10&&wall<=75&&Math.abs(src-wall)<=35;
  });
}
/** A low, previously straight dangling glove flexing back under the
 * face is not a rising strike before independent extension or a higher
 * arc is visible. Observe the open-low pair and continuous contraction. */
export function lowGuardReentryVeto(frames:readonly Observation[],side:Side){
  if(frames.length<6||frames.length>9||!continuousArmSamples(frames,18,55))return false;
  const a=frames.map(f=>f.arms[side]);if(a.some(x=>!x))return false;
  const arms=a as Arm[],end=arms[arms.length-1];
  if(end.elbow>88||end.projectedElbow>65||end.reach>1.02||end.image.y<.45||end.image.y>1.20||end.metric.y<.10||end.headScreen<.80||end.headScreen>1.65||
    frames[frames.length-1].at-frames[0].at<165||frames[frames.length-1].at-frames[0].at>260)return false;
  const open=(x:Arm)=>x.elbow>=130&&x.projectedElbow>=115&&x.reach>=1.18&&x.image.y>=1.60&&x.metric.y>=.95;
  const [first,second]=arms;
  if(!open(first)||!open(second)||first.reach-end.reach<.30||second.reach-end.reach<.30)return false;
  const folded=arms.slice(-3);
  return folded.every(x=>x.elbow<=90&&x.projectedElbow<=70&&x.reach<=1.03&&x.image.y>=.45&&x.metric.y>=.10)&&
    folded.every((x,i)=>!i||x.image.y<=folded[i-1].image.y+.05&&x.metric.y<=folded[i-1].metric.y+.04&&
      x.reach-folded[i-1].reach<=.12)&&
    end.reach-folded[0].reach<=.15&&first.metric.y-end.metric.y>=.64;
}
/** In the completed close hook candidate, a turning folded guard can
 * inflate normalized sideways distance without actual lateral extension.
 * Compare the last three observed raw wrist locations and head distance,
 * including the shrinking shoulder projection and the independent glove. */
export function collapsedGuardHookVeto(peak:Arm,rest:Arm,frames:readonly Observation[],side:Side){
  const other=side==='left'?'right':'left',rawX=(a:Arm)=>a.image.x*a.screenSpan,
    rawY=(a:Arm)=>a.image.y*a.screenSpan,rawHead=(a:Arm)=>a.headScreen*a.screenSpan;
  // A warm preflight can select an earlier compact anchor. Only relax
  // the small reach/depth deltas for an independently extreme projection
  // collapse, with the same raw wrist plateau and bilateral folded proof.
  const warmAnchor=rest.screenSpan>=.30&&peak.screenSpan/rest.screenSpan<=.24&&
    peak.elbow<=92&&peak.projectedElbow<=75&&peak.reach-rest.reach<=.06&&
    Math.abs(peak.metric.z-rest.metric.z)<=.20;
  if(frames.length!==4||!continuousArmSamples(frames,18,55)||rest.screenSpan<.20||
    peak.screenSpan<.055||peak.screenSpan>.105||peak.screenSpan/rest.screenSpan>.42||
    rest.elbow>100||peak.elbow>100||peak.projectedElbow>85||
    (!warmAnchor&&(peak.reach-rest.reach>.04||Math.abs(peak.metric.z-rest.metric.z)>.13))||Math.abs(rawX(peak)-rawX(rest))>.38*rest.screenSpan||
    rawY(rest)-rawY(peak)<.23*rest.screenSpan||rawHead(rest)-rawHead(peak)<.045)return false;
  const samples=frames.map(f=>f.arms[side]);if(samples.some(x=>!x))return false;
  const last=samples.slice(-3) as Arm[];
  return frames.every(f=>{const a=f.arms[side],o=f.arms[other];return !!a&&!!o&&
    a.elbow<=102&&a.reach<=rest.reach+.08&&o.elbow<=105&&o.reach<=1.05;})&&
    last.every(a=>Math.abs(rawX(a)-rawX(peak))<=.14*rest.screenSpan&&
      rawHead(a)<=rawHead(rest)-.015&&a.screenSpan<=rest.screenSpan*.48);
}

/** A turn can momentarily attach a low wrist to the wrong projected
 * arm. A downstream folding pose cannot confirm that anatomically
 * shortened, retreating excursion as a new straight. Require both
 * segment collapse and independent world retreat before rejecting. */
export function closeRetreatingSegmentVeto(peak:Arm,rest:Arm,current:Arm,other:Arm|undefined){
  const p=peak.segments,r=rest.segments;
  return !!p&&!!r&&!!other&&r.confidence>=.85&&p.confidence<.74&&
    p.fore<.65*r.fore&&p.upper+p.fore<(r.upper+r.fore)*.96&&
    peak.metric.z-rest.metric.z>.45&&peak.metric.y-rest.metric.y>.50&&
    peak.image.y-rest.image.y>.55&&peak.elbow>=130&&current.elbow<=110&&
    peak.elbow-current.elbow>=20&&current.reach<=peak.reach+.04&&other.elbow<=105;
}

/** A lowered bent glove can rise back toward the face as the shoulder
 * projection turns almost edge-on. The entire actually observed low
 * pair and folded return are necessary, plus large raw head approach
 * while reach contracts; an opening or forward arm is not rejected. */
export function turningLowGuardReturnVeto(frames:readonly Observation[],side:Side){
  const other=side==='left'?'right':'left',rawHead=(a:Arm)=>a.headScreen*a.screenSpan;
  if(frames.length<7||frames.length>8||!continuousArmSamples(frames,18,55))return false;
  const a=frames.map(f=>f.arms[side]);if(a.some(x=>!x))return false;
  const own=a as Arm[],[first,second]=own,end=own[own.length-1];
  const span=frames[frames.length-1].at-frames[0].at;
  const low=(x:Arm)=>x.elbow>=80&&x.elbow<=115&&x.projectedElbow>=70&&x.projectedElbow<=110&&
    x.reach>=1.18&&x.image.y>=1.70&&x.metric.y>=1.05&&x.screenSpan>=.13;
  if(span<165||span>260||!low(first)||!low(second)||end.elbow>92||end.projectedElbow>80||
    end.reach>1.0||first.reach-end.reach<.28||end.metric.y<.04||end.metric.y>.30||
    end.screenSpan<.055||end.screenSpan/first.screenSpan>.60||end.image.y*end.screenSpan>.062||
    rawHead(end)>.17||rawHead(first)-rawHead(end)<.23)return false;
  const tail=own.slice(-3);
  return tail.every(x=>x.elbow<=92&&x.projectedElbow<=80&&x.reach<=1.05)&&
    tail.every((x,i)=>!i||rawHead(x)<=rawHead(tail[i-1])+.025)&&
    frames.every(f=>{const b=f.arms[other];return !!b&&b.elbow<=95&&b.projectedElbow<=55&&b.reach<=1.05;});
}

/** A partially hidden far glove in edge-on walking/heel-tap footage
 * can reappear with a noisy opening elbow. Establish the actual three
 * low-confidence recovery intervals, lack of independent forward drive,
 * and simultaneous opposite depth movement before rejecting it as a jab.
 * This applies only to the first observed excursion after arm absence. */
export function occludedSideStepStraightVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==5||frames[0].arms[side])return false;
  // 15fps source may be presented alternately at 50/83ms by a 60Hz
  // display. Only a real source clock may justify that wall jitter.
  const has=frames[0].sourceAt!==undefined;
  if(!frames.every((f,i)=>{
    if(f.sourceInvalid||!Number.isFinite(f.at)||(f.sourceAt!==undefined)!==has)return false;
    if(!i)return !has||Number.isFinite(f.sourceAt);
    const wall=f.at-frames[i-1].at,src=has?f.sourceAt!-frames[i-1].sourceAt!:wall;
    return Number.isFinite(src)&&src>=55&&src<=80&&wall>=45&&wall<=90&&Math.abs(src-wall)<=25;
  }))return false;
  const other=side==='left'?'right':'left',observed=frames.slice(1),own=observed.map(f=>f.arms[side]),op=observed.map(f=>f.arms[other]);
  if(own.some(a=>!a)||op.some(a=>!a))return false;
  const [a,b,c,d]=own as Arm[],[o,,,oEnd]=op as Arm[];
  const raw=(x:Arm)=>({x:x.image.x*x.screenSpan,y:x.image.y*x.screenSpan});
  const r=raw(a),q=raw(d);
  return (a.segments?.confidence??1)<.53&&(d.segments?.confidence??1)<.61&&
    a.screenSpan>=.055&&d.screenSpan<=.10&&a.screenSpan<=.095&&
    a.image.y>=.95&&d.image.y>=.75&&d.metric.y>=.35&&
    a.elbow>=90&&a.elbow<=105&&d.elbow>=110&&d.elbow<=123&&
    d.reach-a.reach<=.15&&d.reach>=a.reach&&a.metric.z-d.metric.z<.10&&
    // One small preceding depth fluctuation is allowed only when the
    // actual adjacent retreat is much stronger; never accept a forward
    // driving glove as a non-strike based on geometry alone.
    (c.metric.z-b.metric.z>=-.02||c.metric.z-b.metric.z>=-.055&&d.metric.z-c.metric.z>=.075)&&
    d.metric.z-c.metric.z>=.035&&
    Math.hypot(q.x-r.x,q.y-r.y)<=.043&&o.metric.z-oEnd.metric.z>=.30&&
    o.reach>=1.08&&oEnd.reach>=1.08&&o.image.y>=1.55&&oEnd.image.y>=1.15;
}

/** A low, torso-bound glove is not a punch merely because the
 * shoulder frame rotates or the measured elbow unfolds during a return.
 * Use complete observed frames, both wrist streams and the opposite
 * arm's actual movement/visibility. No veto on a plainly driven fist. */
export function torsoBoundGloveVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==4||!continuousArmSamples(frames,18,60))return false;
  const other:Side=side==='left'?'right':'left';
  const own=frames.map(f=>f.arms[side]),op=frames.map(f=>f.arms[other]);
  if(own.some(a=>!a)||op.some(a=>!a))return false;
  const [a,b,c,d]=own as Arm[],[o,p,q,r]=op as Arm[];
  const raw=(a:Arm)=>({x:a.image.x*a.screenSpan,y:a.image.y*a.screenSpan});
  const drift=(x:Arm,y:Arm)=>Math.hypot(raw(x).x-raw(y).x,raw(x).y-raw(y).y);
  const low=(x:Arm)=>(x.segments?.confidence??0)>=.84&&x.screenSpan>=.115&&x.screenSpan<=.20&&
    x.image.y>=1.30&&Math.abs(x.image.x)<=.50&&x.metric.y>=.68&&x.metric.z>=-.48&&
    x.headScreen>=1.35&&x.elbow<=118&&x.projectedElbow<=121;
  if(![a,b,c,d].every(low)||d.reach>1.06)return false;
  const oppositeFolded=[p,q,r].every(x=>x.elbow<=92&&x.projectedElbow<=65&&x.reach<=1.02);
  const stationaryLow=d.reach-a.reach<=.09&&a.metric.z-d.metric.z<=.04&&
    [b,c,d].every(x=>drift(x,a)<=.18*a.screenSpan)&&
    oppositeFolded&&raw(o).y-raw(r).y>=.065;
  // With a weaker opposite arm in a visibly changing shoulder view,
  // a small, still-short low excursion has neither extension nor depth
  // sufficient to establish a distinct strike.
  const turningLow=d.elbow<=105&&d.reach<=.94&&d.reach-a.reach<=.11&&
    a.metric.z-d.metric.z<=.20&&Math.max(a.screenSpan,b.screenSpan,c.screenSpan,d.screenSpan)/Math.min(a.screenSpan,b.screenSpan,c.screenSpan,d.screenSpan)>=1.25&&
    drift(a,d)<=.085&&oppositeFolded&&[o,p,q,r].every(x=>(x.segments?.confidence??1)<.70);
  // A low arm has already shortened from the actual adjacent maximum,
  // and shows almost no new unnormalized travel or depth at the end.
  const shorteningLow=d.elbow<=98&&b.reach>=1.18&&b.reach-c.reach>=.10&&
    c.reach-d.reach>=.035&&b.reach-d.reach>=.15&&
    b.metric.z-d.metric.z<=.03&&c.metric.z-d.metric.z<=.03&&
    drift(b,d)<=.035&&oppositeFolded&&[p,q,r].every(x=>(x.segments?.confidence??1)<.72);
  return stationaryLow||turningLow||shorteningLow;
}

/** A low, short glove can share the shoulder's lateral translation.
 * Five actual observations show it has already reached its short plateau
 * before the candidate, and the far arm is weakly observed and folded. */
export function lowTurningPlateauVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==5||!continuousArmSamples(frames,30,55))return false;
  const other:Side=side==='left'?'right':'left';
  const own=frames.map(f=>f.arms[side]),op=frames.map(f=>f.arms[other]);
  if(own.some(x=>!x)||op.some(x=>!x))return false;
  const a=own as Arm[],p=a[3],d=a[4];
  const raw=(x:Arm)=>({x:x.image.x*x.screenSpan,y:x.image.y*x.screenSpan});
  return a.every((x,i)=>(x.segments?.confidence??0)>=.84&&x.image.y>=(i===4?1.12:1.25)&&
    x.metric.y>=.68&&x.metric.z>=-.42&&x.headScreen>=1.35&&
    x.reach<=.97&&x.elbow<=110&&Math.abs(x.image.x)<=.46&&x.screenSpan>=.11&&x.screenSpan<=.20)&&
    d.screenSpan>=1.35*a[0].screenSpan&&d.reach<=p.reach+.006&&d.elbow<=p.elbow+2&&
    p.metric.z-d.metric.z<.025&&Math.hypot(raw(d).x-raw(p).x,raw(d).y-raw(p).y)<.014&&
    [p,d].every(x=>!!x.rawWrist&&!!x.rawShoulder)&&
    Math.hypot(d.rawWrist!.x-p.rawWrist!.x,d.rawWrist!.y-p.rawWrist!.y)<=.027&&
    Math.abs(d.rawShoulder!.x-p.rawShoulder!.x)>=.012&&
    (op as Arm[]).every(x=>(x.segments?.confidence??1)<.68&&x.elbow<=82&&x.projectedElbow<=55&&x.reach<=.70);
}

/** A downward torso-bound arm is shortening while the shoulder moves.
 * Absolute hand travel is small even though relative lateral travel
 * increases. Require measured reach and elbow contraction, shallow
 * depth, and the weak folded opposing arm to avoid blocking real hooks. */
export function lowShoulderReturnHookVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==3||!continuousArmSamples(frames,30,55))return false;
  const other:Side=side==='left'?'right':'left';
  const own=frames.map(f=>f.arms[side]),op=frames.map(f=>f.arms[other]);
  if(own.some(x=>!x)||op.some(x=>!x))return false;
  const [a,b,c]=own as Arm[],[,p,q]=op as Arm[];
  if(![a,b,c].every(x=>!!x.rawWrist&&!!x.rawShoulder&&(x.segments?.confidence??0)>=.85&&
    x.image.y>=1.65&&x.metric.y>=.85&&x.metric.z>=-.25&&
    x.headScreen>=1.40&&x.elbow<=106&&x.screenSpan>=.13&&x.screenSpan<=.19)||
    b.reach<1.16||c.reach>1.06||b.reach-c.reach<.13||b.elbow-c.elbow<7||
    b.projectedElbow-c.projectedElbow<3||b.metric.z-c.metric.z>=.14)return false;
  const shoulderShift=c.rawShoulder!.x-b.rawShoulder!.x,wristShift=c.rawWrist!.x-b.rawWrist!.x;
  return Math.abs(shoulderShift)>=.020&&wristShift*shoulderShift<0&&
    Math.hypot(wristShift,c.rawWrist!.y-b.rawWrist!.y)<=.040&&
    [p,q].every(x=>(x.segments?.confidence??1)<.70&&x.elbow<=99&&x.projectedElbow<=75&&x.reach<=1.0);
}

/** During a turn a weakly seen far glove can lower from the face
 * into a compact chest guard. It is not a hook: both angle streams
 * stay folded, the wrist moves down and away, and the visible opposite
 * glove is still torso-bound. Require the entire five-frame transition. */
export function faintFarGuardLoweringVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==5||!continuousArmSamples(frames,18,60))return false;
  const other:Side=side==='left'?'right':'left';
  const own=frames.map(f=>f.arms[side]),op=frames.map(f=>f.arms[other]);
  if(own.some(x=>!x)||op.some(x=>!x))return false;
  const a=own as Arm[],first=a[0],end=a[4];
  const raw=(x:Arm)=>({x:x.image.x*x.screenSpan,y:x.image.y*x.screenSpan});
  const prev=a[3];
  if(!a.every(x=>(x.segments?.confidence??1)>=.48&&(x.segments?.confidence??1)<=.68&&
    x.elbow<=85&&x.projectedElbow<=52&&x.reach<=.70)||first.headScreen>.45||
    end.screenSpan<1.20*first.screenSpan||
    !(op as Arm[]).every((x,i)=>(x.segments?.confidence??0)>=.83&&
     x.image.y>=(i===4?1.12:i===3?1.25:1.30)&&x.metric.y>=.68&&x.reach<=1.05&&x.metric.z>=-.48))return false;
  const smoothLowering=end.headScreen>=.90&&end.metric.y-first.metric.y>=.20&&
    raw(end).y-raw(first).y>=.055&&Math.abs(raw(end).x-raw(first).x)<=.075&&
    first.metric.z-end.metric.z<=.04&&(op[4] as Arm).image.y>=1.20;
  // In another actual delivery phase the far wrist returns quickly
  // after a partial cover, with a misleading projected-angle opening.
  // The adjacent measured world elbow is folding, reach shortens, and
  // depth and raw vertical motion strongly agree on retreat/lowering.
  const retreatingLowering=end.headScreen>=.80&&prev.projectedElbow<=15&&
    end.elbow<=prev.elbow&&prev.reach-end.reach>=.09&&
    end.metric.z-prev.metric.z>=.24&&end.metric.y-prev.metric.y>=.16&&
    raw(end).y-raw(prev).y>=.045;
  return smoothLowering||retreatingLowering;
}

/** An overhead exercise/block can leave the far arm hanging straight.
 * Both streams must show an already extended low arm, shallow/retreating
 * depth, little absolute wrist travel, and a strongly observed raised
 * opposite arm. This is not a starting pose for a new straight. */
export function overheadHeldLowArmVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==6||!continuousArmSamples(frames,30,55))return false;
  const other:Side=side==='left'?'right':'left';
  const own=frames.map(f=>f.arms[side]),op=frames.map(f=>f.arms[other]);
  if(own.some(x=>!x)||op.some(x=>!x))return false;
  const a=own as Arm[],first=a[0],d=a[5];
  return a.every(x=>!!x.rawWrist&&(x.segments?.confidence??1)>=.55&&(x.segments?.confidence??1)<=.72&&
    x.screenSpan>=.055&&x.screenSpan<=.085&&x.image.y>=1.28&&x.metric.y>=1.07&&
    x.elbow>=150&&x.projectedElbow>=165&&x.reach>=1.15&&x.reach<=1.29&&
    x.headScreen>=1.75&&Math.hypot(x.rawWrist.x-first.rawWrist!.x,x.rawWrist.y-first.rawWrist!.y)<=.027)&&
    d.reach-first.reach<=.04&&d.metric.z>=-.09&&d.metric.z-first.metric.z>=.06&&
    (op as Arm[]).every(x=>(x.segments?.confidence??0)>=.92&&x.metric.y<=-.65&&
      x.image.y<-.75&&x.elbow>=116&&x.projectedElbow>=125);
}

/** As an actual overhead cover lowers, the other arm can rotate in the
 * frame without an independent stroke. The low glove was already open,
 * and is nearly stationary in absolute pixels during the last three
 * actual samples while the raised opposite wrist genuinely drops. */
export function overheadBlockReturnHookVeto(frames:readonly Observation[],side:Side){
  if(frames.length!==4||!continuousArmSamples(frames,30,55))return false;
  const other:Side=side==='left'?'right':'left';
  const own=frames.map(f=>f.arms[side]),op=frames.map(f=>f.arms[other]);
  if(own.some(x=>!x)||op.some(x=>!x))return false;
  const [a,b,c,d]=own as Arm[],[o,p,q,r]=op as Arm[];
  return [a,b,c,d].every(x=>!!x.rawWrist&&(x.segments?.confidence??1)>=.70&&(x.segments?.confidence??1)<=.80&&
    x.screenSpan>=.085&&x.screenSpan<=.115&&x.metric.y>=.90&&x.image.y>=.75&&
    x.elbow>=118&&x.elbow<=140&&x.projectedElbow>=100&&x.reach>=1.15&&x.reach<=1.45&&x.headScreen>=1.25)&&
    a.metric.z-d.metric.z<=.05&&c.reach-b.reach>=.035&&d.reach>=c.reach&&
    [c,d].every(x=>Math.hypot(x.rawWrist!.x-b.rawWrist!.x,x.rawWrist!.y-b.rawWrist!.y)<=.014)&&
    [o,p,q,r].every(x=>!!x.rawWrist&&(x.segments?.confidence??0)>=.92)&&
    o.metric.y<=-.80&&p.metric.y<=-.78&&o.image.y<-.70&&p.image.y<-.70&&
    r.metric.y-o.metric.y>=1.0&&r.rawWrist!.y-o.rawWrist!.y>=.09;
}

/** A confirmed bent arc can stay locked to a stale low guard anchor
 * while the player gets back to a different compact boxing stance. After
 * a long hold-off, re-arm ONLY from five consecutive actual bilateral
 * compact, near-face observations with bounded raw and world drift.
 * This never emits a strike or reuses an old peak. */
export function longFoldedGuardRearmProof(strike:Arm,frames:readonly Observation[],side:Side){
  if(frames.length!==5||!continuousArmSamples(frames,20,55)||
    strike.elbow>85||strike.projectedElbow>45||strike.reach>.95)return false;
  const duration=frames[4].at-frames[0].at;
  if(duration<115||duration>175)return false;
  const other:Side=side==='left'?'right':'left',raw=(a:Arm)=>({x:a.image.x*a.screenSpan,y:a.image.y*a.screenSpan});
  for(const s of [side,other]){
    const list=frames.map(f=>f.arms[s]);
    if(list.some(a=>!a))return false;
    const arms=list as Arm[],first=arms[0];
    if(arms.some(a=>(a.segments?.confidence??0)<.90||a.screenSpan<.24||
      a.elbow>(s===side?82:90)||a.projectedElbow>45||a.reach>.94||
      a.headScreen<.40||a.headScreen>.95||a.image.y<.10||a.image.y>.53||
      dist(a.metric,first.metric)>.19||Math.hypot(raw(a).x-raw(first).x,raw(a).y-raw(first).y)>.15*first.screenSpan))return false;
    if(Math.max(...arms.map(a=>a.metric.z))-Math.min(...arms.map(a=>a.metric.z))>.12||
      Math.max(...arms.map(a=>a.reach))-Math.min(...arms.map(a=>a.reach))>.12)return false;
    if(arms.some((a,i)=>i>0&&dist(a.metric,arms[i-1].metric)>.13))return false;
  }
  return true;
}

type ReturnArm=Pick<Arm,'image'|'reach'|'elbow'>;
/** True return from an observed strike peak to a compact guard. Caller
 * also verifies elapsed time,trusted observations and quiet movement. */
export function compactReturnProof(hit:ReturnArm|undefined,a:ReturnArm,prior:readonly ReturnArm[]){
  return !!hit&&prior.length>=3&&hit.elbow>=115&&a.elbow<=100&&
    hit.elbow-a.elbow>=25&&hit.reach-a.reach>=.15&&
    Math.hypot(hit.image.x,hit.image.y)-Math.hypot(a.image.x,a.image.y)>=.35&&
    prior.every(p=>p.elbow<=105&&hit.reach-p.reach>=.10);
}

/** A close webcam with only 8–11 observations/s cannot always supply
 * three resting samples in 185ms. Require two actually observed, compact,
 * contracted returns after a real opening peak, never duplicate a frame. */
export function sparseCompactReturnProof(hit:ReturnArm|undefined,a:ReturnArm,previous:ReturnArm|undefined,elapsed:number){
  if(!hit||!previous||elapsed<85||elapsed>150||hit.elbow<115)return false;
  const returned=(x:ReturnArm)=>x.elbow<=105&&hit.elbow-x.elbow>=25&&hit.reach-x.reach>=.15&&
    Math.hypot(hit.image.x,hit.image.y)-Math.hypot(x.image.x,x.image.y)>=.35;
  return returned(a)&&returned(previous)&&Math.hypot(a.image.x-previous.image.x,a.image.y-previous.image.y)<.30&&
    Math.abs(a.reach-previous.reach)<.18;
}

/** A measured same-hand double pulse can finish before the ordinary
 * post-emission timer. This is not a shorter cooldown: the previous
 * accepted peak, three consecutive folded observations and two newly
 * opening observations must all be present in BOTH clocks. A narrowly
 * verified initial missed delivery may retain two genuinely observed
 * folded samples instead; never skip any actual observation.
 * Only close upper-body mode uses this proof. */
/** A verified skipped delivery before the final peak is not an
 * inferred opening. This proof uses three measured, deep folded samples
 * then one exceptionally corroborated actually observed extended pulse.
 * The glove must physically travel in the image independently of the
 * shoulder, with high-confidence segment geometry and world depth.
 * Without every measured sample and the exact source gap, do not fire. */
function measuredLateGapRepeat(hit:Arm,usedAt:number,usedSourceAt:number|undefined,
  frames:readonly Observation[],side:Side){
  if(frames.length!==4||usedSourceAt===undefined||!Number.isFinite(usedAt)||
    hit.elbow<130||hit.projectedElbow<120||hit.reach<1.40||
    (hit.segments?.confidence??0)<.97||!hit.rawWrist||!hit.rawShoulder)return false;
  let wall=usedAt,source=usedSourceAt;
  for(let i=0;i<frames.length;i++){
    const f=frames[i],gap=f.at-wall,sg=f.sourceAt===undefined?NaN:f.sourceAt-source;
    if(f.sourceInvalid||!Number.isFinite(f.at)||!Number.isFinite(sg)||
      (i===3?sg<62||sg>72||gap<45||gap>75||Math.abs(gap-sg)>25:
       sg<29||sg>38||gap<15||gap>58||Math.abs(gap-sg)>25))return false;
    wall=f.at;source=f.sourceAt!;
  }
  if(source-usedSourceAt<145||source-usedSourceAt>210||wall-usedAt<145||wall-usedAt>210||
    Math.abs(source-usedSourceAt-(wall-usedAt))>35)return false;
  const other:Side=side==='left'?'right':'left',xs=frames.map(f=>f.arms[side]),ys=frames.map(f=>f.arms[other]);
  if(xs.some(x=>!x)||ys.some(y=>!y))return false;
  const [a,b,c,p]=xs as Arm[],[o1,o2,o3,o4]=ys as Arm[];
  const raw=(x:Arm)=>({x:x.image.x*x.screenSpan,y:x.image.y*x.screenSpan});
  const radius=(x:Arm)=>Math.hypot(raw(x).x,raw(x).y);
  if(![a,b,c,p].every(x=>!!x.rawWrist&&!!x.rawShoulder&&x.screenSpan>=.135&&
    (x.segments?.confidence??0)>=.97&&Math.abs(x.segments!.upper-hit.segments!.upper)<=.14&&
    Math.abs(x.segments!.fore-hit.segments!.fore)<=.17)||
    ![o1,o2,o3].every(x=>(x.segments?.confidence??0)>=.93)||(o4.segments?.confidence??0)<.90)return false;
  if(![a,b,c].every(x=>!x.seatedThigh&&x.elbow<=80&&x.projectedElbow<=52&&x.reach<=.98&&
    hit.elbow-x.elbow>=50&&hit.reach-x.reach>=.50&&x.metric.z-hit.metric.z>=.50&&
    radius(hit)-radius(x)>=.50*a.screenSpan)||
    b.elbow>72||c.elbow>72||b.reach>.86||c.reach>.86||b.metric.z-hit.metric.z<.58||
    c.metric.z-hit.metric.z<.63||dist(b.metric,c.metric)>.22||
    Math.hypot(raw(b).x-raw(c).x,raw(b).y-raw(c).y)>.10*c.screenSpan)return false;
  const direction=Math.sign(raw(p).x-raw(c).x);
  const actualTravel=(p.rawWrist!.x-c.rawWrist!.x)*direction,
    actualReturn=(hit.rawWrist.x-c.rawWrist!.x)*direction;
  return direction!==0&&p.elbow>=145&&p.projectedElbow>=148&&p.reach>=1.42&&
    p.reach-c.reach>=.60&&c.metric.z-p.metric.z>=.70&&
    (raw(p).x-raw(c).x)*direction>=1.38*c.screenSpan&&actualTravel>=1.45*c.screenSpan&&
    actualReturn>=.75*c.screenSpan&&
    Math.hypot(p.rawShoulder!.x-c.rawShoulder!.x,p.rawShoulder!.y-c.rawShoulder!.y)<=.15*c.screenSpan&&
    Math.abs(p.rawWrist!.y-c.rawWrist!.y)<=.12*c.screenSpan&&
    o1.elbow<=100&&o2.elbow<=100&&o3.elbow<=100&&o4.reach<=o3.reach+.03&&
    o3.metric.z-o4.metric.z<=.12;
}

export function fastCloseRepeatProof(hit:Arm,usedAt:number,usedSourceAt:number|undefined,
  frames:readonly Observation[],side:Side){
  if(measuredLateGapRepeat(hit,usedAt,usedSourceAt,frames,side))return true;
  const sparseInitial=frames.length===4;
  if((!sparseInitial&&frames.length!==5&&frames.length!==6)||!Number.isFinite(usedAt)||hit.elbow<115||hit.projectedElbow<100||hit.reach<1.15||
    (hit.segments?.confidence??0)<.85)return false;
  const other=side==='left'?'right':'left', end=frames[frames.length-1].at;
  if(end-usedAt<145||end-usedAt>230)return false;
  // A single genuinely missed *delivery immediately after* the accepted
  // strike can still leave two independent, tightly folded observations.
  // No synthetic intermediate pose. Require validated source clock, a
  // measured 2-frame initial interval, and normal subsequent cadence.
  if(sparseInitial&&(usedSourceAt===undefined||hit.elbow<125||hit.projectedElbow<115||hit.reach<1.32))return false;
  let wall=usedAt,source=usedSourceAt;
  for(const [i,f] of frames.entries()){
    const gap=f.at-wall,srcGap=source===undefined||f.sourceAt===undefined?undefined:f.sourceAt-source;
    const initialSkip=sparseInitial&&i===0;
    if(f.sourceInvalid||!Number.isFinite(f.at)||gap<10||gap>75||((source===undefined)!==(f.sourceAt===undefined))||
      (initialSkip?srcGap===undefined||srcGap<62||srcGap>72||gap<55||Math.abs(srcGap-gap)>20:
        srcGap===undefined?gap<20||gap>55:!Number.isFinite(srcGap)||srcGap<(sparseInitial?25:20)||srcGap>(sparseInitial?45:55)||Math.abs(srcGap-gap)>35))return false;
    if(!f.arms[side]||!f.arms[other]||(f.arms[side]!.segments?.confidence??0)<.85||
      (f.arms[other]!.segments?.confidence??0)<.85)return false;
    wall=f.at;source=f.sourceAt;
  }
  if(usedSourceAt!==undefined&&(source===undefined||source-usedSourceAt<145||source-usedSourceAt>230||
    Math.abs(source-usedSourceAt-(end-usedAt))>45))return false;
  const observed=frames.slice(-5);
  const own=observed.map(f=>f.arms[side]!),op=observed.map(f=>f.arms[other]!);
  const folded=own.slice(0,-2),[r1,r2]=folded.slice(-2),r0=folded[0];
  const [opening,peak]=own.slice(-2),[o2,o3,o4]=op.slice(-3),o0=op[0];
  // An earlier accepted peak can precede the compact guard by one
  // additional genuinely observed contracting frame. Never skip a
  // missing frame or accept another fully extended peak as recovery.
  if(frames.length===6){
    const first=frames[0].arms[side]!;
    if(first.elbow>hit.elbow-12||first.reach>hit.reach-.12||
      first.reach<r0.reach+.06||first.metric.z-hit.metric.z<.12||
      first.elbow<r0.elbow+10)return false;
  }
  // Multiply by measured image shoulder width: a shoulder turn alone
  // cannot manufacture the projected excursion through normalization.
  const rawX=(a:Arm)=>a.image.x*a.screenSpan,rawY=(a:Arm)=>a.image.y*a.screenSpan;
  const rawRadius=(a:Arm)=>Math.hypot(rawX(a),rawY(a));
  if(own.some(x=>!Number.isFinite(x.screenSpan)||x.screenSpan<.12||
    !Number.isFinite(x.elbow)||!Number.isFinite(x.projectedElbow)||!Number.isFinite(x.reach)||
    !Number.isFinite(x.metric.z)||!Number.isFinite(rawX(x))||!Number.isFinite(rawY(x))))return false;
  // A first still-contracting guard frame can sit just beyond the old
  // normalized reach limit even though the next two observed frames
  // are deeply folded. Keep all five actual frames: require exceptional
  // observed continuation of the return, plus a stronger final pulse
  // in both raw image and metric geometry.
  const contractingFirst=frames.length===5&&hit.elbow>=125&&hit.projectedElbow>=115&&hit.reach>=1.30&&
    r0.elbow<=85&&r0.projectedElbow<=58&&r0.reach<=1.05&&hit.reach-r0.reach>=.30&&
    r0.reach-r1.reach>=.16&&r1.metric.z-r0.metric.z>=.13&&
    [r1,r2].every(a=>a.elbow<=72&&a.projectedElbow<=52&&a.reach<=.87&&
      hit.reach-a.reach>=.50&&a.metric.z-hit.metric.z>=.48)&&
    peak.elbow>=145&&peak.projectedElbow>=148&&peak.reach-r2.reach>=.63&&
    r2.metric.z-peak.metric.z>=.75&&Math.abs(rawX(peak)-rawX(r2))>=1.35*r2.screenSpan&&
    r2.metric.z-opening.metric.z>=.25;
  if(!folded.every((a,i)=>a.elbow<=88&&a.projectedElbow<=62&&
    (a.reach<=1.00||i===0&&contractingFirst)&&
    hit.elbow-a.elbow>=30&&hit.reach-a.reach>=.22&&a.metric.z-hit.metric.z>=.27&&
    rawRadius(hit)-rawRadius(a)>=.20*r0.screenSpan))return false;
  if(sparseInitial&&!folded.every(a=>a.elbow<=74&&a.projectedElbow<=52&&a.reach<=.86&&
    hit.elbow-a.elbow>=48&&hit.reach-a.reach>=.50&&a.metric.z-hit.metric.z>=.48&&
    rawRadius(hit)-rawRadius(a)>=.40*r0.screenSpan))return false;
  if(Math.abs(r1.reach-r2.reach)>.10||dist(r1.metric,r2.metric)>.31||Math.abs(r1.metric.z-r2.metric.z)>.15||
    Math.hypot(rawX(r1)-rawX(r2),rawY(r1)-rawY(r2))>.18*r2.screenSpan)return false;
  const direction=Math.sign(rawX(peak)-rawX(r2));
  // At a real 30fps delivery the first opening world angle can lag the
  // image angle while a fist is turning through depth. Require *all five*
  // actual observations, high projected opening/peak angles, stronger
  // unnormalized travel and world depth at both opening and final peak.
  // This narrowly corroborated path is not available for a missing frame.
  // When actual opening is already deeper, the final incremental reach
  // can be slightly smaller without a shorter total excursion. Only the
  // fully observed five-frame pulse with stronger independent peak and
  // opening evidence can use the narrow lower incremental floor.
  const strongerEarlyOpening=frames.length===5&&peak.projectedElbow>=140&&
    peak.reach-r2.reach>=.58&&r2.metric.z-peak.metric.z>=.70&&
    (rawX(peak)-rawX(r2))*direction>=1.30*r2.screenSpan&&
    r2.metric.z-opening.metric.z>=.23&&peak.reach-opening.reach>=.38;
  const strongDualStreamPulse=frames.length===5&&direction!==0&&
    peak.elbow>=136&&peak.projectedElbow>=138&&
    peak.reach-r2.reach>=.53&&(peak.reach-opening.reach>=.40||strongerEarlyOpening)&&
    r2.metric.z-peak.metric.z>=.65&&opening.metric.z-peak.metric.z>=.40&&
    (rawX(peak)-rawX(r2))*direction>=1.20*r2.screenSpan&&
    opening.elbow-r2.elbow>=15&&opening.projectedElbow-r2.projectedElbow>=25&&
    opening.reach-r2.reach>=.14&&r2.metric.z-opening.metric.z>=.20&&
    (rawX(opening)-rawX(r2))*direction>=.33*r2.screenSpan;
  if(!direction||opening.elbow-r2.elbow<18&&!strongDualStreamPulse||opening.projectedElbow-r2.projectedElbow<22||
    (opening.reach-r2.reach<.13&&!(opening.reach-r2.reach>=.10&&opening.elbow-r2.elbow>=25&&opening.projectedElbow-r2.projectedElbow>=25))||r2.metric.z-opening.metric.z<.15||
    (rawX(opening)-rawX(r2))*direction<.25*r2.screenSpan)return false;
  // A marginal world-angle peak is only equivalent with independently
  // stronger observed extension, raw travel and depth corroboration.
  const strongProjectivePeak=peak.elbow>=134&&peak.projectedElbow>=132&&
    peak.reach-r2.reach>=.55&&peak.reach-opening.reach>=.40&&
    r2.metric.z-peak.metric.z>=.60&&
    (rawX(peak)-rawX(r2))*direction>=1.15*r2.screenSpan;
  return (peak.elbow>=138||strongProjectivePeak||strongDualStreamPulse)&&peak.projectedElbow>=130&&peak.elbow-opening.elbow>=30&&
    peak.projectedElbow-opening.projectedElbow>=35&&peak.reach-r2.reach>=.48&&peak.reach-opening.reach>=.28&&
    r2.metric.z-peak.metric.z>=.52&&opening.metric.z-peak.metric.z>=.28&&
    (rawX(peak)-rawX(opening))*direction>=.40*r2.screenSpan&&
    (rawX(peak)-rawX(r2))*direction>=.85*r2.screenSpan&&
    Math.abs(rawY(peak)-rawY(r2))<=.45*r2.screenSpan&&
    o0.elbow<=110&&o2.elbow<=105&&o3.reach<=o2.reach+.07&&
    o4.reach<=o2.reach+.07&&o2.metric.z-o4.metric.z<.20&&
    !folded.some(a=>a.seatedThigh);
}

/** A compact body-height straight can fold back while its wrist travels
 * farther from the OLD resting position due to shoulder rotation. Save
 * actual opening geometry separately from maximal aggregate displacement.
 * A true wide/rising arc is not promoted to a straight by this proof. */
export function bodyOpeningProof(a:Pick<Arm,'image'|'metric'|'elbow'|'reach'|'headScreen'>,
  rest:Pick<Arm,'image'|'metric'|'elbow'|'reach'>){
  return rest.image.y<.5&&rest.metric.y<.5&&a.elbow>=118&&a.elbow-rest.elbow>=20&&
    a.reach-rest.reach>=.15&&a.image.y-rest.image.y>.25&&a.metric.y-rest.metric.y>.20&&
    Math.abs(a.image.x-rest.image.x)<.42&&a.headScreen>.65;
}
export function foldedReturnProof(a:Pick<Arm,'elbow'|'reach'>,peak:Pick<Arm,'elbow'|'reach'>,elapsed:number){
  return elapsed>0&&elapsed<=165&&peak.elbow-a.elbow>=25&&peak.reach-a.reach>=.25;
}

/** A body-height straight can look like a lateral sweep in the image.
 * A compact guard opening in BOTH elbow streams and driving downward in
 * both observed streams is stronger evidence than horizontal sweep alone. */
export function bodyProjectionProof(pk:Pick<Arm,'image'|'metric'|'elbow'|'projectedElbow'|'reach'|'headScreen'>,
  rest:Pick<Arm,'image'|'metric'|'elbow'|'projectedElbow'|'reach'|'headScreen'>){
  return rest.headScreen<.75&&pk.elbow>=115&&pk.elbow-rest.elbow>=35&&pk.projectedElbow>=115&&
    pk.projectedElbow-rest.projectedElbow>=55&&pk.reach-rest.reach>=.12&&
    pk.image.y-rest.image.y>.25&&pk.metric.y-rest.metric.y>.20;
}
/** When the opposite arm has an active trajectory and opens decisively in
 * both views, a nearly folded passive picture with no independent forward
 * drive should not win merely because its peak finished one frame earlier. */
export function passiveOppositeProof(pk:Pick<Arm,'projectedElbow'|'metric'|'reach'>,
  rest:Pick<Arm,'metric'|'reach'>,other:Pick<Arm,'image'|'elbow'|'projectedElbow'>,
  otherRest:Pick<Arm,'image'|'elbow'|'projectedElbow'>){
  return pk.projectedElbow<30&&rest.metric.z-pk.metric.z<.10&&pk.reach-rest.reach<.20&&
    other.elbow-otherRest.elbow>=30&&other.projectedElbow-otherRest.projectedElbow>=55&&
    Math.hypot(other.image.x-otherRest.image.x,other.image.y-otherRest.image.y)>.70;
}

/** Current and immediately prior visible opposite hand are both below
 * shoulder and not rapidly lifting. No missing data is extrapolated. */
export function edgeOtherReturned(current:Pick<Arm,'image'|'metric'>|undefined,
  previous:Pick<Arm,'image'|'metric'>|undefined,elapsed:number){
  return !!current&&!!previous&&elapsed>0&&elapsed<=85&&current.image.y>.25&&previous.image.y>.25&&
    current.metric.y>.10&&previous.metric.y>.10&&Math.abs(current.image.y-previous.image.y)<.35;
}

type ExerciseArm=Pick<Arm,'image'|'metric'|'elbowImage'>;
/** Bilateral raised-elbow exercises, not an ordinary raised-glove guard. */
export function raisedElbowExercise(l:ExerciseArm,r:ExerciseArm,sign:number){
  const shoulderPress=l.image.y<-.25&&r.image.y<-.25&&l.metric.y<-.25&&r.metric.y<-.25&&
    l.elbowImage.y<.20&&r.elbowImage.y<.20&&
    l.elbowImage.x*sign>.30&&r.elbowImage.x*sign<-.30;
  const overheadElbows=l.elbowImage.y<.10&&r.elbowImage.y<.10&&
    l.image.y<-.18&&r.image.y<-.18&&l.metric.y<-.18&&r.metric.y<-.18&&
    Math.min(l.image.y,r.image.y)<-.45;
  return shoulderPress||overheadElbows;
}
/** Both wrists and elbows remain flared beside the shoulders during a
 * bilateral lifting/pressing excursion. A folded fist with weak forward
 * opening is not an independent straight in this measured configuration.
 * Require three genuinely consecutive bilateral frames, and leave a
 * clearly opening/forward punch (or an inward guard) to the normal rules. */
type LateralArm=Pick<Arm,'image'|'metric'|'elbowImage'|'elbow'|'screenSpan'>;
type LateralSample={at:number;left:LateralArm;right:LateralArm};
export function bilateralLateralPressProof(frames:readonly LateralSample[],sign:number){
  if(frames.length!==3||Math.abs(sign)!==1||frames[2].at-frames[0].at<80||
    frames[2].at-frames[0].at>160||frames.slice(1).some((f,i)=>f.at-frames[i].at<25||f.at-frames[i].at>85))return false;
  const flared=(a:LateralArm,s:number)=>a.screenSpan>=.16&&a.image.x*s*sign>.40&&
    a.metric.x*s>.40&&a.image.y>-.38&&a.image.y<.15&&a.metric.y>-.42&&a.metric.y<.18&&
    a.elbowImage.x*s*sign>.26&&a.elbowImage.y>.10&&a.elbowImage.y<.35&&a.elbow<116;
  return frames.every(f=>flared(f.left,1)&&flared(f.right,-1));
}
/** Low, synchronous outward glove spread (e.g. shrug/gesture) can look
 * like a depth punch in low light. Require both real arms over consecutive
 * frames, low wrists in both streams, outward rather than forward drive,
 * and stable projected body scale. No single-arm motion is vetoed. */
type LowSpreadArm=Pick<Arm,'image'|'metric'|'elbow'|'projectedElbow'|'screenSpan'>;
type LowSpreadSample={at:number;left:LowSpreadArm;right:LowSpreadArm};
export function bilateralLowSpreadProof(frames:readonly LowSpreadSample[],sign:number){
  if(frames.length!==3||Math.abs(sign)!==1||frames[2].at-frames[0].at<70||
    frames[2].at-frames[0].at>125||frames.slice(1).some((f,i)=>f.at-frames[i].at<25||f.at-frames[i].at>70))return false;
  return BODY_SIDES.every(side=>{
    const direction=side==='left'?1:-1;
    const [a,b,c]=frames.map(f=>f[side]);
    if(![a,b,c].every(p=>p.screenSpan>=.095&&p.image.y>.85&&p.metric.y>.50&&
      Object.values(p.image).every(Number.isFinite)&&Object.values(p.metric).every(Number.isFinite)))return false;
    if(Math.max(a.screenSpan,b.screenSpan,c.screenSpan)/Math.min(a.screenSpan,b.screenSpan,c.screenSpan)>1.12)return false;
    const lateral=(p:LowSpreadArm)=>p.image.x*direction*sign;
    const worldLateral=(p:LowSpreadArm)=>p.metric.x*direction;
    return lateral(c)>.60&&worldLateral(c)>.45&&c.elbow>=120&&c.projectedElbow>=130&&
      lateral(c)-lateral(a)>.35&&lateral(b)-lateral(a)>.12&&lateral(c)-lateral(b)>.12&&
      worldLateral(c)-worldLateral(a)>.28&&worldLateral(b)>worldLateral(a)&&worldLateral(c)>worldLateral(b)&&
      Math.abs(c.metric.z-a.metric.z)<.18&&Math.abs(b.metric.z-a.metric.z)<.18&&
      Math.abs(c.image.y-a.image.y)<.30&&Math.abs(c.metric.y-a.metric.y)<.20;
  })&&frames.every(f=>Math.abs(f.left.image.y-f.right.image.y)<.45);
}
type CircleArm=Pick<Arm,'image'|'metric'|'elbowImage'|'elbow'|'screenSpan'>;
type CircleFrame={at:number;left:CircleArm;right:CircleArm};
/** Two extended lateral arms moving together in height may be doing
 * conditioning circles with staggered elevations. Depth estimates alone
 * do not turn a sustained side extension into a straight punch. Both
 * observed elbows must remain out, with a stable shoulder reference. */
export function staggeredLateralCircleProof(frames:readonly CircleFrame[],sign:number){
  if(frames.length<4||Math.abs(sign)!==1)return false;
  const first=frames[0],last=frames[frames.length-1],elapsed=last.at-first.at;
  if(elapsed<180||elapsed>260||frames.some((f,i)=>!Number.isFinite(f.at)||i>0&&(f.at<=frames[i-1].at||f.at-frames[i-1].at>90)))return false;
  const spans=frames.map(f=>f.left.screenSpan);
  if(!spans.every(v=>Number.isFinite(v)&&v>=.055)||Math.max(...spans)>Math.min(...spans)*1.12)return false;
  if(!frames.every(f=>Math.abs(f.left.image.y-f.right.image.y)>.60&&Math.abs(f.left.image.y-f.right.image.y)<1.10&&BODY_SIDES.every(side=>{
    const a=f[side],s=side==='left'?1:-1;
    return [...Object.values(a.image),...Object.values(a.metric),...Object.values(a.elbowImage),a.elbow].every(Number.isFinite)&&
      a.image.x*s*sign>.97&&a.metric.x*s>.83&&a.elbowImage.x*s*sign>.45&&a.elbow>=115;
  })))return false;
  const dl=last.left.image.y-first.left.image.y,dr=last.right.image.y-first.right.image.y;
  const ml=last.left.metric.y-first.left.metric.y,mr=last.right.metric.y-first.right.metric.y;
  if(Math.abs(dl)<.23||Math.abs(dr)<.23||dl*dr<=0||Math.min(Math.abs(dl),Math.abs(dr))<.60*Math.max(Math.abs(dl),Math.abs(dr))||
    dl*ml<=0||dr*mr<=0||Math.max(Math.abs(ml),Math.abs(mr))<.13)return false;
  // The visible elbow and wrist remain lateral. A genuine independent
  // forward opening from a folded guard is outside this measured geometry.
  return BODY_SIDES.every(side=>frames.slice(1).every((f,i)=>Math.abs(f[side].image.x-frames[i][side].image.x)<.25));
}

/** Requires trusted bilateral hip, shoulder and wrist observations.
 * A real punch from a crouched stance still rises above the pelvis. */
export function bentLowExercise(hips:readonly [Vec3,Vec3],shoulders:readonly [Vec3,Vec3],
  wrists:readonly [Vec3,Vec3],span:number){
  if(!Number.isFinite(span)||span<=0||![...hips,...shoulders,...wrists].every(p=>Object.values(p).every(Number.isFinite)))return false;
  const [hip,otherHip]=hips,[sh,otherSh]=shoulders;
  const hipY=(hip.y+otherHip.y)/2,ty=hipY-(sh.y+otherSh.y)/2;
  const tilt=Math.hypot((hip.x+otherHip.x-sh.x-otherSh.x)/2,
    (hip.z+otherHip.z-sh.z-otherSh.z)/2)/Math.max(.001,ty);
  return tilt>.70&&wrists.every(p=>p.y>=hipY-.22*span);
}

type LowExerciseArm=Pick<Arm,'image'|'metric'|'elbowImage'|'elbow'|'projectedElbow'|'reach'>;
type LowExerciseSample={at:number;left:LowExerciseArm;right:LowExerciseArm};
/** Alternating and synchronous low vertical conditioning movements can
 * produce misleading metric Z swings, despite no observed punch. Require
 * sustained bilateral low elbows and wrists, actual large vertical motion
 * in both streams, and exclude independently opening forward punches.
 * No object detection or guessed grip is used. */
export function bilateralLowVerticalProof(frames:readonly LowExerciseSample[]){
 if(frames.length<6||frames[frames.length-1].at-frames[0].at<450||
  frames.some((f,i)=>i>0&&(f.at<=frames[i-1].at||f.at-frames[i-1].at>150)))return false;
 const low=(a:LowExerciseArm)=>a.image.y>.04&&a.metric.y>.12&&a.elbowImage.y>.28;
 if(!frames.every(f=>low(f.left)&&low(f.right)))return false;
 const latest=frames[frames.length-1];
 return BODY_SIDES.every(side=>{
  const ys=frames.map(f=>f[side].image.y),ms=frames.map(f=>f[side].metric.y);
  const hi=Math.max(...ys),lo=Math.min(...ys),mh=Math.max(...ms),ml=Math.min(...ms);
  if(hi<.90||mh<.87||hi-lo<.35||mh-ml<.22)return false;
  // A real low straight (including an actual two-hand push) may start
  // below shoulder height. Its independent visible forward opening wins.
  // Confirmation may occur just after the peak on a returning glove.
  // Retain a recently observed independent opening, never require the
  // final (already contracting) wrist to still be the most extended one.
  return !frames.some(peak=>latest.at-peak.at<=100&&frames.some(f=>{
   const r=f[side],p=peak[side],dt=peak.at-f.at;
   return dt>=80&&dt<=350&&p.elbow>=110&&p.elbow-r.elbow>=20&&
    p.projectedElbow-r.projectedElbow>=25&&p.reach-r.reach>=.15&&r.metric.z-p.metric.z>=.28;
  }));
 });
}

type PartialLiftHand={y:number;metricY:number;confidence:number;elbowY?:number};
type PartialLiftFrame={at:number;span:number;left:PartialLiftHand;right:PartialLiftHand};
/** A weak but observed far wrist can corroborate a simultaneous overhead
 * lift without ever becoming eligible to attack. The far elbow is not
 * reconstructed. Require concordant rising wrists in image AND metric
 * streams, a reliable near elbow, and a multi-frame ascent. */
export function partialBilateralLiftProof(frames:readonly PartialLiftFrame[],side:Side){
  if(frames.length<3)return false;
  const other=side==='left'?'right':'left',a=frames[0],b=frames[frames.length-1];
  const duration=b.at-a.at;
  if(duration<95||duration>210||frames.some((f,i)=>i>0&&(f.at<=frames[i-1].at||f.at-frames[i-1].at>100)))return false;
  const scale=Math.max(a.span,b.span);
  if(scale<.045||scale>.16||Math.min(...frames.map(f=>f.span))<scale*.70)return false;
  if(!frames.every(f=>[f.at,f.span,...BODY_SIDES.flatMap(s=>[f[s].y,f[s].metricY,f[s].confidence])].every(Number.isFinite)&&
    f[side].confidence>=.80&&f[side].elbowY!==undefined&&Number.isFinite(f[side].elbowY)&&
    f[other].confidence>=.39&&f[other].confidence<=.65))return false;
  if(!frames.some(f=>f[other].elbowY===undefined))return false;
  const rise=(s:Side)=>a[s].y-b[s].y,metricRise=(s:Side)=>a[s].metricY-b[s].metricY;
  if(!BODY_SIDES.every(s=>rise(s)>=scale*1.10&&metricRise(s)>=.40&&
    b[s].y<-.60*scale&&b[s].metricY<-.27))return false;
  if(Math.min(rise(side),rise(other))<Math.max(rise(side),rise(other))*.65||
    Math.min(metricRise(side),metricRise(other))<Math.max(metricRise(side),metricRise(other))*.60||
    a[side].elbowY!-b[side].elbowY!<scale*.55)return false;
  return frames.slice(1).every((f,i)=>BODY_SIDES.every(s=>f[s].y<=frames[i][s].y+scale*.09&&
    f[s].metricY<=frames[i][s].metricY+.06));
}

/** Three or four consecutive 15 FPS observations are common in the RGB
 * gaming corpus. Use source clock when present, not interpolation. */
function observedSparseFrontalWindow(frames:readonly Observation[]){
  if((frames.length!==3&&frames.length!==4)||frames.some((f,i)=>f.sourceInvalid||i>0&&(f.at-frames[i-1].at<35||f.at-frames[i-1].at>95)))return false;
  const src=frames.map(f=>f.sourceAt);
  return src.some(t=>t!==undefined)?!src.some((t,i)=>t===undefined||i>0&&(t-src[i-1]!<60||t-src[i-1]!>72)):
    !frames.some((f,i)=>i>0&&(f.at-frames[i-1].at<60||f.at-frames[i-1].at>72));
}
function frontalTravel(a:Arm,p:Arm,q:Arm){
  const span=a.screenSpan,sign=Math.sign(a.rawShoulder!.x-q.rawShoulder!.x);
  const sh=(k:'x'|'y')=>(p.rawShoulder![k]-a.rawShoulder![k])/span;
  const rel=(k:'x'|'y')=>(p.rawWrist![k]-a.rawWrist![k])/span-sh(k);
  return {x:-rel('x')*sign,y:-rel('y'),h:a.headScreen-p.headScreen,sh:Math.max(Math.abs(sh('x')),Math.abs(sh('y'))),
    e:p.elbow-a.elbow,r:p.reach-a.reach,z:a.metric.z-p.metric.z,sign};
}
function frontalMeasured(frames:readonly Observation[],confidence=.88){
  return observedSparseFrontalWindow(frames)&&frames.every(f=>BODY_SIDES.every(s=>{
    const a=f.arms[s];return measuredArmGeometry(a)&&a.segments!.confidence>=confidence&&Number.isFinite(a.headScreen)&&a.screenSpan>=.065&&a.screenSpan<=.55;
  }));
}
/** A genuine two-palm extension can be strongly foreshortened in pixels,
 * even though both world elbows open together. Require both independent
 * actual wrist excursions, synchronized forward reach and torso stability.
 * A raised but still folded guard cannot satisfy the extension. */
export function observedFrontalPushProof(frames:readonly Observation[]){
  if(!frontalMeasured(frames))return;
  const first=frames[0].arms,last=frames[frames.length-1].arms;
  const span=first.left!.screenSpan,ratio=last.left!.screenSpan/span;
  if(ratio<.80||ratio>1.23)return;
  const travel=BODY_SIDES.map(s=>{
    const a=first[s]!,p=last[s]!,q=first[s==='left'?'right':'left']!;
    return {a,p,d:frontalTravel(a,p,q)};
  });
  if(travel.some(({a,p,d})=>!d.sign||a.elbow>115||a.projectedElbow>75||a.metric.z>-.65||
    p.elbow<120||p.projectedElbow>85||p.metric.z>-1.22||p.image.y<-.9||p.image.y>.30||p.image.x*d.sign>.40||
    d.e<22||d.r<.20||d.z<.20||d.sh>.16||!(d.h>=.08&&(d.y>=.12||d.x>=.12)||
    p.projectedElbow<=45&&d.e>=28&&d.r>=.30&&d.z>=.30&&d.h>=-.02&&Math.max(d.x,d.y)>=.07)))return;
  const [l,r]=travel.map(x=>x.d);
  if(Math.min(l.z,r.z)<Math.max(l.z,r.z)*.58||Math.min(l.r,r.r)<Math.max(l.r,r.r)*.60||Math.abs(l.y-r.y)>.22||Math.abs(l.x-r.x)>.28)return;
  return {rest:first,depth:Math.min(l.z,r.z),score:Math.min(Math.hypot(l.x,l.y,l.r,l.z),Math.hypot(r.x,r.y,r.r,r.z))};
}
/** Short camera-facing straight: the forearm projection can stay folded
 * as the fist travels toward the lens. The wrist must independently move
 * inward/upward toward the target while estimated elbow/reach/depth open.
 * Opposite simultaneous extension is not an independent punch. */
export function observedFrontalStraightProof(frames:readonly Observation[],side:Side){
  if(!frontalMeasured(frames))return;
  const other=side==='left'?'right':'left',first=frames[0].arms,last=frames[frames.length-1].arms;
  const a=first[side]!,p=last[side]!,q=first[other]!,w=last[other]!;
  const span=a.screenSpan,ratio=p.screenSpan/span,d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
  const actual=Math.hypot(d.x,d.y);
  if(!d.sign||span<.075||span>.34||ratio<.82||ratio>1.18||Math.max(d.sh,o.sh)>.17||
    a.elbow>118||a.projectedElbow>70||a.metric.z>-.65||a.headScreen>1.42||a.image.y>.57||p.projectedElbow>75||p.elbow<105||p.metric.z>-.90||
    p.image.y<-.65||p.image.y>.32||p.image.x*d.sign>.30||d.e<8||d.r<.05||d.z<.035||actual<.18||d.h<.10||d.h-o.h<.12||
    d.x<.15&&d.y<.16||[q,w].some(x=>!(x.image.y<=.75&&x.projectedElbow<=95||x.image.y>=.85&&x.projectedElbow>=135))||o.y>Math.max(.12,d.y*.60)||o.x>Math.max(.11,d.x*.60)||
    (o.e>=Math.max(6,d.e*.40)&&o.r>=d.r*.50&&o.z>=d.z*.50)||
    Math.hypot(p.rawWrist!.x-w.rawWrist!.x,p.rawWrist!.y-w.rawWrist!.y)<.12*span)return;
  return {rest:a,score:Math.hypot(actual,d.r,d.z)};
}
/** In an alternating frontal combination the active arm may already
 * be at a saturated monocular depth. A separately measured other-glove
 * return AND active physical wrist travel plus elbow opening can prove
 * a new straight without demanding another artificial depth jump. */
export function observedReciprocalFrontalStraight(frames:readonly Observation[],side:Side){
  if(!frontalMeasured(frames))return;
  const other=side==='left'?'right':'left',first=frames[0].arms,last=frames[frames.length-1].arms;
  const a=first[side]!,p=last[side]!,q=first[other]!,w=last[other]!;
  const span=a.screenSpan,ratio=p.screenSpan/span,d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
  const actual=Math.hypot(d.x,d.y);
  if(span<.075||span>.34||ratio<.82||ratio>1.18||Math.max(d.sh,o.sh)>.16||
     a.elbow>120||a.projectedElbow>40||a.metric.z>-.90||a.image.y<-.12||a.image.y>.55||a.headScreen>1.42||
     p.elbow<105||p.projectedElbow>65||p.metric.z>-.95||p.image.y<-.55||p.image.y>.25||p.image.x*d.sign>.28||
     q.metric.z>-.80||q.projectedElbow>70||q.elbow<90||w.projectedElbow>90||o.h>-.14||
     d.h<.12||d.h-o.h<.28||d.z<-.035||d.r<-.025||actual<.19||
     d.e<9&&!(p.projectedElbow-a.projectedElbow>=25&&d.r>=.065&&d.e>=3)||
     d.x<.15&&d.y<.16||o.y>-.05&&o.x>-.10||
     Math.hypot(p.rawWrist!.x-w.rawWrist!.x,p.rawWrist!.y-w.rawWrist!.y)<.28*span)return;
  return {rest:a,score:Math.hypot(actual,d.r,d.z)};
}
/** A first frontal strike may occur while the other, previously
 * hanging arm is only being folded into guard. Distinguish the active
 * independently opening elbow from the opposite actual contraction. */
export function observedFrontalOpeningWithGuardLift(frames:readonly Observation[],side:Side){
  if(!frontalMeasured(frames))return;
  const other=side==='left'?'right':'left',first=frames[0].arms,last=frames[frames.length-1].arms;
  const a=first[side]!,p=last[side]!,q=first[other]!,w=last[other]!,span=a.screenSpan,ratio=p.screenSpan/span,d=frontalTravel(a,p,q),o=frontalTravel(q,w,a),actual=Math.hypot(d.x,d.y);
  if(span<.075||span>.34||ratio<.82||ratio>1.18||Math.max(d.sh,o.sh)>.15||
     a.elbow>118||a.projectedElbow>65||a.metric.z>-.75||a.image.y>.60||
     p.elbow<122||p.projectedElbow>60||p.metric.z>-1.12||p.image.y<-.65||p.image.y>.24||p.image.x*d.sign>.20||
     d.e<20||d.r<.16||d.z<.12||actual<.16||d.h<.12||p.headScreen>.90||
     q.image.y<.8||q.projectedElbow<105||o.e>-12||w.image.y<.10||
     Math.hypot(p.rawWrist!.x-w.rawWrist!.x,p.rawWrist!.y-w.rawWrist!.y)<.35*span)return;
  return {rest:a,score:Math.hypot(actual,d.r,d.z)};
}
/** Reserve a simultaneous two-arm opening before an old velocity cue
 * misclassifies it as two individual punches/uppercuts. This does not
 * emit a push: the stronger actual bilateral proof is required. */
export function observedBilateralPushPreparation(frames:readonly Observation[]){
  if(!frontalMeasured(frames))return false;
  const first=frames[0].arms,last=frames[frames.length-1].arms,span=first.left!.screenSpan;
  if(span>.34)return false;
  const v=BODY_SIDES.map(s=>{const a=first[s]!,p=last[s]!,q=first[s==='left'?'right':'left']!,d=frontalTravel(a,p,q);return {a,p,d}});
  if(v.some(({a,p,d})=>a.elbow>120||a.projectedElbow>75||a.metric.z>-.65||p.elbow<110||p.projectedElbow>85||
    p.metric.z>-1.06||p.image.y<-.95||p.image.y>.48||d.e<10||d.r<.10||d.z<.10||d.sh>.15||Math.max(d.y,d.x)<.09))return false;
  const [l,r]=v.map(x=>x.d);
  return Math.min(l.r,r.r)>=Math.max(l.r,r.r)*.55&&Math.min(l.z,r.z)>=Math.max(l.z,r.z)*.55&&Math.abs(l.y-r.y)<=.32&&Math.abs(l.x-r.x)<=.35;
}
/** A short front punch need not return to the exact old quiet anchor.
 * Only an accepted observed front pulse may rearm via two actual folded
 * recovery samples moving away from the target, never a held extension. */
export function observedFrontalReturnProof(peak:Arm,frames:readonly Observation[],side:Side){
  if(!frontalMeasured(frames)||!measuredArmGeometry(peak))return false;
  const last=frames[frames.length-1].arms[side]!,prior=frames[frames.length-2].arms[side]!;
  const check=(a:Arm)=>a.elbow<=118&&peak.elbow-a.elbow>=8&&
    (peak.reach-a.reach>=.065||a.metric.z-peak.metric.z>=.07)&&
    a.headScreen-peak.headScreen>=.12&&a.image.y>=peak.image.y-.05&&
    Math.hypot(a.rawWrist!.x-peak.rawWrist!.x,a.rawWrist!.y-peak.rawWrist!.y)>=.12*peak.screenSpan;
  return check(prior)&&check(last)&&last.headScreen>=prior.headScreen-.06;
}

/** A wave starts at the side, rises mostly vertically with no real
 * elbow opening from a fight stance. The other arm stays hanging,
 * projected long and physically stationary. */
export function observedWaveLiftVeto(frames:readonly Observation[],side:Side){
  if(!frontalMeasured(frames))return false;
  const other=side==='left'?'right':'left',own=frames.map(f=>f.arms[side]!),opp=frames.map(f=>f.arms[other]!);
  const a=own[0],p=own[own.length-1],q=opp[0],w=opp[opp.length-1],d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
  return a.screenSpan<=.16&&p.screenSpan<=.17&&d.sh<=.13&&o.sh<=.13&&
    opp.every(x=>x.image.y>=1.45&&x.projectedElbow>=150)&&Math.abs(o.x)<=.10&&Math.abs(o.y)<=.11&&
    a.projectedElbow>=102&&a.image.y>=.58&&p.image.y<=-.20&&p.image.x*d.sign>=.33&&
    p.projectedElbow<=a.projectedElbow-20&&d.e<=22&&d.r<=.30&&d.y>=.95&&Math.abs(d.x)<=.4&&d.h>=.60;
}
/** Outward or downward return of one overhead waving palm. A still
 * hanging counterpart and actual motion away from the face disprove
 * the apparent independent world depth pulse. */
export function observedWaveReturnVeto(frames:readonly Observation[],side:Side){
  if(!frontalMeasured(frames))return false;
  const other=side==='left'?'right':'left',own=frames.map(f=>f.arms[side]!),opp=frames.map(f=>f.arms[other]!);
  const a=own[0],p=own[own.length-1],q=opp[0],w=opp[opp.length-1],d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
  return a.screenSpan<=.16&&p.screenSpan<=.17&&d.sh<=.13&&o.sh<=.13&&
    opp.every(x=>x.image.y>=1.45&&x.projectedElbow>=150)&&Math.abs(o.x)<=.10&&Math.abs(o.y)<=.11&&
    (a.image.y<=-.25&&a.headScreen<=.72||a.image.y<=-.10&&a.headScreen<=.85&&d.x<=-.35&&d.y<=-.50&&d.h<=-.50)&&p.image.x*d.sign>=.24&&p.image.y>=-.72&&p.image.y<=.75&&
    d.x<=-.23&&d.h<=-.15;
}
/** Crossed arms move inward together until the actual projected hands
 * nearly meet. This is a cover/pose adjustment, not two hooks. */
export function observedBilateralCrossCoverVeto(frames:readonly Observation[]){
  if(!frontalMeasured(frames))return false;
  const first=frames[0].arms,last=frames[frames.length-1].arms;
  const span=first.left!.screenSpan;if(span>.17)return false;
  const travel=BODY_SIDES.map(s=>{const a=first[s]!,p=last[s]!,q=first[s==='left'?'right':'left']!;return {a,p,d:frontalTravel(a,p,q)}});
  return travel.every(({a,p,d})=>d.sh<=.14&&d.x>=.35&&p.elbow<=120&&p.projectedElbow<=65&&
    p.image.y>=-.25&&p.image.y<=.35&&d.r<=.12&&(d.z<=.13||d.e<=-10&&d.r<=0&&a.projectedElbow>=p.projectedElbow+20))&&
    Math.hypot(last.left!.rawWrist!.x-last.right!.rawWrist!.x,last.left!.rawWrist!.y-last.right!.rawWrist!.y)<=.28*span;
}
/** A crossed holding pose releases both wrists to their respective sides.
 * The model may invent extra depth/extension on the uncross, yet the
 * wrists start physically across the torso and return outward/downward. */
export function observedBilateralCrossReleaseVeto(frames:readonly Observation[],side:Side){
  if(!frontalMeasured(frames,.79))return false;
  const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,q=frames[0].arms[other]!,w=frames[frames.length-1].arms[other]!;
  const d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
  return a.screenSpan<=.17&&p.screenSpan<=.18&&d.sh<=.14&&o.sh<=.14&&
    a.image.x*d.sign<=-.55&&q.image.x*o.sign<=-.55&&a.projectedElbow<=88&&q.projectedElbow<=88&&
    a.headScreen<=.88&&q.headScreen<=1.02&&d.h<=-.12&&d.y<=-.14&&
    (o.x<=-.12||o.y<=-.08)&&p.image.x*d.sign<=.05;
}

/** Sparse actual-frame noncombat motion: keep the full observed excursion,
 * including when the generic uppercut cue becomes active after an arm has
 * already lifted to the side. Both anatomical geometry and physical relative
 * wrist travel must agree. No missing or fabricated sample is accepted. */
function measuredDailyWindow(frames:readonly Observation[],confidence=.88){
  if(frames.length<3||frames.length>7)return false;
  return frames.slice(0,-2).every((_,i)=>frontalMeasured(frames.slice(i,i+3),confidence));
}
export function observedSideLiftArcVeto(frames:readonly Observation[],side:Side){
  if(!measuredDailyWindow(frames))return false;
  const other=side==='left'?'right':'left',own=frames.map(f=>f.arms[side]!),opp=frames.map(f=>f.arms[other]!);
  const a=own[0],p=own[own.length-1],q=opp[0],w=opp[opp.length-1],d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
  if(a.screenSpan>.29||p.screenSpan>.29||d.sh>.14||o.sh>.14||
    !opp.every(x=>x.image.y>=1.31&&x.projectedElbow>=150)||Math.abs(o.x)>.12||Math.abs(o.y)>.13||
    p.image.y>.12||d.e>20||d.r>.18||d.h<.52)return false;
  const lift=a.image.y>=.50&&a.projectedElbow>=95&&p.image.x*d.sign>=.27&&
    d.y>=.70&&d.x<=.30&&p.projectedElbow<=a.projectedElbow-25;
  const arc=a.image.y<=-.05&&a.image.x*d.sign>=.43&&p.image.y<=-.25&&
    d.x>=.44&&d.y<=.28&&d.r<=.06&&d.e<=3&&p.projectedElbow<=75;
  return lift||arc;
}
/** Crossing both hands into cover can resemble a straight on a
 * foreshortened wrist. Both hands must be observed across their own
 * shoulders at the same time, with the other hand folding instead of
 * independently advancing. */
export function observedCrossedCoverFinishVeto(frames:readonly Observation[],side:Side){
  if(!measuredDailyWindow(frames,.89))return false;
  const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,q=frames[0].arms[other]!,w=frames[frames.length-1].arms[other]!;
  const d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
  return p.screenSpan<=.18&&d.sh<=.14&&o.sh<=.14&&
    p.image.x*d.sign<=-.68&&w.image.x*o.sign<=-.54&&p.headScreen<=.60&&w.headScreen<=.84&&
    p.projectedElbow<=90&&w.projectedElbow<=95&&p.image.y<=-.18&&w.image.y<=.25&&
    d.h>=.18&&d.x>=.10&&d.y>=.25&&d.z<=.16&&o.r<=.18&&o.e<=8;
}
/** When both crossed wrists physically move down away from the head,
 * independent actual depth cannot establish a forward two-hand push.
 * Veto only a documented crossed release with synchronous downward travel. */
export function observedCrossedDownVeto(frames:readonly Observation[]){
  if(!measuredDailyWindow(frames,.86))return false;
  const first=frames[0].arms,last=frames[frames.length-1].arms;
  return BODY_SIDES.every(s=>{
    const a=first[s]!,p=last[s]!,q=first[s==='left'?'right':'left']!,d=frontalTravel(a,p,q);
    return a.image.x*d.sign<=-.54&&p.image.x*d.sign<=-.48&&a.projectedElbow<=88&&
      a.headScreen<=1.06&&p.screenSpan<=.29&&d.sh<=.13&&d.h<=-.16&&d.y<=-.16&&d.e>=10;
  });
}
/** A distant player can clearly put both arms down after a capture
 * gap even though the closer-camera rearmQuality gate cannot be met.
 * Both arms must have a quiet, long, below-shoulder projection and no
 * forward metric extension for multiple observed frames. This only
 * clears a return latch; it cannot itself score an attack. */
export function observedDistantNeutralRest(frames:readonly Observation[]){
  if(!measuredDailyWindow(frames,.94))return false;
  const first=frames[0].arms;
  return BODY_SIDES.every(side=>frames.every(f=>{
    const a=first[side]!,p=f.arms[side]!,q=first[side==='left'?'right':'left']!,d=frontalTravel(a,p,q);
    return p.screenSpan<=.16&&p.image.y>=1.52&&p.projectedElbow>=155&&p.elbow>=132&&
      p.metric.z>=-.38&&p.metric.z<=.38&&p.headScreen>=1.90&&
      Math.abs(p.image.x)<=.37&&d.sh<=.06&&Math.abs(d.x)<=.09&&Math.abs(d.y)<=.12&&
      Math.abs(d.z)<=.13&&Math.abs(d.r)<=.12;
  }));
}
/** Distant front-facing boxing guard with both strongly bent,
 * foreshortened arms resting near the face. The projected elbow alone
 * is unreliable at this scale. Require bilateral measured 3D bend,
 * confidence, quiet screen wrists, and consistent source delivery before
 * releasing the return latch; does not generate an attack. */
export function observedDistantForeshortenedGuard(frames:readonly Observation[]){
  if(!measuredDelivery(frames,4,30,60,105,170))return false;
  const pair=measuredPair(frames,'left');if(!pair)return false;
  const u=pair.a[0].screenSpan;
  if(u<.045||u>.095||![pair.a,pair.b].some(arms=>arms.every(a=>a.metric.y<=-.125)))return false;
  return [pair.a,pair.b].every(arms=>{
    const p=arms[0];
    return arms.every(a=>a.segments!.confidence>=.94&&
      a.elbow>=88&&a.elbow<=112&&a.projectedElbow<=25&&a.reach>=.81&&a.reach<=1.24&&
      Math.abs(a.image.x)<=.36&&a.image.y>=-.65&&a.image.y<=.04&&
      a.metric.y>=-.40&&a.metric.y<=.18&&a.metric.z<=-.70&&a.metric.z>=-1.25&&
      a.headScreen>=.64&&a.headScreen<=1.22&&dist(a.metric,p.metric)<=.18)&&
      measuredRange(arms.map(a=>a.screenSpan))<=.13*u&&
      measuredRange(arms.map(a=>a.rawWrist!.x))<=.11*u&&
      measuredRange(arms.map(a=>a.rawWrist!.y))<=.10*u&&
      measuredRange(arms.map(a=>a.rawShoulder!.x))<=.10*u&&
      measuredRange(arms.map(a=>a.rawShoulder!.y))<=.17*u;
  });
}

/** Reject a delayed pending strike that started crossed and has now
 * ended with both real arms down. Never turn a held extension into an
 * attack just because an old projected cue is still pending. */
export function observedLateCrossedRestVeto(rest:Arm,frames:readonly Observation[],side:Side){
  if(!measuredDailyWindow(frames,.85)||!measuredArmGeometry(rest))return false;
  const first=frames[0].arms,other=side==='left'?'right':'left',sgn=Math.sign(first[side]!.rawShoulder!.x-first[other]!.rawShoulder!.x);
  if(rest.image.x*sgn>-.68||rest.image.y>.35||rest.projectedElbow>95)return false;
  return BODY_SIDES.every(s=>frames.every(f=>{
    const a=f.arms[s]!;
    return a.screenSpan<=.30&&a.image.y>=1.25&&a.projectedElbow>=155&&a.elbow>=130&&a.metric.z>=-.50&&a.headScreen>=1.80;
  }))&&BODY_SIDES.every(s=>{
    const a=first[s]!,p=frames[frames.length-1].arms[s]!,d=frontalTravel(a,p,first[s==='left'?'right':'left']!);
    return d.sh<=.07&&Math.abs(d.x)<=.19&&Math.abs(d.y)<=.18&&d.z<=.08;
  });
}

/** Measured rise from a crouch: the shoulder pair is moving vertically
 * as a unit while both long arms are carried with it. The estimated
 * synchronized reach jump is not independently measured hand travel.
 * An actual independent punch or a bent-guard push does not satisfy this. */
export function observedLongArmsBodyRiseVeto(frames:readonly Observation[]){
  if(!measuredDailyWindow(frames,.94))return false;
  const first=frames[0].arms,last=frames[frames.length-1].arms;
  const travel=BODY_SIDES.map(s=>{
    const a=first[s]!,p=last[s]!,q=first[s==='left'?'right':'left']!,d=frontalTravel(a,p,q);
    return {a,p,d,vertical:(a.rawShoulder!.y-p.rawShoulder!.y)/a.screenSpan,horizontal:(p.rawShoulder!.x-a.rawShoulder!.x)/a.screenSpan};
  });
  return travel.every(({a,p,d,vertical,horizontal})=>
    a.screenSpan<=.16&&a.elbow>=125&&p.elbow>=140&&p.image.y>=.35&&p.image.y<=1.0&&
    a.image.y>=.50&&p.projectedElbow>= 70&&d.e>=4&&d.z>=.10&&
    vertical>=.29&&Math.abs(horizontal)<=.24&&Math.abs(d.x)<=.15&&d.y>=.09&&d.y<=.65&&
    Math.abs(d.h)<=.55)&&Math.abs(travel[0].vertical-travel[1].vertical)<=.20&&
    Math.abs(travel[0].d.y-travel[1].d.y)<=.20&&Math.abs(travel[0].d.h-travel[1].d.h)<=.20;
}
/** Bilateral long-arm raise preceding a squat or reaching task, from
 * near-straight elbows rather than a folded combat stance. Both
 * actual trajectories travel together; no unilateral punch is scored. */
export function observedSynchronizedLongRaiseVeto(frames:readonly Observation[]){
  if(!measuredDailyWindow(frames,.94))return false;
  const first=frames[0].arms,last=frames[frames.length-1].arms;
  const travel=BODY_SIDES.map(s=>{const a=first[s]!,p=last[s]!,q=first[s==='left'?'right':'left']!,d=frontalTravel(a,p,q);return {a,p,d}});
  const [l,r]=travel;
  return travel.every(({a,p,d})=>a.screenSpan<=.25&&a.elbow>=125&&p.elbow>=138&&
    a.image.y>=.12&&p.image.y>=-.20&&p.image.y<=.43&&p.metric.z<=-1.25&&d.sh<=.20&&
    d.y>=.19&&d.h>=.30&&d.z>=.16&&d.r>=(a.screenSpan>=.17&&p.screenSpan<a.screenSpan*.94?.025:.035)&&d.e>=-10&&d.x>=.03)&&
    Math.abs(l.d.y-r.d.y)<=.18&&Math.abs(l.d.x-r.d.x)<=.20&&Math.abs(l.d.h-r.d.h)<=.20&&
    Math.abs(l.d.z-r.d.z)<=.18;
}
/** Both wrists are already high and the foreshortened elbows stay
 * folded in image space. A nearly stationary curl finish can produce
 * a world-depth surge; verify physical travel before allowing damage. */
export function observedHighCurlFinishVeto(frames:readonly Observation[]){
  if(!measuredDailyWindow(frames,.94))return false;
  const first=frames[0].arms,last=frames[frames.length-1].arms;
  return BODY_SIDES.every(s=>{
    const a=first[s]!,p=last[s]!,q=first[s==='left'?'right':'left']!,d=frontalTravel(a,p,q);
    return a.screenSpan<=.15&&p.screenSpan<=.16&&a.image.y<=-.22&&p.image.y<=-.33&&
      a.headScreen<=.72&&p.headScreen<=.66&&a.projectedElbow<=18&&p.projectedElbow<=18&&
      a.elbow>=108&&p.elbow>=115&&d.sh<=.07&&Math.abs(d.x)<=.12&&Math.abs(d.y)<=.22&&
      Math.abs(d.h)<=.12&&d.r>=.02&&d.z>=.025&&d.e>=3;
  });
}

/** In a frontal near-collinear view, a fist may first rise into a
 * short straight's line while the measured arm is still folded. Reserve
 * this brief preparation instead of firing an uppercut before extension.
 * No reserve for an already independently evidenced punch. */
export function observedFrontalLinePreparation(frames:readonly Observation[],side:Side){
  if(!measuredDailyWindow(frames,.94))return false;
  const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,q=frames[0].arms[other]!,w=frames[frames.length-1].arms[other]!,d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
  return a.screenSpan<=.16&&p.screenSpan<=.16&&a.projectedElbow<=26&&p.projectedElbow<=22&&
    a.elbow<=112&&p.elbow<=124&&a.metric.z<=-.85&&p.metric.z<=-.90&&
    a.image.y>=.10&&p.image.y>=-.50&&p.image.y<=.15&&p.image.x*d.sign<=.28&&
    d.sh<=.25&&o.sh<=.12&&d.y>=.26&&d.h>=.35&&d.e<=21&&d.r<=.09&&d.z<=.20&&
    (q.projectedElbow<=38&&w.projectedElbow<=40&&q.image.y<=.60&&w.image.y<=.60&&
      Math.abs(o.x)<=.12&&Math.abs(o.y)<=.15||q.projectedElbow>=145&&q.image.y>=1.40&&
      w.projectedElbow>=130&&w.image.y>=1.25&&o.e<=8);
}
/** Confirm the following staged opening with actual independent wrist
 * approach, metric elbow/reach increase and a folded projection. The
 * opposite hand is either substantially quieter or physically contracting
 * from a hanging position; simultaneous two-hand extension is not a jab. */
export function observedFrontalLineOpening(frames:readonly Observation[],side:Side){
  if(!measuredDailyWindow(frames,.94))return;
  const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,q=frames[0].arms[other]!,w=frames[frames.length-1].arms[other]!,d=frontalTravel(a,p,q),o=frontalTravel(q,w,a),actual=Math.hypot(d.x,d.y);
  if(a.screenSpan<.073||a.screenSpan>.16||p.screenSpan/a.screenSpan<.78||p.screenSpan/a.screenSpan>1.20||
    d.sh>.24||o.sh>.13||a.projectedElbow>26||a.elbow>112||a.metric.z>-.88||a.image.y<-.15||a.image.y>.65||
    p.projectedElbow>32||p.elbow<120||p.metric.z>-1.13||p.image.y<-.58||p.image.y>.20||
    p.image.x*d.sign>.30||d.e<22||d.r<.14||d.z<.13||d.h<.18||actual<.18)return;
  const quiet=q.projectedElbow<=40&&w.projectedElbow<=42&&q.image.y<=.60&&w.image.y<=.65&&
    d.e>=o.e+12&&Math.hypot(o.x,o.y)<=actual*.62&&d.h-o.h>=.13;
  const lifting=q.image.y>=1.25&&q.projectedElbow>=135&&w.image.y>=.70&&o.e<=-5&&
    d.e-o.e>=27&&p.headScreen<=1.0;
  if(!quiet&&!lifting)return;
  return {rest:a,score:Math.hypot(actual,d.r,d.z)};
}

/** A casual one-sided hand gesture can rise across the chest or sweep
 * sideways away from the face. A stationary hanging opposite arm and
 * little true reach/depth change distinguish this from a combat pulse.
 * These two cases cover a different real camera room/actors than the
 * earlier low-cadence side-wave corpus. */
export function observedCasualFoldedGestureVeto(frames:readonly Observation[],side:Side){
  if(!measuredDailyWindow(frames,.94))return false;
  const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,q=frames[0].arms[other]!,w=frames[frames.length-1].arms[other]!,d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
  if(a.screenSpan>.17||p.screenSpan>.17||d.sh>.21||o.sh>.13||
    !frames.every(f=>f.arms[other]!.image.y>=1.45&&f.arms[other]!.projectedElbow>=140)||
    Math.abs(o.x)>.10||Math.abs(o.y)>.10||p.elbow>123||p.projectedElbow>85)return false;
  const cross=a.image.x*d.sign<=-.45&&p.image.x*d.sign<=-.60&&a.image.y>=.50&&p.image.y<=.30&&p.image.y>=.05&&
    p.headScreen>=.80&&d.y>=.32&&d.h>=.25&&d.e<=15&&d.r<=.12&&d.z<=.23&&p.projectedElbow<=65;
  const away=a.image.y<=-.28&&a.headScreen<=.83&&p.image.y<=-.25&&p.image.x*d.sign>=.42&&
    d.x<=-.29&&d.h<=-.22&&d.z<=.08&&d.r<=.16&&d.e<=21&&Math.abs(d.y)<=.15;
  return cross||away;
}

/** The media/capture clock is the actual observed frame time. At a
 * sparse 15 FPS input a browser can deliver two frames at 17/117ms wall
 * spacing without inventing observations. Require monotonic, complete
 * source times and a bounded aggregate delivery window, not a fabricated
 * interpolation or a missing-frame bridge. Untimestamped input retains
 * the original strict cadence. */
export function sourceTimedFrontalWindow(frames:readonly Observation[]){
  if(frames.length!==3&&frames.length!==4)return false;
  if(frames.every(f=>f.sourceAt===undefined))return observedSparseFrontalWindow(frames);
  if(frames.some(f=>f.sourceInvalid||f.sourceAt===undefined||!Number.isFinite(f.sourceAt)))return false;
  const wall=frames.slice(1).map((f,i)=>f.at-frames[i].at),src=frames.slice(1).map((f,i)=>f.sourceAt!-frames[i].sourceAt!);
  return wall.every(t=>t>=12&&t<=125)&&src.every(t=>t>=60&&t<=72)&&
    Math.abs(wall.reduce((a,b)=>a+b,0)-src.reduce((a,b)=>a+b,0))<=60;
}
function measuredCloseSource(frames:readonly Observation[],confidence=.94){
  return sourceTimedFrontalWindow(frames)&&frames.every(f=>BODY_SIDES.every(s=>{
    const a=f.arms[s];return measuredArmGeometry(a)&&a.segments!.confidence>=confidence&&Number.isFinite(a.headScreen)&&a.screenSpan>=.17&&a.screenSpan<=.31;
  }));
}
/** Actual short straight from a folded close guard: first independently
 * approach with a near-collinear projection, then observed world elbow
 * and reach open. An almost stationary other glove can have a correlated
 * model-depth change; physical movement is the arbiter. */
/** A close oblique pad-like straight has a partially folded guard,
 * then a measured independent outward extension. Four real paired frames
 * must agree in the projected and metric streams; the opposing wrist stays
 * in place. This is not a generic range or confidence relaxation. */
/** The accepted same-hand oblique strike has returned to a visibly
 * shorter, folded guard on three actual paired observations. Require
 * the measured strike reference and independent shoulder-relative
 * withdrawal; this only releases the existing accepted-hit reservation. */
export function observedCloseObliquePadReturn(hit:Arm,frames:readonly Observation[],side:Side):boolean{
 if(!measuredArmGeometry(hit)||!measuredDelivery(frames,3,60,105,155,180,35)||
   frames.slice(1).filter((v,i)=>v.sourceAt!-frames[i].sourceAt!>85).length!==1)return false;
 const pair=measuredPair(frames,side);if(!pair)return false;
 const {a,b}=pair,p=a[0],e=a[2],u=p.screenSpan,dir=Math.sign(hit.image.x);
 if(!dir||u<.275||u>.325||hit.projectedElbow<150||hit.elbow<130||hit.reach<1.35||
   ![...a,...b].every(v=>v.screenSpan>=.92*u&&v.screenSpan<=1.08*u)||
   !a.every(v=>v.segments!.confidence>=.82&&v.projectedElbow<=114&&v.elbow<=117&&v.reach<=.97&&v.image.x*dir>=.60&&v.image.y>=.21&&v.image.y<=.40)||
   !b.every(v=>v.segments!.confidence>=.93&&v.projectedElbow<=51&&Math.abs(v.image.x)<=.50&&v.image.y>=.39&&v.image.y<=.55)||
   hit.reach-e.reach<.42||hit.projectedElbow-e.projectedElbow<45||hit.elbow-e.elbow<18)return false;
 const rel=(v:Arm)=>v.rawWrist!.x-v.rawShoulder!.x;
 return (rel(hit)-rel(e))*dir>=.65*u&&(rel(p)-rel(e))*dir>=.17*u&&
  (hit.rawWrist!.x-e.rawWrist!.x)*dir>=.70*u&&
  Math.abs(e.rawShoulder!.x-p.rawShoulder!.x)<=.04*u;
}
/** Close side-oriented camera can shorten the projected fist excursion.
 * Four actual paired observations must show an independently unfolding
 * compact arm while the opposite visible, deeply folded guard retracts.
 * The two raw shoulder-relative wrist trajectories are decisive; correlated
 * depth noise alone cannot create this proof. No new attack from a return. */
export function observedCloseCompactObliquePulse(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,63,71,193,213,55))return;
 const pair=measuredPair(frames,side);if(!pair)return;
 const {a,b}=pair,[p,m,k,e]=a,[q,,,z]=b,u=p.screenSpan,dir=Math.sign(e.image.x);
 if(!dir||u<.335||u>.385||![...a,...b].every(v=>v.screenSpan>=.90*u&&v.screenSpan<=1.08*u)||
   !a.every(v=>v.segments!.confidence>=.985&&v.image.x*dir>=.50&&v.image.y>=.08&&v.image.y<=.27)||
   !b.every(v=>v.segments!.confidence>=.92&&v.projectedElbow<=28&&v.elbow<=75&&v.reach<=.83&&v.image.x*dir>=.05&&v.image.x*dir<=.47&&v.image.y>=-.015&&v.image.y<=.20)||
   p.elbow<69||p.elbow>83||p.projectedElbow<35||p.projectedElbow>53||p.reach<.84||p.reach>.98||
   m.elbow>89||m.projectedElbow>58||m.reach>1.02||
   k.elbow<98||k.projectedElbow<73||k.reach<1.02||
   e.elbow<109||e.elbow>120||e.projectedElbow<89||e.projectedElbow>100||e.reach<1.02||e.reach>1.16||
   e.elbow-p.elbow<30||e.projectedElbow-p.projectedElbow<39||e.reach-p.reach<.14||
   (e.metric.x-p.metric.x)*dir<.22||p.metric.z-e.metric.z<.024||
   p.segments!.upper-e.segments!.upper<.085)return;
 const rel=(v:Arm)=>v.rawWrist!.x-v.rawShoulder!.x;
 const ds=e.rawShoulder!.x-p.rawShoulder!.x,dx=e.rawWrist!.x-p.rawWrist!.x;
 if(Math.abs(ds)>.07*u||Math.abs(e.rawShoulder!.y-p.rawShoulder!.y)>.07*u||
   (rel(e)-rel(p))*dir<.21*u||(rel(k)-rel(p))*dir<.21*u||
   dx*dir<.23*u||Math.abs(e.rawWrist!.y-p.rawWrist!.y)>.12*u||
   (rel(q)-rel(z))*dir<.13*u||Math.abs(z.rawShoulder!.x-q.rawShoulder!.x)>.07*u||
   Math.abs(q.rawWrist!.x-p.rawWrist!.x)-Math.abs(z.rawWrist!.x-e.rawWrist!.x)<.30*u)return;
 return {rest:p,score:Math.hypot((dx-ds)/u,e.reach-p.reach,e.metric.x-p.metric.x)};
}
export function observedCloseObliquePadOpening(frames:readonly Observation[],side:Side){
 if(!measuredDelivery(frames,4,29,105,190,215,35)||
   frames.slice(1).filter((f,i)=>f.sourceAt!-frames[i].sourceAt!>85).length!==1||
   frames.slice(1).filter((f,i)=>f.sourceAt!-frames[i].sourceAt!<45).length!==1)return;
 const pair=measuredPair(frames,side);if(!pair)return;
 const {a,b}=pair,[p,m,k,e]=a,[q,,,z]=b,u=p.screenSpan,dir=Math.sign(e.image.x);
 if(!dir||u<.27||u>.32||![...a,...b].every(v=>v.screenSpan>=.92*u&&v.screenSpan<=1.08*u)||
   !a.every(v=>v.segments!.confidence>=.82&&v.image.x*dir>=.65&&v.image.y>=.10&&v.image.y<=.40)||
   !b.every(v=>v.segments!.confidence>=.93&&v.projectedElbow<=51&&Math.abs(v.image.x)<=.48&&v.image.y>=.38&&v.image.y<=.56)||
   [p,m].some(v=>v.projectedElbow<90||v.projectedElbow>120||v.elbow>120||v.reach>.98)||
   k.projectedElbow<135||k.elbow<130||k.reach<1.10||e.projectedElbow<163||e.elbow<143||e.reach<1.27||
   e.reach-p.reach<.36||e.metric.z>-.73||p.metric.z-e.metric.z<.20||m.metric.z-e.metric.z<.06)return;
 const ds=e.rawShoulder!.x-p.rawShoulder!.x,dx=e.rawWrist!.x-p.rawWrist!.x;
 if(Math.abs(ds)>.06*u||Math.abs(e.rawShoulder!.y-p.rawShoulder!.y)>.05*u||
   (dx-ds)*dir<.43*u||Math.abs(e.rawWrist!.y-p.rawWrist!.y)>.11*u||
   Math.abs(z.rawWrist!.x-q.rawWrist!.x)>.10*u||Math.abs(z.rawWrist!.y-q.rawWrist!.y)>.09*u||
   Math.abs(z.rawShoulder!.x-q.rawShoulder!.x)>.08*u)return;
 return {rest:p,score:Math.hypot((dx-ds)/u,e.reach-p.reach,p.metric.z-e.metric.z)};
}
export function observedCloseStagedStraight(frames:readonly Observation[],side:Side){
  if(frames.length!==4||!measuredCloseSource(frames))return;
  const other=side==='left'?'right':'left',first=frames[0].arms,mid=frames[2].arms,last=frames[3].arms;
  const a=first[side]!,b=mid[side]!,p=last[side]!,q=first[other]!,v=mid[other]!,w=last[other]!;
  const d=frontalTravel(a,p,q),stage=frontalTravel(a,b,q),op=frontalTravel(q,v,a),o=frontalTravel(q,w,a),late=frontalTravel(b,p,v);
  if(a.projectedElbow>24||a.elbow>115||a.metric.z>-.9||a.image.y<-.10||a.image.y>.55||
    q.projectedElbow>42||w.projectedElbow>50||q.image.y<-.10||q.image.y>.65||w.image.y>.65||
    b.projectedElbow>25||b.elbow>117||p.projectedElbow>36||p.elbow<120||p.metric.z>-1.10||
    p.image.y<-.6||p.image.y>.24||p.image.x*d.sign>.28||p.screenSpan/a.screenSpan<.80||p.screenSpan/a.screenSpan>1.20||
    stage.h<.30||Math.hypot(stage.x,stage.y)<.24||stage.x<.06&&stage.y<.22||
    Math.hypot(op.x,op.y)>.12||Math.abs(op.h)>.13||stage.sh>.22||o.sh>.12||
    late.e<10||late.r<.07||late.z<.07||d.e<22||d.r<.12||d.z<.10||d.h<.15||d.sh>.24)return;
  return {rest:a,score:Math.hypot(stage.x,stage.y,d.r,d.z)};
}
/** Strong independent 3-D elbow opening while the other visible arm
 * is physically hanging or beginning to contract. Close framing has
 * genuine low-confidence but still observed forearm pixels; stricter
 * motion agreement replaces use of a global confidence relaxation. */
export function observedCloseOpeningFromHang(frames:readonly Observation[],side:Side){
  if(!measuredCloseSource(frames,.80))return;
  const other=side==='left'?'right':'left',first=frames[0].arms,last=frames[frames.length-1].arms;
  const a=first[side]!,p=last[side]!,q=first[other]!,w=last[other]!,d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
  if(!frames.every(f=>f.arms[side]!.segments!.confidence>=.84&&f.arms[other]!.projectedElbow>=145)||
    a.projectedElbow>35||a.elbow>116||a.metric.z>-.95||a.image.y<.04||a.image.y>.55||
    p.projectedElbow>45||p.elbow<122||p.metric.z>-1.25||p.image.y<-.18||p.image.y>.23||p.image.x*d.sign>.18||
    q.image.y<1.15||w.image.y<1.0||q.projectedElbow<155||q.metric.z<-.65||
    d.sh>.12||o.sh>.10||d.e<19||d.r<.22||d.z<.23||d.h<.16||Math.hypot(d.x,d.y)<.15||
    d.y<.12||d.x<-.09||Math.abs(o.x)>.10||o.e>4||o.r>.10||p.screenSpan/a.screenSpan<.84||p.screenSpan/a.screenSpan>1.15)return;
  return {rest:a,score:Math.hypot(d.x,d.y,d.r,d.z)};
}
/** Reciprocal close punch can be foreshortened while the model's world
 * reach briefly shrinks. Require actual independent inward/forward
 * wrist approach with elbow opening, and the opposite glove's actual
 * measured retreat. Not just two hands moving or a guessed Z value. */
export function observedCloseReciprocalOpening(frames:readonly Observation[],side:Side){
  if(!measuredCloseSource(frames,.91))return;
  const other=side==='left'?'right':'left',first=frames[0].arms,last=frames[frames.length-1].arms;
  const a=first[side]!,p=last[side]!,q=first[other]!,w=last[other]!,d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
  if(a.projectedElbow>36||a.elbow>116||a.metric.z>-.92||a.image.y<-.18||a.image.y>.53||
    p.projectedElbow>65||p.elbow<105||p.metric.z>-.88||p.image.y<-.55||p.image.y>.25||p.image.x*d.sign>.25||
    q.metric.z>-.95||q.projectedElbow>60||w.projectedElbow>62||w.image.y<.10||w.image.y>.60||
    p.screenSpan/a.screenSpan<.82||p.screenSpan/a.screenSpan>1.20||d.sh>.16||o.sh>.18||
    d.h<.16||o.h>-.13||d.h-o.h<.31||Math.hypot(d.x,d.y)<.15||d.x<.09&&d.y<.16||
    (d.e<7&&!(p.projectedElbow-a.projectedElbow>=20&&d.e>=2))||
    (o.y>-.12&&o.x>-.12)||d.r<-.16||d.z<-.20||
    Math.hypot(p.rawWrist!.x-w.rawWrist!.x,p.rawWrist!.y-w.rawWrist!.y)<.27*a.screenSpan)return;
  // A severe apparent depth decrease needs particularly strong image-elbow
  // opening and other-hand contraction; mere waving cannot satisfy it.
  if((d.r<-.04||d.z<-.05)&&(p.projectedElbow-a.projectedElbow<18||d.e<14||o.e>-9))return;
  return {rest:a,score:Math.hypot(d.x,d.y,d.r,d.z)};
}

/** The previously accepted close straight can fold back only a
 * short distance in pixels. Two actual retreat observations with
 * a strongly folding elbow and opposite real glove excursion
 * rearm that same accepted strike, not a held or missing wrist. */
export function observedCloseReciprocalReturn(peak:Arm,frames:readonly Observation[],side:Side){
  if(!measuredCloseSource(frames,.95)||!measuredArmGeometry(peak)||peak.elbow<125||peak.projectedElbow>45)return false;
  const other=side==='left'?'right':'left',a=frames[frames.length-2].arms[side]!,p=frames[frames.length-1].arms[side]!;
  const q=frames[0].arms[other]!,w=frames[frames.length-1].arms[other]!,o=frontalTravel(q,w,frames[0].arms[side]!);
  const retreat=(v:Arm)=>v.elbow<=117&&peak.elbow-v.elbow>=15&&v.projectedElbow<=45&&
    (peak.reach-v.reach>=.075||v.metric.z-peak.metric.z>=.085)&&v.headScreen-peak.headScreen>=.07&&
    v.image.y-peak.image.y>=.10&&Math.hypot(v.image.x-peak.image.x,v.image.y-peak.image.y)>=.13;
  return retreat(a)&&retreat(p)&&p.image.y>=a.image.y-.025&&p.headScreen>=a.headScreen-.035&&
    Math.hypot(o.x,o.y)>=.20&&o.sh<=.16&&w.projectedElbow<=75&&q.projectedElbow<=75;
}
/** Close image-confirmed return when monocular depth stays
 * saturated. Only an actually accepted independent hit may rearm.  */
export function observedCloseImageReturn(peak:Arm,frames:readonly Observation[],side:Side){
  if(!measuredCloseSource(frames,.95)||!measuredArmGeometry(peak)||peak.elbow<105||peak.elbow>128||peak.projectedElbow>40||peak.image.y>.12||peak.metric.z>-.95)return false;
  const other=side==='left'?'right':'left',q=frames[0].arms[other]!,w=frames[frames.length-1].arms[other]!,first=frames[0].arms[side]!,last=frames[frames.length-1].arms[side]!;
  const o=frontalTravel(q,w,first);
  const retreat=(f:Observation)=>{const a=f.arms[side]!,b=f.arms[other]!,d=frontalTravel(peak,a,b);
   return a.elbow<=117&&a.projectedElbow<=55&&a.image.y>=.20&&d.y<=-.40&&d.h<=-.30&&d.sh<=.15&&d.z<=.10&&a.screenSpan/peak.screenSpan>=.83&&a.screenSpan/peak.screenSpan<=1.20;
  };
  return frames.slice(-2).every(retreat)&&o.h>=.16&&Math.hypot(o.x,o.y)>=.22&&o.sh<=.10&&q.projectedElbow<=75&&w.projectedElbow<=75&&
    Math.hypot(last.rawWrist!.x-w.rawWrist!.x,last.rawWrist!.y-w.rawWrist!.y)>=.30*last.screenSpan;
}

/** Transverse return into the close guard: the previous accepted
 * strike has a shallow metric peak, but two actual shoulder-relative
 * wrists clearly retreat down and across the chest as the opposite
 * glove independently approaches. No return from a held/noisy pose. */
export function observedCloseTransverseReturn(peak:Arm,frames:readonly Observation[],side:Side){
 if(!measuredCloseSource(frames,.96)||frames.length!==4||!measuredArmGeometry(peak)||peak.elbow<110||peak.elbow>130||
    peak.projectedElbow>32||peak.image.y>.10||peak.metric.z>-.98)return false;
 const other=side==='left'?'right':'left',first=frames[0].arms,last=frames[3].arms,
   q=first[other]!,w=last[other]!,o=frontalTravel(q,w,first[side]!);
 const retreat=(f:Observation)=>{const a=f.arms[side]!,d=frontalTravel(peak,a,f.arms[other]!);
   return a.elbow<=120&&a.projectedElbow<=48&&a.image.y>=.20&&d.x>=.30&&d.y<=-.30&&d.h<=-.15&&d.sh<=.07&&d.z<=.05;
 };
 return frames.slice(-2).every(retreat)&&o.y>=.25&&o.h>=.20&&o.sh<=.09&&q.projectedElbow<=55&&w.projectedElbow<=55&&
   Math.hypot(last[side]!.rawWrist!.x-w.rawWrist!.x,last[side]!.rawWrist!.y-w.rawWrist!.y)>=.40*last[side]!.screenSpan;
}

/** Casual cross-chest wave at the closer crop, with actual upper
 * body translation, no separate counterpart strike, and a folded
 * forearm that does not independently open. */
export function observedCloseCasualCross(frames:readonly Observation[],side:Side){
  if(!measuredCloseSource(frames,.94))return false;
  const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,q=frames[0].arms[other]!,w=frames[frames.length-1].arms[other]!,d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
  return frames.every(f=>f.arms[other]!.projectedElbow>=160&&f.arms[other]!.image.y>=1.30)&&
    Math.abs(o.x)<=.10&&Math.abs(o.y)<=.10&&o.sh<=.14&&d.sh<=.23&&
    a.image.x*d.sign<=-.44&&p.image.x*d.sign<=-.61&&a.image.y>=.38&&p.image.y>=.06&&p.image.y<=.26&&
    p.elbow<=122&&p.projectedElbow<=65&&a.projectedElbow<=75&&d.e<=16&&d.r<=.11&&d.z<=.23&&
    d.y>=.27&&d.h>=.18&&p.headScreen>=.69;
}
/** A delayed crossed pose is no longer a strike when both measured
 * arms have actually descended into long, non-forward rest. A brief
 * part of the last observation window may still be descending; require
 * the last two to be fully hanging and no new depth/reach pulse. */
export function observedCloseLateCrossRest(rest:Arm,frames:readonly Observation[],side:Side){
  if(!measuredCloseSource(frames,.89)||!measuredArmGeometry(rest))return false;
  const first=frames[0].arms,last=frames[frames.length-1].arms,other=side==='left'?'right':'left';
  const sign=Math.sign(first[side]!.rawShoulder!.x-first[other]!.rawShoulder!.x);
  if(rest.image.x*sign>-.63||rest.image.y>.32||rest.projectedElbow>90)return false;
  return BODY_SIDES.every(s=>{
    const a=first[s]!,p=last[s]!,q=first[s==='left'?'right':'left']!,d=frontalTravel(a,p,q);
    return a.image.y>=1.15&&a.projectedElbow>=155&&frames.slice(-2).every(f=>{const v=f.arms[s]!;return v.image.y>=1.30&&v.projectedElbow>=160&&v.elbow>=130&&v.metric.z>=-.5&&v.headScreen>=1.8;})&&
      d.sh<=.07&&Math.abs(d.x)<=.19&&d.y<=.09&&d.z<=.08&&d.r<=.13;
  });
}
/** Simultaneous cross-arm unfolding down to the sides: one wrist
 * may retain estimated depth while both actual projected wrists
 * clearly retreat away from the head. Reserve this motion rather
 * than scoring the more confident arm. */
export function observedLowCrossedRelease(frames:readonly Observation[]){
  if(!sourceTimedFrontalWindow(frames)||!frames.every(f=>BODY_SIDES.every(s=>{const a=f.arms[s];return measuredArmGeometry(a)&&a.segments!.confidence>=.82&&a.screenSpan>=.065&&a.screenSpan<=.16;})))return false;
  const a=frames[0].arms,p=frames[frames.length-1].arms;
  return BODY_SIDES.every(s=>{const x=a[s]!,y=p[s]!,q=a[s==='left'?'right':'left']!,d=frontalTravel(x,y,q);
    return x.image.x*d.sign<=-.62&&x.projectedElbow<=90&&x.headScreen<=1.09&&
      d.sh<=.13&&d.y<=-.36&&d.h<=-.32&&d.x<=-.24&&y.image.y>=.50&&y.projectedElbow>=85&&d.e>=12;
  });
}

/** A two-hand overhead sport motion: the actual wrists travel
 * upwards together, very close to one another, one visibly across
 * its shoulder and near the head. Estimated depth growth alone
 * cannot make that motion a forward hit. */
export function observedOverheadBallRaise(frames:readonly Observation[]){
  if(!sourceTimedFrontalWindow(frames)||!frames.every(f=>BODY_SIDES.every(s=>{const a=f.arms[s];return measuredArmGeometry(a)&&a.segments!.confidence>=.94&&a.screenSpan>=.065&&a.screenSpan<=.30;})))return false;
  const a=frames[0].arms,p=frames[frames.length-1].arms;
  const l=frontalTravel(a.left!,p.left!,a.right!),r=frontalTravel(a.right!,p.right!,a.left!);
  const gap=Math.hypot(p.left!.rawWrist!.x-p.right!.rawWrist!.x,p.left!.rawWrist!.y-p.right!.rawWrist!.y)/p.left!.screenSpan;
  if(gap>.66||Math.min(p.left!.headScreen,p.right!.headScreen)>.56||Math.max(p.left!.image.y,p.right!.image.y)>-.35||
    Math.min(p.left!.image.y,p.right!.image.y)>-.62||Math.min(l.y,r.y)<.17||Math.abs(l.y-r.y)>.45||
    Math.max(l.sh,r.sh)>.20||Math.min(l.e,r.e)<2)return false;
  return p.left!.image.x*l.sign<=-.59||p.right!.image.x*r.sign<=-.59;
}
/** Clapping or low cover closes both wrists together while depth
 * retreats and the hands remain below shoulder height. A one-hand
 * forward strike cannot satisfy both actual approaching trajectories. */
export function observedLowClapCover(frames:readonly Observation[]){
  if(!sourceTimedFrontalWindow(frames)||!frames.every(f=>BODY_SIDES.every(s=>{const a=f.arms[s];return measuredArmGeometry(a)&&a.segments!.confidence>=.93&&a.screenSpan>=.065&&a.screenSpan<=.17;})))return false;
  const a=frames[0].arms,p=frames[frames.length-1].arms,l=frontalTravel(a.left!,p.left!,a.right!),r=frontalTravel(a.right!,p.right!,a.left!);
  return BODY_SIDES.every(s=>p[s]!.image.y>=.45&&p[s]!.image.y<=.95&&p[s]!.elbow<=117&&p[s]!.projectedElbow<=90&&p[s]!.headScreen>=1.15)&&
    l.x>=.27&&r.x>=.27&&Math.abs(l.x-r.x)<=.25&&l.y<=.08&&r.y<=.08&&l.z<=-.08&&r.z<=-.06&&
    l.sh<=.07&&r.sh<=.07&&Math.hypot(p.left!.rawWrist!.x-p.right!.rawWrist!.x,p.left!.rawWrist!.y-p.right!.rawWrist!.y)<=.30*p.left!.screenSpan;
}

/** One real camera delivery can be absent. Retain only actual observed
 * timestamps and require exactly one 2x source gap; no interpolation,
 * extrapolation or bridge over an invalid/duplicate observation. */
export function oneMissedSparseSourceWindow(frames:readonly Observation[]){
 if(frames.length!==3&&frames.length!==4)return false;
 if(frames.some(f=>f.sourceInvalid||f.sourceAt===undefined||!Number.isFinite(f.sourceAt)))return false;
 const wall=frames.slice(1).map((f,i)=>f.at-frames[i].at),src=frames.slice(1).map((f,i)=>f.sourceAt!-frames[i].sourceAt!);
 return src.filter(t=>t>=120&&t<=144).length===1&&src.every(t=>t>=60&&t<=72||t>=120&&t<=144)&&
  wall.every((t,i)=>t>=12&&t<=(src[i]>=120?170:125))&&Math.abs(wall.reduce((a,b)=>a+b,0)-src.reduce((a,b)=>a+b,0))<=60;
}
function measuredCloseGeometryOnly(frames:readonly Observation[],confidence:number){
 return frames.every(f=>BODY_SIDES.every(s=>{const a=f.arms[s];return measuredArmGeometry(a)&&a.segments!.confidence>=confidence&&Number.isFinite(a.headScreen)&&a.screenSpan>=.17&&a.screenSpan<=.31;}));
}
/** A near camera fist approaches the face line while its actual elbow
 * opens; a stationary opposite glove may share model depth changes.
 * Require a large measured independent wrist excursion, also when a
 * single source delivery was absent. */
/** Very close, 15FPS camera view after one hand was genuinely lost and
 * reacquired. The actual near-face folded glove opens outward through
 * the shoulder line, rising with a measurable elbow and depth opening;
 * the other separately observed compact glove remains in its own guard.
 * This proof is used only for the tracking-return reservation, never as
 * an ordinary broad sensitivity change or a release from accepted use. */
/** A very near-camera short observed opening pulse before the normal
 * per-arm warm-up completes. The middle observation supplies an actual
 * large opening; the third only confirms a still-observed open arm,
 * not a fabricated additional movement. Other glove stays compact in
 * projection even if both monocular depth estimates change. No unseen wrist or accepted-use reservation qualifies. A tracking-return
 * reservation may be removed only after the actual proved hit is accepted. */
export function observedCloseShortVisiblePulse(frames:readonly Observation[],side:Side){
 if(frames.length!==3||frames.some(f=>f.sourceInvalid||f.sourceAt===undefined||!Number.isFinite(f.sourceAt)||!Number.isFinite(f.at)))return;
 const dt=frames.slice(1).map((f,i)=>f.sourceAt!-frames[i].sourceAt!),wall=frames.slice(1).map((f,i)=>f.at-frames[i].at);
 if(dt.some(t=>t<28||t>40)||wall.some(t=>t<14||t>55)||Math.abs(wall[0]+wall[1]-dt[0]-dt[1])>24)return;
 if(!frames.every(f=>BODY_SIDES.every(s=>{const a=f.arms[s];return measuredArmGeometry(a)&&a.segments!.confidence>=.73&&Number.isFinite(a.headScreen)&&a.screenSpan>=.57&&a.screenSpan<=.70;})))return;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,b=frames[1].arms[side]!,p=frames[2].arms[side]!,q=frames[0].arms[other]!,v=frames[1].arms[other]!,w=frames[2].arms[other]!,d=frontalTravel(a,b,q),end=frontalTravel(a,p,q),o=frontalTravel(q,v,a),oe=frontalTravel(q,w,a),sign=side==='left'?1:-1;
 if(!d.sign||a.elbow<62||a.elbow>77||a.projectedElbow>16||a.reach<.67||a.reach>.80||a.headScreen<.52||a.headScreen>.67||
    a.image.y<-.055||a.image.y>.04||a.image.x*d.sign>-.14||a.image.x*d.sign<-.27||
    a.metric.x*sign>-.13||a.metric.x*sign<-.29||a.metric.z>-.66||a.metric.z<-.80||
    b.elbow<90||b.elbow>120||b.projectedElbow<36||b.projectedElbow>88||b.reach<.84||b.reach>1.10||
    b.image.y<.34||b.image.y>.69||b.metric.y<.30||b.metric.y>.68||b.headScreen<.96||b.headScreen>1.35||
    b.metric.z>-.74||b.metric.z<-.90||d.e<21||d.r<.095||d.z<.045||
    d.x>-.045||d.x<-.25||d.y>-.32||d.y<-.73||d.sh>.13||
    p.elbow<80||p.elbow>105||p.projectedElbow<30||p.projectedElbow>60||p.reach<.72||p.reach>1.00||
    p.headScreen<.78||p.image.y<.21||p.image.y>.47||p.metric.z>-.65||p.metric.z<-.87||
    end.y>-.19||end.y<-.49||end.sh>.14||
    q.projectedElbow>17||v.projectedElbow>23||w.projectedElbow>18||
    q.image.y<.22||q.image.y>.39||v.image.y<.24||v.image.y>.45||w.image.y<.15||w.image.y>.36||
    q.headScreen<.90||v.headScreen<.82||w.headScreen<.75||
    Math.abs(o.x)>.13||Math.abs(o.y)>.14||Math.abs(oe.x)>.17||Math.abs(oe.y)>.19||o.sh>.12||oe.sh>.13||
    b.screenSpan/a.screenSpan<.90||b.screenSpan/a.screenSpan>1.06||p.screenSpan/a.screenSpan<.88||p.screenSpan/a.screenSpan>1.08||
    Math.abs(b.segments!.upper-a.segments!.upper)>.15||Math.abs(b.segments!.fore-a.segments!.fore)>.19||
    Math.abs(p.segments!.upper-a.segments!.upper)>.13||Math.abs(p.segments!.fore-a.segments!.fore)>.19)return;
 return {rest:a,peak:b,score:Math.hypot(d.x,d.y,d.r,d.z)};
}
export function observedCloseReacquiredOutwardPunch(frames:readonly Observation[],side:Side){
 if(frames.length!==3||frames.some(f=>f.sourceAt===undefined)||!sourceTimedFrontalWindow(frames)||
    !frames.every(f=>BODY_SIDES.every(s=>{
      const a=f.arms[s];return measuredArmGeometry(a)&&a.segments!.confidence>=.84&&Number.isFinite(a.headScreen)&&a.screenSpan>=.42&&a.screenSpan<=.55;
    })))return;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,b=frames[1].arms[side]!,p=frames[2].arms[side]!,q=frames[0].arms[other]!,v=frames[1].arms[other]!,w=frames[2].arms[other]!;
 const d=frontalTravel(a,p,q),stage=frontalTravel(a,b,q),late=frontalTravel(b,p,v),o=frontalTravel(q,w,a),sgn=side==='left'?1:-1;
 if(!d.sign||a.elbow>85||b.elbow>88||a.projectedElbow>13||b.projectedElbow>19||
    a.headScreen>.60||b.headScreen>.74||a.image.y>-.18||a.image.y<-.36||b.image.y>-.29||b.image.y<-.48||
    a.image.x*d.sign>-.12||a.metric.x*sgn>-.08||p.image.x*d.sign<.12||p.metric.x*sgn<.055||
    p.elbow<88||p.elbow>116||p.projectedElbow<26||p.projectedElbow>58||p.projectedElbow-a.projectedElbow<20||
    p.image.y>-.31||p.image.y<-.55||p.headScreen<.74||p.headScreen-a.headScreen<.25||
    p.metric.z>-.86||p.reach<.90||d.e<9||late.e<9||late.r<.065||late.z<.065||
    (d.e<12||p.elbow<89)&&(late.r<.10||late.z<.10||p.segments!.confidence<.90)||
    d.x>-.31||stage.x>-.085||late.x>-.16||d.y<.075||d.sh>.18||
    q.projectedElbow>18||v.projectedElbow>18||w.projectedElbow>18||q.image.y<.17||w.image.y<.17||w.image.y>.42||
    q.headScreen<.80||w.headScreen<.84||Math.abs(o.h)>.22||Math.abs(o.x)>.15||Math.abs(o.y)>.15||o.sh>.14||
    p.screenSpan/a.screenSpan<.88||p.screenSpan/a.screenSpan>1.08||
    Math.hypot(p.rawWrist!.x-w.rawWrist!.x,p.rawWrist!.y-w.rawWrist!.y)<.87*a.screenSpan||
    Math.abs(p.segments!.fore-a.segments!.fore)>.22||Math.abs(p.segments!.upper-a.segments!.upper)>.15)return;
 return {rest:a,score:Math.hypot(d.x,d.y,Math.max(0,late.r),Math.max(0,late.z))};
}
export function observedCloseImageDominantStraight(frames:readonly Observation[],side:Side){
 if(!(sourceTimedFrontalWindow(frames)||oneMissedSparseSourceWindow(frames))||!measuredCloseGeometryOnly(frames,.95))return;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,q=frames[0].arms[other]!,w=frames[frames.length-1].arms[other]!,d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
 if(a.projectedElbow>24||a.elbow>110||a.metric.z>-.90||a.image.y<-.04||a.image.y>.45||a.headScreen<.75||
    p.projectedElbow>35||p.elbow<118||p.metric.z>-.98||p.image.y<-.36||p.image.y>.05||p.image.x*d.sign>.22||
    p.headScreen>.52||d.h<.42||d.e<20||d.x<.24||d.y<.12||d.r<.045||d.z<.02||d.sh>.18||
    q.projectedElbow>55||w.projectedElbow>55||q.image.y<.02||w.image.y<.02||w.image.y>.60||
    Math.hypot(o.x,o.y)>.12||Math.abs(o.h)>.14||o.sh>.10||d.h-o.h<.30||p.screenSpan/a.screenSpan<.85||
    p.screenSpan/a.screenSpan>1.15||Math.hypot(p.rawWrist!.x-w.rawWrist!.x,p.rawWrist!.y-w.rawWrist!.y)<.46*a.screenSpan)return;
 return {rest:a,score:Math.hypot(d.x,d.y,d.r,d.z)};
}
/** Experimental narrow preparation state: a close folded reciprocal
 * wrist is moving toward the line but not yet near the face or open.
 * Keep pending evidence without awarding an early hit; a subsequent
 * observed opening is still required. */
export function observedCloseEarlyFoldReserve(rest:Arm,now:Arm){
 return measuredArmGeometry(rest)&&measuredArmGeometry(now)&&rest.segments!.confidence>=.92&&now.segments!.confidence>=.93&&
   rest.projectedElbow<=18&&rest.elbow<=110&&rest.headScreen>=1.03&&rest.image.y>=.20&&
   now.projectedElbow<=12&&now.elbow<112&&now.headScreen>=.85&&now.image.y>=-.02&&now.image.y<=.20&&
   now.metric.z<=-.95&&now.screenSpan>=.17&&now.screenSpan<=.31;
}

/** Experimental source-gap reciprocal opening: the actual 2x source
 * interval can hide the initial fold. Require measured approach and
 * independent return, then actual elbow opening on the final observed
 * interval. No filled-in samples and no use of a stale arm. */
export function observedCloseGapReciprocal(frames:readonly Observation[],side:Side){
 if(frames.length!==3||!oneMissedSparseSourceWindow(frames)||!measuredCloseGeometryOnly(frames,.88))return;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,b=frames[1].arms[side]!,p=frames[2].arms[side]!,q=frames[0].arms[other]!,v=frames[1].arms[other]!,w=frames[2].arms[other]!;
 const d=frontalTravel(a,p,q),stage=frontalTravel(a,b,q),last=frontalTravel(b,p,v),o=frontalTravel(q,w,a);
 if(frames[1].sourceAt!-frames[0].sourceAt!<120||
    a.elbow<115||a.elbow>132||a.projectedElbow>35||a.metric.z>-.98||a.image.y<.24||a.image.y>.60||
    b.projectedElbow>14||b.elbow>120||p.elbow<122||p.projectedElbow<15||p.projectedElbow>40||p.metric.z>-1.10||
    p.image.y<-.15||p.image.y>.20||p.image.x*d.sign>.20||d.h<.44||d.y<.32||d.x<.14||
    d.sh>.13||stage.h<.32||stage.y<.28||last.e<7||p.projectedElbow-b.projectedElbow<12||
    q.projectedElbow>30||w.projectedElbow>40||o.h>-.28||o.e>-22||o.y>-.15||o.sh>.08||
    d.r<-.20||d.z<-.17||Math.hypot(p.rawWrist!.x-w.rawWrist!.x,p.rawWrist!.y-w.rawWrist!.y)<.55*a.screenSpan)return;
 return {rest:b,score:Math.hypot(d.x,d.y,Math.max(0,last.r),Math.max(0,last.z))};
}

/** The same-camera world elbow can appear almost static when a real
 * glove crosses the image line. An accepted opposite straight is a
 * necessary (not sufficient) observation: that glove must visibly
 * retreat while the active glove closes toward the head line and its
 * projected elbow actually opens. This is a short reciprocal pulse,
 * never a prediction based on an alternating rhythm alone. */
export function observedCloseProjectedReciprocal(frames:readonly Observation[],side:Side,acceptedOtherSourceAt:number|undefined){
 if(frames.length!==4||acceptedOtherSourceAt===undefined||!Number.isFinite(acceptedOtherSourceAt)||
    frames.some(f=>f.sourceAt===undefined)||!measuredCloseGeometryOnly(frames,.975))return;
 const gap=oneMissedSparseSourceWindow(frames);
 if(!gap&&!sourceTimedFrontalWindow(frames))return;
 const t=frames[3].sourceAt!-acceptedOtherSourceAt;
 if(t<180||t>650||frames[0].sourceAt!<=acceptedOtherSourceAt)return;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[3].arms[side]!,q=frames[0].arms[other]!,w=frames[3].arms[other]!,d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
 if(a.elbow>115||a.projectedElbow>25||a.metric.z>-.95||a.headScreen<.75||a.image.y<.10||a.image.y>.36||
    p.elbow<102||p.elbow>126||p.metric.z>-.95||p.image.y<-.22||p.image.y>.16||p.image.x*d.sign>-.24||p.headScreen>.65||
    q.headScreen>.61||q.image.y>.08||q.projectedElbow>40||w.projectedElbow>40||w.image.y<.23||w.image.y>.64||
    d.x<.13||d.h<.15||d.y<0||Math.hypot(d.x,d.y)<.22||d.e< -2||d.r<-.065||d.z<-.115||d.sh>.12||
    o.y>-.29||o.h>-.39||o.e> -8||o.sh>.16||p.screenSpan/a.screenSpan<.85||p.screenSpan/a.screenSpan>1.17||
    Math.hypot(p.rawWrist!.x-w.rawWrist!.x,p.rawWrist!.y-w.rawWrist!.y)<.40*a.screenSpan)return;
 const opening=p.projectedElbow-a.projectedElbow;
 if(gap?!(p.projectedElbow>=23&&opening>=10&&d.y>=.35&&d.h>=.49&&o.h<=-.62):!(p.projectedElbow>=32&&opening>=16))return;
 return {rest:a,score:Math.hypot(d.x,d.y,Math.max(0,d.r),Math.max(0,d.z))};
}

/** Another reciprocal path opens out of the near-face folded line.
 * The actual active projected elbow opens while the other accepted
 * glove visibly lowers and its measured reach retracts. A static
 * head-side wrist or torso rotation is insufficient. */
export function observedCloseProjectedOutwardReciprocal(frames:readonly Observation[],side:Side,acceptedOtherSourceAt:number|undefined){
 if(frames.length!==4||acceptedOtherSourceAt===undefined||!Number.isFinite(acceptedOtherSourceAt)||
    frames.some(f=>f.sourceAt===undefined)||!measuredCloseSource(frames,.97))return;
 const t=frames[3].sourceAt!-acceptedOtherSourceAt;
 if(t<250||t>590||frames[0].sourceAt!<=acceptedOtherSourceAt)return;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[3].arms[side]!,q=frames[0].arms[other]!,w=frames[3].arms[other]!,d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
 if(a.elbow>112||a.projectedElbow>15||a.image.y>-.05||a.image.y<-.25||a.image.x*d.sign>-.20||a.headScreen>.62||a.metric.z>-.96||
    p.elbow<113||p.projectedElbow<40||p.projectedElbow>60||p.image.y>-.26||p.image.y<-.50||p.image.x*d.sign>.12||p.headScreen>.58||p.metric.z>-1.04||
    p.projectedElbow-a.projectedElbow<34||d.x>-.22||d.y<.19||d.e<12||d.h<-.04||d.r<-.06||d.z<-.06||d.sh>.10||
    q.elbow<125||q.projectedElbow>30||w.elbow>116||w.projectedElbow>25||w.image.y<.09||
    o.e> -20||o.r>-.13||o.z>-.12||o.y>-.10||o.sh>.07||
    Math.hypot(p.rawWrist!.x-w.rawWrist!.x,p.rawWrist!.y-w.rawWrist!.y)<.90*a.screenSpan)return;
 return {rest:a,score:Math.hypot(d.x,d.y,Math.max(0,d.r),Math.max(0,d.z))};
}

/** Preserve a separately proved straight when the other actual arm is
 * lifted from a long hanging position, but still remains far below the
 * shoulder and very straight in the image. The normal simultaneous
 * guard veto stays in force for both compact or raised arms. */
export function observedCloseSeparatedGuardLift(frames:readonly Observation[],side:Side){
 if(!measuredCloseSource(frames,.91)||!frames.every(f=>f.sourceAt!==undefined)||!observedFrontalOpeningWithGuardLift(frames,side))return false;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,q=frames[0].arms[other]!,w=frames[frames.length-1].arms[other]!,d=frontalTravel(a,p,q);
 return frames.every(f=>f.arms[other]!.projectedElbow>=160&&f.arms[other]!.image.y>=1.0)&&
   a.elbow<=115&&a.image.y>=.16&&p.elbow>=135&&p.reach>=1.40&&p.metric.z<=-1.35&&p.headScreen<=.75&&Math.abs(p.image.y)<=.15&&
   d.e>=22&&d.r>=.15&&d.z>=.20&&d.h>=.26&&d.y>=.21&&
   w.headScreen>=1.65&&Math.hypot(p.rawWrist!.x-w.rawWrist!.x,p.rawWrist!.y-w.rawWrist!.y)>=.75*a.screenSpan;
}

/** Extreme projected foreshortening can leave a small but measured
 * active wrist movement. Require large metric elbow/reach opening plus
 * independent actual opposite glove retreat, not a global sensitivity
 * reduction or simultaneous two-hand reach. */
export function observedCloseForeshortenedReciprocal(frames:readonly Observation[],side:Side){
 if(!measuredCloseSource(frames,.95))return;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,q=frames[0].arms[other]!,w=frames[frames.length-1].arms[other]!,d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
 if(a.projectedElbow>16||a.elbow>118||a.metric.z>-.98||Math.abs(a.image.y)>.14||
    p.projectedElbow>20||p.elbow<130||p.metric.z>-1.27||Math.abs(p.image.y)>.18||p.image.x*d.sign>.20||
    d.e<17||d.r<.15||d.z<.12||d.h<.10||d.x<.04||d.y<.035||d.sh>.06||
    q.projectedElbow>55||w.projectedElbow>55||o.h>-.20||o.y>-.22||o.e>-6||o.r>.07||o.sh>.06||
    Math.hypot(p.rawWrist!.x-w.rawWrist!.x,p.rawWrist!.y-w.rawWrist!.y)<.45*a.screenSpan)return;
 return {rest:a,score:Math.hypot(d.x,d.y,d.r,d.z)};
}
/** First close straight while the other long arm starts lifting from
 * hanging. Active elbow opens; other reach contracts and remains
 * visibly far below chest, independently validating the pulse. */
export function observedCloseOpeningBeforeGuardLift(frames:readonly Observation[],side:Side){
 if(!measuredCloseSource(frames,.84))return;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,q=frames[0].arms[other]!,w=frames[frames.length-1].arms[other]!,d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
 if(!frames.every(f=>f.arms[side]!.segments!.confidence>=.89&&f.arms[other]!.projectedElbow>=145)||
    a.elbow>112||a.projectedElbow>25||a.metric.z>-.95||a.image.y<.04||a.image.y>.42||
    p.elbow<120||p.projectedElbow>28||p.metric.z>-1.12||p.image.y<-.42||p.image.y>.0||p.image.x*d.sign>.15||
    d.e<19||d.r<.08||d.z<.13||d.y<.30||d.h<.30||d.sh>.10||
    q.image.y<1.25||w.image.y<1.15||q.projectedElbow<160||o.r>-.12||o.h>.23||d.h-o.h<.13||o.sh>.07||
    Math.hypot(p.rawWrist!.x-w.rawWrist!.x,p.rawWrist!.y-w.rawWrist!.y)<1.25*a.screenSpan)return;
 return {rest:a,score:Math.hypot(d.x,d.y,d.r,d.z)};
}
/** In a close front exchange a glove can approach alongside the face
 * and then extend out of that projected line. The visible wrist rise
 * is preparation, followed by independent elbow/reach/depth opening
 * and an observed folded opposite arm retreat. */
export function observedCloseOutwardLineOpening(frames:readonly Observation[],side:Side){
 if(!measuredCloseSource(frames,.96)||frames.length!==4)return;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,b=frames[2].arms[side]!,p=frames[3].arms[side]!,q=frames[0].arms[other]!,v=frames[2].arms[other]!,w=frames[3].arms[other]!;
 const d=frontalTravel(a,p,q),stage=frontalTravel(a,b,q),late=frontalTravel(b,p,v),o=frontalTravel(q,w,a);
 if(a.projectedElbow>35||a.elbow>116||a.metric.z>-.95||a.image.y<-.42||a.image.y>.20||
    p.projectedElbow>45||p.elbow<117||p.metric.z>-1.24||p.image.y<-.42||p.image.y>.15||p.image.x*d.sign>.25||
    d.x>-.26||d.e<14||d.r<.11||d.z<.12||d.sh>.10||
    q.projectedElbow>45||w.projectedElbow>45||o.sh>.10||o.e>-5||o.h>-.06||o.y>-.08||
    !(stage.y>=.21&&stage.h>=.12&&late.e>=12&&late.r>=.08&&late.z>=.08||d.e>=24&&d.r>=.12&&d.z>=.14&&d.x<=-.35)||
    Math.hypot(p.rawWrist!.x-w.rawWrist!.x,p.rawWrist!.y-w.rawWrist!.y)<.72*a.screenSpan)return;
 return {rest:a,score:Math.hypot(d.x,d.y,d.r,d.z)};
}

/** A long arm travels down and across from high overhead while a
 * different visible arm remains hanging. The physical path is an inert
 * gesture arc, not an independent rising attack. */
export function observedCloseHighArcReturn(frames:readonly Observation[],side:Side){
 if(!measuredCloseSource(frames,.88))return false;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,q=frames[0].arms[other]!,w=frames[frames.length-1].arms[other]!,d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
 return frames.every(f=>f.arms[side]!.segments!.confidence>=.96&&f.arms[other]!.image.y>=1.45&&f.arms[other]!.projectedElbow>=160)&&
  a.image.y<=-1.35&&p.image.y<=-1.15&&a.elbow>=145&&p.elbow>=130&&a.projectedElbow>=145&&p.projectedElbow>=140&&
  p.image.x*d.sign<=-.75&&d.x>=.38&&d.y<=-.30&&d.e<=-9&&d.r<=.05&&d.z<=.21&&d.sh<=.06&&
  Math.abs(o.x)<=.05&&Math.abs(o.y)<=.06&&o.sh<=.05&&p.metric.z>=-1.02;
}

/** At distance a casual arm wave finishes down and out from the
 * torso. Its projected forearm opens as the hand retreats from the
 * head, not as a separately observed forward strike. */
export function observedDistantWaveLowering(frames:readonly Observation[],side:Side){
 if(!measuredBilateralSource(frames,.85,.065,.15))return false;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,q=frames[0].arms[other]!,w=frames[frames.length-1].arms[other]!,d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
 return frames.every(f=>f.arms[other]!.projectedElbow>=150&&f.arms[other]!.image.y>=2.5)&&
  a.image.x*d.sign>=.55&&a.projectedElbow<=70&&a.image.y<=.12&&p.image.x*d.sign>=1.25&&p.projectedElbow>=90&&
  p.image.y>=.20&&d.x<=-.55&&d.y<=-.25&&d.h<=-.55&&d.z<=.075&&d.sh<=.07&&
  Math.abs(o.x)<=.14&&Math.abs(o.y)<=.07&&o.sh<=.17;
}
/** Both long arms actually hang while the subject turns/walks away.
 * Shrinking shoulder scale exaggerates metric motion, but both wrists
 * are moving away from head with no depth advance or opening pulse. */
export function observedDistantHangingTurn(frames:readonly Observation[]){
 if(!measuredBilateralSource(frames,.92,.065,.15))return false;
 const a=frames[0].arms,p=frames[frames.length-1].arms;
 return BODY_SIDES.every(s=>{const q=a[s]!,w=p[s]!,r=a[s==='left'?'right':'left']!,d=frontalTravel(q,w,r);
  return frames.every(f=>f.arms[s]!.elbow>=130&&f.arms[s]!.projectedElbow>=155&&f.arms[s]!.image.y>=1.65&&f.arms[s]!.metric.z>=-.30&&f.arms[s]!.headScreen>=2.3)&&
   d.h<=-.25&&d.y<=.08&&d.z<=.02&&d.e<=8&&d.r<=.08&&d.sh<=.21&&w.screenSpan/q.screenSpan<=.94;
 });
}

/** A high catch/reach starts with a visibly long hanging arm and
 * folds through a large vertical excursion rather than opening forward.
 * The opposite actual arm remains hanging. Keep a fast hook or
 * uppercut from a compact guard unaffected. */
export function observedDistantHighReachFold(frames:readonly Observation[],side:Side){
 if(!measuredBilateralSource(frames,.94,.065,.15)||frames.length!==4)return false;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[3].arms[side]!,q=frames[0].arms[other]!,w=frames[3].arms[other]!,d=frontalTravel(a,p,q),o=frontalTravel(q,w,a);
 return frames.every(f=>f.arms[other]!.projectedElbow>=160&&f.arms[other]!.image.y>=1.5)&&
  a.elbow>=125&&a.projectedElbow>=140&&a.image.y>=1.0&&p.projectedElbow<=75&&p.elbow<=120&&
  p.image.y<=-.18&&p.image.x*d.sign>=.35&&d.y>=1.15&&d.h>=.90&&Math.abs(d.x)<=.22&&
  d.e<=-12&&d.r<=.08&&d.sh<=.18&&Math.abs(o.x)<=.07&&Math.abs(o.y)<=.08&&o.sh<=.07;
}

/** The other long arm genuinely stays at the side during a TV-like
 * reach/wave. Require independent bilateral geometry; an arm lost or
 * substituted by a tracker cannot be used as negative evidence. */
function quietHangingCounterpart(frames:readonly Observation[],side:Side,minY:number,minHead:number){
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,q=frames[0].arms[other]!,w=frames[frames.length-1].arms[other]!,o=frontalTravel(q,w,a);
 return frames.every(f=>{const b=f.arms[other]!;return b.image.y>=minY&&b.headScreen>=minHead&&b.projectedElbow>=160&&b.elbow>=130&&b.metric.z>=-.43;})&&
  Math.abs(o.x)<=.09&&Math.abs(o.y)<=.075&&Math.abs(o.h)<=.13&&o.sh<=.09;
}
export function observedDistantOutwardFaceArc(frames:readonly Observation[],side:Side){
 if(!measuredBilateralSource(frames,.95,.065,.15)||!quietHangingCounterpart(frames,side,1.7,2.6))return false;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,d=frontalTravel(a,p,frames[0].arms[other]!);
 return a.image.y<=-.35&&a.headScreen<=.6&&a.projectedElbow<=35&&p.image.y<=-.8&&p.headScreen>=1.0&&p.projectedElbow>=90&&
  p.image.x*d.sign>=.60&&d.x<=-.68&&d.y>=.43&&d.h<=-.55&&d.z<=.10&&d.sh<=.09;
}
export function observedDistantHangingFoldRaise(frames:readonly Observation[],side:Side){
 if(!measuredBilateralSource(frames,.96,.065,.15)||!quietHangingCounterpart(frames,side,1.7,2.6))return false;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,d=frontalTravel(a,p,frames[0].arms[other]!);
 return a.image.y>=1.20&&a.projectedElbow>=125&&p.projectedElbow<=60&&p.image.y>=.18&&p.image.y<=.45&&p.headScreen>=1.1&&
  d.y>=.85&&d.h>=.70&&Math.abs(d.x)<=.25&&d.e<=10&&d.r<=.08&&d.sh<=.065;
}
export function observedUnilateralVerticalGesture(frames:readonly Observation[],side:Side){
 if(!measuredBilateralSource(frames,.959,.065,.31)||!quietHangingCounterpart(frames,side,1.45,2.0))return false;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,d=frontalTravel(a,p,frames[0].arms[other]!);
 return a.elbow<=112&&a.projectedElbow<=26&&a.image.y>=-.20&&a.image.y<=.28&&p.image.y<=-.27&&p.image.y>=-.60&&
  p.projectedElbow<=45&&p.elbow<=123&&Math.abs(a.image.x)<=.29&&Math.abs(p.image.x)<=.29&&d.y>=.27&&
  Math.abs(d.x)<=.085&&d.h>=.09&&d.e<=15&&d.r<=.081&&d.z<=.12&&d.sh<=.10;
}
/** A slower near-face vertical gesture can have a small metric
 * opening without ever establishing a forward pulse. Confirm the
 * final two increments plateau in reach/depth, the other long arm
 * stays physically still, and the active wrist travels almost
 * purely vertically. This does not veto a measured new punch. */
export function observedVerticalFoldPlateau(frames:readonly Observation[],side:Side){
 if(frames.length!==4||!measuredBilateralSource(frames,.985,.20,.28)||frames.some(f=>f.sourceAt===undefined)||!quietHangingCounterpart(frames,side,1.50,2.18))return false;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,b=frames[1].arms[side]!,p=frames[3].arms[side]!,q=frames[0].arms[other]!,v=frames[1].arms[other]!,d=frontalTravel(a,p,q),late=frontalTravel(b,p,v);
 return a.elbow<=110&&a.projectedElbow<=24&&a.image.y>=-.20&&a.image.y<=-.08&&p.elbow<=123&&p.projectedElbow>=31&&p.projectedElbow<=43&&p.image.y>=-.50&&p.image.y<=-.34&&
  Math.abs(a.image.x)<=.24&&Math.abs(p.image.x)<=.24&&Math.abs(d.x)<=.045&&d.y>=.22&&d.h>=.085&&d.r<=.08&&d.z<=.09&&d.e<=16&&d.sh<=.075&&
  late.r<=.032&&late.z<=.032&&Math.abs(late.x)<=.035&&late.y>=.13&&p.screenSpan/a.screenSpan>=.90&&p.screenSpan/a.screenSpan<=.98&&
  frames.slice(1).every((f,i)=>f.arms[side]!.image.y<=frames[i].arms[side]!.image.y+.005);
}
export function observedStationaryOppositeChestCross(frames:readonly Observation[],side:Side){
 if(!measuredBilateralSource(frames,.95,.065,.31)||!quietHangingCounterpart(frames,side,1.48,2.2))return false;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,d=frontalTravel(a,p,frames[0].arms[other]!);
 return a.image.x*d.sign<=-.37&&a.image.y>=.32&&p.image.x*d.sign<=-.58&&p.image.y>=.25&&p.headScreen>=.88&&p.elbow<=125&&
  p.projectedElbow<=65&&a.projectedElbow<=60&&d.x>=.17&&d.y>=.055&&d.h>=.05&&d.e<=18&&d.r<=.18&&d.z<=.17&&d.sh<=.07;
}
export function observedCloseFoldedFaceSwipe(frames:readonly Observation[],side:Side){
 if(!measuredCloseSource(frames,.97)||!quietHangingCounterpart(frames,side,1.48,2.2))return false;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,d=frontalTravel(a,p,frames[0].arms[other]!);
 return a.image.x*d.sign>=.35&&p.image.x*d.sign<=-.34&&Math.abs(a.image.y)<=.16&&Math.abs(p.image.y)<=.15&&
  a.projectedElbow<=40&&p.projectedElbow<=40&&a.elbow<=105&&p.elbow<=116&&p.headScreen<=.76&&p.reach<=1.33&&
  d.x>=.68&&Math.abs(d.y)<=.12&&d.h>=.32&&d.e<=15&&d.r<=.15&&d.z<=.19&&d.sh<=.075;
}

/** An early chest-level gesture can receive a spurious world depth
 * pulse before the hand reaches the chest. Preserve the actual projected
 * fold and opposite hanging posture; no frontal opening is present. */
export function observedDistantLowChestPreparation(frames:readonly Observation[],side:Side){
 if(!measuredBilateralSource(frames,.95,.065,.15)||!quietHangingCounterpart(frames,side,1.75,2.6))return false;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,d=frontalTravel(a,p,frames[0].arms[other]!);
 return a.image.x*d.sign<=-.25&&a.image.y>=.72&&a.headScreen>=1.60&&p.image.x*d.sign<=-.49&&p.image.y>=.42&&p.image.y<=.70&&p.headScreen>=1.19&&p.elbow<=114&&
  a.projectedElbow<=65&&p.projectedElbow<=60&&p.projectedElbow<=a.projectedElbow+3&&d.x>=.17&&d.y>=.29&&d.h>=.32&&d.e<=18&&d.r<=.16&&d.sh<=.055;
}
/** The hand is ending a wave and settling below the hip line while
 * the visible wrist moves away from the head and estimated depth
 * retreats. An apparent lateral cue in this long low return is not a hook. */
export function observedDistantSettlingWave(frames:readonly Observation[],side:Side){
 if(!measuredBilateralSource(frames,.96,.065,.15)||!quietHangingCounterpart(frames,side,1.8,2.7))return false;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,d=frontalTravel(a,p,frames[0].arms[other]!);
 return a.image.y>=1.40&&a.projectedElbow>=140&&a.headScreen>=2.65&&a.metric.z>=-.30&&p.image.y>=1.70&&p.projectedElbow>=165&&p.headScreen>=2.75&&p.metric.z>=-.21&&
  p.elbow>=135&&d.y<=-.24&&d.h<=-.055&&d.z<=-.07&&d.r<=.075&&d.x>=.22&&d.sh<=.07;
}
/** High, wide open-hand outward/downward gesture with the second
 * arm still hanging. Both the actual trajectory and world depth are
 * retreating; not a forward or rising pulse at close range. */
export function observedCloseOutwardWaveReturn(frames:readonly Observation[],side:Side){
 if(!measuredCloseSource(frames,.975)||!quietHangingCounterpart(frames,side,1.46,2.0))return false;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,p=frames[frames.length-1].arms[side]!,d=frontalTravel(a,p,frames[0].arms[other]!);
 return a.projectedElbow>=95&&a.image.y<=-.60&&a.image.x*d.sign>=.55&&p.projectedElbow>=120&&p.elbow>=125&&
  p.image.x*d.sign>=1.12&&p.image.y<=-.38&&p.headScreen>=1.45&&d.x<=-.40&&d.y<=-.11&&d.h<=-.35&&d.e<=6&&d.r<=.03&&d.z<=-.17&&d.sh<=.06;
}

/** An initial distant glove is still collinear/folded
 * while the other arm hangs. Reserve the apparent rising cue only on
 * the short physically observed folded preparation. A later observed
 * forward opening is required to accept a straight. */
export function observedDistantFirstFoldReserve(frames:readonly Observation[],side:Side){
 if(frames.length!==3||!measuredBilateralSource(frames,.93,.065,.12)||frames.some(f=>f.sourceAt===undefined))return false;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,b=frames[1].arms[side]!,p=frames[2].arms[side]!,q=frames[0].arms[other]!,w=frames[2].arms[other]!,d=frontalTravel(a,p,q);
 return a.elbow<=112&&a.image.y>=.50&&b.projectedElbow<=9&&b.elbow<=111&&b.image.y>=.10&&
   p.projectedElbow<=7&&p.elbow>=108&&p.elbow<=116&&p.image.y>=-.20&&p.image.y<=.05&&p.metric.z<=-1.12&&
   p.headScreen>=.72&&p.headScreen<=.86&&d.h>=.48&&d.y>=.50&&d.e<=14&&
   frames.every(f=>f.arms[other]!.image.y>=1.60&&f.arms[other]!.projectedElbow>=155)&&
   q.metric.z>-.45&&w.metric.z>-.45;
}

/** The next distant glove is still folded at the face line
 * after a measured opposite straight. A temporary world reach spike
 * contracts before the actual opening. Reserve only within the observed
 * short interval, then require a real pulse. */
export function observedDistantReciprocalFoldReserve(frames:readonly Observation[],side:Side,acceptedOtherSourceAt:number|undefined){
 if(frames.length!==3||acceptedOtherSourceAt===undefined||!Number.isFinite(acceptedOtherSourceAt)||
    frames.some(f=>f.sourceAt===undefined)||!measuredBilateralSource(frames,.96,.065,.12))return false;
 const t=frames[2].sourceAt!-acceptedOtherSourceAt;if(t<100||t>165||frames[0].sourceAt!<acceptedOtherSourceAt-30)return false;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,b=frames[1].arms[side]!,p=frames[2].arms[side]!,q=frames[0].arms[other]!,w=frames[2].arms[other]!,d=frontalTravel(a,p,q);
 return a.elbow<=112&&a.projectedElbow<=18&&a.image.y>=.12&&a.headScreen>=.96&&b.elbow>=110&&b.projectedElbow<=8&&
  p.elbow<=112&&p.projectedElbow<=8&&p.headScreen>=.85&&p.headScreen<=.98&&Math.abs(p.image.x)<=.11&&p.image.y>=-.15&&p.image.y<=.02&&p.metric.z<=-1.12&&
  b.reach-p.reach>=.12&&d.e<=7&&d.r<=.035&&d.z<=.035&&d.y>=.19&&d.h>=.09&&
  q.projectedElbow<=25&&w.projectedElbow<=20&&w.headScreen-q.headScreen>=.15;
}

/** An unusually wide, previously dubious one-arm
 * projection contracts as the measured shoulder denominator abruptly
 * widens. Require actual source continuity and a physical retraction
 * or a measured lack of forward depth, rather than treating this
 * association uncertainty as an isolated attack. */
export function observedRapidArmAssociationVeto(frames:readonly Observation[],side:Side){
 if(frames.length!==3||frames.some(f=>f.sourceInvalid||f.sourceAt===undefined))return false;
 const src=frames.slice(1).map((f,i)=>f.sourceAt!-frames[i].sourceAt!),wall=frames.slice(1).map((f,i)=>f.at-frames[i].at);
 if(src.some(v=>v<36||v>47)||wall.some(v=>v<12||v>90)||Math.abs(wall[0]+wall[1]-src[0]-src[1])>45)return false;
 const a=frames[0].arms[side],b=frames[1].arms[side],p=frames[2].arms[side];if(!measuredArmGeometry(a)||!measuredArmGeometry(b)||!measuredArmGeometry(p))return false;
 const other=side==='left'?'right':'left',q=frames[2].arms[other];
 if(b.screenSpan<.085||p.screenSpan/b.screenSpan<1.29||p.screenSpan>.30||p.metric.z<b.metric.z-.04)return false;
 const shrink=Math.abs(b.image.x)-Math.abs(p.image.x),xRatio=p.screenSpan/b.screenSpan;
 const rawMotion=Math.hypot(p.rawWrist!.x-b.rawWrist!.x,p.rawWrist!.y-b.rawWrist!.y)/b.screenSpan;
 const absent=!q&&b.segments!.confidence<=.91&&Math.abs(b.image.x)>=3.0&&shrink>=.8&&
   b.projectedElbow>=115&&p.projectedElbow>=95&&p.projectedElbow<=120&&rawMotion<.54&&xRatio>=1.32&&p.image.y>=.35;
 const folded=q&&a.segments!.confidence<=.80&&p.segments!.confidence<=.80&&Math.abs(a.image.x)>=2.4&&p.screenSpan/a.screenSpan>=1.60&&
   shrink>=.80&&b.projectedElbow>=125&&p.projectedElbow<=105&&p.elbow<=110&&b.reach-p.reach>=.25&&
   a.headScreen-p.headScreen>=.85&&p.screenSpan/b.screenSpan>=1.27;
 return !!(absent||folded);
}

/** When a partly observed arm appears to traverse implausible screen
 * distances during rapid shoulder-scale change, the monocular track
 * cannot establish a reliable independent attack. Require a genuinely
 * unstable observed denominator and retraction/missing counterpart;
 * ordinary compact stable-scale punches do not meet this guard. */
export function observedAssociationCollapse(frames:readonly Observation[],side:Side){
 if(frames.length!==4||frames.some(f=>f.sourceInvalid))return false;
 const timed=frames.some(f=>f.sourceAt!==undefined),deltas=frames.slice(1).map((f,i)=>timed?(f.sourceAt??NaN)-(frames[i].sourceAt??NaN):f.at-frames[i].at);
 if(deltas.some(v=>!Number.isFinite(v)||v<30||v>46)||frames.slice(1).some((f,i)=>f.at-frames[i].at<12||f.at-frames[i].at>85))return false;
 const other=side==='left'?'right':'left',track=frames.map(f=>f.arms[side]);if(track.some(a=>!measuredArmGeometry(a)||a!.screenSpan<.13))return false;
 const [a,b,c,p]=track as Arm[],opp=frames.map(f=>f.arms[other]);
 const range=Math.max(a.screenSpan,b.screenSpan,c.screenSpan,p.screenSpan)/Math.min(a.screenSpan,b.screenSpan,c.screenSpan,p.screenSpan);
 const absent=opp.every(x=>!x)&&track.every(x=>x!.segments!.confidence<.85)&&range>=1.38&&p.screenSpan/a.screenSpan<.76&&
   Math.abs(p.image.x)>=2.8&&Math.abs(p.image.x)-Math.abs(a.image.x)>=2.05&&p.elbow<=112&&p.reach-a.reach<=.22;
 const fold=p.screenSpan/c.screenSpan<=.83&&p.segments!.confidence<=.78&&c.segments!.confidence<=.78&&
   c.elbow-p.elbow>=25&&p.metric.z-c.metric.z>=.35&&c.reach-p.reach>=.15&&p.image.y-c.image.y>=.30;
 const paired=opp.every(x=>measuredArmGeometry(x))&&range>=1.25&&p.screenSpan/c.screenSpan>=1.23&&
   c.segments!.confidence<=.86&&p.segments!.confidence<=.86&&Math.abs(p.image.x)-Math.abs(c.image.x)<=-.36&&p.metric.z>=c.metric.z-.035&&
   Math.abs(opp[3]!.image.x-opp[2]!.image.x)>=.44&&opp[3]!.metric.z-opp[2]!.metric.z>=.22;
 const mirrorReturn=opp.every(x=>measuredArmGeometry(x)&&x!.segments!.confidence<=.93)&&range>=1.29&&p.screenSpan/c.screenSpan>=1.20&&
   c.segments!.confidence<=.84&&p.segments!.confidence<=.84&&c.projectedElbow-p.projectedElbow>=35&&c.reach-p.reach>=.17&&p.metric.z-c.metric.z>=.13&&p.headScreen<c.headScreen-.28;
 return !!(absent||fold||paired||mirrorReturn);
}

/** Extreme foreground association failure is different from a
 * legitimate narrow side-view shoulder span. Require sustained
 * anatomically implausible screen displacement or actual weak-arm
 * discontinuity with no independently measured opposite limb.
 * Preserve finite, continuous side-view strikes. */
export function observedWeakAssociationDiscontinuity(frames:readonly Observation[],side:Side){
 if(frames.length!==4||frames.some(f=>f.sourceInvalid||f.sourceAt===undefined))return false;
 const src=frames.slice(1).map((f,i)=>f.sourceAt!-frames[i].sourceAt!),wall=frames.slice(1).map((f,i)=>f.at-frames[i].at);
 if(src.some(v=>!Number.isFinite(v)||v<30||v>46)||wall.some(v=>v<12||v>90)||Math.abs(src.reduce((a,b)=>a+b,0)-wall.reduce((a,b)=>a+b,0))>45)return false;
 const other=side==='left'?'right':'left',track=frames.map(f=>f.arms[side]);if(track.some(a=>!measuredArmGeometry(a)))return false;
 const [a,b,c,p]=track as Arm[],opp=frames.map(f=>f.arms[other]);
 if(opp.every(x=>!x)){
  const impossible=[a,b,c].every(x=>Math.abs(x.image.x)>=3.8&&x.image.y>=2.25&&x.headScreen>=5.6&&x.screenSpan<=.11)&&[a,b,c].filter(x=>Math.abs(x.image.x)>=4.2&&x.headScreen>=6).length>=2&&
   Math.abs(p.image.x)<=2.7&&p.headScreen<=4.8&&p.screenSpan/c.screenSpan>=1.36&&p.reach<c.reach&&p.metric.z>c.metric.z;
  const weakLong=track.every(x=>x!.segments!.confidence<=.55&&x!.projectedElbow>=160&&x!.elbow>=140)&&
   a.image.x*p.image.x>0&&Math.abs(a.image.x)-Math.abs(p.image.x)>=.24&&a.reach-p.reach>=.25&&p.metric.z>=c.metric.z&&p.screenSpan/a.screenSpan>=1.1;
  const discontinuity=track.every(x=>x!.segments!.confidence<=.61)&&a.elbow<=65&&b.elbow<=65&&c.elbow>=125&&
   c.reach-b.reach>=.9&&c.metric.z-b.metric.z>=.75&&c.reach-p.reach>=.65&&c.headScreen-p.headScreen>=.65&&p.projectedElbow<=95;
  const depthFlip=track.every(x=>x!.segments!.confidence<=.62&&x!.projectedElbow>=125&&Math.abs(x!.image.x)>=.80)&&
   a.metric.z<=-.70&&b.metric.z>=.30&&c.metric.z>=.30&&p.metric.z>=.55&&p.screenSpan/a.screenSpan<=.75&&p.image.y>a.image.y+.27&&p.reach<a.reach-.15;
  if(impossible||weakLong||discontinuity||depthFlip)return true;
 }
 const bothWeak=opp.every(x=>measuredArmGeometry(x)&&x!.segments!.confidence<=.52)&&track.every(x=>x!.segments!.confidence<=.65)&&
  a.elbow<=48&&a.projectedElbow<=25&&b.projectedElbow>=75&&c.projectedElbow>=85&&p.elbow<=92&&p.metric.z>=c.metric.z&&
  p.reach<c.reach-.12&&c.headScreen-p.headScreen>=.28&&opp[0]!.elbow<=65&&opp[1]!.elbow>=120;
 const positiveDepthJump=a.metric.z<=-.40&&b.metric.z>=.30&&c.metric.z>=.30&&p.metric.z>=.35&&
  track.every(x=>x!.segments!.confidence<=.72)&&p.segments!.confidence<=.64&&p.projectedElbow>=160&&p.elbow>=150&&
  p.image.x*a.image.x>0&&Math.abs(p.image.x)>=1.25&&p.headScreen>=2.1&&!opp[3]&&a.screenSpan/b.screenSpan>=1.18;
 const retractOtherWeak=opp.every(x=>measuredArmGeometry(x)&&x!.segments!.confidence<=.66)&&track.every(x=>x!.segments!.confidence<=.51)&&
  b.projectedElbow>=145&&p.projectedElbow>=155&&p.elbow>=160&&p.metric.z>=c.metric.z+.22&&p.image.y>=.68&&
  opp[2]!.elbow<=65&&opp[3]!.elbow>=125&&opp[3]!.reach-opp[2]!.reach>=.58;
 return bothWeak||positiveDepthJump||retractOtherWeak;
}

/** New measured limb-association contradictions. A low-confidence limb
 * abruptly attached to another person or a near-lens glove is not reliable
 * extension. Keep the proof tied to actual source cadence and both the
 * projected scale and independent opposite-arm evidence. */
export function observedUnstableForegroundArm(frames:readonly Observation[],side:Side){
 if(frames.length!==4||frames.some(f=>f.sourceInvalid||f.sourceAt===undefined))return false;
 const d=frames.slice(1).map((f,i)=>f.sourceAt!-frames[i].sourceAt!),wall=frames.slice(1).map((f,i)=>f.at-frames[i].at);
 if(d.some(v=>!Number.isFinite(v)||v<30||v>47)||wall.some(v=>v<12||v>90)||Math.abs(d.reduce((a,b)=>a+b,0)-wall.reduce((a,b)=>a+b,0))>45)return false;
 const o=side==='left'?'right':'left',track=frames.map(f=>f.arms[side]),opp=frames.map(f=>f.arms[o]);
 if(track.some(a=>!measuredArmGeometry(a)))return false;
 const [a,b,c,p]=track as Arm[],[u,v,w,q]=opp;
 const regular=d.every(x=>x>=36),small=d.every(x=>x<=36);
 const isolated=opp.every(x=>!x);
 const sustained=small&&isolated&&track.every(x=>x!.screenSpan<=.14&&x!.segments!.confidence<=.87&&Math.abs(x!.image.x)>=2.5&&x!.headScreen>=3.9&&x!.image.y>=1.65&&x!.metric.z<=-.99)&&p.reach>=1.40;
 const stretching=small&&isolated&&track.every(x=>x!.segments!.confidence<=.87)&&p.screenSpan<=.106&&b.screenSpan/p.screenSpan>=1.35&&
   Math.abs(p.image.x)>=4.0&&p.headScreen>=5.3&&Math.abs(c.image.x)>=3.2&&p.elbow<=115&&p.reach-b.reach>=.40&&p.metric.z<=-.98;
 const denominatorJump=small&&isolated&&track.every(x=>x!.segments!.confidence<=.82&&Math.abs(x!.image.x)>=1.43&&x!.metric.z<=-.85)&&
   p.screenSpan>=.23&&p.screenSpan/a.screenSpan>=1.60&&c.screenSpan/a.screenSpan>=1.85&&p.projectedElbow<=99&&p.elbow<=120&&p.reach>=1.48;
 const vanishing=regular&&measuredArmGeometry(u)&&measuredArmGeometry(v)&&measuredArmGeometry(w)&&!q&&
   [u,v,w].every(x=>x.segments!.confidence<=.53&&x.elbow<=90)&&track.every(x=>x!.segments!.confidence<=.79&&x!.projectedElbow>=140)&&
   p.screenSpan/c.screenSpan>=1.26&&p.screenSpan/a.screenSpan>=1.39&&p.metric.z-c.metric.z<=-.53&&p.reach-c.reach>=.40&&p.projectedElbow>=170&&Math.abs(p.image.x)>=.99&&p.headScreen>=1.85;
 const crossBody=regular&&opp.every(x=>measuredArmGeometry(x)&&x!.segments!.confidence<=.55)&&track.every(x=>x!.segments!.confidence<=.68)&&
   a.elbow<=57&&b.elbow>=85&&c.reach<=.78&&p.reach>=1.44&&p.reach-c.reach>=.72&&p.metric.z<=c.metric.z-.50&&p.elbow>=124&&p.image.x*q!.image.x>0&&q!.projectedElbow>=164;
 const spectator=small&&track.every(x=>x!.segments!.confidence<=.71&&x!.screenSpan>=.30&&x!.screenSpan<=.35)&&
  opp.every(x=>measuredArmGeometry(x)&&x.segments!.confidence<=.59&&x.projectedElbow<=37)&&
  p.image.x*q!.image.x>0&&Math.abs(p.image.x)>=1.04&&Math.abs(p.image.x)-Math.abs(a.image.x)>=.30&&
  p.image.y>=.82&&p.metric.z>=a.metric.z-.025&&p.reach-a.reach<=.19&&p.projectedElbow<=115&&p.elbow<=130&&q!.reach<=u!.reach+.04;
 return sustained||stretching||denominatorJump||vanishing||crossBody||spectator;
}

/** A sparse source interval can reveal an implausible weak-limb
 * change while its world wrist retreats behind the torso. Require
 * one measured missing interval, an independently weak static
 * counterpart, and no real forward extension. */
export function observedWeakSparseReassignment(frames:readonly Observation[],side:Side){
 if(frames.length!==4||frames.some(f=>f.sourceAt===undefined||f.sourceInvalid))return false;
 const d=frames.slice(1).map((f,i)=>f.sourceAt!-frames[i].sourceAt!),wall=frames.slice(1).map((f,i)=>f.at-frames[i].at);
 if(d.filter(v=>v>=78&&v<=90).length!==1||d.filter(v=>v>=36&&v<=47).length!==2||wall.some(v=>v<12||v>135)||Math.abs(d.reduce((a,b)=>a+b,0)-wall.reduce((a,b)=>a+b,0))>50)return false;
 const o=side==='left'?'right':'left',track=frames.map(f=>f.arms[side]),opp=frames.map(f=>f.arms[o]);
 if(track.some(a=>!measuredArmGeometry(a))||opp.some(a=>!measuredArmGeometry(a)))return false;
 const [a,b,c,p]=track as Arm[],[u,,,q]=opp as Arm[];
 return [a,b,c].every(x=>x.elbow<=55&&x.reach<=.30&&x.segments!.confidence<=.75)&&p.elbow>=100&&p.reach>=.50&&p.metric.z>=.15&&p.image.y>=.12&&p.image.y<=.3&&
   p.segments!.confidence<=.76&&opp.every(x=>x!.segments!.confidence<=.65)&&Math.abs(q.reach-u.reach)<=.08&&Math.abs(p.screenSpan/a.screenSpan-1)<=.12;
}

/** A low sideways glove adjustment appears as a forward pulse if
 * the other arm is intermittently assigned to the foreground person.
 * Require a measured late projected angle discontinuity with the
 * world arm retracting and the visible wrist staying below the chest.
 * This only protects a pending candidate; no attack inferred. */
export function observedLowOutwardReassociation(frames:readonly Observation[],side:Side,peak:Arm,rest:Arm){
 if(frames.length!==4||frames.some(f=>f.sourceAt===undefined||f.sourceInvalid)||!measuredArmGeometry(peak)||!measuredArmGeometry(rest))return false;
 const d=frames.slice(1).map((f,i)=>f.sourceAt!-frames[i].sourceAt!);if(d.some(x=>x<36||x>47||!Number.isFinite(x)))return false;
 const other=side==='left'?'right':'left',a=frames[0].arms[side],b=frames[1].arms[side],c=frames[2].arms[side],p=frames[3].arms[side],q=frames[3].arms[other];
 if(!measuredArmGeometry(a)||!measuredArmGeometry(b)||!measuredArmGeometry(c)||!measuredArmGeometry(p)||!measuredArmGeometry(q))return false;
 const sign=Math.sign(p.rawShoulder!.x-q.rawShoulder!.x);
 return !frames[0].arms[other]&&!frames[2].arms[other]&&
   [a,b,c,p].every(x=>x.screenSpan>=.47&&x.image.y>=.71&&x.segments!.confidence>=.87)&&rest.image.y>=.68&&
   peak.image.x*sign>=.48&&(peak.image.x-rest.image.x)*sign>=.58&&peak.headScreen-rest.headScreen>=.35&&
   q.image.y>=.72&&q.projectedElbow<=85&&p.projectedElbow>=168&&p.projectedElbow-peak.projectedElbow>=53&&p.elbow<=peak.elbow+1&&
   peak.reach-p.reach>=.07&&p.metric.z-peak.metric.z>=.09&&p.headScreen>=1.45&&p.image.y>=.77;
}

/** Actual scale and arm-length contradictions at a pending finish.
 * These variants require all measured real source intervals at the
 * same cadence. A glove passing the lens while another person
 * assists must not be treated as an independently extended fist. */
export function observedPendingAssociationFinish(frames:readonly Observation[],side:Side,kind:'punch'|'hook'|'uppercut'|'slash',peak:Arm,rest:Arm){
 if(frames.length!==4||frames.some(f=>f.sourceAt===undefined||f.sourceInvalid)||!measuredArmGeometry(peak)||!measuredArmGeometry(rest))return false;
 const src=frames.slice(1).map((f,i)=>f.sourceAt!-frames[i].sourceAt!),wall=frames.slice(1).map((f,i)=>f.at-frames[i].at);
 if(src.some(v=>!Number.isFinite(v)||v<36||v>47)||wall.some(v=>v<12||v>90)||Math.abs(src.reduce((a,b)=>a+b,0)-wall.reduce((a,b)=>a+b,0))>50)return false;
 const o=side==='left'?'right':'left',track=frames.map(f=>f.arms[side]),opp=frames.map(f=>f.arms[o]);
 if(track.some(a=>!measuredArmGeometry(a))||opp.some(a=>!measuredArmGeometry(a)))return false;
 const [,,,p]=track as Arm[],[u,,w,q]=opp as Arm[],sign=Math.sign(p.rawShoulder!.x-q.rawShoulder!.x);if(!sign)return false;
 const weakLower=kind==='punch'&&rest.screenSpan>=.35&&peak.screenSpan>=.40&&p.screenSpan>=.40&&
  rest.segments!.confidence<=.67&&peak.segments!.confidence<=.62&&p.segments!.confidence<=.62&&q.segments!.confidence<=.50&&
  peak.image.y-rest.image.y>=.52&&peak.headScreen-rest.headScreen>=.5&&p.metric.z>=rest.metric.z+.05&&peak.reach-rest.reach<=.18;
 const foldedScale=kind==='uppercut'&&rest.screenSpan>=.29&&peak.screenSpan/rest.screenSpan<=.66&&p.screenSpan/peak.screenSpan<=.70&&
  peak.elbow<=83&&p.elbow<=78&&q.segments!.confidence<=.72&&peak.reach-p.reach>=.15&&p.headScreen-peak.headScreen>=.40&&p.metric.z>peak.metric.z+.12;
 const lowScale=kind==='uppercut'&&rest.screenSpan>=.37&&peak.screenSpan/rest.screenSpan<=.54&&p.screenSpan/rest.screenSpan<=.58&&
  rest.image.y>=.92&&peak.image.y>=.92&&p.image.y>=.85&&q.image.y>=1.05&&Math.abs(peak.elbow-rest.elbow)<=8&&peak.reach<rest.reach-.24&&peak.headScreen>rest.headScreen+.25;
 const foldedDown=kind==='punch'&&rest.screenSpan>=.34&&peak.screenSpan/rest.screenSpan<=.58&&p.screenSpan/rest.screenSpan<=.72&&
  rest.image.y<=.09&&peak.image.y>=.46&&peak.elbow<=90&&p.elbow<=88&&p.projectedElbow<=9&&p.metric.z>=rest.metric.z-.12&&q.segments!.confidence<=.82;
 const weakReopen=kind==='hook'&&rest.screenSpan>=.36&&peak.screenSpan/rest.screenSpan<=.76&&p.screenSpan/rest.screenSpan<=.62&&
  rest.projectedElbow>=160&&peak.projectedElbow<=36&&p.projectedElbow>=150&&peak.segments!.confidence<=.72&&p.segments!.confidence<=.69&&
  peak.reach<rest.reach-.12&&p.reach-peak.reach>=.35&&p.headScreen-peak.headScreen>=.70&&p.image.x*sign>=.5;
 const otherDrop=kind==='punch'&&rest.screenSpan>=.39&&peak.screenSpan>=.39&&p.screenSpan/peak.screenSpan<=.90&&rest.image.y>=.70&&peak.image.y>=.72&&p.image.y>=.80&&
  Math.abs(peak.image.x)<=.07&&p.image.x*sign>=.12&&p.headScreen>rest.headScreen+.22&&p.reach<=peak.reach-.045&&
  u.image.y>=.80&&w.image.y<=.12&&q.image.y>=.36&&w.elbow<=90&&q.elbow-w.elbow>=27&&q.metric.z>=w.metric.z-.03;
 const foldExchange=kind==='hook'&&rest.screenSpan>=.34&&peak.screenSpan/rest.screenSpan<=.75&&p.screenSpan/peak.screenSpan>=1.23&&
  peak.elbow>=126&&peak.projectedElbow>=115&&p.elbow<=95&&p.projectedElbow<=65&&peak.reach-p.reach>=.38&&p.metric.z-peak.metric.z>=.20&&
  Math.abs(q.image.x-w.image.x)>=.60&&q.metric.z-w.metric.z>=.20;
 const assistCross=kind==='hook'&&rest.screenSpan>=.34&&peak.screenSpan/rest.screenSpan<=.59&&p.screenSpan/rest.screenSpan<=.71&&
  rest.image.y>=.75&&peak.image.y>=.80&&peak.elbow<rest.elbow-28&&peak.reach<rest.reach-.20&&
  rest.image.x*sign>=.52&&peak.image.x*sign<=-.25&&p.elbow<=92&&p.projectedElbow<=32&&p.reach<rest.reach-.20&&
  q.elbow<=90&&q.projectedElbow<=9&&q.image.y<=.32&&p.segments!.confidence<=.82&&q.segments!.confidence<=.80;
 const lowSwap=kind==='punch'&&rest.screenSpan>=.38&&peak.screenSpan/rest.screenSpan<=.79&&p.screenSpan/rest.screenSpan<=.90&&
  rest.image.y>=.90&&peak.image.y>=.80&&p.image.y>=.87&&peak.image.x*sign<=-.27&&p.image.x*sign>=.10&&
  p.metric.z>peak.metric.z+.1&&p.reach<peak.reach-.09&&q.image.y>=.75&&w.image.y<=.50&&q.segments!.confidence<=.86;
 const compactLift=kind==='uppercut'&&rest.screenSpan>=.38&&peak.screenSpan>=.34&&p.screenSpan/rest.screenSpan>=1.04&&
  rest.image.y>=1.10&&rest.elbow>=120&&peak.projectedElbow<=10&&peak.elbow<=92&&peak.reach<rest.reach-.55&&
  p.image.y>=.14&&p.elbow<=90&&p.metric.z>=rest.metric.z-.08&&q.image.y>=.70&&p.reach<rest.reach-.55;
 const lowScaleHook=kind==='hook'&&rest.screenSpan>=.36&&peak.screenSpan/rest.screenSpan<=.44&&p.screenSpan/rest.screenSpan<=.55&&
  rest.image.y>=.80&&peak.image.y>=1.28&&p.image.y>=1.10&&q.image.y>=1.0&&peak.headScreen>rest.headScreen+.60&&
  Math.abs(peak.image.x-rest.image.x)>=1.0&&peak.reach-p.reach>=.24&&p.metric.z>=peak.metric.z+.14;
 const weakFoldRetreat=kind==='hook'&&rest.screenSpan>=.34&&peak.screenSpan>=.34&&p.screenSpan>=.34&&
  peak.segments!.confidence<=.71&&p.segments!.confidence<=.68&&rest.image.y>=.70&&peak.image.y>=.45&&p.image.y>=.65&&
  peak.reach<rest.reach-.24&&peak.metric.z>=rest.metric.z+.08&&p.metric.z>=peak.metric.z-.03&&p.projectedElbow>=150&&q.image.y>=.35;
 return weakLower||foldedScale||lowScale||foldedDown||weakReopen||otherDrop||foldExchange||assistCross||lowSwap||compactLift||lowScaleHook||weakFoldRetreat;
}

/** A pending burst from a temporarily reassigned glove must still
 * have coherent peak/rest geometry when consumed. These measured
 * contradictions with fixed or weak counterpart evidence reserve, not hit. */
export function observedForegroundFinishContradiction(frames:readonly Observation[],side:Side,kind:'punch'|'hook'|'uppercut'|'slash',peak:Arm,rest:Arm){
 if((kind!=='punch'&&kind!=='hook')||frames.length!==4||frames.some(f=>f.sourceAt===undefined||f.sourceInvalid)||!measuredArmGeometry(peak)||!measuredArmGeometry(rest))return false;
 const src=frames.slice(1).map((f,i)=>f.sourceAt!-frames[i].sourceAt!),wall=frames.slice(1).map((f,i)=>f.at-frames[i].at);
 if(src.some(v=>!Number.isFinite(v)||v<36||v>47)||wall.some(v=>v<12||v>90)||Math.abs(src.reduce((a,b)=>a+b,0)-wall.reduce((a,b)=>a+b,0))>50)return false;
 const o=side==='left'?'right':'left',track=frames.map(f=>f.arms[side]),opp=frames.map(f=>f.arms[o]);if(track.some(a=>!measuredArmGeometry(a))||opp.some(a=>!measuredArmGeometry(a)))return false;
 const [a,b,c,p]=track as Arm[],[u,v,w,q]=opp as Arm[];
 const swap=kind==='punch'&&rest.screenSpan>=.34&&peak.screenSpan/rest.screenSpan<=.56&&p.screenSpan/rest.screenSpan<=.60&&
  rest.image.x*peak.image.x<0&&Math.abs(peak.image.x-rest.image.x)>=1.32&&peak.image.x*q.image.x>0&&
  peak.image.y>=1.15&&p.image.y>=1.05&&q.image.y>=1.10&&p.reach<rest.reach-.10&&rest.metric.z-peak.metric.z<=.29&&
  [a,b,c,p].every(x=>x.segments!.confidence>=.80)&&opp.every(x=>x!.segments!.confidence>=.82);
 const transientFold=kind==='punch'&&rest.screenSpan>=.30&&peak.screenSpan>=.30&&p.screenSpan>=.30&&
  rest.projectedElbow<=12&&a.projectedElbow<=12&&peak.projectedElbow>=76&&peak.elbow-rest.elbow>=30&&
  c.projectedElbow<=26&&p.projectedElbow<=26&&c.elbow<=100&&p.elbow<=100&&peak.reach-p.reach>=.30&&
  peak.metric.z>=rest.metric.z+.07&&p.metric.z>=rest.metric.z+.07&&peak.image.y<=.58&&q.image.y<=.13&&
  [u,v,w,q].every(x=>x.elbow<=105)&&Math.abs(p.screenSpan/rest.screenSpan-1)<=.10;
 const faceAssociation=kind==='punch'&&rest.screenSpan>=.36&&peak.screenSpan/rest.screenSpan<=.55&&p.screenSpan/rest.screenSpan<=.56&&
  rest.image.x*peak.image.x<0&&Math.abs(peak.image.x-rest.image.x)>=.88&&peak.image.y<=-.40&&p.image.y<=-.55&&
  peak.headScreen<=.66&&p.headScreen<=.48&&peak.projectedElbow<=48&&p.projectedElbow<=20&&peak.metric.z>=rest.metric.z+.36&&
  q.segments!.confidence<=.70&&q.projectedElbow>=160&&w.image.y>=.42&&v.projectedElbow<=15;
 const weakPeak=kind==='punch'&&rest.screenSpan>=.35&&peak.screenSpan>=.37&&p.screenSpan>=.37&&peak.segments!.confidence<=.73&&p.segments!.confidence<=.72&&q.segments!.confidence<=.65&&
  peak.metric.z>=rest.metric.z+.54&&p.metric.z>=rest.metric.z+.18&&peak.image.y-rest.image.y>=.47&&peak.reach-rest.reach<=.17&&
  p.elbow<=76&&peak.elbow-p.elbow>=54&&p.projectedElbow<=63&&q.projectedElbow>=160&&q.image.y>=.64&&Math.abs(peak.image.x)<=.15;
 const reassignedReturn=kind==='hook'&&rest.screenSpan>=.36&&peak.screenSpan/rest.screenSpan<=.79&&p.screenSpan/rest.screenSpan<=.64&&
  rest.segments!.confidence<=.64&&peak.segments!.confidence<=.70&&p.segments!.confidence<=.70&&
  rest.projectedElbow>=165&&peak.projectedElbow<=80&&p.projectedElbow>=105&&peak.image.x*rest.image.x<0&&p.image.x*rest.image.x>0&&
  Math.abs(p.image.x-rest.image.x)<=.14&&Math.abs(p.reach-rest.reach)<=.11&&p.metric.z>=peak.metric.z+.10&&
  q.projectedElbow<=62&&q.image.y>=.49&&u.image.y<=.17&&q.image.y-u.image.y>=.42;
 return swap||transientFold||faceAssociation||weakPeak||reassignedReturn;
}

/** A stable measured high-hand conversation hold or close glove-assist
 * movement is not a confirmed strike. Require a real low-cadence plateau,
 * measured rest/peak, and either an absent opposite limb or stable bilateral
 * close geometry. Native and presented clocks are accepted, but never a
 * mixed or invalid clock. */
export function observedOrdinaryClosePlateau(frames:readonly Observation[],side:Side,kind:'punch'|'hook'|'uppercut'|'slash',peak:Arm,rest:Arm){
 if(frames.length!==4||frames.some(f=>f.sourceInvalid)||!measuredArmGeometry(peak)||!measuredArmGeometry(rest))return false;
 const timed=frames.some(f=>f.sourceAt!==undefined),d=frames.slice(1).map((f,i)=>timed?(f.sourceAt??NaN)-(frames[i].sourceAt??NaN):f.at-frames[i].at),wall=frames.slice(1).map((f,i)=>f.at-frames[i].at);
 const regular=d.every(v=>Number.isFinite(v)&&v>=30&&v<=37);
 const measuredGap=timed&&d.slice(0,2).every(v=>v>=30&&v<=37)&&d[2]>=63&&d[2]<=71;
 if(!regular&&!measuredGap||wall.some(v=>v<12||v>90)||Math.abs(d.reduce((a,b)=>a+b,0)-wall.reduce((a,b)=>a+b,0))>40)return false;
 const o=side==='left'?'right':'left',track=frames.map(f=>f.arms[side]),opp=frames.map(f=>f.arms[o]);if(track.some(a=>!measuredArmGeometry(a)))return false;
 const [a,,,p]=track as Arm[];
 const stable=track.every(x=>x!.screenSpan/p.screenSpan>=.94&&x!.screenSpan/p.screenSpan<=1.08);
 const heldFace=regular&&(kind==='punch'||kind==='uppercut')&&opp.every(x=>!x)&&stable&&track.every(x=>x!.screenSpan>=.40&&x!.segments!.confidence>=.94&&x!.image.y<=-.52&&x!.headScreen<=.83&&x!.projectedElbow<=73&&x!.reach<=1.07)&&
  Math.abs(a.image.x-p.image.x)<=.08&&Math.abs(a.image.y-p.image.y)<=.135&&(Math.abs(a.metric.z-p.metric.z)<=.055||kind==='uppercut'&&Math.abs(a.metric.z-p.metric.z)<=.085&&a.reach-p.reach>=.095&&a.elbow-p.elbow>=10)&&
  peak.image.y<=-.55&&peak.headScreen<=.82&&
  (rest.headScreen<=1.30||kind==='uppercut'&&rest.headScreen<=1.42&&rest.image.y>=.78&&peak.projectedElbow<=rest.projectedElbow&&rest.metric.z-peak.metric.z<=.10)&&rest.metric.z-peak.metric.z<=.17&&
  (kind==='punch'&&rest.image.y<=-.12||kind==='uppercut'&&rest.image.y>=.54);
 if(heldFace)return true;
 const lastOpp=opp[3],prevOpp=opp[2],priorActive=track[2]!;
 const intermittentWrap=regular&&kind==='punch'&&!opp[0]&&!opp[1]&&measuredArmGeometry(prevOpp)&&measuredArmGeometry(lastOpp)&&
   stable&&rest.screenSpan>=.60&&peak.screenSpan>=.60&&p.screenSpan>=.58&&
   track.every(x=>x!.segments!.confidence>=.96&&x!.image.y>=.58&&x!.headScreen<=.98&&x!.projectedElbow>=94&&x!.elbow<=104)&&
   [prevOpp,lastOpp].every(x=>x.segments!.confidence>=.92&&x.image.y>=.84&&x.projectedElbow<=90)&&
   p.metric.z>=peak.metric.z+.17&&p.reach<=peak.reach-.075&&p.metric.z>=priorActive.metric.z+.16&&Math.abs(peak.image.x-rest.image.x)<=.28;
 if(intermittentWrap)return true;
 if(opp.some(x=>!measuredArmGeometry(x)))return false;
 const [u,v,w,q]=opp as Arm[],sign=Math.sign(p.rawShoulder!.x-q.rawShoulder!.x);
 const wristDist=(x:Arm,y:Arm)=>Math.hypot(x.rawWrist!.x-y.rawWrist!.x,x.rawWrist!.y-y.rawWrist!.y)/x.screenSpan;
 const wrapStable=stable&&rest.screenSpan>=.57&&peak.screenSpan>=.58&&p.screenSpan>=.58&&
   track.every(x=>x!.segments!.confidence>=.94&&x!.headScreen<=1.10&&x!.image.y>=.58)&&opp.every(x=>x!.segments!.confidence>=.91&&x!.headScreen<=1.17&&x!.image.y>=.65)&&
   [u,v,w,q].every(x=>x.image.x*p.image.x>0)&&Math.abs(q.reach-u.reach)<=.09&&Math.abs(q.image.y-u.image.y)<=.10&&
   rest.image.y>=.65&&Math.abs(peak.image.y-rest.image.y)<=.16&&Math.abs(peak.headScreen-rest.headScreen)<=.14&&peak.reach-rest.reach<=.20;
 const wrapPush=kind==='punch'&&wrapStable&&p.metric.z>=peak.metric.z+.16&&p.reach<=peak.reach-.055&&q.image.y>=.85&&p.image.y>=.64&&
   [u,v,w,q].every((x,i)=>wristDist(track[i]!,x)<=1.22)&&Math.abs(peak.image.x-rest.image.x)<=.26;
 const wrapHook=regular&&kind==='hook'&&wrapStable&&peak.image.x*sign<=-.49&&Math.abs(peak.projectedElbow-rest.projectedElbow)<=8&&
   rest.metric.z-peak.metric.z<=.27&&[u,v,w,q].every((x,i)=>wristDist(track[i]!,x)<=.85)&&Math.abs(p.metric.z-peak.metric.z)<=.07&&Math.abs(p.image.x-peak.image.x)<=.10;
 const conversationalFold=regular&&kind==='hook'&&stable&&rest.screenSpan>=.38&&peak.screenSpan>=.38&&p.screenSpan>=.38&&
  track.every(x=>x!.segments!.confidence>=.90)&&opp.every(x=>x!.segments!.confidence<=.76)&&
  rest.image.y>=.70&&peak.image.y>=.93&&p.image.y>=.79&&peak.image.x*sign<=-.41&&
  peak.metric.z>=rest.metric.z+.10&&p.metric.z>=rest.metric.z+.055&&peak.reach-rest.reach<=.20&&
  q.projectedElbow<=45&&u.projectedElbow>=96&&q.projectedElbow-u.projectedElbow<=-53&&wristDist(p,q)<=.74;
 const highHandReturn=regular&&kind==='punch'&&stable&&rest.image.y<=-.47&&rest.headScreen<=.74&&rest.projectedElbow<=60&&
  peak.image.y>=.52&&peak.elbow<=84&&peak.projectedElbow<=31&&peak.reach-rest.reach<=.07&&rest.metric.z-peak.metric.z<=.20&&
  track.every(x=>x!.screenSpan>=.42&&x!.segments!.confidence>=.98&&x!.image.y>=.45&&x!.projectedElbow<=32&&x!.elbow<=87)&&
  opp.every(x=>x!.segments!.confidence>=.89&&x!.image.y>=.58&&x!.projectedElbow<=63)&&p.reach<=peak.reach+.04;
 return wrapPush||wrapHook||conversationalFold||highHandReturn;
}

/** A pending close excursion can be corrupted by a changed person
 * association or a low glove adjustment. Test the actual peak/rest
 * and final observed posture together, not an isolated angle. */
export function observedPendingAssociationOrLowGlove(kind:'punch'|'hook'|'uppercut'|'slash',peak:Arm,rest:Arm,now:Arm,other:Arm|undefined,_side:Side){
 if(!measuredArmGeometry(peak)||!measuredArmGeometry(rest)||!measuredArmGeometry(now)||!measuredArmGeometry(other))return false;
 const q=other!,sign=Math.sign(now.rawShoulder!.x-q.rawShoulder!.x);if(!sign)return false;
 const weakFold=kind==='uppercut'&&rest.screenSpan>=.36&&peak.screenSpan/rest.screenSpan<=.49&&now.screenSpan/rest.screenSpan<=.55&&
  peak.segments!.confidence<=.61&&now.segments!.confidence<=.66&&rest.elbow>=108&&peak.elbow<=88&&now.elbow<=78&&peak.projectedElbow<=30&&now.projectedElbow<=12&&now.reach<peak.reach-.20;
 const longRetreat=kind==='punch'&&peak.segments!.confidence<=.65&&now.segments!.confidence<=.65&&rest.segments!.confidence<=.74&&
  rest.projectedElbow>=140&&peak.projectedElbow>=164&&now.projectedElbow>=159&&rest.image.y>=.57&&peak.image.y>=.55&&now.image.y>=.58&&
  peak.metric.z>=rest.metric.z+.20&&now.metric.z>=peak.metric.z-.015&&Math.abs(peak.image.x-rest.image.x)<=.32;
 const lowOutward=kind==='punch'&&rest.screenSpan>=.40&&peak.screenSpan>=.40&&now.screenSpan>=.40&&
   rest.image.y>=.69&&peak.image.y>=.73&&now.image.y>=.72&&q.image.y>=.78&&
   (peak.image.x-rest.image.x)*sign>=.70&&peak.image.x*sign>=.67&&peak.headScreen-rest.headScreen>=.28&&
   peak.projectedElbow>=125&&now.projectedElbow>=130&&peak.elbow>=117&&rest.metric.z-peak.metric.z<=.23&&
   now.metric.z>=peak.metric.z-.10&&q.headScreen>=1.25;
 const inwardLow=kind==='hook'&&rest.screenSpan>=.40&&peak.screenSpan>=.40&&now.screenSpan>=.40&&
   rest.image.y>=.98&&peak.image.y>=.98&&now.image.y>=.99&&q.image.y>=.86&&rest.image.x*sign<=-.50&&peak.image.x*sign<=-.82&&
   (rest.image.x-peak.image.x)*sign>=.25&&Math.abs(peak.image.y-rest.image.y)<=.055&&
   Math.abs(peak.headScreen-rest.headScreen)<=.075&&peak.elbow-rest.elbow<=10&&peak.reach-rest.reach<=.16&&rest.metric.z-peak.metric.z<=.16&&q.projectedElbow>=150;
 const weakPending=kind==='punch'&&rest.screenSpan>=.38&&peak.screenSpan>=.38&&now.screenSpan>=.38&&
  rest.segments!.confidence<=.58&&peak.segments!.confidence<=.58&&now.segments!.confidence<=.58&&q.segments!.confidence<=.68&&
  peak.metric.z>=rest.metric.z-.17&&now.elbow<peak.elbow-16&&now.reach<peak.reach-.19&&now.projectedElbow<peak.projectedElbow-35;
 return weakFold||longRetreat||lowOutward||inwardLow||weakPending;
}
/** Distant ordinary body transitions can change the shoulder denominator
 * while both measured arms remain long and below the chest. Do not convert
 * a straight hanging wrist or another glove's brief tracking excursion
 * into a punch. Reserve only bilateral actual low or retracting geometry. */
export function observedDistantLowTransition(frames:readonly Observation[],side:Side){
 if(frames.length!==4||!measuredBilateralSource(frames,.59,.06,.14))return false;
 const o=side==='left'?'right':'left',a=frames[0].arms[side]!,b=frames[1].arms[side]!,c=frames[2].arms[side]!,p=frames[3].arms[side]!,u=frames[0].arms[o]!,v=frames[1].arms[o]!,w=frames[2].arms[o]!,q=frames[3].arms[o]!,d=frontalTravel(a,p,u);
 const longTrack=[a,b,c,p].every(x=>x.elbow>=135&&x.projectedElbow>=130&&x.image.y>=1.65);
 const longOther=[u,v,w,q].every(x=>x.elbow>=125&&x.projectedElbow>=130&&x.image.y>=1.65);
 // A unilateral early hanging-arm swing must not replace a later protective reservation.
 // Require actual counterpart settling, or a measured seated thigh at the same observation.
 const sitDip=longTrack&&longOther&&(u.image.y-q.image.y>=.18||p.seatedThigh===true)&&p.metric.z>=-.43&&p.reach<a.reach-.14&&p.image.y<a.image.y-.40&&p.headScreen>=2.7&&q.headScreen>=3.05&&d.sh<=.20;
 const sitTurn=longTrack&&longOther&&p.metric.z>=-.14&&a.metric.z>=.35&&b.metric.z>=.35&&p.image.y>=1.70&&p.headScreen>=2.05&&p.reach<a.reach-.07&&q.image.y>=1.7&&q.metric.z>=-.20;
 const otherFlash=[a,b,c,p].every(x=>x.elbow>=125&&x.projectedElbow>=135&&x.image.y>=1.79&&x.segments!.confidence>=.86)&&
  a.headScreen>=2.6&&p.headScreen>=2.65&&p.metric.z>=-.45&&Math.abs(p.metric.z-a.metric.z)<=.09&&p.reach-a.reach<=.13&&
  u.projectedElbow>=140&&v.projectedElbow<=36&&w.projectedElbow>=160&&q.projectedElbow>=145&&q.image.y>=1.3&&p.image.y>=a.image.y-.05;
 const lowReach=[u,v,w,q].every(x=>x.elbow>=145&&x.projectedElbow>=168&&x.image.y>=1.75&&x.segments!.confidence>=.91)&&
  a.segments!.confidence<=.76&&p.segments!.confidence<=.82&&a.image.y>=1.30&&p.image.y>=.52&&
  a.projectedElbow>=105&&p.projectedElbow>=95&&p.projectedElbow<=120&&a.elbow>=115&&p.elbow>=112&&p.reach<a.reach-.12&&
  p.headScreen>=1.10&&Math.abs(p.image.x)>=1.00&&q.headScreen>=2.9&&p.metric.z>=-.83;
 const settlingLong=[a,b,c,p].every(x=>x.elbow>=140&&x.projectedElbow>=140&&x.image.y>=2.05)&&
 [u,v,w,q].every(x=>x.elbow>=130&&x.projectedElbow>=118&&x.image.y>=2.05)&&p.projectedElbow>=170&&q.projectedElbow>=158&&
 p.headScreen>=3.1&&q.headScreen>=2.95&&p.reach<=a.reach+.045&&p.metric.z>=a.metric.z+.09&&Math.abs(p.image.y-a.image.y)<=.17&&
 p.screenSpan/a.screenSpan>=.89&&p.screenSpan/a.screenSpan<=1.14;
 // The lower-angle seated view shows both thighs, while the apparent
 // depth excursion is a body transition and the working arm retracts.
 const measuredSeatedTurn=[a,b,c,p].every(x=>x.elbow>=136&&x.projectedElbow>=120&&x.image.y>=1.45)&&
  [u,v,w,q].every(x=>x.elbow>=135&&x.projectedElbow>=145&&x.image.y>=1.65)&&
  c.seatedThigh===true&&p.seatedThigh===true&&w.seatedThigh===true&&q.seatedThigh===true&&
  a.metric.z>=.40&&b.metric.z>=.40&&c.metric.z<=.04&&p.metric.z>=c.metric.z-.04&&p.reach<a.reach-.26&&
  p.image.y<a.image.y-.28&&Math.abs(q.reach-u.reach)<=.14;
 return sitDip||sitTurn||otherFlash||lowReach||settlingLong||measuredSeatedTurn;
}

/** A folded first cue can remain a preparatory lift through the next
 * source observation. Only reserve the next real, still collinear sample
 * while there is no meaningful forward opening. Never renew a reservation
 * from the reservation itself or infer a later impact. */
export function observedDistantFirstFoldContinuation(frames:readonly Observation[],side:Side){
 if(frames.length!==4||!observedDistantFirstFoldReserve(frames.slice(0,3),side)||!measuredBilateralSource(frames,.93,.065,.12))return false;
 const other=side==='left'?'right':'left',b=frames[2].arms[side]!,p=frames[3].arms[side]!,q=frames[3].arms[other]!;
 return p.projectedElbow<=18&&p.elbow>=115&&p.elbow<=126&&p.image.y>=-.44&&p.image.y<=-.30&&
   p.headScreen>=.46&&p.headScreen<=.60&&p.image.y-b.image.y<=-.17&&
   p.reach-b.reach<=.045&&b.metric.z-p.metric.z<=.055&&q.image.y>=1.40&&q.projectedElbow>=135&&q.metric.z>-.36;
}

/** In a distant near-collinear combination, an actual wrist approach
 * followed by a quiet folded sample may precede a forward opening.
 * A prior independent opposite contact and separated, already low
 * opposite glove are required; a shared estimated depth spike alone
 * cannot make a new attack. */
export function observedDistantStagedReciprocal(frames:readonly Observation[],side:Side,acceptedOtherSourceAt:number|undefined){
 if(frames.length!==4||acceptedOtherSourceAt===undefined||!Number.isFinite(acceptedOtherSourceAt)||frames.some(f=>f.sourceAt===undefined)||!measuredBilateralSource(frames,.96,.065,.12))return;
 const t=frames[3].sourceAt!-acceptedOtherSourceAt;if(t<320||t>480||frames[0].sourceAt!<=acceptedOtherSourceAt)return;
 const other=side==='left'?'right':'left',a=frames[0].arms[side]!,b=frames[1].arms[side]!,c=frames[2].arms[side]!,p=frames[3].arms[side]!,q=frames[0].arms[other]!,v=frames[2].arms[other]!,w=frames[3].arms[other]!;
 const stage=frontalTravel(a,b,q),settle=frontalTravel(b,c,frames[1].arms[other]!),late=frontalTravel(c,p,v),o=frontalTravel(v,w,c),d=frontalTravel(a,p,q);
 if(a.elbow>113||a.projectedElbow>15||a.image.y<-.35||a.image.y>-.23||a.headScreen<.61||a.headScreen>.73||
    b.elbow>114||b.projectedElbow<15||c.elbow>118||c.projectedElbow<18||c.projectedElbow>25||
    p.elbow<126||p.elbow>140||p.projectedElbow<26||p.projectedElbow>34||p.metric.z>-1.28||
    p.image.y<-.44||p.image.y>-.32||Math.abs(p.image.x)>.085||p.headScreen>.65||
    stage.y<.09||stage.h<.08||Math.abs(settle.y)>.07||Math.abs(settle.r)>.05||Math.abs(settle.z)>.06||
    late.e<13||late.r<.18||late.z<.18||late.x>-.025||late.y<-.065||late.y>.055||
    p.projectedElbow-a.projectedElbow<14||d.sh>.12||o.e>9||o.r>.15||o.z>.15||
    frames.some(f=>f.arms[other]!.image.y<.32||f.arms[other]!.headScreen<1.16)||wristGap(frames[3].arms)<.75)return;
 return {rest:c,score:Math.hypot(d.x,d.y,late.r,late.z)};
}

/** Shared geometry for bilateral ordinary-motion proofs at observed
 * source cadence. Never substitute a missing wrist or a guessed elbow. */
function measuredBilateralSource(frames:readonly Observation[],confidence:number,min:number,max:number){
 return sourceTimedFrontalWindow(frames)&&frames.every(f=>BODY_SIDES.every(s=>{
   const a=f.arms[s];return measuredArmGeometry(a)&&a.segments!.confidence>=confidence&&a.screenSpan>=min&&a.screenSpan<=max;
 }));
}
function wristGap(a:Partial<Record<Side,Arm>>){
 const l=a.left!,r=a.right!;return Math.hypot(l.rawWrist!.x-r.rawWrist!.x,l.rawWrist!.y-r.rawWrist!.y)/l.screenSpan;
}
/** Both arms have already lifted above the shoulders; a long overhead
 * follow-through is not a separately observed forward arm pulse. */
export function observedAsymmetricOverheadFinish(frames:readonly Observation[]){
 if(!measuredBilateralSource(frames,.94,.065,.15))return false;
 const a=frames[0].arms,p=frames[frames.length-1].arms,l=frontalTravel(a.left!,p.left!,a.right!),r=frontalTravel(a.right!,p.right!,a.left!);
 return p.left!.elbow>=136&&p.right!.elbow>=136&&Math.max(p.left!.image.y,p.right!.image.y)<=-.55&&
   Math.min(p.left!.image.y,p.right!.image.y)<=-1.0&&Math.min(p.left!.headScreen,p.right!.headScreen)<=.36&&
   wristGap(p)<=.86&&Math.min(l.y,r.y)>=.12&&l.y+r.y>=.50&&Math.max(Math.abs(l.x),Math.abs(r.x))<=.19&&
   Math.max(l.sh,r.sh)<=.18&&Math.min(l.e,r.e)>=6&&(p.left!.image.x*l.sign<=-.45||p.right!.image.x*r.sign<=-.45);
}
/** A strongly crossed wrist and its same-side counterpart rise
 * together in front of the face. Both actual wrist tracks corroborate
 * the joint estimated depth change rather than an independent strike. */
export function observedCrossedOverheadPair(frames:readonly Observation[]){
 if(!measuredBilateralSource(frames,.94,.065,.15))return false;
 const a=frames[0].arms,p=frames[frames.length-1].arms;
 for(const s of BODY_SIDES){
  const o=s==='left'?'right':'left',x=a[s]!,y=p[s]!,q=a[o]!,w=p[o]!,d=frontalTravel(x,y,q),v=frontalTravel(q,w,x);
  if(y.image.x*d.sign<=-.83&&w.image.x*v.sign>=.30&&y.image.y<=-.43&&w.image.y<=-.36&&
     y.headScreen<=.49&&w.headScreen>=.80&&wristGap(p)<=.58&&Math.abs(d.x)<=.15&&Math.abs(v.x)<=.20&&
     d.y>=.13&&v.y>=.04&&d.y+v.y>=.21&&v.y<=.24&&v.h<=.22&&Math.max(d.sh,v.sh)<=.07&&
     x.elbow>=120&&y.elbow>=125&&w.elbow<=138&&w.projectedElbow<=65&&d.z-v.z<=.13&&v.z-d.z<=.13)return true;
 }
 return false;
}
/** Slow synchronous raised long arms below the shoulders. Both actual
 * wrists travel vertically while their estimated forward depth changes
 * with little opening of an already extended elbow. This is not a
 * two-hand attack and is independent of the leg visibility. */
export function observedCloseLongArmLift(frames:readonly Observation[]){
 if(!measuredBilateralSource(frames,.95,.17,.31))return false;
 const a=frames[0].arms,p=frames[frames.length-1].arms,l=frontalTravel(a.left!,p.left!,a.right!),r=frontalTravel(a.right!,p.right!,a.left!);
 return BODY_SIDES.every(s=>a[s]!.elbow>=130&&a[s]!.projectedElbow>=130&&a[s]!.image.y>=.72&&
  p[s]!.elbow>=130&&p[s]!.projectedElbow>=105&&p[s]!.image.y>=.36&&p[s]!.image.y<=.68)&&
   Math.min(l.y,r.y)>=.30&&Math.abs(l.y-r.y)<=.18&&Math.max(Math.abs(l.x),Math.abs(r.x))<=.15&&
   Math.max(l.sh,r.sh)<=.11&&Math.max(l.e,r.e)<=8&&Math.min(l.z,r.z)>=.23&&Math.abs(l.z-r.z)<=.31;
}
/** Close folded hands converge in the image at chest/face height while
 * both actual elbows fold and depth retreats. No stationary hand can
 * masquerade as the counterpart; neither new strike is justified. */
export function observedCloseClapFinish(frames:readonly Observation[]){
 if(!measuredBilateralSource(frames,.91,.17,.30))return false;
 const a=frames[0].arms,p=frames[frames.length-1].arms,l=frontalTravel(a.left!,p.left!,a.right!),r=frontalTravel(a.right!,p.right!,a.left!);
 return BODY_SIDES.every(s=>p[s]!.elbow<=116&&p[s]!.projectedElbow<=50&&Math.abs(p[s]!.image.y)<=.18&&p[s]!.headScreen>=.40&&p[s]!.headScreen<=.80)&&
   wristGap(p)<=.30&&wristGap(a)-wristGap(p)>=.30&&Math.min(l.x,r.x)>=.14&&Math.max(Math.abs(l.y),Math.abs(r.y))<=.11&&
   Math.max(l.z,r.z)<=-.06&&Math.max(l.r,r.r)<=-.04&&Math.max(l.e,r.e)<=-4&&Math.max(l.sh,r.sh)<=.045;
}

/** Monocular depth can move both wrists while the actual picture stays still.
 * Use model-estimated metric arm geometry and shoulder-relative projected motion
 * as a second opinion. Metric landmarks are estimates, not a depth sensor.
 * Legacy pose samples without metric data continue to use the original rules. */
export class ArmMotionEvidence {
  private history:Observation[]=[];
  private transportHistory:Observation[]=[];
  private waveHistory:Observation[]=[];
  private skipProofHistory:Observation[]=[];
  private priorGapBorderVeto:Partial<Record<Side,boolean>>={};
  private readonly profileStraight=new ProfileStraightCue();
  private used: Partial<Record<Side,{at:number;rest:Arm;strike?:Arm;quietSince?:number;returnPeak?:Arm;returnPeakLast?:number;returnPeakSourceLast?:number;mediumReturn?:boolean;fastClose?:true;fastCloseSourceAt?:number;pairedParry?:true;observedReciprocal?:true;observedFrontal?:true;acceptedSingle?:true;ordinaryTransport?:true;rowTransport?:true;nearCadenceSourceAt?:number}>>={};
  private start=-Infinity;
  private lastHit?:{side:Side;at:number;score:number;single?:boolean;kind?:string;sourceAt?:number};
  private shieldUntil=-Infinity;
  private exerciseUntil=-Infinity;
  private lowExerciseUntil=-Infinity;
  private lowVerticalHistory:LowExerciseSample[]=[];
  private partialLiftHistory:PartialLiftFrame[]=[];
  private partialLiftUntil:Partial<Record<Side,number>>={};
  private arms:Record<Side,Evidence>={left:empty(),right:empty()};
  private references:Partial<Record<Side,Arm>>={};
  private strikePeaks:Partial<Record<Side,Arm>>={};
  private anchors:Partial<Record<Side,Arm>>={};
  private compactRestart:Partial<Record<Side,true>>={};
  private pending:Partial<Record<Side,{start:number;at:number;peak:number;best:Evidence;arm:Arm;rest:Arm;low:Arm;lowAt:number;bodyDrive?:{arm:Arm;at:number};openDrive?:{arm:Arm;at:number}}>>={};
  available=false;
  private closeMode=false;
  private pushAligned=false;
  private observedPush=false;
  private currentSourceAt?:number;
  private currentSourceInvalid=false;
  private modeSamples:number[]=[];
  private modeDecided=false;
  get usesCloseRest(){return this.closeMode;}
  constructor(private readonly closeCandidate=false,private readonly teacher?:MotionTeacher){}
  reset(){this.profileStraight.reset();this.history=[];this.skipProofHistory=[];this.priorGapBorderVeto={};this.transportHistory=[];this.waveHistory=[];this.used={};this.arms={left:empty(),right:empty()};this.references={};this.strikePeaks={};this.anchors={};this.compactRestart={};this.pending={};this.closeMode=false;this.modeSamples=[];this.modeDecided=false;this.available=false;this.start=-Infinity;this.lastHit=undefined;this.shieldUntil=-Infinity;this.exerciseUntil=-Infinity;this.lowExerciseUntil=-Infinity;this.lowVerticalHistory=[];this.partialLiftHistory=[];this.partialLiftUntil={};this.pushAligned=false;this.observedPush=false;}
  update(sample:PoseSample,now:number,trackingReturn?:Record<Side,boolean>){
    this.arms={left:empty(),right:empty()};this.references={};this.strikePeaks={};this.pushAligned=false;this.observedPush=false;this.priorGapBorderVeto={};
    this.currentSourceAt=typeof sample.observationTime==='number'&&Number.isFinite(sample.observationTime)?sample.observationTime:undefined;this.currentSourceInvalid=!!sample.observationTimeInvalid||sample.observationTime!==undefined&&!Number.isFinite(sample.observationTime);
    if(this.currentSourceInvalid)for(const side of BODY_SIDES)if(this.used[side]){delete this.used[side]!.fastClose;delete this.used[side]!.nearCadenceSourceAt;}
    this.available=!!sample.worldJoints||!!sample.metricExpected||this.available;
    const metric=sample.worldJoints, image=sample.joints;
    if(!metric){this.clearReturnPeaks();this.profileStraight.reset();this.lowVerticalHistory=[];this.partialLiftHistory=[];this.partialLiftUntil={};this.history=[];this.skipProofHistory=[];this.transportHistory=[];this.waveHistory=[];this.anchors={};this.pending={};this.start=-Infinity;return;}
    const reliable=(n:keyof typeof metric)=>Number.isFinite(metric[n]?.confidence)&&metric[n].confidence>=.45
      &&Object.values(metric[n].raw).every(Number.isFinite);
    if(!BODY_SIDES.every(s=>reliable(`${s}_shoulder`)&&bodyPointVisible(image[`${s}_shoulder`],.5))){
      this.clearReturnPeaks();this.profileStraight.reset();this.lowVerticalHistory=[];this.partialLiftHistory=[];this.partialLiftUntil={};this.history=[];this.skipProofHistory=[];this.transportHistory=[];this.waveHistory=[];this.anchors={};this.pending={};this.start=-Infinity;return;
    }
    const span=dist(metric.left_shoulder.raw,metric.right_shoulder.raw);
    const physicalAspect=sample.imageAspect&&Number.isFinite(sample.imageAspect)?Math.max(.3,Math.min(3.5,sample.imageAspect)):undefined;
    // The close-range trajectory strategy is enabled only in upper mode
    // and only after an adequately sized front/oblique camera observation.
    // Hold the choice for the tracking session; never swap mid-punch.
    if(this.closeCandidate&&!this.modeDecided&&physicalAspect){
      const l=image.left_shoulder.raw,r=image.right_shoulder.raw,n=image.nose.raw;
      const apparent=Math.hypot((l.x-r.x)*physicalAspect,l.y-r.y);
      const face=(l.y+r.y)*.5-n.y;
      const good=bodyPointVisible(image.nose,.5)&&face>.075&&apparent>.18;
      this.modeSamples.push(good?1:0);
      if(this.modeSamples.length>=3){
        this.closeMode=this.modeSamples.filter(Boolean).length>=2;this.modeDecided=true;
        // Do not mix normalized samples from the two coordinate strategies.
        if(this.closeMode){this.lowVerticalHistory=[];this.partialLiftHistory=[];this.partialLiftUntil={};this.history=[];this.skipProofHistory=[];this.transportHistory=[];this.waveHistory=[];this.start=-Infinity;this.anchors={};this.pending={};}
      }
    }
    const aspect=this.closeMode?(physicalAspect??1):1;
    const screenSpan=Math.hypot((image.left_shoulder.raw.x-image.right_shoulder.raw.x)*aspect,image.left_shoulder.raw.y-image.right_shoulder.raw.y);
    const ls=image.left_shoulder.raw,rs=image.right_shoulder.raw,nose=image.nose.raw;
    const px=(ls.x-rs.x)*(physicalAspect??1),py=ls.y-rs.y,visibleWidth=Math.hypot(px,py);
    // Only substitute an anatomical bent rest for ambiguous raw depth when
    // the head and both shoulders are actually large and frontal enough.
    const centerX=(ls.x+rs.x)*.5;
    const rearmQuality=!!physicalAspect&&centerX>=.25&&centerX<=.68&&visibleWidth>=(this.closeCandidate ? .16 : .20)&&Math.abs(px)>=.85*visibleWidth&&
      bodyPointVisible(image.nose,.55)&&(ls.y+rs.y)*.5-nose.y>.055&&
      Math.abs(nose.x-(ls.x+rs.x)*.5)*physicalAspect<.28*visibleWidth;
    const profileSide=!this.closeMode&&!this.teacher?this.profileStraight.update(sample,now,screenSpan<.045):undefined;
    if(span<.12||span>.8||screenSpan<.045){
      this.clearReturnPeaks();
      if(profileSide&&span>=.12&&span<=.8)this.arms[profileSide]={eligible:true,forward:false,depth:0,score:1,kind:'punch',straightConfirmed:true};
      this.lowVerticalHistory=[];this.partialLiftHistory=[];this.partialLiftUntil={};this.history=[];this.skipProofHistory=[];this.transportHistory=[];this.waveHistory=[];this.anchors={};this.pending={};this.start=-Infinity;return;
    }
    const arms={} as Record<Side,Arm>;
    const axis=sub(metric.left_shoulder.raw,metric.right_shoulder.raw);
    const h=Math.hypot(axis.x,axis.z);
    if(h<.10){this.clearReturnPeaks();this.lowVerticalHistory=[];this.partialLiftHistory=[];this.partialLiftUntil={};this.history=[];this.skipProofHistory=[];this.transportHistory=[];this.waveHistory=[];this.anchors={};this.pending={};this.start=-Infinity;return;}
    const ax=axis.x/h,az=axis.z/h;

    for(const s of BODY_SIDES){
      const shoulder=`${s}_shoulder` as const,elbow=`${s}_elbow` as const,wrist=`${s}_wrist` as const;
      if(!reliable(elbow)||!reliable(wrist)||!bodyPointVisible(image[wrist],.45)||!bodyPointVisible(image[elbow],.40))continue;
      const sh=metric[shoulder].raw,el=metric[elbow].raw,w=metric[wrist].raw;
      const a=angle(sh,el,w);
      if(!Number.isFinite(a))continue;
      const offset=sub(w,sh,span);
      const imagePoint=(n:typeof shoulder|typeof elbow|typeof wrist)=>({x:image[n].raw.x*(physicalAspect??1),y:image[n].raw.y,z:0});
      const projectedElbow=angle(imagePoint(shoulder),imagePoint(elbow),imagePoint(wrist));
      arms[s]={metric:{x:offset.x*ax+offset.z*az,y:offset.y,z:offset.z*ax-offset.x*az},image:{x:(image[wrist].raw.x-image[shoulder].raw.x)*aspect/screenSpan,
        y:(image[wrist].raw.y-image[shoulder].raw.y)/screenSpan},
        elbowImage:{x:(image[elbow].raw.x-image[shoulder].raw.x)*aspect/screenSpan,y:(image[elbow].raw.y-image[shoulder].raw.y)/screenSpan},
        headScreen:bodyPointVisible(image.nose,.45)?Math.hypot((image[wrist].raw.x-image.nose.raw.x)*aspect,image[wrist].raw.y-image.nose.raw.y)/screenSpan:Infinity,
        borderY:image[wrist].raw.y,elbow:a,projectedElbow,reach:dist(w,sh)/span,screenSpan,rearmQuality,
        rawWrist:{x:image[wrist].raw.x*aspect,y:image[wrist].raw.y},
        rawShoulder:{x:image[shoulder].raw.x*aspect,y:image[shoulder].raw.y},
        segments:{upper:dist(sh,el)/span,fore:dist(el,w)/span,confidence:Math.min(image[wrist].confidence,image[elbow].confidence,metric[wrist].confidence,metric[elbow].confidence)},
        hipImage:reliable(`${s}_hip`)&&bodyPointVisible(image[`${s}_hip`],.65)&&metric[`${s}_hip`].confidence>=.65
          ?{x:(image[wrist].raw.x-image[`${s}_hip`].raw.x)*(physicalAspect??1)/screenSpan,y:(image[wrist].raw.y-image[`${s}_hip`].raw.y)/screenSpan}:undefined,
        seatedThigh:reliable(`${s}_hip`)&&reliable(`${s}_knee`)&&bodyPointVisible(image[`${s}_hip`],.65)&&bodyPointVisible(image[`${s}_knee`],.65)&&metric[`${s}_hip`].confidence>=.65&&metric[`${s}_knee`].confidence>=.65&&
          seatedThighProof(sh,metric[`${s}_hip`].raw,metric[`${s}_knee`].raw)?true:undefined};
    }
    if(!this.closeMode){
      const previous=this.history[this.history.length-1];
      if(previous)for(const side of BODY_SIDES){
        const other=side==='left'?'right':'left';
        if(arms[side]&&collapsedArmAssociation(arms[side],previous.arms[side],arms[other],now-previous.at))
          delete arms[side];
      }
    }
    if(this.history.length&&now-this.history[this.history.length-1].at>=180)this.reset();
    this.available=true;
    if(!Number.isFinite(this.start))this.start=now;
    const sideStepWindow=this.history.slice(-4); // one actual arm-absent sample may be just outside the normal candidate window
    this.history=this.history.filter(h=>now-h.at<=260);
    // Experimental veto-only observed history. Preserve earlier measured
    // counterpart geometry, not guessed missing joints, for a limited
    // final non-strike proof. Never read this history to authorize a hit.
    if(!this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&this.currentSourceAt!==undefined&&(arms.left||arms.right)){
      const prev=this.skipProofHistory[this.skipProofHistory.length-1];
      // Compute a veto-only snapshot before the ordinary gap clear. The
      // previous paired observations remain current measurements, not a
      // fabricated arm at the missing endpoint.
      if(prev&&this.currentSourceAt-prev.sourceAt!>125&&this.currentSourceAt-prev.sourceAt!<=145&&now-prev.at<=140)
        for(const side of BODY_SIDES)this.priorGapBorderVeto[side]=observedPriorGapBorderRetreat([...this.skipProofHistory.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms:{...arms}}],side);

      if(prev&&(now-prev.at>140||this.currentSourceAt-prev.sourceAt!>125||this.currentSourceAt<=prev.sourceAt!))this.skipProofHistory=[];
      this.skipProofHistory=this.skipProofHistory.filter(h=>now-h.at<=330);
      this.skipProofHistory.push({at:now,sourceAt:this.currentSourceAt,arms:{...arms}});
    }else this.skipProofHistory=[];
    // Separate longer observed history for the final upper-only veto.
    // Ordinary recognition windows above remain byte-for-byte unchanged.
    if(this.closeMode&&this.closeCandidate&&!this.teacher){
      this.transportHistory=this.transportHistory.filter(h=>now-h.at<=315);
      this.transportHistory.push({at:now,sourceAt:this.currentSourceInvalid?undefined:this.currentSourceAt,sourceInvalid:this.currentSourceInvalid,arms});
    }else this.transportHistory=[];
    // A short, exclusively measured non-close reciprocal-wave history.
    if(!this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&this.currentSourceAt!==undefined&&arms.left&&arms.right){
      this.waveHistory=this.waveHistory.filter(h=>now-h.at<=325);
      this.waveHistory.push({at:now,sourceAt:this.currentSourceAt,arms});
    }else this.waveHistory=[];
    // A separate bounded window covers slower bilateral conditioning
    // cycles. Only genuine consecutive bilateral observations are retained.
    if(!arms.left||!arms.right)this.lowVerticalHistory=[];
    else{
      const prev=this.lowVerticalHistory[this.lowVerticalHistory.length-1];
      if(prev&&(now<=prev.at||now-prev.at>150))this.lowVerticalHistory=[];
      this.lowVerticalHistory=this.lowVerticalHistory.filter(f=>now-f.at<=760);
      this.lowVerticalHistory.push({at:now,left:arms.left,right:arms.right});
    }
    // Keep corroborating weak wrist observations separate from Arm. They
    // can veto a measured synchronized lift, never supply attack geometry.
    const liftHands={} as Partial<Record<Side,PartialLiftHand>>;
    for(const side of BODY_SIDES){
      const wrist=`${side}_wrist` as const,shoulder=`${side}_shoulder` as const,elbow=`${side}_elbow` as const;
      if(!bodyPointVisible(image[wrist],.39)||!Number.isFinite(metric[wrist].confidence)||
        metric[wrist].confidence<.39||!Object.values(metric[wrist].raw).every(Number.isFinite))continue;
      liftHands[side]={y:image[wrist].raw.y-image[shoulder].raw.y,
        metricY:(metric[wrist].raw.y-metric[shoulder].raw.y)/span,
        confidence:Math.min(image[wrist].confidence,metric[wrist].confidence),
        elbowY:arms[side]&&bodyPointVisible(image[elbow],.8)?image[elbow].raw.y-image[shoulder].raw.y:undefined};
    }
    if(liftHands.left&&liftHands.right){
      const last=this.partialLiftHistory[this.partialLiftHistory.length-1];
      if(last&&(now<=last.at||now-last.at>100))this.partialLiftHistory=[];
      this.partialLiftHistory=this.partialLiftHistory.filter(f=>now-f.at<=210);
      this.partialLiftHistory.push({at:now,span:Math.hypot(ls.x-rs.x,ls.y-rs.y),left:liftHands.left,right:liftHands.right});
      for(const side of BODY_SIDES){
        const other=side==='left'?'right':'left';
        if(!arms[side]||arms[other])continue;
        const start=this.partialLiftHistory.findIndex((_,i)=>partialBilateralLiftProof(this.partialLiftHistory.slice(i),side));
        if(start<0)continue;
        this.partialLiftUntil[side]=now+140;
        // This is an occupied physical excursion, not a hit. An actual
        // observed return is needed before considering a new strike.
        const rest=this.history.find(f=>f.at===this.partialLiftHistory[start].at)?.arms[side];
        if(rest&&!this.used[side])this.used[side]={at:now,rest,strike:arms[side]};
        delete this.pending[side];
      }
    }else this.partialLiftHistory=[];
    const lowVertical=bilateralLowVerticalProof(this.lowVerticalHistory);
    // Opening both arms laterally/overhead (jumping jacks, stretching)
    // is not a punch, even if one wrist has a large Z estimation change.
    if(arms.left&&arms.right){
      const l=arms.left,r=arms.right;
      // Simultaneous projected height matters as well as model depth. A
      // staggered guard and a single sweeping arm can produce nearly equal
      // metric extension on both sides while only one fist is actually out.
      this.pushAligned=Math.abs(l.image.y-r.image.y)<=.55;
      const sign=Math.sign(image.left_shoulder.raw.x-image.right_shoulder.raw.x);
      const wide=l.image.x*sign>.72&&r.image.x*sign<-.72&&Math.abs(l.image.y-r.image.y)<.65;
      const overhead=l.image.y<-1.05&&r.image.y<-1.05&&Math.abs(l.image.y-r.image.y)<.65;
      // A shoulder press starts below the existing overhead threshold:
      // both elbows are flared and rising at shoulder level while both
      // wrists are already up. Use BOTH arm geometries, not a one-arm
      // velocity veto (a genuine high punch may use one raised elbow).
      if(wide||overhead||raisedElbowExercise(l,r,sign))this.exerciseUntil=now+330;
      // A bent-over row / lifting from the floor is neither a jab nor
      // an uppercut when BOTH gloves remain near or below the pelvis.
      // Only use observed hips (never inferred, out-of-frame seated hips).
      // This veto is for arm strikes only; slipping and ducking remain free.
      if(BODY_SIDES.every(side=>reliable(`${side}_hip`)&&bodyPointVisible(image[`${side}_hip`],.55))){
        if(bentLowExercise([metric.left_hip.raw,metric.right_hip.raw],
          [metric.left_shoulder.raw,metric.right_shoulder.raw],[metric.left_wrist.raw,metric.right_wrist.raw],span))
          this.lowExerciseUntil=now+130;
      }
    }
    // Bilateral high cover: two hands simultaneously move up toward the face,
    // not straight out from it. Keep the veto through the end of the motion.
    if(arms.left&&arms.right&&arms.left.headScreen<.42&&arms.right.headScreen<.42&&arms.left.image.y<-.28&&arms.right.image.y<-.28){
      for(const h of this.history.filter(h=>now-h.at>=90&&now-h.at<=260)){
        if(!h.arms.left||!h.arms.right)continue;
        const ly=h.arms.left.image.y-arms.left.image.y,ry=h.arms.right.image.y-arms.right.image.y;
        if(ly>.20&&ry>.20&&Math.abs(ly-ry)<.19)this.shieldUntil=now+180;
      }
    }
    // A measured independent two-palm extension is not a high guard raise.
    // The strong proof admits the specific motion even when the generic
    // bilateral exercise or face-cover veto would intercept it.
    const frontalFrames=[...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}];
    const dailyFrames=[...this.history.slice(-4),{at:now,sourceAt:this.currentSourceAt,arms}];
    // Preserve only the already-observed counterpart samples for an
    // active non-strike object episode. The ordinary recognition history
    // still clears an unobserved limb below. No missing limb is invented.
    const rowFrames=BODY_SIDES.some(side=>this.used[side]?.rowTransport===true)?
      frontalFrames.map(f=>({...f,arms:{...f.arms}})):[];
    const crossedDown=!this.teacher&&!this.currentSourceInvalid&&[3,4].some(n=>observedCrossedDownVeto(dailyFrames.slice(-n))||observedLowCrossedRelease(dailyFrames.slice(-n)));
    const bilateralDaily=!this.teacher&&!this.currentSourceInvalid&&[3,4].some(n=>{
      const f=dailyFrames.slice(-n);
      return observedLongArmsBodyRiseVeto(f)||observedSynchronizedLongRaiseVeto(f)||observedHighCurlFinishVeto(f)||observedOverheadBallRaise(f)||observedLowClapCover(f)||observedAsymmetricOverheadFinish(f)||observedCrossedOverheadPair(f)||observedCloseLongArmLift(f)||observedCloseClapFinish(f)||observedDistantHangingTurn(f);
    });
    if(!bilateralDaily&&!crossedDown&&!this.teacher&&!this.currentSourceInvalid&&now-this.start>=250&&now>=this.lowExerciseUntil&&
      BODY_SIDES.every(s=>!this.used[s]&&now>=(this.partialLiftUntil[s]??-Infinity))){
      const proven=observedFrontalPushProof(frontalFrames)??observedFrontalPushProof(frontalFrames.slice(-3));
      if(proven){
        this.pushAligned=true;this.observedPush=true;
        for(const s of BODY_SIDES){
          this.arms[s]={eligible:true,forward:true,depth:proven.depth,score:proven.score,kind:'punch'};
          this.references[s]=proven.rest[s];this.strikePeaks[s]=arms[s];delete this.pending[s];
        }
        this.history.push({at:now,sourceAt:this.currentSourceAt,arms});return;
      }
    }
    const frontalPushPreparing=!this.teacher&&!this.currentSourceInvalid&&
      (observedBilateralPushPreparation(frontalFrames)||observedBilateralPushPreparation(frontalFrames.slice(-3)));
    const circleHistory=[...this.history,{at:now,arms}];
    const staggeredCircle=!this.closeMode&&!!arms.left&&!!arms.right&&
      Math.abs(arms.left.image.y-arms.right.image.y)>.60&&Math.abs(arms.left.image.y-arms.right.image.y)<1.10&&
      BODY_SIDES.every(side=>Math.abs(arms[side].image.x)>.97&&Math.abs(arms[side].metric.x)>.83&&arms[side].elbow>=115)&&
      circleHistory.some((_,i)=>{
      const suffix=circleHistory.slice(i);
      return suffix.length>=4&&suffix.every(f=>!!f.arms.left&&!!f.arms.right)&&
        staggeredLateralCircleProof(suffix.map(f=>({at:f.at,left:f.arms.left!,right:f.arms.right!})),Math.sign(ls.x-rs.x));
    });
    // Both wrist identities participated in the same tether observation.
    // Keep a stationary counterpart from consuming the noisy metric pulse
    // when the more obviously mistracked wrist is rejected.
    const tetherReserved=new Set<Side>();
    if(!this.currentSourceInvalid)for(const side of BODY_SIDES){
      if(this.used[side])continue;
      const tether=crossedStretchTether([...sideStepWindow,{at:now,sourceAt:this.currentSourceAt,arms}],side);
      if(!tether)continue;
      const opposite:Side=side==='left'?'right':'left';
      for(const [hand,rest] of [[side,tether.rest],[opposite,tether.otherRest]] as const){
        if(!this.used[hand])this.used[hand]={at:now,rest,strike:arms[hand]};
        delete this.pending[hand];tetherReserved.add(hand);
      }
    }
    for(const s of BODY_SIDES){
      const a=arms[s];if(!a){delete this.compactRestart[s];if(this.used[s]){delete this.used[s]!.returnPeak;delete this.used[s]!.returnPeakLast;delete this.used[s]!.returnPeakSourceLast;delete this.used[s]!.fastClose;delete this.used[s]!.nearCadenceSourceAt;}for(const h of this.history)delete h.arms[s];delete this.anchors[s];delete this.pending[s];continue;}
      const movement=(p:Arm,q:Arm)=>Math.hypot(
        Math.hypot(p.image.x-q.image.x,p.image.y-q.image.y),
        dist(p.metric,q.metric)*.75);
      // Anchor each hand to a measured resting pose. Follow slow stance
      // changes only after a sustained quiet hold, never during a swing.
      const quietHistory=this.history.filter(h=>now-h.at<=185&&h.arms[s]);
      const q0=quietHistory[0]?.arms[s];
      const sparseHistory=this.history.slice(-2);
      const sparseQuiet=sparseHistory.length===2&&sparseHistory.every(h=>!!h.arms[s])&&
        sparseRestCadence([...sparseHistory.map(h=>h.at),now],this.closeMode)&&
        a.elbow<=112&&sparseHistory.every(h=>h.arms[s]!.elbow<=112&&movement(a,h.arms[s]!)<.22)&&
        movement(sparseHistory[0].arms[s]!,sparseHistory[1].arms[s]!)<.22;
      const midQuiet=this.closeMode&&midCadenceCompactRest([...this.history.slice(-2).map(f=>({at:f.at,arm:f.arms[s]})),{at:now,arm:a}],now);
      const quiet=midQuiet||sparseQuiet||!!q0&&quietHistory.length>=3&&now-quietHistory[0].at>=115
        &&(a.elbow<120||a.image.y>.45&&a.metric.y>.35)&&quietHistory.every(h=>movement(h.arms[s]!,q0)<.22)&&movement(a,q0)<.22;
      if(this.closeMode){
        if(!this.anchors[s]&&quiet)this.anchors[s]=a;
        else if(quiet&&!this.used[s]&&!this.pending[s]&&now-(this.lastHit?.at??-Infinity)>280)this.anchors[s]=a;
      }
      const anchor=this.closeMode?this.anchors[s]:a;
      const used=this.used[s];
      if(tetherReserved.has(s))continue;
      if(!this.closeCandidate&&!this.teacher&&!this.currentSourceInvalid&&
        (observedDistantArmIdentityBreak(frontalFrames.slice(-3),s)||
          observedDistantSeatedAssociationRise([...sideStepWindow.slice(-3),
          {at:now,sourceAt:this.currentSourceAt,sourceInvalid:this.currentSourceInvalid,arms}],s))){
        // A proved association contradiction also interrupts a pending
        // return reservation; do not let that old identity rearm a strike.
        this.used[s]={at:now,rest:frontalFrames[frontalFrames.length-3].arms[s]!,strike:a};
        delete this.pending[s];delete this.anchors[s];delete this.compactRestart[s];continue;
      }
      if(!used&&!this.teacher&&!this.currentSourceInvalid&&(observedRapidArmAssociationVeto(frontalFrames.slice(-3),s)||observedAssociationCollapse(frontalFrames,s)||observedWeakAssociationDiscontinuity(frontalFrames,s)||observedWeakSparseReassignment(frontalFrames,s)||observedUnstableForegroundArm(frontalFrames,s))){
        // Occupied unreliable excursion, not an accepted hit. Require an
        // observed return before reusing the same arm.
        this.used[s]={at:now,rest:frontalFrames[frontalFrames.length-3].arms[s]!,strike:a};
        delete this.pending[s];continue;
      }
      if(!used&&!this.teacher&&!this.currentSourceInvalid){
        const heldOtherSweep=!this.closeMode?(observedDistantHeldOtherSweep(frontalFrames,s)??observedDistantCompactFaceLift(frontalFrames,s)??observedDistantLowCrossedPalmRise(frontalFrames,s)):undefined;
        if(heldOtherSweep){this.used[s]={at:now,rest:heldOtherSweep,strike:a};delete this.pending[s];continue;}
        if(!this.closeMode&&(observedDistantPairedHighLift(frontalFrames,s)||observedDistantPairedHighLift(frontalFrames,s==='left'?'right':'left'))){this.used[s]={at:now,rest:frontalFrames[0].arms[s]!,strike:a};delete this.pending[s];continue;}
        // Same four actual source observations, before the wall-window trim.
        // A delayed but measured fourth observation may be 267ms apart in
        // wall time; source timing and measuredDelivery still bound the veto.
        const foldedReturn=[...sideStepWindow.slice(-3),{at:now,sourceAt:this.currentSourceAt,sourceInvalid:this.currentSourceInvalid,arms}];
        if(observedFoldedCrossDownRelease(foldedReturn,s)){this.used[s]={at:now,rest:foldedReturn[0].arms[s]!,strike:a};delete this.pending[s];continue;}
        const daily=[3,4,5].map(n=>dailyFrames.slice(-n)).find(f=>
          !this.closeMode&&observedDistantLowTransition(f,s)||observedSideLiftArcVeto(f,s)||observedDistantOutwardFaceArc(f,s)||observedDistantHangingFoldRaise(f,s)||observedUnilateralVerticalGesture(f,s)||observedVerticalFoldPlateau(f,s)||observedStationaryOppositeChestCross(f,s)||observedCloseFoldedFaceSwipe(f,s)||observedCloseFoldedOutwardLowering(f,s)||observedPairedCompactLateralGesture(f,s)||observedPairedChestReleaseCross(f,s)||observedFoldedCrossDownRelease(f,s)||observedDistantLowChestPreparation(f,s)||observedDistantSettlingWave(f,s)||observedCloseOutwardWaveReturn(f,s)||observedDistantWaveLowering(f,s)||observedDistantHighReachFold(f,s)||observedDistantHangingTurn(f)||observedCasualFoldedGestureVeto(f,s)||this.closeMode&&(observedCloseCasualCross(f,s)||observedCloseHighArcReturn(f,s))||observedCrossedCoverFinishVeto(f,s)||
          observedCrossedDownVeto(f)||observedLowCrossedRelease(f)||
          observedLongArmsBodyRiseVeto(f)||observedSynchronizedLongRaiseVeto(f)||observedHighCurlFinishVeto(f)||observedOverheadBallRaise(f)||observedLowClapCover(f)||observedAsymmetricOverheadFinish(f)||observedCrossedOverheadPair(f)||observedCloseLongArmLift(f)||observedCloseClapFinish(f));
        if(daily){this.used[s]={at:now,rest:daily[0].arms[s]!,strike:a};delete this.pending[s];continue;}
        const pendingRest=this.pending[s]?.rest;
        if(pendingRest&&(observedLateCrossedRestVeto(pendingRest,dailyFrames.slice(-3),s)||this.closeMode&&observedCloseLateCrossRest(pendingRest,dailyFrames.slice(-3),s))){
          delete this.pending[s];continue;
        }
      }
      if(!used&&this.closeCandidate&&!this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&(observedDistantSideLeanBalance(frontalFrames,s)||observedDistantEarlySideLeanBalance(frontalFrames,s)||observedDistantEarlySideLeanBalance(frontalFrames,s==='left'?'right':'left'))){
        this.used[s]={at:now,rest:frontalFrames[0].arms[s]!,strike:a};delete this.pending[s];continue;
      }
      if(!used&&this.closeMode&&!this.currentSourceInvalid){
        const arc=this.pending[s];
        if(!this.teacher&&arc&&(arc.best.kind==='hook'&&observedPairedLowPalmRelease([...sideStepWindow.slice(-4),{at:now,sourceAt:this.currentSourceAt,arms}],s,arc.arm,arc.rest)||arc.best.kind==='punch'&&observedSparseFaceToChestSettle([...sideStepWindow.slice(-4),{at:now,sourceAt:this.currentSourceAt,arms}],s,arc.arm,arc.rest))){
          this.used[s]={at:now,rest:arc.rest,strike:arc.arm};delete this.pending[s];continue;
        }
        if(!this.teacher&&arc&&(observedSparseOuterArcReturn([...sideStepWindow.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s,arc.arm,arc.rest)||arc.best.kind==='uppercut'&&observedSeatedVerticalFoldLift([...sideStepWindow.slice(-4),{at:now,sourceAt:this.currentSourceAt,arms}],s,arc.arm,arc.rest))){
          this.used[s]={at:now,rest:arc.rest,strike:arc.arm};delete this.pending[s];continue;
        }
        if(!this.teacher&&observedSparseLapReturn(frontalFrames,s)){this.used[s]={at:now,rest:frontalFrames[0].arms[s]!,strike:a};delete this.pending[s];continue;}
        const lowRise=!this.teacher&&closeLowSynchronizedRise([...this.history.slice(-4),{at:now,sourceAt:this.currentSourceAt,arms}],s);
        if(lowRise){this.used[s]={at:now,rest:lowRise,strike:a};delete this.pending[s];continue;}
        const release=isolatedDownwardRelease([...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s);
        if(release){this.used[s]={at:now,rest:release,strike:a};delete this.pending[s];continue;}
      }
      if(used?.acceptedSingle&&used.strike&&this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&now-used.at>=240&&
        (this.lastHit?.side===s&&this.lastHit.at===used.at&&this.lastHit.kind==='punch'&&observedCloseShallowGuardReturn(used.strike,frontalFrames.slice(-4),s,this.lastHit.sourceAt)||observedCloseImageReturn(used.strike,frontalFrames,s)||observedCloseImageReturn(used.strike,frontalFrames.slice(-3),s)||observedCloseTransverseReturn(used.strike,frontalFrames,s)||observedCloseObliquePadReturn(used.strike,frontalFrames.slice(-3),s))){
        delete this.used[s];this.anchors[s]=a;delete this.pending[s];continue;
      }
      if(used?.observedFrontal&&used.strike&&now-used.at>=240&&!this.currentSourceInvalid&&
        (observedFrontalReturnProof(used.strike,frontalFrames,s)||observedFrontalReturnProof(used.strike,frontalFrames.slice(-3),s)||this.closeMode&&(observedCloseReciprocalReturn(used.strike,frontalFrames,s)||observedCloseReciprocalReturn(used.strike,frontalFrames.slice(-3),s)))){
        delete this.used[s];this.anchors[s]=a;delete this.pending[s];continue;
      }
      if(used?.acceptedSingle&&used.nearCadenceSourceAt!==undefined&&used.strike&&this.closeCandidate&&!this.closeMode&&!this.teacher&&!this.currentSourceInvalid){
        const prev=this.history[this.history.length-1];
        if(!nearCadenceProvenanceContinuation(prev,{at:now,sourceAt:this.currentSourceAt,sourceInvalid:this.currentSourceInvalid,arms},s))
          delete used.nearCadenceSourceAt;
        else if(observedNearCadenceCompactReturn(frontalFrames.slice(-3),s,used.strike,used.nearCadenceSourceAt,used.at)){
          delete this.used[s];delete this.pending[s];delete this.references[s];continue;
        }
      }
      if(used){
        // Only a previously ACCEPTED single close strike can reserve
        // this exceptional two-pulse path. No guard/exercise reservation,
        // personalized model or missing observation can create it.
        if(this.closeMode&&used.fastClose&&used.strike&&!this.teacher&&!this.currentSourceInvalid&&
          this.lastHit?.side===s&&this.lastHit.at===used.at&&now-used.at<=230&&
          now>=this.shieldUntil&&now>=this.lowExerciseUntil&&!lowVertical&&!this.isBilateralExercise(now)&&
          now>=(this.partialLiftUntil[s]??-Infinity)){
          const observed=[...this.history.slice(-5),{at:now,sourceAt:this.currentSourceAt,arms}];
          const frames=[observed.slice(-5),observed,observed.slice(-4)].find(f=>
            (f.length!==4||this.history.every(h=>h.at<=used.at||h.at>=f[0].at))&&
            fastCloseRepeatProof(used.strike!,used.at,used.fastCloseSourceAt,f,s));
          if(frames){
            const lateGap=frames.length===4&&frames[3].sourceAt!==undefined&&frames[2].sourceAt!==undefined&&frames[3].sourceAt!-frames[2].sourceAt!>=62;
            const rest=frames[frames.length-(lateGap?2:3)].arms[s]!;
            this.arms[s]={eligible:true,forward:false,depth:0,score:movement(a,rest),kind:'punch',
              straightConfirmed:true,sparseKindConfirmed:true,fastRepeatOf:used.at};
            this.references[s]=rest;this.strikePeaks[s]=a;
            continue;
          }
        }
        // Only accepted single-arm hits may acquire a peak; vetoed
        // exercises, bilateral pushes and missing samples cannot do so.
        if(used.returnPeak&&used.returnPeakLast!==undefined){
          const gap=now-used.returnPeakLast;
          const sourceGap=this.currentSourceAt!==undefined&&used.returnPeakSourceLast!==undefined?
            this.currentSourceAt-used.returnPeakSourceLast:undefined;
          const sourceValid=!this.currentSourceInvalid&&
            (sourceGap===undefined?this.currentSourceAt===used.returnPeakSourceLast:
              Number.isFinite(sourceGap)&&sourceGap>=10&&sourceGap<=85&&Math.abs(sourceGap-gap)<=40);
          if(gap<10||gap>75||!sourceValid){
            delete used.returnPeak;delete used.returnPeakLast;delete used.returnPeakSourceLast;
          }else{
            used.returnPeakLast=now;used.returnPeakSourceLast=this.currentSourceAt;
            if(gap>45||sourceGap!==undefined&&sourceGap>55)used.mediumReturn=true;
            const p=used.returnPeak;
            if(now-used.at<=160&&a.elbow>=120&&a.projectedElbow>=100&&
              a.elbow+a.projectedElbow*.4+a.reach*40>p.elbow+p.projectedElbow*.4+p.reach*40)
              used.returnPeak=a;
          }
        }
        const previous=this.history[this.history.length-1]?.arms[s];
        const quietFrame=previous&&dist(a.metric,previous.metric)<.08&&Math.hypot(a.image.x-previous.image.x,a.image.y-previous.image.y)<.07;
        if(quietFrame)used.quietSince??=now;else used.quietSince=undefined;
        const back=this.closeMode?movement(a,used.rest)<.30&&a.elbow<120:
          dist(a.metric,used.rest.metric)<.28&&Math.hypot(a.image.x-used.rest.image.x,a.image.y-used.rest.image.y)<.25;
        const newStance=now-used.at>=500&&a.elbow<110&&a.reach<used.rest.reach+.10;
        // At sparse cadence a fast return may not hold a perfectly
        // stationary stance for three frames. Two observed folded returns
        // from a genuinely open strike are enough in the non-close path.
        const hit=used.strike,previousAt=this.history[this.history.length-1]?.at??-Infinity;
        const returned=(p:Arm)=>!!hit&&hit.elbow>=135&&p.elbow<=112&&hit.elbow-p.elbow>=30&&
          hit.reach-p.reach>=.10&&Math.hypot(hit.image.x,hit.image.y)-Math.hypot(p.image.x,p.image.y)>=.32;
        const sparseReturn=!this.closeMode&&previous&&now-previousAt>=85&&now-previousAt<=150&&previousAt>used.at&&
          returned(previous)&&returned(a);
        // A close-up strike may settle into a different compact guard.
        // Re-arm from its observed attack peak, not the original guard
        // coordinates. Require a sustained visible bent return on both
        // the model geometry and projected wrist-to-shoulder distance.
        const sparseCloseRecovered=this.closeMode&&previousAt>used.at&&sparseCompactReturnProof(hit,a,previous,now-previousAt);
        const closeRecovered=this.closeMode&&(sparseCloseRecovered||quiet&&compactReturnProof(hit,a,quietHistory.map(h=>h.arms[s]!)));
        let confirmedReturn=false;
        if(!this.closeMode&&used.returnPeak&&now-used.at>=240){
          const observedWindow=this.history.filter(f=>now-f.at<=235&&f.at>used.at);
          confirmedReturn=observedWindow.some((_,i)=>{
            const suffix=observedWindow.slice(i);
            const frames=[...suffix.map(f=>({at:f.at,arm:f.arms[s]})),{at:now,arm:a}];
            const sourceSpan=this.currentSourceAt!==undefined&&suffix[0]?.sourceAt!==undefined?
              this.currentSourceAt-suffix[0].sourceAt:undefined;
            // On browsers with actual presentation time, a compressed
            // source interval must not become a long held guard merely
            // because callbacks arrived late. Legacy samples use wall
            // time as before; mixed clocks cannot reach this point.
            const sourceTimes=this.currentSourceAt===undefined?undefined:[...suffix.map(f=>f.sourceAt),this.currentSourceAt];
            const sourceCadence=(max:number)=>!sourceTimes||sourceTimes.every((t,i)=>t!==undefined&&(!i||
              sourceTimes[i-1]!==undefined&&t-sourceTimes[i-1]!>=10&&t-sourceTimes[i-1]!<=max));
            const highSpan=sourceSpan===undefined||sourceSpan>=90&&sourceSpan<=185;
            const mediumSpan=sourceSpan===undefined||sourceSpan>=130&&sourceSpan<=260;
            return highSpan&&sourceCadence(55)&&observedCompactReturn(used.returnPeak!,frames,now)||
              mediumSpan&&sourceCadence(85)&&used.mediumReturn&&mediumObservedCompactReturn(used.returnPeak!,frames,now);
          });
        }
        const midSideReturn=!this.closeMode&&used.acceptedSingle&&!this.teacher&&!this.currentSourceInvalid&&
          now-used.at>=240&&!!(used.returnPeak??used.strike)&&
          observedMidCadenceSideReturn(frontalFrames.slice(-3),s,(used.returnPeak??used.strike)!);
        if(midSideReturn){
          delete this.used[s];delete this.pending[s];this.compactRestart[s]=true;
          for(const f of this.history)if(now-f.at>155)delete f.arms[s];continue;
        }
        const newCompactGuard=this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&!!hit&&
          this.lastHit?.side===s&&this.lastHit.at===used.at&&now-used.at>=1200&&
          longFoldedGuardRearmProof(hit,[...this.history.slice(-4),{at:now,sourceAt:this.currentSourceAt,arms}],s);
        const rearmed=this.closeMode
          ?newCompactGuard||closeRecovered||back&&(quiet||quietFrame)||newStance&&used.quietSince!==undefined&&now-used.quietSince>=100
          :confirmedReturn||sparseReturn||(back||newStance)&&(sparseQuiet||used.quietSince!==undefined&&now-used.quietSince>=100);
        if(now-used.at>=240&&rearmed){
          delete this.used[s];
          if(closeRecovered||newCompactGuard){this.anchors[s]=a;for(const f of this.history)if(now-f.at>155)delete f.arms[s];continue;}
          if(confirmedReturn){this.compactRestart[s]=true;for(const f of this.history)if(now-f.at>100)delete f.arms[s];continue;}
        }
        else continue;
      }
      // A late settled confirmation describes an opposite hand returning.
      // Do not double-award the same exchange immediately after an accepted
      // opposite hit; ordinary independent fast-repeat paths are unchanged.
      const settledOppositeRecentlyHit=this.lastHit?.side===(s==='left'?'right':'left')&&now-this.lastHit.at<=45;
      // The generic bilateral low-vertical veto can mistake an actual
      // alternating close punch for an exercise when monocular depth
      // alone is weak. The independent settled-crossing proof supplies
      // a measured folded rest, active crossing and opposite return;
      // only that proof may replace this hand's missing quiet anchor or
      // contradict lowVertical. All tracking/return/cover/leg protections
      // remain in force; no accepted hand use is bypassed.
      if(!used&&!settledOppositeRecentlyHit&&this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&(lowVertical||!anchor||!!this.pending[s])&&
        now-this.start>=250&&now>=(this.partialLiftUntil[s]??-Infinity)&&now>=this.shieldUntil&&
        now>=this.lowExerciseUntil&&!this.isBilateralExercise(now)){
        const extended=[...this.history.slice(-6),{at:now,sourceAt:this.currentSourceAt,arms}];
        const short=[...this.history.slice(-5),{at:now,sourceAt:this.currentSourceAt,arms}];
        const observed=observedSettledCrossingBodyStraight(extended,s)?extended:
          observedSettledCrossingBodyStraight(short,s)?short:undefined;
        if(observed){
          const rest=observed[2].arms[s]!;
          this.arms[s]={eligible:true,forward:false,depth:0,score:movement(a,rest),kind:'punch',straightConfirmed:true};
          this.references[s]=rest;this.strikePeaks[s]=a;delete this.pending[s];continue;
        }
      }
      if(!this.closeMode&&!this.used[s]&&!this.teacher&&!this.currentSourceInvalid&&(observedDistantFirstFoldContinuation(frontalFrames.slice(-4),s)||observedDistantFirstFoldReserve(frontalFrames.slice(-3),s)||observedDistantReciprocalFoldReserve(frontalFrames.slice(-3),s,this.lastHit?.side!==s&&this.lastHit?.single&&this.lastHit?.kind==='punch'?this.lastHit.sourceAt:undefined))){
        delete this.pending[s];continue;
      }
      // The mode decision itself resets the evidence clock. A measured
      // native first-cross after >=165ms of real mode-local history can
      // precede the 250ms generic evidence gate, but the profile still
      // requires ordinary tracker/face warm-up and its return checks.
      if(!this.used[s]&&!settledOppositeRecentlyHit&&this.closeCandidate&&this.closeMode&&trackingReturn?.[s]&&!this.lastHit&&!this.teacher&&!this.currentSourceInvalid&&
        now-this.start>=165&&now>=(this.partialLiftUntil[s]??-Infinity)&&now>=this.shieldUntil&&now>=this.lowExerciseUntil&&!this.isBilateralExercise(now)){
        const first=observedCloseNativeFirstCrossOpening(frontalFrames,s);
        if(first){
          this.arms[s]={eligible:true,forward:false,depth:0,score:first.score,kind:'punch',straightConfirmed:true,sparseKindConfirmed:true,observedFrontal:true,recoveredFrontal:true};
          this.references[s]=first.rest;this.strikePeaks[s]=first.peak;delete this.pending[s];continue;
        }
      }
      // An observed frontal pulse supplies its own measured folded rest
      // and can overcome a missing quiet anchor. No used-hand, cover,
      // exercise, tracking-loss or leg reservation is bypassed.
      if(!this.used[s]&&!settledOppositeRecentlyHit&&!this.teacher&&!this.currentSourceInvalid&&
        now-this.start>=250&&now>=(this.partialLiftUntil[s]??-Infinity)&&now>=this.shieldUntil&&
        now>=this.lowExerciseUntil&&!this.isBilateralExercise(now)){
        const midSide=!this.closeMode?observedMidCadenceSideStraight(frontalFrames.slice(-3),s):undefined;
        if(midSide){
          this.arms[s]={eligible:true,forward:false,depth:0,score:midSide.score,kind:'punch',straightConfirmed:true,sparseKindConfirmed:true,observedFrontal:true,...(trackingReturn?.[s]?{recoveredFrontal:true as const}:{})};
          this.references[s]=midSide.rest;this.strikePeaks[s]=a;delete this.pending[s];continue;
        }
        if(!this.closeMode&&observedMidCadenceSidePreparation(frontalFrames.slice(-3),s)){delete this.pending[s];continue;}
        const recovered=this.closeMode&&trackingReturn?.[s]?(observedCloseReentryCrossExtension(frontalFrames,s)??observedCloseReacquiredOutwardPunch(frontalFrames.slice(-3),s)??observedCloseReciprocalDepthReacquire(frontalFrames,s)??observedCloseReciprocalDepthReacquire(frontalFrames.slice(-3),s)):undefined;
        const shortPulse=this.closeMode&&this.closeCandidate&&trackingReturn?.[s]!==undefined?(observedCloseShortVisiblePulse(frontalFrames.slice(-3),s)??(trackingReturn?.[s]?observedCloseReciprocalDepthReacquire(frontalFrames.slice(-3),s):undefined)):undefined;
        const initialLowGuard=this.closeMode&&trackingReturn?.[s]&&!this.lastHit?observedCloseInitialLowGuardLaunch(frontalFrames,s):undefined;
        const inwardCross=this.closeMode&&this.pending[s]?observedCloseInwardGuardCross([...this.history.slice(-5),{at:now,sourceAt:this.currentSourceAt,sourceInvalid:this.currentSourceInvalid,arms}],s,this.lastHit?.side!==s&&this.lastHit?.single&&this.lastHit?.kind==='punch'?this.lastHit.sourceAt:undefined):undefined;
        const proof=shortPulse??recovered??initialLowGuard??inwardCross??(!this.closeMode?(observedSparseScaleGuardStraight(this.waveHistory.slice(-4),s)??observedNativeGuardOpening(this.waveHistory.slice(-5),s)??observedVerySparseGuardOpening(this.waveHistory.slice(-3),s)??observedNativeForwardGuardOpening(this.waveHistory.slice(-5),s)??observedVerySparseForwardGuardOpening(this.waveHistory.slice(-3),s)??observedCadenceGuardOpening(this.waveHistory.slice(-5),s)??observedCadenceGuardOpening(this.waveHistory.slice(-3),s)??observedMovingCameraCompactStraight(this.waveHistory.slice(-4),s)??observedSideCrossReopen(this.waveHistory.slice(-5),s)):undefined)??(!this.closeMode&&this.closeCandidate?(observedDistantProjectedGuardStraight([...this.history.slice(-5),{at:now,sourceAt:this.currentSourceAt,arms}],s)??observedDistantDepthFinishStraight(frontalFrames.slice(-4),s)):undefined)??observedFrontalStraightProof(frontalFrames,s)??observedFrontalStraightProof(frontalFrames.slice(-3),s)??
          observedReciprocalFrontalStraight(frontalFrames,s)??observedReciprocalFrontalStraight(frontalFrames.slice(-3),s)??
          observedFrontalOpeningWithGuardLift(frontalFrames,s)??observedFrontalOpeningWithGuardLift(frontalFrames.slice(-3),s)??
          observedFrontalLineOpening(frontalFrames,s)??observedFrontalLineOpening(frontalFrames.slice(-3),s)??
          (!this.closeMode?observedDistantStagedReciprocal(frontalFrames,s,this.lastHit?.side!==s&&this.lastHit?.single&&this.lastHit?.kind==='punch'?this.lastHit.sourceAt:undefined):undefined)??
          (this.closeMode?(observedCloseCompactObliquePulse(frontalFrames.slice(-4),s)??observedCloseObliquePadOpening(frontalFrames.slice(-4),s)??observedCloseLowGuardPulse(frontalFrames.slice(-3),s)??observedCloseStagedStraight(frontalFrames,s)??observedCloseOpeningFromHang(frontalFrames,s)??observedCloseOpeningFromHang(frontalFrames.slice(-3),s)??
            observedCloseReciprocalOpening(frontalFrames,s)??observedCloseReciprocalOpening(frontalFrames.slice(-3),s)??
            observedCloseImageDominantStraight(frontalFrames,s)??observedCloseImageDominantStraight(frontalFrames.slice(-3),s)??
            observedCloseGapReciprocal(frontalFrames.slice(-3),s)??
            observedCloseProjectedReciprocal(frontalFrames,s,this.lastHit?.side!==s&&this.lastHit?.single&&this.lastHit?.kind==='punch'?this.lastHit.sourceAt:undefined)??
            observedCloseProjectedOutwardReciprocal(frontalFrames,s,this.lastHit?.side!==s&&this.lastHit?.single&&this.lastHit?.kind==='punch'?this.lastHit.sourceAt:undefined)??
            observedCloseForeshortenedReciprocal(frontalFrames,s)??observedCloseForeshortenedReciprocal(frontalFrames.slice(-3),s)??
            observedCloseOpeningBeforeGuardLift(frontalFrames,s)??observedCloseOpeningBeforeGuardLift(frontalFrames.slice(-3),s)??
            observedCloseOutwardLineOpening(frontalFrames,s)):undefined);
        if(proof){
          if(this.closeMode&&observedCloseEarlyFoldReserve(proof.rest,a)){delete this.pending[s];continue;}
          this.arms[s]={eligible:true,forward:false,depth:0,score:proof.score,kind:'punch',straightConfirmed:true,sparseKindConfirmed:true,observedFrontal:true,...((recovered||initialLowGuard)?{recoveredFrontal:true as const}:{}),...(shortPulse?{shortVisiblePulse:true as const}:{})};
          this.references[s]=proof.rest;this.strikePeaks[s]=shortPulse?.peak??a;delete this.pending[s];continue;
        }
      }
      // A real side wave or crossed-arm cover/release is not a strike,
      // irrespective of which legacy velocity cue proposes it.
      if(!this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&(
        observedWaveLiftVeto(frontalFrames,s)||observedWaveReturnVeto(frontalFrames,s)||
        observedBilateralCrossCoverVeto(frontalFrames)||observedBilateralCrossReleaseVeto(frontalFrames,s))){
        this.used[s]={at:now,rest:frontalFrames[0].arms[s]!,strike:a};
        delete this.pending[s];continue;
      }
      if(frontalPushPreparing||(!this.teacher&&!this.currentSourceInvalid&&(
        observedFrontalLinePreparation(frontalFrames,s)||observedFrontalLinePreparation(frontalFrames.slice(-3),s)))){
        delete this.pending[s];continue;}
      // A 100–240 ms history spans several real video frames, rather than one noisy derivative.
      if(!anchor||now-this.start<250||now<(this.partialLiftUntil[s]??-Infinity)||now<this.shieldUntil||now<this.lowExerciseUntil||lowVertical||this.isBilateralExercise(now)){
        delete this.pending[s];continue;
      }
      const pending=this.pending[s];
      const recentObservation=this.history[this.history.length-1];
      const otherSideForSparse=s==='left'?'right':'left';
      const otherReturn=this.used[otherSideForSparse];
      if(this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&!pending&&otherReturn?.observedReciprocal&&
        now-otherReturn.at>=0&&now-otherReturn.at<=65){
        const observed=[...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}];
        if(independentlyOpeningBodyStraight(observed,s)){
          const rest=observed[0].arms[s]!;
          this.arms[s]={eligible:true,forward:false,depth:0,score:movement(a,rest),kind:'punch',straightConfirmed:true};
          this.references[s]=rest;this.strikePeaks[s]=a;delete this.pending[s];delete otherReturn.observedReciprocal;continue;
        }
      }
      if(this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&!pending){
        const observed=[...this.history.slice(-5),{at:now,sourceAt:this.currentSourceAt,arms}];
        const sustained=[...this.history.slice(-6),{at:now,sourceAt:this.currentSourceAt,arms}];
        const crossing=observedCrossingBodyStraight(observed,s)||observedSparseCrossingBodyStraight(observed,s),extended=!crossing&&(observedSustainedCrossingBodyStraight(sustained,s)||!settledOppositeRecentlyHit&&observedSettledCrossingBodyStraight(sustained,s)),settledGap=!crossing&&!extended&&!settledOppositeRecentlyHit&&observedSettledCrossingBodyStraight(observed,s);
        if(crossing||extended||settledGap){
          const rest=(crossing||settledGap?observed:sustained)[2].arms[s]!;
          this.arms[s]={eligible:true,forward:false,depth:0,score:movement(a,rest),kind:'punch',straightConfirmed:true};
          this.references[s]=rest;this.strikePeaks[s]=a;delete this.pending[s];continue;
        }
      }
      if(this.closeMode&&!this.teacher&&recentObservation&&recentObservation.arms[s]&&
        (sparseHighStraightProof(a,anchor,arms[otherSideForSparse],recentObservation.arms[otherSideForSparse],now-recentObservation.at)||
          sparseBodyStraightProof(a,anchor,recentObservation.arms[s],arms[otherSideForSparse],recentObservation.arms[otherSideForSparse],now-recentObservation.at))){
        this.arms[s]={eligible:true,forward:false,depth:0,score:movement(a,anchor),kind:'punch',straightConfirmed:true,sparseKindConfirmed:true};
        this.references[s]=anchor;this.strikePeaks[s]=a;delete this.pending[s];continue;
      }
      // Near the top of a close frame the wrist may disappear before its
      // peak. Accept a fully observed rising arc, never guess the missing peak.
      // An uppercut naturally flexes through the lift, so extension alone
      // cannot define this particular action. A raised guard is not enough.
      if(this.closeMode&&!this.teacher&&!pending&&a.borderY<.14){
        const other=s==='left'?'right':'left';
        const past=this.history.filter(h=>now-h.at>=100&&h.arms[s]);
        const currentOther=arms[other],lastOther=this.history[this.history.length-1]?.arms[other];
        // A protective opposite wrist may disappear during the upstroke.
        // Do not invent its missing history. If it has genuinely returned
        // below shoulder on TWO consecutive visible frames, with no strong
        // upward movement, it cannot be a simultaneous high-cover gesture.
        const returnedOther=edgeOtherReturned(currentOther,lastOther,now-(this.history[this.history.length-1]?.at??-Infinity));
        const rise=past.find(h=>{
          const r=h.arms[s]!,o=h.arms[other];
          return currentOther&&(o?edgeRiseProof(a,r,currentOther.image.y,o.image.y):
            returnedOther&&edgeRiseProof(a,r,currentOther.image.y,lastOther!.image.y));
        });
        if(rise){
          const r=rise.arms[s]!;
          const mid=this.history.find(h=>h.at>rise.at+20&&now-h.at>=25&&h.arms[s]&&
            h.arms[s]!.image.y<r.image.y-.20&&h.arms[s]!.image.y>a.image.y+.20);
          if(mid){this.arms[s]={eligible:true,forward:false,depth:0,score:movement(a,r),kind:'uppercut'};
            this.references[s]=r;this.strikePeaks[s]=a;delete this.pending[s];continue;}
        }
      }
      // An already-confirmed, extending high straight near the top edge
      // should not wait for a retraction that might be outside the image.
      if(this.closeMode&&!this.teacher&&pending&&pending.best.kind==='punch'&&
        edgeStraightProof(a,pending.rest,now-pending.start)){
        this.arms[s]={...pending.best,kind:'punch',straightConfirmed:true};this.references[s]=pending.rest;this.strikePeaks[s]=a;
        delete this.pending[s];continue;
      }
      if(this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&pending&&!this.lastHit&&!this.used[s]){
        const opening=observedCloseHighDiagonalOpening(frontalFrames.slice(-4),s);
        if(opening){this.arms[s]={eligible:true,forward:false,depth:0,score:opening.score,kind:'uppercut',sparseKindConfirmed:true};
          this.references[s]=opening.rest;this.strikePeaks[s]=a;delete this.pending[s];continue;}
      }
      const excursion=movement(a,pending?.rest??anchor);
      // Confirm a small turn/settle near peak before accepting an attack.
      // No new strike may originate during its return toward the same anchor.
      if(pending){
        if(pending.best.kind==='punch'&&a.elbow>=105&&a.elbow-pending.rest.elbow>=10&&
          a.reach-pending.rest.reach>=.12&&(!pending.openDrive||a.reach>pending.openDrive.arm.reach))
          pending.openDrive={arm:a,at:now};
        if(pending.best.kind==='punch'&&bodyOpeningProof(a,pending.rest)){
          if(!pending.bodyDrive||a.elbow+45*a.reach>pending.bodyDrive.arm.elbow+45*pending.bodyDrive.arm.reach)
            pending.bodyDrive={arm:a,at:now};
        }
        const bodyDrive=pending.bodyDrive;
        if(!this.teacher&&pending.best.kind==='punch'&&bodyDrive&&foldedReturnProof(a,bodyDrive.arm,now-bodyDrive.at)){
          const otherHit=this.lastHit&&this.lastHit.side!==s&&now-this.lastHit.at<140;
          if(!otherHit||pending.best.score>this.lastHit!.score*1.15){
            this.arms[s]={...pending.best,kind:'punch',straightConfirmed:true};this.references[s]=pending.rest;
            this.strikePeaks[s]=bodyDrive.arm;
          }
          delete this.pending[s];continue;
        }
        if(a.image.y>pending.low.image.y){pending.low=a;pending.lowAt=now;}
        if(excursion>pending.peak){pending.peak=excursion;pending.at=now;pending.arm=a;}
        const finished=(now-pending.at>=35&&excursion<pending.peak*.94)||(now-pending.at>=80&&excursion>=pending.peak*.87);
        if(finished&&now-pending.start<=420){
          // Classify the complete excursion, not the first twitch in the window.
          const pk=pending.arm,rest=pending.rest;
          const dy=rest.image.y-pk.image.y;
          const outward=Math.sign(image[`${s}_shoulder`].raw.x-image[`${s==='left'?'right':'left'}_shoulder`].raw.x);
          const inward=-(pk.image.x-rest.image.x)*outward;
          const low=pending.low,lowRise=low.image.y-pk.image.y;
          const upper=(rest.metric.y>.32&&pk.metric.y<.20&&dy>.65&&dy>Math.abs(inward)*1.15)
            ||(pending.lowAt<pending.at&&pending.at-pending.lowAt<=420&&low.metric.y>.40&&pk.metric.y<.15
               &&lowRise>.85&&lowRise>Math.abs(pk.image.x-low.image.x)*1.25);
          const hook=inward>.65&&inward>Math.abs(dy)*1.15&&pk.elbow<155;
          let kind=pending.best.kind;
          // A body-height straight can project as inward because the
          // shoulder rotates. Require strong anatomical extension and
          // downward displacement in both streams before overriding a hook.
          const {bodyStraight,nearFaceCover}=closeStrikeGeometry(pk,rest,pending.best.kind);
          const projectionStraight=bodyProjectionProof(pk,rest);
          if(upper)kind='uppercut';
          else if(bodyStraight||projectionStraight)kind='punch';
          else if(hook)kind='hook';
          else if(pk.elbow-rest.elbow>20&&pk.elbow>=118&&pk.reach-rest.reach>.10)kind='punch';
          // The final stroke must prove a real punch extension, not just a
          // transient elbow angle in an intermediate noisy camera frame.
          const elbowDrive=rest.elbowImage.y-pk.elbowImage.y;
          const projectedDrive=rest.image.y<.35&&Math.abs(dy)>.25&&Math.sign(elbowDrive)===Math.sign(dy)&&Math.abs(elbowDrive)>.28&&pk.headScreen>.18;
          const straightProof=projectedDrive||pending.best.forward||pk.elbow>=118&&pk.elbow-rest.elbow>=16&&pk.reach-rest.reach>.065
            ||rest.metric.z-pk.metric.z>.35&&pk.elbow>=115&&pk.reach-rest.reach>.10;
          // A bent glove moving into the face is a cover adjustment, not
          // enough proof of a straight punch. Its depth must genuinely drive
          // or the elbow must have opened away from the face.
          // A projected angle near zero plus a strongly folded world elbow
          // is not convincing strike geometry, even if one depth estimate
          // momentarily jumps. In an uppercut only reject that same folded
          // pose right against the face; keep ordinary rising arcs.
          const weakReturnRise=kind==='uppercut'&&pending.best.kind==='punch'&&pending.openDrive&&
            foldedReturnProof(pk,pending.openDrive.arm,pending.at-pending.openDrive.at)&&
            pk.reach<rest.reach-.20&&pk.elbow<rest.elbow-15&&lowRise<.85;
          const otherSide=s==='left'?'right':'left',otherPending=this.pending[otherSide],otherArm=arms[otherSide];
          const passiveOpposite=kind==='punch'&&otherPending&&otherArm&&
            passiveOppositeProof(pk,rest,otherArm,otherPending.rest);
          const observedReturn=kind==='hook'&&!this.currentSourceInvalid&&[4,5,6,7].some(n=>observedReciprocalRetractionVeto(pk,rest,
              [...this.history.slice(-(n-1)),{at:now,sourceAt:this.currentSourceAt,arms}],s));
          const reciprocalReturn=observedReturn||kind==='hook'&&!this.currentSourceInvalid&&!!otherPending&&
            Math.abs(pending.at-otherPending.at)<=145&&reciprocalRetractingHookVeto(pk,rest,otherPending.arm,otherPending.rest,s);
          const loweredGuard=kind==='hook'&&loweringGuardHookVeto(pk,rest);
          const collapsedGuard=kind==='hook'&&!this.currentSourceInvalid&&collapsedGuardHookVeto(pk,rest,
            [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s);
          const scaleReturn=kind==='hook'&&!this.currentSourceInvalid&&closeHighGuardScaleReturn(pk,rest,
            [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s);
          const ropeReturn=kind==='hook'&&!this.currentSourceInvalid&&lowRopeHookVeto(pk,rest,
            [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s);
          const compactClose=kind==='punch'&&(closeRetreatingSegmentVeto(pk,rest,a,otherArm)||closeFoldedGuardVeto(pk,rest,otherArm)||
            closeBilateralLoweringVeto(pk,rest,otherPending?.arm,otherPending?.rest)||closeSingleLoweringVeto(pk,rest,otherArm)||closeCompressedGuardPlateau(pk,rest,otherArm,
              this.history.filter(f=>f.at>=pending.start).map(f=>({at:f.at,arm:f.arms[s]})).concat({at:now,arm:a}),now,pending.start));
          const turnedRise=kind==='uppercut'&&(closeTurningRiseVeto(pk,rest,otherArm)||closeOutwardParryVeto(pk,rest,otherArm,s,Math.sign(ls.x-rs.x)));
          const observedRowCollapse=kind==='punch'&&!this.currentSourceInvalid&&!this.teacher&&observedReciprocalRowCollapse(frontalFrames,s,pk,rest);
          const rowOpp=this.used[otherSide];
          const observedRowFinish=kind==='hook'&&!this.currentSourceInvalid&&!this.teacher&&rowOpp?.rowTransport===true&&now-rowOpp.at<=300&&observedReciprocalRowFinish(rowFrames,s,pk,rest);
          const badAssociation=!this.currentSourceInvalid&&!this.teacher&&(kind==='uppercut'&&this.closeMode&&observedCloseCompactFaceLiftFinish(frontalFrames,s,pk,rest)||this.closeMode&&observedConversationalFinish(frontalFrames,s,kind,pk,rest)||kind==='uppercut'&&(observedSparseOuterArcReturn([...sideStepWindow.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s,pk,rest)||observedSeatedVerticalFoldLift([...sideStepWindow.slice(-4),{at:now,sourceAt:this.currentSourceAt,arms}],s,pk,rest))||kind==='hook'&&(observedSparseCompactCrossDown(frontalFrames,s,pk,rest)||this.closeMode&&observedPairedLowPalmRelease([...sideStepWindow.slice(-4),{at:now,sourceAt:this.currentSourceAt,arms}],s,pk,rest))||observedRowCollapse||observedRowFinish||kind==='hook'&&observedLowRowHandleTransport(frontalFrames,s,pk,rest)||observedPendingAssociationOrLowGlove(kind,pk,rest,a,otherArm,s)||kind==='punch'&&(observedLowOutwardReassociation(frontalFrames,s,pk,rest)||this.closeMode&&observedSparseFaceToChestSettle([...sideStepWindow.slice(-4),{at:now,sourceAt:this.currentSourceAt,arms}],s,pk,rest))||observedPendingAssociationFinish(frontalFrames,s,kind,pk,rest)||observedForegroundFinishContradiction(frontalFrames,s,kind,pk,rest)||observedOrdinaryClosePlateau(frontalFrames,s,kind,pk,rest)||kind==='hook'&&this.closeMode&&observedCloseCrossedHandHold(frontalFrames,s,pk,rest)||kind==='hook'&&observedSettledCrossedGesture(this.transportHistory.slice(-7),s,pk,rest)||kind==='hook'&&observedSparseTurningGuardFinish(frontalFrames.slice(-4),s,pk,rest)||kind==='punch'&&observedSparsePairedLoweringFinish(frontalFrames.slice(-4),s,pk,rest)||kind==='hook'&&(observedSettledLowLoweringFinish([...this.history.slice(-6),{at:now,sourceAt:this.currentSourceAt,arms}],s,pk,rest)||observedWeakPairedHookFinish([...this.history.slice(-6),{at:now,sourceAt:this.currentSourceAt,arms}],s,pk,rest)));
          const ruleAllowed=!badAssociation&&!reciprocalReturn&&!scaleReturn&&!collapsedGuard&&!ropeReturn&&!compactClose&&!turnedRise&&!loweredGuard&&!passiveOpposite&&!weakReturnRise&&!foldedStrikeVeto(kind,pk.elbow,pk.projectedElbow,pk.headScreen,true)&&(kind!=='punch'||straightProof&&!nearFaceCover);
          // Optional calibration only sees already tracked, confirmed excursions.
          // The default recognizer and bilateral/presence guards remain unchanged.
          const learned=this.teacher?.({side:s,at:now,peakAt:pending.at,rule:kind,ruleAllowed,features:[
            inward,dy,rest.metric.z-pk.metric.z,(rest.metric.x-pk.metric.x)*(s==='left'?1:-1),
            rest.metric.y-pk.metric.y,(pk.elbow-rest.elbow)/90,pk.reach-rest.reach,
            lowRise,low.metric.y,rest.metric.y,pk.metric.y,pk.elbow/90,
            pending.peak,(pending.at-pending.start)/400,elbowDrive,Math.min(2,pk.headScreen)
          ]});
          if(learned==='none'||learned===undefined&&!ruleAllowed){
            // A rejected folding return is still an occupied physical
            // excursion. Wait for measured quiet recovery before allowing
            // the same glove to start a fresh candidate. No hit or game
            // cooldown is produced and the other arm remains independent.
            if(weakReturnRise)this.used[s]={at:now,rest,strike:pending.openDrive!.arm};
            else if(passiveOpposite||compactClose||turnedRise||ropeReturn||collapsedGuard||scaleReturn||reciprocalReturn||badAssociation)this.used[s]={at:now,rest,strike:pk,observedReciprocal:observedReturn?true:undefined,...(observedRowCollapse?{rowTransport:true as const}:{})};
            delete this.pending[s];continue;
          }
          if(learned!==undefined)kind=learned;
          const closeStraightSubtype=ruleAllowed&&!this.teacher&&!this.currentSourceInvalid&&this.closeMode&&kind==='uppercut'&&observedCloseStraightFinishSubtype(frontalFrames.slice(-4),s);
          if(closeStraightSubtype)kind='punch';
          const otherHit=this.lastHit&&this.lastHit.side!==s&&now-this.lastHit.at<140;
          if(!otherHit||pending.best.score>this.lastHit!.score*1.15){
            this.arms[s]={...pending.best,kind,straightConfirmed:closeStraightSubtype||pending.best.straightConfirmed||(projectionStraight&&kind==='punch'),
              sparseKindConfirmed:closeStraightSubtype||!!recentObservation&&now-recentObservation.at>=85&&now-recentObservation.at<=150&&
                kind==='uppercut'&&upper&&pending.lowAt<pending.at&&low.metric.y>.40&&lowRise>1.0&&pk.metric.y<.15};this.references[s]=rest;this.strikePeaks[s]=pk;
          }
          delete this.pending[s];continue;
        }
        if(now-pending.start>420)delete this.pending[s];
      }
      const afterOther=this.lastHit&&this.lastHit.side!==s&&now-this.lastHit.at<260?this.lastHit.at-33:-Infinity;
      const candidates=this.history.filter(h=>now-h.at>=100&&h.at>=this.start+120&&h.at>=afterOther&&h.arms[s]);
      let best:Evidence=empty(),bestRest:Arm|undefined;
      let rejectedNonStrike:{rest:Arm;score:number;pairedParry?:true}|undefined;
      const lateralFrames=this.history.slice(-2);
      const bilateral=!this.closeMode&&arms.left&&arms.right&&lateralFrames.length===2&&lateralFrames.every(f=>f.arms.left&&f.arms.right)
        ?[...lateralFrames.map(f=>({at:f.at,left:f.arms.left!,right:f.arms.right!})),{at:now,left:arms.left,right:arms.right}]:[];
      const lateralPress=bilateralLateralPressProof(bilateral,Math.sign(ls.x-rs.x));
      const lowSpread=bilateralLowSpreadProof(bilateral,Math.sign(ls.x-rs.x));
      // At 8–10 FPS a valid adjacent observation can be 100–125 ms
      // old. Never fabricate intermediate frames or bridge the 180 ms
      // interruption boundary. Preserve the normal high-FPS window.
      const lastObservation=this.history[this.history.length-1];
      const gap=lastObservation?now-lastObservation.at:Infinity;
      const recent=this.history.find(h=>now-h.at>=45&&now-h.at<=105&&h.arms[s])?.arms[s]
        ??(gap>105&&gap<=150?lastObservation.arms[s]:undefined);
      if(!recent||this.closeMode&&(movement(a,anchor)<.32||movement(a,anchor)<movement(recent,anchor)-.035))continue;
      const coverHistory=!this.closeMode&&this.lastHit&&this.lastHit.side!==s&&now-this.lastHit.at<300
        ?this.history.filter(f=>now-f.at<=130&&f.at>=this.lastHit!.at&&f.arms[s]).map(f=>({at:f.at,headScreen:f.arms[s]!.headScreen,elbow:f.arms[s]!.elbow})):[];
      const heldCover=heldCoverAfterOtherHit(now,{at:now,headScreen:a.headScreen,elbow:a.elbow},coverHistory);
      const opposite=s==='left'?'right':'left',other=arms[opposite];
      const simultaneousLift=!this.closeMode&&!!other&&bilateralConditioningRise(a,other,
        this.history.filter(f=>now-f.at<=210),s,now);
      // Prove the physical seated slide over a complete observed interval,
      // independently of which shorter reference happens to score best.
      const imageOutwardForLap=Math.sign(image[`${s}_shoulder`].raw.x-image[`${opposite}_shoulder`].raw.x);
      const lapExcursion=!this.closeMode&&!!a.hipImage&&a.metric.y>1.08&&a.borderY>.73&&other?.seatedThigh===true&&lastObservation?.arms[s]&&candidates.some(f=>
        lapSlideNonStrikeVeto(a,f.arms[s]!,lastObservation.arms[s]!,other,f.arms[opposite],lastObservation.arms[opposite],
          this.history.filter(q=>q.at>=f.at),s,now,imageOutwardForLap,this.currentSourceAt,this.currentSourceInvalid));
      const lowGuardReturn=!this.closeMode&&!this.currentSourceInvalid&&a.elbow<=88&&a.projectedElbow<=65&&a.image.y>=.45&&
        [6,7,8,9].some(n=>lowGuardReentryVeto([...this.history.slice(-(n-1)),{at:now,sourceAt:this.currentSourceAt,arms}],s));
      const turnedLowGuard=!this.closeMode&&!this.currentSourceInvalid&&a.elbow<=92&&a.projectedElbow<=80&&
        [7,8].some(n=>turningLowGuardReturnVeto([...this.history.slice(-(n-1)),{at:now,sourceAt:this.currentSourceAt,arms}],s));
      const overheadHeldLow=!this.closeMode&&!this.currentSourceInvalid&&overheadHeldLowArmVeto(
        [...this.history.slice(-5),{at:now,sourceAt:this.currentSourceAt,arms}],s);
      const lowOutwardOpening=!this.closeMode&&!this.currentSourceInvalid&&pairedLowOutwardOpeningVeto(
        [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}]);
      const lowEdgeTranslation=!this.closeMode&&!this.currentSourceInvalid&&lowEdgeArmTranslationVeto(
        [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s);
      const pairedLowRetreat=!this.closeMode&&!this.currentSourceInvalid&&pairedLowRetreatVeto(
        [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s);
      const bottomEdgeSpread=!this.closeMode&&!this.currentSourceInvalid&&bottomEdgeSpreadVeto(
        [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s);
      const claspRise=!this.closeMode&&!this.currentSourceInvalid&&pairedClaspRiseVeto(
        [...sideStepWindow,{at:now,sourceAt:this.currentSourceAt,arms}],s);
      const bilateralLongLowering=!this.closeMode&&!this.currentSourceInvalid&&(
        bilateralLongLoweringVeto([...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}])||
        continuedBilateralLoweringVeto(sideStepWindow,{at:now,sourceAt:this.currentSourceAt,arms}));
      const translatedGuard=(kind:'punch'|'uppercut')=>!this.closeMode&&!this.currentSourceInvalid&&[4,5,6].some(n=>torsoTranslatedGuardVeto(
        [...this.history.slice(-(n-1)),{at:now,sourceAt:this.currentSourceAt,arms}],s,kind));
      const overheadFrames=[...sideStepWindow.filter(f=>!this.history.includes(f)),...this.history.slice(-7),{at:now,sourceAt:this.currentSourceAt,arms}];
      const hangingOverhead=!this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&[4,5,6,7,8].some(n=>observedDistantHangingOverheadRise(overheadFrames.slice(-n),s));
      const bouncedUpper=translatedGuard('uppercut')||!this.closeMode&&!this.currentSourceInvalid&&(observedBilateralGuardRaiseVeto([...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s)||observedTorsoTurnUppercutVeto([...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s))||!this.closeMode&&!this.currentSourceInvalid&&guardedBilateralBounceVeto(
        [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s,'uppercut');
      const associationLow=!this.closeMode&&!this.currentSourceInvalid&&[4,5,6].some(n=>lowGuardOutwardAssociationVeto(
        [...this.history.slice(-(n-1)),{at:now,sourceAt:this.currentSourceAt,arms}],s));
      const intervalTorso=!this.closeMode&&!this.currentSourceInvalid&&(observedObliqueFaceGuardVeto([...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s)||(observedOutwardPairedDepthReturnVeto([...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s)||observedOutwardPairedDepthReturnVeto([...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s==='left'?'right':'left'))||observedExtremeNarrowWaistTurnVeto([...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s)||observedCompactOppositeSpreadVeto([...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s)||observedPairedDepthBurstVeto([...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s)||observedPairedDepthReturnVeto([...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s)||observedBilateralCompactDepthPulseVeto([...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s)||observedWaistTorsoTurnVeto(
        [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s)||narrowHighGuardScalePulseVeto(
        [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s));
      const bouncedStraight=intervalTorso||associationLow||translatedGuard('punch')||!this.closeMode&&!this.currentSourceInvalid&&(guardedBilateralBounceVeto(
        [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s,'punch')||risingBounceLowUnfoldVeto(
        [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s));
      const highGuardTurn=!this.closeMode&&!this.currentSourceInvalid&&highGuardTurnStraightVeto(
        [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s);
      const loneGuardPan=!this.closeMode&&!this.currentSourceInvalid&&loneGuardPanStraightVeto(
        [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s);
      const staticFoldedPulse=!this.closeMode&&!this.currentSourceInvalid&&bilateralStaticFoldedPulseVeto(
        [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s);
      const foldedPlateau=!this.closeMode&&!this.currentSourceInvalid&&foldedGuardPlateauHookVeto(
        [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s);
      const bottomDrop=!this.closeMode&&!this.currentSourceInvalid&&isolatedBottomDropHookVeto(
        [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s);
      const torsoRise=!this.closeMode&&!this.currentSourceInvalid&&bilateralTorsoRiseVeto(
        [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}]);
      const overheadReturn=!this.closeMode&&!this.currentSourceInvalid&&overheadBlockReturnHookVeto(
        [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s);
      const lowTurningPlateau=!this.closeMode&&!this.currentSourceInvalid&&lowTurningPlateauVeto(
        [...this.history.slice(-4),{at:now,sourceAt:this.currentSourceAt,arms}],s);
      const lowShoulderReturn=!this.closeMode&&!this.currentSourceInvalid&&lowShoulderReturnHookVeto(
        [...this.history.slice(-2),{at:now,sourceAt:this.currentSourceAt,arms}],s);
      const faintFarGuard=!this.closeMode&&!this.currentSourceInvalid&&faintFarGuardLoweringVeto(
        [...this.history.slice(-4),{at:now,sourceAt:this.currentSourceAt,arms}],s);
      const torsoBoundGlove=!this.closeMode&&!this.currentSourceInvalid&&torsoBoundGloveVeto(
        [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s);
      const occludedSideStep=!this.closeMode&&!this.currentSourceInvalid&&occludedSideStepStraightVeto(
        [...sideStepWindow,{at:now,sourceAt:this.currentSourceAt,arms}],s);
      for(const h of candidates){
        const old=h.arms[s]!,d=sub(a.metric,old.metric);
        const projected=Math.hypot(a.image.x-old.image.x,a.image.y-old.image.y);
        const extension=a.elbow-old.elbow, reach=a.reach-old.reach,velocity=Math.hypot(d.x,d.y,d.z)/((now-h.at)/1000);
        const travel=Math.hypot(d.x,d.y,d.z), forward=-d.z;
        // A shoulder turn can halve the projected denominator and create a
        // huge apparent sweep while the glove is physically retracting. Do
        // not classify that as a strike without actual forward drive.
        if(!this.closeMode&&a.screenSpan<old.screenSpan*.72&&reach<-.10&&forward<.22)continue;
        const recentProjected=Math.hypot(a.image.x-recent.image.x,a.image.y-recent.image.y);
        const planar=projected>=.14&&travel>=.22&&recentProjected>=.04;
        const depth=forward>=.22&&extension>=11&&reach>=.10&&(projected>=.13||a.elbow>=125&&extension>=20);
        const elbowLift=old.elbowImage.y-a.elbowImage.y;
        // A hand that stays by the face is generally a block/parry. A foreshortened
        // punch can still overlap the face, but then the elbow must also drive.
        const imageOutward=Math.sign(image[`${s}_shoulder`].raw.x-image[`${s==='left'?'right':'left'}_shoulder`].raw.x);
        const withdrawing=(a.image.x-old.image.x)*imageOutward>.14;
        if(a.headScreen<.43&&!(a.image.y<-.08&&elbowLift>=.10&&projected>=.20&&recentProjected>=.04&&!withdrawing)&&!(depth&&a.elbow>=143&&extension>=25))continue;
        if(velocity<1.05||(!planar&&!depth))continue;
        // Avoid accepting an empty adjustment solely because a single world angle changes.
        const extending=extension>=15&&(reach>=.06||projected>=.22)&&a.elbow-recent.elbow>=2&&a.reach-recent.reach>=-.025;
        const outward=s==='left'?1:-1;
        const dxImage=(a.image.x-old.image.x)*imageOutward,dyImage=a.image.y-old.image.y;
        const metricSweep=outward*d.x<-.26&&Math.abs(d.x)>Math.abs(d.y)*1.25&&dxImage<-.16;
        // A close-up can flatten the metric sweep; strong across-body image
        // motion plus weak forward depth is also evidence for a hook.
        const projectedSweep=dxImage<-.38&&-dxImage>Math.abs(dyImage)*1.05&&forward<.15&&outward*d.x<-.16;
        const horizontal=(metricSweep||projectedSweep)&&extension>=7&&(a.metric.x-recent.metric.x)*outward<-.07&&a.elbow>=recent.elbow-3;
        const rising=-d.y>.27&&-d.y>Math.abs(d.x)*1.4&&old.metric.y>.30&&extension>=6&&a.metric.y-recent.metric.y<-.08;
        const diagonal=old.metric.y<-.23&&old.metric.x*outward>.22&&d.y>.25&&d.x*outward<-.18&&
          d.y<Math.abs(d.x)*2.6&&Math.abs(d.x)<d.y*2.2&&a.metric.y-recent.metric.y>.08&&projected>.25;
        if(!extending&&!horizontal&&!rising&&!diagonal)continue;
        // A diagonal phase of an upward arc can look horizontal for a
        // frame. A strong visible upward peak just observed from the same
        // low reference is better evidence than that noisy intermediate
        // frame. Only use it when the current candidate is also a rising hook.
        const priorRise=!this.closeMode&&horizontal&&old.metric.y>.30&&d.y<-.18&&dyImage<-.30&&
          this.history.some(f=>{
            const q=f.arms[s];if(!q||f.at<=h.at||now-f.at>115)return false;
            const up=old.image.y-q.image.y,metricUp=old.metric.y-q.metric.y;
            return q.metric.y<.20&&metricUp>.45&&up>.70&&up>Math.abs(q.image.x-old.image.x)*1.25;
          });
        // A frontal cross can appear to sweep inward while its fist
        // foreshortens over the face. A near-guard origin, fully opening
        // elbow and strong forward/reach evidence distinguish it from a
        // wide wind-up. Do not reclassify merely from elbow angle alone.
        const foreshortenedStraight=!this.closeMode&&foreshortenedStraightEvidence(a,old,forward,horizontal,depth);
        const kind=diagonal?'slash':rising||priorRise?'uppercut':horizontal&&a.elbow<145&&!foreshortenedStraight?'hook':'punch';

        // Lowering both hands into a resting stance is not a straight
        // punch. Keep real forward extension and upward/diagonal moves.
        // Lowering a bent forearm below its shoulder (e.g. returning from
        // a biceps curl) is not a frontal jab unless there is forward drive.
        // Both the projected and metric streams must agree on downward motion.
        if(!this.closeMode&&kind==='punch'&&a.image.y>.10&&dyImage>.10&&d.y>.17&&Math.abs(dxImage)<.18&&
          (forward<.18||a.elbow<115&&dyImage>.14&&!(forward>.35&&extension>=18&&reach>.18)))continue;
        if(!this.closeMode&&nonCloseCoverVeto(kind,a.elbow,a.headScreen,old.headScreen,projected,forward))continue;
        const oldOther=h.arms[opposite];
        const nonStrikeScore=travel+projected+Math.max(0,extension)/80;
        const waistNonStrike=!this.closeMode&&kind==='punch'&&lastObservation?.arms[s]&&
          handsOnWaistVeto(a,old,lastObservation.arms[s]!,other,oldOther,lastObservation.arms[opposite],
            this.history.filter(f=>f.at>=h.at),s,now);
        const recenteredFolded=!this.closeMode&&!this.currentSourceInvalid&&bilateralFoldedRecenterVeto(a,old,
          [...this.history.slice(-3),{at:now,sourceAt:this.currentSourceAt,arms}],s);
        const confirmedStraightNonStrike=!this.closeMode&&kind==='punch'&&(bouncedStraight||highGuardTurn||loneGuardPan||staticFoldedPulse||recenteredFolded||lowOutwardOpening||lowEdgeTranslation||pairedLowRetreat||bottomEdgeSpread||claspRise||overheadHeldLow||torsoBoundGlove||lowTurningPlateau||occludedSideStep||compactParryStraightVeto(a,old,recent,
          other,oldOther,lastObservation?.arms[s],gap)||waistNonStrike||
          bilateralLowRestSpreadVeto(a,old,recent,other,oldOther,s,Math.sign(ls.x-rs.x)));
        if(kind==='uppercut'&&(lowGuardReturn||turnedLowGuard||hangingOverhead)){
          if(!rejectedNonStrike||nonStrikeScore>rejectedNonStrike.score)rejectedNonStrike={rest:old,score:nonStrikeScore};
          continue;
        }
        const confirmedCover=!this.closeMode&&kind==='uppercut'&&(compactFaceCoverRiseVeto(a,old,other)||lateralParryRiseVeto(a,old,recent,other,oldOther));
        const waistReturn=!this.closeMode&&kind==='hook'&&lastObservation?.arms[s]&&
          waistReturnHookVeto(a,old,lastObservation.arms[s]!,other,oldOther,lastObservation.arms[opposite],
            this.history.filter(f=>f.at>=h.at),s,now);
        const lapSlide=lapExcursion&&(kind==='hook'||kind==='punch')&&lapSlideCandidateCompatible(a,old,recent);
        const confirmedSweep=!this.closeMode&&kind==='hook'&&(staticFoldedPulse||recenteredFolded||foldedPlateau||bottomDrop||bilateralLongLowering||torsoRise||overheadReturn||lowShoulderReturn||faintFarGuard||torsoBoundGlove||profileGuardScaleVeto(a,old,recent)||waistReturn||lapSlide||
          loweringExtendedSweepVeto(a,old,recent,other,oldOther));
        const confirmedLift=simultaneousLift&&(kind==='punch'||kind==='uppercut');
        const confirmedDiagonal=!this.closeMode&&kind==='slash'&&foldedDiagonalReturnVeto(a,old,recent,other);
        const oppositeParry=this.used[opposite];
        const passiveParry=!this.closeMode&&!!oppositeParry?.pairedParry&&now-oppositeParry.at<=120&&pairedParryOtherVeto(a,old,other,kind);
        if(confirmedStraightNonStrike||kind==='uppercut'&&bouncedUpper||confirmedCover||confirmedSweep||lapSlide||confirmedLift||confirmedDiagonal||passiveParry){
          if(!rejectedNonStrike||nonStrikeScore>rejectedNonStrike.score)rejectedNonStrike={rest:old,score:nonStrikeScore,pairedParry:confirmedCover?true:undefined};
          continue;
        }
        // A newly unlocked compact guard is not itself a forward strike.
        // Keep the new arm slot available but require actual departure in
        // at least one elbow stream before classifying its first straight
        // or hook. Other recognizers and existing arm slots are unchanged.
        if(!this.closeMode&&this.compactRestart[s]&&(kind==='punch'||kind==='hook')&&
          !compactRestartDeparture(a))continue;
        // Sparse frames leave less evidence for interpreting depth changes.
        // Require observable opening of the projected arm, or an unusually
        // clear metric extension with forward drive, not a bent glove's
        // motion caused by the other shoulder turning.
        if(gap>=85&&kind==='punch'&&!(a.projectedElbow>=105&&a.projectedElbow-old.projectedElbow>=20&&a.elbow>=105||
          depth&&a.elbow>=135&&extension>=25&&reach>=.18))continue;
        // If both views agree that the forearm is still folded, a noisy
        // depth change of a glove returning to guard is not a straight.
        // Never reject a foreshortened fist with an actually open metric elbow.
        if(!this.closeMode&&foldedStrikeVeto(kind,a.elbow,a.projectedElbow,a.headScreen,false))continue;
        // The other arm may rotate the shoulder reference and cause a
        // dramatic monocular-depth change in a stationary protective glove.
        // A second strike requires an independent departure from cover or
        // an open elbow; do not merely impose a slower two-hand cooldown.
        if(!this.closeMode&&kind==='punch'&&heldCover)continue;
        if(!this.closeMode&&kind==='punch'&&bilateralGuardReturnVeto(a,old,recent,arms[s==='left'?'right':'left'],h.arms[s==='left'?'right':'left']))continue;
        if(!this.closeMode&&kind==='punch'&&a.elbow<105&&d.y>.10&&dyImage>.12&&Math.abs(dxImage)<.27&&forward<.35)continue;
        // Low outward balancing movements after a turn may appear to have
        // depth drive relative to an old frame. Require a coherent current
        // extension rather than firing from the return/rotation phase:
        // the immediately adjacent image elbow is folding, world elbow and
        // reach are no longer opening, and the glove is already below chest.
        const latest=lastObservation?.arms[s];
        if(!this.closeMode&&kind==='punch'&&latest&&lowReturnVeto(a,latest,imageOutward))continue;
        if(kind==='punch'&&a.image.y>.57&&a.image.y>old.image.y+.07&&
          !(forward>.35&&a.elbow>=130&&extension>=18))continue;
        const score=travel+projected+Math.max(0,extension)/80;
        if(!this.closeMode&&(kind==='punch'||kind==='hook')&&
          compactBilateralGuardVeto(a,old,recent,arms[s==='left'?'right':'left'],h.arms[s==='left'?'right':'left'])){
          if(!rejectedNonStrike||score>rejectedNonStrike.score)rejectedNonStrike={rest:old,score};
          continue;
        }
        if(!this.closeMode&&kind==='punch'&&(danglingStraightVeto(a,old)||narrowDanglingVeto(a,old,recent)||trailingStraightVeto(a,old,recent)||foldedLowOutwardVeto(a,old,recent,imageOutward)||
          loweringCurlVeto(a,old,arms[s==='left'?'right':'left'],h.arms[s==='left'?'right':'left'],imageOutward)||
          lowBilateralRetractionVeto(a,old,recent,arms[s==='left'?'right':'left'],h.arms[s==='left'?'right':'left'])||
          bilateralLowInwardRetractionVeto(a,old,recent,arms[s==='left'?'right':'left'],h.arms[s==='left'?'right':'left'])||
          lateralPress&&a.elbow<112&&forward<.30&&extension<35||lowSpread||staggeredCircle)){
          if(!rejectedNonStrike||score>rejectedNonStrike.score)rejectedNonStrike={rest:old,score};
          continue;
        }
        if(score>best.score){best={eligible:true,forward:forward>=.22&&extension>=11&&reach>=.10
          &&(!this.closeMode||anchor.metric.z-a.metric.z>.18&&a.elbow-anchor.elbow>=10&&a.reach-anchor.reach>.06),depth:forward,score,kind,straightConfirmed:foreshortenedStraight};bestRest=old;}
      }
      // A rejected non-strike excursion still occupied this physical arm.
      // Clear its trajectory until an observed return, not a game hit or
      // a global cooldown. Otherwise a later sample of the same non-strike
      // cycle can simply re-trigger the false attack.
      if(!bestRest&&rejectedNonStrike){
        this.used[s]={at:now,rest:rejectedNonStrike.rest,strike:a,pairedParry:rejectedNonStrike.pairedParry};
        continue;
      }
      if(bestRest&&!(this.lastHit&&this.lastHit.side!==s&&now-this.lastHit.at<260&&best.score<this.lastHit.score*.95)){
        if(!this.closeMode){this.arms[s]=best;this.references[s]=bestRest;continue;}
        const current=this.pending[s];
        if(!current){
          let low=a,lowAt=now;
          for(const f of this.history){const p=f.arms[s];if(p&&p.image.y>low.image.y){low=p;lowAt=f.at;}}
          this.pending[s]={start:now,at:now,peak:excursion,best,arm:a,rest:anchor,low,lowAt,
            bodyDrive:best.kind==='punch'&&bodyOpeningProof(a,anchor)?{arm:a,at:now}:undefined,
            openDrive:best.kind==='punch'&&a.elbow>=105&&a.elbow-anchor.elbow>=10&&a.reach-anchor.reach>=.12?{arm:a,at:now}:undefined};
        }
        else if(best.score>current.best.score)current.best=best;
        // A truly bilateral push is allowed to confirm without waiting for
        // two different peak timestamps; single-hand cues stay pending.
        // The early bilateral shortcut must use the same folded-arm veto
        // as a confirmed individual close-camera strike. Otherwise lowering
        // both bent gloves can manufacture a push from noisy depth alone.
        if(best.forward&&!foldedStrikeVeto('punch',a.elbow,a.projectedElbow,a.headScreen,true)){
          this.arms[s]=best;this.references[s]=anchor;
        }

      }
    }
    if(!this.canPush())for(const s of BODY_SIDES)if(this.pending[s]){this.arms[s]=empty();delete this.references[s];}
    this.history.push({at:now,sourceAt:this.currentSourceInvalid?undefined:this.currentSourceAt,sourceInvalid:this.currentSourceInvalid,arms});
  }
  private clearReturnPeaks(){
    this.compactRestart={};
    for(const s of BODY_SIDES)if(this.used[s]){delete this.used[s]!.returnPeak;delete this.used[s]!.returnPeakLast;delete this.used[s]!.returnPeakSourceLast;delete this.used[s]!.fastClose;delete this.used[s]!.nearCadenceSourceAt;}
  }
  /** During a measured leg reservation, balancing-arm observations
   * must not remain queued as an attack for the first free frame.
   * Preserve hand-use/cooldown state, but restart the measured trajectory. */
  discardLegMotion(now:number){
    this.clearReturnPeaks();
    this.history=[];this.skipProofHistory=[];this.transportHistory=[];this.waveHistory=[];this.pending={};this.anchors={};this.references={};this.strikePeaks={};
    this.arms={left:empty(),right:empty()};this.lowVerticalHistory=[];this.partialLiftHistory=[];this.partialLiftUntil={};this.profileStraight.reset();
    this.start=now-200;this.pushAligned=false;
  }
  /** After a strong lateral leg reservation, trust a fresh observed
   * quiet glove rather than a balance-swing return. Do not need a frontal
   * stance (side-view recovery is valid), but still require actual samples. */
  isPostLegResting(side:Side,now:number){
    const hs=this.history.filter(f=>now-f.at<=170);
    if(hs.length===2){
      const gap=hs[1].at-hs[0].at,a=hs[0].arms[side],b=hs[1].arms[side];
      if(gap>=85&&gap<=150&&a&&b&&a.elbow<=105&&b.elbow<=105&&
        Math.abs(b.reach-a.reach)<.12&&dist(a.metric,b.metric)<.15&&
        Math.hypot(a.image.x-b.image.x,a.image.y-b.image.y)<.15)return true;
    }
    if(hs.length<3||now-hs[0].at<80)return false;
    const first=hs[0].arms[side];
    if(!first)return false;
    return hs.every(f=>{
      const a=f.arms[side];
      return !!a&&(a.elbow<=115||a.image.y>.45&&a.metric.y>.35)&&
       dist(a.metric,first.metric)<.23&&Math.hypot(a.image.x-first.image.x,a.image.y-first.image.y)<.23;
    });
  }
  isBilateralExercise(now:number){return this.available&&now<this.exerciseUntil;}
  /** A real guard often lies well ahead of the shoulder in a close webcam.
   * A reacquired hand may re-arm only after a visible, bent, quiet hold;
   * absolute image depth cannot define rest for every player. */
  isResting(side:Side,now:number):boolean{
    if(!this.available)return false;
    if(!this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&
      (observedDistantNeutralRest(this.history.slice(-3))||observedDistantForeshortenedGuard(this.history.slice(-4))))return true;
    // Close boxing: a quick compact guard between strikes can be visible
    // for only 80 ms. Three actual, consecutive, strongly folded and
    // quiet observations demonstrate reacquisition; never use an unseen
    // wrist or the extended portion of a fast combination.
    if(this.closeMode){
      if(sparseSettledReturn(this.history.slice(-3).map(f=>({at:f.at,arm:f.arms[side]})),now))return true;
      if(quickCompactReacquire(this.history.slice(-3).map(f=>({at:f.at,arm:f.arms[side]})),now))return true;
      if(lowCompactReturnProof(this.history.slice(-4).map(f=>({at:f.at,arm:f.arms[side]})),now))return true;
      const compact=this.history.filter(f=>now-f.at<=110).map(f=>({at:f.at,arm:f.arms[side]}));
      // A contiguous suffix allows the observed first compact frame to
      // follow a moving return; no interior observations are skipped.
      for(let i=0;i<=compact.length-5;i++)if(highCadenceCompactReacquire(compact.slice(i),now))return true;
    }
    let history=this.history.filter(f=>now-f.at<=155);
    // At actual 8–12 FPS, a returning hand can be held still for the
    // full 200–260ms but never produce three observations in 155ms.
    // Accept three measured sparse frames only if both intervals are
    // in the supported range. No resampling, no missing-wrist bridge.
    if(history.length<3){
      const sparse=this.history.slice(-3);
      if(sparseRestCadence(sparse.map(f=>f.at),this.closeMode))
        history=sparse;
    }
    if(history.length<3||now-history[0].at<100)return false;
    const first=history[0].arms[side],last=history[history.length-1]?.arms[side];
    if(!first||!last||last.elbow>115&&!(last.image.y>.45&&last.metric.y>.35))return false;
    return history.every(f=>{
      const a=f.arms[side];
      return !!a&&(this.closeMode||a.rearmQuality)&&(a.elbow<=120||a.image.y>.45&&a.metric.y>.35)&&dist(a.metric,first.metric)<(this.closeMode ? .20 : .25)
        &&Math.hypot(a.image.x-first.image.x,a.image.y-first.image.y)<(this.closeMode ? .20 : .25);
    });
  }
  /** Reacquisition by a scalar Z crossing is only a fallback. When real
   * geometry proves the arm is still extended across the body, retain
   * the return reservation instead of admitting stale evidence. */
  blocksScalarReturn(side:Side){
    return this.available&&!this.teacher&&!this.currentSourceInvalid&&
      observedCrossedExtensionInsteadOfReturn(this.history.slice(-3),side);
  }
  rearmStable(side:Side,now:number):void {
    delete this.compactRestart[side];
    // Reacquired bent-and-quiet arm is a NEW resting pose, even if raw Z
    // stays far in front of the shoulder. Keep only the verified rest window.
    for(const f of this.history)if(now-f.at>155)delete f.arms[side];
    delete this.used[side];delete this.pending[side];delete this.references[side];
    this.arms[side]=empty();
    if(this.closeMode){
      const last=this.history[this.history.length-1]?.arms[side];
      if(last)this.anchors[side]=last;
    }
  }
  /** Advisory only: current observed metric geometry, not a strike
   * guarantee or a claim that a physically occluded wrist is visible. */
  hasCurrentMeasuredArm(side:Side,now:number):boolean{
    const current=this.history[this.history.length-1];
    return !!current&&current.at===now&&!current.sourceInvalid&&measuredArmGeometry(current.arms[side]);
  }
  /** Read-only offline replay diagnostics, with no changes to recognizer state. */
  diagnosticSnapshot(now:number){
    const current=this.history[this.history.length-1];
    return {available:this.available,close:this.closeMode,modeDecided:this.modeDecided,
      shielded:now<this.shieldUntil,exercise:now<this.exerciseUntil||now<this.lowExerciseUntil,
      arms:Object.fromEntries(BODY_SIDES.map(side=>{
        const observation=current?.at===now?current.arms[side]:undefined;
        const candidate=this.pending[side],used=this.used[side];
        return [side,{observed:!!observation,eligible:this.arms[side].eligible,canHit:this.canHit(side),
          kind:this.arms[side].kind,pending:!!candidate,peakKind:candidate?.best.kind??null,pendingRest:candidate?structuredClone(candidate.rest):null,pendingPeak:candidate?structuredClone(candidate.arm):null,
          waitingForReturn:!!used,usedAt:used?.at??null,usedRest:used?structuredClone(used.rest):null,usedStrike:used?.strike?structuredClone(used.strike):null,elbow:observation?.elbow??null,projectedElbow:observation?.projectedElbow??null,
          reach:observation?.reach??null,image:observation?{...observation.image}:null,metric:observation?{...observation.metric}:null}];
      }))};
  }
  /** Read-only final upper-mode non-strike check; does not consume a hit or
   * reserve a global cooldown. Each candidate must have its own evidence. */
  lowReciprocalTransport(side:Side){
    if(!this.closeCandidate||!this.closeMode||this.teacher||this.currentSourceInvalid)return false;
    return [7,8,9].some(n=>observedCloseLowReciprocalTransport(this.transportHistory.slice(-n),side))||
      observedCloseOneGapLowReciprocal(this.transportHistory.slice(-8),side);
  }
  lowPairedHookRetreat(side:Side){
    if(!this.closeCandidate||!this.closeMode||this.teacher||this.currentSourceInvalid)return false;
    return [7,8,9].some(n=>observedCloseLowPairedHookRetreat(this.transportHistory.slice(-n),side))||
      [8,9,10].some(n=>observedCloseLowSettledHookExchange(this.transportHistory.slice(-n),side))||
      [7,8,9,10].some(n=>observedCloseLowHookEndpointCorrection(this.transportHistory.slice(-n),side))||
      observedCloseLowLongHookRetreat(this.transportHistory.slice(-10),side)||
      observedCloseSparseLowHookSway(this.transportHistory.slice(-6),side)||
      observedCloseLowGuardLiftHook(this.transportHistory.slice(-8),side)||
      observedClosePinnedShoulderHook(this.transportHistory.slice(-4),side)||
      observedCloseCrossedLowSlideHook(this.transportHistory.slice(-8),side)||
      observedCloseWrapCrossContactTransport(this.transportHistory.slice(-7),side);
  }
  oppositePinnedScalePunch(side:Side){
    if(!this.closeCandidate||this.teacher||this.currentSourceInvalid||this.lastHit?.side===side||
      !this.lastHit?.single||this.lastHit.kind!=='punch')return false;
    return observedOppositePinnedScalePunch(this.history.slice(-4),side,this.lastHit.sourceAt);
  }
  /** A rejected association is a tracking break, not a consumed strike.
   * Keep the other arm's history and clocks intact; do not allow the
   * same bad geometry to fire on the very next observation. */
  distantCrossedWristHook(side:Side){
    return this.closeCandidate&&!this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&(observedDistantCrossedWristJumpHook(this.history.slice(-4),side));
  }
  distantLowPairedVerticalFold(side:Side){
    return !this.closeCandidate&&!this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&(observedDistantLowPairedVerticalFold(this.history.slice(-9),side)||observedDistantRisingLowHand(this.history.slice(-4),side)||observedSparseHangingPairSlide(this.history.slice(-4),side));
  }
  distantFoldedPlacementHook(side:Side){
    return !this.closeCandidate&&!this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&observedDistantFoldedPlacementHook(this.history.slice(-6),side);
  }
  distantOrdinaryHook(side:Side){
    return !this.closeCandidate&&!this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&observedDistantDownwardPlacementHook(this.history.slice(-7),side);
  }
  oppositeReacquisitionGuardDrop(side:Side){
    return this.closeCandidate&&!this.teacher&&!this.currentSourceInvalid&&
      (observedOppositeReacquisitionGuardDrop(this.history.slice(-4),side)||observedLateCompactGuardReturn(this.history.slice(-6),side)||observedSparseLateGuardSettle(this.history.slice(-6),side));
  }
  /** Reject a proved ordinary or unreliable excursion without pretending
   * that a game hit occurred. Preserve observations and the opposite
   * association. Reuse the existing observed-return lifecycle; no attack
   * cooldown is set in either recognition profile. */
  reserveObservedReciprocalWave(side:Side,now:number,hook=false){
    if(this.closeMode||this.teacher||this.currentSourceInvalid)return false;
    const f=this.waveHistory;
    if(![4,5].some(n=>observedObliqueReciprocalWave(f.slice(-n),side))&&![4,9].some(n=>observedCadenceReciprocalWave(f.slice(-n),side))&&![3,4].some(n=>observedPhaseReciprocalWave(f.slice(-n),side))&&!observedMixedReciprocalWave(f.slice(-5),side)&&!observedExtendedLateralTransport(f.slice(-4),side)&&!observedLowShufflePinnedArm(f.slice(-5),side)&&!observedNativeShuffleTransport(f.slice(-6),side)&&!observedNativeLowFoldReturn(f.slice(-7),side)&&!observedLateralCrossSwing(f.slice(-5),side)&&!observedNativeCrossSwingRise(f.slice(-10),side)&&!observedDownwardExtendedCross(f.slice(-5),side)&&!observedCollapsingCrossHook(f.slice(-8),side)&&!observedSparseExtendedCross(f.slice(-4),side)&&!observedSparseDownwardCross(f.slice(-5),side)&&!observedSparseCrossFold(f.slice(-5),side)&&!observedCrossDownwardOpposite(f.slice(-4),side)&&!observedBalanceStraightProjection(f.slice(-6),side)&&!observedFoldedSkaterLift(f.slice(-7),side)&&!observedSkaterFoldReacquisition(f.slice(-4),side)&&!observedSkaterDownwardPlacement(f.slice(-6),side)&&!(hook&&observedObliqueWaveSettledReturn(f.slice(-5),side)))return false;
    const rest=this.references[side]??f.find(h=>!!h.arms[side])?.arms[side],strike=f[f.length-1]?.arms[side];
    if(!rest||!strike)return false;
    this.used[side]={at:now,rest,strike};delete this.pending[side];delete this.references[side];delete this.strikePeaks[side];this.arms[side]=empty();return true;
  }
  rearwardRecoveryArm(side:Side){return !this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&observedRearwardRecoveryArm(this.skipProofHistory.slice(-4),side);}
  reserveObservedBalanceArm(side:Side,kind:'punch'|'slash'|'uppercut',now:number){
    if(this.teacher||this.currentSourceInvalid||this.used[side])return false;
    const f=this.history;
    const closeMachineArc=this.closeMode&&kind==='uppercut'&&observedCloseWeakFixedWristArc(f.slice(-4),side);
    if(this.closeMode&&!closeMachineArc)return false;
    if(!closeMachineArc&&!(kind!=='slash'&&observedShelfReachWithLowCounterarm(f.slice(-3),side))&&!(kind==='punch'&&(observedLowArmDuringOppositeLift(f.slice(-3),side)||observedLowHeldArmUnderShelfReach(f.slice(-3),side)))&&!(kind!=='slash'&&(observedDistantShelfLift(f.slice(-3),side)||observedDistantShelfLift(f.slice(-4),side)))&&!(kind==='slash'&&observedWeakRearRowSlash(f.slice(-4),side))&&!observedSparseBalanceArm(f.slice(-4),side,kind)&&!observedSparseBalanceArm(f.slice(-5),side,kind)&&
      !(kind==='uppercut'&&(observedFoldedBalanceLift(f.slice(-4),side)||observedRearwardSquatRelease(f.slice(-4),side)||observedNativeReciprocalSkipLift(f.slice(-7),side)))&&
      !(kind==='punch'&&(observedNativeSkipHangingTransport(f.slice(-6),side)||observedCadenceReciprocalLowArmTransport(this.skipProofHistory.slice(-4),side)||observedCadenceReciprocalLowArmTransport(this.skipProofHistory.slice(-5),side)||observedRearwardHangingCross15Hz(f.slice(-3),side)||observedSparsePinnedGuardAcrossGap(f.slice(-3),side)))&&
      !(kind!=='slash'&&(observedReciprocalLocomotionLift(f.slice(-8),side)||observedReciprocalLocomotionLift(f.slice(-3),side)))&&
      !(kind!=='slash'&&observedPriorReciprocalBorderLift(this.skipProofHistory.slice(-8),side))&&
      !(kind==='uppercut'&&(observedSparseReciprocalLongRetreat(this.skipProofHistory.slice(-4),side)||observedSparseReciprocalLowGuardSwing(this.skipProofHistory.slice(-4),side)||this.priorGapBorderVeto[side]))&&
      !(kind==='uppercut'&&!this.closeCandidate&&(observedUnstableElevatedShoulderTransport(f.slice(-5),side)||observedUnpairedExtendedRearwardLift(f.slice(-4),side)))&&
      !(kind!=='slash'&&(observedFarHandlePressReturn(f.slice(-5),side,kind)||observedFarHandlePressReturn(f.slice(-4),side,kind)||observedFarHandlePressReturn(f.slice(-3),side,kind)||observedPairedSuspensionTransport(f.slice(-4),side,kind)||observedPairedSuspensionTransport(f.slice(-3),side,kind))))return false;
    const rest=this.references[side]??f.find(h=>!!h.arms[side])?.arms[side],strike=f[f.length-1]?.arms[side];
    if(!rest||!strike)return false;
    this.used[side]={at:now,rest,strike};delete this.pending[side];delete this.references[side];delete this.strikePeaks[side];this.arms[side]=empty();return true;
  }
  reserveObservedNonStrike(side:Side,kind:'punch'|'hook',now:number){


    if(this.teacher||this.currentSourceInvalid||this.used[side])return false;
    const f=this.history;
    const opposite=this.used[side==='left'?'right':'left'];
    const transport=kind==='hook'&&!this.closeCandidate&&!this.closeMode&&observedPairedObjectTransportFinish(f.slice(-8),side);
    const complementaryReturn=kind==='punch'&&!this.closeCandidate&&!this.closeMode&&opposite?.ordinaryTransport===true&&
      now>opposite.at&&now-opposite.at<=150&&observedPairedOutwardReturn(f.slice(-4),side);
    const highFold=kind==='punch'&&(this.closeMode&&observedCloseHighFoldedPair(f.slice(-4),side)||observedCloseFoldedOutwardLowering(f.slice(-4),side)||observedPairedCompactLateralGesture(f.slice(-4),side));
    const borderReturn=kind==='punch'&&this.closeMode&&this.lastHit?.side!==side&&this.lastHit?.single&&this.lastHit.kind==='punch'&&observedCloseBorderGuardRetreat(f.slice(-3),side,this.lastHit.sourceAt);
    const proof=kind==='hook'
      ?(!this.closeMode&&observedUnpairedDownwardScaleHook(f.slice(-4),side))||this.closeCandidate&&!this.closeMode&&observedSparseCrossedDescent(f.slice(-3),side)||transport||this.distantFoldedPlacementHook(side)||!this.closeMode&&observedHipPinnedTrunkHook(f.slice(-4),side)||!this.closeMode&&(observedPairedFoldedBalanceHook(f.slice(-4),side)||observedLateralRetreatHook(f.slice(-4),side))
      :!this.closeCandidate&&!this.closeMode&&(observedDistantTorsoLiftReturn(f.slice(-4),side)||observedUnpairedScaleCollapse(f.slice(-6),side)||observedSparseOverheadPairedMotion(f.slice(-4),side)||observedLowBalanceArmDrop(f.slice(-5),side)||observedWeakPairedLowTransport(f.slice(-7),side)||observedDistantOutwardCircle(f.slice(-4),side))||!this.closeMode&&observedWeakCrossSweepPunch(f.slice(-4),side)||observedPairedBandOpening(f.slice(-4),side)||!this.closeMode&&(observedReciprocalMarchArm(f.slice(-4),side)||observedLongReciprocalSwing(f.slice(-4),side)||observedLateralRearwardReturn(f.slice(-4),side)||observedLateralCompactReassociation(f.slice(-4),side))||
        observedUncorroboratedWristAssociation(f.slice(-8),side)||!this.closeMode&&(observedFarFoldedPressAssociation(f.slice(-4),side)||observedFarFoldedPressAssociation(f.slice(-3),side))||complementaryReturn||this.closeCandidate&&!this.closeMode&&observedSparseFoldedBalance(f.slice(-4),side);
    const handleTransport=!this.closeCandidate&&!this.closeMode&&observedDistantPairedHandleTransport(f.slice(-4),side);
    const seatedSlide=kind==='hook'&&this.closeCandidate&&!this.closeMode&&observedSparseSeatedHandleSlide(f.slice(-4),side);
    const seatedPaired=!this.closeMode&&observedBilateralSeatedHandleDrop(f.slice(-4),side);
    const distantHandleRelease=kind==='punch'&&!this.closeCandidate&&!this.closeMode&&observedDistantLowHandleRelease(this.skipProofHistory.slice(-4),side);
    const foldedHandExchange=kind==='hook'&&!this.closeCandidate&&!this.closeMode&&observedFoldedHandExchange(this.skipProofHistory.slice(-4),side);
    const lowPlacement=kind==='punch'&&!this.closeMode&&(observedSparseLowPlacementCross(f.slice(-3),side)||observedLowArmDuringOppositeLift(f.slice(-3),side)||observedLowHeldArmUnderShelfReach(f.slice(-3),side));
    const pairedLowPlacement=kind==='hook'&&(!this.closeMode&&(observedDistantPairedLowPlacement(f.slice(-4),side)||observedDistantPairedCarryRetreat(f.slice(-4),side))||observedPairedChestReleaseCross(f.slice(-4),side)||observedFoldedCrossDownRelease(f.slice(-4),side));
    const machineProof=kind==='punch'&&(this.closeMode?(observedClosePairedDescendingExtension(f.slice(-4),side)||observedCloseWeakInwardWristSettle(f.slice(-5),side)):!this.closeCandidate&&(observedFarFoldedPairedHandleLift(f.slice(-4),side)||observedFarSinglePinnedAcrossTorso(f.slice(-4),side)));
    const observedPalms=kind==='punch'?(!this.closeMode&&observedRearHandlePullReturn(f.slice(-4),side)||this.closeMode&&observedCloseLateralPalmReturn(f.slice(-4),side)):!this.closeMode&&observedFoldedLapPalmLift(f.slice(-4),side);
    const pinnedLeadTurn=kind==='punch'&&!this.closeMode&&observedDistantPinnedLeadDuringTurn(f.slice(-4),side);
    if(!pinnedLeadTurn&&!observedPalms&&!machineProof&&!proof&&!handleTransport&&!seatedSlide&&!seatedPaired&&!highFold&&!borderReturn&&!lowPlacement&&!pairedLowPlacement&&!distantHandleRelease&&!foldedHandExchange)return false;
    const rest=this.references[side]??f.find(h=>!!h.arms[side])?.arms[side],strike=f[f.length-1]?.arms[side];
    if(!rest||!strike)return false;
    this.used[side]={at:now,rest,strike,...(transport?{ordinaryTransport:true as const}:{})};delete this.pending[side];delete this.references[side];delete this.strikePeaks[side];
    this.arms[side]=empty();return true;
  }
  discardPinnedScaleAssociation(side:Side){
    for(const f of this.history)delete f.arms[side];
    for(const f of this.transportHistory)delete f.arms[side];
    for(const f of this.waveHistory)delete f.arms[side];
    delete this.pending[side];delete this.references[side];delete this.strikePeaks[side];
    delete this.anchors[side];delete this.compactRestart[side];
    this.arms[side]=empty();
  }
  lowPinnedWristTransport(side:Side){
    if(!this.closeCandidate||this.closeMode||this.teacher||this.currentSourceInvalid)return false;
    return observedDistantLowRetractingArm(this.history.slice(-4),side)||[6,7,8].some(n=>observedDistantLowPinnedWristTransport(this.history.slice(-n),side));
  }
  canHit(side:Side){
    const a=this.arms[side],other=this.arms[side==='left'?'right':'left'];
    return a.eligible&&(!other.eligible||this.canPush()||a.score>other.score*1.16);
  }
  fastRepeatOf(side:Side){return this.canHit(side)?this.arms[side].fastRepeatOf:undefined;}
  recoveredStraight(side:Side){return this.arms[side].recoveredFrontal===true&&this.canHit(side);}
  confirmsSparseRearStraightReturn(side:Side){
    return !this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&!this.used[side]&&
      this.arms[side].kind==='punch'&&!this.canPush()&&this.canHit(side)&&
      (observedSparseRearStraightReturn(this.history.slice(-4),side)||!!observedSparseScaleGuardStraight(this.waveHistory.slice(-4),side)||!!observedNativeGuardOpening(this.waveHistory.slice(-5),side)||!!observedVerySparseGuardOpening(this.waveHistory.slice(-3),side)||!!observedNativeForwardGuardOpening(this.waveHistory.slice(-5),side)||!!observedVerySparseForwardGuardOpening(this.waveHistory.slice(-3),side)||!!observedCadenceGuardOpening(this.waveHistory.slice(-5),side)||!!observedCadenceGuardOpening(this.waveHistory.slice(-3),side)||observedLowAngleRisingStraightReturn(this.waveHistory.slice(-5),side)||!!observedSideCrossReopen(this.waveHistory.slice(-5),side));
  }
  reserveOppositeGuardScaleRebound(side:Side,now:number){
    const other=side==='left'?'right':'left',last=this.lastHit;
    if(this.closeMode||this.teacher||this.currentSourceInvalid||this.used[side]||
       last?.side!==other||!last.single||last.kind!=='punch'||this.used[other]?.acceptedSingle!==true||
       !(observedOppositeGuardScaleRebound(this.waveHistory.slice(-8),side,last.sourceAt)||observedNativeOppositeGuardRebound(this.waveHistory.slice(-4),side,last.sourceAt)))return false;
    const f=this.waveHistory,rest=this.references[side]??f.find(h=>!!h.arms[side])?.arms[side],strike=f[f.length-1]?.arms[side];
    if(!rest||!strike)return false;
    this.used[side]={at:now,rest,strike};delete this.pending[side];delete this.references[side];delete this.strikePeaks[side];this.arms[side]=empty();return true;
  }
  confirmsSparseUppercutReturn(side:Side){
    return !this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&!this.used[side]&&
      this.arms[side].kind==='uppercut'&&!this.canPush()&&this.canHit(side)&&
      (observedSparseUppercutReturn(this.history.slice(-4),side)||observedWidePhaseUppercutReturn(this.history.slice(-3),side)||(!this.lastHit&&observedLowAngleFirstRisingArm(this.history.slice(-3),side)));
  }
  confirmsSparseTrackingReturnPulse(side:Side,allowObliqueFar=false){
    return !this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&!this.used[side]&&
      this.arms[side].kind==='punch'&&!this.canPush()&&this.canHit(side)&&
      (this.closeCandidate&&observedFarNativeLowGuardReentry(this.history.slice(-5),side)||observedSparseTrackingReturnPulse(this.history.slice(-3),side)||allowObliqueFar&&observedSparseTrackingReturnPulse(this.history.slice(-4),side,true));
  }
  confirmsFarObliqueCompactPulse(side:Side){
    return this.closeCandidate&&!this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&!this.used[side]&&
      this.arms[side].kind==='punch'&&!this.canPush()&&this.canHit(side)&&
      observedFarObliqueCompactPulse(this.history.slice(-4),side);
  }
  confirmsNearCadenceGuardPulse(side:Side){
    return !this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&!this.used[side]&&
      this.arms[side].kind==='punch'&&!this.canPush()&&this.canHit(side)&&
      observedNearCadenceGuardPulse(this.history.slice(-3),side);
  }
  confirmsFullTrackingReturnPulse(side:Side){
    return !this.closeCandidate&&!this.teacher&&!this.currentSourceInvalid&&!this.used[side]&&
      this.arms[side].kind==='punch'&&!this.canPush()&&this.canHit(side)&&
      (observedFullTrackingReturnPulse(this.history.slice(-3),side)||!!observedMidCadenceSideStraight(this.history.slice(-3),side)||this.confirmsSparseTrackingReturnPulse(side,true));
  }
  confirmsShortVisiblePulse(side:Side){return this.arms[side].shortVisiblePulse===true&&this.canHit(side);}
  confirmsStraight(side:Side){return this.arms[side].straightConfirmed===true&&this.canHit(side);}
  confirmsCompactGuardStraightSubtype(side:Side){
    return this.closeCandidate&&!this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&!this.used[side]&&
      this.arms[side].kind==='punch'&&!this.canPush()&&this.canHit(side)&&observedCompactGuardStraightSubtype(this.history.slice(-6),side);
  }
  confirmedSparseKind(side:Side){return this.arms[side].sparseKindConfirmed===true&&this.canHit(side)?this.arms[side].kind:undefined;}
  hasObservedFrontalPush(){return this.observedPush&&this.canPush();}
  hasObservedSeparatedGuardLift(side:Side){
    if(!this.closeMode||this.teacher||this.currentSourceInvalid||!this.arms[side].observedFrontal||!this.canHit(side))return false;
    const f=this.history.slice(-4);
    return observedCloseSeparatedGuardLift(f,side)||observedCloseSeparatedGuardLift(f.slice(-3),side);
  }
  canPush(){
    const {left:l,right:r}=this.arms;
    // Require bilateral, similar forward extension; a turning hook or passive
    // opposite glove should not convert a single strike into a two-hand push.
    return this.pushAligned&&l.forward&&r.forward&&l.kind==='punch'&&r.kind==='punch'&&!l.straightConfirmed&&!r.straightConfirmed
      &&Math.min(l.depth,r.depth)>=Math.max(l.depth,r.depth)*.66
      &&Math.min(l.score,r.score)>=Math.max(l.score,r.score)*.70;
  }
  consume(side:Side,now:number,single=true){
    delete this.compactRestart[side];
    delete this.pending[side];
    const rest=this.references[side];if(rest){const strike=this.strikePeaks[side]??this.history[this.history.length-1]?.arms[side];
      this.used[side]={at:now,rest,strike,...(single?{acceptedSingle:true as const}:{}),...(single&&this.closeCandidate&&this.currentSourceAt!==undefined&&this.confirmsNearCadenceGuardPulse(side)?{nearCadenceSourceAt:this.currentSourceAt}:{}),...(single&&this.arms[side].observedFrontal?{observedFrontal:true as const}:{}),...(single&&this.closeMode&&!this.teacher&&!this.currentSourceInvalid&&strike&&
      (this.arms[side].kind==='punch'||this.arms[side].kind==='hook')&&strike.elbow>=115&&strike.projectedElbow>=100?
      {fastClose:true as const,fastCloseSourceAt:this.currentSourceAt}:{}),...(single&&!this.closeMode&&!this.currentSourceInvalid&&strike&&rest.elbow<=105&&rest.projectedElbow<=70&&
        (this.arms[side].kind==='punch'||this.arms[side].kind==='hook')?
        {returnPeak:strike,returnPeakLast:now,returnPeakSourceLast:this.currentSourceAt}:{})};this.lastHit={side,at:now,score:this.arms[side].score,single,kind:this.arms[side].kind,sourceAt:this.currentSourceInvalid?undefined:this.currentSourceAt};}
    this.arms[side]=empty();
  }
  fallback(now:number,allow:Record<Side,boolean>):GameEvent[]{
    const active=BODY_SIDES.filter(s=>allow[s]&&this.canHit(s));
    if(active.length===2&&this.canPush())return [{type:'attack',name:'stab',timestamp:now,humanId:'human-0',confidence:.75,payload:{power:.6,subtype:'stab'}}];
    // When both arms shift with a torso turn, favor the clearly stronger signal.
    if(active.length===2){
      const [a,b]=active;const x=this.arms[a].score,y=this.arms[b].score;
      if(Math.min(x,y)>Math.max(x,y)*.77)return [];
      active.splice(x>y?1:0,1);
    }
    return active.map(s=>{const kind=this.arms[s].kind;return {type:'attack',name:`${kind}_${s}`,timestamp:now,humanId:'human-0',confidence:.72,payload:{side:s,subtype:kind,power:.6,...(this.arms[s].fastRepeatOf!==undefined?{fastRepeatOf:this.arms[s].fastRepeatOf}:{})}};});
  }
}
