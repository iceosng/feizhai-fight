import type { PoseSample } from '../../core/runtime/HumanRuntime';
import { bodyPointVisible } from './BodyLegs';
import { dot, len, sub } from '../../core/math';

type Side = 'left'|'right';
type Arm = {front:number;vertical:number;imageX:number;imageY:number;bend:number};
type Observation = {source:number;wall:number;shoulder:number;nose:number;span:number;imageSpan:number;arms:Record<Side,Arm>};
const sides=['left','right'] as const;

/** Upper-only, paired rearward swing proof. A bow or deep seated lean can
 * make monocular depth look like an uppercut while both measured straight
 * arms actually sweep behind the shoulder plane. No pelvis or leg inputs.
 * The evidence is a final uppercut veto only, never an attack or cooldown. */
export class UpperRearwardArmEvidence {
  private history:Observation[]=[];
  reset(){this.history=[];}
  update(sample:PoseSample,now:number):boolean {
    const j=sample.joints,w=sample.worldJoints,source=sample.observationTime,aspect=sample.imageAspect;
    if(!w||sample.observationTimeInvalid||typeof source!=='number'||!Number.isFinite(source)||!Number.isFinite(now)||
      !aspect||!Number.isFinite(aspect)||!bodyPointVisible(j.nose,.80)||!w.nose||w.nose.confidence<.80||
      !sides.every(side=>(['shoulder','elbow','wrist'] as const).every(part=>{
        const key=`${side}_${part}` as const;
        return bodyPointVisible(j[key],part==='shoulder'?.80:.52)&&w[key]&&w[key].confidence>=(part==='shoulder'?.80:.52)&&
          Object.values(w[key].raw).every(Number.isFinite);
      }))){this.reset();return false;}
    const prev=this.history[this.history.length-1];
    if(prev&&(source-prev.source<25||source-prev.source>55||now-prev.wall<10||now-prev.wall>80||
      Math.abs(source-prev.source-now+prev.wall)>35))this.reset();
    const l=w.left_shoulder.raw,r=w.right_shoulder.raw,lateral=sub(l,r),span=len(lateral);
    const plane={x:lateral.z,y:0,z:-lateral.x},planeLen=len(plane);
    const face=sub(w.nose.raw,{x:(l.x+r.x)*.5,y:(l.y+r.y)*.5,z:(l.z+r.z)*.5});
    const faceFront=dot(face,plane)/(planeLen*span);
    const il=j.left_shoulder.raw,ir=j.right_shoulder.raw;
    const imageSpan=Math.hypot((il.x-ir.x)*aspect,il.y-ir.y);
    if(!(span>=.17&&span<=.68&&planeLen/span>.8&&Math.abs(faceFront)>.35&&imageSpan>.07)){
      this.reset();return false;
    }
    const arm=(side:Side):Arm=>{
      const sh=w[`${side}_shoulder`].raw,el=w[`${side}_elbow`].raw,wr=w[`${side}_wrist`].raw;
      const rel=sub(wr,sh),u=sub(sh,el),v=sub(wr,el);
      const image=sub(j[`${side}_wrist`].raw,j[`${side}_shoulder`].raw);
      return {front:dot(rel,plane)*Math.sign(faceFront)/(planeLen*span),vertical:rel.y/span,
        imageX:image.x*aspect,imageY:image.y,
        bend:Math.acos(Math.max(-1,Math.min(1,dot(u,v)/(len(u)*len(v)))))*180/Math.PI};
    };
    const arms={left:arm('left'),right:arm('right')};
    if(!sides.every(side=>Object.values(arms[side]).every(Number.isFinite))){this.reset();return false;}
    const end={source,wall:now,shoulder:(il.y+ir.y)*.5,nose:j.nose.raw.y,span,imageSpan,arms};
    this.history.push(end);this.history=this.history.filter(f=>source-f.source<=190).slice(-6);
    if(this.history.length!==6)return false;
    const start=this.history[0],dt=source-start.source;
    if(dt<155||dt>180||Math.abs(now-start.wall-dt)>45||
      Math.max(...this.history.map(f=>f.span))>1.25*Math.min(...this.history.map(f=>f.span)))return false;
    // Both independent raw views show rearward, straight-arm travel; head
    // drops faster than shoulder as it folds, contrasting a genuine rising
    // forward uppercut. Require strong agreement rather than a depth sign alone.
    return end.shoulder-start.shoulder>.24*start.imageSpan&&
      end.nose-start.nose>.40*start.imageSpan&&
      (end.nose-start.nose)-(end.shoulder-start.shoulder)>.14*start.imageSpan&&
      arms.left.imageX*arms.right.imageX>0&&
      sides.every(side=>arms[side].front<-.90&&arms[side].bend>=150&&
        start.arms[side].front-arms[side].front>.55&&
        start.arms[side].vertical-arms[side].vertical>.45&&
        start.arms[side].imageY-arms[side].imageY>.20*start.imageSpan);
  }
}
