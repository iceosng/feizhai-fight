import type {PoseSample} from '../../core/runtime/HumanRuntime';
import {bodyPointVisible} from './BodyLegs';

type P={x:number;y:number;z:number};
type Side='left'|'right';
type Arm={x:number;y:number;vertical:number;front:number;bend:number};
type Frame={at:number;wall:number;torso:number;width:number;hipY:number;shoulderY:number;arms:Record<Side,Arm>};
const sides=['left','right'] as const;
const sub=(a:P,b:P):P=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const mid=(a:P,b:P):P=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2});
const norm=(a:P)=>Math.hypot(a.x,a.y,a.z);
const dot=(a:P,b:P)=>a.x*b.x+a.y*b.y+a.z*b.z;
const cross=(a:P,b:P):P=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
/** During a full-body countermovement, both arms can sweep backwards
 * as the shoulders and hips descend. The monocular wrist depth can
 * temporarily flip the other hand forward. Independently confirm a
 * rearward, relatively straight arm in the observed body-local basis,
 * plus actual bilateral projected transport. This only rejects a final false uppercut from a corroborated
 * bilateral rearward swing; no straight or hook veto, no new action. */
export class RearwardPairedArmEvidence{
 private history:Frame[]=[];
 reset(){this.history=[];}
 update(sample:PoseSample,now:number):Record<Side,boolean>{
  const none={left:false,right:false};
  const j=sample.joints,w=sample.worldJoints,at=sample.observationTime,a=sample.imageAspect;
  if(!w||sample.observationTimeInvalid||typeof at!=='number'||!Number.isFinite(at)||!Number.isFinite(now)||!a||a<=0||!Number.isFinite(a)||
   !sides.every(s=>(['shoulder','hip','wrist','elbow'] as const).every(part=>{
    const n=`${s}_${part}` as const;
    return bodyPointVisible(j[n],part==='wrist'||part==='elbow'?.52:.70)&&w[n]&&w[n].confidence>=.52&&Object.values(w[n].raw).every(Number.isFinite);
   }))){this.reset();return none;}
  const last=this.history[this.history.length-1];
  if(last&&(at-last.at<25||at-last.at>55||now-last.wall<10||now-last.wall>80||Math.abs(at-last.at-(now-last.wall))>35))this.reset();
  const hipY=mid(j.left_hip.raw,j.right_hip.raw).y,shoulderY=mid(j.left_shoulder.raw,j.right_shoulder.raw).y,torso=hipY-shoulderY;
  const shoulder=mid(w.left_shoulder.raw,w.right_shoulder.raw),hip=mid(w.left_hip.raw,w.right_hip.raw),
    lateral=sub(w.left_shoulder.raw,w.right_shoulder.raw),width=norm(lateral),normal=cross(sub(hip,shoulder),lateral),normalLen=norm(normal);
  if(torso<.08||torso>.35||width<.17||width>.68||normalLen<.035){this.reset();return none;}
  const arm=(s:Side):Arm=>{
   const sh=w[`${s}_shoulder`].raw,el=w[`${s}_elbow`].raw,wr=w[`${s}_wrist`].raw,
    u=sub(sh,el),v=sub(wr,el),rel=sub(wr,sh),r=sub(j[`${s}_wrist`].raw,j[`${s}_shoulder`].raw);
   return {x:r.x*a/torso,y:r.y/torso,vertical:rel.y/width,front:dot(rel,normal)/(normalLen*width),
     bend:Math.acos(Math.max(-1,Math.min(1,dot(u,v)/(norm(u)*norm(v)))))*180/Math.PI};
  };
  const arms={left:arm('left'),right:arm('right')};
  if(!sides.every(s=>Object.values(arms[s]).every(Number.isFinite))){this.reset();return none;}
  this.history.push({at,wall:now,torso,width,hipY,shoulderY,arms});this.history=this.history.filter(f=>at-f.at<=190).slice(-6);
  for(const s of sides){
   const h=this.history;if(h.length!==6)continue;
   const p=h[0],e=h[5],x=p.arms[s],z=e.arms[s],o=s==='left'?'right':'left',u=p.arms[o],v=e.arms[o];
   if(e.at-p.at<155||e.at-p.at>180||Math.abs(e.wall-p.wall-e.at+p.at)>45||
      Math.max(...h.map(f=>f.width))>1.25*Math.min(...h.map(f=>f.width)))continue;
   const descent=(e.hipY-p.hipY)/p.torso,shoulderDrop=(e.shoulderY-p.shoulderY)/p.torso;
   // Both measured wrists are behind the torso-local forward plane,
   // with two largely straight arms, a strong whole-torso descent,
   // and independently measured projected and metric upward transport.
   // A forward strike with a single partly occluded tracking estimate
   // or an ordinary guard is not enough for this uppercut-only veto.
   if(z.front<-.35&&v.front<-.35&&Math.min(z.front,v.front)<-.70&&z.bend>=145&&v.bend>=145&&
      z.x*v.x>0&&Math.max(Math.abs(z.x),Math.abs(v.x))>.70&&
      descent>.10&&shoulderDrop>.25&&e.torso<p.torso*.83&&
      x.vertical-z.vertical>.20&&u.vertical-v.vertical>.20&&
      Math.max(x.y-z.y,u.y-v.y)>.28)none[s]=true;

  }
  return none;
 }
}
