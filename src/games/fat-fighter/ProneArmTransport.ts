import {ProneReleaseArm} from './ProneReleaseArm';
import {FastProneArm} from './FastProneArm';
import {LowAngleProneArm} from './LowAngleProneArm';
import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {JointName,Vec3} from '../../core/types';
import {BODY_SIDES as SIDES,bodyPointVisible as visible} from './BodyLegs';
type Side=typeof SIDES[number];
type Observation={at:number;sourceAt:number;imageTorso:number;metricTorso:number;wristAlong:number;metricWristAlong:number;indexAlong:number;head:Vec3;shoulder:Vec3;hip:Vec3;ankle:Vec3};
const delta=(a:Vec3,b:Vec3)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const norm=(v:Vec3)=>Math.hypot(v.x,v.y,v.z);
const dot=(a:Vec3,b:Vec3)=>a.x*b.x+a.y*b.y+a.z*b.z;
const mid=(a:Vec3,b:Vec3)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2});
const finite=(p:Vec3)=>[p.x,p.y,p.z].every(Number.isFinite);
/** A reliably observed prone body is rotating its folded forearm toward the
 * hip and along the body, not actually punching. This is a positive measured
 * exercise-transport proof, never a requirement to see hips/feet in upper mode.
 * Distinguish a stationary near-horizontal body with a rearward limb and
 * nose below shoulders from a transient lean, kick or standing diagonal.
 */
export function proneArmObservation(sample:PoseSample,side:Side,now:number,continuation=false):Observation|undefined{
  const j=sample.joints,w=sample.worldJoints,a=sample.imageAspect,t=sample.observationTime;
  if(!sample.metricExpected||!w||!Number.isFinite(a)||a!<.4||a!>3||sample.observationTimeInvalid||
    !Number.isFinite(t)||!Number.isFinite(now))return;
  const trusted=(n:JointName,min:number)=>visible(j[n],min)&&!!w[n]&&Number.isFinite(w[n].confidence)&&w[n].confidence>=min&&finite(w[n].raw);
  if(!(['left_shoulder','right_shoulder','left_hip','right_hip','nose'] as JointName[]).every(n=>trusted(n,.85))||
     !([`${side}_wrist`,`${side}_elbow`,`${side}_knee`,`${side}_ankle`,`${side}_heel`] as JointName[]).every(n=>trusted(n,.80)))return;
  const other=side==='left'?'right':'left';
  if(!Number.isFinite(j[`${other}_wrist`].confidence)||!Number.isFinite(w[`${other}_wrist`].confidence)||
     j[`${other}_wrist`].confidence>(continuation?.58:.42)||w[`${other}_wrist`].confidence>(continuation?.58:.42))return;
  const idx=sample.handIndex?.[side];
  if(!idx||!visible(idx,.75)||!finite(idx.raw))return;
  const project=(p:Vec3)=>({x:p.x*a!,y:p.y,z:0});
  const p=(n:JointName)=>project(j[n].raw),m=(n:JointName)=>w[n].raw;
  const s=mid(p('left_shoulder'),p('right_shoulder')),h=mid(p('left_hip'),p('right_hip'));
  const sm=mid(m('left_shoulder'),m('right_shoulder')),hm=mid(m('left_hip'),m('right_hip'));
  const u=delta(h,s),v=delta(hm,sm),imageTorso=norm(u),metricTorso=norm(v);
  if(imageTorso<(continuation?.22:.26)||imageTorso>.52||metricTorso<.28||metricTorso>.75||
     Math.abs(u.y)>.26*imageTorso||Math.abs(v.y)>.20*metricTorso)return;
  const d2=(z:Vec3,o:Vec3)=>dot(delta(z,o),u)/(imageTorso*imageTorso);
  const d3=(z:Vec3,o:Vec3)=>dot(delta(z,o),v)/(metricTorso*metricTorso);
  const head=p('nose'),head3=m('nose');
  if(head.y-s.y<.22*imageTorso||head.y-s.y>.55*imageTorso||
     head3.y-sm.y<.22*metricTorso||head3.y-sm.y>.60*metricTorso)return;
  const knee=p(`${side}_knee`),ankle=p(`${side}_ankle`),heel=p(`${side}_heel`);
  const knee3=m(`${side}_knee`),ankle3=m(`${side}_ankle`),heel3=m(`${side}_heel`);
  if(d2(knee,h)<.48||d2(knee,h)>(continuation?1.35:.96)||d3(knee3,hm)<.55||d3(knee3,hm)>.97||
     d2(ankle,h)<1.0||d2(ankle,h)>(continuation?2.30:1.60)||d3(ankle3,hm)<1.20||d3(ankle3,hm)>1.80||
     d2(heel,h)<.96||d3(heel3,hm)<1.10||
     Math.abs(ankle.y-h.y)>(continuation?.39:.23)*imageTorso||Math.abs(ankle3.y-hm.y)>.32*metricTorso)return;
  const wrist=p(`${side}_wrist`),wrist3=m(`${side}_wrist`),el=p(`${side}_elbow`),el3=m(`${side}_elbow`);
  if(wrist.y-s.y<(continuation?0:.25)*imageTorso||wrist.y-s.y>.56*imageTorso||
     wrist3.y-sm.y<(continuation?0:.18)*metricTorso||wrist3.y-sm.y>.52*metricTorso||
     d2(el,s)<.76||d2(el,s)>(continuation?1.90:1.25)||d3(el3,sm)<.32||d3(el3,sm)>.72)return;
  const wristAlong=d2(wrist,s),metricWristAlong=d3(wrist3,sm),indexAlong=d2(project(idx.raw),s)-wristAlong;
  if(wristAlong<.60||wristAlong>(continuation?2.75:1.50)||metricWristAlong<(continuation?.45:.25)||metricWristAlong>.90||indexAlong<-.23||indexAlong>(continuation?.24:.13))return;
  return {at:now,sourceAt:t!,imageTorso,metricTorso,wristAlong,metricWristAlong,indexAlong,head,shoulder:s,hip:h,ankle};
}
export function observedProneArmTransport(h:readonly Observation[]):boolean{
  if(h.length<5||h.length>12)return false;
  const a=h[0],b=h[h.length-1],dt=b.sourceAt-a.sourceAt;
  if(!Number.isFinite(dt)||dt<130||dt>395||Math.abs((b.at-a.at)-dt)>60)return false;
  // Confirm a settled rearward leg/torso, with the arm moving toward the
  // hip and the fingertip turning along that motion, not a whole-body roll.
  if(h.some((f,i)=>!Number.isFinite(f.sourceAt)||!Number.isFinite(f.at)||
    Math.abs(f.imageTorso-a.imageTorso)>.18*a.imageTorso||
    Math.abs(f.metricTorso-a.metricTorso)>.17*a.metricTorso||
    norm(delta(f.head,a.head))>.13*a.imageTorso||
    norm(delta(f.shoulder,a.shoulder))>.13*a.imageTorso||
    norm(delta(f.hip,a.hip))>.15*a.imageTorso||
    norm(delta(f.ankle,a.ankle))>.14*a.imageTorso||
    i>0&&(f.sourceAt-h[i-1].sourceAt<22||f.sourceAt-h[i-1].sourceAt>58||
      f.at-h[i-1].at<10||f.at-h[i-1].at>90||
      Math.abs(f.at-h[i-1].at-(f.sourceAt-h[i-1].sourceAt))>40)))return false;
  return a.wristAlong<=.95&&a.indexAlong<-.075&&b.wristAlong>=1.02&&b.metricWristAlong>=.50&&
    b.wristAlong-a.wristAlong>=.23&&b.indexAlong-a.indexAlong>=.055&&
    h.filter((f,i)=>i>0&&f.wristAlong-h[i-1].wristAlong<-.08).length<=1;
}
export class ProneArmTransport{
  private readonly fastProne=new FastProneArm();
  private readonly release=new ProneReleaseArm();
  private readonly lowAngle=new LowAngleProneArm();
  private histories:Record<Side,Observation[]>={left:[],right:[]};
  private continuing:Record<Side,boolean>={left:false,right:false};
  reset(){this.fastProne.reset();this.lowAngle.reset();this.release.reset();this.histories={left:[],right:[]};this.continuing={left:false,right:false};}
  update(sample:PoseSample|null,now:number){
    this.fastProne.update(sample,now);this.lowAngle.update(sample,now);this.release.update(sample,now);
    for(const side of SIDES){
      const h=this.histories[side],last=h[h.length-1],active=this.continuing[side];
      const f=sample?proneArmObservation(sample,side,now,active):undefined;
      const continuous=!!f&&!!last&&f.sourceAt-last.sourceAt>=22&&f.sourceAt-last.sourceAt<=(active?75:58)&&
        f.at-last.at>=10&&f.at-last.at<=(active?105:90)&&Math.abs((f.at-last.at)-(f.sourceAt-last.sourceAt))<=40;
      if(!f||last&&!continuous||active&&(!last||f.wristAlong<.92||
        Math.abs(f.metricTorso-last.metricTorso)>.17*last.metricTorso||
        norm(delta(f.head,last.head))>.20*last.imageTorso||
        norm(delta(f.ankle,last.ankle))>.20*last.imageTorso)){
        // A relaxed continuation sample must never seed a new strict proof.
        const strict=sample?proneArmObservation(sample,side,now):undefined;
        this.histories[side]=strict?[strict]:[];this.continuing[side]=false;continue;
      }
      this.histories[side]=[...h,f].filter(x=>f.sourceAt-x.sourceAt<=395).slice(-12);
      // Renew only on current measured prone geometry, with actual source
      // continuity. This prevents the same exercise-derived punch just
      // being retimed to the next frame after its initial proof.
      if(!active){
        for(let n=5;n<=this.histories[side].length;n++)if(observedProneArmTransport(this.histories[side].slice(-n))){
          this.continuing[side]=true;break;
        }
      }
    }
  }
  blocksLowAngle(side:Side):boolean{return this.lowAngle.blocks(side)||this.fastProne.blocks(side)||this.release.blocks(side);}
  blocks(side:Side):boolean{
    return this.continuing[side]||this.lowAngle.blocks(side)||this.fastProne.blocks(side)||this.release.blocks(side);
  }
}
