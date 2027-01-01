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

/** Close, near-horizontal phantom torso: both coordinate streams report
 * a strongly foreshortened body axis, the face and shoulder widths are
 * too collapsed relative to the projected torso, and an arm and shoe
 * are independently unreliable. All evidence is from the actual sample.
 * A cropped ankle or side-profile alone is never sufficient. */
export function unsupportedCloseHorizontalTorso(sample:PoseSample,continuation=false):boolean{
  const j=sample.joints,w=sample.worldJoints,a=sample.imageAspect;
  if(!sample.metricExpected||!w||!a||!Number.isFinite(a)||a<.4||a>3)return false;
  const trusted=(n:JointName)=>{
    const x=j[n],y=w[n];return !!x&&!!y&&Number.isFinite(x.confidence)&&Number.isFinite(y.confidence)&&
      x.confidence>=.70&&y.confidence>=.70&&finite(x.raw)&&finite(y.raw)&&
      x.raw.x>.015&&x.raw.x<.985&&x.raw.y>.015&&x.raw.y<.985;
  };
  if(![...torso,'nose','left_eye','right_eye'].every(n=>trusted(n as JointName)))return false;
  const s=midpoint(j.left_shoulder.raw,j.right_shoulder.raw),h=midpoint(j.left_hip.raw,j.right_hip.raw);
  const sm=midpoint(w.left_shoulder.raw,w.right_shoulder.raw),hm=midpoint(w.left_hip.raw,w.right_hip.raw);
  const t=Math.hypot((h.x-s.x)*a,h.y-s.y),tm=Math.hypot(hm.x-sm.x,hm.y-sm.y,hm.z-sm.z);
  if(t<(continuation?.38:.35)||t>.80||tm<.27||tm>.72||
    Math.abs(h.y-s.y)>(continuation?.38:.37)*t||Math.abs(hm.y-sm.y)>(continuation?.38:.36)*tm)return false;
  const dist=(p:Vec3,q:Vec3)=>Math.hypot((p.x-q.x)*a,p.y-q.y);
  const sh=dist(j.left_shoulder.raw,j.right_shoulder.raw);
  const eye=dist(j.left_eye.raw,j.right_eye.raw);
  const sl=w.left_shoulder.raw,sr=w.right_shoulder.raw;
  const sw=Math.hypot(sl.x-sr.x,sl.y-sr.y,sl.z-sr.z);

  const low=(n:JointName,limit:number)=>{
    const x=j[n],y=w[n];return !!x&&!!y&&Number.isFinite(x.confidence)&&Number.isFinite(y.confidence)&&
      x.confidence<=limit&&y.confidence<=limit;
  };
  // This particular close-up failure still has one reasonably measured
  // shoe. Two uniformly absent shoes occur in other legitimate crops
  // and cannot establish this proof.
  const shoeObserved=sides.some(side=>(['ankle','heel','foot'] as const).some(part=>{
    const n=`${side}_${part}` as JointName,x=j[n],y=w[n];
    return !!x&&!!y&&Number.isFinite(x.confidence)&&Number.isFinite(y.confidence)&&x.confidence>=.34&&y.confidence>=.34&&finite(x.raw)&&finite(y.raw);
  }));
  if(!shoeObserved)return false;
  const weakElbow=sides.some(side=>low(`${side}_elbow`,.30));
  const forwardSlant=h.y-s.y>=.12*t&&hm.y-sm.y>=.10*tm;
  // Distinguish nearly flat/inverted geometry from a real close arm
  // adjustment: require a weak elbow and tighter facial projection.
  const flatEvidence=weakElbow&&eye<=(continuation?.105:.045)*t;
  if(!forwardSlant&&!flatEvidence)return false;
  const weakShoe=(limit:number)=>sides.some(side=>(['ankle','heel','foot'] as const).every(part=>low(`${side}_${part}`,limit)));
  // A particularly unreliable wrist, tiny face and narrow image shoulders
  // can prove the same invalid view even before the world shoulders collapse.
  const weakFarArm=sides.some(side=>low(`${side}_wrist`,.20));
  const early=sh<=.23*t&&eye<=.04*t&&sw<=.57*tm&&weakFarArm&&weakShoe(.48)&&h.y-s.y>.20*t&&hm.y-sm.y>.20*tm;
  // During the roll the direction tips below horizontal. Both wrists are
  // now unreliable and facial projection remains extremely small: this
  // is stronger evidence than a single cropped supporting foot.
  const tipped=t>=.38&&h.y<s.y&&hm.y<sm.y&&sh<=.47*t&&eye<=.05*t&&sw<=.58*tm&&
    weakElbow&&sides.every(side=>low(`${side}_wrist`,.50))&&weakShoe(.50);
  const narrow=sh<=(continuation?.47:.23)*t&&eye<=(continuation?.105:.055)*t&&sw<=(continuation?.58:.45)*tm&&
    sides.some(side=>low(`${side}_wrist`,.50))&&weakShoe(continuation?.55:.48);
  return early||tipped||narrow;
}

/** Full mode cannot establish a standing camera view from a close
 * head-to-hip portrait with neither shoe visible. Require a measured
 * large upright torso, head at the top edge and both ankle/heel/toe
 * streams weak at the bottom. A single occluded leg, a distant user, or
 * a temporary crouch with a reliable shoe is not the same contradiction. */
export function unsupportedCloseFootCrop(sample:PoseSample):boolean{
  const j=sample.joints,w=sample.worldJoints,a=sample.imageAspect;
  if(!sample.metricExpected||!w||!a||!Number.isFinite(a)||a<.4||a>3)return false;
  const trusted=(n:JointName)=>{
    const x=j[n],y=w[n];return !!x&&!!y&&Number.isFinite(x.confidence)&&Number.isFinite(y.confidence)&&
      x.confidence>=.80&&y.confidence>=.80&&finite(x.raw)&&finite(y.raw)&&
      x.raw.x>.015&&x.raw.x<.985&&x.raw.y>.015&&x.raw.y<.985;
  };
  if(!torso.every(trusted)||!trusted('nose'))return false;
  const s=midpoint(j.left_shoulder.raw,j.right_shoulder.raw),h=midpoint(j.left_hip.raw,j.right_hip.raw);
  const sm=midpoint(w.left_shoulder.raw,w.right_shoulder.raw),hm=midpoint(w.left_hip.raw,w.right_hip.raw);
  const t=h.y-s.y,tm=Math.hypot(hm.x-sm.x,hm.y-sm.y,hm.z-sm.z);
  const span=Math.hypot((j.left_shoulder.raw.x-j.right_shoulder.raw.x)*a,j.left_shoulder.raw.y-j.right_shoulder.raw.y);
  if(t<.43||t>.67||h.y<.72||j.nose.raw.y>.09||h.y-j.nose.raw.y<.66||span<.35||
      tm<.37||tm>.60||hm.y-sm.y<.58*tm||Math.abs((h.x-s.x)*a)>.35*t)return false;
  // Specifically the detector still asserts knee observations despite
  // a close portrait crop (the lower limbs cannot corroborate them).
  // Purely weak-leg silhouettes have a separate tracking lifecycle;
  // abruptly resetting those on a fluctuating scale can manufacture an
  // arm motion on re-entry, so keep their existing treatment.
  const knees=sides.map(side=>{const k=`${side}_knee` as JointName,x=j[k],y=w[k];
    return x&&y&&finite(x.raw)&&finite(y.raw)&&Number.isFinite(x.confidence)&&Number.isFinite(y.confidence)
      ?Math.min(x.confidence,y.confidence):0;});
  if(Math.min(...knees)<.48||Math.max(...knees)<.78)return false;
  return sides.every(side=>(['ankle','heel','foot'] as const).every(part=>{
    const k=`${side}_${part}` as JointName,x=j[k],y=w[k];
    return !!x&&!!y&&Number.isFinite(x.confidence)&&Number.isFinite(y.confidence)&&finite(x.raw)&&finite(y.raw)&&
      x.confidence<.33&&y.confidence<.33&&x.raw.y>=(part==='foot'?.94:part==='heel'?.83:.85);
  }));
}

/** A genuine deep bent posture may remain visible and the player may still
 * evade, but a weak, single forearm crossing the apparent shoulder line
 * while the torso and head are inverted in both observed coordinate
 * streams is not credible uppercut evidence. Three native sparse frames
 * establish the prior fold. This veto is attack-side-only, not a hard
 * readiness/leg/guard change. */
export function observedInvertedWeakArmLift(frames:readonly PoseSample[],side:'left'|'right'):boolean{
 if(frames.length!==3)return false;
 const other=side==='left'?'right':'left';
 for(let i=0;i<frames.length;i++){
  const f=frames[i],j=f.joints,w=f.worldJoints,a=f.imageAspect;
  if(!f.metricExpected||!w||!a||a<1.2||a>1.5||f.observationTimeInvalid||!Number.isFinite(f.observationTime))return false;
  if(i){const dt=f.observationTime!-frames[i-1].observationTime!,wall=f.timestamp-frames[i-1].timestamp;
   if(dt<119||dt>131||wall<95||wall>155||Math.abs(wall-dt)>32)return false;}
  const trust=(n:JointName)=>{const p=j[n],q=w[n];return !!p&&!!q&&finite(p.raw)&&finite(q.raw)&&p.confidence>=.90&&q.confidence>=.90&&p.raw.x>.015&&p.raw.x<.985&&p.raw.y>.015&&p.raw.y<.985;};
  if(!torso.every(trust)||!trust('nose'))return false;
  const weak=(n:JointName,lo:number,hi:number)=>{const p=j[n],q=w[n];return !!p&&!!q&&finite(p.raw)&&finite(q.raw)&&Number.isFinite(p.confidence)&&Number.isFinite(q.confidence)&&p.confidence>=lo&&q.confidence>=lo&&p.confidence<=hi&&q.confidence<=hi;};
  if(!weak(`${side}_wrist`,.43,.66)||!weak(`${side}_elbow`,.43,.66)||!weak(`${other}_wrist`,0,.35)||!weak(`${other}_elbow`,0,.35))return false;
  const s=midpoint(j.left_shoulder.raw,j.right_shoulder.raw),h=midpoint(j.left_hip.raw,j.right_hip.raw);
  const sm=midpoint(w.left_shoulder.raw,w.right_shoulder.raw),hm=midpoint(w.left_hip.raw,w.right_hip.raw);
  const span=Math.hypot((j.left_shoulder.raw.x-j.right_shoulder.raw.x)*a,j.left_shoulder.raw.y-j.right_shoulder.raw.y);
  if(span<.052||span>.095||s.y-h.y<.082||s.y-h.y>.16||j.nose.raw.y-h.y<.105||j.nose.raw.y-s.y<.012||
     sm.y-hm.y<.24||sm.y-hm.y>.48||w.nose.raw.y-hm.y<.27||w.nose.raw.y-sm.y<.012)return false;
 }
 const rel=(f:PoseSample)=>f.joints[`${side}_wrist`].raw.y-f.joints[`${side}_shoulder`].raw.y;
 return rel(frames[0])>=.035&&rel(frames[1])>=.045&&rel(frames[2])<=-.025&&rel(frames[1])-rel(frames[2])>=.09;
}
