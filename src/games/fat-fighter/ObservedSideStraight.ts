import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {Vec3} from '../../core/types';
import {BODY_SIDES,bodyPointVisible as visible} from './BodyLegs';
import {bodyFacingAway} from './BodyGestures';

type Side=typeof BODY_SIDES[number];
const diff=(a:Vec3,b:Vec3)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const len=(a:Vec3)=>Math.hypot(a.x,a.y,a.z);
const angle=(a:Vec3,b:Vec3,c:Vec3)=>{const u=diff(a,b),v=diff(c,b),d=len(u)*len(v);return d>.00001?Math.acos(Math.max(-1,Math.min(1,(u.x*v.x+u.y*v.y+u.z*v.z)/d)))*180/Math.PI:NaN;};
const ratio=(a:number,b:number,min:number,max:number)=>a/b>=min&&a/b<=max;
const trusted=(p:PoseSample['joints']['nose'],min:number)=>Number.isFinite(p.confidence)&&p.confidence>=min&&Object.values(p.raw).every(Number.isFinite);
export type SideObs={at:number;source:number;side:Side;direction:number;cx:number;cy:number;nx:number;ny:number;faceHeight:number;worldSpan:number;span:number;nearDepth:number;elbow:number;projected:number;reach:number;worldForward:number;imageForward:number;imageY:number;confidence:number;oppositeConfidence:number};

/** A measured profile with a near arm and reliable face/shoulders. Not a
 * general side-view readiness exception: it is an independently evidenced
 * straight pulse, including genuine opposite-arm uncertainty. */
export function observeProfileStraight(sample:PoseSample,now:number,contactOnly=false):SideObs|undefined{
 const j=sample.joints,w=sample.worldJoints,a=sample.imageAspect,source=sample.observationTime;
 if(!sample.metricExpected||!w||!a||!Number.isFinite(a)||!Number.isFinite(source)||sample.observationTimeInvalid||
    !BODY_SIDES.every(s=>visible(j[`${s}_shoulder`],.86)&&trusted(w[`${s}_shoulder`],.86))||
    !(['nose','left_ear','right_ear','left_eye','right_eye'] as const).every(k=>visible(j[k],.86)))return;
 const l=j.left_shoulder.raw,r=j.right_shoulder.raw,n=j.nose.raw,le=j.left_ear.raw,re=j.right_ear.raw;
 const wx=diff(w.left_shoulder.raw,w.right_shoulder.raw),worldSpan=len(wx),horizontal=Math.hypot(wx.x,wx.z);
 const cx=(l.x+r.x)/2,cy=(l.y+r.y)/2,span=Math.abs(l.x-r.x),faceHeight=Math.abs(n.y-(j.left_eye.raw.y+j.right_eye.raw.y)/2);
 const direction=n.x<Math.min(le.x,re.x)-.003?-1:n.x>Math.max(le.x,re.x)+.003?1:0;
 if(!direction||!Number.isFinite(worldSpan)||worldSpan<.18||worldSpan>.48||horizontal<.16||Math.abs(wx.x)/horizontal>.68||
    Math.abs(wx.z)/worldSpan<.72||faceHeight<.026||faceHeight>.085||n.x<.15||n.x>.85||
    (cx+n.x)/2<.16||(cx+n.x)/2>.84||Math.abs(cx-n.x)*a<.085||Math.abs(cx-n.x)*a>.36||
    (n.x-cx)*direction<=0||cy-n.y<(contactOnly ? .001 : .012)||cy-n.y>.19||span>.14||bodyFacingAway(j,.22))return;
 const side:Side=wx.z<0?'left':'right',other:Side=side==='left'?'right':'left';
 const keys=[`${side}_shoulder`,`${side}_elbow`,`${side}_wrist`] as const;
 if(!keys.every(k=>visible(j[k],.75)&&trusted(w[k],.75)))return;
 const confidence=Math.min(j[`${side}_elbow`].confidence,j[`${side}_wrist`].confidence);
 const oppositeConfidence=Math.min(j[`${other}_elbow`].confidence,j[`${other}_wrist`].confidence);
 if(!Number.isFinite(oppositeConfidence)||oppositeConfidence>.72||confidence-oppositeConfidence<.18)return;
 const [s,e,h]=keys.map(k=>w[k].raw),[is,ie,ih]=keys.map(k=>({x:j[k].raw.x*a,y:j[k].raw.y,z:0}));
 const vec=diff(h,s),iv=diff(ih,is);
 const obs={at:now,source:source!,side,direction,cx,cy,nx:n.x,ny:n.y,faceHeight,worldSpan,span,
  nearDepth:Math.abs(wx.z)/worldSpan,elbow:angle(s,e,h),projected:angle(is,ie,ih),reach:len(vec)/worldSpan,
  worldForward:vec.x*direction/worldSpan,imageForward:iv.x*direction,imageY:iv.y,confidence,oppositeConfidence};
 return Object.values(obs).every(x=>typeof x==='string'||Number.isFinite(x))?obs:undefined;
}
export function profileContinuous(p:SideObs,q:SideObs){
 const gap=q.at-p.at,src=q.source-p.source;
 return gap>=20&&gap<=105&&src>=20&&src<=90&&Math.abs(gap-src)<=35&&p.side===q.side&&p.direction===q.direction&&
  Math.hypot(q.cx-p.cx,q.cy-p.cy)<.075&&Math.hypot(q.nx-p.nx,q.ny-p.ny)<.053&&
  ratio(q.faceHeight,p.faceHeight,.72,1.38)&&ratio(q.worldSpan,p.worldSpan,.76,1.30);
}
/** Only an already-issued, observed profile punch can bridge a very short
 * compressed head/shoulder projection or wall scheduling jitter. This is
 * not an attack detector: all actual near-glove/head/shoulder measurements
 * still pass the original observer, with only the compressed vertical gap
 * relaxed. The same anatomical extended arm must remain visible. */
export function observedProfileContactContinuous(start:SideObs,last:SideObs,current:SideObs){
 const elapsed=current.at-start.at,sourceElapsed=current.source-start.source,gap=current.at-last.at,src=current.source-last.source;
 return [start,last,current].every(o=>Object.values(o).every(v=>typeof v==='string'||Number.isFinite(v)))&&
  elapsed>0&&elapsed<=150&&sourceElapsed>0&&sourceElapsed<=150&&gap>=12&&gap<=105&&src>=20&&src<=90&&Math.abs(gap-src)<=35&&
  start.side===last.side&&last.side===current.side&&start.direction===last.direction&&last.direction===current.direction&&
  Math.hypot(current.cx-last.cx,current.cy-last.cy)<.044&&Math.hypot(current.nx-last.nx,current.ny-last.ny)<.035&&
  Math.hypot(current.cx-start.cx,current.cy-start.cy)<.065&&Math.hypot(current.nx-start.nx,current.ny-start.ny)<.05&&
  ratio(current.worldSpan,start.worldSpan,.80,1.25)&&ratio(current.faceHeight,start.faceHeight,.76,1.32)&&
  ratio(current.worldSpan,last.worldSpan,.80,1.25)&&ratio(current.faceHeight,last.faceHeight,.76,1.32)&&
  current.span<=.055&&current.nearDepth>=.83&&current.confidence>=.85&&current.elbow>=108&&current.projected>=95&&
  current.reach>=.70*start.reach&&current.worldForward>=.68*start.worldForward&&current.imageForward>=.70*start.imageForward;
}
export function observedSidePulse(f:readonly SideObs[]){
 if(f.length!==4&&f.length!==5||!f.every((q,i)=>Object.values(q).every(v=>typeof v==='string'||Number.isFinite(v))&&(!i||profileContinuous(f[i-1],q)))||
    f[f.length-1].at-f[0].at>305||f[f.length-1].source-f[0].source>305)return false;
 const [r0,r1]=f,p0=f[f.length-2],p1=f[f.length-1];
 const compact=(o:SideObs)=>o.elbow<=92&&o.projected<=88&&o.reach<=1.02&&o.imageForward>=-.025&&o.imageForward<=.26;
 if(!compact(r0)||!compact(r1)||Math.abs(r0.reach-r1.reach)>.19||Math.abs(r0.imageForward-r1.imageForward)>.09||
    p0.span>.047||p1.span>.047||p1.elbow<127||p1.projected<143||p1.reach<1.30||p0.elbow<109||p0.projected<120||p0.reach<1.15)return false;
 if(f.length===5){const m=f[2];if(m.elbow<r1.elbow+12||m.reach<r1.reach+.12||m.imageForward<r1.imageForward+.075)return false;}
 return [p0,p1].every(p=>[r0,r1].every(r=>p.reach-r.reach>=.26&&p.elbow-r.elbow>=24&&p.projected-r.projected>=40&&
   p.imageForward-r.imageForward>=.18&&p.worldForward-r.worldForward>=.40&&p.imageForward>=.34&&p.imageForward-r.imageForward>Math.abs(p.imageY-r.imageY)*1.35))&&
   p1.imageForward>=p0.imageForward-.035&&p1.reach>=p0.reach-.065&&p1.worldForward>=p0.worldForward-.05&&
   Math.hypot(p1.cx-r0.cx,p1.cy-r0.cy)<.12&&Math.hypot(p1.nx-r0.nx,p1.ny-r0.ny)<.10&&ratio(p1.worldSpan,r0.worldSpan,.72,1.35)&&ratio(p1.faceHeight,r0.faceHeight,.70,1.45);
}
export class ObservedSideStraight {
 private history:SideObs[]=[];
 private active?:{side:Side;start:SideObs;last:SideObs};
 private used=-Infinity;
 reset(){this.history=[];this.active=undefined;this.used=-Infinity;}
 update(sample:PoseSample|null,now:number,allow:boolean):{active:boolean;attack?:Side}{
  const o=sample?observeProfileStraight(sample,now):undefined;
  // The original onset/normal hold proof stays byte-for-byte unchanged
  // when valid. A contact-only bridge never enters recognition history.
  if(this.active&&sample&&(!o||!profileContinuous(this.active.last,o))){
   const a=this.active,c=o??observeProfileStraight(sample,now,true);
   if(c&&observedProfileContactContinuous(a.start,a.last,c)){a.last=c;this.history=[];return {active:true};}
  }
  const p=this.history[this.history.length-1];
  if(!o){this.history=[];this.active=undefined;return {active:false};}
  if(p&&!profileContinuous(p,o)){this.history=[];this.active=undefined;}
  this.history.push(o);this.history=this.history.slice(-5);
  if(this.active){const a=this.active;if(now-a.start.at<=150&&profileContinuous(a.last,o)&&Math.hypot(o.cx-a.start.cx,o.cy-a.start.cy)<.11){a.last=o;return {active:true};}this.active=undefined;}
  if(allow&&now-this.used>=260&&(observedSidePulse(this.history.slice(-4))||observedSidePulse(this.history))){this.active={side:o.side,start:o,last:o};this.used=now;this.history=[];return {active:true,attack:o.side};}
  return {active:false};
 }
}
