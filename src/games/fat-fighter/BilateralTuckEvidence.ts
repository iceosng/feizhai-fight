import type {PoseSample} from '../../core/runtime/HumanRuntime';
import {bodyPointVisible} from './BodyLegs';
type Point={x:number;y:number;z:number};
type Foot={ankle:Point;heel:Point;toe:Point;bend:number};
type F={at:number;wall:number;hip:Point;shoulder:Point;torso:number;width:number;feet:[Foot,Foot]};
const sides=['left','right'] as const;
const mid=(a:Point,b:Point)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2});
const span=(a:number[])=>Math.max(...a)-Math.min(...a);
const bend=(a:Point,b:Point,c:Point)=>{
 const u={x:a.x-b.x,y:a.y-b.y,z:a.z-b.z},v={x:c.x-b.x,y:c.y-b.y,z:c.z-b.z};
 const den=Math.hypot(u.x,u.y,u.z)*Math.hypot(v.x,v.y,v.z);
 return den<.0001?NaN:Math.acos(Math.max(-1,Math.min(1,(u.x*v.x+u.y*v.y+u.z*v.z)/den)))*180/Math.PI;
};
/** A bilateral tuck can fold both knees before ordinary jump logic
 * sees its symmetric extension. Require actual planted shoes, both
 * knees lengthening before takeoff, then both real shoes clearing
 * the original floor band and both knees folding in the air.
 * Torso projection may shorten on tucking, but world shoulder span
 * stays stable. No invented joints, no inference across loss. */
export class BilateralTuckEvidence{
 private history:F[]=[];
 reset(){this.history=[];}
 update(sample:PoseSample,now:number):boolean{
  const j=sample.joints,w=sample.worldJoints,at=sample.observationTime;
  if(!w||sample.observationTimeInvalid||typeof at!=='number'||!Number.isFinite(at)||!Number.isFinite(now)||
   !sides.every(s=>(['hip','shoulder','knee','ankle','heel','foot'] as const).every(p=>{
    const n=`${s}_${p}` as const;
    return bodyPointVisible(j[n],.75)&&w[n]&&w[n].confidence>=.60&&Object.values(w[n].raw).every(Number.isFinite);
   }))){this.reset();return false;}
  const last=this.history[this.history.length-1];
  if(last&&(at-last.at<25||at-last.at>55||now-last.wall<10||now-last.wall>80||Math.abs(at-last.at-(now-last.wall))>35))this.reset();
  const hip=mid(j.left_hip.raw,j.right_hip.raw),shoulder=mid(j.left_shoulder.raw,j.right_shoulder.raw),torso=hip.y-shoulder.y;
  const width=Math.hypot(w.left_shoulder.raw.x-w.right_shoulder.raw.x,w.left_shoulder.raw.y-w.right_shoulder.raw.y,w.left_shoulder.raw.z-w.right_shoulder.raw.z);
  if(torso<.085||torso>.35||width<.16||width>.65){this.reset();return false;}
  const feet=sides.map(s=>({ankle:j[`${s}_ankle`].raw,heel:j[`${s}_heel`].raw,toe:j[`${s}_foot`].raw,
   bend:bend(w[`${s}_hip`].raw,w[`${s}_knee`].raw,w[`${s}_ankle`].raw)})) as [Foot,Foot];
  if(!feet.every(f=>Number.isFinite(f.bend))){this.reset();return false;}
  this.history.push({at,wall:now,hip,shoulder,torso,width,feet});this.history=this.history.filter(f=>at-f.at<=360).slice(-11);
  return this.proves();
 }
 private proves():boolean{
  const h0=this.history;
  for(let i=0;i<h0.length-7;i++){
   const h=h0.slice(i),p=h[0],e=h[h.length-1],prev=h[h.length-2],s=p.torso;
   const dur=e.at-p.at;
   if(h.length<9||h.length>11||dur<260||dur>340||Math.abs(e.wall-p.wall-dur)>45||s<.13||
      Math.max(...h.map(f=>f.width))>1.22*Math.min(...h.map(f=>f.width)))continue;
   // In the first three genuine observations both shoe locations
   // are almost stationary and both support legs visibly lengthen.
   const planted=h.slice(0,3);
   if(Math.abs(p.feet[0].toe.y-p.feet[1].toe.y)>.26*s||
      p.feet.some(v=>v.toe.y-p.hip.y<.95*s||v.bend<125)||
      ![0,1].every(k=>span(planted.map(f=>f.feet[k].toe.y))<.055*s&&
       span(planted.map(f=>f.feet[k].toe.x))<.075*s&&span(planted.map(f=>f.feet[k].heel.y))<.07*s&&
       span(planted.map(f=>f.feet[k].heel.x))<.075*s&&span(planted.map(f=>f.feet[k].ankle.y))<.065*s))continue;
   // The measured takeoff extends both legs, before both knees fold.
   const extension=h.slice(2,-3).find(f=>f.feet.every((v,k)=>v.bend>=145&&v.bend-p.feet[k].bend>=4)&&
      p.hip.y-f.hip.y>.22*s&&p.shoulder.y-f.shoulder.y>.25*s);
   if(!extension)continue;
   const clear=(f:F)=>p.hip.y-f.hip.y>.72*s&&p.shoulder.y-f.shoulder.y>.58*s&&
     f.feet.every((v,k)=>p.feet[k].toe.y-v.toe.y>.75*s&&p.feet[k].heel.y-v.heel.y>.75*s&&p.feet[k].ankle.y-v.ankle.y>.68*s);
   if(!clear(prev)||!clear(e)||!e.feet.every((v,k)=>v.bend<=108&&extension.feet[k].bend-v.bend>=36)||
      !e.feet.every((v,k)=>prev.feet[k].toe.y-v.toe.y>.11*s&&prev.feet[k].heel.y-v.heel.y>.11*s))continue;
   return true;
  }
  return false;
 }
}
