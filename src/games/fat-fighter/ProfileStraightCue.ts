import type {PoseSample} from '../../core/runtime/HumanRuntime';
import {BODY_SIDES,bodyPointVisible} from './BodyLegs';
import type {Vec3} from '../../core/types';
type Side=typeof BODY_SIDES[number];
type ProfileArm={elbow:number;projected:number;reach:number;forward:number;x:number;y:number};
type Obs={at:number;arms:Partial<Record<Side,ProfileArm>>};
const sub=(a:Vec3,b:Vec3)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const len=(a:Vec3)=>Math.hypot(a.x,a.y,a.z);
function angle(a:Vec3,b:Vec3,c:Vec3){
 const p=sub(a,b),q=sub(c,b),den=len(p)*len(q);
 return den>.0001?Math.acos(Math.max(-1,Math.min(1,(p.x*q.x+p.y*q.y+p.z*q.z)/den)))*180/Math.PI:NaN;
}
/** A side-on shoulder can collapse to a few pixels even though the
 * punching arm is in frame. Do not divide motion by that tiny span.
 * Require a visible torso scale, actual arm opening in BOTH coordinate
 * sets, forward anatomical drive and observed pixel extension. */
export function profileStraightProof(a:ProfileArm,r:ProfileArm){
 return r.elbow<=108&&r.projected<=105&&a.elbow>=134&&a.projected>=140&&
  a.elbow-r.elbow>=29&&a.projected-r.projected>=35&&a.reach-r.reach>=.22&&
  a.forward-r.forward>=.32&&Math.abs(a.x-r.x)>=.25&&Math.abs(a.x-r.x)>Math.abs(a.y-r.y)*.75;
}
/** A moderately open near-side elbow can be the last observed part of a
 * genuine straight before a missed frame. Require two consecutive actual
 * projected/metric openings and a large anatomically forward reach gain.
 * Do not infer the far hand from the near glove or a missing observation. */
export function compactProfileStraightProof(a:ProfileArm,p:ProfileArm,r:ProfileArm){
 return r.elbow<=100&&r.projected<=90&&a.elbow>=120&&a.projected>=125&&
  a.elbow-r.elbow>=25&&a.projected-r.projected>=40&&a.reach-r.reach>=.24&&
  a.forward-r.forward>=.32&&Math.abs(a.x-r.x)>=.24&&Math.abs(a.x-r.x)>Math.abs(a.y-r.y)*1.1&&
  p.elbow>=115&&p.projected>=118&&p.elbow-r.elbow>=20&&p.reach-r.reach>=.15&&
  p.forward-r.forward>=.20&&a.reach>=p.reach-.02&&a.projected>=p.projected-3;
}
/** The moderate proof is intentionally standing-only. A balancing hand
 * during an observed high leg or cropped support foot cannot take it. */
export function profileStandingProof(left:PoseSample['joints']['left_knee']|undefined,
 right:PoseSample['joints']['right_knee']|undefined,hipY:number,torso:number){
 return !!left&&!!right&&Number.isFinite(hipY)&&Number.isFinite(torso)&&torso>0&&
  bodyPointVisible(left,.48)&&bodyPointVisible(right,.48)&&
  left.raw.y-hipY>.22*torso&&right.raw.y-hipY>.22*torso&&
  Math.abs(left.raw.y-right.raw.y)<.45*torso;
}
/** Independent evidence stream, activated ONLY when original shoulder
 * denominator is too narrow. No inferred confidence, no frame bridging. */
export class ProfileStraightCue{
 private history:Obs[]=[];
 private latched:Partial<Record<Side,{peak:ProfileArm;returned:number}>>={};
 reset(){this.history=[];this.latched={};}
 update(sample:PoseSample,now:number,narrow:boolean):Side|undefined{
  const j=sample.joints,w=sample.worldJoints,aspect=sample.imageAspect;
  if(!w||!aspect||!Number.isFinite(aspect)||!BODY_SIDES.every(s=>bodyPointVisible(j[`${s}_hip`],.55)&&bodyPointVisible(j[`${s}_shoulder`],.55))){
   this.reset();return;
  }
  if(this.history.length&&now-this.history[this.history.length-1].at>150)this.reset();
  this.history=this.history.filter(f=>now-f.at<=260);
  const midHip=(j.left_hip.raw.y+j.right_hip.raw.y)/2,midSh=(j.left_shoulder.raw.y+j.right_shoulder.raw.y)/2;
  const scale=midHip-midSh;
  const axis=sub(w.left_shoulder.raw,w.right_shoulder.raw),span=len(axis),horizontal=Math.hypot(axis.x,axis.z);
  if(scale<.09||span<.16||span>.75||horizontal<.10||!Number.isFinite(scale)){this.reset();return;}
  const ax=axis.x/horizontal,az=axis.z/horizontal;
  const arms:Obs['arms']={};
  for(const s of BODY_SIDES){
   const keys=[`${s}_shoulder`,`${s}_elbow`,`${s}_wrist`] as const;
   if(!keys.every(k=>bodyPointVisible(j[k],.50)&&w[k].confidence>=.50&&Object.values(w[k].raw).every(Number.isFinite))){
    for(const f of this.history)delete f.arms[s];
    continue;
   }
   const [sh,el,wr]=keys.map(k=>w[k].raw),[a,b,c]=keys.map(k=>({x:j[k].raw.x*aspect,y:j[k].raw.y,z:0}));
   const off=sub(wr,sh);
   const arm:ProfileArm={elbow:angle(sh,el,wr),projected:angle(a,b,c),reach:len(off)/span,
    forward:(off.x*az-off.z*ax)/span,x:(c.x-a.x)/scale,y:(c.y-a.y)/scale};
   if(!Object.values(arm).every(Number.isFinite))continue;
   arms[s]=arm;
   const latch=this.latched[s];
   if(latch){
    latch.returned=arm.elbow<=108&&latch.peak.reach-arm.reach>=.20?latch.returned+1:0;
    if(latch.returned>=2)delete this.latched[s];
   }
  }
  let side:Side|undefined;
  const prior=this.history[this.history.length-1];
  // The moderate-angle proof is meant for a standing profile. During a
  // raised-leg return (the other foot may be cropped) a balancing arm
  // resembles this weaker geometry; preserve the original conservative
  // behavior unless both visible knees are down in a measured stance.
  const kneesDown=profileStandingProof(j.left_knee,j.right_knee,midHip,scale);
  if(narrow&&prior&&now-prior.at<=85){
   const qualified=BODY_SIDES.filter(s=>{
    const a=arms[s],p=prior.arms[s];if(!a||!p||this.latched[s])return false;
    return this.history.some(f=>{const r=f.arms[s];return r&&now-f.at>=100&&now-f.at<=260&&
      (p.elbow>=125&&p.projected>=125&&profileStraightProof(a,r)||
      kneesDown&&now-prior.at<=65&&compactProfileStraightProof(a,p,r));});
   });
   if(qualified.length===1){
    side=qualified[0];this.latched[side]={peak:arms[side]!,returned:0};
   }
  }
  this.history.push({at:now,arms});
  return side;
 }
}
