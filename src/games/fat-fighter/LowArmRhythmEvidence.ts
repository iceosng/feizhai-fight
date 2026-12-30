import type {PoseSample} from '../../core/runtime/HumanRuntime';
import {bodyPointVisible} from './BodyLegs';

type Hand={y:number;elbowY:number;x:number;confidence:number};
export type LowRhythmFrame={at:number;sourceAt:number;shoulderY:number;hipY:number;torso:number;shoulderX:number;hipX:number;left:Hand;right:Hand};
const sides=['left','right'] as const;
const range=(v:readonly number[])=>Math.max(...v)-Math.min(...v);
function corr(a:readonly number[],b:readonly number[]){
 const n=a.length;if(n<3||n!==b.length)return 0;
 const ma=a.reduce((x,y)=>x+y,0)/n,mb=b.reduce((x,y)=>x+y,0)/n;
 let aa=0,bb=0,ab=0;for(let i=0;i<n;i++){const x=a[i]-ma,y=b[i]-mb;aa+=x*x;bb+=y*y;ab+=x*y;}
 return aa>1e-9&&bb>1e-9?ab/Math.sqrt(aa*bb):0;
}
/** Count alternating substantial swings, not sign changes of single noisy frames. */
function reversals(v:readonly number[],threshold:number){
 let direction=0,anchor=v[0],extreme=anchor,turns=0;
 for(const y of v.slice(1)){
  if(!direction){if(Math.abs(y-anchor)>=threshold){direction=Math.sign(y-anchor);extreme=y;}continue;}
  if((y-extreme)*direction>=0){extreme=y;continue;}
  if(Math.abs(y-extreme)>=threshold){direction=-direction;extreme=y;turns++;}
 }
 return turns;
}
/** Independent image-space evidence for repeated whole-body bobbing with BOTH
 * low arms coupled to that rhythm. This is not a jump-rope classifier: it
 * recognises a non-striking observed motion pattern, never a single low pose.
 * A steady/one-off bounce, camera translation alone, a raised or crossing
 * glove, and missing/mis-timed source observations cannot prove the veto. */
function proveLowArmRhythm(frames:readonly LowRhythmFrame[],sparse:boolean):boolean{
 if(frames.length<12||frames.length>65)return false;
 const f=frames[0],last=frames[frames.length-1];
 if(last.sourceAt-f.sourceAt<(sparse?1000:650)||last.sourceAt-f.sourceAt>(sparse?1380:940)||frames.some((p,i)=>{
  if(![p.at,p.sourceAt,p.torso,p.shoulderY,p.hipY,p.shoulderX,p.hipX,...Object.values(p.left),...Object.values(p.right)].every(Number.isFinite)||p.torso<.12)return true;
  if(i===0)return false;const q=frames[i-1],dt=p.sourceAt-q.sourceAt,dw=p.at-q.at;return dt<(sparse?80:15)||dt>105||dw<8||dw>150||Math.abs(dt-dw)>68;
 }))return false;
 const torso=frames.map(p=>p.torso),sorted=[...torso].sort((a,b)=>a-b),scale=sorted[Math.floor(sorted.length/2)];
 if(Math.max(...torso)>Math.min(...torso)*1.30||range(frames.map(p=>p.shoulderX))>.24*scale||range(frames.map(p=>p.hipX))>.24*scale)return false;
 const sy=frames.map(p=>p.shoulderY),hy=frames.map(p=>p.hipY);
 if(range(sy)<.13*scale||range(hy)<.13*scale||corr(sy,hy)<(sparse?.85:.77)||reversals(sy,.085*scale)<(sparse?4:3)||reversals(hy,.075*scale)<(sparse?4:3))return false;
 for(const side of sides){
  // Unreliable corroborating observations do not become arm evidence. A
  // visible departure from low geometry, even on the opposite arm, ends proof.
  const valid=frames.filter(p=>p[side].confidence>=.35),current=last[side];
  if(valid.length<Math.ceil(frames.length*.74)||current.confidence<.45||valid.some(p=>p[side].y<.42||p[side].y>1.12||p[side].elbowY<.28||p[side].elbowY>.69||Math.abs(p[side].x)>.76))return false;
  const xs=valid.map(p=>p[side].x),ys=valid.map(p=>p[side].y),es=valid.map(p=>p[side].elbowY);
  // The hands keep the same side of their own shoulder; inward sweeps or
  // independent rises cannot be misinterpreted as the shared bobbing pattern.
  if(range(xs)>.69||Math.min(...xs)<-.18&&Math.max(...xs)>.18||range(es)>.21||range(ys)<.13||corr(valid.map(p=>p.shoulderY),ys)>(sparse?-.82:-.71))return false;
 }
 return true;
}
export function observedLowArmRhythm(frames:readonly LowRhythmFrame[]):boolean{return proveLowArmRhythm(frames,false);}
/** At stable 10–12 FPS a 900 ms window cannot deliver twelve real
 * observations. Extend only the sparse source-clock window, never infer
 * missing frames or relax the required sample count. Demand an additional
 * alternating cycle and stronger bilateral correlation. */
export function observedSparseLowArmRhythm(frames:readonly LowRhythmFrame[]):boolean{return proveLowArmRhythm(frames,true);}
export class LowArmRhythmEvidence {
 private history:LowRhythmFrame[]=[];
 reset(){this.history=[];}
 update(sample:PoseSample,at:number):boolean{
  const j=sample.joints,sourceAt=sample.observationTime,aspect=sample.imageAspect;
  if(!sample.worldJoints||sample.observationTimeInvalid||sourceAt===undefined||!Number.isFinite(sourceAt)||!Number.isFinite(at)||!aspect||!Number.isFinite(aspect)||aspect<.3||aspect>3.5||
   !sides.every(s=>bodyPointVisible(j[`${s}_shoulder`],.55)&&bodyPointVisible(j[`${s}_hip`],.55))){this.reset();return false;}
  const ls=j.left_shoulder.raw,rs=j.right_shoulder.raw,lh=j.left_hip.raw,rh=j.right_hip.raw;
  const shoulderY=(ls.y+rs.y)/2,hipY=(lh.y+rh.y)/2,torso=hipY-shoulderY;
  if(torso<.12){this.reset();return false;}
  const hand=(s:typeof sides[number]):Hand=>{
   const w=j[`${s}_wrist`],e=j[`${s}_elbow`],sh=j[`${s}_shoulder`].raw;
   if(!w||!e||!bodyPointVisible(w,0)||!bodyPointVisible(e,0)||![w.raw.x,w.raw.y,e.raw.x,e.raw.y,w.confidence,e.confidence].every(Number.isFinite))return {y:0,elbowY:0,x:0,confidence:0};
   return {y:(w.raw.y-sh.y)/torso,elbowY:(e.raw.y-sh.y)/torso,x:(w.raw.x-sh.x)*aspect/torso,confidence:Math.min(w.confidence,e.confidence)};
  };
  const prev=this.history[this.history.length-1];if(prev&&(sourceAt<=prev.sourceAt||sourceAt-prev.sourceAt>105||at<=prev.at||at-prev.at>150||Math.abs(sourceAt-prev.sourceAt-(at-prev.at))>68))this.reset();
  const frame={at,sourceAt,shoulderY,hipY,torso,shoulderX:(ls.x+rs.x)*.5*aspect,hipX:(lh.x+rh.x)*.5*aspect,left:hand('left'),right:hand('right')};
  this.history=this.history.filter(p=>sourceAt-p.sourceAt<=1380);this.history.push(frame);
  const normal=this.history.filter(p=>sourceAt-p.sourceAt<=900);
  if(observedLowArmRhythm(normal))return true;
  return observedSparseLowArmRhythm(this.history);
 }
}
