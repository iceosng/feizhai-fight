import type {PoseSample} from '../../core/runtime/HumanRuntime';
import {BODY_SIDES,bodyPointVisible as visible} from './BodyLegs';
import {bodyFacingAway} from './BodyGestures';
import type {Vec3} from '../../core/types';
type Side=typeof BODY_SIDES[number];
type Arm={elbow:number;projected:number;reach:number;forward:number;x:number;y:number};
type ProfileObs={at:number;side:Side;direction:number;narrow:boolean;arm:Arm};
const sub=(a:Vec3,b:Vec3)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const len=(v:Vec3)=>Math.hypot(v.x,v.y,v.z);
const trusted=(p:PoseSample['joints']['nose'],min:number)=>Number.isFinite(p.confidence)&&p.confidence>=min&&Object.values(p.raw).every(Number.isFinite);
const ang=(a:Vec3,b:Vec3,c:Vec3)=>{
 const p=sub(a,b),q=sub(c,b),den=len(p)*len(q);
 return den>.0001?Math.acos(Math.max(-1,Math.min(1,(p.x*q.x+p.y*q.y+p.z*q.z)/den)))*180/Math.PI:NaN;
};

/** The near glove is visible and the far glove genuinely untracked, not
 * simply slower. Two actually observed compact arm shapes and two actual
 * anatomical/projected openings demonstrate a single straight. Raw
 * aspect-corrected normalized image displacement avoids division by the
 * collapsing shoulder silhouette. No hip, leg, or synthetic pose is used. */
export function upperProfileOpeningProof(frames:readonly ProfileObs[]){
 if(frames.length!==4||!frames.every((f,i)=>f.side===frames[0].side&&f.direction===frames[0].direction&&
   (i===0||f.at-frames[i-1].at>=25&&f.at-frames[i-1].at<=70)))return false;
 const [r0,r1,p0,p1]=frames;const compact=(x:Arm)=>x.elbow<=95&&x.projected<=95&&x.reach<=1.0;
 if(!compact(r0.arm)||!compact(r1.arm)||Math.abs(r0.arm.reach-r1.arm.reach)>.17||
   Math.abs(r0.arm.forward-r1.arm.forward)>.25||!p0.narrow||!p1.narrow)return false;
 return [p0,p1].every(p=>[r0,r1].every(r=>p.arm.elbow>=120&&p.arm.projected>=130&&
   p.arm.elbow-r.arm.elbow>=30&&p.arm.projected-r.arm.projected>=55&&
   p.arm.reach-r.arm.reach>=.40&&p.arm.forward-r.arm.forward>=.50&&
   (p.arm.x-r.arm.x)*p.direction>=.14&&
   Math.abs(p.arm.x-r.arm.x)>Math.abs(p.arm.y-r.arm.y)*1.25))&&
   p1.arm.reach>=p0.arm.reach-.06&&p1.arm.projected>=p0.arm.projected-12;
}

export class UpperProfileStraight {
 private history:ProfileObs[]=[];
 private active:{side:Side;direction:number;at:number}|undefined;
 private usedAt=-Infinity;
 reset(){this.history=[];this.active=undefined;this.usedAt=-Infinity;}
 private observe(sample:PoseSample,now:number,unit:number):ProfileObs|undefined{
  const j=sample.joints,w=sample.worldJoints,aspect=sample.imageAspect;
  if(!w||!aspect||!Number.isFinite(aspect)||!Number.isFinite(unit)||unit<.085||
    !BODY_SIDES.every(s=>visible(j[`${s}_shoulder`],.75)&&trusted(w[`${s}_shoulder`],.65))||
    !visible(j.nose,.85)||!visible(j.left_ear,.85)||!visible(j.right_ear,.85)||bodyFacingAway(j,unit))return;
  const l=j.left_shoulder.raw,r=j.right_shoulder.raw,n=j.nose.raw,e1=j.left_ear.raw,e2=j.right_ear.raw;
  const direction=n.x>Math.max(e1.x,e2.x)+.010?1:n.x<Math.min(e1.x,e2.x)-.010?-1:0;
  if(!direction||Math.abs(n.x-(e1.x+e2.x)*.5)*aspect<.035||
    Math.abs(j.left_eye.raw.x-j.right_eye.raw.x)>.07||!visible(j.left_eye,.70)||!visible(j.right_eye,.70))return;
  const axis=sub(w.left_shoulder.raw,w.right_shoulder.raw),span=len(axis),horizontal=Math.hypot(axis.x,axis.z);
  if(span<.16||span>.75||horizontal<.12||Math.abs(axis.x)/horizontal>.55)return;
  const seen=BODY_SIDES.filter(s=>visible(j[`${s}_wrist`],.55)&&visible(j[`${s}_elbow`],.55)&&
    trusted(w[`${s}_wrist`],.55)&&trusted(w[`${s}_elbow`],.55));
  if(seen.length!==1)return;
  const side=seen[0],other=side==='left'?'right':'left';
  const ow=j[`${other}_wrist`].confidence,oe=j[`${other}_elbow`].confidence;
  if(!Number.isFinite(ow)||!Number.isFinite(oe)||ow>=.40||oe>=.45)return;
  const keys=[`${side}_shoulder`,`${side}_elbow`,`${side}_wrist`] as const;
  const [a,b,c]=keys.map(k=>w[k].raw),[i,k,m]=keys.map(k=>({x:j[k].raw.x*aspect,y:j[k].raw.y,z:0}));
  const off=sub(c,a);
  const arm={elbow:ang(a,b,c),projected:ang(i,k,m),reach:len(off)/span,
    forward:(off.x*axis.z-off.z*axis.x)/(horizontal*span),x:m.x-i.x,y:m.y-i.y};
  if(!Object.values(arm).every(Number.isFinite))return;
  return {at:now,side,direction,narrow:Math.abs(l.x-r.x)<.045&&Math.abs(axis.x)/horizontal<.35,arm};
 }

 update(sample:PoseSample|null,now:number,unit:number|undefined,allowStart:boolean,frontalReadyGeometry=false):{attack?:Side;active:boolean}{
  const obs=sample&&unit!==undefined?this.observe(sample,now,unit):undefined;
  if(!obs){
    this.history=[];
    // During a confirmed strike a real turn back to a normally measurable
    // shoulder pose is not loss of tracking. Keep only the already
    // confirmed action's short contact interval, with that actual glove
    // and head still visible. No new event can originate on this path.
    const a=this.active,j=sample?.joints;
    if(a&&j&&frontalReadyGeometry&&now-a.at<=160&&visible(j.nose,.55)&&
      visible(j[`${a.side}_wrist`],.55)&&visible(j[`${a.side}_elbow`],.55))return {active:true};
    this.active=undefined;return {active:false};
  }
  const p=this.history[this.history.length-1];
  if(p&&(now-p.at>70||now<=p.at||p.side!==obs.side||p.direction!==obs.direction)){this.history=[];this.active=undefined;}
  this.history.push(obs);this.history=this.history.slice(-4);
  if(this.active&&(now-this.active.at>160||this.active.side!==obs.side||this.active.direction!==obs.direction))this.active=undefined;
  if(allowStart&&now-this.usedAt>=280&&upperProfileOpeningProof(this.history)){
    this.active={side:obs.side,direction:obs.direction,at:now};this.usedAt=now;
    return {attack:obs.side,active:true};
  }
  return {active:!!this.active};
 }
}
