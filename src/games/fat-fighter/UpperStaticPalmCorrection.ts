import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {Vec3} from '../../core/types';
import {BODY_SIDES as SIDES,bodyPointVisible as visible} from './BodyLegs';
type Side=typeof SIDES[number];
type Point={x:number;y:number};
type Sample={at:number;sourceAt:number;wrist:Point;index:Point;shoulder:Point;elbow:Point;head:Point;worldAngle:number;projected:number;reach:number;depth:number};
const d=(a:Vec3,b:Vec3)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const norm=(p:Vec3)=>Math.hypot(p.x,p.y,p.z);
const angle=(a:Vec3,b:Vec3,c:Vec3)=>{
  const u=d(a,b),v=d(c,b),den=norm(u)*norm(v);
  return den>.0001?Math.acos(Math.max(-1,Math.min(1,(u.x*v.x+u.y*v.y+u.z*v.z)/den)))*180/Math.PI:NaN;
};
const range=(xs:number[])=>Math.max(...xs)-Math.min(...xs);
/** A stationary, bent, upright hand can undergo a synchronized wrist/index
 * relocalization while a monocular world estimate opens the elbow. Require
 * the closed projected elbow and still torso in every genuine sample, plus
 * the distinctive downward landmark correction followed by recovery.
 * Neither weak opposite tracking nor low projected travel alone rejects a punch. */
export function observedStaticPalmCorrection(fs:readonly Sample[]):boolean{
  if(fs.length<7||fs.length>12)return false;
  const a=fs[0],b=fs[fs.length-1],dt=b.sourceAt-a.sourceAt;
  if(!Number.isFinite(dt)||dt<195||dt>360||Math.abs(b.at-a.at-dt)>55||
    fs.some((f,i)=>![f.at,f.sourceAt,f.worldAngle,f.projected,f.reach,f.depth].every(Number.isFinite)||
      ![f.wrist,f.index,f.shoulder,f.elbow,f.head].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))||
      f.wrist.y-f.index.y<.070||f.wrist.y-f.index.y>.13||Math.abs(f.wrist.x-f.index.x)>.035||
      f.projected<30||f.projected>55||f.elbow.y-f.shoulder.y<.18||f.elbow.y-f.wrist.y<.13||
      Math.abs(f.wrist.x-f.shoulder.x)<.145||
      i>0&&(f.sourceAt-fs[i-1].sourceAt<24||f.sourceAt-fs[i-1].sourceAt>55||
        f.at-fs[i-1].at<12||f.at-fs[i-1].at>80||
        Math.abs(f.at-fs[i-1].at-(f.sourceAt-fs[i-1].sourceAt))>35)))return false;
  if(range(fs.map(f=>f.shoulder.x))>.026||range(fs.map(f=>f.shoulder.y))>.018||
     range(fs.map(f=>f.head.x))>.027||range(fs.map(f=>f.head.y))>.018||
     range(fs.map(f=>f.elbow.x))>.025||range(fs.map(f=>f.elbow.y))>.035||
     range(fs.map(f=>f.wrist.x))>.025||range(fs.map(f=>f.index.x))>.032||
     range(fs.map(f=>f.projected))>8)return false;
  if(a.worldAngle>84||b.worldAngle<92||b.worldAngle-a.worldAngle<13||
     b.projected-a.projected>2||b.reach-a.reach<.15||b.depth-a.depth<.15)return false;
  // The index and wrist move downward in the same sample, then both partially
  // recover. A smooth forward extension or a new wrist excursion cannot pass.
  return fs.some((f,i)=>i>0&&i<fs.length-1&&
    f.wrist.y-fs[i-1].wrist.y>=.037&&f.index.y-fs[i-1].index.y>=.037&&
    f.wrist.y-b.wrist.y>=.014&&f.index.y-b.index.y>=.010&&
    Math.abs(b.wrist.y-a.wrist.y)<.030);
}
export class UpperStaticPalmCorrection{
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
      this.history[side]=[...h,v].filter(f=>v.sourceAt-f.sourceAt<=360).slice(-12);
    }
  }
  blocks(side:Side):boolean{
    const h=this.history[side];
    for(let n=7;n<=h.length;n++)if(observedStaticPalmCorrection(h.slice(-n)))return true;
    return false;
  }
  private observe(sample:PoseSample,side:Side,now:number):Sample|undefined{
    const j=sample.joints,w=sample.worldJoints,aspect=sample.imageAspect,t=sample.observationTime,other=side==='left'?'right':'left';
    if(!w||!aspect||!Number.isFinite(aspect)||aspect<.4||aspect>3||sample.observationTimeInvalid||!Number.isFinite(t)||!Number.isFinite(now))return;
    const names=[`${side}_shoulder`,`${side}_elbow`,`${side}_wrist`,`${other}_shoulder`] as const;
    if(!names.every(n=>visible(j[n],.58)&&w[n].confidence>=.58&&Object.values(w[n].raw).every(Number.isFinite))||
       !visible(j.nose,.8)||!visible(j.left_ear,.75)||!visible(j.right_ear,.75))return;
    if(!['wrist','elbow'].every(k=>{
      const n=k==='wrist'?`${other}_wrist` as const:`${other}_elbow` as const;
      return Number.isFinite(j[n].confidence)&&Number.isFinite(w[n].confidence)&&j[n].confidence<=.32&&w[n].confidence<=.32;
    }))return;
    const idx=sample.handIndex?.[side];
    if(!idx||!visible(idx,.50)||!Object.values(idx.raw).every(Number.isFinite))return;
    const axis=d(w.left_shoulder.raw,w.right_shoulder.raw),horizontal=Math.hypot(axis.x,axis.z);
    if(horizontal<.12||Math.abs(axis.x)/horizontal>.70)return;
    const pt=(p:Vec3)=>({x:p.x*aspect,y:p.y});
    const [a,b,c]=names.slice(0,3).map(n=>w[n].raw);
    const [p,q,r]=names.slice(0,3).map(n=>({...pt(j[n].raw),z:0}));
    return {at:now,sourceAt:t!,shoulder:pt(j[names[0]].raw),elbow:pt(j[names[1]].raw),wrist:pt(j[names[2]].raw),index:pt(idx.raw),head:pt(j.nose.raw),
      worldAngle:angle(a,b,c),projected:angle(p,q,r),reach:norm(d(c,a))/norm(axis),depth:Math.abs(c.z-a.z)/norm(axis)};
  }
}
