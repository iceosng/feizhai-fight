import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {JointName,Vec3} from '../../core/types';
import {BODY_SIDES as SIDES,bodyPointVisible as visible} from './BodyLegs';
type Side=typeof SIDES[number];
type Frame={source:number;wall:number;scale:number;metricScale:number;head:Vec3;shoulder:Vec3;hip:Vec3;ankle:Vec3;metricAnkle:Vec3;metricKnee:Vec3;wristAlong:number;metricWristAlong:number;indexAlong:number;kneeAlong:number;ankleAlong:number;metricKneeAlong:number;metricAnkleAlong:number};
const sub=(a:Vec3,b:Vec3)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const mid=(a:Vec3,b:Vec3)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2});
const len=(a:Vec3)=>Math.hypot(a.x,a.y,a.z);
const dot=(a:Vec3,b:Vec3)=>a.x*b.x+a.y*b.y+a.z*b.z;
const finite=(a:Vec3)=>[a.x,a.y,a.z].every(Number.isFinite);
/** Specific low side-angle prone transport pattern. A very reliable
 * torso/head and forearm are corroborated by the repeatedly measured
 * near rear leg in both coordinate streams; the far leg is occluded.
 * We never infer a hidden joint or lower the normal combat confidence
 * threshold. The observed elbow/wrist reach toward the hips, not away
 * from them. A moderately confident near leg alone proves nothing. */
function observe(s:PoseSample,side:Side,now:number,continuation=false):Frame|undefined{
  const j=s.joints,m=s.worldJoints,a=s.imageAspect,t=s.observationTime;
  if(!s.metricExpected||!m||!a||!Number.isFinite(a)||a<.4||a>3||s.observationTimeInvalid||t===undefined||!Number.isFinite(t)||!Number.isFinite(now))return;
  const other=side==='left'?'right':'left';
  const trusted=(n:JointName,min:number)=>visible(j[n],min)&&!!m[n]&&m[n].confidence>=min&&finite(m[n].raw);
  if(!(['nose','left_shoulder','right_shoulder','left_hip','right_hip'] as JointName[]).every(n=>trusted(n,.92))||
    !trusted(`${side}_wrist`,.85)||!trusted(`${side}_elbow`,.90)||
    !trusted(`${side}_knee`,continuation?.50:.54)||!trusted(`${side}_ankle`,continuation?.50:.55)||!trusted(`${side}_heel`,continuation?.49:.51))return;
  const weak=(n:JointName,max:number)=>Number.isFinite(j[n].confidence)&&Number.isFinite(m[n].confidence)&&j[n].confidence<=max&&m[n].confidence<=max;
  // This separate branch is for the measured weaker near leg, not the
  // existing strongly tracked prone transport family.
  if(!weak(`${side}_ankle`,.76)||!weak(`${side}_knee`,.79)||!weak(`${other}_knee`,.34)||!weak(`${other}_ankle`,.34)||!weak(`${other}_wrist`,.50))return;
  const idx=s.handIndex?.[side];
  if(!idx||!visible(idx,.80)||!finite(idx.raw))return;
  const project=(p:Vec3)=>({x:p.x*a,y:p.y,z:0});
  const p=(n:JointName)=>project(j[n].raw),w=(n:JointName)=>m[n].raw;
  const sh=mid(p('left_shoulder'),p('right_shoulder')),h=mid(p('left_hip'),p('right_hip'));
  const sm=mid(w('left_shoulder'),w('right_shoulder')),hm=mid(w('left_hip'),w('right_hip'));
  const u=sub(h,sh),v=sub(hm,sm),scale=len(u),metricScale=len(v);
  if(scale<(continuation?.21:.23)||scale>(continuation?.41:.37)||metricScale<.40||metricScale>.62||Math.abs(u.y)>.18*scale||Math.abs(v.y)>.14*metricScale)return;
  const along=(q:Vec3,o:Vec3)=>dot(sub(q,o),u)/(scale*scale);
  const alongM=(q:Vec3,o:Vec3)=>dot(sub(q,o),v)/(metricScale*metricScale);
  const head=p('nose'),headM=w('nose');
  if((head.y-sh.y)/scale<(continuation?.21:.23)||(head.y-sh.y)/scale>.60||(headM.y-sm.y)/metricScale<(continuation?.13:.20)||(headM.y-sm.y)/metricScale>.48)return;
  const knee=p(`${side}_knee`),ankle=p(`${side}_ankle`),heel=p(`${side}_heel`);
  const kneeM=w(`${side}_knee`),ankleM=w(`${side}_ankle`),heelM=w(`${side}_heel`);
  if(along(knee,h)<(continuation?.35:.60)||along(knee,h)>1.12||alongM(kneeM,hm)<.68||alongM(kneeM,hm)>1.02||
    along(ankle,h)<(continuation?.42:.72)||along(ankle,h)>1.6||alongM(ankleM,hm)<1.25||alongM(ankleM,hm)>1.75||
    along(heel,h)<(continuation?.45:.80)||alongM(heelM,hm)<1.32||Math.abs(ankle.y-h.y)>(continuation?.48:.38)*scale||Math.abs(ankleM.y-hm.y)>(continuation?.43:.35)*metricScale)return;
  const wrist=p(`${side}_wrist`),wrM=w(`${side}_wrist`),el=p(`${side}_elbow`),elM=w(`${side}_elbow`);
  const wristAlong=along(wrist,sh),metricWristAlong=alongM(wrM,sm),indexAlong=along(project(idx.raw),wrist);
  if(wristAlong<(continuation?.42:.75)||wristAlong>1.8||metricWristAlong<.34||metricWristAlong>.91||indexAlong<-.27||indexAlong>(continuation?.30:.20)||
    (wrist.y-sh.y)/scale<(continuation?.10:.25)||(wrist.y-sh.y)/scale>.64||(wrM.y-sm.y)/metricScale<(continuation?.07:.18)||(wrM.y-sm.y)/metricScale>.52||
    along(el,sh)<(continuation?.39:.66)||along(el,sh)>1.65||alongM(elM,sm)<(continuation?.20:.30)||alongM(elM,sm)>.67)return;
  return {source:t,wall:now,scale,metricScale,head,shoulder:sh,hip:h,ankle,metricAnkle:sub(ankleM,hm),metricKnee:sub(kneeM,hm),wristAlong,metricWristAlong,indexAlong,kneeAlong:along(knee,h),ankleAlong:along(ankle,h),metricKneeAlong:alongM(kneeM,hm),metricAnkleAlong:alongM(ankleM,hm)};
}
export class LowAngleProneArm{
  private h:Record<Side,Frame[]>={left:[],right:[]};
  private proof:Partial<Record<Side,Frame>>={};
  private last:Partial<Record<Side,Frame>>={};
  private current:Record<Side,boolean>={left:false,right:false};
  reset(){this.h={left:[],right:[]};this.proof={};this.last={};this.current={left:false,right:false};}
  update(sample:PoseSample|null,now:number){
    for(const side of SIDES){
      this.current[side]=false;
      const prev=this.last[side],anchor=this.proof[side];
      const strict=sample?observe(sample,side,now):undefined;
      const f=strict??(anchor&&sample?observe(sample,side,now,true):undefined);
      if(!f){this.h[side]=[];delete this.proof[side];delete this.last[side];continue;}
      const sg=prev?f.source-prev.source:Infinity,wg=prev?f.wall-prev.wall:Infinity;
      const valid=sg>=18&&sg<=75&&wg>=8&&wg<=110&&Math.abs(sg-wg)<=50;
      // A live rear-arm return can switch the recognizer's label to hook
      // or uppercut. Continue only the established low-angle prone proof,
      // with CURRENT observed torso/rear-leg/arm geometry and bounded
      // adjacent motion. Relaxed observations cannot seed strict proof.
      // A sudden projected foreshortening may move the near leg laterally
      // in model space even though its measured axial extension is stable.
      // Only an already proven prone track can use this extra allowance;
      // no absent joint or extrapolated observation qualifies.
      const foreshortened=!!prev&&f.kneeAlong<.44&&f.ankleAlong<.70&&
        Math.abs(f.metricKneeAlong-prev.metricKneeAlong)<=.14&&
        Math.abs(f.metricAnkleAlong-prev.metricAnkleAlong)<=.14;
      const continued=!!prev&&!!anchor&&valid&&f.source-anchor.source<=240&&f.wall-anchor.wall<=300&&
        Math.abs(f.metricScale-prev.metricScale)<=.17*prev.metricScale&&
        len(sub(f.head,prev.head))<=.30*prev.scale&&len(sub(f.shoulder,prev.shoulder))<=.22*prev.scale&&
        len(sub(f.hip,prev.hip))<=.30*prev.scale&&len(sub(f.metricKnee,prev.metricKnee))<=(foreshortened?.27:.24)*prev.metricScale&&
        len(sub(f.metricAnkle,prev.metricAnkle))<=(foreshortened?.47:.38)*prev.metricScale;
      if(!strict||!valid)this.h[side]=[];
      if(strict){this.h[side].push(strict);this.h[side]=this.h[side].filter(p=>f.source-p.source<=240).slice(-9);}
      this.last[side]=f;
      if(this.observed(side)){this.proof[side]=f;this.current[side]=true;}
      else if(continued)this.current[side]=true;
      else delete this.proof[side];
    }
  }
  blocks(side:Side){return this.current[side];}
  private observed(side:Side){
    const h=this.h[side],e=h[h.length-1];
    if(h.length<5||!e)return false;
    return h.slice(0,-4).some((p,i)=>{
      const dt=e.source-p.source,wall=e.wall-p.wall;
      if(dt<120||wall<80||Math.abs(dt-wall)>60)return false;
      const seq=h.slice(i);
      return seq.every(f=>Math.abs(f.scale-e.scale)<=.22*e.scale&&Math.abs(f.metricScale-e.metricScale)<=.15*e.metricScale&&
        seq.every(g=>len(sub(f.head,g.head))<=.25*e.scale&&len(sub(f.shoulder,g.shoulder))<=.16*e.scale&&
          len(sub(f.hip,g.hip))<=.24*e.scale&&len(sub(f.ankle,g.ankle))<=.49*e.scale&&
          len(sub(f.metricAnkle,g.metricAnkle))<=.36*e.metricScale&&len(sub(f.metricKnee,g.metricKnee))<=.22*e.metricScale));
    });
  }
}
