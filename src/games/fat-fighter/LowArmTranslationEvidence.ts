import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {Vec3} from '../../core/types';
import {bodyPointVisible} from './BodyLegs';
const sides=['left','right'] as const;
type Side=typeof sides[number];
type Arm={x:number;y:number;elbowY:number;projected:number;worldAngle:number;worldDepth:number;worldY:number;worldReach?:number;};
export type TranslationFrame={at:number;sourceAt:number;torso:number;sx:number;sy:number;hx:number;hy:number;arms:Partial<Record<Side,Arm>>};
const span=(v:readonly number[])=>Math.max(...v)-Math.min(...v);
const angle=(s:Vec3,e:Vec3,w:Vec3,aspect?:number)=>{
 const u={x:(s.x-e.x)*(aspect??1),y:s.y-e.y,z:aspect?0:s.z-e.z},v={x:(w.x-e.x)*(aspect??1),y:w.y-e.y,z:aspect?0:w.z-e.z};
 const d=Math.hypot(u.x,u.y,u.z)*Math.hypot(v.x,v.y,v.z);
 return d>.0001?Math.acos(Math.max(-1,Math.min(1,(u.x*v.x+u.y*v.y+u.z*v.z)/d)))*180/Math.PI:NaN;
};
/** A low, already-straight arm travelling with a translating torso is
 * not independent punch evidence. Require five genuine source samples,
 * corroborated image and metric elbow geometry, and low/steady wrist
 * relative to its own shoulder. No inference from the opposite arm. */
export function observedHangingArmTranslation(frames:readonly TranslationFrame[],side:Side){
 if(frames.length!==5)return false;const p=frames[0],e=frames[4];
 if(e.sourceAt-p.sourceAt<125||e.sourceAt-p.sourceAt>210||
  frames.some((f,i)=>!f.arms[side]||![f.at,f.sourceAt,f.torso,f.sx,f.sy,f.hx,f.hy,...Object.values(f.arms[side]!)].every(Number.isFinite)||f.torso<.12||
   i>0&&(f.sourceAt-frames[i-1].sourceAt<25||f.sourceAt-frames[i-1].sourceAt>55||
   f.at-frames[i-1].at<12||f.at-frames[i-1].at>80||Math.abs(f.at-frames[i-1].at-(f.sourceAt-frames[i-1].sourceAt))>40)))return false;
 const t=frames.map(f=>f.torso),scale=[...t].sort((a,b)=>a-b)[2],dx=e.sx-p.sx,dh=e.hx-p.hx,dir=Math.sign(dx);
 if(Math.max(...t)>Math.min(...t)*1.15||Math.abs(dx)<.39*scale||dh*dir<.47*scale||
  Math.abs(dx-dh)>.24*scale||span(frames.map(f=>f.hy))>.08*scale||span(frames.map(f=>f.sy))>.10*scale||
  frames.slice(1).some((f,i)=>(f.sx-frames[i].sx)*dir<-.015*scale||(f.hx-frames[i].hx)*dir<-.015*scale))return false;
 const a=frames.map(f=>f.arms[side]!);
 return a.every(x=>x.y>=.84&&x.y<=1.13&&x.elbowY>=.43&&x.elbowY<=.67&&Math.abs(x.x)<.50&&
  x.projected>=148&&x.worldAngle>=145&&Math.abs(x.worldDepth)<=.32&&x.worldY>=.60&&x.worldY<=.94)&&
  span(a.map(x=>x.x))<=.14&&span(a.map(x=>x.y))<=.12&&span(a.map(x=>x.elbowY))<=.14&&
  span(a.map(x=>x.worldDepth))<=.26&&span(a.map(x=>x.worldY))<=.13;
}
/** A separately verified one-gap low arm: five real samples, the first
 * three and current wrist image positions agree, a single observed
 * lateral reassignment returns to that established corridor. The gap is
 * never filled. Require much stronger lateral co-motion and consistently
 * almost-straight projected + metric elbows, not just a missed frame. */
export function observedOneGapHangingArmTransport(frames:readonly TranslationFrame[],side:Side){
 if(frames.length!==5)return false;const p=frames[0],e=frames[4];
 const gaps=frames.slice(1).map((f,i)=>f.sourceAt-frames[i].sourceAt);
 if(e.sourceAt-p.sourceAt<190||e.sourceAt-p.sourceAt>210||gaps.slice(0,3).some(v=>v<35||v>45)||gaps[3]<75||gaps[3]>85||
  frames.some((f,i)=>!f.arms[side]||![f.at,f.sourceAt,f.torso,f.sx,f.sy,f.hx,f.hy,...Object.values(f.arms[side]!)].every(Number.isFinite)||
   !Number.isFinite(f.arms[side]!.worldReach)||f.torso<.12||
   i>0&&(f.at-frames[i-1].at<15||f.at-frames[i-1].at>110||Math.abs(f.at-frames[i-1].at-(f.sourceAt-frames[i-1].sourceAt))>40)))return false;
 const t=frames.map(f=>f.torso),scale=[...t].sort((a,b)=>a-b)[2],dx=e.sx-p.sx,dh=e.hx-p.hx,dir=Math.sign(dx);
 if(Math.max(...t)>Math.min(...t)*1.08||Math.abs(dx)<.54*scale||dh*dir<.67*scale||Math.abs(dx-dh)>.19*scale||
  span(frames.map(f=>f.sy))>.085*scale||span(frames.map(f=>f.hy))>.075*scale||
  frames.slice(1).some((f,i)=>(f.sx-frames[i].sx)*dir<0||(f.hx-frames[i].hx)*dir<0))return false;
 const a=frames.map(f=>f.arms[side]!),corridor=[a[0],a[1],a[2],a[4]];
 const center=(a[0].x+a[1].x+a[2].x)/3;
 return a.every(x=>x.projected>=168&&x.worldAngle>=148&&x.y>=.85&&x.y<=1.08&&x.elbowY>=.43&&x.elbowY<=.65&&
  x.worldY>=.67&&x.worldY<=.85&&Math.abs(x.worldDepth)<=.35&&x.worldReach!>=.70&&x.worldReach!<=.95)&&
  span(corridor.map(x=>x.x))<=.075&&Math.abs(a[3].x-center)>=.18&&Math.abs(a[3].x-center)<=.30&&
  Math.abs(a[4].x-center)<=.05&&span(a.map(x=>x.y))<=.11&&span(a.map(x=>x.worldY))<=.12&&
  span(a.map(x=>x.worldReach!))<=.15&&a[4].worldAngle-a[0].worldAngle<=19&&
  Math.abs(a[4].worldDepth-a[0].worldDepth)<=.24;
}

export class LowArmTranslationEvidence{
 private history:TranslationFrame[]=[];
 reset(){this.history=[];}
 update(sample:PoseSample,at:number):Record<Side,boolean>{
  const j=sample.joints,w=sample.worldJoints,sourceAt=sample.observationTime,aspect=sample.imageAspect;
  const none={left:false,right:false};
  if(!w||sample.observationTimeInvalid||sourceAt===undefined||!Number.isFinite(sourceAt)||!Number.isFinite(at)||!aspect||!Number.isFinite(aspect)||aspect<.3||aspect>3.5||
   !sides.every(s=>bodyPointVisible(j[`${s}_shoulder`],.65)&&bodyPointVisible(j[`${s}_hip`],.65)&&
    w[`${s}_shoulder`]?.confidence>=.55&&w[`${s}_hip`]?.confidence>=.55)){this.reset();return none;}
  const avg=(b:'shoulder'|'hip',k:'x'|'y')=>(j[`left_${b}`].raw[k]+j[`right_${b}`].raw[k])/2;
  const sy=avg('shoulder','y'),hy=avg('hip','y'),torso=hy-sy;
  const av=(b:'shoulder'|'hip',k:'x'|'y'|'z')=>(w[`left_${b}`].raw[k]+w[`right_${b}`].raw[k])/2;
  const metric=Math.hypot(av('hip','x')-av('shoulder','x'),av('hip','y')-av('shoulder','y'),av('hip','z')-av('shoulder','z'));
  if(torso<.12||!Number.isFinite(metric)||metric<.20){this.reset();return none;}
  const arms:TranslationFrame['arms']={};
  for(const s of sides){
   const sh=j[`${s}_shoulder`],el=j[`${s}_elbow`],wr=j[`${s}_wrist`],ws=w[`${s}_shoulder`],we=w[`${s}_elbow`],ww=w[`${s}_wrist`];
   if(!bodyPointVisible(el,.70)||!bodyPointVisible(wr,.60)||!we||!ww||we.confidence<.70||ww.confidence<.60)continue;
   arms[s]={x:(wr.raw.x-sh.raw.x)*aspect/torso,y:(wr.raw.y-sh.raw.y)/torso,elbowY:(el.raw.y-sh.raw.y)/torso,
    projected:angle(sh.raw,el.raw,wr.raw,aspect),worldAngle:angle(ws.raw,we.raw,ww.raw),worldDepth:(ww.raw.z-ws.raw.z)/metric,worldY:(ww.raw.y-ws.raw.y)/metric,worldReach:Math.hypot(ww.raw.x-ws.raw.x,ww.raw.y-ws.raw.y,ww.raw.z-ws.raw.z)/metric};
  }
  this.history.push({at,sourceAt,torso,sx:avg('shoulder','x')*aspect,sy,hx:avg('hip','x')*aspect,hy,arms});
  if(this.history.length>5)this.history.shift();
  return {left:observedHangingArmTranslation(this.history,'left')||observedOneGapHangingArmTransport(this.history,'left'),right:observedHangingArmTranslation(this.history,'right')||observedOneGapHangingArmTransport(this.history,'right')};
 }
}
