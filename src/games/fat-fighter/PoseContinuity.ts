import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {JointName} from '../../core/types';
import type {PoseProfile} from './PoseProfile';

export type PoseDiscontinuity='relocation'|'peripheral';
type Point={x:number;y:number};
type Anchor={left:Point;right:Point;center:Point;aux?:Point;span:number;extent?:number;faceWidth?:number;faceHeight?:number;nose?:Point;worldShoulderSpan?:number;at:number;aspect:number};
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
    // The torso extent can be unreliable on an abrupt close-up cut:
    // a model may keep the old estimated hip while the real face doubles.
    // Require independently observed head width AND vertical eye-to-nose
    // scale, not a single shoulder/eye span that a normal turn can distort.
    const le=point('left_ear'),re=point('right_ear'),ley=point('left_eye'),rey=point('right_eye');
    const faceWidth=le&&re?len(delta(le,re)):undefined;
    const faceHeight=nose&&ley&&rey?Math.abs(mid(ley,rey).y-nose.y):undefined;
    const wl=sample.worldJoints?.left_shoulder,wr=sample.worldJoints?.right_shoulder;
    const validWorld=(p:typeof wl)=>!!p&&p.confidence>=.75&&Number.isFinite(p.confidence)&&
      [p.raw.x,p.raw.y,p.raw.z].every(Number.isFinite);
    const worldShoulderSpan=validWorld(wl)&&validWorld(wr)?Math.hypot(
      wl!.raw.x-wr!.raw.x,wl!.raw.y-wr!.raw.y,wl!.raw.z-wr!.raw.z):undefined;
    const current:Anchor={left,right,center,aux,span,extent,faceWidth,faceHeight,nose,worldShoulderSpan,at:now,aspect:ratio};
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
    const faceWidthRatio=faceWidth!==undefined&&prior.faceWidth!==undefined&&faceWidth>.015&&prior.faceWidth>.015?faceWidth/prior.faceWidth:1;
    const faceHeightRatio=faceHeight!==undefined&&prior.faceHeight!==undefined&&faceHeight>.012&&prior.faceHeight>.012?faceHeight/prior.faceHeight:1;
    const closeCut=sample.metricExpected&&dt<=65&&distance>.065&&sameScale(spanRatio,faceWidthRatio,2.10)&&
      sameScale(spanRatio,faceHeightRatio,1.65);
    // A cut from upright guard to a kneeling/low camera shot may be
    // partially smoothed by the model. Relocation or resize alone can
    // miss its very first frame. Require a large synchronous DOWNWARD
    // jump of nose and both shoulders plus independent simultaneous
    // shrink of face/shoulders in image, anatomical world shoulder
    // span, and vertical nose-to-shoulder gap. A genuine duck/turn with
    // a stable head or world scale does not satisfy this conjunction.
    const prevHeadGap=prior.nose?prior.center.y-prior.nose.y:0;
    const headGap=nose?center.y-nose.y:1;
    const compressedCut=sample.metricExpected&&dt<=65&&!!nose&&!!prior.nose&&
      centerDelta.y>=.20&&l.y>=.16&&r.y>=.16&&nose.y-prior.nose.y>=.29&&
      prevHeadGap>=.10&&headGap>=-.02&&headGap<=.078&&headGap<=prevHeadGap*.60&&
      spanRatio<=.75&&faceWidthRatio<=.75&&
      !!worldShoulderSpan&&!!prior.worldShoulderSpan&&prior.worldShoulderSpan>=.16&&
      worldShoulderSpan>=.10&&worldShoulderSpan/prior.worldShoulderSpan<=.82;
    // A cut to a lower, oblique close-up sometimes grows the independently
    // measured face before the shoulders/hips fully settle. Simultaneous
    // lateral and downward relocation, compressed vertical head gap and
    // increased face scale with a modest shoulder span are contradictory
    // to a continuous duck or lateral step. Do not use arm/leg positions.
    const obliqueLowCut=sample.metricExpected&&dt>=50&&dt<=90&&!!nose&&!!prior.nose&&
      centerDelta.y>=.145&&l.y>=.13&&r.y>=.13&&Math.abs(centerDelta.x)>=.085&&
      Math.sign(l.x)===Math.sign(centerDelta.x)&&Math.sign(r.x)===Math.sign(centerDelta.x)&&
      nose.y-prior.nose.y>=.175&&Math.abs(nose.x-prior.nose.x)>=.09&&
      prevHeadGap>=.075&&headGap>=.025&&headGap<=.065&&headGap<=prevHeadGap*.68&&
      spanRatio>=.95&&spanRatio<=1.35&&faceWidthRatio>=1.60&&faceHeightRatio>=1.25&&
      !!worldShoulderSpan&&!!prior.worldShoulderSpan&&worldShoulderSpan/prior.worldShoulderSpan>=.72&&
      worldShoulderSpan/prior.worldShoulderSpan<=.96;
    return relocation||resize||closeCut||compressedCut||obliqueLowCut?'relocation':null;
  }
}
