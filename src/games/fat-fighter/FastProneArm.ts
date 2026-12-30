import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {JointName,Vec3} from '../../core/types';
import {BODY_SIDES as SIDES,bodyPointVisible as visible} from './BodyLegs';
type Side=typeof SIDES[number];
type Family='planted'|'raised';
type Frame={family:Family;source:number;wall:number;scale:number;metricScale:number;head:Vec3;shoulder:Vec3;hip:Vec3;ankle:Vec3;metricKnee:Vec3;metricAnkle:Vec3};
const sub=(a:Vec3,b:Vec3)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const mid=(a:Vec3,b:Vec3)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2});
const len=(a:Vec3)=>Math.hypot(a.x,a.y,a.z);
const dot=(a:Vec3,b:Vec3)=>a.x*b.x+a.y*b.y+a.z*b.z;
const finite=(p:Vec3)=>[p.x,p.y,p.z].every(Number.isFinite);
const inRange=(v:number,a:number,b:number)=>v>=a&&v<=b;
/** Separate fast-source observed exercise geometry. A continuous, near-horizontal
 * supported body with one rear leg and folded arm differs from an upright punch.
 * A second family corroborates a raised rear leg in a diagonal view, not a
 * generic tilt veto. Both require current measured joints, including the
 * rear leg in both streams; no leg requirement is imposed on ordinary play.
 * Dense source timestamps (including real 60Hz observations) establish a
 * minimum duration, not a fake frame or an assumed cooldown. */
function observe(s:PoseSample,side:Side,now:number,continuation=false):Frame|undefined{
  const j=s.joints,m=s.worldJoints,a=s.imageAspect,t=s.observationTime;
  if(!s.metricExpected||!m||!a||!inRange(a,.4,3)||s.observationTimeInvalid||t===undefined||!Number.isFinite(t)||!Number.isFinite(now))return;
  const other=side==='left'?'right':'left';
  const trusted=(n:JointName,min:number)=>visible(j[n],min)&&!!m[n]&&Number.isFinite(m[n].confidence)&&m[n].confidence>=min&&finite(m[n].raw);
  const weak=(n:JointName,max:number)=>Number.isFinite(j[n].confidence)&&Number.isFinite(m[n].confidence)&&j[n].confidence<=max&&m[n].confidence<=max;
  if(!(['nose','left_shoulder','right_shoulder','left_hip','right_hip'] as JointName[]).every(n=>trusted(n,.88))||
    !trusted(`${side}_wrist`,.83)||!trusted(`${side}_elbow`,.95)||!weak(`${other}_wrist`,.58))return;
  const idx=s.handIndex?.[side];if(!idx||!visible(idx,.77)||!finite(idx.raw))return;
  const project=(v:Vec3)=>({x:v.x*a,y:v.y,z:0});
  const p=(n:JointName)=>project(j[n].raw),w=(n:JointName)=>m[n].raw;
  const sh=mid(p('left_shoulder'),p('right_shoulder')),h=mid(p('left_hip'),p('right_hip'));
  const sm=mid(w('left_shoulder'),w('right_shoulder')),hm=mid(w('left_hip'),w('right_hip'));
  const u=sub(h,sh),v=sub(hm,sm),scale=len(u),metricScale=len(v);
  if(!inRange(metricScale,.40,.62)||scale<=0)return;
  const d=(q:Vec3,o:Vec3)=>dot(sub(q,o),u)/(scale*scale),dm=(q:Vec3,o:Vec3)=>dot(sub(q,o),v)/(metricScale*metricScale);
  const head=p('nose'),headM=w('nose'),k=p(`${side}_knee`),a2=p(`${side}_ankle`),heel=p(`${side}_heel`);
  const km=w(`${side}_knee`),am=w(`${side}_ankle`),hm2=w(`${side}_heel`);
  const wr=p(`${side}_wrist`),el=p(`${side}_elbow`),wm=w(`${side}_wrist`),em=w(`${side}_elbow`);
  const index=d(project(idx.raw),wr);
  const common= inRange(dm(km,hm),.59,.88)&&inRange(dm(am,hm),1.30,1.88)&&dm(hm2,hm)>=1.40&&
    inRange(dm(wm,sm),.29,1.12)&&inRange(dm(em,sm),.26,.76)&&inRange(index,-.28,.18);
  if(!common)return;
  let family:Family|undefined;
  if(weak(`${other}_wrist`,.48)&&inRange(scale,.39,.49)&&Math.abs(u.y)<=.15*scale&&Math.abs(v.y)<=.16*metricScale&&
    inRange((head.y-sh.y)/scale,.23,.41)&&inRange((headM.y-sm.y)/metricScale,.27,.47)&&
    trusted(`${side}_knee`,.90)&&trusted(`${side}_ankle`,.90)&&trusted(`${side}_heel`,.90)&&
    weak(`${other}_knee`,.48)&&inRange(d(k,h),.57,.78)&&inRange(d(a2,h),1.02,1.50)&&d(heel,h)>=1.10&&
    Math.abs(a2.y-h.y)<=.10*scale&&Math.abs(am.y-hm.y)<=.14*metricScale&&
    inRange(d(wr,sh),.36,1.36)&&inRange(d(el,sh),.55,.89)&&
    inRange((wr.y-sh.y)/scale,.07,.39)&&inRange((wm.y-sm.y)/metricScale,.06,.38))family='planted';
  else if(inRange(scale,.175,.30)&&inRange(u.y/scale,-.75,.16)&&inRange(v.y/metricScale,-.58,.12)&&
    inRange((head.y-sh.y)/scale,.56,1.14)&&inRange((headM.y-sm.y)/metricScale,.27,.73)&&
    ((trusted(`${side}_knee`,.37)&&trusted(`${side}_ankle`,.50)&&trusted(`${side}_heel`,.50)&&weak(`${other}_wrist`,.48)&&weak(`${other}_knee`,.24)&&weak(`${other}_ankle`,.30)&&inRange(u.y/scale,-.75,.075)&&inRange(v.y/metricScale,-.58,.06)&&inRange((head.y-sh.y)/scale,.64,1.14)&&inRange((headM.y-sm.y)/metricScale,.33,.73)&&inRange((wr.y-sh.y)/scale,.25,.91)&&inRange((wm.y-sm.y)/metricScale,.14,.52))||
     (trusted(`${side}_knee`,.35)&&trusted(`${side}_ankle`,.49)&&trusted(`${side}_heel`,.49)&&weak(`${other}_knee`,.12)&&weak(`${other}_ankle`,.14)&&index<-.08&&inRange((wm.y-sm.y)/metricScale,.18,.58))||
     (continuation&&trusted(`${side}_knee`,.35)&&trusted(`${side}_ankle`,.70)&&trusted(`${side}_heel`,.70)&&weak(`${other}_wrist`,.50)&&weak(`${other}_knee`,.15)&&weak(`${other}_ankle`,.30)&&index<=.10&&inRange(u.y/scale,-.75,-.24)&&inRange(v.y/metricScale,-.58,-.20)))&&inRange(d(k,h),.38,.80)&&inRange(d(a2,h),.40,1.05)&&d(heel,h)>=.39&&
    inRange((a2.y-h.y)/scale,-1.40,-.35)&&inRange((am.y-hm.y)/metricScale,-.72,-.29)&&
    inRange(d(wr,sh),.68,1.82)&&inRange(d(el,sh),.89,2.10)&&
    inRange((wr.y-sh.y)/scale,.25,1.14)&&inRange((wm.y-sm.y)/metricScale,.14,.58))family='raised';
  if(!family)return;
  return {family,source:t,wall:now,scale,metricScale,head,shoulder:sh,hip:h,ankle:a2,metricKnee:sub(km,hm),metricAnkle:sub(am,hm)};
}
export class FastProneArm{
  private h:Record<Side,Frame[]>={left:[],right:[]};
  private anchor:Partial<Record<Side,Frame>>={};
  private relaxed:Record<Side,boolean>={left:false,right:false};
  private current:Record<Side,boolean>={left:false,right:false};
  reset(){this.anchor={};this.relaxed={left:false,right:false};this.h={left:[],right:[]};this.current={left:false,right:false};}
  update(sample:PoseSample|null,now:number){
    for(const side of SIDES){
      const proven=this.current[side];this.current[side]=false;
      const h=this.h[side],prev=h[h.length-1],anchor=this.anchor[side];
      const strict=sample?observe(sample,side,now):undefined;
      const f=strict??(sample&&proven&&anchor?.family==='raised'&&prev?.family==='raised'&&
        sample.observationTime!==undefined&&sample.observationTime-anchor.source<=180&&now-anchor.wall<=210?observe(sample,side,now,true):undefined);
      if(!f){this.h[side]=[];this.relaxed[side]=false;delete this.anchor[side];continue;}
      if(prev){
        const dt=f.source-prev.source,wall=f.wall-prev.wall;
        if(f.family!==prev.family||!inRange(dt,12,proven&&f.family==='raised'?55:40)||!inRange(wall,8,65)||Math.abs(dt-wall)>24||
          Math.abs(f.metricScale-prev.metricScale)>.13*prev.metricScale||
          len(sub(f.head,prev.head))>(f.family==='raised'?.27:.23)*prev.scale||len(sub(f.shoulder,prev.shoulder))>.22*prev.scale||
          len(sub(f.hip,prev.hip))>.25*prev.scale||len(sub(f.metricKnee,prev.metricKnee))>.18*prev.metricScale||
          len(sub(f.metricAnkle,prev.metricAnkle))>.24*prev.metricScale){this.h[side]=[];this.relaxed[side]=false;delete this.anchor[side];}
      }
      if(!strict&&!this.h[side].length)continue;
      if(!strict)this.relaxed[side]=true;
      const q=this.h[side]=[...this.h[side],f].filter(x=>f.source-x.source<=280).slice(-20);
      this.current[side]=q.length>=6&&q.slice(0,-5).some((p,i)=>{
        const dt=f.source-p.source,wall=f.wall-p.wall;if(dt<(f.family==='raised'?100:110)||wall<85||Math.abs(dt-wall)>42)return false;
        const seq=q.slice(i);
        if(seq.filter((z,n)=>n>0&&z.source-seq[n-1].source<22).length<3)return false;
        return seq.every(z=>Math.abs(z.metricScale-p.metricScale)<=.15*p.metricScale&&
          len(sub(z.metricKnee,p.metricKnee))<=.25*p.metricScale&&len(sub(z.metricAnkle,p.metricAnkle))<=.33*p.metricScale&&
          (f.family==='raised'||(Math.abs(z.scale-p.scale)<=.13*p.scale&&len(sub(z.head,p.head))<=.17*p.scale&&
          len(sub(z.shoulder,p.shoulder))<=.12*p.scale&&len(sub(z.hip,p.hip))<=.12*p.scale&&len(sub(z.ankle,p.ankle))<=.15*p.scale)));
      });
      if(this.current[side]&&strict)this.anchor[side]=strict;
      else if(!this.current[side]){
        delete this.anchor[side];
        // A relaxed frame belongs only to an uninterrupted confirmed proof.
        // It cannot remain in a history that may seed a new proof.
        if(this.relaxed[side]){this.h[side]=strict?[strict]:[];this.relaxed[side]=false;}
      }
    }
  }
  blocks(side:Side){return this.current[side];}
}
