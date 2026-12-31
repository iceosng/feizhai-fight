import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {JointName} from '../../core/types';

type Side='left'|'right';
const sides=['left','right'] as const;
type Point={x:number;y:number;z:number};
type Frame={at:number;source:number;span:number;nose:Point;headClipped:boolean;
  shoulders:Record<Side,Point>;wrists:Record<Side,Point>;hips?:Record<Side,Point>;
  world:Record<Side,{reach:number;elbow:number}>};
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const midY=(a:Record<Side,Point>)=>(a.left.y+a.right.y)/2;
const angle=(a:Point,b:Point,c:Point)=>{
  const u={x:a.x-b.x,y:a.y-b.y,z:a.z-b.z},v={x:c.x-b.x,y:c.y-b.y,z:c.z-b.z};
  const d=Math.hypot(u.x,u.y,u.z)*Math.hypot(v.x,v.y,v.z);
  return d>1e-6?Math.acos(Math.max(-1,Math.min(1,(u.x*v.x+u.y*v.y+u.z*v.z)/d)))*180/Math.PI:NaN;
};
const finite=(p:Point)=>[p.x,p.y,p.z].every(Number.isFinite);
const inside=(p:Point)=>p.x>.015&&p.x<.985&&p.y>.015&&p.y<.985;
function observe(sample:PoseSample,at:number):Frame|undefined{
  const j=sample.joints,w=sample.worldJoints,source=sample.observationTime,aspect=sample.imageAspect;
  if(!sample.metricExpected||!w||sample.observationTimeInvalid||!Number.isFinite(source)||!Number.isFinite(at)||!Number.isFinite(aspect)||aspect!<.4||aspect!>3)return;
  const good=(n:JointName,min:number,allowCrop=false)=>!!j[n]&&!!w[n]&&
    Number.isFinite(j[n].confidence)&&Number.isFinite(w[n].confidence)&&
    j[n].confidence>=min&&w[n].confidence>=min&&finite(j[n].raw)&&finite(w[n].raw)&&(allowCrop||inside(j[n].raw));
  if(!good('nose',.90,true)||!sides.every(s=>good(`${s}_shoulder`,.90)&&good(`${s}_wrist`,.78)&&good(`${s}_elbow`,.75)))return;
  const pair=(n:'shoulder'|'wrist'|'hip')=>({left:j[`left_${n}`].raw,right:j[`right_${n}`].raw});
  const shoulders=pair('shoulder'),wrists=pair('wrist'),nose=j.nose.raw;
  const span=Math.hypot((shoulders.left.x-shoulders.right.x)*aspect!,shoulders.left.y-shoulders.right.y);
  const metricSpan=distance(w.left_shoulder.raw,w.right_shoulder.raw);
  if(span<.07||span>.45||metricSpan<.15||metricSpan>.8)return;
  const metric=(s:Side)=>{const a=w[`${s}_shoulder`].raw,b=w[`${s}_elbow`].raw,c=w[`${s}_wrist`].raw;
    return {reach:distance(a,c)/metricSpan,elbow:angle(a,b,c)};};
  const world={left:metric('left'),right:metric('right')};
  if(!sides.every(s=>Number.isFinite(world[s].elbow)))return;
  return {at,source:source!,span,nose,headClipped:nose.y<=.015&&nose.x>.015&&nose.x<.985,
    shoulders,wrists,hips:sides.every(s=>good(`${s}_hip`,.90))?pair('hip'):undefined,world};
}
const range=(v:number[])=>Math.max(...v)-Math.min(...v);
const coherent=(f:Frame,p:Frame)=>f.source-p.source>=20&&f.source-p.source<=65&&
  f.at-p.at>=10&&f.at-p.at<=90&&Math.abs(f.at-p.at-(f.source-p.source))<=40;

/** Positive evidence of two planted hands supporting an inverted torso.
 * Mere low head or an elevated leg is insufficient. No attack is awarded. */
export function observedFloorHandSupport(h:readonly Frame[]):boolean{
  if(h.length!==3||!h.slice(1).every((f,i)=>coherent(f,h[i])))return false;
  const u=h[0].span;
  return h.every(f=>f.hips&&inside(f.nose)&&f.nose.y-midY(f.hips)>.32*u&&
    midY(f.shoulders)-midY(f.hips)>.23*u&&sides.every(s=>f.wrists[s].y-f.shoulders[s].y>.65*u))&&
    sides.every(s=>range(h.map(f=>f.wrists[s].x))<.08*u&&range(h.map(f=>f.wrists[s].y))<.08*u);
}

/** After an observed top-edge loss, both shoulders and low hands descend
 * together. An independent punch needs more than projected whole-body travel
 * and a small change in the monocular metric depth estimate. */
export function observedCroppedDescent(h:readonly Frame[],side:Side):boolean{
  if(h.length<4||!h.slice(1).every((f,i)=>coherent(f,h[i])))return false;
  const tail=h.slice(-3),p=tail[0],e=tail[2],u=p.span,other=side==='left'?'right':'left';
  if(!h.slice(0,-3).some(f=>f.headClipped&&p.source-f.source<=180)||tail.some(f=>!inside(f.nose)))return false;
  if(range(tail.map(f=>f.span))>.08*u||tail.some(f=>sides.some(s=>f.wrists[s].y-f.shoulders[s].y<1.05*u)))return false;
  const drop=(s:Side,n:'shoulders'|'wrists')=>e[n][s].y-p[n][s].y;
  return sides.every(s=>drop(s,'shoulders')>.22*u&&drop(s,'wrists')>.20*u&&
    tail.slice(1).every((f,i)=>f.shoulders[s].y>tail[i].shoulders[s].y&&f.wrists[s].y>tail[i].wrists[s].y))&&
    Math.abs(drop(side,'wrists')-drop(side,'shoulders'))<.12*u&&
    Math.abs(e.wrists[side].x-p.wrists[side].x-(e.shoulders[side].x-p.shoulders[side].x))<.10*u&&
    e.world[side].reach-p.world[side].reach<.09&&Math.abs(e.world[side].elbow-p.world[side].elbow)<15&&
    Math.abs(drop(other,'wrists')-drop(other,'shoulders'))<.15*u;
}
export class OrdinarySupportEvidence{
  private frames:Frame[]=[];
  reset(){this.frames=[];}
  update(sample:PoseSample|null,now:number){
    const f=sample?observe(sample,now):undefined;
    if(!f){this.reset();return;}
    const last=this.frames[this.frames.length-1];
    if(last&&!coherent(f,last))this.reset();
    this.frames=[...this.frames,f].filter(x=>f.source-x.source<=250).slice(-9);
  }
  floorSupported(){return observedFloorHandSupport(this.frames.slice(-3));}
  croppedDescent(side:Side){return observedCroppedDescent(this.frames,side);}
}
