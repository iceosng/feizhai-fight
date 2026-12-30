import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {JointName} from '../../core/types';
import {BODY_SIDES,bodyPointVisible} from './BodyLegs';

type Point={x:number;y:number;z:number};
type Evidence={at:number;sourceAt:number;head:Point;shoulders:[Point,Point];hips:[Point,Point];
  span:number;metricSpan:number;wristImageY:[number,number];wristWorldY:[number,number];wristWorldZ:[number,number];shoulderYaw:number;hipYaw:number};
const center=(ps:[Point,Point])=>({x:(ps[0].x+ps[1].x)/2,y:(ps[0].y+ps[1].y)/2});
const diff=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
export function upperLateralObservation(sample:PoseSample,now:number):Evidence|undefined{
  const j=sample.joints,w=sample.worldJoints,sourceAt=sample.observationTime;
  if(!w||sample.observationTimeInvalid||sourceAt===undefined||!Number.isFinite(sourceAt)||!Number.isFinite(now))return;
  const check=(n:JointName,min:number)=>bodyPointVisible(j[n],min)&&!!w[n]&&
    Number.isFinite(w[n].confidence)&&w[n].confidence>=min&&Object.values(w[n].raw).every(Number.isFinite);
  if(!check('nose',.85)||!BODY_SIDES.every(s=>check(`${s}_shoulder`,.85)&&check(`${s}_hip`,.85)&&
      check(`${s}_elbow`,.80)&&check(`${s}_wrist`,.84)))return;
  const get=(part:'shoulder'|'hip'|'wrist',map:typeof j)=>BODY_SIDES.map(s=>({...map[`${s}_${part}`].raw})) as [Point,Point];
  const shoulders=get('shoulder',j),hips=get('hip',j),sw=get('shoulder',w),hw=get('hip',w),wi=get('wrist',j),ww=get('wrist',w);
  const span=Math.hypot(shoulders[0].x-shoulders[1].x,shoulders[0].y-shoulders[1].y),metricSpan=diff(sw[0],sw[1]),hs=diff(hw[0],hw[1]);
  if(span<.18||span>.32||metricSpan<.24||metricSpan>.52||hs<.14)return;
  return {at:now,sourceAt,head:{...j.nose.raw},shoulders,hips,span,metricSpan,
    wristImageY:BODY_SIDES.map((_,i)=>(wi[i].y-shoulders[i].y)/span) as [number,number],
    wristWorldY:BODY_SIDES.map((_,i)=>(ww[i].y-sw[i].y)/metricSpan) as [number,number],
    wristWorldZ:BODY_SIDES.map((_,i)=>(ww[i].z-sw[i].z)/metricSpan) as [number,number],
    shoulderYaw:Math.abs(sw[0].z-sw[1].z)/metricSpan,hipYaw:Math.abs(hw[0].z-hw[1].z)/hs};
}
/** A bounded translation of the observed hips, shoulders and rising head
 * with both gloves lowering is not the narrow lateral head slip measured
 * by the lean detector. This optional proof needs actual hips (never the
 * virtual upper-body renderer's pelvis) and independently measured arms.
 * Protect real seated evasions and dips by declining on missing evidence. */
export function observedUpperRisingLowGloveTransport(frames:readonly Evidence[]){
  if(frames.length<7||frames.length>10)return false;
  const a=frames[0],b=frames[frames.length-1],elapsed=b.sourceAt-a.sourceAt,t=a.span;
  // A fresh genuine translation was delivered with exactly two missing
  // 30 Hz observations. Keep a stricter independent sparse proof: eight
  // actual frames spanning ~300ms, larger corroborated pelvis/shoulder and
  // head movement and stronger bilateral glove lowering. Do not fill gaps.
  const gaps=frames.slice(1).map((f,i)=>f.sourceAt-frames[i].sourceAt);
  const sparse=frames.length===8&&elapsed>=294&&elapsed<=308&&
    gaps.filter(x=>x>=62&&x<=72).length===2&&gaps.every(x=>x>=29&&x<=39||x>=62&&x<=72);
  if((!sparse&&(elapsed<230||elapsed>305))||Math.abs(b.at-a.at-elapsed)>42||
    frames.some((f,i)=>!Number.isFinite(f.at)||!Number.isFinite(f.sourceAt)||
      i>0&&(f.sourceAt-frames[i-1].sourceAt<29||f.sourceAt-frames[i-1].sourceAt>75||
      f.at-frames[i-1].at<12||f.at-frames[i-1].at>93||
      Math.abs(f.at-frames[i-1].at-(f.sourceAt-frames[i-1].sourceAt))>42))||
    frames.filter((f,i)=>i>0&&f.sourceAt-frames[i-1].sourceAt>40).length>(sparse?2:1))return false;
  if(frames.some(f=>f.shoulderYaw>.15||f.hipYaw>.20||Math.abs(f.span/t-1)>.09||
    Math.abs(f.metricSpan/a.metricSpan-1)>.10||
    f.wristImageY.some(y=>y<(sparse?.46:.48)||y>1.15)||f.wristWorldY.some(y=>y<(sparse?.60:.64)||y>1.36)))return false;
  const sa=center(a.shoulders),sb=center(b.shoulders),ha=center(a.hips),hb=center(b.hips);
  const dir=Math.sign(sb.x-sa.x),sd=(sb.x-sa.x)*dir,hd=(hb.x-ha.x)*dir,nd=(b.head.x-a.head.x)*dir;
  if(!dir||sd<(sparse?.44:.40)*t||hd<(sparse?.30:.235)*t||hd<.55*sd||hd>1.02*sd||nd<(sparse?.53:.48)*t||nd<1.10*sd||nd>1.65*sd||
    a.head.y-b.head.y<(sparse?.11:.10)*t||sa.y-sb.y<.02*t||ha.y-hb.y<.07*t)return false;
  for(let i=0;i<2;i++){
    if((b.shoulders[i].x-a.shoulders[i].x)*dir<.35*t||(b.hips[i].x-a.hips[i].x)*dir<.20*t||
      b.wristImageY[i]<(sparse?.84:.80)||b.wristWorldY[i]-a.wristWorldY[i]<(sparse?.27:.17)||
      b.wristWorldZ[i]-a.wristWorldZ[i]<-.025||
      frames.some(f=>f.wristWorldZ[i]<a.wristWorldZ[i]-.09))return false;
  }
  return frames.slice(1).every((f,i)=>{
    const old=frames[i],s=center(f.shoulders),p=center(f.hips),os=center(old.shoulders),op=center(old.hips);
    return (s.x-os.x)*dir>=-.017*t&&(p.x-op.x)*dir>=-.022*t&&(f.head.x-old.head.x)*dir>=-.025*t;
  });
}
export class UpperLateralTransport{
  private history:Evidence[]=[];
  reset(){this.history=[];}
  update(sample:PoseSample,now:number){
    const f=upperLateralObservation(sample,now);
    if(!f){this.reset();return false;}
    this.history=this.history.filter(x=>now-x.at<=340);
    this.history.push(f);
    return [7,8,9,10].some(n=>observedUpperRisingLowGloveTransport(this.history.slice(-n)));
  }
}
