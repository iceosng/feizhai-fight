import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {JointName,Vec3} from '../../core/types';
type Side='left'|'right';
const sides:Side[]=['left','right'];
const sub=(a:Vec3,b:Vec3)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const mid=(a:Vec3,b:Vec3)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2});
const len=(a:Vec3)=>Math.hypot(a.x,a.y,a.z);
const dot=(a:Vec3,b:Vec3)=>a.x*b.x+a.y*b.y+a.z*b.z;
const angle=(a:Vec3,b:Vec3)=>Math.acos(Math.max(-1,Math.min(1,-dot(a,b)/(len(a)*len(b)))))*180/Math.PI;
type Frame={source:number;wall:number;scale:number;hip:Vec3;knee:Vec3;ankle:Vec3;support:Vec3};
function evidence(sample:PoseSample,side:Side):Omit<Frame,'source'|'wall'>|undefined{
  const j=sample.joints,w=sample.worldJoints,a=sample.imageAspect;
  if(!w||!a||!Number.isFinite(a)||a<.4||a>3)return;
  const other=side==='left'?'right':'left';
  const names:JointName[]=['nose','left_shoulder','right_shoulder','left_hip','right_hip','left_knee','right_knee','left_ankle','right_ankle',`${side}_heel`,`${side}_foot`];
  if(!names.every(n=>j[n]?.confidence>=.80&&w[n]?.confidence>=.80&&
    [j[n].raw.x,j[n].raw.y,j[n].raw.z,w[n].raw.x,w[n].raw.y,w[n].raw.z].every(Number.isFinite)&&
    j[n].raw.x>.015&&j[n].raw.x<.985&&j[n].raw.y>.015&&j[n].raw.y<.985))return;
  const p=(n:JointName)=>({x:j[n].raw.x*a,y:j[n].raw.y,z:0});
  const m=(n:JointName)=>w[n].raw;
  const check=(q:typeof p,metric:boolean)=>{
    const sh=mid(q('left_shoulder'),q('right_shoulder')),hp=mid(q('left_hip'),q('right_hip'));
    const axis=sub(hp,sh),t=len(axis);
    if(t<(metric?.28:.16)||t>(metric?.75:2)||axis.y/t<(metric?.18:.22)||axis.y/t>(metric?.44:.57))return;
    const thigh=sub(q(`${side}_knee`),q(`${side}_hip`)),shin=sub(q(`${side}_ankle`),q(`${side}_knee`));
    const otherThigh=sub(q(`${other}_knee`),q(`${other}_hip`)),otherShin=sub(q(`${other}_ankle`),q(`${other}_knee`));
    const bend=angle(thigh,shin),otherBend=angle(otherThigh,otherShin);
    if(![bend,otherBend].every(Number.isFinite)||bend<55||bend>123||otherBend<95||otherBend>150||
      dot(thigh,axis)/(t*t)<(metric?.42:.65)||dot(otherThigh,axis)/(t*t)<.33||
      thigh.y/t<-.16||thigh.y/t>.30||shin.y/t<(metric?.42:.43)||
      otherThigh.y/t<(metric?.25:.38)||otherShin.y/t<(metric?.24:.35)||
      (q('nose').y-sh.y)/t>-.17)return;
    return {t,hp};
  };
  const i=check(p,false),b=check(m,true);
  if(!i||!b)return;
  return {scale:i.t,hip:i.hp,knee:p(`${side}_knee`),ankle:p(`${side}_ankle`),support:p(`${other}_ankle`)};
}
/** Only reject a metric knee event when its currently measured pose and
 * prior actual source samples show a reclined torso, a thigh reaching
 * away from the shoulders (not lifting toward them), a bent shin and
 * near-stationary shoes. No floor/contact inference, readiness change or
 * extrapolation of missing landmarks. */
export class SupineKneeEvidence{
  private trail:Record<Side,Frame[]>={left:[],right:[]};
  reset(){this.trail={left:[],right:[]};}
  update(sample:PoseSample,now:number){
    const source=sample.observationTime;
    if(sample.observationTimeInvalid||source===undefined||!Number.isFinite(source)||!Number.isFinite(now)){this.reset();return;}
    for(const side of sides){
      const v=evidence(sample,side),old=this.trail[side],last=old[old.length-1];
      if(!v){this.trail[side]=[];continue;}
      if(last&&(source-last.source<18||source-last.source>75||now-last.wall<8||now-last.wall>110||
        Math.abs(source-last.source-(now-last.wall))>35))this.trail[side]=[];
      this.trail[side].push({...v,source,wall:now});
      this.trail[side]=this.trail[side].filter(f=>source-f.source<=170);
    }
  }
  rejects(side:Side){
    const h=this.trail[side],e=h[h.length-1];
    if(h.length<3||!e)return false;
    return h.slice(0,-2).some((f,i)=>e.source-f.source>=65&&e.wall-f.wall>=42&&
      Math.abs(e.wall-f.wall-(e.source-f.source))<=45&&h.slice(i).every(p=>
      Math.abs(p.scale-e.scale)<=.23*e.scale&&len(sub(p.hip,e.hip))<=.22*e.scale&&
      len(sub(p.knee,e.knee))<=.23*e.scale&&len(sub(p.ankle,e.ankle))<=.30*e.scale&&
      len(sub(p.support,e.support))<=.13*e.scale));
  }
}
