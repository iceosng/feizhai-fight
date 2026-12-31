import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {JointName} from '../../core/types';
type Side='left'|'right';
type Point={x:number;y:number};
type Shoe={ankle:Point;heel:Point;foot:Point;knee:Point};
type Frame={at:number;wall:number;scale:number;hip:number;shoes:Record<Side,Shoe>};
const other=(s:Side):Side=>s==='left'?'right':'left';
const near=(a:Point,b:Point,x:number,y:number)=>Math.abs(a.x-b.x)<=x&&Math.abs(a.y-b.y)<=y;
const parts=['ankle','heel','foot'] as const;
const shoeNear=(a:Shoe,b:Shoe,x:number,y:number)=>parts.every(k=>near(a[k],b[k],x,y));
/** A knee-height leg is not independently driven when the same elevated
 * shoe remains at the same image position while the pelvis and opposite
 * shoe descend. Only use contiguous, actually observed source samples.
 * Reject at the knee candidate, never infer floor contact or veto a kick. */
export class ElevatedSupportKnee {
  private history:Frame[]=[];
  private epochStart?:number;
  reset(){this.history=[];this.epochStart=undefined;}
  update(sample:PoseSample,now:number){
    const a=sample.imageAspect,t=sample.observationTime,j=sample.joints,w=sample.worldJoints;
    if(!a||!Number.isFinite(a)||a<.4||a>3||!Number.isFinite(t)||!Number.isFinite(now)||
      sample.observationTimeInvalid||!w){this.reset();return;}
    const names:JointName[]=['left_shoulder','right_shoulder','left_hip','right_hip','left_knee','right_knee','left_ankle','right_ankle','left_heel','right_heel','left_foot','right_foot'];
    if(!names.every(n=>{
      const min=n.endsWith('_knee')?.50:.73;
      const v=j[n],m=w[n];
      return v&&m&&Number.isFinite(v.confidence)&&Number.isFinite(m.confidence)&&v.confidence>=min&&m.confidence>=min&&
        v.raw.x>.015&&v.raw.x<.985&&v.raw.y>.015&&v.raw.y<.985&&
        [v.raw.z,m.raw.x,m.raw.y,m.raw.z].every(Number.isFinite);
    })){this.reset();return;}
    const p=(n:JointName)=>({x:j[n].raw.x*a,y:j[n].raw.y});
    const hip=(p('left_hip').y+p('right_hip').y)/2,scale=hip-(p('left_shoulder').y+p('right_shoulder').y)/2;
    if(scale<.08||scale>.5){this.reset();return;}
    const shoe=(s:Side):Shoe=>({ankle:p(`${s}_ankle`),heel:p(`${s}_heel`),foot:p(`${s}_foot`),knee:p(`${s}_knee`)});
    const last=this.history[this.history.length-1];
    if(last&&(t!-last.at<18||t!-last.at>120||now-last.wall<8||now-last.wall>155||
      Math.abs(t!-last.at-(now-last.wall))>42))this.reset();
    this.epochStart??=t!;
    this.history.push({at:t!,wall:now,scale,hip,shoes:{left:shoe('left'),right:shoe('right')}});
    this.history=this.history.filter(f=>t!-f.at<=460).slice(-16);
  }
  rejects(side:Side){
    const h=this.history,e=h[h.length-1],last=h[h.length-2];
    if(!e||!last||h.length<4)return false;
    const t=e.scale,old=last.shoes[side],low=last.shoes[other(side)];
    // Both independently visible shoes at different heights. The earlier
    // knee must be compact, while the lower shank remains below it.
    const separated=(a:Shoe,b:Shoe)=>parts.every(k=>b[k].y-a[k].y>=.52*t);
    if(!separated(old,low)||old.knee.y>last.hip+.13*t||low.knee.y<last.hip+.50*t)return false;
    // At a label swap the old elevated shoe must match the opposite
    // current label, AND the lower shoe must match the old side. Do not
    // accept a knee when either shoe independently rises.
    const same=e.shoes[side],opp=e.shoes[other(side)];
    const measured=separated(same,opp)?side:separated(opp,same)&&
      shoeNear(low,same,.16*t,.12*t)?other(side):undefined;
    if(!measured)return false;
    const a=e.shoes[measured],b=e.shoes[other(measured)];
    if(!shoeNear(old,a,.42*t,.14*t)||!shoeNear(low,b,.25*t,.14*t)||
      a.knee.y<old.knee.y-.08*t||a.knee.y>e.hip+.15*t||b.knee.y<e.hip+.50*t)return false;
    // Capture can begin while the player is standing on two levels. A
    // static raised pose at the beginning of a valid observation epoch
    // is not a new knee drive: both shoes, hip and knee must be stationary
    // from the first observed sample through this candidate. Do not apply
    // this branch to a later held chamber preceded by a real lift.
    if(h[0].at===this.epochStart&&e.at-h[0].at>=270&&e.at-h[0].at<=420&&
      h.length>=7&&measured===side&&h.every(p=>Math.abs(p.scale-t)<=.12*t&&
        Math.abs(p.hip-e.hip)<=.06*t&&separated(p.shoes[side],p.shoes[other(side)])&&
        shoeNear(p.shoes[side],a,.085*t,.075*t)&&shoeNear(p.shoes[other(side)],b,.085*t,.075*t)&&
        near(p.shoes[side].knee,a.knee,.095*t,.065*t)&&
        near(p.shoes[other(side)].knee,b.knee,.085*t,.095*t)))return true;
    for(let i=0;i<h.length-3;i++){
      const f=h[i],span=last.at-f.at,seq=h.slice(i,-1);
      if(span<125||span>390||Math.abs(last.wall-f.wall-span)>55)continue;
      if(seq.some(p=>Math.abs(p.scale-t)>.20*t||
        !near(p.shoes[side].ankle,old.ankle,.20*t,.20*t)||
        !near(p.shoes[side].heel,old.heel,.25*t,.20*t)||
        !near(p.shoes[side].foot,old.foot,.32*t,.44*t)||
        p.shoes[side].knee.y<old.knee.y-.10*t||
        p.shoes[side].knee.y>old.knee.y+.13*t||
        p.shoes[other(side)].ankle.y-p.shoes[side].ankle.y<.52*t||
        p.shoes[other(side)].heel.y-p.shoes[side].heel.y<.48*t))continue;
      if(seq.filter(p=>shoeNear(p.shoes[side],old,.20*t,.20*t)&&separated(p.shoes[side],p.shoes[other(side)])).length<Math.max(2,seq.length-1))continue;
      // Establish that pelvis and other ankle really descended relative
      // to the unchanged elevated shoe, not merely a held high knee.
      const maxHip=Math.max(...seq.map(p=>p.hip)),maxLow=Math.max(...seq.map(p=>p.shoes[other(side)].ankle.y));
      if(maxHip-f.hip>=.14*t&&maxLow-f.shoes[other(side)].ankle.y>=.10*t&&
        e.hip>=f.hip+.07*t&&a.ankle.y>=f.shoes[side].ankle.y-.12*t)return true;
    }
    return false;
  }
}
