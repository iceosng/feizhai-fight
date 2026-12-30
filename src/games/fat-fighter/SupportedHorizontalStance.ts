import type { PoseSample } from '../../core/runtime/HumanRuntime';
import type { JointName,Vec3 } from '../../core/types';
import { bodyPointVisible } from './BodyLegs';
type Side='left'|'right';
type Evidence={side:Side;kind:"hand"|"forearm";torso2:number;torso3:number;wrist:Vec3;at:number;sourceAt:number};
const sides:Side[]=['left','right'];
const finite=(v:Vec3)=>[v.x,v.y,v.z].every(Number.isFinite);
const angle=(a:Vec3,b:Vec3,c:Vec3,projected=false)=>{
  const u={x:a.x-b.x,y:a.y-b.y,z:projected?0:a.z-b.z};
  const v={x:c.x-b.x,y:c.y-b.y,z:projected?0:c.z-b.z};
  const d=Math.hypot(u.x,u.y,u.z)*Math.hypot(v.x,v.y,v.z);
  return d>1e-8?Math.acos(Math.max(-1,Math.min(1,(u.x*v.x+u.y*v.y+u.z*v.z)/d)))*180/Math.PI:0;
};
/** Strong two-stream evidence of a horizontal torso and a near-vertical,
 * supported-style arm under the shoulder. Never infer ground contact from
 * monocular input, nor use a generic low hip/head or crouch threshold. */
export function horizontalSupportEvidence(sample:PoseSample,side:Side){
  const j=sample.joints,w=sample.worldJoints,a=sample.imageAspect;
  if(!w||!a||!Number.isFinite(a)||a<.4||a>3)return;
  const torso:JointName[]=['left_shoulder','right_shoulder','left_hip','right_hip'];
  const arm:JointName[]=[`${side}_elbow`,`${side}_wrist`,`${side}_knee`,`${side}_ankle`];
  const trusted=(name:JointName,min:number)=>bodyPointVisible(j[name],min)&&
    !!w[name]&&Number.isFinite(w[name].confidence)&&w[name].confidence>=min&&finite(w[name].raw);
  if(!torso.every(n=>trusted(n,.8))||!arm.every(n=>trusted(n,.56)))return;
  const p=(n:JointName)=>({...j[n].raw,x:j[n].raw.x*a});
  const m=(n:JointName)=>w[n].raw;
  const mid=(x:Vec3,y:Vec3)=>({x:(x.x+y.x)/2,y:(x.y+y.y)/2,z:(x.z+y.z)/2});
  const s=mid(p('left_shoulder'),p('right_shoulder')),h=mid(p('left_hip'),p('right_hip'));
  const sm=mid(m('left_shoulder'),m('right_shoulder')),hm=mid(m('left_hip'),m('right_hip'));
  const t=Math.hypot(s.x-h.x,s.y-h.y),tm=Math.hypot(sm.x-hm.x,sm.y-hm.y,sm.z-hm.z);
  if(t<.075||tm<.28||tm>.78||Math.abs(s.y-h.y)>.69*t||Math.abs(sm.y-hm.y)>.30*tm)return;
  const sh=p(`${side}_shoulder`),el=p(`${side}_elbow`),wr=p(`${side}_wrist`),hp=p(`${side}_hip`),kn=p(`${side}_knee`);
  const sh3=m(`${side}_shoulder`),el3=m(`${side}_elbow`),wr3=m(`${side}_wrist`),hp3=m(`${side}_hip`),kn3=m(`${side}_knee`);
  if(wr.y-sh.y<1.35*t||Math.abs(wr.x-sh.x)>.32*t||angle(sh,el,wr,true)<135||
    wr3.y-sh3.y<.72*tm||Math.hypot(wr3.x-sh3.x,wr3.z-sh3.z)>.27*tm||angle(sh3,el3,wr3)<140||
    kn.y<hp.y-.09*t||Math.abs(kn.x-hp.x)>.52*t||kn3.y<hp3.y-.10*tm||Math.abs(kn3.y-hp3.y)>.58*tm||
    wr.y-kn.y<.48*t)return;
  return {side,kind:"hand" as const,torso2:t,torso3:tm,wrist:wr};
}
/** Distinct horizontal forearm pose: a visible, folded supporting arm
 * is under the shoulder, the forearm reaches along the image, and the
 * same measured knee/ankle extend behind the hip in both coordinate
 * spaces. Unlike the straight-arm proof, never infer this from wrists
 * alone or a foreshortened/cropped front silhouette. */
export function horizontalForearmEvidence(sample:PoseSample,side:Side){
  const j=sample.joints,w=sample.worldJoints,a=sample.imageAspect;
  if(!w||!a||!Number.isFinite(a)||a<.4||a>3)return;
  const torso:JointName[]=['left_shoulder','right_shoulder','left_hip','right_hip'];
  const limb:JointName[]=[`${side}_elbow`,`${side}_wrist`,`${side}_knee`,`${side}_ankle`];
  const trusted=(name:JointName,min:number)=>bodyPointVisible(j[name],min)&&
    !!w[name]&&Number.isFinite(w[name].confidence)&&w[name].confidence>=min&&finite(w[name].raw);
  if(!torso.every(n=>trusted(n,.65))||!limb.every(n=>trusted(n,.65)))return;
  const p=(n:JointName)=>({...j[n].raw,x:j[n].raw.x*a,z:0});
  const m=(n:JointName)=>w[n].raw;
  const mid=(x:Vec3,y:Vec3)=>({x:(x.x+y.x)/2,y:(x.y+y.y)/2,z:(x.z+y.z)/2});
  const s=mid(p('left_shoulder'),p('right_shoulder')),h=mid(p('left_hip'),p('right_hip'));
  const sm=mid(m('left_shoulder'),m('right_shoulder')),hm=mid(m('left_hip'),m('right_hip'));
  const t=Math.hypot(s.x-h.x,s.y-h.y),tm=Math.hypot(sm.x-hm.x,sm.y-hm.y,sm.z-hm.z);
  if(t<.17||tm<.30||tm>.72||Math.abs(s.y-h.y)>.20*t||Math.abs(sm.y-hm.y)>.20*tm)return;
  const sh=p(`${side}_shoulder`),el=p(`${side}_elbow`),wr=p(`${side}_wrist`),hp=p(`${side}_hip`),kn=p(`${side}_knee`),an=p(`${side}_ankle`);
  const sh3=m(`${side}_shoulder`),el3=m(`${side}_elbow`),wr3=m(`${side}_wrist`),hp3=m(`${side}_hip`),kn3=m(`${side}_knee`),an3=m(`${side}_ankle`);
  const along=(s:Vec3,h:Vec3,l:Vec3,unit:number)=>((h.x-s.x)*(l.x-h.x)+(h.y-s.y)*(l.y-h.y)+(h.z-s.z)*(l.z-h.z))/(unit*unit);
  const dist=(u:Vec3,v:Vec3)=>Math.hypot(u.x-v.x,u.y-v.y,u.z-v.z);
  const shape=angle(sh,el,wr,true),shape3=angle(sh3,el3,wr3);
  if(el.y-sh.y<.40*t||el.y-sh.y>.75*t||Math.abs(el.x-sh.x)>.25*t||
    Math.abs(wr.y-el.y)>.34*t||Math.abs(wr.x-el.x)<.30*t||shape<75||shape>120||
    el3.y-sh3.y<.30*tm||el3.y-sh3.y>.60*tm||Math.abs(el3.x-sh3.x)>.20*tm||
    Math.abs(wr3.y-el3.y)>.37*tm||shape3<95||shape3>152||
    dist(hp,an)<1.0*t||along(sh,hp,an,t)<.74||along(sh,hp,kn,t)<.35||
    Math.abs(an.y-hp.y)>.60*t||dist(hp3,an3)<1.15*tm||
    along(sh3,hp3,an3,tm)<.90||along(sh3,hp3,kn3,tm)<.38||
    Math.abs(an3.y-hp3.y)>.64*tm)return;
  return {side,kind:"forearm" as const,torso2:t,torso3:tm,wrist:wr};
}
/** Require a succession of actual observations, with the same support arm
 * and stable wrist rather than a brief lunge, kick or dropped hand. */
export class SupportedHorizontalStance{
  private trail:Evidence[]=[];
  reset(){this.trail=[];}
  update(sample:PoseSample,now:number):boolean{
    if(sample.observationTimeInvalid){this.reset();return false;}
    const sourceAt=sample.observationTime??sample.timestamp;
    if(!Number.isFinite(sourceAt)||!Number.isFinite(now)){this.reset();return false;}
    const prev=this.trail[this.trail.length-1];
    const candidates=sides.flatMap(s=>[horizontalSupportEvidence(sample,s),horizontalForearmEvidence(sample,s)]).filter((x):x is NonNullable<typeof x>=>!!x);
    const proof=candidates.find(x=>x.side===prev?.side&&x.kind===prev.kind)??candidates[0];
    if(!proof){this.reset();return false;}
    if(prev){
      const gap=sourceAt-prev.sourceAt,wall=now-prev.at;
      if(proof.side!==prev.side||proof.kind!==prev.kind||gap<18||gap>100||wall<8||wall>145||Math.abs(gap-wall)>45||
        Math.hypot(proof.wrist.x-prev.wrist.x,proof.wrist.y-prev.wrist.y)>.14*prev.torso2||
        Math.abs(proof.torso2-prev.torso2)>.20*prev.torso2||
        Math.abs(proof.torso3-prev.torso3)>.15*prev.torso3)this.reset();
    }
    this.trail.push({...proof,at:now,sourceAt});
    this.trail=this.trail.filter(x=>sourceAt-x.sourceAt<=240);
    const first=this.trail[0];
    return this.trail.length>=3&&sourceAt-first.sourceAt>=65&&now-first.at>=48&&
      Math.abs((now-first.at)-(sourceAt-first.sourceAt))<=65&&
      Math.hypot(proof.wrist.x-first.wrist.x,proof.wrist.y-first.wrist.y)<=.35*first.torso2;
  }
}
