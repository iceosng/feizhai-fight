import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {Vec3,JointName} from '../../core/types';
import {bodyPointVisible as visible} from './BodyLegs';
import {bodyFacingAway} from './BodyGestures';
type Side='left'|'right';const SIDES=['left','right']as const;
type XY={x:number;y:number};type Leg={bend:number;projected:number;horiz:number;vertical:number;length:number;hip:XY;knee:XY;ankle:XY;heel:XY;toe:XY;confidence:number};
export type HingedLegFrame={source:number;wall:number;hip:XY;shoulder:XY;torso:number;legs:Record<Side,Leg>};
const sub=(a:Vec3,b:Vec3)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const len=(a:Vec3)=>Math.hypot(a.x,a.y,a.z);
const angle=(a:Vec3,b:Vec3,c:Vec3)=>{const u=sub(a,b),v=sub(c,b),d=len(u)*len(v);return d>1e-5?Math.acos(Math.max(-1,Math.min(1,(u.x*v.x+u.y*v.y+u.z*v.z)/d)))*180/Math.PI:NaN;};
const range=(x:number[])=>Math.max(...x)-Math.min(...x);
export function hingedLegFrame(sample:PoseSample,wall:number):HingedLegFrame|undefined{
 const j=sample.joints,w=sample.worldJoints,a=sample.imageAspect,t=sample.observationTime;
 if(!sample.metricExpected||!w||!a||!Number.isFinite(a)||a<.7||a>2.1||!Number.isFinite(t)||!Number.isFinite(wall)||sample.observationTimeInvalid||!visible(j.nose,.75)||!visible(j.left_eye,.70)||!visible(j.right_eye,.70)||bodyFacingAway(j))return;
 const keys=SIDES.flatMap(s=>(['shoulder','hip','knee','ankle','heel','foot']as const).map(k=>s+'_'+k as JointName));
 if(keys.some(k=>!visible(j[k],.80)||!w[k]||!Number.isFinite(w[k].confidence)||w[k].confidence<.80||!Object.values(w[k].raw).every(Number.isFinite)))return;
 const xy=(k:JointName):XY=>({x:j[k].raw.x*a,y:j[k].raw.y});
 const mid=(x:XY,y:XY):XY=>({x:(x.x+y.x)/2,y:(x.y+y.y)/2});
 const hip=mid(xy('left_hip'),xy('right_hip')),shoulder=mid(xy('left_shoulder'),xy('right_shoulder')),torso=Math.hypot(hip.x-shoulder.x,hip.y-shoulder.y);
 if(torso<.085||torso>.24||hip.y-shoulder.y<.060)return;
 const legs={}as Record<Side,Leg>;
 for(const s of SIDES){
  const ks=[s+'_hip',s+'_knee',s+'_ankle',s+'_heel',s+'_foot']as JointName[];
  const [h,k,f]=ks.map(n=>w[n].raw),[H,K,A,E,T]=ks.map(n=>xy(n));
  const l=len(sub(h,k))+len(sub(k,f)),off=sub(f,h);
  const z=(q:XY)=>({...q,z:0});
  if(l<.40||l>.95)return;
  const leg={bend:angle(h,k,f),projected:angle(z(H),z(K),z(A)),horiz:Math.hypot(off.x,off.z)/l,vertical:off.y/l,length:l,hip:H,knee:K,ankle:A,heel:E,toe:T,confidence:Math.min(...ks.map(n=>Math.min(j[n].confidence,w[n].confidence)))};
  if(![leg.bend,leg.projected,leg.horiz,leg.vertical].every(Number.isFinite))return;legs[s]=leg;
 }
 return {source:t!,wall,hip,shoulder,torso,legs};
}
/** Independent, actually observed opposite-leg rear extension after a
 * detected other-leg kick. Do not treat an isolated balance/arabesque
 * posture, or one shoulder-scale collapse, as a new attack. */
export function hingedLegExtensionProof(f:readonly HingedLegFrame[],side:Side,prior?:{source:number;wall:number;side:Side}){
 if(f.length!==7||!prior||prior.side===side||f[6].source-prior.source<700||f[6].source-prior.source>1040||f[6].wall-prior.wall<650||f[6].wall-prior.wall>1100||f[0].source-prior.source<350)return false;
 const start=f[0],p=f[5],q=f[6],other=side==='left'?'right':'left',r=f.map(x=>x.legs[side]),s=f.map(x=>x.legs[other]),direction=Math.sign(q.legs[side].ankle.x-q.legs[side].hip.x);
 if(!direction||f.some((x,i)=>![x.source,x.wall,x.torso,x.hip.x,x.hip.y,x.shoulder.x,x.shoulder.y].every(Number.isFinite)||i>0&&(x.source-f[i-1].source<60||x.source-f[i-1].source>75||x.wall-f[i-1].wall<40||x.wall-f[i-1].wall>100||Math.abs(x.wall-f[i-1].wall-(x.source-f[i-1].source))>30)))return false;
 if(!r.every(x=>x.confidence>=.87&&x.bend>=140&&x.projected>=143&&x.length>=.52&&x.length<=.90)||!s.every((x,i)=>x.confidence>=.81&&x.bend>=(i>=5?125:140)&&x.projected>=(i>=5?160:140)&&x.vertical>=.78))return false;
 if(Math.abs(r[0].ankle.y-s[0].ankle.y)>.035||r[0].vertical<.68||r[0].horiz>.72||r[0].ankle.y-r[6].ankle.y<.18||r[6].ankle.y-s[6].ankle.y>-.17||
   !r.slice(1).every((x,i)=>x.ankle.y<=r[i].ankle.y+.015)||r[5].bend<150||r[5].horiz<.87||r[6].horiz<.85||r[5].vertical>.24||r[6].vertical>.24||r[6].horiz-r[0].horiz<.15)return false;
 if(![p,q].every(x=>direction*(x.hip.x-x.shoulder.x)>=x.torso*.44&&direction*(x.legs[side].ankle.x-x.legs[side].hip.x)>=x.torso*1.05&&x.legs[side].ankle.y-x.legs[side].hip.y<=x.torso*.40))return false;
 const support=s.slice(3);
 if(range(support.map(x=>x.ankle.x))>.025||range(support.map(x=>x.ankle.y))>.018||range(support.map(x=>x.heel.x))>.025||range(support.map(x=>x.heel.y))>.024||range(support.map(x=>x.toe.x))>.044||range(support.map(x=>x.toe.y))>.023)return false;
 return Math.abs(r[6].ankle.x-r[5].ankle.x)<.04&&q.torso/start.torso>=.66&&q.torso/start.torso<=1.35;
}
/** Measured return from an already observed rear leg extension. This
 * reserves limb association only; seeing the descent cannot create an
 * attack (the extension onset may have occurred during occlusion). */
export function observedHingedRecovery(f:readonly HingedLegFrame[],side:Side){
 if(f.length!==4)return false;
 const other=side==='left'?'right':'left';
 const [a]=f, r=f.map(x=>x.legs[side]),s=f.map(x=>x.legs[other]);
 const direction=Math.sign(r[0].ankle.x-r[0].hip.x);
 if(!direction||f.some((x,i)=>![x.source,x.wall,x.torso,x.hip.x,x.hip.y,x.shoulder.x,x.shoulder.y].every(Number.isFinite)||i>0&&
   (x.source-f[i-1].source<60||x.source-f[i-1].source>75||x.wall-f[i-1].wall<40||x.wall-f[i-1].wall>100||
    Math.abs(x.wall-f[i-1].wall-(x.source-f[i-1].source))>30)))return false;
 if(!r.every(x=>x.confidence>=.83&&x.bend>=130&&x.projected>=140&&x.length>=.48&&x.length<=.90)||
    !s.every(x=>x.confidence>=.79&&x.bend>=130&&x.projected>=155&&x.vertical>=.82)||
    !f.every(x=>direction*(x.hip.x-x.shoulder.x)>=x.torso*.50))return false;
 return r[0].horiz>=.87&&r[0].vertical<=.36&&s[0].ankle.y-r[0].ankle.y>=.19&&
   direction*(r[0].ankle.x-r[0].hip.x)>=a.torso&&r[1].horiz<=.75&&r[1].vertical>=.60&&
   r.slice(1).every((x,i)=>x.ankle.y-r[i].ankle.y>=.045)&&r[3].ankle.y-r[0].ankle.y>=.19&&
   r[3].vertical>=.85&&r[3].horiz<=.28&&Math.abs(r[3].ankle.y-s[3].ankle.y)<=.06&&
   Math.abs(s[1].ankle.x-s[0].ankle.x)<=.025&&Math.abs(s[1].ankle.y-s[0].ankle.y)<=.020&&
   Math.abs(s[1].heel.x-s[0].heel.x)<=.025&&Math.abs(s[1].heel.y-s[0].heel.y)<=.020;
}
export class ObservedHingedLegExtension{
 private frames:HingedLegFrame[]=[];private prior?:{source:number;wall:number;side:Side};
 reset(){this.frames=[];this.prior=undefined;}
 recovering(side:Side){return observedHingedRecovery(this.frames.slice(-4),side);}
 normalLeg(sample:PoseSample,now:number,side:Side){if(sample.observationTimeInvalid||!Number.isFinite(sample.observationTime)){this.reset();return;}this.prior={source:sample.observationTime!,wall:now,side};}
 update(sample:PoseSample,now:number,allow:boolean):Side|undefined{
  const q=hingedLegFrame(sample,now);if(!q){this.frames=[];this.prior=undefined;return;}
  const p=this.frames[this.frames.length-1];if(p&&(q.source-p.source<60||q.source-p.source>75||q.wall-p.wall<40||q.wall-p.wall>100||Math.abs(q.wall-p.wall-(q.source-p.source))>30)){this.frames=[];this.prior=undefined;}
  this.frames.push(q);this.frames=this.frames.slice(-7);
  if(!allow||!this.prior)return;
  const side=this.prior.side==='left'?'right':'left';
  if(!hingedLegExtensionProof(this.frames,side,this.prior))return;
  this.reset();return side;
 }
}
