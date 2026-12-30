import type {PoseSample} from '../../core/runtime/HumanRuntime';
import {bodyPointVisible} from './BodyLegs';

type Point={x:number;y:number;z:number};
type Shoe={ankle:Point;heel:Point;toe:Point;bend:number};
type Frame={at:number;wall:number;hip:number;shoulder:number;torso:number;feet:[Shoe,Shoe]};
const sides=['left','right'] as const;
const midY=(a:Point,b:Point)=>(a.y+b.y)*.5;
const bend=(a:Point,b:Point,c:Point)=>{
  const u=[a.x-b.x,a.y-b.y,a.z-b.z],v=[c.x-b.x,c.y-b.y,c.z-b.z];
  const den=Math.hypot(...u)*Math.hypot(...v);
  return den>1e-5?Math.acos(Math.max(-1,Math.min(1,u.reduce((n,x,i)=>n+x*v[i],0)/den)))*180/Math.PI:NaN;
};
const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const spread=(f:Frame)=>Math.abs(f.feet[0].toe.x-f.feet[1].toe.x);

/** An alternating split stance can land with the two shoes on very
 * different image rows. A new jump must demonstrate a real new support
 * phase, not simply expire the prior jump latch. Both knees extend from
 * a deep stance, hips and shoulders ascend, both shoes converge and clear
 * the previously observed lower shoe band in two actual observations.
 * No pose interpolation or inference across loss. */
export class SplitStepJumpEvidence {
  private history:Frame[]=[];
  reset(){this.history=[];}
  update(sample:PoseSample,now:number):boolean {
    const j=sample.joints,w=sample.worldJoints,at=sample.observationTime;
    if(!w||sample.observationTimeInvalid||typeof at!=='number'||!Number.isFinite(at)||!Number.isFinite(now)||
      !sides.every(s=>(['hip','shoulder','knee','ankle','heel','foot'] as const).every(p=>{
        const n=`${s}_${p}` as const;
        return bodyPointVisible(j[n],.72)&&w[n]&&w[n].confidence>=.55&&Object.values(w[n].raw).every(Number.isFinite);
      }))){this.reset();return false;}
    const last=this.history[this.history.length-1];
    if(last&&(at-last.at<25||at-last.at>110||now-last.wall<10||now-last.wall>145||Math.abs(at-last.at-now+last.wall)>40))this.reset();
    const hip=midY(j.left_hip.raw,j.right_hip.raw),shoulder=midY(j.left_shoulder.raw,j.right_shoulder.raw),torso=hip-shoulder;
    if(torso<.12||torso>.35){this.reset();return false;}
    const feet=sides.map(s=>({ankle:j[`${s}_ankle`].raw,heel:j[`${s}_heel`].raw,toe:j[`${s}_foot`].raw,
      bend:bend(w[`${s}_hip`].raw,w[`${s}_knee`].raw,w[`${s}_ankle`].raw)})) as [Shoe,Shoe];
    if(!feet.every(f=>Number.isFinite(f.bend))){this.reset();return false;}
    this.history.push({at,wall:now,hip,shoulder,torso,feet});
    this.history=this.history.filter(f=>at-f.at<=750).slice(-24);
    const end=this.history[this.history.length-1]!,prev=this.history[this.history.length-2];
    if(!prev)return false;
    for(let i=0;i<this.history.length-3;i++){
      const p=this.history[i],s=p.torso,dur=end.at-p.at;
      if(dur<240||dur>680||Math.abs(end.wall-p.wall-dur)>55||p.feet.some(f=>f.bend>105)||
        Math.abs(p.feet[0].toe.y-p.feet[1].toe.y)<.18*s||spread(p)<.48*s)continue;
      const lower:0|1=p.feet[0].toe.y>p.feet[1].toe.y?0:1,shoe=p.feet[lower];
      const planted=this.history.slice(i+1,-2).find(f=>f.at-p.at>=95&&f.at-p.at<=220&&
        f.feet.every((v,k)=>v.bend<120&&dist(v.toe,p.feet[k].toe)<.13*s&&dist(v.ankle,p.feet[k].ankle)<.12*s)&&
        dist(f.feet[lower].heel,shoe.heel)<.10*s);
      if(!planted)continue;
      const still=this.history.filter(f=>f.at>=p.at&&f.at<=planted.at);
      if(!still.every(f=>dist(f.feet[lower].toe,shoe.toe)<.10*s&&dist(f.feet[lower].heel,shoe.heel)<.10*s&&
        dist(f.feet[lower].ankle,shoe.ankle)<.10*s))continue;
      const clear=(f:Frame)=>p.hip-f.hip>.82*s&&p.shoulder-f.shoulder>.92*s&&
        f.feet.every((v,k)=>v.bend>=138&&v.bend-p.feet[k].bend>=35&&shoe.toe.y-v.toe.y>.20*s&&
          shoe.heel.y-v.heel.y>.21*s&&shoe.ankle.y-v.ankle.y>.19*s)&&
        Math.abs(f.feet[0].toe.y-f.feet[1].toe.y)<.27*s&&spread(p)-spread(f)>.23*s;
      if(clear(prev)&&clear(end)&&spread(end)<=.75*spread(p)&&spread(prev)<=.82*spread(p))return true;
    }
    return false;
  }
}
