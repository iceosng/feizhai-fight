import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {JointName,Vec3} from '../../core/types';

const sides=['left','right'] as const;
const torso=['left_shoulder','right_shoulder','left_hip','right_hip'] as const;
const finite=(v:Vec3)=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
const midpoint=(a:Vec3,b:Vec3):Vec3=>({x:(a.x+b.x)*.5,y:(a.y+b.y)*.5,z:(a.z+b.z)*.5});

/** A full-camera pose with separately measured inverted torso directions
 * in both image and world, collapsed shoulders and neither a reliable wrist nor leg endpoint, is not credible
 * standing combat input. This is a narrow hard admission veto, not a
 * generic posture or camera-distance threshold. Confident crouching,
 * temporary one-leg crops, well-tracked wrists, or a seated upper-camera user are unaffected.
 * The measurements cannot identify whether it is a real inverted person
 * or a model hallucination; neither should drive standing combat. */
export function unsupportedInvertedTorso(sample:PoseSample):boolean{
  const w=sample.worldJoints,j=sample.joints,a=sample.imageAspect;
  if(!sample.metricExpected||!w||!a||!Number.isFinite(a)||a<.4||a>3)return false;
  const trusted=(n:JointName)=>{
    const x=j[n],y=w[n];
    return !!x&&!!y&&Number.isFinite(x.confidence)&&Number.isFinite(y.confidence)&&
      x.confidence>=.80&&y.confidence>=.80&&finite(x.raw)&&finite(y.raw)&&
      x.raw.x>.015&&x.raw.x<.985&&x.raw.y>.015&&x.raw.y<.985;
  };
  if(!torso.every(trusted)||!trusted('nose'))return false;
  const s=midpoint(j.left_shoulder.raw,j.right_shoulder.raw),h=midpoint(j.left_hip.raw,j.right_hip.raw);
  const sm=midpoint(w.left_shoulder.raw,w.right_shoulder.raw),hm=midpoint(w.left_hip.raw,w.right_hip.raw);
  const t=Math.hypot((h.x-s.x)*a,h.y-s.y),tm=Math.hypot(hm.x-sm.x,hm.y-sm.y,hm.z-sm.z);
  // A very large projected torso or steep fold can be a genuinely
  // close camera view. Do not use the medium-scale phantom proof there.
  if(t<.08||t>.37||tm<.28||tm>.70||h.y-s.y>-.12*t||h.y-s.y<-.80*t||hm.y-sm.y>-.10*tm)return false;
  // In a strong inversion, a hanging head below the shoulders can be
  // coherent real anatomy. Require the suspicious high-head ordering in
  // both coordinate representations instead of blocking that real bend.
  if(h.y-s.y<-.50*t&&(j.nose.raw.y>s.y+.05*t||w.nose.raw.y>sm.y+.05*tm))return false;
  // The reported shoulders are also collapsed relative to the torso.
  // Preserve an actual broad torso or an extreme vertical fold; these
  // can occur during real crouches, burpees and floor exercises.
  const shSpan=Math.hypot((j.left_shoulder.raw.x-j.right_shoulder.raw.x)*a,
    j.left_shoulder.raw.y-j.right_shoulder.raw.y);
  if(shSpan>.45*t)return false;
  // Both shoes must be unobserved, not simply one cropped ankle.
  // Any confidently observed ankle, heel or toe in either stream defeats
  // this particular hallucination proof, even if another is occluded.
  const absent=(n:JointName,threshold=.53)=>{
    const x=j[n],y=w[n];
    return !!x&&!!y&&Number.isFinite(x.confidence)&&Number.isFinite(y.confidence)&&
      x.confidence<threshold&&y.confidence<threshold;
  };
  return sides.every(side=>absent(`${side}_wrist`,.50)&&(['ankle','heel','foot'] as const).every(part=>absent(`${side}_${part}`)));
}
