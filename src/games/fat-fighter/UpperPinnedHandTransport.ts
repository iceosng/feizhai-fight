import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {Vec3} from '../../core/types';
import {BODY_SIDES as SIDES,bodyPointVisible as visible} from './BodyLegs';
type Side=typeof SIDES[number];
type Point={x:number;y:number};
type Sample={at:number;sourceAt:number; wrist:Point;index:Point;shoulder:Point;elbow:Point;head:Point;angle:number;projected:number};
const delta=(a:Vec3,b:Vec3)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const angle=(a:Vec3,b:Vec3,c:Vec3)=>{
  const u=delta(a,b),v=delta(c,b),d=Math.hypot(u.x,u.y,u.z)*Math.hypot(v.x,v.y,v.z);
  return d>.0001?Math.acos(Math.max(-1,Math.min(1,(u.x*v.x+u.y*v.y+u.z*v.z)/d)))*180/Math.PI:NaN;
};
const range=(xs:number[])=>Math.max(...xs)-Math.min(...xs);
/** A palm with measured fingertip upright and fixed in the camera can
 * appear to extend when the shoulder and head travel away from it.
 * This proof is upper-only, single-hand, oblique and source-timed.
 * Low projected wrist travel by itself is never a punch veto. */
export function observedUpperPinnedHandTransport(frames:readonly Sample[]):boolean{
  if(frames.length<7||frames.length>14)return false;
  const a=frames[0],b=frames[frames.length-1],dt=b.sourceAt-a.sourceAt;
  if(!Number.isFinite(dt)||dt<195||dt>435||Math.abs(b.at-a.at-dt)>55||
    frames.some((f,i)=>!Number.isFinite(f.at)||!Number.isFinite(f.sourceAt)||
      ![f.wrist,f.index,f.shoulder,f.elbow,f.head].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))||
      !Number.isFinite(f.angle)||!Number.isFinite(f.projected)||
      f.wrist.y-f.index.y<.070||f.wrist.y-f.index.y>.15||Math.abs(f.wrist.x-f.index.x)>.045||
      i>0&&(f.sourceAt-frames[i-1].sourceAt<24||f.sourceAt-frames[i-1].sourceAt>55||
        f.at-frames[i-1].at<12||f.at-frames[i-1].at>80||
        Math.abs(f.at-frames[i-1].at-(f.sourceAt-frames[i-1].sourceAt))>35)))return false;
  if(range(frames.map(f=>f.wrist.x))>.027||range(frames.map(f=>f.wrist.y))>.025||
     range(frames.map(f=>f.index.x))>.018||range(frames.map(f=>f.index.y))>.052)return false;
  const dir=Math.sign(b.shoulder.x-a.shoulder.x);
  if(!dir||frames.some(f=>(f.shoulder.x-f.wrist.x)*dir<.17))return false;
  // Joint opening is genuinely measured, but the elbow/shoulder/head
  // rather than the supported palm supplies the projected travel.
  const sh=(b.shoulder.x-a.shoulder.x)*dir,head=(b.head.x-a.head.x)*dir,el=(b.elbow.x-a.elbow.x)*dir;
  return sh>=.080&&head>=.075&&el>=.045&&Math.abs(sh-head)<=.07&&
    b.angle-a.angle>=12&&b.projected-a.projected>=12&&b.angle>=110&&
    frames.filter((f,i)=>i>0&&(f.shoulder.x-frames[i-1].shoulder.x)*dir<-.018).length<=1&&
    frames.filter((f,i)=>i>0&&(f.head.x-frames[i-1].head.x)*dir<-.015).length<=1;
}
export class UpperPinnedHandTransport{
  private history:Record<Side,Sample[]>={left:[],right:[]};
  reset(){this.history={left:[],right:[]};}
  update(sample:PoseSample|null,now:number){
    for(const side of SIDES){
      const v=sample?this.observe(sample,side,now):undefined;
      if(!v){this.history[side]=[];continue;}
      const h=this.history[side],last=h[h.length-1];
      if(last&&(v.sourceAt-last.sourceAt<24||v.sourceAt-last.sourceAt>55||v.at-last.at<12||v.at-last.at>80)){
        this.history[side]=[v];continue;
      }
      this.history[side]=[...h,v].filter(x=>v.sourceAt-x.sourceAt<=435).slice(-14);
    }
  }
  blocks(side:Side):boolean{
    const h=this.history[side];
    for(let n=7;n<=h.length;n++)if(observedUpperPinnedHandTransport(h.slice(-n)))return true;
    return false;
  }
  private observe(sample:PoseSample,side:Side,now:number):Sample|undefined{
    const j=sample.joints,w=sample.worldJoints,aspect=sample.imageAspect,t=sample.observationTime,other=side==='left'?'right':'left';
    if(!w||!aspect||!Number.isFinite(aspect)||aspect<.4||aspect>3||sample.observationTimeInvalid||
      !Number.isFinite(t)||!Number.isFinite(now))return;
    const names=[`${side}_shoulder`,`${side}_elbow`,`${side}_wrist`,`${other}_shoulder`] as const;
    if(!names.every(n=>visible(j[n],.58)&&w[n].confidence>=.58&&Object.values(w[n].raw).every(Number.isFinite))||
      !visible(j.nose,.8)||!visible(j.left_ear,.75)||!visible(j.right_ear,.75))return;
    if(!['wrist','elbow'].every(k=>{
      const n=k==='wrist'?`${other}_wrist` as const:`${other}_elbow` as const;
      return Number.isFinite(j[n].confidence)&&Number.isFinite(w[n].confidence)&&j[n].confidence<=.32&&w[n].confidence<=.32;
    }))return;
    const index=sample.handIndex?.[side];
    if(!index||!visible(index,.50)||!Object.values(index.raw).every(Number.isFinite))return;
    const axis=delta(w.left_shoulder.raw,w.right_shoulder.raw),horizontal=Math.hypot(axis.x,axis.z);
    if(horizontal<.12||Math.abs(axis.x)/horizontal>.60)return;
    const toPoint=(p:Vec3):Point=>({x:p.x*aspect,y:p.y});
    const [a,b,c]=names.slice(0,3).map(n=>w[n].raw);
    const [p,q,r]=names.slice(0,3).map(n=>({...toPoint(j[n].raw),z:0}));
    return {at:now,sourceAt:t!,shoulder:toPoint(j[names[0]].raw),elbow:toPoint(j[names[1]].raw),wrist:toPoint(j[names[2]].raw),
      index:toPoint(index.raw),head:toPoint(j.nose.raw),angle:angle(a,b,c),projected:angle(p,q,r)};
  }
}
