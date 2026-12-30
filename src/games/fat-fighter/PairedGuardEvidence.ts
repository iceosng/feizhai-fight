import type {PoseSample} from '../../core/runtime/HumanRuntime';
import {bodyPointVisible} from './BodyLegs';

type Point = {x:number;y:number;z:number};
type PairedFrame = {
  at:number; wall:number;
  torso:number; width:number;
  screen:[Point,Point]; metric:[Point,Point];
};
const sides=['left','right'] as const;
const span=(values:number[])=>Math.max(...values)-Math.min(...values);
/**
 * A two-handed guard transfer is not a unilateral hook. In a single
 * camera, the wrists may overlap in projection while the estimator
 * arbitrarily redistributes depth between them. Require both measured
 * streams, a short contiguous source history and independent evidence
 * that the hands move together or stay paired. Never create an action.
 */
export class PairedGuardEvidence {
  private history:PairedFrame[]=[];
  reset(){this.history=[];}
  update(sample:PoseSample,now:number):boolean {
    const j=sample.joints,w=sample.worldJoints,at=sample.observationTime,aspect=sample.imageAspect;
    if(!w||sample.observationTimeInvalid||typeof at!=='number'||!Number.isFinite(at)||
      !Number.isFinite(now)||!aspect||aspect<=0||!Number.isFinite(aspect)||
      !sides.every(s=>(['shoulder','hip','elbow','wrist'] as const).every(part=>{
        const n=`${s}_${part}` as const;
        return bodyPointVisible(j[n],part==='elbow'?.60:.70)&&w[n]&&w[n].confidence>=.60&&
          Object.values(w[n].raw).every(Number.isFinite);
      }))){this.reset();return false;}
    const last=this.history[this.history.length-1];
    if(last&&(at-last.at<25||at-last.at>55||now-last.wall<10||now-last.wall>80||
        Math.abs((at-last.at)-(now-last.wall))>35))this.reset();
    const mid=(a:Point,b:Point)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2});
    const center=mid(j.left_shoulder.raw,j.right_shoulder.raw),world=mid(w.left_shoulder.raw,w.right_shoulder.raw);
    const torso=mid(j.left_hip.raw,j.right_hip.raw).y-center.y;
    const width=Math.hypot(w.left_shoulder.raw.x-w.right_shoulder.raw.x,w.left_shoulder.raw.y-w.right_shoulder.raw.y,w.left_shoulder.raw.z-w.right_shoulder.raw.z);
    if(torso<.10||width<.16||width>.65){this.reset();return false;}
    const normalized=(p:Point,c:Point,s:number,a=1)=>({x:(p.x-c.x)*a/s,y:(p.y-c.y)/s,z:(p.z-c.z)/s});
    const screen=sides.map(s=>normalized(j[`${s}_wrist`].raw,center,torso,aspect)) as [Point,Point];
    const metric=sides.map(s=>normalized(w[`${s}_wrist`].raw,world,width)) as [Point,Point];
    this.history.push({at,wall:now,torso,width,screen,metric});
    this.history=this.history.filter(f=>at-f.at<=220).slice(-6);
    return this.provesPair();
  }
  private provesPair():boolean{
    const h=this.history.slice(-5);
    if(h.length!==5)return false;
    const p=h[0],e=h[4],direction=Math.sign(e.screen[0].x);
    if(!direction||e.at-p.at<120||e.at-p.at>155||Math.abs(e.wall-p.wall-e.at+p.at)>45||
      Math.max(...h.map(f=>f.torso))>1.12*Math.min(...h.map(f=>f.torso))||
      Math.max(...h.map(f=>f.width))>1.17*Math.min(...h.map(f=>f.width)))return false;
    // Both hands are below the shoulders, on the same side, close in
    // projection and also aligned in metric horizontal/height. Depth
    // can differ modestly but is never the only proof.
    if(!h.every(f=>f.screen.every(v=>v.x*direction>.10&&v.y>.28&&v.y<.70)&&
      f.metric.every(v=>v.x*direction>.08&&v.y>.34&&v.y<.84)&&
      Math.hypot(f.screen[0].x-f.screen[1].x,f.screen[0].y-f.screen[1].y)<.145&&
      Math.abs(f.metric[0].x-f.metric[1].x)<.22&&Math.abs(f.metric[0].y-f.metric[1].y)<.21&&
      Math.hypot(f.metric[0].x-f.metric[1].x,f.metric[0].y-f.metric[1].y,f.metric[0].z-f.metric[1].z)<.59))return false;
    if(!e.screen.every(v=>v.x*direction>.52)||!e.metric.every(v=>v.x*direction>.72))return false;
    const projected=e.screen.map((v,i)=>(v.x-p.screen[i].x)*direction);
    const metric=e.metric.map((v,i)=>(v.x-p.metric[i].x)*direction);
    // Co-moving paired transfer, with both wrists traversing the same
    // direction in the actual planar and world measurements.
    if(projected.every(x=>x>.39)&&metric.every(x=>x>.48)&&
      Math.abs(projected[0]-projected[1])<.14&&Math.abs(metric[0]-metric[1])<.21)return true;
    // For a held paired guard, the screen-horizontal and metric-
    // horizontal positions remain essentially fixed throughout. A
    // depth-only correction of one overlapped wrist is not a hook.
    if(sides.every((_,i)=>p.screen[i].y-e.screen[i].y>.10&&p.metric[i].y-e.metric[i].y>.08&&span(h.map(f=>f.screen[i].x))<.21&&span(h.map(f=>f.metric[i].x))<.18)&&
      Math.abs(e.metric[0].z-e.metric[1].z)<.14&&Math.abs(p.metric[0].z-p.metric[1].z)-Math.abs(e.metric[0].z-e.metric[1].z)>.25&&
      Math.abs((p.screen[0].y-e.screen[0].y)-(p.screen[1].y-e.screen[1].y))<.12)return true;
    return sides.every((_,i)=>span(h.map(f=>f.screen[i].x))<.17&&span(h.map(f=>f.metric[i].x))<.13)&&
      Math.abs(e.metric[0].z-e.metric[1].z)<.20&&
      Math.abs(p.metric[0].z-p.metric[1].z)-Math.abs(e.metric[0].z-e.metric[1].z)>.23;
  }
}
