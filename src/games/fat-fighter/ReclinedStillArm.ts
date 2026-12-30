import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {JointName,Vec3} from '../../core/types';
import {BODY_SIDES as SIDES,bodyPointVisible as visible} from './BodyLegs';
type Side=typeof SIDES[number];
type Frame={source:number;wall:number;scale:number;metricScale:number;wrist:Vec3;elbow:Vec3;index:Vec3;head:Vec3;shoulder:Vec3;hip:Vec3};
const sub=(a:Vec3,b:Vec3)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const mid=(a:Vec3,b:Vec3)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2});
const len=(a:Vec3)=>Math.hypot(a.x,a.y,a.z);
const dot=(a:Vec3,b:Vec3)=>a.x*b.x+a.y*b.y+a.z*b.z;
const finite=(p:Vec3)=>Object.values(p).every(Number.isFinite);
/** A measured reclined torso and arm reaching AWAY from the hips.
 * The arm is not a punch even when the estimated depth of the wrist
 * changes: the actual image wrist, elbow and fingertip remain almost
 * fixed. Reliable visible leg anatomy is supporting negative evidence
 * only; normal seated/upper tracking need not contain the legs. */
function observe(sample:PoseSample,side:Side,now:number):Frame|undefined{
  const j=sample.joints,w=sample.worldJoints,a=sample.imageAspect,t=sample.observationTime;
  if(!sample.metricExpected||!w||!a||!Number.isFinite(a)||a<.4||a>3||sample.observationTimeInvalid||
    t===undefined||!Number.isFinite(t)||!Number.isFinite(now))return;
  const other=side==='left'?'right':'left';
  const trusted=(n:JointName,min:number)=>visible(j[n],min)&&!!w[n]&&w[n].confidence>=min&&finite(w[n].raw);
  if(!(['nose','left_shoulder','right_shoulder','left_hip','right_hip'] as JointName[]).every(n=>trusted(n,.9))||
    !([`${side}_knee`,`${side}_ankle`,`${side}_heel`,`${other}_knee`,`${other}_ankle`] as JointName[]).every(n=>trusted(n,.85))||
    !trusted(`${side}_wrist`,.45)||!trusted(`${side}_elbow`,.90))return;
  const far=j[`${other}_wrist`].confidence,farM=w[`${other}_wrist`].confidence;
  if(!Number.isFinite(far)||!Number.isFinite(farM)||far>.30||farM>.30)return;
  const idx=sample.handIndex?.[side];
  if(!idx||!visible(idx,.35)||!finite(idx.raw))return;
  const project=(p:Vec3)=>({x:p.x*a,y:p.y,z:0});
  const p=(n:JointName)=>project(j[n].raw),m=(n:JointName)=>w[n].raw;
  const s=mid(p('left_shoulder'),p('right_shoulder')),h=mid(p('left_hip'),p('right_hip'));
  const sm=mid(m('left_shoulder'),m('right_shoulder')),hm=mid(m('left_hip'),m('right_hip'));
  const u=sub(h,s),v=sub(hm,sm),scale=len(u),metricScale=len(v);
  if(scale<.20||scale>.38||metricScale<.38||metricScale>.66||
    Math.abs(u.y)>.18*scale||Math.abs(v.y)>.16*metricScale)return;
  const along=(q:Vec3,o:Vec3)=>dot(sub(q,o),u)/(scale*scale);
  const alongM=(q:Vec3,o:Vec3)=>dot(sub(q,o),v)/(metricScale*metricScale);
  const head=p('nose'),headM=m('nose'),wrist=p(`${side}_wrist`),elbow=p(`${side}_elbow`);
  if((s.y-head.y)/scale<.17||(s.y-head.y)/scale>.32||
    (sm.y-headM.y)/metricScale<.15||(sm.y-headM.y)/metricScale>.30||
    along(head,s)>-.16||alongM(headM,sm)>-.05||
    along(wrist,s)>-.65||along(wrist,s)<-1.05||along(elbow,s)>-.42||
    (wrist.y-s.y)/scale<.25||(wrist.y-s.y)/scale>.53||
    alongM(m(`${side}_wrist`),sm)>.50||alongM(m(`${side}_elbow`),sm)>.32||
    Math.max(...SIDES.map(k=>along(p(`${k}_knee`),h)))<.22||Math.max(...SIDES.map(k=>along(p(`${k}_ankle`),h)))<.55||
    Math.max(...SIDES.map(k=>alongM(m(`${k}_knee`),hm)))<.28||Math.max(...SIDES.map(k=>alongM(m(`${k}_ankle`),hm)))<.55)return;
  return {source:t,wall:now,scale,metricScale,wrist,elbow,index:project(idx.raw),head,shoulder:s,hip:h};
}
export class ReclinedStillArm{
  private history:Record<Side,Frame[]>={left:[],right:[]};
  private proof:Partial<Record<Side,Frame>>={};
  private current:Record<Side,boolean>={left:false,right:false};
  reset(){this.history={left:[],right:[]};this.proof={};this.current={left:false,right:false};}
  update(sample:PoseSample|null,now:number){
    for(const side of SIDES){
      const f=sample?observe(sample,side,now):undefined;
      const h=this.history[side],last=h[h.length-1],anchor=this.proof[side];
      this.current[side]=false;
      if(!f){this.history[side]=[];delete this.proof[side];continue;}
      const sourceGap=last?f.source-last.source:Infinity,wallGap=last?f.wall-last.wall:Infinity;
      const strict=!!last&&sourceGap>=18&&sourceGap<=75&&wallGap>=8&&wallGap<=100&&Math.abs(sourceGap-wallGap)<=35;
      // A real next source observation can arrive on a delayed wall tick.
      // Only extend an already proven still arm, comparing actual current
      // wrist/elbow/head to the actual anchor; never seed proof from this.
      const continued=!!last&&!!anchor&&f.source-anchor.source<=250&&f.wall-anchor.wall<=320&&
        sourceGap>=18&&sourceGap<=65&&wallGap>=8&&wallGap<=110&&Math.abs(sourceGap-wallGap)<=60&&
        len(sub(f.wrist,anchor.wrist))<=.13*anchor.scale&&len(sub(f.wrist,last.wrist))<=.08*anchor.scale&&
        len(sub(f.elbow,anchor.elbow))<=.15*anchor.scale&&len(sub(f.elbow,last.elbow))<=.08*anchor.scale&&
        len(sub(f.index,anchor.index))<=.38*anchor.scale&&
        len(sub(f.head,anchor.head))<=.12*anchor.scale&&len(sub(f.shoulder,anchor.shoulder))<=.12*anchor.scale&&
        len(sub(f.hip,anchor.hip))<=.28*anchor.scale&&Math.abs(f.scale-anchor.scale)<=.17*anchor.scale&&
        Math.abs(f.metricScale-anchor.metricScale)<=.12*anchor.metricScale;
      if(!strict)this.history[side]=[];
      this.history[side].push(f);
      this.history[side]=this.history[side].filter(x=>f.source-x.source<=210).slice(-8);
      const fresh=this.observed(side);
      if(fresh){this.proof[side]=f;this.current[side]=true;}
      else if(continued)this.current[side]=true;
      else delete this.proof[side];
    }
  }
  blocks(side:Side){return this.current[side];}
  private observed(side:Side){
    const h=this.history[side],e=h[h.length-1];
    if(h.length<5||!e)return false;
    return h.slice(0,-4).some((f,i)=>{
      const dt=e.source-f.source,wall=e.wall-f.wall;
      if(dt<125||wall<85||Math.abs(dt-wall)>45)return false;
      const seq=h.slice(i);
      return seq.every(p=>Math.abs(p.scale-e.scale)<=.17*e.scale&&
        Math.abs(p.metricScale-e.metricScale)<=.12*e.metricScale&&
        seq.every(q=>len(sub(p.wrist,q.wrist))<=.095*e.scale&&len(sub(p.elbow,q.elbow))<=.10*e.scale&&
          len(sub(p.index,q.index))<=.22*e.scale&&len(sub(p.head,q.head))<=.09*e.scale&&
          len(sub(p.shoulder,q.shoulder))<=.09*e.scale&&len(sub(p.hip,q.hip))<=.24*e.scale));
    });
  }
}
