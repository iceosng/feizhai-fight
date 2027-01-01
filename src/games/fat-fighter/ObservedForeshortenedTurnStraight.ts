import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {Vec3} from '../../core/types';
import {BODY_SIDES,bodyPointVisible as visible} from './BodyLegs';
import {bodyFacingAway} from './BodyGestures';
type Side=typeof BODY_SIDES[number];
type Arm={elbow:number;projected:number;reach:number;metricDepth:number;imageDepth:number;imageY:number;imageX:number;confidence:number};
export type TurnObs={at:number;source:number;axisX:number;axisZ:number;worldSpan:number;span:number;cx:number;cy:number;nx:number;ny:number;face:number;arms:Record<Side,Arm>;support?:Record<Side,{x:number;y:number}>};
const sub=(a:Vec3,b:Vec3)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const len=(v:Vec3)=>Math.hypot(v.x,v.y,v.z);
const angle=(a:Vec3,b:Vec3,c:Vec3)=>{const x=sub(a,b),y=sub(c,b),d=len(x)*len(y);return d>.00001?Math.acos(Math.max(-1,Math.min(1,(x.x*y.x+x.y*y.y+x.z*y.z)/d)))*180/Math.PI:NaN;};
const ratio=(a:number,b:number,l:number,h:number)=>a/b>=l&&a/b<=h;
export function observeForeshortenedTurn(sample:PoseSample,now:number):TurnObs|undefined{
 const w=sample.worldJoints,j=sample.joints,source=sample.observationTime,a=sample.imageAspect;
 if(!sample.metricExpected||!w||!Number.isFinite(source)||sample.observationTimeInvalid||!a||!Number.isFinite(a)||a<.65||a>2||!Number.isFinite(now))return;
 const faceKeys=['nose','left_eye','right_eye','left_ear','right_ear'] as const;
 if(!faceKeys.every(k=>visible(j[k],.88)))return;
 const armKeys=BODY_SIDES.flatMap(s=>(['shoulder','elbow','wrist'] as const).map(k=>`${s}_${k}` as const));
 if(!armKeys.every(k=>visible(j[k],.67)&&w[k]&&Number.isFinite(w[k].confidence)&&w[k].confidence>=.67&&Object.values(w[k].raw).every(Number.isFinite)))return;
 if(!BODY_SIDES.every(s=>visible(j[`${s}_shoulder`],.91)&&w[`${s}_shoulder`].confidence>=.91))return;
 const l=j.left_shoulder.raw,r=j.right_shoulder.raw,n=j.nose.raw,m=sub(w.left_shoulder.raw,w.right_shoulder.raw);
 const worldSpan=len(m),span=Math.abs(l.x-r.x)*a,cx=(l.x+r.x)/2,cy=(l.y+r.y)/2,face=cy-n.y;
 if(worldSpan<.20||worldSpan>.50||face<.055||face>.19||cx<.22||cx>.78||bodyFacingAway(j,Math.max(.10,face*2)))return;
 const arms={}as Record<Side,Arm>,xy=(v:Vec3)=>({x:v.x*a,y:v.y,z:0});
 for(const s of BODY_SIDES){
  const keys=[`${s}_shoulder`,`${s}_elbow`,`${s}_wrist`] as const;
  const [sh,e,h]=keys.map(k=>w[k].raw),[si,ei,hi]=keys.map(k=>j[k].raw);const m=sub(h,sh),im=sub(hi,si);
  const x={elbow:angle(sh,e,h),projected:angle(xy(si),xy(ei),xy(hi)),reach:len(m)/worldSpan,metricDepth:m.z/worldSpan,imageDepth:im.z*a,imageY:im.y,imageX:im.x*a,confidence:Math.min(...keys.map(k=>Math.min(j[k].confidence,w[k].confidence)))};
  if(!Object.values(x).every(Number.isFinite))return;arms[s]=x;
 }
 let support:TurnObs['support'];
 const hips=BODY_SIDES.map(s=>j[`${s}_hip`].raw.y),torso=(hips[0]+hips[1])/2-cy;
 if(torso>=.12&&torso<=.45&&BODY_SIDES.every(s=>[j[`${s}_hip`],j[`${s}_knee`],j[`${s}_ankle`]].every(k=>visible(k,.85))&&j[`${s}_knee`].raw.y-j[`${s}_hip`].raw.y>.38*torso&&j[`${s}_ankle`].raw.y-j[`${s}_knee`].raw.y>.32*torso)){
  support={left:{x:j.left_ankle.raw.x*a,y:j.left_ankle.raw.y},right:{x:j.right_ankle.raw.x*a,y:j.right_ankle.raw.y}};
 }
 return {support,at:now,source:source!,axisX:m.x/worldSpan,axisZ:m.z/worldSpan,worldSpan,span,cx,cy,nx:n.x,ny:n.y,face,arms};
}
function continuous(a:TurnObs,b:TurnObs){const t=b.source-a.source,w=b.at-a.at;return t>=67&&t<=94&&w>=30&&w<=125&&Math.abs(t-w)<=50&&Math.hypot(a.cx-b.cx,a.cy-b.cy)<.036&&Math.hypot(a.nx-b.nx,a.ny-b.ny)<.04&&ratio(a.worldSpan,b.worldSpan,.72,1.38)&&ratio(a.face,b.face,.70,1.43);}
const compact=(q:TurnObs)=>q.axisX>=.85&&Math.abs(q.axisZ)<=.44&&q.span>=.12&&q.span<=.26&&BODY_SIDES.every(s=>{const a=q.arms[s];return a.confidence>=.88&&a.elbow>=60&&a.elbow<=102&&a.projected<=75&&a.reach>=.65&&a.reach<=1.14&&a.metricDepth<=-.52&&a.imageDepth<-.15&&a.imageY>=.01&&a.imageY<=.17;});
/** A camera-axis straight following an actually observed compact reciprocal guard.
 * The projected elbow remains bent by foreshortening; both independently
 * observed metric and image depth must show the same reciprocal pulse. */
export function foreshortenedTurnProof(f:readonly TurnObs[],requireSupport=false):Side|undefined{
 if(f.length!==5||!f.every((q,i)=>!i||continuous(f[i-1],q)))return;
 const [r0,r1,m,p0,p1]=f;
 if(!compact(r0)||!compact(r1)||p1.source-r0.source>355||p1.at-r0.at>365||p1.at-r0.at<285)return;
 const side:Side=m.axisZ<0?'left':'right',other=side==='left'?'right':'left';const turn=Math.sign(m.axisZ);
 if(!turn||[m,p0,p1].some(q=>Math.sign(q.axisZ)!==turn||Math.abs(q.axisZ)<.87||Math.abs(q.axisX)>.45||q.span/r1.span>.48||q.arms[side].confidence<.89)||m.span/r1.span>.25||m.arms[other].confidence<.84)return;
 if(requireSupport&&(!f.every(q=>q.support&&Math.hypot(q.support[other].x-r0.support![other].x,q.support[other].y-r0.support![other].y)<.025&&Math.abs(q.support[side].x-r0.support![side].x)<.035&&Math.abs(q.support[side].y-r0.support![side].y)<.07)))return;
 const a=p0.arms[side],b=p1.arms[side],u=p0.arms[other],v=p1.arms[other];
 if(a.elbow<140||b.elbow<125||Math.max(a.projected,b.projected)>110||a.reach<1.20||b.reach<1.18||a.metricDepth> -1.12||b.metricDepth> -1.08||u.elbow<155||v.elbow<134||u.metricDepth<.48||v.metricDepth<.20||u.imageDepth<.09||v.imageDepth<.08||Math.min(u.confidence,v.confidence)<.68)return;
 if([p0,p1].some(q=>Math.hypot(q.cx-r1.cx,q.cy-r1.cy)>.05||Math.hypot(q.nx-r1.nx,q.ny-r1.ny)>.052||q.arms[side].imageY>q.face*.80||q.arms[other].imageY<q.face*.8||q.arms[other].imageY-q.arms[side].imageY<q.face*.55))return;
 for(const r of [r0,r1])for(const p of [p0,p1]){
  const x=r.arms[side],y=p.arms[side],o=r.arms[other],z=p.arms[other];
  if(y.elbow-x.elbow<29||y.reach-x.reach<.20||x.metricDepth-y.metricDepth<.27||x.imageDepth-y.imageDepth<r.span*.68||z.metricDepth-o.metricDepth<.95||z.imageDepth-o.imageDepth<r.span*1.9||Math.abs(y.imageX-x.imageX)>r.span*.55)return;
 }
 return side;
}
export class ObservedForeshortenedTurnStraight{
 private frames:TurnObs[]=[];private used=-Infinity;
 private active?:{start:TurnObs;last:TurnObs;side:Side};private holding=false;
 constructor(private readonly requireSupport=false){}
 reset(){this.frames=[];this.used=-Infinity;this.active=undefined;this.holding=false;}
 contactHold(){return this.holding;}
 cancelContactHold(){this.active=undefined;this.holding=false;}
 update(s:PoseSample|null,now:number):Side|undefined{
  this.holding=false;
  const q=s?observeForeshortenedTurn(s,now):undefined;if(!q){this.frames=[];this.active=undefined;return;}
  if(this.active){
   const {start,last,side}=this.active,other=side==='left'?'right':'left',a=q.arms[side],b=q.arms[other];
   const elapsed=q.at-start.at,source=q.source-start.source;
   if(elapsed>0&&elapsed<=150&&source>0&&source<=150&&continuous(last,q)&&Math.sign(q.axisZ)===Math.sign(start.axisZ)&&Math.abs(q.axisZ)>=.80&&
    a.confidence>=.89&&a.elbow>=115&&a.reach>=1.10&&a.metricDepth<=-1&&a.imageDepth<=start.arms[side].imageDepth+.11&&a.imageY<=q.face&&b.confidence>=.67&&b.metricDepth>=.12&&
    Math.hypot(q.cx-start.cx,q.cy-start.cy)<.045&&Math.hypot(q.nx-start.nx,q.ny-start.ny)<.045){
    this.active.last=q;this.holding=true;this.frames=[];return;
   }
   this.active=undefined;
  }
  if(this.frames.length&&!continuous(this.frames[this.frames.length-1],q))this.frames=[];
  this.frames.push(q);this.frames=this.frames.slice(-5);
  const side=now-this.used>=390?foreshortenedTurnProof(this.frames,this.requireSupport):undefined;
  if(side){this.used=now;this.frames=[];this.active={start:q,last:q,side};}return side;
 }
}
