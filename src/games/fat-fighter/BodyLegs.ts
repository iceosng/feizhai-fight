import {ElevatedSupportKnee} from './ElevatedSupportKnee';
import {OrdinarySupportEvidence} from './OrdinarySupportEvidence';
import {SupineKneeEvidence} from './SupineKneeEvidence';
import {SplitStepJumpEvidence} from './SplitStepJumpEvidence';
import {BilateralTuckEvidence} from './BilateralTuckEvidence';
import {CrescentSweepEvidence} from './CrescentSweepEvidence';
import {AirborneLaunchEvidence} from './AirborneLaunchEvidence';
import type { PoseSample } from '../../core/runtime/HumanRuntime';
import type { GameEvent, JointName } from '../../core/types';

export const BODY_SIDES = ['left', 'right'] as const;
type Side = typeof BODY_SIDES[number];

export function bodyPointVisible(joint: PoseSample['joints'][JointName], min: number): boolean {
  const { confidence, raw } = joint;
  return Number.isFinite(confidence) && confidence >= min && raw.x > 0.015 && raw.x < 0.985
    && raw.y > 0.015 && raw.y < 0.985 && Number.isFinite(raw.z);
}

type Foot = { y: number; x: number; z: number; ky: number; kz: number };
type Pose = Record<Side, Foot> & { hipY: number; sy: number };
type Phase = { at: number; samples: number; fired: boolean };
type JumpFoot={toe:{x:number;y:number};heel:{x:number;y:number}};
type JumpFrame={at:number;hip:number;feet:[number,number];spread:number;knees:[number,number];legReach:number;torso?:number;sourceAt?:number;sourceInvalid?:boolean;contacts?:[JumpFoot,JumpFoot]};
/** Both ankles can appear to rise as the stance pivots and the landmark
 * left/right assignment changes. A foot is still in contact if the
 * actual visible toe/heel pair stays near the prior floor location
 * while the other foot sweeps in and the stance width collapses.
 * This only vetoes a jump; it cannot award a kick or infer a foot. */
export function plantedPivotJumpVeto(frame:JumpFrame,history:readonly JumpFrame[],scale:number){
  if(!frame.contacts||frame.sourceInvalid||!Number.isFinite(scale)||scale<=0)return false;
  const match=(a:JumpFoot,b:JumpFoot)=>
    Math.abs(a.toe.x-b.toe.x)<=.09*scale&&Math.abs(a.heel.x-b.heel.x)<=.13*scale&&
    Math.abs(a.toe.y-b.toe.y)<=.12*scale&&Math.abs(a.heel.y-b.heel.y)<=.125*scale;
  for(let i=0;i<history.length-1;i++){
    const p=history[i],mid=history[i+1];
    const dt=frame.at-p.at,adj=mid.at-p.at;
    if(!p.contacts||!mid.contacts||p.sourceInvalid||mid.sourceInvalid||dt<65||dt>186||
      adj<15||adj>70||frame.at-mid.at<15)continue;
    const has=frame.sourceAt!==undefined;
    if((p.sourceAt!==undefined)!==has||(mid.sourceAt!==undefined)!==has)continue;
    if(has){
      const sourceSpan=frame.sourceAt!-p.sourceAt!,sourceAdj=mid.sourceAt!-p.sourceAt!;
      if(!Number.isFinite(sourceSpan)||!Number.isFinite(sourceAdj)||sourceSpan<65||sourceSpan>160||
        sourceAdj<20||sourceAdj>65||sourceSpan-sourceAdj<20||
        Math.abs(sourceSpan-dt)>35||Math.abs(sourceAdj-adj)>35)continue;
    }
    const startSpan=Math.abs(p.contacts[0].toe.x-p.contacts[1].toe.x),
      endSpan=Math.abs(frame.contacts[0].toe.x-frame.contacts[1].toe.x);
    if(startSpan-endSpan<.30*scale||endSpan>startSpan*.60||endSpan>.42*scale)continue;
    for(let a=0;a<2;a++)for(let b=0;b<2;b++){
      const before=p.contacts[a],now=frame.contacts[b],sweep=Math.abs(p.contacts[1-a].toe.x-frame.contacts[1-b].toe.x);
      if(dt<=160&&p.spread-frame.spread>=.55&&frame.spread<=p.spread*.70&&
        match(before,now)&&mid.contacts.some(m=>match(m,now))&&sweep>=.35*scale)return true;
      // A pivot may lift the heel while the visible toe remains in
      // contact. Require the actual source clock, an independently
      // observed toe location in the adjacent sample, a strong heel
      // rise relative to toe lift, and the same very narrow final
      // stance. This is not a general low-jump or camera-motion veto.
      const toeRise=before.toe.y-now.toe.y,heelRise=before.heel.y-now.heel.y;
      const toeNear=(x:JumpFoot,y:JumpFoot)=>
        Math.abs(x.toe.x-y.toe.x)<=.18*scale&&Math.abs(x.toe.y-y.toe.y)<=.145*scale&&
        Math.abs(x.heel.x-y.heel.x)<=.13*scale;
      if(has&&p.spread-frame.spread>=.23&&frame.spread<=p.spread*.82&&
        toeNear(before,now)&&mid.contacts.some(m=>toeNear(m,now)&&toeNear(before,m))&&
        heelRise>=.18*scale&&heelRise<=.40*scale&&heelRise-toeRise>=.12*scale&&
        sweep>=.30*scale)return true;
    }
  }
  return false;
}


/** A narrowly observed turn with feet merging in projection is ambiguous, not
 * bilateral flight. Two earlier source shoes must independently show a
 * planted contact and the opposite shoe must be approaching it. The final
 * overlapping shoes may have swapped association. Only use source cadence;
 * never infer missing contacts or award an attack from this proof. */
export function observedCrossingStepJumpVeto(frame:JumpFrame,history:readonly JumpFrame[],scale:number){
 const valid=(f:JumpFrame)=>!!f.contacts&&!f.sourceInvalid&&[f.sourceAt,f.at,f.hip,f.spread,f.legReach,...f.feet,...f.knees,...f.contacts.flatMap(c=>[c.toe.x,c.toe.y,c.heel.x,c.heel.y])].every(Number.isFinite);
 if(!frame.contacts||!valid(frame)||!Number.isFinite(scale)||scale<=0||frame.spread>.70||frame.knees.some(x=>x<125))return false;
 for(let i=0;i<history.length-1;i++){
  const p=history[i],m=history[i+1];
  if(!p.contacts||!m.contacts||!valid(p)||!valid(m))continue;
  const dt=frame.sourceAt!-p.sourceAt!,adj=m.sourceAt!-p.sourceAt!,wall=frame.at-p.at;
  if(wall<=0||m.at<=p.at||m.at>=frame.at)continue;
  if(dt<95||dt>170||adj<25||adj>75||Math.abs(wall-dt)>35||Math.abs(m.at-p.at-adj)>35||p.spread<1.8||p.spread-frame.spread<1.35||frame.spread>p.spread*.30)continue;
  const sep=(f:JumpFrame)=>Math.abs(f.contacts![0].toe.x-f.contacts![1].toe.x);
  if(sep(p)<.60*scale||sep(frame)>.16*scale||sep(frame)>sep(p)*.22)continue;
  for(let s=0;s<2;s++){
   const a=p.contacts[s],b=m.contacts[s],x=p.contacts[1-s],y=m.contacts[1-s];
   const close=(u:JumpFoot,v:JumpFoot)=>Math.abs(u.toe.x-v.toe.x)<=.045*scale&&Math.abs(u.toe.y-v.toe.y)<=.04*scale&&Math.abs(u.heel.x-v.heel.x)<=.05*scale&&Math.abs(u.heel.y-v.heel.y)<=.05*scale;
   if(!close(a,b)||Math.abs(x.toe.x-a.toe.x)-Math.abs(y.toe.x-b.toe.x)<.04*scale)continue;
   const match=frame.contacts.some(c=>{const dx=Math.abs(c.toe.x-b.toe.x)/scale,dy=Math.abs(c.toe.y-b.toe.y)/scale;return dx<=.33&&dy<=.31&&(dx<=.10||dy<=.10);});
   if(match&&frame.contacts.every(c=>Math.abs(c.toe.x-a.toe.x)<.44*scale))return true;
  }
 }
 return false;
}

/** An ordinary opening step can appear as a bilateral ankle rise when
 * the camera or subject moves. Only veto when a measured same-side shoe
 * stays nearly fixed in all three consecutive source observations while
 * its opposite visibly opens outward and lifts. Never use lateral motion
 * by itself, or infer contact from a missing heel/toe. */
function observedOpeningStepProof(frame:JumpFrame,history:readonly JumpFrame[],scale:number):number|undefined{
  const frames=[...history.slice(-2),frame];
  if(frames.length!==3||!Number.isFinite(scale)||scale<=0||
    frames.some((f,i)=>!f.contacts||f.sourceInvalid||!Number.isFinite(f.sourceAt)||
      !Number.isFinite(f.at)||!Number.isFinite(f.hip)||!Number.isFinite(f.spread)||
      !f.knees.every(Number.isFinite)||!f.feet.every(Number.isFinite)||
      f.contacts.some(c=>![c.toe.x,c.toe.y,c.heel.x,c.heel.y].every(Number.isFinite))||
      i>0&&(f.sourceAt!-frames[i-1].sourceAt!<25||f.sourceAt!-frames[i-1].sourceAt!>55||
        f.at-frames[i-1].at<15||f.at-frames[i-1].at>75||
        Math.abs(f.at-frames[i-1].at-(f.sourceAt!-frames[i-1].sourceAt!))>30)))return undefined;
  const [p,,e]=frames,sep=(f:JumpFrame)=>Math.abs(f.contacts![0].toe.x-f.contacts![1].toe.x);
  if(e.sourceAt!-p.sourceAt!<70||e.sourceAt!-p.sourceAt!>110||
    e.spread-p.spread<.35||e.spread<p.spread*1.40||sep(e)-sep(p)<.20*scale||
    sep(e)<.48*scale||p.hip-e.hip<.08*scale||e.knees.some(a=>a<145))return undefined;
  const span=(xs:number[])=>Math.max(...xs)-Math.min(...xs);
  for(let s=0;s<2;s++){
    const o=1-s,shoe=frames.map(f=>f.contacts![s]),a=p.contacts![o],b=e.contacts![o];
    if(e.knees[s]<155||span(shoe.map(v=>v.toe.x))>.075*scale||span(shoe.map(v=>v.toe.y))>.05*scale||
      span(shoe.map(v=>v.heel.x))>.13*scale||span(shoe.map(v=>v.heel.y))>.06*scale||
      span(frames.map(f=>f.feet[s]))>.065*scale)continue;
    const direction=Math.sign(a.toe.x-p.contacts![s].toe.x);
    if(direction!==0&&(b.toe.x-a.toe.x)*direction>=.20*scale&&
      (b.heel.x-a.heel.x)*direction>=.06*scale&&a.toe.y-b.toe.y>=.12*scale&&
      a.heel.y-b.heel.y>=.06*scale&&p.feet[o]-e.feet[o]>=.08*scale)return s;
  }
  return undefined;
}

/** Continue the same measured shoe-supported step for just the next
 * actual sample, if the shoe still contacts the same image location and
 * neither the support nor the swinging foot begins a new upward motion.
 * No cooldown or synthetic state is consumed. */
export function observedOpeningStepJumpVeto(frame:JumpFrame,history:readonly JumpFrame[],scale:number){
  if(observedOpeningStepProof(frame,history,scale)!==undefined)return true;
  const last=history[history.length-1];
  if(!last||!frame.contacts||!last.contacts||frame.sourceInvalid||!Number.isFinite(frame.sourceAt)||
    !Number.isFinite(frame.at)||!Number.isFinite(last.at)||!Number.isFinite(last.sourceAt)||
    frame.sourceAt!-last.sourceAt!<25||frame.sourceAt!-last.sourceAt!>55||
    frame.at-last.at<12||frame.at-last.at>75||
    Math.abs(frame.at-last.at-(frame.sourceAt!-last.sourceAt!))>30)return false;
  const support=observedOpeningStepProof(last,history.slice(0,-1),scale);
  if(support===undefined)return false;
  const s=last.contacts[support],e=frame.contacts[support],other=1-support;
  return [e.toe.x,e.toe.y,e.heel.x,e.heel.y,frame.hip,...frame.feet].every(Number.isFinite)&&
    Math.abs(e.toe.x-s.toe.x)<=.075*scale&&Math.abs(e.toe.y-s.toe.y)<=.05*scale&&
    Math.abs(e.heel.x-s.heel.x)<=.075*scale&&Math.abs(e.heel.y-s.heel.y)<=.05*scale&&
    Math.abs(frame.feet[support]-last.feet[support])<=.05*scale&&
    last.feet[other]-frame.feet[other]<=.045*scale&&
    last.hip-frame.hip<=.045*scale;
}

/** A sudden projected torso expansion while the shoes stay at the
 * preceding floor is not evidence of flight. Only veto the small-jump
 * route after three real, closely spaced observations with a planted toe
 * and simultaneous knee folding; never infer a hidden shoe. */
export function abruptPlantedScaleJumpVeto(frame:JumpFrame,history:readonly JumpFrame[],scale:number){
  const h=history.slice(-3),last=h[2];
  if(h.length!==3||!frame.contacts||!Number.isFinite(scale)||scale<=0||
    !Number.isFinite(frame.torso)||!Number.isFinite(frame.at)||!Number.isFinite(frame.hip)||
    h.some(f=>!f.contacts||!Number.isFinite(f.torso)||!Number.isFinite(f.hip)||f.sourceInvalid)||
    frame.sourceInvalid||!Number.isFinite(frame.sourceAt)||
    frame.torso!<1.20*last.torso!||frame.torso!<1.17*scale||
    h.some((f,i)=>!Number.isFinite(f.sourceAt)||!Number.isFinite(f.at)||
      (i>0&&(f.sourceAt!-h[i-1].sourceAt!<25||f.sourceAt!-h[i-1].sourceAt!>55||
      f.at-h[i-1].at<12||f.at-h[i-1].at>75||
      Math.abs(f.at-h[i-1].at-(f.sourceAt!-h[i-1].sourceAt!))>30)))||
    frame.sourceAt!-last.sourceAt!<25||frame.sourceAt!-last.sourceAt!>55||
    frame.at-last.at<12||frame.at-last.at>75||
    Math.abs(frame.at-last.at-(frame.sourceAt!-last.sourceAt!))>30||
    last.hip-frame.hip<.18*scale||
    frame.knees.some((k,i)=>!Number.isFinite(k)||k>100||last.knees[i]-k<15)||
    h[2].hip-h[0].hip<.02*scale)return false;
  // Ankle landmarks can rise slightly at a planted toe. Check both
  // measured shoes, including heel displacement, not just the ankles.
  const near=(a:number,b:number,ratio:number)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=ratio*scale;
  return frame.contacts.every((shoe,i)=>h.every(p=>near(p.contacts![i].toe.y,shoe.toe.y,.10)&&
    near(p.contacts![i].toe.x,shoe.toe.x,.14)&&near(p.contacts![i].heel.y,shoe.heel.y,.13)&&
    near(p.contacts![i].heel.x,shoe.heel.x,.14)))&&
    frame.contacts.some((shoe,i)=>h.every(p=>near(p.contacts![i].toe.y,shoe.toe.y,.025)));
}

type MetricLift = {side:Side; measuredSide:Side; at:number; minAngle:number; minProjected:number; dualExtensionSamples:number; flexFootY:number; samples:number; fired:boolean; highSince?:number; support:{x:number;y:number};before:MetricFootFrame[]; kicked?:{at:number;bend:number;projected:number;ankle:number;screenY:number}; rechamber?:{at:number;lastAt:number;samples:number;minAngle:number;minProjected:number;flexFootY:number}; repeatOnly?:boolean};
type MetricFootFrame = {at:number; feet:Record<Side,{x:number;y:number}>};
/** Confirm a high foreshortened kick against an observed bent chamber. */
export function foreshortenedKickProof(a:{bend:number;projected:number;knee:number;ankle:number},
  minAngle:number,minProjected:number,flexFootY:number,ankleScreen:number,kneeScreen:number,torso:number){
  return [a.bend,a.projected,a.knee,a.ankle,minAngle,minProjected,flexFootY,ankleScreen,kneeScreen,torso].every(Number.isFinite)&&
    torso>0&&minAngle<=80&&minProjected<=65&&a.bend>=99&&a.bend-minAngle>=38&&
    a.projected>=95&&a.projected-minProjected>=45&&a.knee<-.2&&a.ankle<0&&
    flexFootY-a.ankle>.45&&ankleScreen<-.10*torso&&kneeScreen<-.22*torso;
}
type FastSideLeg={bend:number;projected:number;knee:number;ankle:number;screenKnee:number;screenAnkle:number;lateral:number;trusted:boolean};
type FastSideFrame={at:number;wallAt?:number;fromSource?:boolean;torso:number;profile:number;feet:Record<Side,{x:number;y:number}>;
  legs:Record<Side,FastSideLeg>;supportVisible:Record<Side,boolean>;
  supportPoints?:Record<Side,{heel:{x:number;y:number};toe:{x:number;y:number}}>;compactGuard?:boolean;
  frontDepth?:Partial<Record<Side,{rawShin:number;rawToe:number;worldShin:number;confidence:number}>>;
  shinDrive?:Partial<Record<Side,{imageX:number;imageY:number;worldX:number;worldY:number;worldZ:number;confidence:number}>>;
  suspension?:{depth:number;hands:Record<Side,{x:number;y:number;offsetX:number;offsetY:number;depth:number;confidence:number}>}};
/** A supported sprinter-row raises a deeply folded leg toward the
 * chest. Metric knee opening alone can arise from monocular reassociation;
 * both projected shins and paired measured handle posture distinguish it
 * from a true extension. No missing wrist or floor contact is inferred. */
/** Resolve an already accepted knee as a frontal kick only with genuine toe and shin drive, never create an additional hit. */
export function observedFrontalToeDriveSubtype(frames:readonly FastSideFrame[],side:Side):boolean{
 if(frames.length!==4||!frames.every(f=>f.fromSource))return false;
 const [p,m,k,e]=frames,other=side==='left'?'right':'left',u=p.torso;
 if(!Number.isFinite(u)||u<.16||u>.23||frames.some((f,i)=>!Number.isFinite(f.at)||!Number.isFinite(f.wallAt)||!Number.isFinite(f.torso)||!Number.isFinite(f.profile)||f.torso<.94*u||f.torso>1.07*u||
   f.profile<.55||f.profile>.68||i>0&&(f.at-frames[i-1].at<78||f.at-frames[i-1].at>90||
   Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))>25)))return false;
 const shoe=p.supportPoints?.[other],foot=p.feet[other];if(!shoe)return false;
 if(!frames.every(f=>{
   const a=f.legs[side],b=f.legs[other],q=f.supportPoints?.[other],z=f.frontDepth?.[side];
   return !!q&&!!z&&a.trusted&&b.trusted&&f.supportVisible[side]&&f.supportVisible[other]&&
    [z.rawShin,z.rawToe,z.worldShin,z.confidence,a.bend,a.projected,a.knee,a.ankle,a.screenKnee,a.screenAnkle,b.bend,b.projected,b.screenAnkle].every(Number.isFinite)&&
    z.confidence>=.80&&b.bend>=145&&b.projected>=145&&b.screenAnkle>=1.48&&
    Math.hypot(f.feet[other].x-foot.x,f.feet[other].y-foot.y)<=.045*u&&
    Math.hypot(q.heel.x-shoe.heel.x,q.heel.y-shoe.heel.y)<=.10*u&&Math.hypot(q.toe.x-shoe.toe.x,q.toe.y-shoe.toe.y)<=.10*u;
 }))return false;
 const a=p.legs[side],b=m.legs[side],c=k.legs[side],d=e.legs[side],z=p.frontDepth![side]!,mid=k.frontDepth![side]!,end=e.frontDepth![side]!;
 return a.bend<=76&&a.projected<=38&&a.knee<=-.30&&a.screenKnee<=-.29&&a.screenAnkle<.74&&
   b.projected>=80&&b.projected-a.projected>=48&&b.bend>=83&&
   c.projected>=98&&c.projected-a.projected>=66&&c.bend-a.bend>=23&&
   d.projected>=85&&d.projected-a.projected>=54&&d.bend>=88&&d.bend<=105&&d.knee<=.05&&
   c.screenKnee<=.08&&d.screenKnee<=.04&&d.screenKnee>=-.12&&d.screenAnkle>=.87&&d.screenAnkle<=1.08&&
   mid.rawShin>=.24&&mid.worldShin>=.18&&mid.rawToe-z.rawToe>=.32&&mid.worldShin-z.worldShin>=.14&&
   end.rawShin>=.10&&end.worldShin>=.09&&end.rawToe-z.rawToe>=.15;
}
export function observedSuspendedKneeFold(frames:readonly FastSideFrame[],side:Side):boolean{
  if(frames.length!==4)return false;
  const [p,m,n,e]=frames,o=side==='left'?'right':'left',u=p.torso,a=frames.map(f=>f.legs[side]),b=frames.map(f=>f.legs[o]);
  if(e.at-p.at<185||e.at-p.at>215||frames.some((f,i)=>!f.fromSource||!Number.isFinite(f.wallAt)||!Number.isFinite(f.at)||
      i>0&&(f.at-frames[i-1].at<55||f.at-frames[i-1].at>79||Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))>35)||
      !f.suspension||![f.torso,f.profile,f.suspension.depth].every(Number.isFinite)||f.torso<.108||f.torso>.137||f.profile<.87||f.profile>1.06||!f.supportVisible[o]||!f.supportPoints||
      f.suspension.depth<.45||f.suspension.depth>.72||
      BODY_SIDES.some(s=>{const h=f.suspension!.hands[s];return ![h.x,h.y,h.confidence,h.offsetX,h.offsetY,h.depth].every(Number.isFinite)||h.confidence<.62||h.confidence>.82||
        Math.abs(h.offsetX)>.43||h.offsetY<-.36||h.offsetY>.13||h.depth>-.55||h.depth<-1.17;})))return false;
  if(a.some(t=>!t.trusted||![t.bend,t.projected,t.knee,t.ankle,t.screenKnee,t.screenAnkle].every(Number.isFinite)||t.projected<17||t.projected>57||t.screenKnee>-.75||t.knee>-.75)||
      b.some(t=>!t.trusted||![t.bend,t.projected,t.screenAnkle].every(Number.isFinite)||t.bend<142||t.projected<150||t.screenAnkle<1.9)||
      frames.some(f=>!BODY_SIDES.every(s=>[f.feet[s].x,f.feet[s].y,f.supportPoints![s].heel.x,f.supportPoints![s].heel.y,f.supportPoints![s].toe.x,f.supportPoints![s].toe.y].every(Number.isFinite))||Math.abs(f.feet[o].x-p.feet[o].x)>.055*u||Math.abs(f.feet[o].y-p.feet[o].y)>.055*u))return false;
  const hp=p.suspension!.hands,he=e.suspension!.hands;
  const pinned=BODY_SIDES.every(s=>Math.abs(he[s].x-hp[s].x)<=.19*u);
  return pinned&&a[0].bend<91&&a[1].bend<98&&a[2].bend<103&&a[3].bend>=117&&a[3].bend<=130&&
    a[3].projected<=55&&a[3].projected-a[0].projected<=32&&
    a[3].screenAnkle-a[3].screenKnee>=0&&a[3].screenAnkle-a[3].screenKnee<=.19&&
    a[0].screenAnkle-a[0].screenKnee>=.62&&a[0].screenAnkle-a[3].screenAnkle>=.85&&
    a[0].ankle-a[3].ankle>=.65&&a[3].ankle<-.95&&
    m.feet[side].y<p.feet[side].y&&n.feet[side].y<m.feet[side].y&&e.feet[side].y<n.feet[side].y;
}
/** Experimental high long-leg cardio kick. No synthetic chamber: the
 * observed active leg is already long while rising from a compact real
 * fist guard. Two high extension observations and planted opposing shoe
 * are required. Keep this distinct from ordinary low unsupported swings. */
/** At a steep side-view of a high leg, a small measured pivot can
 * move the support ankle just beyond the ordinary stability threshold.
 * Require all five actual dual-stream high-leg and shoe observations,
 * a real folded-to-open transition, and bounded heel/toe/ankle transport.
 * Only corroborates an existing unconsumed same-side metric chamber. */
export function observedHighProfilePivotRelease(frames:readonly FastSideFrame[],side:Side):boolean{
 if(frames.length!==5)return false;
 const [p,m,,,e]=frames,o=side==='left'?'right':'left',u=Math.min(...frames.map(f=>f.torso)),a=frames.map(f=>f.legs[side]),b=frames.map(f=>f.legs[o]);
 if(u<.19||u>.24||Math.max(...frames.map(f=>f.torso))>1.13*u||e.at-p.at<220||e.at-p.at>250||Math.abs(e.wallAt!-p.wallAt!-(e.at-p.at))>35||
   frames.slice(1).filter((f,i)=>f.at-frames[i].at<=40).length!==1||
   !frames.every((f,i)=>f.fromSource&&Number.isFinite(f.at)&&Number.isFinite(f.wallAt)&&f.profile>=.13&&f.profile<=.43&&
   (!i||f.at-frames[i-1].at>=29&&f.at-frames[i-1].at<=75&&Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))<=35)&&
   f.supportVisible[o]&&f.supportPoints&&f.legs[side].trusted&&f.legs[o].trusted))return false;
 if(!a.every(v=>v.knee<=-.72&&v.ankle<=-1.0&&v.screenKnee<=-.44&&v.screenAnkle<=-.70&&v.bend>=115&&v.projected>=105)||
    !b.every(v=>v.bend>=155&&v.projected>=155&&v.knee>=1.0&&v.ankle>=1.9&&v.screenAnkle>=1.60)||
    m.legs[side].bend>121||m.legs[side].projected>114||a[4].bend<149||a[4].projected<160||
    a[4].bend-a[1].bend<30||a[4].projected-a[1].projected<45||a[4].lateral*a[0].lateral<=0)return false;
 const sh=p.supportPoints![o],foot=p.feet[o];
 return frames.every(f=>{
   const q=f.supportPoints![o],v=f.feet[o];
   return [q.heel,q.toe,v].every(x=>Number.isFinite(x.x)&&Number.isFinite(x.y))&&
     Math.abs(v.x-foot.x)<=.15*u&&Math.abs(v.y-foot.y)<=.17*u&&
     Math.abs(q.heel.x-sh.heel.x)<=.16*u&&Math.abs(q.heel.y-sh.heel.y)<=.17*u&&
     Math.abs(q.toe.x-sh.toe.x)<=.15*u&&Math.abs(q.toe.y-sh.toe.y)<=.17*u;
 });
}
export function observedLongLegCardioKick(frames:readonly FastSideFrame[],side:Side){
  if(frames.length!==4)return false;
  const [p,q,a,e]=frames,other=side==='left'?'right':'left',u=Math.min(...frames.map(f=>f.torso));
  if(!frames.every((f,i)=>f.fromSource&&Number.isFinite(f.at)&&Number.isFinite(f.wallAt)&&
    f.torso>=.085&&f.torso<=.19&&f.profile>=.65&&f.profile<=1.6&&
    (!i||f.at-frames[i-1].at>=55&&f.at-frames[i-1].at<=78&&f.wallAt!-frames[i-1].wallAt!>=40&&f.wallAt!-frames[i-1].wallAt!<=95&&
      Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))<=30)))return false;
  if(Math.abs(e.wallAt!-p.wallAt!-(e.at-p.at))>35||Math.max(...frames.map(f=>f.torso))>1.75*u)return false;
  if(!p.compactGuard||!q.compactGuard||!frames.every(f=>f.legs[side].trusted&&f.legs[other].trusted&&f.supportVisible[other]&&!!f.supportPoints&&
    f.legs[side].bend>=145&&f.legs[side].projected>=155&&f.legs[other].bend>=135&&f.legs[other].projected>=160&&
    f.legs[other].knee>=.95&&f.legs[other].ankle>=1.9&&f.legs[other].screenAnkle>=1.5
  ))return false;
  const support=p.supportPoints![other],foot=p.feet[other];
  if(!frames.every(f=>[f.feet[other],f.supportPoints![other].heel,f.supportPoints![other].toe].every(k=>Number.isFinite(k.x)&&Number.isFinite(k.y))&&
    Math.abs(f.feet[other].x-foot.x)<=.12*u&&Math.abs(f.feet[other].y-foot.y)<=.18*u&&
    Math.abs(f.supportPoints![other].heel.x-support.heel.x)<=.10*u&&Math.abs(f.supportPoints![other].heel.y-support.heel.y)<=.18*u&&
    Math.abs(f.supportPoints![other].toe.x-support.toe.x)<=.10*u&&Math.abs(f.supportPoints![other].toe.y-support.toe.y)<=.20*u))return false;
  const x=p.legs[side],y=q.legs[side],z=a.legs[side],k=e.legs[side],sign=Math.sign(k.lateral);
  return !!sign&&x.screenAnkle>=.05&&x.ankle>=.15&&y.screenAnkle<=x.screenAnkle&&
    frames.every(f=>f.legs[side].lateral*sign>=1.7)&&
    [z,k].every(f=>f.screenKnee<=-.45&&f.screenAnkle<=-.78&&f.knee<=-.10&&f.ankle<=-.55&&Math.abs(f.lateral)>=2.0)&&
    p.feet[side].y-e.feet[side].y>=1.45*u&&q.feet[side].y-a.feet[side].y>=.5*u&&
    e.feet[side].y<=a.feet[side].y+.07*u;
}
/** A single high measured extension may lie between two folded-return
 * observations. Confirm after the return, not from the isolated apex:
 * visible side-on stance, planted opposite foot, real earlier chamber,
 * dual-stream extension and two observed retracting samples. Missing
 * landmarks or a hard gap cannot contribute to this route. */
export function fastSideKickProof(frames:readonly FastSideFrame[],side:Side){
  if(frames.length<5)return false;
  const peak=frames[frames.length-3],back=frames[frames.length-2],end=frames[frames.length-1];
  const other=side==='left'?'right':'left',a=peak.legs[side],p=peak.feet[other];
  if(a.bend<120||a.projected<114||a.knee>.05||a.ankle>.50||a.screenKnee>.05||a.screenAnkle>.50||Math.abs(a.lateral)<.75)return false;
  if(end.at-peak.at<50||end.at-peak.at>100||frames.some((f,i)=>!Number.isFinite(f.at)||i>0&&(f.at<=frames[i-1].at||f.at-frames[i-1].at>55)))return false;
  if(frames.some(f=>!!f.fromSource!==!!end.fromSource))return false;
  if(end.fromSource){
    if(frames.some((f,i)=>!f.fromSource||!Number.isFinite(f.wallAt)||
      i>0&&(f.wallAt!<=frames[i-1].wallAt!||f.wallAt!-frames[i-1].wallAt!>90)))return false;
    const duration=(end.wallAt??end.at)-(frames[0].wallAt??frames[0].at);
    const sourceDuration=end.at-frames[0].at;
    if(duration<=0||duration>320||Math.abs(duration-sourceDuration)>75)return false;
  }
  if(!frames.every(f=>Number.isFinite(f.torso)&&f.torso>=.095&&f.profile>=.16&&f.profile<=.60&&
    f.legs[side].trusted&&f.legs[other].trusted&&f.supportVisible[other]&&
    [f.feet[other].x,f.feet[other].y,f.legs[side].bend,f.legs[side].projected,f.legs[side].knee,f.legs[side].ankle,f.legs[side].screenKnee,f.legs[side].screenAnkle,f.legs[side].lateral].every(Number.isFinite)&&
    f.legs[other].bend>=135&&f.legs[other].knee>.70&&f.legs[other].ankle>1.5&&f.legs[other].screenAnkle>1.20&&
    Math.abs(f.feet[other].x-p.x)<.18*peak.torso&&Math.abs(f.feet[other].y-p.y)<.24*peak.torso))return false;
  if(Math.max(...frames.map(f=>f.torso))>1.30*Math.min(...frames.map(f=>f.torso)))return false;
  const sign=Math.sign(a.lateral);
  const chamber=frames.slice(0,-3).some(f=>{
    const c=f.legs[side],dt=peak.at-f.at;
    return dt>=55&&dt<=150&&c.bend<=108&&c.projected<=111&&c.screenKnee<.50&&
      a.bend-c.bend>=16&&a.projected-c.projected>=8&&c.ankle-a.ankle>=1.05&&c.screenAnkle-a.screenAnkle>=.65&&
      (a.lateral-c.lateral)*sign>=.82;
  });
  if(!chamber)return false;
  const b=back.legs[side],e=end.legs[side];
  return [b,e].every(r=>r.screenAnkle-a.screenAnkle>=.25&&r.ankle-a.ankle>=.35&&
    (a.lateral-r.lateral)*sign>=.20)&&
    (b.lateral-e.lateral)*sign>=.10&&Math.abs(e.lateral)<Math.abs(a.lateral)*.70;
}

/** An observed high lateral extension may pivot a truly planted
 * supporting foot. Two successive clear extension peaks are required,
 * after the independently measured compact chamber. A slow horizontal
 * drift of the SUPPORT landmark (stable floor-height and each adjacent
 * displacement bounded) is allowed only with strong measured anatomy,
 * never on a step, held knee, missing toe, or one-frame apex. */
export function plantedPivotKickProof(frames:readonly FastSideFrame[],side:Side){
  if(frames.length!==5)return false;
  const other=side==='left'?'right':'left',end=frames[4],peak=frames[3],chamber=frames[0];
  const a=end.legs[side],b=peak.legs[side],c=chamber.legs[side],torso=Math.min(...frames.map(f=>f.torso));
  if(!Number.isFinite(torso)||torso<.065||Math.max(...frames.map(f=>f.torso))>torso*1.20||
    frames.some((f,i)=>!Number.isFinite(f.at)||!!f.fromSource!==!!end.fromSource||i>0&&(f.at-frames[i-1].at<25||f.at-frames[i-1].at>55)))return false;
  if(end.fromSource&&(frames.some((f,i)=>!Number.isFinite(f.wallAt)||i>0&&
    (f.wallAt!-frames[i-1].wallAt!<10||f.wallAt!-frames[i-1].wallAt!>75||
      Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))>30))||
      Math.abs(end.wallAt!-chamber.wallAt!-(end.at-chamber.at))>55))return false;
  if(!frames.every(f=>f.legs[side].trusted&&f.legs[other].trusted&&f.supportVisible[other]&&
    f.legs[other].bend>=130&&f.legs[other].projected>=155&&f.legs[other].knee>=.95&&
    f.legs[other].ankle>=1.85&&f.legs[other].screenAnkle>=1.55))return false;
  const support=frames.map(f=>f.feet[other]);
  if(support.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y))||
    Math.max(...support.map(p=>p.y))-Math.min(...support.map(p=>p.y))>.14*torso||
    Math.max(...support.map(p=>p.x))-Math.min(...support.map(p=>p.x))>.34*torso||
    Math.abs(support[4].x-support[0].x)<.18*torso||
    support.some((p,i)=>i>0&&Math.abs(p.x-support[i-1].x)>.12*torso))return false;
  // Compact actual chamber followed by a strong two-frame side
  // extension in BOTH streams. Use the same anatomical leg and support.
  const high=(x:FastSideLeg)=>x.bend>=138&&x.projected>=145&&x.knee<-.35&&
    x.ankle<-.55&&x.screenKnee<-.50&&x.screenAnkle<-.65&&Math.abs(x.lateral)>=1.55;
  return c.bend<=65&&c.projected<=65&&c.ankle>=.25&&
    c.screenAnkle>=.02&&Math.abs(c.lateral)<.95&&high(b)&&high(a)&&
    Math.sign(a.lateral)===Math.sign(b.lateral)&&c.ankle-a.ankle>=.85&&
    Math.abs(a.lateral-b.lateral)<.30;
}

/** A short lateral game gesture can be measured as a near-horizontal
 * sweep: metric ankle height may flatten while projected knee opening and
 * lateral displacement agree. Require two distinct extension observations
 * and a compact earlier observation with a visibly stable opposite shoe. */
export function lateralSweepKickProof(frames:readonly FastSideFrame[],side:Side,sparse=false){
  if(frames.length<4||frames.length>6)return false;
  if(sparse&&(!frames.every(f=>f.fromSource)||!frames.some((f,i)=>i>0&&f.at-frames[i-1].at>55)))return false;
  const other=side==='left'?'right':'left',end=frames[frames.length-1],peak=frames[frames.length-2],c=frames[0],torso=Math.min(...frames.map(f=>f.torso));
  if(!Number.isFinite(torso)||torso<.10||Math.max(...frames.map(f=>f.torso))>torso*1.15||
    frames.some((f,i)=>!Number.isFinite(f.at)||!!f.fromSource!==!!end.fromSource||
      i>0&&(f.at-frames[i-1].at<25||f.at-frames[i-1].at>(sparse?90:55))))return false;
  if(end.fromSource&&(frames.some((f,i)=>!Number.isFinite(f.wallAt)||i>0&&
    (f.wallAt!-frames[i-1].wallAt!<10||f.wallAt!-frames[i-1].wallAt!>(sparse?110:75)||
     Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))>(sparse?40:30)))||
    Math.abs(end.wallAt!-c.wallAt!-(end.at-c.at))>55))return false;
  if(!frames.every(f=>f.legs[side].trusted&&f.legs[other].trusted&&f.supportVisible[other]&&
    f.legs[other].bend>=145&&f.legs[other].knee>=1.0&&f.legs[other].ankle>=2.0&&
    f.legs[other].screenAnkle>=1.15&&f.supportPoints?.[other]))return false;
  const support=frames.map(f=>f.feet[other]);
  if(support.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y))||
    Math.max(...support.map(p=>p.y))-Math.min(...support.map(p=>p.y))>.085*torso||
    Math.max(...support.map(p=>p.x))-Math.min(...support.map(p=>p.x))>.09*torso)return false;
  // Check BOTH independently visible support shoe points; an ankle that
  // stays in place only due to inferred tracking cannot serve as support.
  const shoe=frames[0].supportPoints![other];
  if(!frames.every(f=>{const q=f.supportPoints![other];return [q.heel,q.toe].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))&&
      Math.abs(q.heel.y-shoe.heel.y)<=.12*torso&&Math.abs(q.toe.y-shoe.toe.y)<=.12*torso&&
      Math.abs(q.heel.x-shoe.heel.x)<=.18*torso&&Math.abs(q.toe.x-shoe.toe.x)<=.18*torso;}))return false;
  const a=end.legs[side],b=peak.legs[side],ch=c.legs[side],sign=Math.sign(a.lateral);
  const high=(x:FastSideLeg)=>x.bend>=(sparse?130:118)&&x.projected>=155&&x.knee<=.30&&
    x.ankle<=(sparse?.90:.85)&&x.screenKnee<=.14&&x.screenAnkle<=(sparse?.47:.45)&&Math.abs(x.lateral)>=1.45;
  if(sparse){
    // Source PTS proof across one actual delivery gap. Do not create
    // a missing observation: require a measured compact frame, a later
    // folding-to-opening frame, and two visible high confirmations.
    const mid=frames[1].legs[side];
    return end.at-c.at>=120&&end.at-c.at<=245&&ch.bend<=75&&ch.projected<=105&&ch.screenKnee<=.05&&ch.screenAnkle>=.46&&
      ch.screenAnkle<=.65&&Math.abs(ch.lateral)<=.65&&high(a)&&a.bend>=140&&high(b)&&sign===Math.sign(b.lateral)&&
      (a.lateral-ch.lateral)*sign>=1.00&&a.bend-ch.bend>=65&&a.projected-ch.projected>=65&&
      mid.bend<=112&&(mid.lateral-ch.lateral)*sign>=.30&&Math.abs(a.lateral-b.lateral)<=.25;
  }
  return ch.bend<=92&&ch.projected<=115&&ch.screenKnee<=.25&&ch.screenAnkle>=.50&&
    Math.abs(ch.lateral)<=.65&&high(a)&&a.bend>=140&&high(b)&&sign===Math.sign(b.lateral)&&
    (a.lateral-ch.lateral)*sign>=.95&&a.bend-ch.bend>=50&&a.projected-ch.projected>=45&&
    ch.screenAnkle-a.screenAnkle>=.18&&Math.abs(a.lateral-b.lateral)<=.28;
}

/** A measured round-sweep game motion differs from a straight lateral
 * extension: the elevated foot travels inward as the body turns, after
 * a real folded chamber. Use the opposite planted heel/toe and the
 * independently observed active heel, toe and ankle trajectory. Only
 * the existing same-side metric chamber can consume this proof. */
/** A slow apparent high knee while both measured shoes remain pinned
 * at their pre-chamber positions is not a new leg drive. Narrowly reject
 * the sustained metric-knee route, not short knees or side kicks. */
export function observedPlantedLungeKnee(frames:readonly FastSideFrame[],side:Side,before:readonly MetricFootFrame[]){
 const n=frames.length;if(n!==5||!before.length||!frames.every(f=>f.fromSource))return false;
 const p=frames[0],e=frames[n-1],other=side==='left'?'right':'left',u=Math.min(...frames.map(f=>f.torso));
 if(!Number.isFinite(u)||u<.14||u>.19||Math.max(...frames.map(f=>f.torso))>1.17*u||
   e.at-p.at<380||e.at-p.at>420||frames.some((f,i)=>!Number.isFinite(f.at)||!Number.isFinite(f.wallAt)||
    i>0&&(f.at-frames[i-1].at<90||f.at-frames[i-1].at>110||Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))>30)))return false;
 if(!frames.every(f=>{const a=f.legs[side],b=f.legs[other],q=f.supportPoints;
  return q&&a.trusted&&b.trusted&&f.supportVisible[side]&&f.supportVisible[other]&&
    [a.bend,a.projected,a.knee,a.screenKnee,b.bend,b.projected,b.screenAnkle].every(Number.isFinite)&&
    a.bend<=75&&a.projected<=75&&a.knee<=.25&&a.screenKnee<=.17&&b.bend>=130&&b.projected>=170&&
    Math.abs(f.feet[other].x-f.feet[side].x)>=.95*u&&f.feet[other].y-f.feet[side].y>=.45*u&&
    BODY_SIDES.every(s=>{const z=q[s],v=p.supportPoints?.[s];return v&&
      Math.hypot(f.feet[s].x-p.feet[s].x,f.feet[s].y-p.feet[s].y)<=.035*u&&
      Math.hypot(z.heel.x-v.heel.x,z.heel.y-v.heel.y)<=.04*u&&
      Math.hypot(z.toe.x-v.toe.x,z.toe.y-v.toe.y)<=.095*u;});
 }))return false;
 return before.some(f=>BODY_SIDES.every(s=>Math.hypot(f.feet[s].x-e.feet[s].x,f.feet[s].y-e.feet[s].y)<=.075*u));
}
/** Mid-cadence side lunge: apparent high knee arises while both actual
 * shoes stay planted, including before the purported lift. The pelvis
 * descends as the oblique knee bends. Consume only a sustained metric
 * knee candidate, never a kick or a short knee drive. */
export function observedMidCadencePlantedLunge(frames:readonly FastSideFrame[],side:Side,before:readonly MetricFootFrame[]){
 const n=frames.length;if(n!==4||!before.length||!frames.every(f=>f.fromSource))return false;
 const p=frames[0],e=frames[n-1],other=side==='left'?'right':'left',u=Math.min(...frames.map(f=>f.torso));
 if(!Number.isFinite(u)||u<.125||u>.147||Math.max(...frames.map(f=>f.torso))>1.12*u||
   e.at-p.at<190||e.at-p.at>215||frames.some((f,i)=>!Number.isFinite(f.at)||!Number.isFinite(f.wallAt)||
    !Number.isFinite(f.profile)||f.profile<.55||f.profile>.87||
    i>0&&(f.at-frames[i-1].at<60||f.at-frames[i-1].at>75||Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))>30)))return false;
 const hip=(f:FastSideFrame)=>f.feet[side].y-f.legs[side].screenAnkle*f.torso;
 if(![hip(p),hip(e)].every(Number.isFinite)||hip(e)-hip(p)<.035*u||hip(e)-hip(p)>.20*u)return false;
 if(!frames.every(f=>{const a=f.legs[side],b=f.legs[other],q=f.supportPoints;
  return q&&a.trusted&&b.trusted&&f.supportVisible[side]&&f.supportVisible[other]&&
    [a.bend,a.projected,a.knee,a.screenKnee,a.screenAnkle,a.lateral,b.bend,b.projected,b.screenAnkle,b.lateral,
      ...BODY_SIDES.flatMap(s=>[f.feet[s].x,f.feet[s].y,q[s].heel.x,q[s].heel.y,q[s].toe.x,q[s].toe.y])].every(Number.isFinite)&&
    a.bend>=58&&a.bend<=96&&a.projected>=58&&a.projected<=90&&a.knee<=.22&&a.screenKnee<=.08&&a.screenAnkle>=.75&&a.screenAnkle<=.92&&
    b.bend>=128&&b.projected>=165&&b.screenAnkle>=1.43&&b.screenAnkle<=1.69&&
    a.lateral*b.lateral<0&&Math.abs(a.lateral)>=.46&&Math.abs(b.lateral)>=.58&&
    Math.abs(f.feet[other].x-f.feet[side].x)>=.87*u&&f.feet[other].y-f.feet[side].y>=.63*u&&
    BODY_SIDES.every(s=>{const z=q[s],v=p.supportPoints?.[s];return v&&
      Math.hypot(f.feet[s].x-p.feet[s].x,f.feet[s].y-p.feet[s].y)<=.071*u&&
      Math.hypot(z.heel.x-v.heel.x,z.heel.y-v.heel.y)<=.045*u&&
      Math.hypot(z.toe.x-v.toe.x,z.toe.y-v.toe.y)<=.045*u;});
 }))return false;
 return before.some(f=>BODY_SIDES.every(s=>Math.hypot(f.feet[s].x-e.feet[s].x,f.feet[s].y-e.feet[s].y)<=.065*u));
}
/** Five true ~100ms observations of a lateral load transfer. Unlike a
 * genuine knee strike both independently measured shoes remain anchored
 * through the apparent high-knee chamber, and the pelvis descends. */
export function observedSparsePlantedLungeLoad(frames:readonly FastSideFrame[],side:Side,before:readonly MetricFootFrame[]){
 if(frames.length!==5||!before.length||!frames.every(f=>f.fromSource))return false;
 const p=frames[0],e=frames[4],other=side==='left'?'right':'left',u=Math.min(...frames.map(f=>f.torso));
 if(!Number.isFinite(u)||u<.130||u>.142||Math.max(...frames.map(f=>f.torso))>1.22*u||
   e.at-p.at<390||e.at-p.at>410||frames.some((f,i)=>!Number.isFinite(f.at)||!Number.isFinite(f.wallAt)||
     !Number.isFinite(f.profile)||f.profile<.54||f.profile>.80||i>0&&(f.at-frames[i-1].at<90||f.at-frames[i-1].at>110||
       Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))>30)))return false;
 const hip=(f:FastSideFrame)=>f.feet[side].y-f.legs[side].screenAnkle*f.torso;
 if(![hip(p),hip(e)].every(Number.isFinite)||hip(e)-hip(p)<.115*u||hip(e)-hip(p)>.24*u||
   p.legs[side].bend-e.legs[side].bend<17||p.legs[side].projected-e.legs[side].projected<17||
   e.legs[side].bend>80||e.legs[side].projected>80)return false;
 if(!frames.every(f=>{const a=f.legs[side],b=f.legs[other],q=f.supportPoints;
  return q&&a.trusted&&b.trusted&&f.supportVisible[side]&&f.supportVisible[other]&&
    [a.bend,a.projected,a.knee,a.screenKnee,a.screenAnkle,a.lateral,b.bend,b.projected,b.screenAnkle,b.lateral,
      ...BODY_SIDES.flatMap(s=>[f.feet[s].x,f.feet[s].y,q[s].heel.x,q[s].heel.y,q[s].toe.x,q[s].toe.y])].every(Number.isFinite)&&
    a.bend>=65&&a.bend<=100&&a.projected>=68&&a.projected<=100&&a.knee<=.33&&a.screenKnee<=.13&&
    a.screenAnkle>=.78&&a.screenAnkle<=.90&&b.bend>=132&&b.projected>=164&&b.screenAnkle>=1.42&&b.screenAnkle<=1.59&&
    a.lateral*b.lateral<0&&Math.abs(a.lateral)>=.45&&Math.abs(b.lateral)>=.39&&
    Math.abs(f.feet[other].x-f.feet[side].x)>=.92*u&&f.feet[other].y-f.feet[side].y>=.63*u&&
    BODY_SIDES.every(s=>{const z=q[s],v=p.supportPoints?.[s];return v&&
      Math.hypot(f.feet[s].x-p.feet[s].x,f.feet[s].y-p.feet[s].y)<=.065*u&&
      Math.hypot(z.heel.x-v.heel.x,z.heel.y-v.heel.y)<=(s===side?.045:.08)*u&&
      Math.hypot(z.toe.x-v.toe.x,z.toe.y-v.toe.y)<=.04*u;});
 }))return false;
 return before.some(f=>BODY_SIDES.every(s=>Math.hypot(f.feet[s].x-e.feet[s].x,f.feet[s].y-e.feet[s].y)<=.072*u));
}
/** Four real source observations of planted lateral loading under sparse
 * or uneven cadence. Accept only anchored bilateral heel/toe observations
 * from the sustained knee route, including the pre-chamber stance. */
export function observedPhasePlantedLunge(frames:readonly FastSideFrame[],side:Side,before:readonly MetricFootFrame[]){
 if(frames.length!==4||!before.length||!frames.every(f=>f.fromSource))return false;
 const p=frames[0],e=frames[3],other=side==='left'?'right':'left',u=Math.min(...frames.map(f=>f.torso));
 const gaps=frames.slice(1).map((f,i)=>f.at-frames[i].at);
 const wall=frames.slice(1).map((f,i)=>f.wallAt!-frames[i].wallAt!);
 const sparse=gaps.every((dt,i)=>dt>=128&&dt<=138&&Math.abs(wall[i]-dt)<=18);
 const mixed=gaps[0]>=90&&gaps[0]<=110&&gaps[1]>=63&&gaps[1]<=72&&gaps[2]>=128&&gaps[2]<=138&&
    wall.every(dt=>dt>=75&&dt<=92)&&gaps[2]-wall[2]>=44&&gaps[2]-wall[2]<=56&&
    Math.abs(gaps[0]-wall[0])<=26&&Math.abs(gaps[1]-wall[1])<=26;
 if(!sparse&&!mixed||!Number.isFinite(u)||u<.135||u>.144||Math.max(...frames.map(f=>f.torso))>(sparse?1.21:1.09)*u||
   frames.some(f=>!Number.isFinite(f.at)||!Number.isFinite(f.wallAt)||!Number.isFinite(f.profile)||f.profile<.54||f.profile>.71))return false;
 const hip=(f:FastSideFrame)=>f.feet[side].y-f.legs[side].screenAnkle*f.torso;
 const rise=hip(e)-hip(p);
 if(!Number.isFinite(rise)||rise<(sparse?.20:.10)*u||rise>(sparse?.25:.15)*u||
   p.legs[side].projected-e.legs[side].projected<(sparse?23:17)||e.legs[side].projected>80||
   e.legs[side].bend>(sparse?82:89)||sparse&&p.legs[side].bend-e.legs[side].bend<17)return false;
 if(!frames.every(f=>{const a=f.legs[side],b=f.legs[other],q=f.supportPoints;
  return q&&a.trusted&&b.trusted&&f.supportVisible[side]&&f.supportVisible[other]&&
    [a.bend,a.projected,a.knee,a.screenKnee,a.screenAnkle,a.lateral,b.bend,b.projected,b.screenAnkle,b.lateral,
      ...BODY_SIDES.flatMap(s=>[f.feet[s].x,f.feet[s].y,q[s].heel.x,q[s].heel.y,q[s].toe.x,q[s].toe.y])].every(Number.isFinite)&&
    a.bend>=(sparse?76:80)&&a.bend<=(sparse?100:90)&&a.projected>=73&&a.projected<=(sparse?104:98)&&
    a.knee<=(sparse?.35:.16)&&a.screenKnee<=(sparse?.18:.03)&&a.screenAnkle>=.78&&a.screenAnkle<=.89&&
    b.bend>=132&&b.projected>=164&&b.screenAnkle>=1.45&&b.screenAnkle<=1.58&&
    a.lateral*b.lateral<0&&Math.abs(a.lateral)>=.47&&Math.abs(b.lateral)>=(sparse?.40:.55)&&
    Math.abs(f.feet[other].x-f.feet[side].x)>=.91*u&&f.feet[other].y-f.feet[side].y>=.65*u&&
    BODY_SIDES.every(s=>{const z=q[s],v=p.supportPoints?.[s];return v&&
      Math.hypot(f.feet[s].x-p.feet[s].x,f.feet[s].y-p.feet[s].y)<=(sparse?.037:.053)*u&&
      Math.hypot(z.heel.x-v.heel.x,z.heel.y-v.heel.y)<=(sparse?.015:.047)*u&&
      Math.hypot(z.toe.x-v.toe.x,z.toe.y-v.toe.y)<=.036*u;});
 }))return false;
 return before.some(f=>BODY_SIDES.every(s=>Math.hypot(f.feet[s].x-e.feet[s].x,f.feet[s].y-e.feet[s].y)<=.048*u));
}
/** A real 10Hz load transfer whose first chamber is still relatively
 * extended. The visible shoes and pre-chamber ankles remain stationary
 * while the pelvis descends; narrowing the leg angle is not a knee hit. */
export function observedGridPlantedLunge(frames:readonly FastSideFrame[],side:Side,before:readonly MetricFootFrame[]){
 if(frames.length!==5||!before.length||!frames.every(f=>f.fromSource))return false;
 const p=frames[0],e=frames[4],other=side==='left'?'right':'left',u=Math.min(...frames.map(f=>f.torso));
 if(!Number.isFinite(u)||u<.132||u>.141||Math.max(...frames.map(f=>f.torso))>1.25*u||
   frames.some((f,i)=>!Number.isFinite(f.at)||!Number.isFinite(f.wallAt)||!Number.isFinite(f.profile)||f.profile<.46||f.profile>.75||
      i>0&&(f.at-frames[i-1].at<97||f.at-frames[i-1].at>104||Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))>25)))return false;
 const hip=(f:FastSideFrame)=>f.feet[side].y-f.legs[side].screenAnkle*f.torso;
 if(!Number.isFinite(hip(e)-hip(p))||hip(e)-hip(p)<.24*u||hip(e)-hip(p)>.30*u||
    p.legs[side].bend-e.legs[side].bend<27||p.legs[side].projected-e.legs[side].projected<30||
    e.legs[side].bend>84||e.legs[side].projected>80)return false;
 if(!frames.every((f,i)=>{const a=f.legs[side],b=f.legs[other],q=f.supportPoints;
  return q&&a.trusted&&b.trusted&&f.supportVisible[side]&&f.supportVisible[other]&&
   [a.bend,a.projected,a.knee,a.screenKnee,a.screenAnkle,a.lateral,b.bend,b.projected,b.screenAnkle,b.lateral,
     ...BODY_SIDES.flatMap(s=>[f.feet[s].x,f.feet[s].y,q[s].heel.x,q[s].heel.y,q[s].toe.x,q[s].toe.y])].every(Number.isFinite)&&
   a.bend>=72&&a.bend<=(i===0?119:94)&&a.projected>=69&&a.projected<=(i===0?119:92)&&
   a.knee<=(i===0?.48:.18)&&a.screenKnee<=(i===0?.28:.03)&&a.screenAnkle>=.74&&a.screenAnkle<=.94&&
   b.bend>=136&&b.projected>=163&&b.screenAnkle>=1.37&&b.screenAnkle<=1.61&&
   a.lateral*b.lateral<0&&Math.abs(a.lateral)>=.49&&Math.abs(b.lateral)>=.33&&
   Math.abs(f.feet[other].x-f.feet[side].x)>=.91*u&&f.feet[other].y-f.feet[side].y>=.65*u&&
   BODY_SIDES.every(s=>{const z=q[s],v=p.supportPoints?.[s];return v&&
     Math.hypot(f.feet[s].x-p.feet[s].x,f.feet[s].y-p.feet[s].y)<=.046*u&&
     Math.hypot(z.heel.x-v.heel.x,z.heel.y-v.heel.y)<=.05*u&&
     Math.hypot(z.toe.x-v.toe.x,z.toe.y-v.toe.y)<=.031*u;});
 }))return false;
 return before.some(f=>BODY_SIDES.every(s=>Math.hypot(f.feet[s].x-e.feet[s].x,f.feet[s].y-e.feet[s].y)<=.052*u));
}
/** A sparse short knee: the actual full-body source contains preparatory
 * lift, compact apex, and first two lowering frames. The opposite shoe
 * remains anchored and the lifted shoe visibly rises, unlike a lunge.
 * No interpolation or inferred supporting foot is sufficient. */
export function observedSparseCompactKnee(frames:readonly FastSideFrame[],side:Side){
 if(frames.length!==6||!frames.every(f=>f.fromSource))return false;
 const [p,m,k,a,b,e]=frames,other=side==='left'?'right':'left',u=p.torso;
 if(!Number.isFinite(u)||u<.20||u>.22||
  frames.some((f,i)=>!Number.isFinite(f.at)||!Number.isFinite(f.wallAt)||!Number.isFinite(f.torso)||f.torso<.83*u||f.torso>1.04*u||
    !Number.isFinite(f.profile)||f.profile<.44||f.profile>.75||i>0&&(f.at-frames[i-1].at<78||f.at-frames[i-1].at>90||
    Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))>22)))return false;
 const shoe=p.supportPoints?.[other],support=p.feet[other];
 if(!shoe||!frames.every(f=>{
   const x=f.legs[side],y=f.legs[other],q=f.supportPoints?.[other],r=f.supportPoints?.[side];
   return q&&r&&x.trusted&&y.trusted&&f.supportVisible[other]&&f.supportVisible[side]&&
     [x.bend,x.projected,x.knee,x.ankle,x.screenKnee,x.screenAnkle,x.lateral,y.bend,y.projected,y.knee,y.screenKnee,y.screenAnkle,
       ...BODY_SIDES.flatMap(s=>[f.feet[s].x,f.feet[s].y,f.supportPoints![s].heel.x,f.supportPoints![s].heel.y,f.supportPoints![s].toe.x,f.supportPoints![s].toe.y])].every(Number.isFinite)&&
     y.bend>=143&&y.projected>=158&&y.knee>=1.10&&y.screenKnee>=.66&&y.screenAnkle>=1.36&&Math.abs(x.lateral)<=.22&&
     Math.hypot(f.feet[other].x-support.x,f.feet[other].y-support.y)<=.05*u&&
     Math.hypot(q.heel.x-shoe.heel.x,q.heel.y-shoe.heel.y)<=.05*u&&Math.hypot(q.toe.x-shoe.toe.x,q.toe.y-shoe.toe.y)<=.05*u;
 }))return false;
 const x=p.legs[side],v=m.legs[side],w=k.legs[side],h=a.legs[side],r=b.legs[side],z=e.legs[side];
 return x.bend>=120&&x.projected>=135&&x.screenKnee>=.55&&v.bend<=105&&v.screenKnee>=.44&&
  w.bend<=80&&w.screenKnee<=.25&&h.bend<=80&&h.projected>=75&&h.projected<=105&&h.knee<=-.07&&h.screenKnee>=-.05&&h.screenKnee<=.045&&
  x.screenKnee-h.screenKnee>=.55&&x.bend-h.bend>=45&&h.ankle<=1.15&&h.screenAnkle<=.93&&
  r.bend<=85&&z.bend<=92&&r.knee<=.10&&z.knee<=.25&&r.screenKnee>h.screenKnee&&z.screenKnee-r.screenKnee>=.09&&
  p.feet[side].y-a.feet[side].y>=.45*u&&p.supportPoints![side].heel.y-a.supportPoints![side].heel.y>=.44*u&&
  p.supportPoints![side].toe.y-a.supportPoints![side].toe.y>=.39*u&&
  e.feet[side].y-a.feet[side].y>=.10*u&&e.feet[side].y-a.feet[side].y<=.16*u&&
  e.supportPoints![side].toe.y-a.supportPoints![side].toe.y>=.08*u;
}
export function observedRoundSweepApproach(frames:readonly FastSideFrame[],side:Side):boolean{
  if(frames.length!==6||!frames.every(f=>f.fromSource))return false;
  const p=frames[0],e=frames[5],other=side==='left'?'right':'left',u=Math.min(...frames.map(f=>f.torso));
  if(!Number.isFinite(u)||u<.155||u>.235||Math.max(...frames.map(f=>f.torso))>1.22*u||
    e.at-p.at<195||e.at-p.at>225||!Number.isFinite(p.profile)||!Number.isFinite(e.profile)||
    p.profile<.48||p.profile>.59||e.profile<.62||e.profile>.72||e.profile-p.profile<.085||
    frames.some((f,i)=>!Number.isFinite(f.at)||!Number.isFinite(f.wallAt)||!Number.isFinite(f.profile)||
      i>0&&(f.at-frames[i-1].at<35||f.at-frames[i-1].at>50||
      f.wallAt!-frames[i-1].wallAt!<12||f.wallAt!-frames[i-1].wallAt!>75||
      Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))>32))||
    Math.abs(e.wallAt!-p.wallAt!-(e.at-p.at))>40)return false;
  const a=frames.map(f=>f.legs[side]),b=frames.map(f=>f.legs[other]);
  if(!frames.every((f,i)=>{const x=a[i],y=b[i],s=f.supportPoints;
    return s&&x.trusted&&y.trusted&&f.supportVisible[side]&&f.supportVisible[other]&&
      [x.bend,x.projected,x.knee,x.ankle,x.screenKnee,x.screenAnkle,x.lateral,y.bend,y.projected,y.knee,y.ankle,y.screenAnkle,
        ...BODY_SIDES.flatMap(k=>[f.feet[k].x,f.feet[k].y,s[k].heel.x,s[k].heel.y,s[k].toe.x,s[k].toe.y])].every(Number.isFinite)&&
      y.bend>=145&&y.projected>=145&&y.knee>=1.15&&y.ankle>=2.20&&y.screenAnkle>=1.60&&
      s[other].toe.y-s[side].toe.y>=.65*u;
  }))return false;
  const support=p.supportPoints![other],foot=p.feet[other],dir=-Math.sign(a[0].lateral);
  if(!dir||!frames.every(f=>{const z=f.supportPoints![other];return Math.abs(f.feet[other].x-foot.x)<=.045*u&&
      Math.abs(f.feet[other].y-foot.y)<=.05*u&&Math.abs(z.heel.x-support.heel.x)<=.08*u&&Math.abs(z.heel.y-support.heel.y)<=.065*u&&
      Math.abs(z.toe.x-support.toe.x)<=.105*u&&Math.abs(z.toe.y-support.toe.y)<=.065*u;}))return false;
  const initial=a[0],last=a[5],fold=a[3];
  if(a.some(t=>t.lateral*dir>=0)||a.slice(0,3).some(t=>Math.abs(t.lateral)<.86)||
    Math.abs(last.lateral)>.68||(last.lateral-initial.lateral)*dir<.30||initial.screenAnkle<.76||last.screenAnkle>.64||
    initial.screenAnkle-last.screenAnkle<.20||last.screenKnee>.33||last.knee>.49||last.ankle>.84||
    fold.bend>109||fold.projected>112||last.bend<112||last.projected<130||
    last.bend-fold.bend<10||last.projected-fold.projected<21)return false;
  const sp=p.supportPoints![side],se=e.supportPoints![side],dx=(e.feet[side].x-p.feet[side].x)*dir/u;
  const hx=(se.heel.x-sp.heel.x)*dir/u,tx=(se.toe.x-sp.toe.x)*dir/u;
  return dx>=.29&&dx<=.73&&hx>=.30&&hx<=.82&&tx>=.38&&tx<=.95&&
    p.feet[side].y-e.feet[side].y>=.36*u&&sp.heel.y-se.heel.y>=.40*u&&sp.toe.y-se.toe.y>=.50*u&&
    frames.every((f,i)=>!i||Math.abs(f.feet[side].x-frames[i-1].feet[side].x)<=.26*u&&
      Math.abs(f.feet[side].y-frames[i-1].feet[side].y)<=.37*u);
}

/** The same game round-sweep gesture delivered at genuine 12Hz:
 * four measured foot/leg observations, a planted counterpart, body
 * rotation, and a projected opening after the outward folded phase.
 * Strong projected opening plus independent foot lift can establish the
 * foreshortened endpoint; no missing intermediary is fabricated. */
export function observedSparseRoundSweepApproach(frames:readonly FastSideFrame[],side:Side):boolean{
  if(frames.length!==4||!frames.every(f=>f.fromSource))return false;
  const [p,,,e]=frames,other=side==='left'?'right':'left',u=Math.min(...frames.map(f=>f.torso));
  if(!Number.isFinite(u)||u<.16||u>.21||Math.max(...frames.map(f=>f.torso))>1.24*u||
    e.at-p.at<230||e.at-p.at>270||frames.some((f,i)=>!Number.isFinite(f.at)||!Number.isFinite(f.wallAt)||!Number.isFinite(f.profile)||
      f.profile<.46||f.profile>.71||i>0&&(f.at-frames[i-1].at<75||f.at-frames[i-1].at>95||
      f.wallAt!-frames[i-1].wallAt!<45||f.wallAt!-frames[i-1].wallAt!>125||
      Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))>30))||
    e.profile<.61||e.profile-Math.min(...frames.map(f=>f.profile))<.10||Math.abs(e.wallAt!-p.wallAt!-(e.at-p.at))>40)return false;
  const a=frames.map(f=>f.legs[side]),b=frames.map(f=>f.legs[other]);
  if(!frames.every((f,i)=>{const x=a[i],y=b[i],s=f.supportPoints;
    return s&&x.trusted&&y.trusted&&f.supportVisible[side]&&f.supportVisible[other]&&
      [x.bend,x.projected,x.knee,x.ankle,x.screenKnee,x.screenAnkle,x.lateral,y.bend,y.projected,y.knee,y.ankle,y.screenAnkle,
        ...BODY_SIDES.flatMap(k=>[f.feet[k].x,f.feet[k].y,s[k].heel.x,s[k].heel.y,s[k].toe.x,s[k].toe.y])].every(Number.isFinite)&&
      y.bend>=138&&y.projected>=145&&y.knee>=.95&&y.ankle>=2.10&&y.screenAnkle>=1.45&&
      s[other].toe.y-s[side].toe.y>=(i===0?.50:.65)*u;
  }))return false;
  const support=p.supportPoints![other],foot=p.feet[other],dir=-Math.sign(a[0].lateral);
  if(!dir||!frames.every(f=>{const z=f.supportPoints![other];return Math.abs(f.feet[other].x-foot.x)<=.045*u&&
      Math.abs(f.feet[other].y-foot.y)<=.055*u&&Math.abs(z.heel.x-support.heel.x)<=.08*u&&Math.abs(z.heel.y-support.heel.y)<=.065*u&&
      Math.abs(z.toe.x-support.toe.x)<=.115*u&&Math.abs(z.toe.y-support.toe.y)<=.075*u;}))return false;
  const [c,h,k,last]=a;
  if(a.some(t=>t.lateral*dir>=0)||Math.abs(c.lateral)<.65||Math.abs(h.lateral)<.85||Math.abs(last.lateral)>.58||
    Math.max(Math.abs(h.lateral),Math.abs(k.lateral))-Math.abs(last.lateral)<.32||
    c.screenAnkle<.86||last.screenAnkle>.62||c.screenAnkle-last.screenAnkle<.29||
    last.screenKnee>.25||last.knee>.34||last.ankle>.78||c.ankle-last.ankle<.75||
    k.bend>112||k.projected>122||last.projected<145||last.projected-Math.min(h.projected,k.projected)<30||
    !(last.bend>=120&&last.bend-k.bend>=20||last.bend>=100&&last.projected>=160&&c.ankle-last.ankle>=1.0&&c.knee-last.knee>=.70))return false;
  const sp=p.supportPoints![side],se=e.supportPoints![side],dx=(e.feet[side].x-p.feet[side].x)*dir/u;
  return dx>=.28&&dx<=.78&&(se.heel.x-sp.heel.x)*dir>=.26*u&&(se.toe.x-sp.toe.x)*dir>=.35*u&&
    p.feet[side].y-e.feet[side].y>=.36*u&&sp.heel.y-se.heel.y>=.40*u&&sp.toe.y-se.toe.y>=.50*u&&
    frames.every((f,i)=>!i||Math.abs(f.feet[side].x-frames[i-1].feet[side].x)<=.48*u&&
      Math.abs(f.feet[side].y-frames[i-1].feet[side].y)<=.57*u);
}

/** At the slower genuine 8Hz cadence the compact observation may not
 * itself pass the ordinary chamber admission. Require an observed
 * near-ground preparation, a folded outward excursion, then independently
 * measured inward foot lift and projected opening. Never fill gaps. */
/** A full-body side extension can clear the old chamber threshold
 * between sparse real observations. The support shoe must stay planted
 * while a visible folded active leg lifts, opens and travels laterally.
 * Require both image and metric knee evidence and no assumed frame. */
export function observedSparseSideLeanExtension(frames:readonly FastSideFrame[],side:Side):boolean{
 if(frames.length!==4||!frames.every(f=>f.fromSource))return false;
 const [p,m,k,e]=frames,o=side==='left'?'right':'left',u=p.torso;
 if(!Number.isFinite(u)||u<.14||u>.19||frames.some((f,i)=>!Number.isFinite(f.at)||!Number.isFinite(f.wallAt)||!Number.isFinite(f.torso)||!Number.isFinite(f.profile)||
  f.torso<.65*u||f.torso>1.08*u||i>0&&(f.at-frames[i-1].at<75||f.at-frames[i-1].at>86||Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))>26)))return false;
 if(p.profile<.64||p.profile>.80||m.profile<.64||m.profile>.81||k.profile<.76||k.profile>.95||e.profile<.85||e.profile>1.06||
  e.torso/u<.68||e.torso/u>.82||k.torso/u<.80||k.torso/u>.93)return false;
 const shoe=p.supportPoints?.[o],foot=p.feet[o];
 if(!shoe||!frames.every(f=>{
  const a=f.legs[side],b=f.legs[o],z=f.supportPoints?.[o],s=f.supportPoints?.[side],da=f.frontDepth?.[side],db=f.frontDepth?.[o];
  return !!z&&!!s&&!!da&&!!db&&da.confidence>=.93&&db.confidence>=.93&&a.trusted&&b.trusted&&f.supportVisible[side]&&f.supportVisible[o]&&
   [a.bend,a.projected,a.knee,a.ankle,a.screenKnee,a.screenAnkle,a.lateral,b.bend,b.projected,b.screenAnkle,
   f.feet[side].x,f.feet[side].y,f.feet[o].x,f.feet[o].y].every(Number.isFinite)&&b.bend>=140&&b.projected>=160&&b.screenAnkle>=1.25&&
   Math.hypot(f.feet[o].x-foot.x,f.feet[o].y-foot.y)<=.225*u&&
   Math.hypot(z.heel.x-shoe.heel.x,z.heel.y-shoe.heel.y)<=.225*u&&Math.hypot(z.toe.x-shoe.toe.x,z.toe.y-shoe.toe.y)<=.12*u;
 }))return false;
 const [a,b,c,d]=frames.map(f=>f.legs[side]),dir=Math.sign(e.feet[side].x-e.feet[o].x);
 if(!dir)return false;
 return a.bend>=130&&a.projected>=140&&Math.abs(p.feet[side].y-p.feet[o].y)<=.12*u&&
  b.bend<=94&&b.projected>=125&&b.projected<=155&&p.feet[side].y-m.feet[side].y>=.53*u&&
  c.bend-b.bend>=35&&d.bend-b.bend>=39&&c.projected>=143&&d.projected>=155&&c.screenKnee<=-.23&&d.screenKnee<=-.35&&d.screenAnkle<=-.35&&
  p.feet[side].y-k.feet[side].y>=1.35*u&&p.feet[side].y-e.feet[side].y>=1.60*u&&
  dir*(e.feet[side].x-p.feet[side].x)>=1.35*u&&dir*(e.feet[side].x-e.feet[o].x)>=1.0*u&&
  Math.abs(b.lateral)<=.30&&dir*c.lateral>=1.35&&dir*d.lateral>=1.9;
}
export function observedVerySparseRoundSweep(frames:readonly FastSideFrame[],side:Side):boolean{
 if(frames.length!==4||!frames.every(f=>f.fromSource))return false;
 const [p,,k,e]=frames,other=side==='left'?'right':'left',u=Math.min(...frames.map(f=>f.torso));
 if(!Number.isFinite(u)||u<.16||u>.19||Math.max(...frames.map(f=>f.torso))>1.28*u||!p.compactGuard||
    e.at-p.at<350||e.at-p.at>400||frames.some((f,i)=>!Number.isFinite(f.at)||!Number.isFinite(f.wallAt)||!Number.isFinite(f.profile)||
      f.profile<.48||f.profile>.70||i>0&&(f.at-frames[i-1].at<115||f.at-frames[i-1].at>135||
      f.wallAt!-frames[i-1].wallAt!<100||f.wallAt!-frames[i-1].wallAt!>145||
      Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))>24))||
    Math.abs(e.wallAt!-p.wallAt!-(e.at-p.at))>30||e.profile<.61||e.profile-k.profile<.11)return false;
 const a=frames.map(f=>f.legs[side]),b=frames.map(f=>f.legs[other]),[r,h,c,last]=a;
 if(!frames.every((f,i)=>{const x=a[i],y=b[i],q=f.supportPoints;
  return q&&x.trusted&&y.trusted&&f.supportVisible[side]&&f.supportVisible[other]&&
    [x.bend,x.projected,x.knee,x.ankle,x.screenKnee,x.screenAnkle,x.lateral,y.bend,y.projected,y.knee,y.ankle,y.screenAnkle,
      ...BODY_SIDES.flatMap(s=>[f.feet[s].x,f.feet[s].y,q[s].heel.x,q[s].heel.y,q[s].toe.x,q[s].toe.y])].every(Number.isFinite)&&
    y.bend>=135&&y.projected>=145&&y.knee>=.95&&y.ankle>=2.12&&y.screenAnkle>=1.40&&
    q[other].toe.y-q[side].toe.y>=([.12,.44,.80,1.25][i])*u;
 }))return false;
 const planted=p.supportPoints![other],base=p.feet[other],dir=-Math.sign(r.lateral);
 if(!dir||!frames.every(f=>{const z=f.supportPoints![other];return Math.abs(f.feet[other].x-base.x)<=.04*u&&
   Math.abs(f.feet[other].y-base.y)<=.045*u&&Math.abs(z.heel.x-planted.heel.x)<=.055*u&&
   Math.abs(z.heel.y-planted.heel.y)<=.055*u&&Math.abs(z.toe.x-planted.toe.x)<=.13*u&&Math.abs(z.toe.y-planted.toe.y)<=.065*u;}))return false;
 if(a.some(x=>x.lateral*dir>=0)||Math.abs(r.lateral)>.36||Math.abs(h.lateral)<.57||Math.abs(c.lateral)<.78||
   Math.abs(last.lateral)>.60||Math.abs(c.lateral)-Math.abs(last.lateral)<.30||
   r.projected<145||h.projected<145||c.projected>125||c.bend>115||last.projected<150||last.bend<110||
   last.projected-c.projected<32||last.bend<c.bend+3||r.screenAnkle<1.12||last.screenAnkle>.62||
   c.screenAnkle-last.screenAnkle<.14||last.screenKnee>.26||last.knee>.36||last.ankle>.80||
   r.ankle-last.ankle<1.05||c.ankle-last.ankle<.40||r.knee-last.knee<.52)return false;
 const sp=p.supportPoints![side],sk=k.supportPoints![side],se=e.supportPoints![side];
 return p.feet[side].y-k.feet[side].y>=.72*u&&k.feet[side].y-e.feet[side].y>=.28*u&&
   (p.feet[side].x-k.feet[side].x)*dir>=.18*u&&(e.feet[side].x-k.feet[side].x)*dir>=.28*u&&
   (se.heel.x-sk.heel.x)*dir>=.28*u&&(se.toe.x-sk.toe.x)*dir>=.42*u&&
   sk.heel.y-se.heel.y>=.23*u&&sk.toe.y-se.toe.y>=.49*u&&sp.toe.y-se.toe.y>=1.15*u&&
   frames.every((f,i)=>!i||Math.abs(f.feet[side].x-frames[i-1].feet[side].x)<=.38*u&&
    f.feet[side].y<frames[i-1].feet[side].y&&frames[i-1].feet[side].y-f.feet[side].y<=.52*u);
}

/** Sustained sparse camera samples can span a full lateral gesture in
 * four measured observations. This path requires an actual source clock,
 * a steadily sampled compact-to-lateral progression and two distinct
 * opening observations; it never reconstructs a missing frame. */
export function cadenceSweepProof(frames:readonly FastSideFrame[],side:Side){
  if(frames.length!==4||!frames.every(f=>f.fromSource))return false;
  const other=side==='left'?'right':'left',first=frames[0],mid=frames[1],peak=frames[2],end=frames[3];
  const torso=Math.min(...frames.map(f=>f.torso));
  if(!Number.isFinite(torso)||torso<.10||Math.max(...frames.map(f=>f.torso))>torso*1.16||
    frames.some((f,i)=>!Number.isFinite(f.at)||!Number.isFinite(f.wallAt)||i>0&&
      (f.at-frames[i-1].at<70||f.at-frames[i-1].at>106||
      f.wallAt!-frames[i-1].wallAt!<45||f.wallAt!-frames[i-1].wallAt!>125||
      Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))>30))||
    Math.abs(end.wallAt!-first.wallAt!-(end.at-first.at))>45)return false;
  if(!frames.every(f=>f.legs[side].trusted&&f.legs[other].trusted&&f.supportVisible[other]&&
    f.legs[other].bend>=145&&f.legs[other].projected>=145&&f.legs[other].knee>=1.0&&f.legs[other].ankle>=2.0&&
    f.legs[other].screenAnkle>=1.15&&f.supportPoints?.[other]))return false;
  const support=frames.map(f=>f.feet[other]);
  if(support.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y))||
    Math.max(...support.map(p=>p.y))-Math.min(...support.map(p=>p.y))>.085*torso||
    Math.max(...support.map(p=>p.x))-Math.min(...support.map(p=>p.x))>.09*torso)return false;
  const shoe=first.supportPoints![other];
  if(!frames.every(f=>{const q=f.supportPoints![other];return [q.heel,q.toe].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))&&
    Math.abs(q.heel.y-shoe.heel.y)<=.12*torso&&Math.abs(q.toe.y-shoe.toe.y)<=.12*torso&&
    Math.abs(q.heel.x-shoe.heel.x)<=.18*torso&&Math.abs(q.toe.x-shoe.toe.x)<=.18*torso;}))return false;
  const c=first.legs[side],m=mid.legs[side],b=peak.legs[side],a=end.legs[side],sign=Math.sign(a.lateral);
  const high=(x:FastSideLeg)=>x.bend>=130&&x.projected>=158&&x.knee<=.29&&x.ankle<=.97&&
    x.screenKnee<=.13&&x.screenAnkle<=.55&&Math.abs(x.lateral)>=1.45;
  return c.bend<=88&&c.projected<=108&&c.screenKnee<=.25&&c.screenAnkle>=.42&&c.screenAnkle<=.72&&
    Math.abs(c.lateral)<=.60&&m.bend<=114&&m.knee<=.12&&m.screenKnee<=.05&&
    (m.lateral-c.lateral)*sign>=.40&&high(b)&&high(a)&&
    Math.sign(b.lateral)===sign&&(b.lateral-m.lateral)*sign>=.30&&
    (a.lateral-c.lateral)*sign>=1.0&&a.bend-c.bend>=50&&a.projected-c.projected>=55&&
    Math.abs(a.lateral-b.lateral)<=.25||
    // A very deeply observed intervening fold can be more informative
    // than the first projected sample. Require stronger dual openings.
    c.bend<=78&&c.projected<=120&&c.knee<=.45&&c.screenKnee<=.30&&c.screenAnkle>=.55&&c.screenAnkle<=.76&&Math.abs(c.lateral)<=.50&&
    m.bend<=80&&m.projected<=96&&m.knee<=-.22&&m.screenKnee<=-.25&&(m.lateral-c.lateral)*sign>=.35&&
    [b,a].every(q=>q.bend>=140&&q.projected>=160&&q.knee<=.40&&q.ankle<=.97&&q.screenKnee<=.18&&
      q.screenAnkle<=.52&&Math.abs(q.lateral)>=1.55)&&Math.sign(b.lateral)===sign&&
    (b.lateral-m.lateral)*sign>=.60&&(a.lateral-c.lateral)*sign>=1.10&&
    a.bend-c.bend>=65&&a.projected-c.projected>=60&&Math.abs(a.lateral-b.lateral)<=.25;
}

/** Observed oblique low side-kick: a deeply bent chamber opens into
 * two independently visible lateral poses at 12Hz. Metric ankle height
 * alone may stay nearly level. Require planted heel/toe and a large
 * projected/metric opening relative to the measured chamber. */
export function observedObliqueCadenceKick(frames:readonly FastSideFrame[],side:Side){
  if(frames.length!==4||!frames.every(f=>f.fromSource))return false;
  const [p,m,q,e]=frames,other=side==='left'?'right':'left',u=Math.min(...frames.map(f=>f.torso));
  if(!Number.isFinite(u)||u<.15||Math.max(...frames.map(f=>f.torso))>1.19*u||
    frames.some((f,i)=>!Number.isFinite(f.at)||!Number.isFinite(f.wallAt)||f.profile<.57||f.profile>.92||
      i>0&&(f.at-frames[i-1].at<75||f.at-frames[i-1].at>95||f.wallAt!-frames[i-1].wallAt!<50||
        f.wallAt!-frames[i-1].wallAt!>112||Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))>25))||
    Math.abs(e.wallAt!-p.wallAt!-(e.at-p.at))>35)return false;
  const shoe=p.supportPoints?.[other],foot=p.feet[other];
  if(!shoe||!frames.every(f=>{
    const st=f.legs[other],a=f.legs[side],b=f.supportPoints?.[other],x=f.feet[other];
    return b&&a.trusted&&st.trusted&&f.supportVisible[other]&&f.supportVisible[side]&&
      [a.bend,a.projected,a.knee,a.ankle,a.screenKnee,a.screenAnkle,a.lateral,st.bend,st.projected,st.knee,st.ankle,st.screenAnkle,
        x.x,x.y,b.heel.x,b.heel.y,b.toe.x,b.toe.y].every(Number.isFinite)&&
      st.bend>=145&&st.projected>=170&&st.knee>=1.0&&st.ankle>=2.1&&st.screenAnkle>=1.55&&
      Math.abs(x.x-foot.x)<=.045*u&&Math.abs(x.y-foot.y)<=.045*u&&
      Math.abs(b.heel.x-shoe.heel.x)<=.10*u&&Math.abs(b.heel.y-shoe.heel.y)<=.055*u&&
      Math.abs(b.toe.x-shoe.toe.x)<=.11*u&&Math.abs(b.toe.y-shoe.toe.y)<=.07*u;
  }))return false;
  const c=p.legs[side],h=m.legs[side],a=q.legs[side],b=e.legs[side],sgn=Math.sign(a.lateral);
  return !!sgn&&c.bend<=83&&c.projected<=120&&c.knee<=.53&&c.screenKnee<=.32&&c.screenAnkle>=.56&&
    Math.abs(c.lateral)<=.48&&h.bend<=82&&h.projected<=100&&h.knee<=-.24&&h.screenKnee<=-.28&&
    h.screenAnkle<=.50&&(h.lateral-c.lateral)*sgn>=.39&&
    [a,b].every(x=>x.bend>=138&&x.projected>=155&&x.knee<=.39&&x.ankle<=.95&&
      x.screenKnee<=.10&&x.screenAnkle<=.51&&x.lateral*sgn>=1.55)&&
    (a.lateral-h.lateral)*sgn>=.85&&(b.lateral-c.lateral)*sgn>=1.15&&
    a.bend-h.bend>=62&&a.projected-h.projected>=65&&b.bend-h.bend>=65&&
    Math.abs(a.lateral-b.lateral)<=.24;
}
/** A foreshortened high front extension during a measured pivot can be
 * visibly extended while the estimated knee never straightens fully. Both
 * image and metric lower-leg vectors must rotate outward from an observed
 * bent chamber, with two consecutive high-foot peaks and a vertically
 * stable supporting heel/toe pair. The support may translate laterally
 * coherently; this is not inferred from a single knee rise. */
export function observedPivotSnapExtension(frames:readonly FastSideFrame[],side:Side):boolean{
 if(frames.length!==4||!frames.every(f=>f.fromSource))return false;
 const [p,m,q,e]=frames,o=side==='left'?'right':'left',u=p.torso;
 if(!Number.isFinite(u)||u<.18||u>.30||frames.some((f,i)=>!Number.isFinite(f.at)||!Number.isFinite(f.wallAt)||!Number.isFinite(f.profile)||!Number.isFinite(f.torso)||f.torso<.94*u||f.torso>1.07*u||f.profile<.40||f.profile>.80||i>0&&(f.at-frames[i-1].at<60||f.at-frames[i-1].at>75||f.wallAt!-frames[i-1].wallAt!<40||f.wallAt!-frames[i-1].wallAt!>95||Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))>25)))return false;
 const st=p.supportPoints?.[o],foot=p.feet[o];if(!st)return false;
 if(!frames.every(f=>{const a=f.legs[side],b=f.legs[o],s=f.shinDrive?.[side],z=f.shinDrive?.[o],shoe=f.supportPoints?.[o];return !!shoe&&!!s&&!!z&&a.trusted&&b.trusted&&f.supportVisible[side]&&f.supportVisible[o]&&[a.bend,a.projected,a.knee,a.ankle,a.screenKnee,a.screenAnkle,a.lateral,b.bend,b.projected,b.knee,b.ankle,b.screenAnkle,s.imageX,s.imageY,s.worldX,s.worldY,s.worldZ,s.confidence,z.worldY,z.confidence,shoe.toe.x,shoe.toe.y,shoe.heel.x,shoe.heel.y,f.feet[o].x,f.feet[o].y].every(Number.isFinite)&&s.confidence>=.84&&z.confidence>=.84&&b.bend>=125&&b.projected>=120&&b.knee>=.70&&b.ankle>=1.60&&b.screenAnkle>=1.25&&z.worldY>=.86&&Math.abs(f.feet[o].y-foot.y)<=.055*u&&Math.abs(shoe.heel.y-st.heel.y)<=.06*u&&Math.abs(shoe.toe.y-st.toe.y)<=.065*u;}))return false;
 const a=p.legs[side],b=m.legs[side],c=q.legs[side],d=e.legs[side];const V=frames.map(f=>f.shinDrive![side]!);const sgn=Math.sign(V[2].imageX);
 if(!sgn)return false;
 const supportDx=(f:FastSideFrame)=>f.feet[o].x-foot.x;
 if(!frames.slice(1).every((f,i)=>((f.feet[o].x-frames[i].feet[o].x)*sgn<=.015*u)&&Math.abs(supportDx(f))<=.40*u&&Math.abs((f.supportPoints![o].heel.x-st.heel.x)-supportDx(f))<=.055*u&&Math.abs((f.supportPoints![o].toe.x-st.toe.x)-supportDx(f))<=.11*u))return false;
 return a.bend<=100&&a.projected<=110&&a.knee>=.12&&a.screenAnkle>=.85&&Math.abs(a.lateral)<.5&&V[0].imageX*sgn<=-.06&&V[0].imageY>=.70&&V[0].worldX*sgn<=-.12&&V[0].worldY>=.80&&
 b.bend<=115&&b.screenKnee<=-.30&&b.screenAnkle<=.30&&b.lateral*sgn>=.90&&V[1].imageX*sgn>=.40&&V[1].worldX*sgn>=.50&&
 [c,d].every((v,i)=>v.bend>=100&&v.projected>=108&&v.knee<=-.70&&v.ankle<=-.45&&v.screenKnee<=-.48&&v.screenAnkle<=-.35&&v.lateral*sgn>=1.15&&V[2+i].imageX*sgn>=.65&&V[2+i].imageY<=.30&&V[2+i].worldX*sgn>=.80&&V[2+i].worldY<=.40&&Math.abs(V[2+i].worldZ)<=.16)&&
 c.projected-b.projected>=24&&c.bend-a.bend>=16&&V[2].worldX*sgn-V[0].worldX*sgn>=1.0&&V[0].worldY-V[2].worldY>=.50;
}

/** A 10 Hz delivery can observe just one fully opened lateral pose.
 * Accept it only after the subsequent observed partial return corroborates
 * the aperture and lateral displacement; the earlier lift and compact
 * pose must both be observed. This is intentionally a separate proof. */
export function cadenceReturnSweepProof(frames:readonly FastSideFrame[],side:Side){
  if(frames.length!==5||!frames.every(f=>f.fromSource))return false;
  const other=side==='left'?'right':'left',start=frames[0],c=frames[1],m=frames[2],p=frames[3],end=frames[4];
  const torso=Math.min(...frames.map(f=>f.torso));
  if(!Number.isFinite(torso)||torso<.12||Math.max(...frames.map(f=>f.torso))>torso*1.24||
    frames.some((f,i)=>!Number.isFinite(f.at)||!Number.isFinite(f.wallAt)||i>0&&
      (f.at-frames[i-1].at<72||f.at-frames[i-1].at>135||f.wallAt!-frames[i-1].wallAt!<45||
      f.wallAt!-frames[i-1].wallAt!>155||Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))>32))||
    m.at-c.at<110||end.at-p.at<110||end.at-start.at<350||end.at-start.at>440||
    Math.abs(end.wallAt!-start.wallAt!-(end.at-start.at))>48)return false;
  if(!frames.every(f=>f.legs[side].trusted&&f.legs[other].trusted&&f.supportVisible[other]&&f.supportPoints?.[other]&&
    f.legs[other].bend>=(f===end?140:145)&&f.legs[other].projected>=145&&f.legs[other].knee>=1.0&&
    f.legs[other].ankle>=2.0&&f.legs[other].screenAnkle>=1.40))return false;
  const foot=start.feet[other],shoe=start.supportPoints![other];
  if(!frames.every(f=>{const q=f.supportPoints![other],u=f.feet[other];return [u,q.heel,q.toe].every(v=>Number.isFinite(v.x)&&Number.isFinite(v.y))&&
    Math.abs(u.x-foot.x)<=.08*torso&&Math.abs(u.y-foot.y)<=.08*torso&&
    Math.abs(q.heel.x-shoe.heel.x)<=.18*torso&&Math.abs(q.heel.y-shoe.heel.y)<=.13*torso&&
    Math.abs(q.toe.x-shoe.toe.x)<=.18*torso&&Math.abs(q.toe.y-shoe.toe.y)<=.13*torso;}))return false;
  const [l,k,o,b,a]=frames.map(f=>f.legs[side]),sign=Math.sign(b.lateral);
  const returnNarrow=l.bend>=120&&l.projected>=132&&l.knee>=.85&&l.screenKnee>=.48&&l.ankle>=1.60&&Math.abs(l.lateral)<=.23&&
    k.bend<=89&&k.projected<=110&&k.knee<=.46&&k.screenKnee<=.25&&k.screenAnkle>=.57&&Math.abs(k.lateral)<=.46&&
    o.bend>=92&&o.bend<=110&&o.projected>=120&&o.projected<=140&&o.screenKnee<-.10&&o.ankle<=.70&&
    (o.lateral-k.lateral)*sign>=.70&&
    b.bend>=135&&b.projected>=165&&b.knee<=.23&&b.screenKnee<=.10&&b.ankle<=.79&&b.screenAnkle<=.43&&
    Math.abs(b.lateral)>=1.55&&(b.lateral-o.lateral)*sign>=.30&&
    a.bend>=100&&a.bend<=120&&a.projected>=133&&a.projected<=151&&a.ankle>=.86&&a.screenAnkle>=.62&&
    b.bend-a.bend>=22&&b.projected-a.projected>=20&&(b.lateral-a.lateral)*sign>=.26&&
    Math.sign(a.lateral)===sign&&Math.abs(a.lateral)>=1.10;
  if(returnNarrow&&end.legs[other].bend>=145)return true;
  // A separate observed compact-to-high-to-lowering sequence: strong
  // metric and projected peak, with movement away from the raised peak
  // corroborated by two axes; this is not inferred extension.
  return l.bend>=105&&l.bend<=122&&l.projected>=128&&l.knee>=.84&&l.screenKnee>=.46&&l.ankle>=1.55&&Math.abs(l.lateral)<=.25&&
    k.bend<=81&&k.projected<=122&&k.knee>=.26&&k.knee<=.48&&k.screenKnee<=.28&&k.screenAnkle>=.60&&Math.abs(k.lateral)<=.48&&
    o.bend>=100&&o.bend<=117&&o.projected>=113&&o.projected<=140&&o.screenKnee<-.19&&o.ankle<=.73&&
    (o.lateral-k.lateral)*sign>=.75&&
    b.bend>=144&&b.projected>=168&&b.knee<=.28&&b.screenKnee<=.11&&b.ankle<=.80&&b.screenAnkle<=.44&&
    Math.abs(b.lateral)>=1.62&&(b.lateral-o.lateral)*sign>=.36&&
    a.bend>=121&&a.bend<=138&&a.projected>=151&&a.knee>=.40&&a.ankle>=1.10&&a.screenAnkle>=.66&&
    b.bend-a.bend>=12&&(b.lateral-a.lateral)*sign>=.39&&a.screenAnkle-b.screenAnkle>=.28&&
    Math.sign(a.lateral)===sign&&Math.abs(a.lateral)>=1.13;
}

/** A sustained deeply folded knee can finish just as the camera pans
 * vertically. Absolute ankle Y alone is not plant evidence. Require
 * six actual visible observations of the same support shoe: heel, toe
 * and ankle translate together with almost fixed relative shape, small
 * horizontal drift, and a long supporting leg. This is only for the
 * already-timed compact knee phase, not a new chamber or a kick. */
export function compactKneeTranslatedSupportProof(frames:readonly FastSideFrame[],side:Side){
  if(frames.length!==6)return false;
  const other=side==='left'?'right':'left',first=frames[0],last=frames[5],
    torso=Math.min(...frames.map(f=>f.torso));
  if(!Number.isFinite(torso)||torso<.12||Math.max(...frames.map(f=>f.torso))>1.15*torso||
    frames.some((f,i)=>!Number.isFinite(f.at)||!!f.fromSource!==!!first.fromSource||
      i>0&&(f.at-frames[i-1].at<28||f.at-frames[i-1].at>38)))return false;
  if(last.fromSource&&frames.some((f,i)=>!Number.isFinite(f.wallAt)||i>0&&
    (f.wallAt!-frames[i-1].wallAt!<15||f.wallAt!-frames[i-1].wallAt!>52)))return false;
  const pts=frames.map(f=>f.supportPoints?.[other]);
  if(pts.some(p=>!p||![p.heel.x,p.heel.y,p.toe.x,p.toe.y].every(Number.isFinite)))return false;
  const a=pts[0]!,b=pts[5]!,shoe=first.feet[other];
  if(!frames.every(f=>{
    const k=f.legs[side],s=f.legs[other],p=f.feet[other];
    return k.trusted&&s.trusted&&f.supportVisible[other]&&
      [k.bend,k.projected,k.knee,k.ankle,k.screenKnee,k.screenAnkle,s.bend,s.projected,s.knee,s.ankle,s.screenAnkle,p.x,p.y].every(Number.isFinite)&&
      k.bend<=58&&k.projected<=45&&k.knee<=-.50&&k.ankle<=.62&&k.screenKnee<=-.35&&k.screenAnkle<=.48&&
      s.bend>=132&&s.projected>=126&&s.knee>=1.0&&s.ankle>=2.25&&s.screenAnkle>=1.55&&
      Math.abs(p.x-shoe.x)<=.065*torso&&p.y<=shoe.y+.015*torso;
  }))return false;
  const drop=shoe.y-last.feet[other].y;
  if(drop<.12*torso||drop>.28*torso||
    Math.abs(a.heel.y-b.heel.y-drop)>.055*torso||Math.abs(a.toe.y-b.toe.y-drop)>.07*torso)return false;
  const rigid=(limit:number,step:number)=>frames.every((f,i)=>{
    const p=pts[i]!,foot=f.feet[other];
    const vec=(q:{x:number;y:number},r:{x:number;y:number})=>({x:q.x-r.x,y:q.y-r.y});
    const same=(u:{x:number;y:number},v:{x:number;y:number})=>Math.hypot(u.x-v.x,u.y-v.y)<=limit*torso;
    return same(vec(p.heel,foot),vec(a.heel,shoe))&&same(vec(p.toe,foot),vec(a.toe,shoe))&&
      (i===0||foot.y<=frames[i-1].feet[other].y+.006*torso&&foot.y>=frames[i-1].feet[other].y-step*torso);
  });
  // Preserve the earlier strict skeletal branch. A tiny change in the
  // inferred supporting knee or a single larger apparent vertical step
  // is allowed only with stronger, independently measured shoe geometry:
  // heel/toe/ankle move in one direction and hold their relative shape.
  if(frames.every(f=>f.legs[other].bend>=134&&f.legs[other].knee>=1.05)&&rigid(.075,.085))return true;
  return drop>=.18*torso&&drop<=.26*torso&&
    Math.abs(a.heel.y-b.heel.y-drop)<=.045*torso&&Math.abs(a.toe.y-b.toe.y-drop)<=.045*torso&&
    frames.every((f,i)=>{
      const p=pts[i]!,foot=f.feet[other];
      if(Math.abs(foot.x-shoe.x)>.05*torso||f.legs[side].knee>-.60||f.legs[side].screenKnee>-.40)return false;
      if(i===0)return true;
      const prev=frames[i-1].feet[other],prevP=pts[i-1]!,dy=prev.y-foot.y;
      return Math.abs(prevP.heel.y-p.heel.y-dy)<=.05*torso&&Math.abs(prevP.toe.y-p.toe.y-dy)<=.05*torso;
    })&&rigid(.065,.105);
}

/** A short compact knee drive can be over before the sustained-hold
 * threshold. Confirm on the first observed lowering, not the apex:
 * independently planted opposite shoe, actual lift, and no extension
 * phase. The source clock must be contiguous; never fill missing frames. */
export function shortKneeDriveProof(frames:readonly FastSideFrame[],side:Side):boolean {
  if(frames.length<8||frames.length>12||!frames.every(f=>f.fromSource))return false;
  const first=frames[0],end=frames[frames.length-1],other=side==='left'?'right':'left';
  const duration=end.at-first.at,scale=first.torso;
  if(duration<290||duration>465||!Number.isFinite(scale)||scale<.12||
    frames.some((f,i)=>!Number.isFinite(f.at)||!Number.isFinite(f.wallAt)||!Number.isFinite(f.torso)||
      f.torso<.78*scale||f.torso>1.15*scale||f.profile<.35||f.profile>.85||
      (i>0&&(f.at-frames[i-1].at<27||f.at-frames[i-1].at>55||
        f.wallAt!-frames[i-1].wallAt!<10||f.wallAt!-frames[i-1].wallAt!>85||
        Math.abs(f.wallAt!-frames[i-1].wallAt!-(f.at-frames[i-1].at))>35)))||
      Math.abs(end.wallAt!-first.wallAt!-duration)>55)return false;
  const shoe=first.supportPoints?.[other],support=first.feet[other];
  if(!shoe||!frames.every(f=>{
    const k=f.legs[side],s=f.legs[other],p=f.feet[other],q=f.supportPoints?.[other];
    return q&&k.trusted&&s.trusted&&f.supportVisible[other]&&f.supportVisible[side]&&
      [k.bend,k.projected,k.knee,k.ankle,k.screenKnee,k.screenAnkle,k.lateral,
      s.bend,s.projected,s.screenKnee,s.screenAnkle,p.x,p.y,f.feet[side].x,f.feet[side].y,q.heel.x,q.heel.y,q.toe.x,q.toe.y].every(Number.isFinite)&&
      s.bend>=145&&s.projected>=155&&s.screenKnee>=.68&&s.screenAnkle>=1.35&&
      Math.abs(k.lateral)<=.70&&Math.abs(p.x-support.x)<=.035*scale&&Math.abs(p.y-support.y)<=.045*scale&&
      Math.abs(q.heel.x-shoe.heel.x)<=.065*scale&&Math.abs(q.heel.y-shoe.heel.y)<=.06*scale&&
      Math.abs(q.toe.x-shoe.toe.x)<=.065*scale&&Math.abs(q.toe.y-shoe.toe.y)<=.06*scale;
  }))return false;
  const start=first.legs[side],last=end.legs[side];
  if(start.bend<110||start.projected<125||start.screenKnee<.43||start.screenAnkle<.89||
      last.bend>100||last.projected>130||last.screenKnee>.25||last.knee>.40)return false;
  const apexIndex=frames.reduce((best,f,i)=>f.legs[side].screenKnee<frames[best].legs[side].screenKnee?i:best,0);
  const peak=frames[apexIndex],k=peak.legs[side],back=frames.slice(apexIndex+1);
  if(apexIndex<3||back.length<2||peak.at-first.at<120||end.at-peak.at<70||end.at-peak.at>180||
    k.screenKnee<-.16||k.screenKnee>.06||k.knee>.15||k.bend>108||k.projected<50||k.projected>115||k.screenAnkle>1.0||
    start.screenKnee-k.screenKnee<.45||start.bend-k.bend<20||
    first.feet[side].y-peak.feet[side].y<.26*scale||
    end.feet[side].y-peak.feet[side].y<.07*scale)return false;
  // Compact flexion is retained during return. An extending shin is
  // distinct from a knee and remains on the established kick route.
  return back.every(f=>f.legs[side].bend<=108&&f.legs[side].projected<=130&&
    f.legs[side].knee<=.40&&f.legs[side].ankle>=k.ankle-.12)&&
    frames.slice(1,apexIndex+1).filter((f,i)=>f.legs[side].screenKnee<=frames[i].legs[side].screenKnee+.07&&
      f.feet[side].y<=frames[i].feet[side].y+.015*scale).length>=apexIndex-1;
}

/** A lifted leg must be supported by the other visible planted foot. The
 * bend -> extension transition is measured in metric pose geometry rather
 * than relying on monocular screen Z, which changes dramatically at the
 * top of a real kick. The raw-floor path remains compatible with old traces. */
class MetricLegCue {
  private history:MetricFootFrame[]=[];
  private fastHistory:FastSideFrame[]=[];
  // Separately bounded source-time history for the occasional delivery
  // gap; the existing fast proof keeps its stricter cadence.
  private sweepHistory:FastSideFrame[]=[];
  private cadenceHistory:FastSideFrame[]=[];
  private kneeDriveHistory:FastSideFrame[]=[];
  private plantedHistory:FastSideFrame[]=[];
  private phase?:MetricLift;
  private next=-Infinity;
  reset(){this.history=[];this.fastHistory=[];this.sweepHistory=[];this.cadenceHistory=[];this.kneeDriveHistory=[];this.plantedHistory=[];this.phase=undefined;this.next=-Infinity;}
  // A measured contradictory support pose has consumed this candidate,
  // not an attack. Keep the already-fired physical chamber until leg
  // return, without charging the local attack cooldown.
  discardKneeCandidate(){this.next=-Infinity;}
  private strikeSide(p:MetricLift,measured:Side,support:{x:number;y:number},torso:number):Side {
    if(p.side===measured)return p.side;
    // A mislabeled *first* chamber frame can poison the original side lock.
    // Correct only when the stable supporting foot at contact has strong,
    // separated anatomical votes in frames BEFORE the chamber. A genuine
    // label swap during extension must keep the original side instead.
    const desired=measured==='left'?'right':'left';
    const other=desired==='left'?'right':'left';
    const matches=p.before.filter(f=>{
      const good=Math.hypot(f.feet[desired].x-support.x,f.feet[desired].y-support.y);
      const bad=Math.hypot(f.feet[other].x-support.x,f.feet[other].y-support.y);
      return good<Math.max(.025,.27*torso)&&bad-good>Math.max(.010,.085*torso);
    });
    const contrary=p.before.filter(f=>{
      const good=Math.hypot(f.feet[other].x-support.x,f.feet[other].y-support.y);
      const bad=Math.hypot(f.feet[desired].x-support.x,f.feet[desired].y-support.y);
      return good<Math.max(.025,.27*torso)&&bad-good>Math.max(.010,.085*torso);
    });
    return matches.length>=3&&matches.length>=contrary.length+2&&matches.length>=3*contrary.length&&
      matches[matches.length-1].at-matches[0].at>=50?measured:p.side;
  }
  update(sample:PoseSample,now:number):{active:boolean;side?:Side;kind?:'kick'|'knee';fast?:boolean;reserveReturn?:boolean}{
    const w=sample.worldJoints,j=sample.joints;
    if(!w){this.reset();return {active:false};}
    const keys=['left_shoulder','right_shoulder','left_hip','right_hip','left_knee','right_knee','left_ankle','right_ankle'] as const;
    if(!keys.every(n=>w[n]&&w[n].confidence>=.45&&Object.values(w[n].raw).every(Number.isFinite))
      ||!BODY_SIDES.every(s=>bodyPointVisible(j[`${s}_ankle`],.51)&&bodyPointVisible(j[`${s}_knee`],.48))){
      this.history=[];this.fastHistory=[];this.sweepHistory=[];this.cadenceHistory=[];this.kneeDriveHistory=[];this.plantedHistory=[];this.phase=undefined;return {active:false};
    }
    const dist=(a:{x:number;y:number;z:number},b:{x:number;y:number;z:number})=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
    const span=dist(w.left_shoulder.raw,w.right_shoulder.raw);
    if(span<.12||span>.8){
      this.fastHistory=[];this.sweepHistory=[];this.cadenceHistory=[];this.kneeDriveHistory=[];this.plantedHistory=[];
      // A single foreshortened shoulder frame must not erase an already
      // observed chamber; no event may originate from that invalid frame.
      if(this.phase){this.phase.dualExtensionSamples=0;this.phase.rechamber=undefined;}
      return {active:!!this.phase&&!this.phase.fired&&!this.phase.repeatOnly&&now-this.phase.at<550};
    }
    const hipY=(j.left_hip.raw.y+j.right_hip.raw.y)*.5;
    const torso=Math.max(.065,hipY-(j.left_shoulder.raw.y+j.right_shoulder.raw.y)*.5);
    const feet={left:{x:j.left_ankle.raw.x,y:j.left_ankle.raw.y},right:{x:j.right_ankle.raw.x,y:j.right_ankle.raw.y}};
    if(this.history.length&&now-this.history[this.history.length-1].at>180){this.history=[];this.fastHistory=[];this.sweepHistory=[];this.cadenceHistory=[];this.kneeDriveHistory=[];this.plantedHistory=[];this.phase=undefined;}
    this.history=this.history.filter(f=>now-f.at<=220);
    const data=(s:Side)=>{
      const h=w[`${s}_hip`].raw,k=w[`${s}_knee`].raw,a=w[`${s}_ankle`].raw;
      const u={x:h.x-k.x,y:h.y-k.y,z:h.z-k.z},v={x:a.x-k.x,y:a.y-k.y,z:a.z-k.z};
      const den=Math.hypot(u.x,u.y,u.z)*Math.hypot(v.x,v.y,v.z);
      const bend=den<.0001?NaN:Math.acos(Math.max(-1,Math.min(1,(u.x*v.x+u.y*v.y+u.z*v.z)/den)))*180/Math.PI;
      const aspect=sample.imageAspect&&Number.isFinite(sample.imageAspect)?sample.imageAspect:1;
      const point=(n:'hip'|'knee'|'ankle')=>({x:j[`${s}_${n}`].raw.x*aspect,y:j[`${s}_${n}`].raw.y});
      const h2=point('hip'),k2=point('knee'),a2=point('ankle');
      const u2={x:h2.x-k2.x,y:h2.y-k2.y},v2={x:a2.x-k2.x,y:a2.y-k2.y};
      const d2=Math.hypot(u2.x,u2.y)*Math.hypot(v2.x,v2.y);
      const projected=d2<.0001?NaN:Math.acos(Math.max(-1,Math.min(1,(u2.x*v2.x+u2.y*v2.y)/d2)))*180/Math.PI;
      return {knee:(k.y-h.y)/span,ankle:(a.y-h.y)/span,bend,projected};
    };
    const body={left:data('left'),right:data('right')};
    const aspect=sample.imageAspect;
    if(aspect&&Number.isFinite(aspect)&&!sample.observationTimeInvalid){
      const fromSource=typeof sample.observationTime==='number'&&Number.isFinite(sample.observationTime);
      const observationAt=fromSource?sample.observationTime!:now;
      const prior=this.fastHistory[this.fastHistory.length-1];
      if(prior&&(prior.fromSource!==fromSource||observationAt<=prior.at||observationAt-prior.at>55||
        now-(prior.wallAt??prior.at)>90))this.fastHistory=[];
      const profile=Math.hypot((j.left_shoulder.raw.x-j.right_shoulder.raw.x)*aspect,j.left_shoulder.raw.y-j.right_shoulder.raw.y)/torso;
      const leg=(s:Side):FastSideLeg=>({...body[s],screenKnee:(j[`${s}_knee`].raw.y-hipY)/torso,
        screenAnkle:(feet[s].y-hipY)/torso,lateral:(feet[s].x-j[`${s}_hip`].raw.x)*aspect/torso,
        trusted:bodyPointVisible(j[`${s}_knee`],.62)&&bodyPointVisible(j[`${s}_ankle`],.65)&&
          bodyPointVisible(j[`${s}_hip`],.70)&&bodyPointVisible(j[`${s}_shoulder`],.70)});
      this.fastHistory=this.fastHistory.filter(f=>observationAt-f.at<=250);
      const observation:FastSideFrame={at:observationAt,wallAt:now,fromSource,torso,profile,feet,legs:{left:leg('left'),right:leg('right')},
        supportVisible:{left:bodyPointVisible(j.left_heel,.60)&&bodyPointVisible(j.left_foot,.60),
          right:bodyPointVisible(j.right_heel,.60)&&bodyPointVisible(j.right_foot,.60)},
        supportPoints:BODY_SIDES.every(s=>bodyPointVisible(j[`${s}_heel`],.60)&&bodyPointVisible(j[`${s}_foot`],.60))?
          {left:{heel:j.left_heel.raw,toe:j.left_foot.raw},right:{heel:j.right_heel.raw,toe:j.right_foot.raw}}:undefined};
      observation.frontDepth={};
      observation.shinDrive={};
      for(const s of BODY_SIDES){const k=j[`${s}_knee`],a=j[`${s}_ankle`],wk=w[`${s}_knee`],wa=w[`${s}_ankle`],toe=j[`${s}_foot`],heel=j[`${s}_heel`];
        if(k&&a&&wk&&wa&&toe&&heel)observation.shinDrive[s]={imageX:(a.raw.x-k.raw.x)*aspect/torso,imageY:(a.raw.y-k.raw.y)/torso,worldX:(wa.raw.x-wk.raw.x)/span,worldY:(wa.raw.y-wk.raw.y)/span,worldZ:(wa.raw.z-wk.raw.z)/span,confidence:Math.min(k.confidence,a.confidence,wk.confidence,wa.confidence,toe.confidence,heel.confidence)};
      }

      for(const s of BODY_SIDES){
        const k=j[`${s}_knee`],a=j[`${s}_ankle`],toe=j[`${s}_foot`],wk=w[`${s}_knee`],wa=w[`${s}_ankle`];
        if(k&&a&&toe&&wk&&wa&&[k.raw.z,a.raw.z,toe.raw.z,wk.raw.z,wa.raw.z].every(Number.isFinite))
          observation.frontDepth[s]={rawShin:(k.raw.z-a.raw.z)/torso,rawToe:(k.raw.z-toe.raw.z)/torso,worldShin:(wk.raw.z-wa.raw.z)/span,
            confidence:Math.min(k.confidence,a.confidence,toe.confidence,wk.confidence,wa.confidence)};
      }
      observation.compactGuard=BODY_SIDES.every(s=>{
        const ws=(s+'_wrist') as JointName,es=(s+'_elbow') as JointName,ss=(s+'_shoulder') as JointName;
        if(!bodyPointVisible(j[ws],.85)||!bodyPointVisible(j[es],.85))return false;
        const h=j[ss].raw,b=j[es].raw,p=j[ws].raw;
        const x=(h.x-b.x)*aspect,y=h.y-b.y,u=(p.x-b.x)*aspect,v=p.y-b.y,den=Math.hypot(x,y)*Math.hypot(u,v);
        return den>1e-4&&Math.acos(Math.max(-1,Math.min(1,(x*u+y*v)/den)))*180/Math.PI<=40&&p.y-h.y<=.30*torso;
      });
      if(BODY_SIDES.every(s=>{const k=(s+'_wrist') as JointName;return bodyPointVisible(j[k],.60)&&!!w[k]&&w[k].confidence>=.60&&Object.values(w[k].raw).every(Number.isFinite);})){
        const hand=(s:Side)=>{const sk=(s+'_shoulder') as JointName,wk=(s+'_wrist') as JointName,js=j[sk].raw,jw=j[wk].raw,ws=w[sk].raw,ww=w[wk].raw;
          return {x:jw.x,y:jw.y,offsetX:(jw.x-js.x)*aspect/torso,offsetY:(jw.y-js.y)/torso,
            depth:(ww.z-ws.z)/span,confidence:Math.min(j[wk].confidence,w[wk].confidence)};};
        observation.suspension={depth:BODY_SIDES.reduce((v,s)=>v+w[(s+'_shoulder') as JointName].raw.z-w[(s+'_hip') as JointName].raw.z,0)/(2*span),hands:{left:hand('left'),right:hand('right')}};
      }
      this.fastHistory.push(observation);
      const sweepPrior=this.sweepHistory[this.sweepHistory.length-1];
      if(!fromSource||sweepPrior&&(observationAt<=sweepPrior.at||observationAt-sweepPrior.at>90||now-(sweepPrior.wallAt??sweepPrior.at)>110))this.sweepHistory=[];
      if(fromSource){this.sweepHistory=this.sweepHistory.filter(f=>observationAt-f.at<=245);this.sweepHistory.push(observation);}
      const cadencePrior=this.cadenceHistory[this.cadenceHistory.length-1];
      if(!fromSource||cadencePrior&&(observationAt<=cadencePrior.at||observationAt-cadencePrior.at>135||
          observationAt-cadencePrior.at<70||now-(cadencePrior.wallAt??cadencePrior.at)>155))this.cadenceHistory=[];
      const priorKnee=this.kneeDriveHistory[this.kneeDriveHistory.length-1];
      if(!fromSource||priorKnee&&(observationAt-priorKnee.at<27||observationAt-priorKnee.at>55||now-(priorKnee.wallAt??priorKnee.at)>85))this.kneeDriveHistory=[];
      if(fromSource){this.kneeDriveHistory=this.kneeDriveHistory.filter(f=>observationAt-f.at<=465);this.kneeDriveHistory.push(observation);}
      if(fromSource){this.cadenceHistory=this.cadenceHistory.filter(f=>observationAt-f.at<=440);this.cadenceHistory.push(observation);}
      const plantedPrior=this.plantedHistory[this.plantedHistory.length-1];
      if(!fromSource||plantedPrior&&(observationAt<=plantedPrior.at||observationAt-plantedPrior.at<60||observationAt-plantedPrior.at>140||now-plantedPrior.wallAt!>155||Math.abs(now-plantedPrior.wallAt!-(observationAt-plantedPrior.at))>56))this.plantedHistory=[];
      if(fromSource){this.plantedHistory=this.plantedHistory.filter(f=>observationAt-f.at<=470);this.plantedHistory.push(observation);}

      if(now>=this.next){
        const straightSides=BODY_SIDES.filter(s=>observedLongLegCardioKick(this.sweepHistory.slice(-4),s)||observedPivotSnapExtension(this.sweepHistory.slice(-4),s));
        if(straightSides.length===1){
          const side=straightSides[0],other=side==='left'?'right':'left',a=body[side];
          this.next=now+360;
          this.phase={side,measuredSide:side,at:now,minAngle:a.bend,minProjected:a.projected,dualExtensionSamples:0,flexFootY:a.ankle,samples:4,fired:true,support:{...feet[other]},before:[],
            kicked:{at:now,bend:a.bend,projected:a.projected,ankle:a.ankle,screenY:feet[side].y}};
          this.fastHistory=[];this.sweepHistory=[];this.history.push({at:now,feet});
          return {active:true,side,kind:'kick',fast:true};
        }
        const fastSides=BODY_SIDES.filter(s=>this.fastHistory.some((_,i)=>fastSideKickProof(this.fastHistory.slice(i),s)));
        if(fastSides.length===1){
          const side=fastSides[0],other=side==='left'?'right':'left',peak=this.fastHistory[this.fastHistory.length-3];
          const a=peak.legs[side];
          // This contact has its own measured recovery; consume only after
          // the actual apex+return proof, with the ordinary leg cooldown.
          this.next=now+360;
          this.phase={side,measuredSide:side,at:peak.wallAt??peak.at,minAngle:a.bend,minProjected:a.projected,
            dualExtensionSamples:0,flexFootY:a.ankle,samples:3,fired:true,support:{...feet[other]},before:[],
            kicked:{at:peak.wallAt??peak.at,bend:a.bend,projected:a.projected,ankle:a.ankle,screenY:peak.feet[side].y}};
          this.fastHistory=[];this.history.push({at:now,feet});
          return {active:true,side,kind:'kick',fast:true};
        }
      }
    }else {this.fastHistory=[];this.sweepHistory=[];this.cadenceHistory=[];this.kneeDriveHistory=[];this.plantedHistory=[];}
    const stableSupport:Record<Side,boolean>={left:false,right:false};
    const candidates=BODY_SIDES.filter(s=>{
      const o=s==='left'?'right':'left',a=body[s],b=body[o];
      const supportVisible=(['heel','foot'] as const).some(part=>bodyPointVisible(j[`${o}_${part}`],.43));
      // During foreshortening the pose model may swap left/right legs.
      // A stable support location remains useful regardless of the name
      // assigned to that foot in the earlier frame.
      const supportStable=this.history.some(f=>now-f.at>=90&&now-f.at<=185&&BODY_SIDES.some(old=>
        Math.abs(f.feet[old].y-feet[o].y)<.13*torso&&Math.abs(f.feet[old].x-feet[o].x)<.18*torso));
      stableSupport[s]=supportStable;
      // Observe the chamber while the support foot is settling. Only accept
      // a strike after plant stability is proven; otherwise quick step-kicks
      // lose the only flexed-knee frame before the old 90ms test is ready.
      return supportVisible&&b.bend>112&&b.knee>.55&&b.ankle>1.15
        &&a.knee<.55&&a.ankle<1.60&&Number.isFinite(a.bend)
        &&feet[o].y-hipY>.67*torso&&(feet[o].y-feet[s].y)>.23*torso
        &&j[`${o}_knee`].raw.y-j[`${s}_knee`].raw.y>.19*torso;
    });
    this.history.push({at:now,feet});
    if(candidates.length!==1){
      if(this.phase){this.phase.dualExtensionSamples=0;this.phase.rechamber=undefined;}
      // Brief pose noise during extension must not relabel another leg.
      if(this.phase&&!this.phase.fired&&!this.phase.repeatOnly&&now-this.phase.at<550)return {active:true};
      if(this.phase&&body[this.phase.side].knee>.68)this.phase=undefined;
      return {active:false};
    }
    const side=candidates[0],a=body[side],other=side==='left'?'right':'left';
    const previous=this.phase;
    const samePhysicalSupport=previous&&now-previous.at<650&&
      Math.hypot(feet[other].x-previous.support.x,feet[other].y-previous.support.y)<.30*torso;
    // Keep the anatomical side decided in the chamber while the same
    // support foot stays planted, even if the detector's labels swap.
    if(!previous||(!samePhysicalSupport&&previous.measuredSide!==side)){
      if(!previous&&now>=this.next&&observedSparseSideLeanExtension(this.cadenceHistory.slice(-4),side)){
        this.phase={side,measuredSide:side,at:now,minAngle:a.bend,minProjected:a.projected,dualExtensionSamples:0,flexFootY:a.ankle,samples:4,fired:true,support:{...feet[other]},before:[],
          kicked:{at:now,bend:a.bend,projected:a.projected,ankle:a.ankle,screenY:feet[side].y}};
        this.next=now+360;return {active:true,side,kind:'kick'};
      }
      if(a.bend>125)return {active:false};
      this.phase={side,measuredSide:side,at:now,minAngle:a.bend,minProjected:a.projected,dualExtensionSamples:0,flexFootY:a.ankle,samples:1,fired:false,support:{...feet[other]},before:this.history.filter(f=>f.at<now&&now-f.at<=185)};
      // An actual sparse preparatory fold and opening can precede the
      // first eligible chamber. Consume only the proven new same-side
      // chamber with the independently planted support.
      if(!previous&&stableSupport[side]&&now>=this.next&&observedVerySparseRoundSweep(this.cadenceHistory.slice(-4),side)){
        this.phase.fired=true;this.phase.kicked={at:now,bend:a.bend,projected:a.projected,ankle:a.ankle,screenY:feet[side].y};
        this.next=now+360;return {active:true,side,kind:'kick'};
      }
      return {active:true};
    }
    const p=this.phase!;const sameMeasuredSide=p.measuredSide===side;p.measuredSide=side;p.samples++;
    if(p.fired){
      // Count a second airborne kick only after a new observed compact
      // chamber, not a held extension, a single noisy knee angle, or a
      // return held as a knee. The planted foot must remain trustworthy.
      const k=p.kicked;
      const refold=!!k&&now-k.at>=100&&sameMeasuredSide&&stableSupport[side]&&
        Math.hypot(feet[other].x-p.support.x,feet[other].y-p.support.y)<.22*torso&&
        a.bend<=95&&k.bend-a.bend>=30&&a.projected<=85&&k.projected-a.projected>=35&&
        a.ankle-k.ankle>=.30&&feet[side].y-k.screenY>=.15*torso;
      if(!refold){p.rechamber=undefined;return {active:true};}
      const r=p.rechamber;
      if(!r||now-r.lastAt>150){
        p.rechamber={at:now,lastAt:now,samples:1,minAngle:a.bend,minProjected:a.projected,flexFootY:a.ankle};
        return {active:true};
      }
      r.samples++;r.lastAt=now;
      if(a.bend<r.minAngle){r.minAngle=a.bend;r.flexFootY=a.ankle;}
      r.minProjected=Math.min(r.minProjected,a.projected);
      if(r.samples>=2&&now-r.at>=25){
        // Same anatomical side, fresh measured chamber, and the existing
        // attack cooldown. A return chamber alone cannot award a knee.
        this.phase={side:p.side,measuredSide:side,at:r.at,minAngle:r.minAngle,minProjected:r.minProjected,
          dualExtensionSamples:0,flexFootY:r.flexFootY,samples:r.samples,fired:false,
          support:{...feet[other]},before:p.before,repeatOnly:true};
      }
      return {active:true};
    }
    if(a.bend<p.minAngle){p.minAngle=a.bend;p.flexFootY=a.ankle;}
    if(Number.isFinite(a.projected))p.minProjected=Number.isFinite(p.minProjected)?Math.min(p.minProjected,a.projected):a.projected;
    if(now-p.at>950){
      // Expired airborne recovery is not a new knee chamber. Wait for a
      // real landing rather than letting the held leg initialize again.
      if(p.repeatOnly){p.fired=true;p.kicked=undefined;return {active:true};}
      this.phase=undefined;return {active:false};
    }
    const extend=a.bend>=115&&a.bend-p.minAngle>=27&&p.flexFootY-a.ankle>.24;
    // Near a front kick, foreshortening may cap BOTH estimated knee
    // angles well below an anatomically straight leg. Require a genuine
    // observed compact chamber and a high, rising foot with large opening
    // in BOTH streams for two consecutive observations. A held or merely
    // raised bent knee cannot satisfy this alternative.
    const dual=foreshortenedKickProof(a,p.minAngle,p.minProjected,p.flexFootY,
      j[`${side}_ankle`].raw.y-hipY,j[`${side}_knee`].raw.y-hipY,torso);
    p.dualExtensionSamples=dual?p.dualExtensionSamples+1:0;
    const observedPivot=extend&&p.minAngle<=65&&p.minProjected<=65&&plantedPivotKickProof(this.fastHistory.slice(-5),side);
    const sparseRound=stableSupport[side]&&p.samples>=2&&sameMeasuredSide&&p.measuredSide===p.side&&observedSparseRoundSweepApproach(this.cadenceHistory.slice(-4),side);
    const profileHighRelease=extend&&p.samples>=4&&sameMeasuredSide&&p.measuredSide===p.side&&observedHighProfilePivotRelease(this.sweepHistory.slice(-5),side);
    const observedLateral=profileHighRelease||sparseRound||stableSupport[side]&&p.samples>=3&&sameMeasuredSide&&p.measuredSide===p.side&&
      (this.fastHistory.some((_,i)=>lateralSweepKickProof(this.fastHistory.slice(i),side))||this.sweepHistory.some((_,i)=>lateralSweepKickProof(this.sweepHistory.slice(i),side,true))||observedRoundSweepApproach(this.sweepHistory.slice(-6),side)||cadenceSweepProof(this.cadenceHistory.slice(-4),side)||observedObliqueCadenceKick(this.cadenceHistory.slice(-4),side)||cadenceReturnSweepProof(this.cadenceHistory.slice(-5),side));
    if(extend&&!dual&&!observedLateral&&observedSuspendedKneeFold(this.sweepHistory.slice(-4),side)){
      // Reserve this physical chamber, but do not charge hit cooldown.
      p.fired=true;p.kicked=undefined;return {active:true};
    }
    if(now>=this.next&&p.samples>=2&&((extend||p.dualExtensionSamples>=2)&&(stableSupport[side]||observedPivot)||observedLateral)){
      p.fired=true;p.kicked={at:now,bend:a.bend,projected:a.projected,ankle:a.ankle,screenY:feet[side].y};this.next=now+360;return {active:true,side:this.strikeSide(p,side,feet[other],torso),kind:'kick'};
    }
    // Time the actual high bent knee, not the first small lifting frame.
    // Otherwise a preliminary step consumes the kick as a knee strike before
    // the shin extends. Allow brief flexion but require a sustained chamber.
    if(a.bend<100&&a.knee<.20)p.highSince??=now;
    else p.highSince=undefined;
    const translatedKneeSupport=sameMeasuredSide&&p.measuredSide===p.side&&
      compactKneeTranslatedSupportProof(this.fastHistory.slice(-6),side);
    const shortKnee=sameMeasuredSide&&p.measuredSide===p.side&&stableSupport[side]&&
      (this.kneeDriveHistory.some((_,i)=>shortKneeDriveProof(this.kneeDriveHistory.slice(i),side))||observedSparseCompactKnee(this.plantedHistory.slice(-6),side));
    if(!p.repeatOnly&&now>=this.next&&p.samples>=4&&shortKnee){
      const front=observedFrontalToeDriveSubtype(this.cadenceHistory.slice(-4),side);
      p.fired=true;this.next=now+360;return {active:true,side,kind:front?'kick':'knee'};
    }
    if(!p.repeatOnly&&now>=this.next&&p.samples>=4&&(stableSupport[side]||translatedKneeSupport)&&p.highSince!==undefined&&now-p.highSince>=200&&now-p.at>=320){
      if(sameMeasuredSide&&p.measuredSide===p.side&&(observedPlantedLungeKnee(this.cadenceHistory.slice(-5),side,p.before)||observedSparsePlantedLungeLoad(this.cadenceHistory.slice(-5),side,p.before)||observedPhasePlantedLunge(this.plantedHistory.slice(-4),side,p.before)||observedGridPlantedLunge(this.plantedHistory.slice(-5),side,p.before)||observedMidCadencePlantedLunge(this.sweepHistory.slice(-4),side,p.before))){p.fired=true;return {active:true};}
      const front=sameMeasuredSide&&p.measuredSide===p.side&&stableSupport[side]&&observedFrontalToeDriveSubtype(this.cadenceHistory.slice(-4),side);
      p.fired=true;this.next=now+360;return {active:true,side:this.strikeSide(p,side,feet[other],torso),kind:front?'kick':'knee',reserveReturn:translatedKneeSupport&&!stableSupport[side]};
    }
    return {active:true};
  }
}

/** Reserve arms during a visibly raised side-leg or its recovery, even
 * if the supporting shoe is cropped. This is NOT evidence for a kick:
 * only use actual visible active knee/ankle and other knee geometry.
 * A side extension can move primarily horizontally below hip height. */
export function sideLegReservation(j:PoseSample['joints'],hipY:number,torso:number,aspect:number){
 if(!Number.isFinite(hipY)||!Number.isFinite(torso)||torso<=0||!Number.isFinite(aspect)||aspect<=0)return false;
 return BODY_SIDES.some(side=>{
  const other=side==='left'?'right':'left';
  const k=j[`${side}_knee`],a=j[`${side}_ankle`],o=j[`${other}_knee`],h=j[`${side}_hip`];
  if(!k||!a||!o||!h||!bodyPointVisible(k,.55)||!bodyPointVisible(a,.55)||
   !bodyPointVisible(o,.55)||!bodyPointVisible(h,.45))return false;
  // The existing leg reservation covers an entirely visible support
  // foot. This extension is only for a visibly bottom-cropped shoe,
  // not for arbitrary side stances with both feet in frame.
  const bottom=(part:'ankle'|'heel'|'foot',min:number)=>{
    const point=j[`${other}_${part}`];
    return !!point&&point.confidence>=.45&&Number.isFinite(point.raw.y)&&point.raw.y>=min;
  };
  if(!bottom('ankle',.95)&&!bottom('heel',.985)&&!bottom('foot',.985))return false;
  const raised=(k.raw.y-hipY)/torso,lower=(o.raw.y-hipY)/torso;
  return raised>-.15&&raised<.35&&lower>.65&&lower-raised>.60&&
   (a.raw.y-hipY)/torso>.30&&(a.raw.y-hipY)/torso<1.20&&Math.abs(a.raw.x-h.raw.x)*aspect/torso>.90;
 });
}

/** High active leg with a genuinely bottom-cropped supporting shoe.
 * A moderately reliable visible ankle can veto an arm candidate, never
 * award a kick. Require two consecutive observations in the caller. */
export function croppedHighLegReservation(j:PoseSample['joints'],hipY:number,torso:number){
 if(!Number.isFinite(hipY)||!Number.isFinite(torso)||torso<=0)return false;
 return BODY_SIDES.some(side=>{
  const other=side==='left'?'right':'left';
  const k=j[`${side}_knee`],a=j[`${side}_ankle`],o=j[`${other}_knee`];
  if(!k||!a||!o||!bodyPointVisible(k,.55)||!bodyPointVisible(a,.42)||
    !bodyPointVisible(o,.55))return false;
  // The missing-support ambiguity must actually be present: a clearly
  // measured support ankle with only its toe out of frame stays on the
  // established high-leg route. A low-confidence extrapolation alone
  // is insufficient without both observed knees and the active ankle.
  const support=j[`${other}_ankle`];
  if(!support||!Number.isFinite(support.confidence)||support.confidence<.40||support.confidence>.65||
    !Number.isFinite(support.raw.y)||support.raw.y<.985||!Number.isFinite(support.raw.z)||
    !(support.raw.x>.015&&support.raw.x<.985))return false;
  const raised=(k.raw.y-hipY)/torso,lower=(o.raw.y-hipY)/torso;
  return raised<-.20&&lower>.50&&lower-raised>.85&&
   (a.raw.y-hipY)/torso<.30&&(o.raw.y-a.raw.y)/torso>.55;
 });
}

export class BodyLegs {
  private floor?: Pose;
  private standingSince = -Infinity;
  private phases: Partial<Record<Side, Phase>> = {};
  private nextAt = -Infinity;
  private observed = false;
  private newFloor?: {from:number;pose:Pose};
  private jumped = false;
  private jumps:JumpFrame[]=[];
  private landingUntil=-Infinity;
  private highLegUntil=-Infinity;
  private croppedHighUntil=-Infinity;
  private croppedHighPrevious=-Infinity;
  private metricLeg=new MetricLegCue();
  private readonly supineKnee=new SupineKneeEvidence();
  private readonly elevatedSupport=new ElevatedSupportKnee();
  private readonly launch=new AirborneLaunchEvidence();
  private readonly tuck=new BilateralTuckEvidence();
  private readonly split=new SplitStepJumpEvidence();
  private readonly crescent=new CrescentSweepEvidence();
  private support: Record<Side, { from: number; y: number; x: number; z: number } | undefined> = { left: undefined, right: undefined };

  private readonly ordinarySupport=new OrdinarySupportEvidence();
  reset(): void {
    this.ordinarySupport.reset();
    this.supineKnee.reset();
    this.elevatedSupport.reset();
    this.floor = undefined;
    this.standingSince = -Infinity;
    this.phases = {};
    this.observed = false;
    this.newFloor = undefined;
    this.jumped = false;
    this.launch.reset();this.tuck.reset();this.split.reset();this.crescent.reset();this.jumps=[];this.landingUntil=-Infinity;this.highLegUntil=-Infinity;this.metricLeg.reset();
    this.croppedHighUntil=this.croppedHighPrevious=-Infinity;
    this.support = { left: undefined, right: undefined };
  }

  reserveObservedHingedExtension(now:number){this.nextAt=Math.max(this.nextAt,now+360);this.phases={};this.metricLeg.reset();this.highLegUntil=Math.max(this.highLegUntil,now+160);}
  update(sample: PoseSample, now: number): { status: 'feet' | 'stand' | 'ready'; event?: GameEvent; active?: boolean; croppedHigh?:boolean; fastSide?:boolean; reserveReturn?:boolean } {
    const j = sample.joints;
    this.supineKnee.update(sample,now);
    this.elevatedSupport.update(sample,now);
    if(sample.metricExpected&&!sample.worldJoints){this.reset();return {status:'stand'};}
    this.ordinarySupport.update(sample,now);
    const floorSupported=this.ordinarySupport.floorSupported();
    const launch=this.launch.update(sample,now);
    const tuck=this.tuck.update(sample,now);
    const split=this.split.update(sample,now);
    const crescent=this.crescent.update(sample,now);
    // An actual staggered takeoff can keep a high-leg reservation active.
    // Prove both shoes airborne before that reservation returns early.
    // Still use the shared jump/leg cooldown, and clear any stale chamber.
    if(((launch||tuck)&&!this.jumped||split)&&now>=this.nextAt&&now>=this.landingUntil){
      this.jumped=true;this.nextAt=now+350;this.landingUntil=now+300;
      this.phases={};this.metricLeg.reset();this.launch.reset();this.tuck.reset();this.split.reset();this.crescent.reset();this.jumps=[];
      return {status:'ready',active:true,event:{type:'jump',name:'jump',timestamp:now,humanId:'human-0',confidence:.85,payload:{}}};
    }
    if(crescent&&floorSupported)this.crescent.reset();
    if(crescent&&!floorSupported&&now>=this.nextAt&&now>=this.landingUntil){
      this.nextAt=now+360;this.highLegUntil=now+160;this.phases={};this.metricLeg.reset();this.crescent.reset();this.launch.reset();this.tuck.reset();this.split.reset();
      return {status:'ready',active:true,fastSide:true,reserveReturn:true,event:{type:'attack',name:'kick_'+crescent,
        timestamp:now,humanId:'human-0',confidence:.85,payload:{side:crescent,subtype:'kick'}}};
    }
    // Reserve obvious high leg motion even when specific kick geometry is
    // unreliable (for example a side-view kick returning to the floor).
    // Balancing arms should not become punches. This does not create a hit,
    // and only full-body metric mode with both knees/ankles visible uses it.
    const syNow=Math.max(.065,(j.left_hip.raw.y+j.right_hip.raw.y-j.left_shoulder.raw.y-j.right_shoulder.raw.y)*.5);
    const hipNow=(j.left_hip.raw.y+j.right_hip.raw.y)*.5;
    if(sample.worldJoints&&BODY_SIDES.every(s=>bodyPointVisible(j[`${s}_knee`],.55)&&bodyPointVisible(j[`${s}_ankle`],.55))){
      const high=BODY_SIDES.some(s=>{
        const other=s==='left'?'right':'left';
        const a=j[`${s}_ankle`].raw.y,k=j[`${s}_knee`].raw.y;
        const b=j[`${other}_ankle`].raw.y,q=j[`${other}_knee`].raw.y;
        return a-hipNow<.42*syNow&&k-hipNow<.23*syNow&&
          b-hipNow>.95*syNow&&q-hipNow>.40*syNow&&b-a>.78*syNow;
      });
      if(high)this.highLegUntil=now+150;
    }
    // Unlike earning a leg hit, preventing a balancing-arm phantom
    // does not need an inferred or cropped supporting ankle.
    if(sample.worldJoints&&sample.imageAspect&&sideLegReservation(j,hipNow,syNow,sample.imageAspect))
      this.highLegUntil=Math.max(this.highLegUntil,now+180);
    const croppedProof=!!sample.worldJoints&&croppedHighLegReservation(j,hipNow,syNow);
    if(croppedProof){
      const gap=now-this.croppedHighPrevious;
      if(gap>0&&gap<=115)this.croppedHighUntil=now+180;
      this.croppedHighPrevious=now;
    }else this.croppedHighPrevious=-Infinity;
    const croppedHigh=now<this.croppedHighUntil;
    const highReserved=now<this.highLegUntil||croppedHigh;
    const metricCue=now>=this.landingUntil?this.metricLeg.update(sample,now):{active:false};
    if(metricCue.side&&metricCue.kind&&floorSupported){
      // Reject the contact, while retaining ordinary balance reservation
      // and the existing global attack timer. Clear the bad chamber.
      this.metricLeg.reset();this.phases={};
      return {status:'ready',active:true,croppedHigh};
    }
    if(metricCue.side&&metricCue.kind==='knee'&&this.elevatedSupport.rejects(metricCue.side)){
      this.metricLeg.discardKneeCandidate();this.phases={};
      return {status:'ready',active:true,croppedHigh};
    }
    if(metricCue.side&&metricCue.kind&&now>=this.nextAt){
      if(metricCue.fast)this.highLegUntil=Math.max(this.highLegUntil,now+160);
      this.nextAt=now+360;this.phases={};
      if(metricCue.kind==='knee'&&this.supineKnee.rejects(metricCue.side))return {status:'ready',active:true,croppedHigh};
      return {status:'ready',active:true,croppedHigh,fastSide:metricCue.fast,reserveReturn:metricCue.reserveReturn,event:{type:'attack',name:metricCue.kind+'_'+metricCue.side,
        timestamp:now,humanId:'human-0',confidence:.85,payload:{side:metricCue.side,subtype:metricCue.kind}}};
    }
    if(metricCue.active)return {status:'ready',active:true,croppedHigh};
    if (!BODY_SIDES.every(side => bodyPointVisible(j[`${side}_knee`], .48)
      && bodyPointVisible(j[`${side}_ankle`], .51)
      && (['heel', 'foot'] as const).some(part => bodyPointVisible(j[`${side}_${part}`], .43)))) {
      // Foot loss invalidates strike/floor baselines, not the independently
      // observed short balance reservation. Its expiry cannot be extended
      // by missing observations. Full recognition interruptions still reset it.
      const until=this.croppedHighUntil,previous=this.croppedHighPrevious;
      this.reset();this.croppedHighUntil=until;this.croppedHighPrevious=previous;
      return { status: 'feet', active: highReserved, croppedHigh };
    }
    const foot = (side: Side): Foot => {
      const a = j[`${side}_ankle`].raw, k = j[`${side}_knee`].raw;
      return { x: a.x, y: a.y, z: a.z, ky: k.y, kz: k.z };
    };
    const hipY = (j.left_hip.raw.y + j.right_hip.raw.y) / 2;
    const sy = Math.max(.065, hipY - (j.left_shoulder.raw.y + j.right_shoulder.raw.y) / 2);
    const curr = { left: foot('left'), right: foot('right'), hipY, sy };
    const level = Math.abs(curr.left.y - curr.right.y) < .20 * sy;
    const tall = BODY_SIDES.every(side => curr[side].ky - hipY > .29 * sy && curr[side].y - curr[side].ky > .28 * sy);
    if (!this.floor) {
      if (!level || !tall) {
        this.observed = false;
        return { status: 'stand', active: highReserved, croppedHigh };
      }
      if (!this.observed) { this.standingSince = now; this.observed = true; }
      if (now - this.standingSince < 160) return { status: 'stand', active: highReserved, croppedHigh };
      this.floor = curr;
      return { status: 'ready', ...(croppedHigh?{active:true,croppedHigh}:{}) };
    }
    const floor = this.floor;
    const scale = floor.sy;
    const hipRise = (floor.hipY - hipY) / scale;
    const rises = BODY_SIDES.map(side => (floor[side].y - curr[side].y) / scale);
    const grounded = rises.every(r => Math.abs(r) < .15) && level;
    const send = (name: string, side?: Side): GameEvent => ({
      type: side ? 'attack' : 'jump', name, timestamp: now, humanId: 'human-0', confidence: .85,
      payload: side ? { side, subtype: name.startsWith('kick') ? 'kick' : 'knee' } : {}
    });

    if (grounded && now>=this.landingUntil) this.jumped = false;

    // Metric camera poses: a real small jump can lift the image-space ankles
    // by less than the legacy synthetic threshold. Require simultaneous
    // upward travel of hips and both feet AND changing leg geometry so a
    // stationary camera reframe/one raised foot does not become a jump.
    const metric=sample.worldJoints;
    if(metric){
      const parts=['left_hip','right_hip','left_knee','right_knee','left_ankle','right_ankle','left_shoulder','right_shoulder'] as const;
      const valid=parts.every(n=>metric[n]&&metric[n].confidence>=.45&&Object.values(metric[n].raw).every(Number.isFinite));
      if(valid){
        const q=(n:typeof parts[number])=>metric[n].raw;
        const d=(a:ReturnType<typeof q>,b:ReturnType<typeof q>)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
        const width=d(q('left_shoulder'),q('right_shoulder'));
        const angle=(s:Side)=>{
          const h=q(`${s}_hip`),k=q(`${s}_knee`),a=q(`${s}_ankle`);
          const u={x:h.x-k.x,y:h.y-k.y,z:h.z-k.z},v={x:a.x-k.x,y:a.y-k.y,z:a.z-k.z};
          const den=Math.hypot(u.x,u.y,u.z)*Math.hypot(v.x,v.y,v.z);
          return den<.0001?NaN:Math.acos(Math.max(-1,Math.min(1,(u.x*v.x+u.y*v.y+u.z*v.z)/den)))*180/Math.PI;
        };
        const knees:[number,number]=[angle('left'),angle('right')];
        if(width>.12&&width<.8&&knees.every(Number.isFinite)){
          const contact=(s:Side):JumpFoot|undefined=>{
            const toe=j[`${s}_foot`],heel=j[`${s}_heel`];
            if(!bodyPointVisible(toe,.75)||!bodyPointVisible(heel,.75))return;
            return {toe:{x:toe.raw.x,y:toe.raw.y},heel:{x:heel.raw.x,y:heel.raw.y}};
          };
          const lc=contact('left'),rc=contact('right');
          const frame:JumpFrame={at:now,hip:hipY,feet:[curr.left.y,curr.right.y],
            spread:d(q('left_ankle'),q('right_ankle'))/width,knees,
            legReach:(d(q('left_ankle'),q('left_hip'))+d(q('right_ankle'),q('right_hip')))/(2*width),
            torso:sy,sourceAt:sample.observationTime,sourceInvalid:sample.observationTimeInvalid,contacts:lc&&rc?[lc,rc]:undefined};
          this.jumps=this.jumps.filter(x=>now-x.at<=200);
          const ascending=this.jumps.some(p=>{
            const dt=now-p.at;if(dt<65||dt>160)return false;
            const up=(p.hip-frame.hip)/scale,foot=frame.feet.map((y,i)=>(p.feet[i]-y)/scale);
            const moving=Math.abs(frame.spread-p.spread)>.12||
              (frame.knees[0]-p.knees[0]>9&&frame.knees[1]-p.knees[1]>9)||
              Math.abs(frame.legReach-p.legReach)>.10;
            return up>.09&&foot.every(x=>x>.055)&&Math.abs(foot[0]-foot[1])<.14&&moving;
          });
          const pivotPlanted=plantedPivotJumpVeto(frame,this.jumps,scale)||observedOpeningStepJumpVeto(frame,this.jumps,scale)||abruptPlantedScaleJumpVeto(frame,this.jumps,scale)||observedCrossingStepJumpVeto(frame,this.jumps,scale);
          this.jumps.push(frame);
          const symmetricLegs=Math.abs(knees[0]-knees[1])<30&&
            Math.abs(q('left_ankle').y-q('right_ankle').y)<.40*width;
          const smallJump=level&&rises.every(r=>r>.07)&&hipRise>.14&&ascending&&symmetricLegs&&!pivotPlanted;
          if(smallJump&&now>=this.nextAt&&!this.jumped){
            this.jumped=true;this.nextAt=now+350;this.landingUntil=now+300;this.phases={};this.split.reset();
            return {status:'ready',event:send('jump'),active:true};
          }
        }else this.jumps=[];
      }else this.jumps=[];
      if(now<this.landingUntil)return {status:'ready',active:true};
    } else this.jumps=[];




    // Both feet and the hips need to rise. Standing up or bobbing the head is not a jump.
    if (!metric && rises.every(r => r > .205) && hipRise > .18 && level) {
      this.phases = {};
      if (!this.jumped && now >= this.nextAt) {
        this.jumped = true;
        this.nextAt = now + 420;
        if(metric)this.landingUntil=now+300;
        return { status: 'ready', event: send('jump'), active: true };
      }
      return { status: 'ready', active: true };
    }

    // If the phone is reframed or the player settles at a new distance,
    // ordinary floor EMA cannot converge once both feet are outside its
    // small grounded window. Accept the new floor only after a quiet,
    // level, tall stance with matched vertical movement of both feet/hips.
    const meanRise=(rises[0]+rises[1])*.5;
    const priorLegLength=(floor.left.y+floor.right.y)*.5-floor.hipY;
    const scaleStretch=(priorLegLength/scale)*(sy-scale)/scale;
    const coherent=!grounded&&level&&tall&&Math.abs(rises[0]-rises[1])<.09
      &&Math.abs(meanRise-hipRise+scaleStretch)<.17&&Math.abs(meanRise)<.53;
    if(coherent){
      const trial=this.newFloor;
      const settled=trial&&Math.abs(curr.hipY-trial.pose.hipY)<.08*scale&&BODY_SIDES.every(side=>
        Math.abs(curr[side].y-trial.pose[side].y)<.075*scale&&
        Math.abs(curr[side].x-trial.pose[side].x)<.085*scale&&
        Math.abs(curr[side].z-trial.pose[side].z)<.11*scale);
      if(!settled)this.newFloor={from:now,pose:curr};
      else if(now-trial.from>=460){
        this.floor=curr;this.newFloor=undefined;this.phases={};this.support={left:undefined,right:undefined};
        this.jumped=false;
        return {status:'ready'};
      }
    }else this.newFloor=undefined;

    let active = highReserved;
    for (const [i, side] of BODY_SIDES.entries()) {
      const other = BODY_SIDES[1 - i];
      const legsApart = (curr[other].y - curr[side].y - (floor[other].y - floor[side].y)) / scale;
      const kneeRise = ((floor[side].ky - floor[other].ky) - (curr[side].ky - curr[other].ky)) / scale;
      const planted = Math.abs(rises[1 - i]) < .17 && Math.abs(hipRise) < .42;
      const support = this.support[other];
      if (!planted || !support || Math.max(Math.abs(support.y - curr[other].y),
        Math.abs(support.x - curr[other].x), .65 * Math.abs(support.z - curr[other].z)) > .15 * scale) {
        this.support[other] = planted ? { from: now, x: curr[other].x, y: curr[other].y, z: curr[other].z } : undefined;
      }
      if (legsApart < .15 || !planted) {
        delete this.phases[side];
        continue;
      }
      if (now - (this.support[other]?.from ?? now) < 80 || legsApart < .24 || kneeRise < .16 || rises[i] < .22) continue;
      active = true;
      const phase = this.phases[side] ??= { at: now, samples: 0, fired: false };
      phase.samples++;
      if (phase.fired || phase.samples < 2 || now < this.nextAt) continue;
      const depth = (floor[side].z - floor[other].z - curr[side].z + curr[other].z) / scale;
      const shinForward = (curr[side].kz - curr[side].z - (floor[side].kz - floor[side].z)) / scale;
      const kick = depth > .38 && shinForward > .19;
      // A lift becomes a knee attack only after a brief hold, giving extension priority.
      if (kick || !metric && now - phase.at >= 230) {
        if(floorSupported){delete this.phases[side];continue;}
        phase.fired = true;
        this.nextAt = now + 330;
        return { status: 'ready', event: send(`${kick ? 'kick' : 'knee'}_${side}`, side), active, croppedHigh };
      }
    }
    // Follow slow camera drift only while both feet are down; never learn an elevated foot as floor.
    if (grounded && tall && !active && Math.abs(hipRise) < .36) {
      const mix = (a: number, b: number) => a + .075 * (b - a);
      for (const side of BODY_SIDES) {
        for (const key of ['x', 'y', 'z', 'ky', 'kz'] as const) floor[side][key] = mix(floor[side][key], curr[side][key]);
      }
      floor.hipY = mix(floor.hipY, hipY);
      floor.sy = mix(scale, sy);
    }
    return { status: 'ready', active, croppedHigh };
  }
}
