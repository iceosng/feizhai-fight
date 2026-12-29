import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {JointName} from '../../core/types';
import type {PoseProfile} from './PoseProfile';

export type PoseDiscontinuity='relocation'|'peripheral';
type Point={x:number;y:number};
type Anchor={left:Point;right:Point;center:Point;aux?:Point;span:number;extent?:number;at:number;aspect:number};
const mid=(a:Point,b:Point):Point=>({x:(a.x+b.x)*.5,y:(a.y+b.y)*.5});
const delta=(a:Point,b:Point):Point=>({x:a.x-b.x,y:a.y-b.y});
const len=(a:Point)=>Math.hypot(a.x,a.y);
const dot=(a:Point,b:Point)=>a.x*b.x+a.y*b.y;
const sameScale=(a:number,b:number,factor:number)=>a>=factor&&b>=factor||a<=1/factor&&b<=1/factor;

/**
 * A monocular single-pose detector can abruptly select a different person,
 * or relocate its entire skeleton following a scene cut. This is a geometric
 * discontinuity test, NOT face recognition or a persistent identity lock.
 * Only stable torso anchors count; fists, feet and a lone moving nose never
 * trigger it. Upper mode does not use any lower-body landmarks.
 */
export class PoseContinuity {
  private previous?:Anchor;
  constructor(private readonly profile:PoseProfile){}
  reset(){this.previous=undefined;}
  observe(sample:PoseSample,now:number):PoseDiscontinuity|null {
    const aspect=sample.imageAspect;
    const ratio=typeof aspect==='number'&&Number.isFinite(aspect)&&aspect>=.35&&aspect<=4?aspect:4/3;
    const point=(name:JointName):Point|undefined=>{
      const p=sample.joints[name];
      if(!p||p.confidence<.5||!Number.isFinite(p.confidence)||!Number.isFinite(p.raw.x)||!Number.isFinite(p.raw.y))return;
      return {x:p.raw.x*ratio,y:p.raw.y};
    };
    const left=point('left_shoulder'),right=point('right_shoulder');
    if(!left||!right)return null;
    const center=mid(left,right),span=len(delta(left,right));

    const lh=this.profile==='full'?point('left_hip'):undefined,rh=this.profile==='full'?point('right_hip'):undefined;
    const nose=point('nose');
    const aux=this.profile==='full'?(lh&&rh?mid(lh,rh):undefined):nose;
    const extent=aux?Math.abs(aux.y-center.y):undefined;
    const current:Anchor={left,right,center,aux,span,extent,at:now,aspect:ratio};
    const prior=this.previous;
    // A narrow, small head-and-shoulder projection at the extreme edge is
    // often a bystander or a clipped side view. Even high detector confidence
    // cannot make that a reliable fighting stance. Do not block close players
    // leaning to the side, or merely off-center but clearly framed players.
    if(sample.metricExpected&&nose&&span<.125&&len(delta(nose,center))<.13&&
      (center.x/ratio<.17||center.x/ratio>.83)){
      this.previous=span>=.035?current:undefined;
      return 'peripheral';
    }
    if(span<.035)return null;
    this.previous=current;
    if(!prior)return null;
    const dt=now-prior.at;
    if(dt<=0||dt>=180)return null;
    // Portrait/landscape rotation changes the measurement coordinate system.
    if(Math.abs(prior.aspect-ratio)>.03)return 'relocation';
    // Use both previous and current body scale so rotation alone does not
    // turn a narrow shoulder projection into an overly sensitive threshold.
    const scale=Math.max(.075,prior.span,current.span,(prior.extent??0)*.65,(current.extent??0)*.65);
    const centerDelta=delta(center,prior.center),distance=len(centerDelta);
    const l=delta(left,prior.left),r=delta(right,prior.right);
    const coherent=dot(l,centerDelta)>.48*distance*distance&&dot(r,centerDelta)>.48*distance*distance;
    const corroborated=!!aux&&!!prior.aux&&dot(delta(aux,prior.aux),centerDelta)>.60*distance*distance;
    // Relax for slower frames to preserve intentional jumps, turns and
    // weight shifts. The absolute floor protects very distant silhouettes.
    const relocation=(coherent||corroborated)&&distance>Math.max(.13,scale*(.89+dt/180));
    // Foreshortening can shrink shoulder width during a shoulder turn, but
    // should not simultaneously change an independent vertical torso extent.
    const spanRatio=span/prior.span;
    const extentRatio=extent!==undefined&&prior.extent!==undefined&&prior.extent>.055&&extent>.055?extent/prior.extent:1;
    const resize=sameScale(spanRatio,extentRatio,1.56+dt/220)&&
      Math.max(spanRatio,1/spanRatio,extentRatio,1/extentRatio)>1.82;
    return relocation||resize?'relocation':null;
  }
}
