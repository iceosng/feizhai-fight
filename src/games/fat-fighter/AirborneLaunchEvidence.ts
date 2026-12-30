import type {PoseSample} from '../../core/runtime/HumanRuntime';
import {bodyPointVisible} from './BodyLegs';

type Point={x:number;y:number;z:number};
type Shoe={ankle:Point;heel:Point;toe:Point;bend:number};
type Frame={at:number;wall:number;hip:Point;shoulder:Point;torso:number;feet:[Shoe,Shoe]};
const sides=['left','right'] as const;
const midpoint=(a:Point,b:Point)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2});
const span=(values:number[])=>Math.max(...values)-Math.min(...values);
function bend(h:Point,k:Point,a:Point){
  const u={x:h.x-k.x,y:h.y-k.y,z:h.z-k.z},v={x:a.x-k.x,y:a.y-k.y,z:a.z-k.z};
  const den=Math.hypot(u.x,u.y,u.z)*Math.hypot(v.x,v.y,v.z);
  return den<.0001?NaN:Math.acos(Math.max(-1,Math.min(1,(u.x*v.x+u.y*v.y+u.z*v.z)/den)))*180/Math.PI;
}
/** A physically observed one-foot launch followed by clearance of BOTH
 * shoes. The ordinary symmetric-jump detector deliberately ignores
 * staggered takeoffs; this independent route requires a stationary
 * support shoe BEFORE takeoff and two distinct airborne measurements.
 * It cannot use inferred feet or replace the front-facing tracking gate. */
export class AirborneLaunchEvidence{
  private history:Frame[]=[];
  reset(){this.history=[];}
  update(sample:PoseSample,now:number):boolean{
    const j=sample.joints,w=sample.worldJoints,at=sample.observationTime;
    if(!w||sample.observationTimeInvalid||typeof at!=='number'||!Number.isFinite(at)||!Number.isFinite(now)||
      !sides.every(s=>(['hip','shoulder','knee','ankle','heel','foot'] as const).every(part=>{
        const n=`${s}_${part}` as const;
        return bodyPointVisible(j[n],.73)&&w[n]&&w[n].confidence>=.55&&Object.values(w[n].raw).every(Number.isFinite);
      }))){this.reset();return false;}
    const last=this.history[this.history.length-1];
    if(last&&(at-last.at<25||at-last.at>110||now-last.wall<10||now-last.wall>145||
      Math.abs(at-last.at-(now-last.wall))>40))this.reset();
    const hip=midpoint(j.left_hip.raw,j.right_hip.raw),shoulder=midpoint(j.left_shoulder.raw,j.right_shoulder.raw);
    const torso=hip.y-shoulder.y;
    if(torso<.12||torso>.32){this.reset();return false;}
    const feet=sides.map(s=>({ankle:j[`${s}_ankle`].raw,heel:j[`${s}_heel`].raw,toe:j[`${s}_foot`].raw,
      bend:bend(w[`${s}_hip`].raw,w[`${s}_knee`].raw,w[`${s}_ankle`].raw)})) as [Shoe,Shoe];
    if(!feet.every(f=>Number.isFinite(f.bend))){this.reset();return false;}
    this.history.push({at,wall:now,hip,shoulder,torso,feet});
    this.history=this.history.filter(f=>at-f.at<=525).slice(-16);
    return this.provesLaunch()||this.provesStagedLaunch();
  }
  private provesLaunch():boolean{
    const h=this.history.slice(-9);if(h.length!==9||h.slice(1).some((f,i)=>f.at-h[i].at>55||f.wall-h[i].wall>80||Math.abs(f.at-h[i].at-f.wall+h[i].wall)>35))return false;
    const p=h[0],end=h[8],prev=h[7],scale=p.torso;
    if(end.at-p.at<250||end.at-p.at>290||Math.abs(end.wall-p.wall-end.at+p.at)>45||
      Math.max(...h.map(f=>f.torso))>1.23*Math.min(...h.map(f=>f.torso)))return false;
    for(const side of [0,1] as const){
      const o=1-side,a=p.feet[side],b=p.feet[o];
      // The first three measurements contain a planted, long support
      // leg. The other shoe starts at approximately the same floor and
      // visibly leaves first. No assumption about a hidden ground plane.
      if(a.bend<110||Math.abs(a.toe.y-b.toe.y)>.22*scale||
        !(a.toe.y-p.hip.y>.95*scale&&b.toe.y-p.hip.y>.95*scale))continue;
      const support=h.slice(0,4).map(f=>f.feet[side]);
      if(span(support.map(f=>f.toe.y))>.06*scale||span(support.map(f=>f.heel.y))>.065*scale||
        span(support.map(f=>f.toe.x))>.065*scale||span(support.map(f=>f.heel.x))>.065*scale||
        span(support.map(f=>f.ankle.y))>.07*scale)continue;
      if(b.toe.y-h[3].feet[o].toe.y<.90*scale||b.heel.y-h[3].feet[o].heel.y<.75*scale||
        h[3].feet[side].bend<125)continue;
      // Both actual toe and heel points subsequently clear their own
      // starting image location, hips AND shoulders rise, and the
      // support leg folds instead of a rigid whole-frame camera pan.
      const airborne=(f:Frame)=>p.hip.y-f.hip.y>.65*scale&&p.shoulder.y-f.shoulder.y>.73*scale&&
        f.feet.every((v,i)=>p.feet[i].toe.y-v.toe.y>.59*scale&&
          p.feet[i].heel.y-v.heel.y>.62*scale&&p.feet[i].ankle.y-v.ankle.y>.52*scale);
      if(!airborne(prev)||!airborne(end)||end.feet[side].bend>103||end.feet[side].bend>a.bend-15||end.feet[o].bend>108||
        h[3].feet[side].bend-end.feet[side].bend<32||
        prev.feet[side].toe.y-end.feet[side].toe.y<.15*scale||
        prev.feet[side].heel.y-end.feet[side].heel.y<.15*scale)continue;
      return true;
    }
    return false;
  }
  /** Stage-based confirmation when a camera delivers fewer real samples.
   * Require an observed planted phase, the opposite shoe taking off
   * first, and TWO later visible bilateral clearance observations.
   * The jump has no left/right identity; after takeoff compare both
   * shoes against the prelaunch floor band, not unstable side labels.
   * This never carries a sample through a tracking reset. */
  private provesStagedLaunch():boolean{
    const end=this.history[this.history.length-1];
    for(let i=0;i<this.history.length-4;i++){
      const h=this.history.slice(i),p=h[0],prev=h[h.length-2],scale=p.torso;
      const gaps=h.slice(1).map((f,k)=>f.at-h[k].at);
      const slow15=gaps.length>=5&&gaps.length<=7&&gaps.every(g=>g>=60&&g<=75);
      const slow10=gaps.length>=4&&gaps.length<=5&&gaps.every(g=>g>=90&&g<=110);
      const late30=gaps.length===9&&gaps.every(g=>g>=25&&g<=45);
      if(!(slow15||slow10||late30))continue;
      const duration=end.at-p.at;
      if(duration<(slow15?350:slow10?390:290)||duration>(slow15?480:slow10?520:315)||
        Math.abs(end.wall-p.wall-duration)>45||
        Math.max(...h.map(f=>f.torso))>1.24*Math.min(...h.map(f=>f.torso)))continue;
      for(const side of [0,1] as const){
        const o=1-side,a=p.feet[side],b=p.feet[o];
        if(a.bend<105||Math.abs(a.toe.y-b.toe.y)>.24*scale||
          Math.min(a.toe.y,b.toe.y)-p.hip.y<.95*scale)continue;
        // Independently observed support/toe location through the first
        // visible opposing lift. Heel may begin a limited pivot, but the
        // toe and ankle must still describe a planted support location.
        const lift=h.findIndex((f,k)=>k>=2&&k<h.length-2&&
          b.toe.y-f.feet[o].toe.y>.85*scale&&b.heel.y-f.feet[o].heel.y>.65*scale&&f.feet[side].bend>=125);
        if(lift<2||h[lift].at-p.at>230)continue;
        const planted=h.slice(0,lift+1).map(f=>f.feet[side]);
        if(span(planted.map(v=>v.toe.y))>.07*scale||span(planted.map(v=>v.toe.x))>.08*scale||
          span(planted.map(v=>v.heel.y))>(slow10?.12:.085)*scale||span(planted.map(v=>v.heel.x))>.085*scale||
          span(planted.map(v=>v.ankle.y))>.085*scale)continue;
        const toeFloor=Math.min(a.toe.y,b.toe.y),heelFloor=Math.min(a.heel.y,b.heel.y),
          ankleFloor=Math.min(a.ankle.y,b.ankle.y);
        const clear=(f:Frame)=>p.hip.y-f.hip.y>.68*scale&&p.shoulder.y-f.shoulder.y>.72*scale&&
          f.feet.every(v=>toeFloor-v.toe.y>.53*scale&&heelFloor-v.heel.y>.53*scale&&
            ankleFloor-v.ankle.y>.50*scale&&v.bend<110);
        if(!clear(prev)||!clear(end)||end.feet.some(v=>v.bend>103)||
          h[lift].feet[side].bend-Math.max(...end.feet.map(v=>v.bend))<31)continue;
        // Both feet remain in the air in the second actual observation.
        // A camera pan alone cannot also fold both measured knees.
        if(Math.max(...end.feet.map(v=>v.toe.y))-Math.max(...prev.feet.map(v=>v.toe.y))>.25*scale)continue;
        return true;
      }
    }
    return false;
  }

}
