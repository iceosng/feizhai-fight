import type { PoseSample } from '../../core/runtime/HumanRuntime';
import type { JointName } from '../../core/types';
import { bodyPointVisible } from './BodyLegs';
import { bodyFacingAway } from './BodyGestures';
type Side='left'|'right';
const sides=['left','right'] as const;
type XY={x:number;y:number};type XYZ=XY&{z:number};
type Leg={bend:number;projected:number;knee:number;ankle:number;screenKnee:number;screenAnkle:number;lateral:number;shoe:[XY,XY,XY]};
export type RearKickFrame={at:number;wall:number;priorReady:boolean;away:boolean;torso:number;profile:number;worldSpan:number;legs:Record<Side,Leg>};
const distance=(a:XY,b:XY)=>Math.hypot(a.x-b.x,a.y-b.y);
function angle(a:XYZ,b:XYZ,c:XYZ,projected=false){
 const u={x:a.x-b.x,y:a.y-b.y,z:projected?0:a.z-b.z},v={x:c.x-b.x,y:c.y-b.y,z:projected?0:c.z-b.z};
 const n=Math.hypot(u.x,u.y,u.z)*Math.hypot(v.x,v.y,v.z);return n>1e-6?Math.acos(Math.max(-1,Math.min(1,(u.x*v.x+u.y*v.y+u.z*v.z)/n)))*180/Math.PI:NaN;
}
export function rearKickFrame(sample:PoseSample,wall:number,priorReady:boolean,followThroughSide?:Side):RearKickFrame|undefined{
 const j=sample.joints,w=sample.worldJoints,at=sample.observationTime,aspect=sample.imageAspect;
 if(!sample.metricExpected||!w||sample.observationTimeInvalid||!Number.isFinite(at)||!Number.isFinite(wall)||!aspect||!Number.isFinite(aspect)||aspect<.7||aspect>2.1)return;
 const names=sides.flatMap(s=>(['hip','shoulder','knee','ankle','heel','foot'] as const).map(k=>s+'_'+k as JointName));
 if(names.some(k=>{const min=k===followThroughSide+'_foot' ? .80 : .85;return !j[k]||!w[k]||!bodyPointVisible(j[k],min)||w[k].confidence<min||!Object.values(w[k].raw).every(Number.isFinite);}))return;
 const hip=(j.left_hip.raw.y+j.right_hip.raw.y)/2,torso=hip-(j.left_shoulder.raw.y+j.right_shoulder.raw.y)/2;
 const l=w.left_shoulder.raw,r=w.right_shoulder.raw,worldSpan=Math.hypot(l.x-r.x,l.y-r.y,l.z-r.z);
 if(torso<.065||torso>.25||worldSpan<.12||worldSpan>.8)return;
 const pos=(s:Side,k:'hip'|'knee'|'ankle')=>{const q=j[(s+'_'+k) as JointName].raw;return {x:q.x*aspect,y:q.y,z:0}};
 const raw=(s:Side,k:'hip'|'knee'|'ankle')=>w[(s+'_'+k) as JointName].raw;
 const leg=(s:Side):Leg=>{
  const h=raw(s,'hip'),k=raw(s,'knee'),a=raw(s,'ankle'),H=pos(s,'hip'),K=pos(s,'knee'),A=pos(s,'ankle');
  return {bend:angle(h,k,a),projected:angle(H,K,A,true),knee:(k.y-h.y)/worldSpan,ankle:(a.y-h.y)/worldSpan,screenKnee:(K.y-hip)/torso,
   screenAnkle:(A.y-hip)/torso,lateral:(A.x-H.x)/torso,shoe:['ankle','heel','foot'].map(t=>{const p=j[(s+'_'+t) as JointName].raw;return{x:p.x,y:p.y}}) as Leg['shoe']};
 };
 const legs={left:leg('left'),right:leg('right')};
 if(sides.some(s=>Object.entries(legs[s]).some(([k,v])=>k!=='shoe'&&!Number.isFinite(v))))return;
 return {at:at!,wall,priorReady,away:bodyFacingAway(j),torso,worldSpan,
  profile:Math.hypot((j.left_shoulder.raw.x-j.right_shoulder.raw.x)*aspect,j.left_shoulder.raw.y-j.right_shoulder.raw.y)/torso,legs};
}
/** Separate full-body-only turning-limb route. Never unlock rear-facing arms,
 * never restore game admission, never infer an absent source observation.
 * A recent admitted front-side chamber and direct, high-confidence five
 * sample evidence can support one turning leg extension; the rear face gate
 * remains in effect. A single contradictory mid-support shoe is not treated
 * as proof of contact: stable measured shoes in the other four samples,
 * including two high-extension peaks, must corroborate the same support.
 */
export function observedRearTurnKick(f:readonly RearKickFrame[],side:Side):boolean{
 if(f.length!==5)return false;
 const [p,m,,a,e]=f,other=side==='left'?'right':'left',u=p.torso;
 if(!p.priorReady||p.away||!m.away||!a.away||!e.away||u<.125||u>.185||e.at-p.at<290||e.at-p.at>360)return false;
 if(f.some((q,i)=>![q.at,q.wall,q.torso,q.profile,q.worldSpan].every(Number.isFinite)||q.torso<.48*u||q.torso>1.08*u||
   q.worldSpan<.68*p.worldSpan||q.worldSpan>1.45*p.worldSpan||q.profile<.43||q.profile>1.35||
   (i>0&&(q.at-f[i-1].at<70||q.at-f[i-1].at>95||q.wall-f[i-1].wall<45||q.wall-f[i-1].wall>125||
    Math.abs(q.wall-f[i-1].wall-(q.at-f[i-1].at))>32))))return false;
 if(e.profile-p.profile<.35||e.torso>.74*u||a.torso>.82*u)return false;
 const v=f.map(q=>q.legs[side]),s=f.map(q=>q.legs[other]);
 if([...v,...s].some(x=>![x.bend,x.projected,x.knee,x.ankle,x.screenKnee,x.screenAnkle,x.lateral,...x.shoe.flatMap(y=>[y.x,y.y])].every(Number.isFinite)))return false;
 if(v[0].bend>78||v[0].projected>75||v[0].screenAnkle<.4||v[0].screenAnkle>.85||
  v[1].bend>65||v[1].projected>65||v[1].screenKnee>-.30||v[1].screenAnkle>.25||
  v[2].bend<130||v[2].projected<125||v[2].screenAnkle>-.18||
  !v.slice(3).every(x=>x.bend>=150&&x.projected>=150&&x.knee<=-.58&&x.ankle<=-.98&&x.screenKnee<=-.70&&x.screenAnkle<=-1.15&&Math.abs(x.lateral)>=1.1)||
  v[3].lateral*v[4].lateral<=0||v[4].screenAnkle-v[3].screenAnkle>.25||
  !s.every((x,i)=>x.bend>=(i>=3?150:125)&&x.projected>=145&&x.knee>=.75&&x.ankle>=1.6&&x.screenAnkle>=1.25))return false;
 const shoe=s[0].shoe,stable=[s[0],s[1],s[3],s[4]];
 if(!stable.every(x=>Math.abs(x.shoe[2].x-shoe[2].x)<=.14*u&&Math.abs(x.shoe[2].y-shoe[2].y)<=.14*u&&
  distance(x.shoe[0],shoe[0])<=.25*u&&distance(x.shoe[1],shoe[1])<=.36*u))return false;
 // The middle shoe may be noisy during a real rapid pivot, but cannot
 // substitute for an observed support and cannot indicate lateral stepping.
 if(distance(s[2].shoe[2],shoe[2])>.76*u||s[2].shoe[2].y-v[2].shoe[2].y<.9*u)return false;
 return Math.abs(v[4].shoe[0].y-v[3].shoe[0].y)<=.30*u&&v[0].shoe[0].y-v[4].shoe[0].y>=1.45*u;
}
export class ObservedRearTurnKick {
 private frames:RearKickFrame[]=[];private next=-Infinity;private rearNext=-Infinity;
 private hold?:{side:Side;end:number;last:RearKickFrame;anchor:RearKickFrame};
 private holding=false;
 reset(){this.frames=[];this.hold=undefined;this.holding=false;this.next=this.rearNext=-Infinity;}
 contactHold(){return this.holding;}
 cancelContactHold(){this.hold=undefined;this.holding=false;this.rearNext=-Infinity;}
 normalLeg(now:number){this.next=Math.max(this.next,now+360);}
 suppressNormal(now:number){return now<this.rearNext;}
 update(sample:PoseSample|null,now:number,priorReady:boolean):Side|undefined{
  const strictQ=sample?rearKickFrame(sample,now,priorReady):undefined;
  // Only the already emitted kick's toe may lose a little confidence while
  // returning. Never let a relaxed follow-through observation prove a new hit.
  const q=strictQ??(sample&&this.hold?rearKickFrame(sample,now,priorReady,this.hold.side):undefined);
  this.holding=false;
  if(!q){this.frames=[];this.hold=undefined;return;}
  const h=this.hold;
  if(h){
   const other=h.side==='left'?'right':'left',leg=q.legs[other],shoe=h.anchor.legs[other].shoe,u=h.anchor.torso;
   const dt=q.at-h.last.at,wall=q.wall-h.last.wall;
   if(now<=h.end&&dt>=70&&dt<=95&&wall>=45&&wall<=125&&Math.abs(wall-dt)<=32&&leg.bend>=140&&leg.projected>=145&&
    leg.screenAnkle>=1.40&&Math.abs(leg.shoe[2].x-shoe[2].x)<=.30*u&&Math.abs(leg.shoe[2].y-shoe[2].y)<=.52*u&&
    Math.abs(leg.shoe[1].x-shoe[1].x)<=.26*u&&Math.abs(leg.shoe[1].y-shoe[1].y)<=.26*u){
    h.last=q;this.holding=true;
   }else this.hold=undefined;
  }
  if(!strictQ){this.frames=[];return;}
  const p=this.frames[this.frames.length-1];
  if(p&&(q.at-p.at<70||q.at-p.at>95||now-p.wall<45||now-p.wall>125||Math.abs(now-p.wall-(q.at-p.at))>32))this.frames=[];
  this.frames.push(q);if(this.frames.length>5)this.frames.shift();
  if(now<this.next||!q.away)return;
  const hits=sides.filter(s=>observedRearTurnKick(this.frames,s));
  if(hits.length!==1)return;
  this.next=this.rearNext=now+360;this.hold={side:hits[0],end:now+260,last:q,anchor:q};this.holding=true;this.frames=[];return hits[0];
 }
}
