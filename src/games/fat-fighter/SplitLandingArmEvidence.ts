import type {PoseSample} from '../../core/runtime/HumanRuntime';

type Point={x:number;y:number;z:number};
type Foot={toe:Point;heel:Point;ankle:Point;knee:number};
type Frame={at:number;wall:number;hip:number;shoulder:number;torso:number;feet:[Foot,Foot];armY:[number,number]};
const sides=['left','right'] as const;
const mean=(a:number,b:number)=>(a+b)*.5;
const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const angle=(a:Point,b:Point,c:Point)=>{
  const u=[a.x-b.x,a.y-b.y,a.z-b.z],v=[c.x-b.x,c.y-b.y,c.z-b.z],d=Math.hypot(...u)*Math.hypot(...v);
  return d>1e-5?Math.acos(Math.max(-1,Math.min(1,u.reduce((sum,x,i)=>sum+x*v[i],0)/d)))*180/Math.PI:NaN;
};
/** Full-camera only. A planted staggered landing with synchronous torso
 * descent, deep bilateral knee flexion, and paired arm elevation is an
 * exercise transition, not an independently launched strike. Do not veto
 * a static low guard, a single-arm duck punch, or change locomotion/ready.
 * Evidence is built from actual measured source frames and clears on loss. */
export class SplitLandingArmEvidence {
  private history:Frame[]=[];
  reset(){this.history=[];}
  update(sample:PoseSample,now:number):boolean{
    const j=sample.joints,w=sample.worldJoints,at=sample.observationTime;
    if(!w||sample.observationTimeInvalid||typeof at!=='number'||!Number.isFinite(at)||!Number.isFinite(now)||
      !sides.every(s=>(['hip','shoulder','knee','ankle','heel','foot','wrist'] as const).every(p=>{
        const k=`${s}_${p}` as const,q=j[k],v=w[k],min=p==='wrist'?.50:.72;
        const bound=p==='foot'?.005:.015;
        return q&&v&&Number.isFinite(q.confidence)&&Number.isFinite(v.confidence)&&q.confidence>=min&&v.confidence>=min&&
          q.raw.x>bound&&q.raw.x<1-bound&&q.raw.y>bound&&q.raw.y<1-bound&&
          Object.values(q.raw).every(Number.isFinite)&&Object.values(v.raw).every(Number.isFinite);
      }))){this.reset();return false;}
    const last=this.history[this.history.length-1];
    if(last&&(at-last.at<25||at-last.at>110||now-last.wall<10||now-last.wall>145||Math.abs(at-last.at-now+last.wall)>60))this.reset();
    const hip=mean(j.left_hip.raw.y,j.right_hip.raw.y),shoulder=mean(j.left_shoulder.raw.y,j.right_shoulder.raw.y),torso=hip-shoulder;
    if(torso<.12||torso>.35){this.reset();return false;}
    const feet=sides.map(s=>({toe:j[`${s}_foot`].raw,heel:j[`${s}_heel`].raw,ankle:j[`${s}_ankle`].raw,
      knee:angle(w[`${s}_hip`].raw,w[`${s}_knee`].raw,w[`${s}_ankle`].raw)})) as [Foot,Foot];
    if(!feet.every(f=>Number.isFinite(f.knee))){this.reset();return false;}
    const armY=sides.map(s=>j[`${s}_wrist`].raw.y-j[`${s}_shoulder`].raw.y) as [number,number];
    const end={at,wall:now,hip,shoulder,torso,feet,armY};
    this.history.push(end);this.history=this.history.filter(f=>at-f.at<=430).slice(-16);
    if(feet.some(f=>f.knee>94)||Math.abs(feet[0].toe.y-feet[1].toe.y)<.14*torso||
      Math.abs(feet[0].toe.x-feet[1].toe.x)<.30*torso)return false;
    for(let a=0;a<this.history.length-2;a++){
      const start=this.history[a],s=start.torso;
      for(let b=a+2;b<this.history.length;b++){
        const low=this.history[b],dt=low.at-start.at;
        if(dt<90||dt>360||end.at-low.at>150||Math.abs(low.wall-start.wall-dt)>70||
          low.hip-start.hip<.34*s||low.shoulder-start.shoulder<.28*s||
          low.feet.some((f,k)=>f.knee>100||start.feet[k].knee-f.knee<17)||
          low.hip-end.hip>.23*s||low.shoulder-end.shoulder>.24*s)continue;
        // Only one shoe needs to be planted throughout landing, but both
        // shoes must be staggered; the moving shoe may settle into place.
        const planted=([0,1] as const).some(k=>this.history.slice(a).every(f=>
          dist(f.feet[k].toe,start.feet[k].toe)<.09*s&&
          dist(f.feet[k].heel,start.feet[k].heel)<.13*s&&
          dist(f.feet[k].ankle,start.feet[k].ankle)<.14*s));
        if(!planted)continue;
        // Require simultaneous bilateral rise relative to the shoulders
        // during the same lowering phase, not arbitrary fast wrist depth.
        if(this.history.slice(a+1,b+1).some(f=>
          start.armY.every((y,k)=>y-f.armY[k]>.13*s)))return true;
      }
    }
    return false;
  }
}
