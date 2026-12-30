import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {Vec3} from '../../core/types';
import {bodyPointVisible} from './BodyLegs';
const sides=['left','right'] as const;
type Side=typeof sides[number];
type Arm={x:number;y:number;elbowY:number;projected:number;worldAngle:number;worldDepth:number;worldY:number;};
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
    projected:angle(sh.raw,el.raw,wr.raw,aspect),worldAngle:angle(ws.raw,we.raw,ww.raw),worldDepth:(ww.raw.z-ws.raw.z)/metric,worldY:(ww.raw.y-ws.raw.y)/metric};
  }
  this.history.push({at,sourceAt,torso,sx:avg('shoulder','x')*aspect,sy,hx:avg('hip','x')*aspect,hy,arms});
  if(this.history.length>5)this.history.shift();
  return {left:observedHangingArmTranslation(this.history,'left'),right:observedHangingArmTranslation(this.history,'right')};
 }
}
