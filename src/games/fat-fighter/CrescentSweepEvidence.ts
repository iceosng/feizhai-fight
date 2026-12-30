import type {PoseSample} from '../../core/runtime/HumanRuntime';
import {bodyPointVisible} from './BodyLegs';

const sides=['left','right'] as const;
type Side=typeof sides[number];
type Point={x:number;y:number;z:number};
type Leg={bend:number;projected:number;knee:number;ankle:number;screenKnee:number;screenAnkle:number;lateral:number;toe:Point;heel:Point};
type Frame={at:number;wall:number;torso:number;width:number;hipY:number;legs:Record<Side,Leg>};
const spread=(xs:number[])=>Math.max(...xs)-Math.min(...xs);
function angle(a:Point,b:Point,c:Point){
 const u={x:a.x-b.x,y:a.y-b.y,z:a.z-b.z},v={x:c.x-b.x,y:c.y-b.y,z:c.z-b.z};
 const den=Math.hypot(u.x,u.y,u.z)*Math.hypot(v.x,v.y,v.z);
 return den<.0001?NaN:Math.acos(Math.max(-1,Math.min(1,(u.x*v.x+u.y*v.y+u.z*v.z)/den)))*180/Math.PI;
}
/** A high, extended arc does not always have a compact knee chamber.
 * Observe its full low-to-high transport instead: both raw/projected
 * and measured 3D leg geometry, a truly planted toe, a near-floor heel
 * on the other shoe, and two distinct high extension measurements. */
export class CrescentSweepEvidence{
 private history:Frame[]=[];
 reset(){this.history=[];}
 update(sample:PoseSample,now:number):Side|undefined{
  const j=sample.joints,w=sample.worldJoints,at=sample.observationTime,aspect=sample.imageAspect;
  if(!w||sample.observationTimeInvalid||typeof at!=='number'||!Number.isFinite(at)||!Number.isFinite(now)||!aspect||aspect<=0||!Number.isFinite(aspect)||
   !sides.every(s=>(['shoulder','hip','knee','ankle','heel','foot'] as const).every(part=>{
    const n=`${s}_${part}` as const;
    return bodyPointVisible(j[n],.75)&&w[n]&&w[n].confidence>=.60&&Object.values(w[n].raw).every(Number.isFinite);
   }))){this.reset();return;}
  const last=this.history[this.history.length-1];
  if(last&&(at-last.at<25||at-last.at>110||now-last.wall<10||now-last.wall>145||
   Math.abs(at-last.at-(now-last.wall))>40))this.reset();
  const hipY=(j.left_hip.raw.y+j.right_hip.raw.y)*.5,torso=hipY-(j.left_shoulder.raw.y+j.right_shoulder.raw.y)*.5;
  const width=Math.hypot(w.left_shoulder.raw.x-w.right_shoulder.raw.x,w.left_shoulder.raw.y-w.right_shoulder.raw.y,w.left_shoulder.raw.z-w.right_shoulder.raw.z);
  if(torso<.12||torso>.32||width<.16||width>.65){this.reset();return;}
  const leg=(s:Side):Leg=>{
   const h=w[`${s}_hip`].raw,k=w[`${s}_knee`].raw,a=w[`${s}_ankle`].raw;
   const p=(t:'hip'|'knee'|'ankle')=>({x:j[`${s}_${t}`].raw.x*aspect,y:j[`${s}_${t}`].raw.y,z:0});
   const a2=j[`${s}_ankle`].raw,k2=j[`${s}_knee`].raw;
   return {bend:angle(h,k,a),projected:angle(p('hip'),p('knee'),p('ankle')),knee:(k.y-h.y)/width,ankle:(a.y-h.y)/width,
    screenKnee:(k2.y-hipY)/torso,screenAnkle:(a2.y-hipY)/torso,lateral:(a2.x-j[`${s}_hip`].raw.x)*aspect/torso,
    toe:j[`${s}_foot`].raw,heel:j[`${s}_heel`].raw};
  };
  const legs={left:leg('left'),right:leg('right')};
  if(!sides.every(s=>Number.isFinite(legs[s].bend)&&Number.isFinite(legs[s].projected))){this.reset();return;}
  this.history.push({at,wall:now,torso,width,hipY,legs});this.history=this.history.filter(f=>at-f.at<=420).slice(-12);
  const proved=sides.filter(s=>this.proves(s,false)||this.proves(s,true)||this.provesStages(s));return proved.length===1?proved[0]:undefined;
 }
 private proves(side:Side,sparse:boolean):boolean{
  const h=this.history.slice(sparse?-6:-8);if(h.length!==(sparse?6:8))return false;
  const gaps=h.slice(1).map((v,i)=>v.at-h[i].at);
  // The sparse route contains six actual observations, with one
  // measured two-period gap and one measured three-period gap. The
  // latter is bracketed by two rising and three high actual samples.
  // No other source cadence or fabricated intermediate frame qualifies.
  if(sparse?!(gaps[0]>=60&&gaps[0]<=75&&gaps[1]>=25&&gaps[1]<=45&&gaps[2]>=90&&gaps[2]<=110&&gaps.slice(3).every(g=>g>=25&&g<=45)):
    gaps.some(g=>g<25||g>55))return false;
  const p=h[0],e=h[h.length-1],b=h[h.length-2],o=side==='left'?'right':'left',s=p.torso;
  if(e.at-p.at<(sparse?250:220)||e.at-p.at>(sparse?285:250)||Math.abs(e.wall-p.wall-e.at+p.at)>45||
   Math.max(...h.map(f=>f.torso))>1.18*Math.min(...h.map(f=>f.torso))||
   Math.max(...h.map(f=>f.width))>1.25*Math.min(...h.map(f=>f.width))||
   Math.abs(e.hipY-p.hipY)>.15*s)return false;
  const support=h.map(f=>f.legs[o]);
  if(spread(support.map(v=>v.toe.x))>.07*s||spread(support.map(v=>v.toe.y))>.06*s||
   spread(support.map(v=>v.heel.x))>.09*s||spread(support.map(v=>v.heel.y))>.13*s||
   support.some(v=>v.screenAnkle<1.12||v.screenKnee<.50||v.ankle<1.42||v.knee<.68||v.bend<115)||
   support[support.length-1].bend<(sparse?138:142)||support[support.length-2].bend<(sparse?138:142))return false;
  const start=p.legs[side],end=e.legs[side],peak=b.legs[side],dir=Math.sign(end.lateral);
  const high=(v:Leg)=>v.bend>=125&&v.projected>=110&&v.knee<-.15&&v.ankle<.23&&
   v.screenKnee<-.23&&v.screenAnkle<.08&&v.lateral*dir>.78;
  if(sparse&&!(h[1].legs[side].screenAnkle<start.screenAnkle+.08&&h[2].legs[side].screenKnee<.20&&h[2].legs[side].screenAnkle<.75&&
     h[3].legs[side].screenKnee<-.15&&h[3].legs[side].screenAnkle<.10&&h[3].legs[side].bend>=130&&end.bend>=140&&end.projected>=130))return false;
  return start.bend>=140&&start.projected>=135&&start.screenKnee>.35&&start.screenAnkle>.80&&
   start.ankle>1.20&&Math.abs(start.lateral)<.32&&high(peak)&&high(end)&&end.bend>=130&&end.projected>=117&&
   end.screenAnkle<-.17&&end.ankle<.05&&start.ankle-end.ankle>1.30&&
   (end.lateral-start.lateral)*dir>.65&&start.toe.y-end.toe.y>1.15*s&&start.heel.y-end.heel.y>1.05*s;
 }
 /** Source-time phases rather than an assumed frame count: a measured
  * low start, two real raised-leg observations, stable opposite shoe,
  * and at 10Hz a separate observed return. Existing 30Hz and exact
  * double-gap proofs remain unchanged. No reconstructed observations. */
 private provesStages(side:Side):boolean{
  const h0=this.history,o=side==='left'?'right':'left';
  for(let i=0;i<h0.length-3;i++){
   const h=h0.slice(i),p=h[0],e=h[h.length-1],s=p.torso,duration=e.at-p.at;
   const gaps=h.slice(1).map((f,k)=>f.at-h[k].at);
   const fifteen=gaps.length>=4&&gaps.length<=5&&gaps.every(g=>g>=60&&g<=75);
   const ten=gaps.length===3&&gaps.every(g=>g>=90&&g<=110);
   const oneGap=gaps.length>=5&&gaps.length<=7&&gaps.filter(g=>g>=60&&g<=75).length===1&&
    gaps.every(g=>g>=25&&g<=45||g>=60&&g<=75);
   if(!(fifteen||ten||oneGap)||duration<(ten?285:oneGap?220:250)||duration>(ten?315:oneGap?300:345)||
    Math.abs(e.wall-p.wall-duration)>45||Math.max(...h.map(f=>f.torso))>1.19*Math.min(...h.map(f=>f.torso))||
    Math.max(...h.map(f=>f.width))>1.28*Math.min(...h.map(f=>f.width))||Math.abs(e.hipY-p.hipY)>.20*s)continue;
   const support=h.map(f=>f.legs[o]);
   // Allow a bounded pivot only with both actual shoe landmarks and
   // consistent below-hip support geometry. A translating stance or
   // rising support shoe is not a planted sweep.
   if(spread(support.map(v=>v.toe.x))>(ten?.25:.10)*s||spread(support.map(v=>v.toe.y))>.065*s||
    spread(support.map(v=>v.heel.x))>(ten?.25:.12)*s||spread(support.map(v=>v.heel.y))>(ten?.20:.15)*s||
    support.some((v,k)=>v.screenAnkle<1.12||v.screenKnee<.50||v.ankle<1.40||v.knee<.67||v.bend<114||
      k>0&&(Math.abs(v.toe.x-support[k-1].toe.x)>.145*s||Math.abs(v.heel.x-support[k-1].heel.x)>.145*s)))continue;
   const a=p.legs[side],b=h[ten?h.length-3:h.length-2].legs[side],c=h[ten?h.length-2:h.length-1].legs[side],z=e.legs[side],dir=Math.sign(c.lateral);
   const high=(v:Leg)=>v.bend>=125&&v.projected>=110&&v.knee<-.12&&v.ankle<.35&&
    v.screenKnee<-.23&&v.screenAnkle<.08&&v.lateral*dir>.72;
   const apex=(v:Leg)=>high(v)&&v.bend>=130&&v.projected>=117&&v.screenAnkle<-.17&&v.ankle<.15;
   if(!dir||a.bend<125||a.projected<115||a.screenKnee<.23||a.screenAnkle<.78||
    a.ankle<1.15||Math.abs(a.lateral)>.55||!high(b)||!high(c)||!(apex(b)||apex(c)))continue;
   const peak=apex(b)?b:c;
   if(a.ankle-peak.ankle<1.10||a.toe.y-peak.toe.y<1.05*s||a.heel.y-peak.heel.y<.95*s||
    (c.lateral-a.lateral)*dir<.52||support[h.length-1].bend<138)continue;
   if(ten&&(!(z.bend<120&&z.screenAnkle>c.screenAnkle+.22&&z.ankle>c.ankle+.25&&
      c.lateral*dir-z.lateral*dir>.15)||support[h.length-2].bend<138))continue;
   return true;
  }
  return false;
 }

}
