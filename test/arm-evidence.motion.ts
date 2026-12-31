import { runPhase68ProjectedReciprocal } from './phase68-projected-reciprocal-proof';
import {collapsedGuardHookVeto,turningLowGuardReturnVeto,closeRetreatingSegmentVeto,occludedSideStepStraightVeto} from "../src/games/fat-fighter/ArmMotionEvidence";
import {lowRopeHookVeto,lowGuardReentryVeto} from "../src/games/fat-fighter/ArmMotionEvidence";
import {repeatRecoveryContinuous,repeatRecoveryObservation} from "../src/games/fat-fighter/UpperBodyRecognition";
import {fastCloseRepeatProof} from "../src/games/fat-fighter/ArmMotionEvidence";
import {UpperProfileStraight,upperProfileOpeningProof} from '../src/games/fat-fighter/UpperProfileStraight';
import assert from 'node:assert/strict';
import {BodyPosePipeline} from '../src/games/fat-fighter/BodyPosePipeline';
import {staggeredLateralCircleProof,partialBilateralLiftProof,ArmMotionEvidence,sparseSettledReturn,sparseRestCadence,midCadenceCompactRest,bilateralLowSpreadProof,foldedLowOutwardVeto,lowCompactReturnProof,highCadenceCompactReacquire,bilateralLateralPressProof,loweringCurlVeto,trailingStraightVeto,danglingStraightVeto,quickCompactReacquire,loweringGuardHookVeto,closeStrikeGeometry,nonCloseCoverVeto,heldCoverAfterOtherHit,foreshortenedStraightEvidence,foldedStrikeVeto,edgeRiseProof,edgeStraightProof,lowReturnVeto,compactReturnProof,bodyOpeningProof,foldedReturnProof,bodyProjectionProof,passiveOppositeProof,edgeOtherReturned,raisedElbowExercise,bentLowExercise,sparseCompactReturnProof,sparseHighStraightProof,sparseBodyStraightProof,bilateralLowVerticalProof} from '../src/games/fat-fighter/ArmMotionEvidence';
import {decodeReplay,encodePoints,frameSample,syntheticReplay} from '../src/games/fat-fighter/PoseReplays';
import {profileStraightProof,compactProfileStraightProof,profileStandingProof} from '../src/games/fat-fighter/ProfileStraightCue';
import {bodyFacingAway} from '../src/games/fat-fighter/BodyGestures';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {JOINT_NAMES,type Vec3,type JointName} from '../src/core/types';
const pos=(x:number,y:number,z:number):Vec3=>({x,y,z});
const base=frameSample(syntheticReplay().frames[0],0)!;
const sideList=['left','right'] as const;
type Side=typeof sideList[number];
type Patch=Partial<Record<JointName,Vec3>>;
const metric:Patch={nose:pos(0,-.72,-.05)};
for(const s of sideList){
  const sign=s==='left'?1:-1;
  metric[`${s}_shoulder`]=pos(sign*.18,-.47,0);
  metric[`${s}_elbow`]=pos(sign*.22,-.26,-.015);
  metric[`${s}_wrist`]=pos(sign*.14,-.47,-.18);
}
const clone=(p:Vec3)=>({...p});
const frame=(i:number,t:number,raw:Patch={},world:Patch={}):PoseSample=>{
 const joints=Object.fromEntries(JOINT_NAMES.map(n=>[n,{raw:clone(raw[n]??base.joints[n].raw),confidence:.98}])) as PoseSample['joints'];
 const worldJoints=Object.fromEntries(JOINT_NAMES.map(n=>[n,{raw:clone(world[n]??metric[n]??pos(0,0,0)),confidence:.98}])) as PoseSample['joints'];
 return {source:'metric-fixture',timestamp:t,frame:i,joints,worldJoints};
};
const strike=(s:Side,t:number):{raw:Patch;world:Patch}=>{
 const sign=s==='left'?1:-1;
 const from=metric[`${s}_wrist`]!,el=metric[`${s}_elbow`]!;
 const target=pos(sign*.16,-.39,-.56),targetEl=pos(sign*.20,-.36,-.27);
 const lerp=(p:Vec3,q:Vec3)=>pos(p.x+(q.x-p.x)*t,p.y+(q.y-p.y)*t,p.z+(q.z-p.z)*t);
 return {raw:{[`${s}_wrist`]:pos(base.joints[`${s}_wrist`].raw.x,.40-.01*t,-.45*t)},
 world:{[`${s}_wrist`]:lerp(from,target),[`${s}_elbow`]:lerp(el,targetEl)}};
};
for(const profile of ['full','upper'] as const){
 for(let trial=0;trial<100;trial++){
  const pipe=new BodyPosePipeline(profile);let t=1000,i=0;const hits:string[]=[];
  for(let k=0;k<38;k++){
   t+=20+trial%25;
   // Real failure mode: both screen-space Z estimates bounce together,
   // despite a still guard and unchanged metric shoulder/elbow/wrist geometry.
   const z=-.5-.15*Math.sin(k*1.42+trial*.17);
   const raw={left_wrist:pos(.44,.40,z),right_wrist:pos(.56,.40,z)};
   hits.push(...pipe.step(frame(i++,t,raw),t).events.filter(e=>e.type==='attack').map(e=>e.name));
  }
  assert.deepEqual(hits,[],profile+' depth jitter produced a false attack');
 }
 for(const action of ['left','right','push'] as const){
  const pipe=new BodyPosePipeline(profile);const hits:string[]=[];let t=1000,i=0;
  function feed(raw:Patch={},world:Patch={}){
   t+=33;hits.push(...pipe.step(frame(i++,t,raw,world),t).events.filter(e=>e.type==='attack').map(e=>e.name));
  }
  for(let k=0;k<25;k++)feed();
  for(let cycle=0;cycle<2;cycle++){
   for(let k=1;k<=5;k++){
    const sides:Side[]=action==='push'?['left','right']:[action];
    const parts=sides.map(s=>strike(s,k/5));
    feed(Object.assign({},...parts.map(p=>p.raw)),Object.assign({},...parts.map(p=>p.world)));
   }
   for(let k=0;k<6;k++){
    const sides:Side[]=action==='push'?['left','right']:[action];
    const parts=sides.map(s=>strike(s,1));
    feed(Object.assign({},...parts.map(p=>p.raw)),Object.assign({},...parts.map(p=>p.world)));
   }
   for(let k=0;k<24;k++)feed();
  }
  assert.deepEqual(hits,Array(2).fill(action==='push'?'stab':'punch_'+action),profile+' '+action+' repeat and rearm');
 }
}
// Optional metric landmarks are exported and read; old recordings stay valid.
const r=syntheticReplay('upper'), q=frame(0,1000);
r.frames[0]={...r.frames[0],points:encodePoints(q),worldPoints:encodePoints(q,true)};
const decoded=decodeReplay(JSON.stringify(r));assert.deepEqual(frameSample(decoded.frames[0],0)?.worldJoints,q.worldJoints);
const bad=structuredClone(r);bad.frames[0].worldPoints=[0,1];assert.throws(()=>decodeReplay(JSON.stringify(bad)));
const ev=new ArmMotionEvidence();ev.update(q,1000);assert.equal(ev.available,true);
ev.update({...q,worldJoints:undefined,metricExpected:true},1033);assert.equal(ev.available,true);assert.equal(ev.canPush(),false);assert.equal(ev.canHit('left'),false);
ev.reset();assert.equal(ev.available,false);
console.log('WORLD ARM: 200 noisy guard runs; 12 deliberate strikes/re-arms; metric replay and old replay compatibility passed.');

// Reacquisition in a close-up: the guard is still in front of the shoulder
// in raw Z. Do not stay locked forever and do not turn a held extension into
// an attack just because a camera frame was reacquired.
for(const profile of ['upper'] as const){
 const pipe=new BodyPosePipeline(profile);let t=1000,i=0;const hits:string[]=[];
 const guard:Patch={left_wrist:pos(.44,.40,-.55),right_wrist:pos(.56,.40,-.55)};
 function feed(raw:Patch=guard,world:Patch={}){
  t+=33;const r=frame(i++,t,raw,world);r.metricExpected=true;r.imageAspect=4/3;
  hits.push(...pipe.step(r,t).events.filter(e=>e.type==='attack').map(e=>e.name));
 }
 for(let k=0;k<20;k++)feed();
 t+=400;pipe.step(null,t);
 for(let k=0;k<20;k++)feed();
 assert.equal(hits.length,0,profile+' reacquired guard is not an attack');
 for(let k=1;k<=5;k++){
  const a=strike('left',k/5);feed({...guard,...a.raw},a.world);
 }
 for(let k=0;k<7;k++){const a=strike('left',1);feed({...guard,...a.raw},a.world);}
 for(let k=0;k<24;k++)feed();
 assert.deepEqual(hits,['punch_left'],profile+' real guard re-arms after tracking loss');
}
console.log('METRIC GUARD REACQUIRE: deep held guard does not fire, deliberate next strike fires once.');

// Close camera path is selected automatically using the observed dimensions.
// Both single-arm attacks (peak confirmation) and true bilateral push retain
// the common game's event names at landscape aspect ratios.
for(const aspect of [4/3,16/9]){
 for(const action of ['left','right','push'] as const){
  const pipe=new BodyPosePipeline('upper');const hits:string[]=[];let t=2000,i=0;
  function feed(raw:Patch={},world:Patch={}){
   t+=33;const r=frame(i++,t,raw,world);r.metricExpected=true;r.imageAspect=aspect;
   hits.push(...pipe.step(r,t).events.filter(e=>e.type==='attack').map(e=>e.name));
  }
  for(let k=0;k<25;k++)feed();
  const sides:Side[]=action==='push'?['left','right']:[action];
  for(let round=0;round<2;round++){
   for(let k=1;k<=5;k++){const parts=sides.map(s=>strike(s,k/5));feed(Object.assign({},...parts.map(p=>p.raw)),Object.assign({},...parts.map(p=>p.world)));}
   for(let k=0;k<8;k++){const parts=sides.map(s=>strike(s,1));feed(Object.assign({},...parts.map(p=>p.raw)),Object.assign({},...parts.map(p=>p.world)));}
   for(let k=0;k<24;k++)feed();
  }
  assert.deepEqual(hits,Array(2).fill(action==='push'?'stab':'punch_'+action),aspect+' close '+action);
 }
}
console.log('METRIC CLOSE: two aspect ratios, 12 deliberate strikes and pushes, correct repeat counts.');

// Returning a flexed forearm downward without forward drive is an exercise
// movement, not a jab. Joint streams agree on lowering; noisy raw Z alone
// must not promote it into a punch.
for(const profile of ['full','upper'] as const){
 for(const s of sideList){
  const pipe=new BodyPosePipeline(profile),hits:string[]=[];let t=1000,i=0;
  const sign=s==='left'?1:-1;
  function feed(k:number){
   const raw:Patch={[s+'_wrist']:pos(base.joints[s+'_wrist'].raw.x,.32+.060*k,-.2-.18*k)};
   const world:Patch={[s+'_elbow']:pos(sign*.22,-.26,-.015),[s+'_wrist']:pos(sign*.14,-.44+.23*k,-.18-.012*k)};
   const f=frame(i++,t+=33,raw,world);
   hits.push(...pipe.step(f,t).events.filter(e=>e.type==='attack').map(e=>e.name));
  }
  for(let j=0;j<25;j++)feed(0);
  for(let n=0;n<4;n++){
   for(let j=1;j<=7;j++)feed(j/7);for(let j=0;j<10;j++)feed(1);
   for(let j=6;j>=0;j--)feed(j/7);for(let j=0;j<22;j++)feed(0);
  }
  assert.deepEqual(hits,[],profile+' '+s+' non-attack curl return');
 }
}
console.log('CURL RETURN: 16 deliberate non-attack lowering repetitions, no false strikes in either mode.');

// Non-close but adequately framed camera: bent, quiet guard can be in
// front of shoulder depth. Reacquisition cannot require a fictitious
// raw-Z neutral position. A held straight arm must still not score.
for(const profile of ['full','upper'] as const){
 for(const side of sideList){
  const pipe=new BodyPosePipeline(profile);let at=1000,index=0;const hits:string[]=[];
  const guard:Patch={nose:pos(.5,.24,0),left_wrist:pos(.44,.40,-.55),right_wrist:pos(.56,.40,-.55)};
  function send(raw:Patch=guard,world:Patch={}){
   const s=frame(index++,at+=33,raw,world);s.metricExpected=true;s.imageAspect=4/3;
   hits.push(...pipe.step(s,at).events.filter(e=>e.type==='attack').map(e=>e.name));
  }
  for(let i=0;i<22;i++)send();
  pipe.interrupt(at+=250);
  const extend=strike(side,1);
  for(let i=0;i<12;i++)send({...guard,...extend.raw},extend.world);
  assert.deepEqual(hits,[],'held extension after cut is not a punch');
  for(let i=0;i<20;i++)send();
  for(let i=1;i<=5;i++){const p=strike(side,i/5);send({...guard,...p.raw},p.world);}
  for(let i=0;i<8;i++)send({...guard,...extend.raw},extend.world);
  for(let i=0;i<15;i++)send();
  assert.deepEqual(hits,['punch_'+side],profile+' '+side+' metric guard restores correctly');
 }
}
console.log('METRIC REST: both camera profiles restore deep bent guards without a held extension phantom hit.');

// Both metric streams can claim extension during a body turn while the
// actual projected glove heights disagree. This is not a bilateral push.
for(const profile of ['full','upper'] as const){
 const pipe=new BodyPosePipeline(profile);let at=1000,index=0;const hits:string[]=[];
 const send=(raw:Patch={},world:Patch={})=>{
  const s=frame(index++,at+=33,raw,world);s.metricExpected=true;s.imageAspect=4/3;
  hits.push(...pipe.step(s,at).events.filter(e=>e.type==='attack').map(e=>e.name));
 };
 for(let i=0;i<25;i++)send();
 for(let i=1;i<=5;i++){
  const l=strike('left',i/5),r=strike('right',i/5);
  send({...l.raw,...r.raw,right_wrist:pos(.56,.40+.20*i/5,-.45*i/5)},{...l.world,...r.world});
 }
 assert(!hits.includes('stab'),'staggered glove heights cannot trigger two-hand push');
}
console.log('BILATERAL PUSH: asymmetric projected glove heights reject false double-hand push in both modes.');

// Confirmed close-camera excursion: an inward body-level straight stays a
// straight; a lateral/head hook or a folded glove near the face does not.
for(let seed=0;seed<100;seed++){
 const jitter=Math.sin(seed*1.73)*.025;
 for(const sign of [-1,1]){
  const rest={elbow:82+jitter*50,reach:.91+jitter,image:{x:sign*.08,y:-.14},metric:pos(0,-.17,-.9)};
  const body={elbow:139+jitter*50,reach:1.15+jitter,image:{x:sign*1.0,y:.29+jitter},metric:pos(sign*.35,.23+jitter,-.95),headScreen:.8};
  assert.equal(closeStrikeGeometry(body,rest,'punch').bodyStraight,true);
  assert.equal(closeStrikeGeometry(body,rest,'hook').bodyStraight,false);
  assert.equal(closeStrikeGeometry({...body,image:{...body.image,y:-.8},metric:{...body.metric,y:-.65}},rest,'punch').bodyStraight,false);
  const cover={elbow:98+jitter*50,reach:1.01,image:{x:sign*.18,y:-.45},metric:pos(sign*.02,-.46,-1.02+jitter),headScreen:.40+jitter};
  assert.equal(closeStrikeGeometry(cover,rest,'punch').nearFaceCover,true);
  assert.equal(closeStrikeGeometry({...cover,metric:{...cover.metric,z:-1.35}},rest,'punch').nearFaceCover,false);
  assert.equal(closeStrikeGeometry({...cover,elbow:126},rest,'punch').nearFaceCover,false);
 }
}
console.log('CLOSE STRIKE GEOMETRY: 200 mirrored perturbation groups, body straight vs hook and near-face cover vs forward drive passed.');

// Actual cover shape: a bent glove crosses the face, or comes back toward
// it without forward drive. Preserve a committed hook away from the face,
// and a straight with genuine extension/forward drive.
for(let seed=0;seed<100;seed++){
 const j=Math.sin(seed)*.015;
 assert(nonCloseCoverVeto('hook',89, .08+j,.61, .8,.13+j));
 assert(nonCloseCoverVeto('punch',74,.51+j,.81,.29,.19+j));
 assert(nonCloseCoverVeto('punch',73,.62+j,.51,.16,.25));
 assert(!nonCloseCoverVeto('hook',118,.79,.62,1.0,.05));
 assert(!nonCloseCoverVeto('punch',128,.50,.90,.5,.41));
 assert(!nonCloseCoverVeto('uppercut',80,.08,.81,.5,.1));
}
console.log('COVER VETO: 100 perturbations of face-crossing protection vs committed attacks passed.');

// Protecting opposite glove remains in the face zone, independently of
// an earlier strike. A genuine following punch departs cover or extends.
for(let seed=0;seed<100;seed++){
 const dt=25+seed%18,t=2000,j=Math.sin(seed)*.016;
 const h=[{at:t-dt*4,elbow:85+j*50,headScreen:.52+j},{at:t-dt*3,elbow:91,headScreen:.46},
  {at:t-dt*2,elbow:92,headScreen:.49},{at:t-dt,elbow:98,headScreen:.51}];
 const current={at:t,elbow:100+j*50,headScreen:.51+j};
 assert(heldCoverAfterOtherHit(t,current,h));
 assert(!heldCoverAfterOtherHit(t,{...current,headScreen:.94},h));
 assert(!heldCoverAfterOtherHit(t,{...current,elbow:138},h));
 assert(!heldCoverAfterOtherHit(t,current,[]));
 assert(!heldCoverAfterOtherHit(t,current,[{...h[0],at:t-35},{...h[1],at:t-15}]));
 const rest={elbow:85,reach:.76,headScreen:.49},pk={elbow:140,reach:1.32,headScreen:.21+j};
 assert(foreshortenedStraightEvidence(pk,rest,.36+j,true,true));
 assert(!foreshortenedStraightEvidence({...pk,headScreen:.75},rest,.42,true,true));
 assert(!foreshortenedStraightEvidence(pk,{...rest,headScreen:1.33},.42,true,true));
 assert(!foreshortenedStraightEvidence({...pk,elbow:105},rest,.36,true,true));
 assert(!foreshortenedStraightEvidence(pk,rest,.11,true,false));
}
console.log('ANCHOR/STRAIGHT: 100 guard-following and foreshortened-cross perturbations preserve genuine opposite punches and wide hooks.');

// A closed glove in both image and metric geometry is not a straight.
// A genuine foreshortened extension remains possible; uppercut rejection
// is only for a folded cover against the face, not a general upward veto.
for(let i=0;i<100;i++){
 const j=Math.sin(i)*1.4;
 assert(foldedStrikeVeto('punch',87+j,4+j,.66,true));
 assert(foldedStrikeVeto('punch',78+j,5+j,.66,false));
 assert(foldedStrikeVeto('uppercut',73+j,3+j,.25,true));
 assert(!foldedStrikeVeto('uppercut',73+j,3+j,.25,false));
 assert(!foldedStrikeVeto('punch',138+j,4+j,.66,true));
 assert(!foldedStrikeVeto('punch',87+j,40+j,.66,true));
 assert(!foldedStrikeVeto('uppercut',75+j,4+j,.8,true));
 assert(!foldedStrikeVeto('hook',78+j,4+j,.15,true));
}
console.log('FOLDED ARM VETO: 100 seeded two-space geometry groups preserve extended and non-cover actions.');

// Edge trajectories must be proved before disappearance, not extrapolated.
// Exercise-like bilateral lifting, stationary covers, and invisible/outside
// wrists must never pass this early confirmation branch.
for(let i=0;i<200;i++){
 const n=.025*Math.sin(i*2.39),side=i%2?1:-1;
 const low={borderY:.77,headScreen:1.6,image:{x:-.30*side,y:.76+n},metric:{x:-.24*side,y:.70+n,z:-.85},elbowImage:{x:-.2*side,y:.82},elbow:116,reach:1.12};
 const high={borderY:.08+n,headScreen:1.02,image:{x:.04*side,y:-1.3+n},metric:{x:-.05*side,y:-1.14+n,z:-.48},elbowImage:{x:-.58*side,y:-.33},elbow:102,reach:1.25};
 assert.equal(edgeRiseProof(high,low,.1,.12),true);
 assert.equal(edgeRiseProof(high,low,-1.1,.4),false); // both arms lifted
 assert.equal(edgeRiseProof({...high,headScreen:Infinity},low,.1,.12),false); // missing face
 assert.equal(edgeRiseProof({...high,borderY:.01},low,.1,.12),false);
 assert.equal(edgeRiseProof({...high,image:{x:1.7*side,y:-1.3}},low,.1,.12),false); // wide sweep
 assert.equal(edgeRiseProof({...high,metric:{...high.metric,y:-.10}},low,.1,.12),false);
 const guard={...low,image:{x:-.1*side,y:-.18},metric:{...low.metric,y:.03},elbow:78,reach:.84};
 const straight={...high,elbow:136+n*50,reach:1.33};
 assert.equal(edgeStraightProof(straight,guard,50+n*100),true);
 assert.equal(edgeStraightProof({...straight,elbow:101},guard,50),false);
 assert.equal(edgeStraightProof({...straight,borderY:-.01},guard,50),false);
 assert.equal(edgeStraightProof(straight,low,50),false);
 assert.equal(edgeStraightProof(straight,guard,12),false);
}
console.log('EDGE STRIKE: 200 mirrored perturbation groups, visible trajectory before cropping; no held guard, sweep, bilateral lift or unseen wrist confirmation.');

// The low-FPS path uses actual adjacent observations and still requires
// several visible bent rest samples before another attack. No interpolation.
for(const profile of ['full','upper'] as const){
 for(const dt of [100,120,140]){
  for(const side of sideList){
   const pipe=new BodyPosePipeline(profile),hits:string[]=[];let t=1000,i=0;
   const feed=(raw:Patch={},world:Patch={})=>{
    t+=dt;
    hits.push(...pipe.step(frame(i++,t,raw,world),t).events.filter(e=>e.type==='attack').map(e=>e.name));
   };
   for(let j=0;j<8;j++)feed();
   for(let cycle=0;cycle<2;cycle++){
    // With only 8–10 actual samples per second, a straight may occupy
    // one extension observation followed by a measured return.
    const a=strike(side,1);
    feed(a.raw,a.world);
    for(let j=0;j<4;j++)feed(a.raw,a.world);
    for(let j=0;j<6;j++)feed();
   }
   assert.deepEqual(hits,['punch_'+side,'punch_'+side],profile+' '+dt+'ms sparse real observations must fire once per extension');
  }
 }
}
console.log('SPARSE ARM: 12 two-strike runs at 100/120/140ms, no held extension repeats.');

// An outward low glove was mistaken for a straight after an actual
// spinning-kick landing. The earlier model depth jump is insufficient if
// the current, still visible elbow has folded and reach stopped increasing.
for(let i=0;i<200;i++){
 const sign=i%2?1:-1,n=.01*Math.sin(i*2.17);
 const prev={image:{x:.49*sign,y:1.06+n},metric:{x:.35*sign,y:.99+n,z:-.40},elbow:130,projectedElbow:178,reach:1.13};
 const a={image:{x:.79*sign,y:.95+n},metric:{x:.38*sign,y:.85+n,z:-.62},elbow:128,projectedElbow:138,reach:1.115};
 assert(lowReturnVeto(a,prev,sign));
 assert(!lowReturnVeto({...a,reach:1.28},prev,sign),'actual opening reach retained');
 assert(!lowReturnVeto({...a,elbow:143},prev,sign),'actual opening elbow retained');
 assert(!lowReturnVeto({...a,projectedElbow:170},prev,sign),'projection is not folding');
 assert(!lowReturnVeto({...a,image:{x:.20*sign,y:.95}},prev,sign),'toward target, not outward recovery');
 assert(!lowReturnVeto({...a,metric:{...a.metric,y:.3}},prev,sign),'ordinary body-height punch preserved');
}
console.log('LOW RETURN: 200 mirrored groups; low folding/rotating glove rejected, open reach, open elbow and body-height punch preserved.');

for(let i=0;i<200;i++){
 const sign=i%2?1:-1,n=.025*Math.sin(i*2.37);
 const peak={image:{x:-.54*sign,y:-1.2+n},elbow:128,reach:1.28};
 const guard={image:{x:-.26*sign,y:-.08+n},elbow:78,reach:.90};
 const quiet=[{...guard,elbow:83,reach:.97},guard,{...guard,elbow:77,reach:.91}];
 assert(compactReturnProof(peak,guard,quiet));
 assert(!compactReturnProof(undefined,guard,quiet),'must have observed strike peak');
 assert(!compactReturnProof(peak,peak,[peak,peak,peak]),'held extension never re-arms');
 assert(!compactReturnProof(peak,guard,quiet.slice(0,2)),'single/two samples insufficient');
 assert(!compactReturnProof(peak,guard,[...quiet.slice(0,2),peak]),'interrupted return insufficient');
 assert(!compactReturnProof(peak,{...guard,reach:1.22},quiet),'reach must contract');
}
console.log('COMPACT GUARD: 200 mirrored groups; measured complete return to new guard can re-arm, held/missing/unstable return cannot.');

// Two-coordinate evidence of a body punch followed by contraction must
// preserve the actual opening phase. A wide hook or merely held arm is
// not promoted into a straight, nor an opposite hand with real drive.
for(let i=0;i<200;i++){
 const sign=i%2?1:-1,n=.015*Math.sin(i*2.37);
 const rest={image:{x:-.34*sign,y:.28+n},metric:{x:-.11*sign,y:.31+n,z:-1},elbow:94,projectedElbow:26,reach:1.05,headScreen:.63};
 const opened={image:{x:-.23*sign,y:.64+n},metric:{x:-.65*sign,y:.67+n,z:-.88},elbow:121,projectedElbow:50,reach:1.28,headScreen:1.41};
 assert(bodyOpeningProof(opened,rest));
 assert(!bodyOpeningProof({...opened,image:{x:1.2*sign,y:.64}},rest));
 assert(!bodyOpeningProof({...opened,metric:{...opened.metric,y:.35}},rest));
 assert(!bodyOpeningProof({...opened,elbow:104},rest));
 const returned={elbow:87,reach:.88};
 assert(foldedReturnProof(returned,opened,107));
 assert(!foldedReturnProof(returned,opened,200));
 assert(!foldedReturnProof({...returned,reach:1.21},opened,107));
 const compact={image:{x:-.04*sign,y:-.15+n},metric:{x:-.05*sign,y:-.02,z:-.88},elbow:73,projectedElbow:2,reach:.88,headScreen:.58};
 const straight={image:{x:-1.09*sign,y:.30+n},metric:{x:-.48*sign,y:.30,z:-.85},elbow:118,projectedElbow:121,reach:1.04,headScreen:.8};
 assert(bodyProjectionProof(straight,compact));
 assert(!bodyProjectionProof({...straight,projectedElbow:50},compact));
 const passiveRest={...rest,reach:1.04,metric:{...rest.metric,z:-1.05}};
 const passive={...opened,projectedElbow:16,reach:1.17,metric:{...opened.metric,z:-1.0}};
 assert(passiveOppositeProof(passive,passiveRest,straight,compact));
 assert(!passiveOppositeProof({...passive,metric:{...passive.metric,z:-1.45}},passiveRest,straight,compact));
 assert(!passiveOppositeProof({...passive,projectedElbow:90},passiveRest,straight,compact));
 assert(!passiveOppositeProof(passive,passiveRest,{...straight,projectedElbow:20},compact));
 const down={image:{x:.2*sign,y:.52+n},metric:{x:.2*sign,y:.3,z:-.8}};
 assert(edgeOtherReturned(down,{...down,image:{...down.image,y:.72}},40));
 assert(!edgeOtherReturned(down,undefined,40));
 assert(!edgeOtherReturned(down,down,180));
 assert(!edgeOtherReturned({...down,image:{...down.image,y:-.20}},down,40));
}
console.log('PHASE PROOF: 200 mirrored body punches, contraction, independent active vs passive opposite, and recovered low opposite-hand observations.');


// Bilateral high elbows and a visibly bent low torso are gym movements,
// but a high guard, independent high strike, crouched body punch and
// ordinary upright arms must not be vetoed just for raising/lowering.
for(let i=0;i<200;i++){
 const sign=i%2?1:-1,n=.015*Math.sin(i*2.37);
 const l={image:{x:.6*sign,y:-.6+n},metric:pos(.5,-.45,0),elbowImage:{x:.5*sign,y:.14+n}};
 const r={image:{x:-.7*sign,y:-.6+n},metric:pos(-.5,-.45,0),elbowImage:{x:-.5*sign,y:.10+n}};
 assert(raisedElbowExercise(l,r,sign));
 assert(raisedElbowExercise({...l,elbowImage:{x:.15*sign,y:-.08+n}},{...r,elbowImage:{x:-.10*sign,y:-.08+n}},sign));
 assert(!raisedElbowExercise({...l,elbowImage:{x:.15*sign,y:.5}},{...r,elbowImage:{x:-.10*sign,y:.5}},sign),'high guard with dropped elbows');
 assert(!raisedElbowExercise(l,{...r,image:{...r.image,y:.5}},sign),'independent high strike');
 const hips=[pos(.2*sign,0,0),pos(-.2*sign,0,0)] as const;
 const shoulders=[pos(.2*sign,-.25,.4),pos(-.2*sign,-.25,.4)] as const;
 const wrists=[pos(.2*sign,.06+n,0),pos(-.2*sign,.06-n,0)] as const;
 assert(bentLowExercise(hips,shoulders,wrists,.4));
 assert(!bentLowExercise(hips,shoulders,[pos(.2*sign,-.35,0),wrists[1]],.4),'one wrist strikes above the pelvis');
 assert(!bentLowExercise(hips,[pos(.2*sign,-.45,.02),pos(-.2*sign,-.45,.02)],wrists,.4),'upright stance');
 assert(!bentLowExercise(hips,shoulders,wrists,NaN),'invalid scale');
}
console.log('EXERCISE VETO: 200 mirrored raised-elbow and bent-low cases; normal guard, high/low strikes and upright stance retained.');


// Three discrete sparse samples can prove recovery; a missing or repeated
// frame cannot. High sparse straights require two independent angle streams
// and an observed quiet other hand; no inferred off-screen wrist.
for(let i=0;i<200;i++){
 const sign=i%2?1:-1,n=.01*Math.sin(i*2.17);
 const peak={image:{x:.35*sign,y:-1.35+n},elbow:135,reach:1.28};
 const rest={image:{x:.10*sign,y:-.10+n},elbow:79,reach:.91};
 assert(sparseCompactReturnProof(peak,rest,{...rest,image:{...rest.image,y:-.05+n}},103));
 assert(!sparseCompactReturnProof(peak,rest,rest,20),'not sparse cadence');
 assert(!sparseCompactReturnProof(peak,rest,undefined,100),'no observed return');
 assert(!sparseCompactReturnProof(peak,rest,{...rest,reach:1.23},100),'held extension');
 const high={...peak,borderY:.12,projectedElbow:145,metric:pos(sign*.2,-.85,-.7)};
 const low={...rest,projectedElbow:12,metric:pos(sign*.1,.10,-.9)};
 const other={elbow:92,image:{x:-.12*sign,y:.15}};
 assert(sparseHighStraightProof(high,low,other,other,100));
 assert(!sparseHighStraightProof({...high,borderY:-.01},low,other,other,100),'out of frame never fabricated');
 assert(!sparseHighStraightProof({...high,projectedElbow:70},low,other,other,100),'two-space opening');
 assert(!sparseHighStraightProof(high,low,undefined,other,100),'other hand must be observed');
 const r={elbow:95,projected:78,reach:.96,forward:.50,x:.02*sign,y:.52+n};
 const a={elbow:140,projected:152,reach:1.37,forward:1.31,x:.64*sign,y:.32+n};
 assert(profileStraightProof(a,r));
 assert(!profileStraightProof({...a,reach:1.06},r),'not actual extension');
 assert(!profileStraightProof({...a,projected:88},r),'folded projected arm');
 assert(!profileStraightProof({...a,forward:.60},r),'no actual forward drive');
 assert(!profileStraightProof({...a,x:.03*sign},r),'shoulder scale collapse alone insufficient');
}
console.log('SPARSE RECOVERY & PROFILE STRAIGHT: 200 mirrored groups; verified visible return, high dual-geometry straight, and no phantom side strike.');

for(const mirror of [1,-1]){
 const f=frame(0,1000);
 // A rear-facing face estimate with reversed eyes and nose depth behind
 // both eyes. The side silhouette is absent, so it remains rejected.
 const set=(k:JointName,x:number,y:number,z:number)=>f.joints[k]={raw:pos(.5+mirror*x,y,z),confidence:.98};
 set('nose',0,.285,.08);set('left_eye',-.006,.27,0);set('right_eye',.006,.27,0);
 set('left_ear',-.035,.27,0);set('right_ear',.035,.27,0);
 assert(bodyFacingAway(f.joints,.28),'rear or unresolved nose stays rejected');
 // Clear lateral nose silhouette, both ears behind the visible nose.
 set('nose',-.033,.285,.08);set('left_eye',-.031,.27,0);set('right_eye',-.025,.27,0);
 set('left_ear',-.013,.27,0);set('right_ear',.003,.27,0);
 assert(!bodyFacingAway(f.joints,.28),'actual visible side face is not back-facing');
 set('left_ear',-.013,.65,0);set('right_ear',.003,.65,0);
 assert(bodyFacingAway(f.joints,.28),'physically impossible confident ears cannot override rear evidence');
 set('left_ear',-.013,.27,0);set('right_ear',.003,.27,0);
 f.joints.left_ear.confidence=.3;
 assert(bodyFacingAway(f.joints,.28),'missing evidence retains conservative rear veto');
}
console.log('SIDE PROFILE: mirrored visible nose silhouette distinguished from uncertain rear pose.');

// Sparse downward body straight: require actual opening in two spaces,
// visible, folded opposite wrist and observed recovery rather than a drop.
for(let i=0;i<200;i++){
 const n=.008*Math.sin(i*1.73),sign=i%2?1:-1;
 const guard={elbow:85,projectedElbow:15,reach:.88,image:pos(.1*sign,-.20+n,0),metric:pos(.1*sign,-.15+n,0)};
 const open={borderY:.65,elbow:135,projectedElbow:125,reach:1.30,image:pos(.4*sign,.40+n,0),metric:pos(.3*sign,.35+n,0)};
 const other={elbow:88,projectedElbow:20,reach:.90};
 const earlier={...open,elbow:120,projectedElbow:70,reach:1.16};
 assert(sparseBodyStraightProof(open,guard,guard,other,other,100));
 assert(sparseBodyStraightProof({...open,projectedElbow:75},guard,earlier,other,other,100));
 assert(!sparseBodyStraightProof({...open,projectedElbow:75},guard,guard,other,other,100));
 assert(!sparseBodyStraightProof(open,guard,guard,{...other,elbow:132},other,100));
 assert(!sparseBodyStraightProof(open,guard,guard,{...other,reach:1.05},other,100));
 assert(!sparseBodyStraightProof({...open,metric:guard.metric},guard,guard,other,other,100));
 assert(!sparseBodyStraightProof({...open,borderY:.995},guard,guard,other,other,100));
 assert(!sparseBodyStraightProof(open,guard,undefined,other,other,100));
 assert(!sparseBodyStraightProof(open,guard,guard,other,other,33));
}
console.log('SPARSE BODY STRAIGHT: 200 mirrored proof groups; dual geometry, folded opposite hand, actual consecutive opening and boundary/gap veto.');

// Narrow side-view strike observed before an intermittent missed frame.
// The actual near-arm path can reach only 122°/128° rather than 135°/140°.
// Require two sequential opening observations in both streams, real
// forward reach and horizontal movement, not an extrapolated hidden hand.
for(let i=0;i<200;i++){
 const sign=i%2?1:-1,n=.003*Math.sin(i*2.37);
 const rest={elbow:93+n*50,projected:79+n*50,reach:.90,forward:.81,x:.54*sign,y:.11};
 const prev={elbow:118,projected:123,reach:1.13,forward:1.11,x:.77*sign,y:-.05};
 const curr={elbow:122,projected:128,reach:1.19+n,forward:1.17,x:.80*sign,y:-.06};
 assert(compactProfileStraightProof(curr,prev,rest),'observed opening before missed frame');
 assert(!compactProfileStraightProof(curr,{...prev,elbow:102},rest),'one-frame angle fluctuation');
 assert(!compactProfileStraightProof(curr,{...prev,projected:95},rest),'missing projected opening');
 assert(!compactProfileStraightProof({...curr,forward:.95},prev,rest),'depth-only or lateral swing');
 assert(!compactProfileStraightProof({...curr,y:-.35},prev,rest),'rising gesture is not a straight');
 assert(!compactProfileStraightProof({...curr,reach:1.04},prev,rest),'retracting fist cannot confirm a new attack');
 assert(!compactProfileStraightProof(curr,prev,{...rest,elbow:117},),'never arm an already opened elbow');
}
console.log('COMPACT PROFILE STRAIGHT: 200 mirrored groups confirm real dual-opening and forward reach before a missing frame, reject single-frame and return noise.');
// Do not borrow standing-only profile proof during high-kick return.
// Either knee out of shot or a highly raised knee forces the conservative path.
for(let i=0;i<200;i++){
 const n=.005*Math.sin(i*2.31);
 const l={raw:pos(.45,.66+n,0),confidence:.86},r={raw:pos(.55,.69-n,0),confidence:.72};
 assert(profileStandingProof(l,r,.50,.25));
 assert(!profileStandingProof(l,{...r,raw:pos(.55,.44,0)},.50,.25));
 assert(!profileStandingProof(l,{...r,confidence:.40},.50,.25));
 assert(!profileStandingProof(l,undefined,.50,.25));
 assert(!profileStandingProof(l,r,.50,NaN));
}
console.log('COMPACT PROFILE STANCE: 200 jittered standing/raised/missing knee checks prevent balancing-arm false hit.');

// Bilaterally low conditioning oscillations are not attacks. Real
// independently extended body straights retain priority. These are
// mathematical perturbations, not additional filmed people.
for(let trial=0;trial<200;trial++){
 const sign=trial%2?1:-1,n=.01*Math.sin(trial*2.37);
 const arm=(y:number,x:number)=>({image:{x,y},metric:pos(x,y*.88+.13,-.55),elbowImage:{x,y:.65},elbow:100,projectedElbow:70,reach:1.03+y*.18});
 const frames=Array.from({length:18},(_,i)=>{
  const ly=.79+.48*Math.sin(i*.34+trial*.09)+n;
  const ry=.79+.48*Math.sin(i*.34+trial*.09+(trial%2?Math.PI:0))-n;
  return {at:1000+i*40,left:arm(ly,.15*sign),right:arm(ry,-.15*sign)};
 });
 assert(bilateralLowVerticalProof(frames),'sustained low parallel/alternating exercise');
 assert(!bilateralLowVerticalProof(frames.slice(-5)),'no short-history inference');
 const missing=frames.map((f,i)=>i===8?{...f,at:f.at+200}:f);
 assert(!bilateralLowVerticalProof(missing),'do not bridge a skipped or unordered timestamp');
 const standing=frames.map(f=>({...f,right:arm(.65,-.15*sign)}));
 assert(!bilateralLowVerticalProof(standing),'only one hand moving is not bilateral exercise');
 const high=frames.map((f,i)=>i===frames.length-1?{...f,left:arm(-.4,.15*sign)}:f);
 assert(!bilateralLowVerticalProof(high),'rising guard/uppercut breaks the low window');
 const genuine=frames.map((f,i)=>i===frames.length-1?
  {...f,left:{...f.left,elbow:145,projectedElbow:140,metric:{...f.left.metric,z:-1.24},reach:1.65}}:f);
 assert(!bilateralLowVerticalProof(genuine),'observed forward opening overrides low-exercise shape');
 const returnAfterPeak=frames.map((f,i)=>i===frames.length-2?
  {...f,right:{...f.right,elbow:145,projectedElbow:140,metric:{...f.right.metric,z:-1.24},reach:1.65}}:f);
 assert(!bilateralLowVerticalProof(returnAfterPeak),'recent verified extension preserved on follow-through/return');
}
console.log('BILATERAL LOW VERTICAL: 200 mirrored low exercise sequences; actual forward-opening attack retained; no missing-frame or unilateral veto.');

// Cropped-side recovery cannot inherit any stale assault evidence; a new
// visible quiet guard can re-arm even with only sparse actual observations.
for(const dt of [33,100,140])for(let trial=0;trial<20;trial++){
 const evidence=new ArmMotionEvidence(false);let t=1000,i=0;
 for(let k=0;k<8;k++)evidence.update(frame(i++,t+=dt),t);
 const raised=strike('left',1);evidence.update(frame(i++,t+=dt,raised.raw,raised.world),t);
 evidence.discardLegMotion(t);
 assert(!evidence.canHit('left')&&!evidence.canHit('right'));
 assert(!evidence.isPostLegResting('left',t),'discarded leg motion cannot rearm immediately');
 for(let k=0;k<4;k++)evidence.update(frame(i++,t+=dt),t);
 assert(evidence.isPostLegResting('left',t),dt+'ms real quiet glove can recover');
 assert(evidence.isPostLegResting('right',t));
 assert(!evidence.canHit('left')&&!evidence.canHit('right'),'quiet return never creates damage');
}
console.log('POST-SIDE-RECOVERY: 60 normal/sparse observed quiet-glove rearm groups; cleared attack candidate never survives.');

// Real 25 FPS reacquisition geometry (three actual compact samples), with
// mirrored jitter and adversarial gap/extension/rotation checks.
for(let i=0;i<200;i++){
 const s=i%2?-1:1,n=.009*Math.sin(i*2.31);
 const rest={elbow:80+n,reach:.79+n,image:{x:.42*s,y:.46+n},metric:pos(.21*s,.31,-.70),elbowImage:{x:.37*s,y:.68}};
 const observed=[{at:1000,arm:rest},{at:1040,arm:{...rest,image:{x:.44*s,y:.50},metric:pos(.21*s,.37,-.68)}},
  {at:1080,arm:{...rest,reach:.76,elbow:80,image:{x:.50*s,y:.46},metric:pos(.32*s,.36,-.59)}}];
 assert(quickCompactReacquire(observed,1080),'three genuine folded samples');
 assert(!quickCompactReacquire(observed.slice(1),1080),'two samples cannot re-arm');
 assert(!quickCompactReacquire([observed[0],{at:1040},observed[2]],1080),'missing wrist');
 assert(!quickCompactReacquire([observed[0],{...observed[1],at:1000},observed[2]],1080),'no duplicate timestamp');
 assert(!quickCompactReacquire(observed,1090),'stale wrist');
 assert(!quickCompactReacquire(observed.map((f,j)=>j===2?{...f,arm:{...f.arm,elbow:120,reach:1.2}}:f),1080),'extension cannot become rest');
 assert(!quickCompactReacquire(observed.map((f,j)=>j===2?{...f,arm:{...f.arm,image:{x:.8*s,y:.46}}}:f),1080),'moving wrist is not rest');
 const lower={...rest,elbow:73,reach:.84,image:{x:-1.2*s,y:.84},metric:pos(-.42*s,.43,-.59),elbowImage:{x:-.02*s,y:1.74}};
 const highGuard={...rest,elbow:80,reach:.72,image:{x:.33*s,y:-.15},metric:pos(-.06*s,.14,-.70),elbowImage:{x:.55*s,y:.50}};
 assert(loweringGuardHookVeto(lower,highGuard),'bent lowering guard mistaken for horizontal sweep');
 assert(!loweringGuardHookVeto({...lower,metric:{...lower.metric,z:-1.1}},highGuard),'independent forward drive');
 assert(!loweringGuardHookVeto({...lower,image:{...lower.image,y:-.12}},highGuard),'level hook');
 assert(!loweringGuardHookVeto({...lower,elbow:118,reach:1.3},highGuard),'genuine extension');
}
console.log('QUICK COMPACT REACQUIRE: 200 mirrored groups, no missing/rest frame fabrication; guard lowering is not a hook.');

// Shallow shoulder-span collapse: real 24fps near-side bag punch had two
// compact visible arm samples, then two anatomically open samples. Far
// wrist was occluded. These deterministic perturbations are synthetic,
// not additional people, and cover the pure measured-geometry predicate.
for(let i=0;i<200;i++){
 const direction=i%2?1:-1,side=i%2?'right':'left',j=.008*Math.sin(i*2.39);
 const arm=(elbow:number,projected:number,reach:number,forward:number,x:number,y:number)=>
   ({elbow:elbow+j,projected:projected+j,reach:reach+j,forward:forward+j,x:direction*(x+j),y:y+j});
 const frames=[
  {at:1000,side:side as 'left'|'right',direction,narrow:false,arm:arm(54,32,.86,.16,.117,-.072)},
  {at:1042,side:side as 'left'|'right',direction,narrow:true,arm:arm(59,52,.85,.23,.12,.084)},
  {at:1084,side:side as 'left'|'right',direction,narrow:true,arm:arm(126,146,1.47,1.31,.54,.216)},
  {at:1126,side:side as 'left'|'right',direction,narrow:true,arm:arm(125,141,1.62,1.49,.546,.135)}
 ];
 assert(upperProfileOpeningProof(frames),'actual sequential projected and metric opening');
 assert(!upperProfileOpeningProof(frames.slice(1)),'no missing rest observation');
 assert(!upperProfileOpeningProof(frames.map((f,j)=>j===3?{...f,at:1084}:f)),'no duplicate timestamp');
 assert(!upperProfileOpeningProof(frames.map((f,j)=>j===3?{...f,at:1250}:f)),'no time-gap bridge');
 assert(!upperProfileOpeningProof(frames.map((f,j)=>j===3?{...f,narrow:false}:f)),'ordinary front view uses its normal recognizer');
 assert(!upperProfileOpeningProof(frames.map((f,j)=>j===3?{...f,side:side==='left'?'right' as const:'left' as const}:f)),'cannot combine two different gloves');
 assert(!upperProfileOpeningProof(frames.map((f,j)=>j===3?{...f,arm:{...f.arm,elbow:91,reach:.89}}:f)),'folded near wrist');
 assert(!upperProfileOpeningProof(frames.map((f,j)=>j>=2?{...f,arm:{...f.arm,forward:.2}}:f)),'no forward anatomical drive');
 assert(!upperProfileOpeningProof(frames.map((f,j)=>j>=2?{...f,arm:{...f.arm,x:direction*.12,y:.6}}:f)),'vertical motion or guard lowering');
 assert(!upperProfileOpeningProof(frames.map((f,j)=>j===0?{...f,arm:{...f.arm,elbow:130,reach:1.3}}:f)),'already extended arm cannot establish rest');
}
console.log('UPPER PROFILE: 200 mirrored compact-to-opening groups; actual two+two consecutive frame proof; no hidden wrist, duplicate, gap, vertical guard motion or already extended rest.');

for(let i=0;i<200;i++){
 const n=.009*Math.sin(i*2.17),sign=i%2?1:-1;
 const rest={image:{x:.25*sign,y:.35},metric:pos(.15*sign,.45,-.4),screenSpan:.16};
 const low={image:{x:.18*sign,y:1.05+n},metric:pos(.11*sign,1.4+n,.16),elbow:150+n,screenSpan:.16};
 assert(danglingStraightVeto(low,rest),'lowering extended arm at/behind shoulder plane');
 const veryLow={...low,image:{...low.image,y:1.8},metric:{...low.metric,y:1.6,z:.05}};
 const alreadyLow={...rest,image:{x:.15*sign,y:2.0},metric:pos(.1*sign,1.5,-.10)};
 assert(danglingStraightVeto(veryLow,alreadyLow),'later low return has no forward drive');
 assert(!danglingStraightVeto({...low,metric:{...low.metric,z:-.60}},rest),'actual forward-reaching body straight');
 assert(!danglingStraightVeto({...low,image:{...low.image,y:.15}},rest),'no corroborating low image');
 assert(!danglingStraightVeto({...low,metric:{...low.metric,y:.30}},rest),'no corroborating low metric');
 assert(!danglingStraightVeto({...low,elbow:97},rest),'not an unfolded dangling arm');
 assert(!danglingStraightVeto({...low,screenSpan:.065},rest),'collapsed shoulder scale is too uncertain');
}
console.log('DANGLING STRAIGHT: 200 mirrored low-arm vs genuine forward body-straight perturbations.');

// Exercise the stateful profile gate with deliberately constructed generic
// image/world positions. These are synthetic control cases, not footage.
function syntheticProfileSample(i:number,t:number,open:boolean,farVisible=false){
 const raw:Patch={nose:pos(.46,.30,-.12),left_eye:pos(.455,.27,-.10),right_eye:pos(.45,.27,-.10),
  left_ear:pos(.42,.27,-.02),right_ear:pos(.405,.27,-.02),
  left_shoulder:pos(.414,.40,0),right_shoulder:pos(.40,.42,0),
  right_elbow:open?pos(.55,.45,-.1):pos(.41,.59,-.03),
  right_wrist:open?pos(.72,.48,-.2):pos(.43,.42,-.03),
  left_elbow:pos(.43,.58,0),left_wrist:pos(.44,.42,0)};
 const w:Patch={left_shoulder:pos(0,0,.18),right_shoulder:pos(0,0,-.18),
  right_elbow:open?pos(.26,.02,-.18):pos(.04,.22,-.18),
  right_wrist:open?pos(.54,.03,-.18):pos(.10,.04,-.18)};
 const f=frame(i,t,raw,w);f.imageAspect=16/9;
 f.joints.left_wrist.confidence=farVisible?.9:.2;f.joints.left_elbow.confidence=farVisible?.9:.2;
 return f;
}
for(let i=0;i<20;i++){
 const cue=new UpperProfileStraight();const times=[1000,1042,1084,1126];
 for(let k=0;k<3;k++)assert(!cue.update(syntheticProfileSample(k,times[k],k>=2),times[k],.23,true).attack);
 const hit=cue.update(syntheticProfileSample(3,times[3],true),times[3],.23,true);
 assert.equal(hit.attack,'right');
 const miss=syntheticProfileSample(4,1168,true);miss.joints.right_wrist.confidence=.1;
 assert(!cue.update(miss,1168,.23,false,true).active,'missing actual near wrist releases readiness');
 cue.reset();
 for(let k=0;k<4;k++)assert(!cue.update(syntheticProfileSample(k,times[k],k>=2,k===1),times[k],.23,true).attack,'far wrist visible breaks special profile proof');
 cue.reset();
 for(let k=0;k<4;k++)assert(!cue.update(syntheticProfileSample(k,times[k],k>=2),times[k],.23,false).attack,'cannot bypass ordinary warmup permission');
 cue.reset();
 for(let k=0;k<3;k++)cue.update(syntheticProfileSample(k,times[k],k>=2),times[k],.23,true);
 cue.update(null,1100,.23,false);
 assert(!cue.update(syntheticProfileSample(3,1126,true),1126,.23,true).attack,'hard interruption clears prior observations');
}
console.log('UPPER PROFILE STATE: explicit occlusion, warmup, missing wrist, and hard interruption tests passed.');

// Phase35: perturb both sides, cadence, and boundary conditions; synthetic
// geometry only, independent of the paired real-video negative regression.
for(let trial=0;trial<200;trial++){
 const sign=trial%2===0?1:-1, n=(trial%11-5)*.003,dt=55+trial%19;
 const flared=(s:number)=>({image:{x:.58*s*sign,y:-.10+n},elbowImage:{x:.42*s*sign,y:.24+n},
  metric:pos(.56*s,-.10,-.65),elbow:95+n*100,screenSpan:.24});
 const l=flared(1),r=flared(-1);
 const frames=[0,dt,dt*2].map(at=>({at,left:l,right:r}));
 assert(bilateralLateralPressProof(frames,sign));
 assert(!bilateralLateralPressProof(frames.slice(1),sign),'no repeated/guessed evidence');
 assert(!bilateralLateralPressProof([frames[0],{...frames[1],at:0},frames[2]],sign),'duplicate timestamp');
 assert(!bilateralLateralPressProof(frames.map(f=>({...f,right:{...r,image:{...r.image,x:.12*sign}}})),sign),'one glove toward guard');
 assert(!bilateralLateralPressProof(frames.map(f=>({...f,left:{...l,elbow:140}})),sign),'genuinely opening elbow');
 const arm={image:{x:.35*sign,y:.25+n},metric:pos(.33,.50,-.84),elbow:107,screenSpan:.29};
 const rest={image:{x:.03*sign,y:.10},metric:pos(.10,.23,-.81),elbow:82,screenSpan:.30};
 const other={image:{x:-.09*sign,y:.80},metric:pos(-.13,1.5,.00),elbow:155,screenSpan:.30};
 assert(loweringCurlVeto(arm,rest,other,other,sign));
 assert(!loweringCurlVeto({...arm,metric:pos(.33,.50,-1.2)},rest,other,other,sign),'observed forward drive');
 assert(!loweringCurlVeto(arm,rest,undefined,other,sign),'no inferred opposite hand');
 assert(!loweringCurlVeto(arm,rest,{...other,metric:pos(-.13,1.0,-.60)},other,sign),'opposite hand moving');
 assert(!loweringCurlVeto({...arm,elbow:145},rest,other,other,sign),'open independent arm');
 const trailing={image:{x:.78*sign,y:1.37+n},metric:pos(.11,1.4,.40),elbow:162,screenSpan:.20};
 const oldTrailing={...trailing,metric:pos(.15,1.21,.77),elbow:133,screenSpan:.16};
 assert(trailingStraightVeto(trailing,oldTrailing,trailing));
 assert(!trailingStraightVeto({...trailing,metric:pos(.11,1.4,-.4)},oldTrailing,trailing),'low genuine forward arm');
 assert(!trailingStraightVeto({...trailing,screenSpan:.10},oldTrailing,trailing),'unreliable projected shoulder scale');
 assert(!trailingStraightVeto(trailing,{...oldTrailing,elbow:75},trailing),'real opening from a folded rest');
}
console.log('PHASE35: 200 mirrored press/curl/trailing-arm geometry sets passed (not real video).');

for(let i=0;i<200;i++){
 const dt=14+i%7, n=(i%11-5)*.002, count=Math.ceil(80/dt)+1,now=1000;
 const a={image:{x:.15+n,y:.30},metric:pos(.10+n,.24,-.62),reach:.74,elbow:76};
 const frames=Array.from({length:count},(_,j)=>({at:now-(count-1-j)*dt,arm:a}));
 assert(highCadenceCompactReacquire(frames,now),'every genuinely observed high-rate frame supports compact rest');
 assert(!highCadenceCompactReacquire(frames.slice(1),now),'insufficient measured dwell');
 const hidden=frames.map((f,j)=>j===2?{at:f.at}:f);
 assert(!highCadenceCompactReacquire(hidden,now),'missing wrist in otherwise good sequence');
 assert(!highCadenceCompactReacquire(frames.map((f,j)=>j===2?{...f,at:frames[j-1].at}:f),now),'duplicate');
 assert(!highCadenceCompactReacquire(frames.map((f,j)=>j===2?{...f,arm:{...a,elbow:130,reach:1.2}}:f),now),'not a rest');
 assert(!highCadenceCompactReacquire(frames.map((f,j)=>j===2?{...f,arm:{...a,metric:pos(.70,.24,-.62)}}:f),now),'not quiet');
}
console.log('PHASE35: 200 high-rate compact-return sequences, no skipped/duplicate/hidden frames or moving arm.');

// Phase36: three actual-observation-shaped synthetic samples of a
// simultaneous low outward gesture. Independent arm, depth, missing or
// unstable shoulder-scale evidence must not suppress an actual punch.
for(let i=0;i<200;i++){
 const sign=i%2?1:-1,n=.003*Math.sin(i),dt=40+i%4;
 const a=(side:number,k:number)=>({image:{x:side*sign*(.19+.245*k),y:1.15+n},
  metric:pos(side*(.18+.195*k),.71+n,-.76+.015*k),elbow:110+10*k,
  projectedElbow:110+22*k,screenSpan:.108+n});
 const frames=[0,1,2].map(k=>({at:k*dt,left:a(1,k),right:a(-1,k)}));
 assert(bilateralLowSpreadProof(frames,sign));
 assert(!bilateralLowSpreadProof(frames.slice(1),sign),'two frames insufficient');
 assert(!bilateralLowSpreadProof(frames.map((f,k)=>k===1?{...f,at:0}:f),sign),'duplicate source time');
 assert(!bilateralLowSpreadProof(frames.map((f,k)=>k===2?{...f,left:{...f.left,metric:{...f.left.metric,z:-1.15}}}:f),sign),'independent forward opening');
 assert(!bilateralLowSpreadProof(frames.map((f,k)=>k===2?{...f,right:{...f.right,image:{...f.right.image,x:.02*sign}}}:f),sign),'other glove remains in guard');
 assert(!bilateralLowSpreadProof(frames.map((f,k)=>k===1?{...f,left:{...f.left,screenSpan:.06}}:f),sign),'narrow unstable scale');
 assert(!bilateralLowSpreadProof(frames.map((f,k)=>k===2?{...f,left:{...f.left,image:{...f.left.image,y:.12}}}:f),sign),'not low');
 const rest=[0,1,2,3].map(k=>({at:1000+k*dt,arm:{image:{x:.06+n,y:.60-.09*k},
  metric:pos(.02+n,.45-.045*k,-.78),elbow:88-k*3,reach:.90-.025*k}}));
 const now=rest[3].at;
 assert(lowCompactReturnProof(rest,now),'low folded arm only slightly moving upward');
 assert(!lowCompactReturnProof(rest.slice(1),now),'not enough actual time');
 assert(!lowCompactReturnProof(rest.map((f,k)=>k===2?{at:f.at}:f),now),'missing observation');
 assert(!lowCompactReturnProof(rest.map((f,k)=>k===2?{...f,at:rest[1].at}:f),now),'duplicate');
 assert(!lowCompactReturnProof(rest.map((f,k)=>k===2?{...f,arm:{...f.arm,elbow:130,reach:1.2}}:f),now),'already extended');
 assert(!lowCompactReturnProof(rest.map((f,k)=>k===2?{...f,arm:{...f.arm,metric:{...f.arm.metric,z:-1.2}}}:f),now),'actual depth drive');
 assert(!lowCompactReturnProof(rest.map((f,k)=>k===2?{...f,arm:{...f.arm,image:{...f.arm.image,x:.50}}}:f),now),'wide lateral motion');
}
console.log('PHASE36: 200 mirrored low-spread and 200 low compact recovery synthetic groups passed.');


// Phase37: only the already-fired lateral reservation may survive a
// bounded fresh, geometrically continuous pose gap. The next real
// opposite dodge still succeeds after an observed quiet center.
import {UpperSlip} from '../src/games/fat-fighter/UpperBodyRecognition';
for(let i=0;i<200;i++){
 const sign=i%2?1:-1,unit=.24+(i%11)*.003;
 const ref={center:pos(.50,.30,0),unit},head=pos(.50,.15,0);
 const slip=new UpperSlip();
 const shifted=(f:number)=>pos(head.x+sign*f*unit,head.y,head.z);
 assert(!slip.update(head,ref,1000,true));
 assert.equal(slip.update(shifted(.40),ref,1040,true)?.payload.direction,sign>0?'left':'right');
 assert(!slip.update(shifted(.65),ref,1080,true));
 assert(!slip.update(shifted(.65),ref,1120,true));
 const now=1120+180+i%50,held=slip.heldAcrossGap(now);
 assert(held,'observed lateral hold before bounded late frame');
 slip.reset();
 const other=new UpperSlip();
 assert(!other.resumeHeld(held,shifted(.1),ref,now),'moving during gap is not same held state');
 assert(!other.resumeHeld(held,shifted(.65),{center:pos(.65,.3,0),unit},now),'subject relocation');
 assert(!other.resumeHeld(held,shifted(.65),{center:ref.center,unit:unit*1.3},now),'scale cut');
 assert(!other.resumeHeld(held,shifted(.65),ref,1360),'long gap');
 assert(!other.resumeHeld(undefined,shifted(.65),ref,now),'hard reset does not retain proof');
 assert(slip.resumeHeld(held,shifted(.65),ref,now));
 assert(!slip.update(shifted(.65),ref,now,false),'no new event or velocity across late frame');
 assert(!slip.update(shifted(.30),ref,now+50,true),'return is not reverse dodge');
 assert(!slip.update(head,ref,now+100,true));
 assert(!slip.update(head,ref,now+150,true),'quiet measured center rearms');
 assert.equal(slip.update(shifted(-.42),ref,now+210,true)?.payload.direction,sign>0?'right':'left','later real opposite dodge preserved');
}
console.log('PHASE37: 200 mirrored gap/return/reset/actual opposite-dodge sequences passed.');


// Phase38: low outward balancing under a folded projected arm. Synthetic
// geometry controls only: independent forward drive and a genuinely open
// elbow remain valid despite the foreshortened image.
for(let i=0;i<200;i++){
 const sign=i%2?1:-1,n=.003*Math.sin(i);
 const old={image:{x:-.04*sign,y:.83+n},metric:pos(.11,.37,-.85)};
 const recent={image:{x:.10*sign,y:.54+n},metric:pos(.20,.30,-.76),elbow:86,projectedElbow:12};
 const a={image:{x:.32*sign,y:.82+n},metric:pos(.50,.36,-.77),elbow:113,projectedElbow:17};
 assert(foldedLowOutwardVeto(a,old,recent,sign));
 assert(!foldedLowOutwardVeto({...a,metric:{...a.metric,z:-1.14}},old,recent,sign),'actual forward extension preserved');
 assert(!foldedLowOutwardVeto({...a,elbow:145},old,recent,sign),'metric opening preserved');
 assert(!foldedLowOutwardVeto({...a,projectedElbow:110},old,recent,sign),'actual projected opening preserved');
 assert(!foldedLowOutwardVeto({...a,image:{x:.12*sign,y:.30}},old,recent,sign),'normal-height body punch preserved');
 assert(!foldedLowOutwardVeto(a,old,{...recent,projectedElbow:70},sign),'independent prior unfolding preserved');
 assert(!foldedLowOutwardVeto({...a,image:{...a.image,x:.08*sign}},old,recent,sign),'not an outward excursion');
}
console.log('PHASE38: 200 mirrored folded-low excursion geometry sets, genuine depth/metric/projected opening controls.');

// Phase39: 12–16 FPS cannot fit four frames in 185ms. Three real
// observations can anchor a fully folded glove; never invent a frame.
for(let i=0;i<200;i++){
 const sign=i%2?1:-1,n=.005*Math.sin(i*2.31),gap=62+i%21;
 const a={elbow:83+n,reach:.83+n,image:{x:-.18*sign,y:.46},metric:pos(-.12*sign,.37,-.75)};
 const frames=[{at:1000,arm:a},{at:1000+gap,arm:{...a,metric:pos(-.15*sign,.40,-.70)}},
  {at:1000+2*gap,arm:{...a,image:{x:-.26*sign,y:.36},metric:pos(-.18*sign,.30,-.77)}}];
 const now=1000+2*gap;
 assert(midCadenceCompactRest(frames,now),'three actual tightly folded medium cadence frames');
 assert(!midCadenceCompactRest(frames.slice(1),now),'two observations insufficient');
 assert(!midCadenceCompactRest([frames[0],{at:1000+gap},frames[2]],now),'no missing wrist synthesis');
 assert(!midCadenceCompactRest(frames.map((f,j)=>j===1?{...f,at:1000}:f),now),'duplicate timestamp');
 assert(!midCadenceCompactRest(frames,now+1),'stale last sample');
 assert(!midCadenceCompactRest(frames.map((f,j)=>j===1?{...f,arm:{...a,elbow:125,reach:1.25}}:f),now),'not a folded rest');
 assert(!midCadenceCompactRest(frames.map((f,j)=>j===1?{...f,arm:{...a,image:{x:.6*sign,y:.46}}}:f),now),'actively sweeping arm');
 assert(!midCadenceCompactRest(frames.map((f,j)=>j===1?{...f,arm:{...a,metric:pos(-.12*sign,.37,-1.15)}}:f),now),'independent forward movement');
}
console.log('PHASE39: 200 medium-cadence compact-rest and adversarial groups passed.');


// Phase40: exact rounded PTS at 11.988 FPS (83/84ms) must not
// disappear between the medium/sparse windows; close capture only.
for(let i=0;i<200;i++){
 const t=1000+i*11,a=83+i%2,b=84-i%2;
 assert(sparseRestCadence([t,t+a,t+a+b],true));
 assert(!sparseRestCadence([t,t+a,t+a+b],false),'non-close baseline unchanged');
 assert(!sparseRestCadence([t,t+82,t+166],true),'one interval below sparse bound');
 assert(!sparseRestCadence([t,t+a,t+a+151],true),'gap outside allowed range');
 assert(!sparseRestCadence([t,t,t+b],true),'duplicate');
 assert(!sparseRestCadence([t,t+a],true),'no invented third sample');
 assert(!sparseRestCadence([t,NaN,t+167],true),'nonfinite PTS');
 assert(sparseRestCadence([t,t+100,t+200],false),'existing 10fps path preserved');
}
console.log('PHASE40: 200 exact 12FPS cadence boundaries and adversarial cases passed.');

// Phase41: observed compact glove finishing a recovery after an occlusion.
// At ~12fps the first reacquired glove can still be contracting. Both
// subsequent real frames must be quiet and bent; no extrapolated motion.
for(let i=0;i<200;i++){
 const sign=i%2?1:-1,n=.003*Math.sin(i*2.31),g=80+i%16;
 const a={elbow:89,reach:1.03+n,image:{x:-.13*sign,y:.16},metric:pos(.02*sign,.12,-1.02)};
 const b={elbow:85,reach:.90+n,image:{x:-.05*sign,y:.34},metric:pos(.04*sign,.26,-.86)};
 const c={elbow:86,reach:.86+n,image:{x:-.05*sign,y:.36},metric:pos(.03*sign,.24,-.83)};
 const frames=[{at:1000,arm:a},{at:1000+g,arm:b},{at:1000+2*g,arm:c}],now=1000+2*g;
 assert(sparseSettledReturn(frames,now),'real contracting fold plus settled compact pair');
 assert(!sparseSettledReturn(frames.slice(1),now),'no two-sample shortcut');
 assert(!sparseSettledReturn([frames[0],{at:1000+g},frames[2]],now),'missing arm cannot be guessed');
 assert(!sparseSettledReturn(frames,now+1),'no stale return');
 assert(!sparseSettledReturn(frames.map((f,j)=>j===1?{...f,at:1000}:f),now),'no duplicate timestamps');
 assert(!sparseSettledReturn(frames.map((f,j)=>j===1?{...f,at:1000+40}:f),now),'no fast gap splice');
 assert(!sparseSettledReturn(frames.map((f,j)=>j===2?{...f,arm:{...c,elbow:125,reach:1.25}}:f),now),'new extension cannot masquerade as rest');
 assert(!sparseSettledReturn(frames.map((f,j)=>j===0?{...f,arm:{...a,reach:.88}}:f),now),'no measured contraction');
 assert(!sparseSettledReturn(frames.map((f,j)=>j===0?{...f,arm:{...a,metric:pos(.02*sign,.12,-.75)}}:f),now),'forward motion is not recovery');
 assert(!sparseSettledReturn(frames.map((f,j)=>j===2?{...f,arm:{...c,image:{x:.5*sign,y:.45}}}:f),now),'moving end glove not settled');
}
console.log('PHASE41: 200 sparse settled-return mirrored/jitter/adversarial groups passed.');

// A high cropped leg can suppress balance swings but must not poison
// a subsequent truly observed guard and deliberate punch.
import {BodyRecognition} from '../src/games/fat-fighter/BodyRecognition';
for(const side of sideList){
 const detector=new BodyRecognition();let t=1000,i=0;
 const other=side==='left'?'right':'left';
 const events:string[]=[];
 function feed(stage:'stand'|'high'|'lost',a:{raw:Patch;world:Patch}={raw:{},world:{}}){
  t+=33;const s=frame(i++,t,a.raw,a.world);s.imageAspect=16/9;s.metricExpected=true;
  const j=s.joints;
  for(const k of sideList){
   const x=j[`${k}_hip`].raw.x;
   j[`${k}_hip`].raw.y=stage==='lost'?.76:.60;
   j[`${k}_shoulder`].raw.y=.35;
   j[`${k}_knee`].raw=pos(x,stage==='lost'?1.03:.76,0);
   for(const key of ['ankle','heel','foot'] as const)j[`${k}_${key}`].raw=pos(x,stage==='lost'?1.21:.93,0);
   if(stage==='lost')for(const key of ['knee','ankle','heel','foot'] as const)j[`${k}_${key}`].confidence=.15;
  }
  if(stage==='high'){
   j[`${side}_knee`].raw.y=.46;j[`${side}_ankle`].raw.y=.38;j[`${side}_ankle`].confidence=.48;
   j[`${other}_knee`].raw.y=.82;j[`${other}_ankle`].raw.y=1.02;j[`${other}_ankle`].confidence=.49;
  }
  const out=detector.update(s,t);events.push(...out.events.filter(x=>x.type==='attack').map(x=>x.name));
 }
 for(let k=0;k<25;k++)feed('stand');
 for(let k=0;k<5;k++)feed('high');
 for(let k=1;k<=5;k++)feed('high',strike(side,k/5));
 for(let k=0;k<6;k++)feed('high',strike(side,1));
 for(let k=0;k<15;k++)feed('lost');
 for(let k=1;k<=5;k++)feed('lost',strike(other,k/5));
 for(let k=0;k<7;k++)feed('lost',strike(other,1));
 assert.deepEqual(events,[],'high cropped balancing arm / severe crop must not attack '+side);
 for(let k=0;k<30;k++)feed('stand');
 for(let k=1;k<=5;k++)feed('stand',strike(side,k/5));
 for(let k=0;k<7;k++)feed('stand',strike(side,1));
 assert.deepEqual(events,['punch_'+side],'fresh real arm trajectory after measured landing '+side);
}
console.log('CROPPED HIGH RECOVERY: both sides no balance attack, new post-landing strike accepted.');


// Partly obscured synchronized arm raises. The weak hand can corroborate
// only; missing observations, independent uppercut, or cadence break fail.
for(const side of sideList)for(let i=0;i<100;i++){
 const other=side==='left'?'right':'left';
 const scale=.055+(i%15)*.005,dt=32+i%12;
 const frames=Array.from({length:5},(_,k)=>({
  at:1000+k*dt,span:scale*(1+(k%2)*.03),
  [side]:{y:scale*(.85-.50*k),metricY:.35-.19*k,confidence:.91,elbowY:scale*(1.6-.35*k)},
  [other]:{y:scale*(.82-.48*k),metricY:.32-.17*k,confidence:.43+(i%5)*.025}
 })) as Parameters<typeof partialBilateralLiftProof>[0];
 assert.equal(partialBilateralLiftProof(frames,side),true);
 const variant=(fn:(v:typeof frames[number],k:number)=>void)=>frames.map((v,k)=>{
  const c=structuredClone(v);fn(c,k);return c;
 });
 assert.equal(partialBilateralLiftProof(variant((v,k)=>{v[other].y=scale*.8;v[other].metricY=.32}),side),false);
 assert.equal(partialBilateralLiftProof(variant((v,k)=>{if(k===2)v[other].confidence=.30}),side),false);
 assert.equal(partialBilateralLiftProof(variant((v,k)=>{if(k===2)v[other].y=NaN}),side),false);
 assert.equal(partialBilateralLiftProof(variant((v,k)=>{if(k>=3)v.at+=180}),side),false);
 assert.equal(partialBilateralLiftProof(variant((v,k)=>{if(k===2)v.at=NaN}),side),false);
 assert.equal(partialBilateralLiftProof(variant((v,k)=>{v[side].elbowY=scale*1.6}),side),false);
 assert.equal(partialBilateralLiftProof(variant((v,k)=>{v[other].metricY=.32}),side),false);
 assert.equal(partialBilateralLiftProof(variant((v,k)=>{v[other].elbowY=scale*.4;v[other].confidence=.90}),side),false);
}
console.log('Partial bilateral lift: 200 mirrored/cadence variants and 1600 non-lift or missing-sample checks passed');


// Staggered lateral arm circles: both observed extended elbows and
// wrists are sideways for a sustained synchronized vertical excursion.
for(const sign of [-1,1])for(let i=0;i<100;i++){
 const dt=32+i%9,span=.066+(i%9)*.006,dir=i%2?1:-1;
 const series=Array.from({length:7},(_,k)=>{
  const arm=(s:number)=>({image:{x:s*sign*(1.25+.02*k),y:(s===1?.24:-.48)+dir*.055*k},
    metric:{x:s*(1.02+.01*k),y:(s===1?.16:-.12)+dir*.035*k,z:-.38+.02*k},
    elbowImage:{x:s*sign*.59,y:.22},elbow:126+k*.5,screenSpan:span*(1+(k%2)*.02)});
  return {at:1000+k*dt,left:arm(1),right:arm(-1)};
 });
 assert.equal(staggeredLateralCircleProof(series,sign),true);
 const change=(f:(v:typeof series[number],k:number)=>void)=>series.map((v,k)=>{const c=structuredClone(v);f(c,k);return c});
 // Independent straight with compact guard; a single moving arm; no
 // world-height coherence; near elbow folds in; invalid clock/geometry.
 assert.equal(staggeredLateralCircleProof(change(v=>{v.right.image.x=-sign*.2;v.right.metric.x=-.2}),sign),false);
 assert.equal(staggeredLateralCircleProof(change((v,k)=>{v.right.image.y=-.48;v.right.metric.y=-.12}),sign),false);
 assert.equal(staggeredLateralCircleProof(change((v,k)=>{v.left.metric.y=.16;v.right.metric.y=-.12}),sign),false);
 assert.equal(staggeredLateralCircleProof(change((v,k)=>{if(k===3)v.left.elbow=92}),sign),false);
 assert.equal(staggeredLateralCircleProof(change((v,k)=>{if(k===2)v.left.elbowImage.x=.12*sign}),sign),false);
 assert.equal(staggeredLateralCircleProof(change((v,k)=>{if(k>=4)v.at+=150}),sign),false);
 assert.equal(staggeredLateralCircleProof(change((v,k)=>{if(k===2)v.at=NaN}),sign),false);
 assert.equal(staggeredLateralCircleProof(change((v,k)=>{if(k===2)v.left.metric.z=NaN}),sign),false);
 assert.equal(staggeredLateralCircleProof(change((v,k)=>{if(k===2)v.left.screenSpan*=1.3}),sign),false);
 assert.equal(staggeredLateralCircleProof(series.slice(-3),sign),false);
}
console.log('Staggered lateral circles: 200 varied cadence/mirror proofs, 2000 independent motion, gap and invalid-observation negatives passed');

// The fast side-kick path is a delayed proof, not a guess at a missing
// extension. Both knees and feet remain measured through chamber/apex/return.
import {fastSideKickProof} from '../src/games/fat-fighter/BodyLegs';
for(const side of sideList)for(let i=0;i<100;i++){
 const other=side==='left'?'right':'left',sign=i%2?1:-1,dt=30+i%10;
 const torso=.13+(i%10)*.005;
 const leg=(bend:number,projected:number,knee:number,ankle:number,screenKnee:number,screenAnkle:number,lateral:number)=>({bend,projected,knee,ankle,screenKnee,screenAnkle,lateral:lateral*sign,trusted:true});
 const support=leg(158,158,1.1,2.5,1.1,2.0,.1);
 const active=[leg(106,106,.5,1.65,.36,1.15,.20),leg(142,140,1.1,2.2,.9,1.75,.1),
  leg(126,118,-.12,.25,-.08,.34,-.94),leg(96,98,.1,.95,.2,.9,-.56),leg(110,114,.38,1.40,.35,1.20,-.32)];
 const series=active.map((v,k)=>({at:1000+dt*k,torso,profile:.43,feet:{[side]:{x:.50,y:.55},[other]:{x:.61+.001*k,y:.77+.001*k}},
  legs:{[side]:v,[other]:{...support}},supportVisible:{[side]:true,[other]:true}})) as Parameters<typeof fastSideKickProof>[0];
 assert.equal(fastSideKickProof(series,side),true);
 const dual=series.map((f,k)=>({...f,fromSource:true,wallAt:10000+k*dt+(k===2?17:0)}));
 assert.equal(fastSideKickProof(dual,side),true,'source cadence proof survives callback jitter');
 assert.equal(fastSideKickProof(dual.map((f,k)=>({...f,wallAt:f.wallAt+(k>=2?180:0)})),side),false,'cannot bridge wall stall');
 assert.equal(fastSideKickProof(dual.map((f,k)=>({...f,at:f.at+(k>=2?66:0)})),side),false,'dropped source sample cannot be filled by close callbacks');
 assert.equal(fastSideKickProof(dual.map((f,k)=>({...f,fromSource:k!==2})),side),false,'cannot mix clock epochs');
 assert.equal(fastSideKickProof(dual.map((f,k)=>({...f,wallAt:10000+k*(dt+22)})),side),false,'accumulated wall lag must not compress evidence');
 const variant=(f:(v:typeof series[number],k:number)=>void)=>series.map((v,k)=>{const c=structuredClone(v);f(c,k);return c});
 assert.equal(fastSideKickProof(series.slice(0,-1),side),false); // no second return
 assert.equal(fastSideKickProof(variant((v,k)=>{if(k===0)v.legs[side].bend=140}),side),false);
 assert.equal(fastSideKickProof(variant((v,k)=>{if(k===2)v.legs[side].screenAnkle=1.3}),side),false);
 assert.equal(fastSideKickProof(variant((v,k)=>{if(k===2)v.legs[side].projected=104}),side),false);
 assert.equal(fastSideKickProof(variant((v,k)=>{if(k===2)v.legs[side].trusted=false}),side),false);
 assert.equal(fastSideKickProof(variant((v,k)=>{if(k===3)v.supportVisible[other]=false}),side),false);
 assert.equal(fastSideKickProof(variant((v,k)=>{if(k===2)v.legs[other].screenAnkle=.34}),side),false); // jump
 assert.equal(fastSideKickProof(variant((v,k)=>{if(k===1)v.feet[other].x+=.08}),side),false);
 assert.equal(fastSideKickProof(variant((v,k)=>{if(k===4)v.legs[side].lateral=-.90*sign}),side),false); // held extension
 assert.equal(fastSideKickProof(variant((v,k)=>{if(k>=3)v.at+=180}),side),false);
 assert.equal(fastSideKickProof(variant((v,k)=>{if(k===1)v.at=NaN}),side),false);
 assert.equal(fastSideKickProof(variant((v,k)=>{if(k===2)v.legs[side].ankle=NaN}),side),false);
 assert.equal(fastSideKickProof(variant((v,k)=>{if(k===2)v.profile=.95}),side),false); // frontal ambiguous
}
console.log('Fast measured side-kick: 200 mirrored/cadence proofs, 2600 rejected isolated apex, non-kick or missing-observation cases passed');

// Two low wrists manipulating sporty hand wraps may retract in model depth
// while the elbow opens. The low body punch must remain independently viable.
import {lowBilateralRetractionVeto} from '../src/games/fat-fighter/ArmMotionEvidence';
for(let i=0;i<200;i++){
 const offset=(i%11-5)*.002;
 const arm=(y:number,z:number,e:number,re:number)=>({image:{x:.50,y:1.6+offset},metric:{x:.3,y,z},elbow:e,reach:re});
 const rest=arm(.80,-.47,102,.94),current=arm(1.04,-.17,128,1.06),recent=arm(1.01,-.12,126,1.03);
 const other=arm(1.05,-.32,120,1.22),otherRest=arm(.70,-.65,94,1.05);
 assert(lowBilateralRetractionVeto(current,rest,recent,other,otherRest));
 assert(!lowBilateralRetractionVeto({...current,metric:{...current.metric,z:-.80}},rest,recent,other,otherRest),'actual forward body punch stays eligible');
 assert(!lowBilateralRetractionVeto(current,rest,recent,undefined,otherRest),'missing other hand cannot veto');
 assert(!lowBilateralRetractionVeto(current,rest,recent,{...other,image:{...other.image,y:.2}},otherRest),'guard-height opposite hand not low manipulation');
 assert(!lowBilateralRetractionVeto({...current,reach:1.40},rest,recent,other,otherRest),'drive beyond compact reach not vetoed');
 assert(!lowBilateralRetractionVeto(current,rest,{...recent,metric:{...recent.metric,z:.1}},other,otherRest),'recent independent forward drive not vetoed');
 assert(!lowBilateralRetractionVeto(current,rest,recent,other,{...otherRest,metric:{...otherRest.metric,z:-.31}},),'no bilateral retraction corroboration');
}
console.log('Hand-wrap guard: 200 observed-geometry variants and 1200 forward drive, missing opposite hand and non-wrap counterexamples passed.');

import {compactBilateralGuardVeto} from '../src/games/fat-fighter/ArmMotionEvidence';
for(let i=0;i<200;i++){
 const j=(i%9-4)*.002;
 const a={image:{x:-.06+j,y:-.17+j},metric:{x:-.22,y:-.01,z:-.79},elbow:71,projectedElbow:2.1,reach:.827,headScreen:.789};
 const old={image:{x:.10+j,y:.39},metric:{x:.09,y:.209,z:-.463},elbow:56,projectedElbow:1,reach:.516,headScreen:1.295};
 const recent={image:{x:.06+j,y:.022},metric:{x:.02,y:-.002,z:-.584},elbow:56,projectedElbow:3.7,reach:.585,headScreen:.90};
 const other={image:{x:.104,y:-.11},metric:{x:.04,y:-.108,z:-.729},elbow:76,projectedElbow:2.3,reach:.738,headScreen:.756};
 const otherOld={image:{x:-.068,y:.199},metric:{x:-.01,y:.029,z:-.652},elbow:67,projectedElbow:1.5,reach:.653,headScreen:1.104};
 assert(compactBilateralGuardVeto(a,old,recent,other,otherOld));
 assert(!compactBilateralGuardVeto({...a,elbow:125},old,recent,other,otherOld),'open elbow is independent evidence');
 assert(!compactBilateralGuardVeto({...a,projectedElbow:50},old,recent,other,otherOld),'open projected hook remains');
 assert(!compactBilateralGuardVeto({...a,image:{x:-.50,y:-.17}},old,recent,other,otherOld),'real lateral excursion remains');
 assert(!compactBilateralGuardVeto(a,old,recent,undefined,otherOld),'no inferred opposite glove');
 assert(!compactBilateralGuardVeto(a,old,recent,{...other,projectedElbow:45},otherOld),'opposite glove not corroborating compact guard');
 assert(!compactBilateralGuardVeto({...a,headScreen:1.1},old,recent,other,otherOld),'glove travels away from head');
}
console.log('Compact bilateral guard: 200 variants, 1200 independently open, lateral, missing or non-approaching counterexamples passed.');

import {closeFoldedGuardVeto} from '../src/games/fat-fighter/ArmMotionEvidence';
for(let i=0;i<200;i++){
 const d=(i%9-4)*.002;
 const peak={image:{x:.097+d,y:-.33},metric:{x:-.071,y:-.303,z:-.682},elbow:71.6,projectedElbow:14.4,reach:.75,headScreen:.666};
 const rest={image:{x:.029,y:-.029},metric:{x:.118,y:-.166,z:-.533},elbow:53.9,projectedElbow:.24,reach:.570,headScreen:.723};
 const other={image:{x:.159,y:.121},metric:{x:-.007,y:.011,z:-.736},elbow:71.3,projectedElbow:11.5,reach:.736,headScreen:1.2};
 assert(closeFoldedGuardVeto(peak,rest,other));
 assert(!closeFoldedGuardVeto({...peak,metric:{...peak.metric,z:-.90}},rest,other),'strong independent forward evidence is not vetoed');
 assert(!closeFoldedGuardVeto({...peak,elbow:110},rest,other),'open elbow not vetoed');
 assert(!closeFoldedGuardVeto({...peak,projectedElbow:45},rest,other),'open projected geometry retained');
 assert(!closeFoldedGuardVeto(peak,rest,undefined),'no guessed opposite glove');
 assert(!closeFoldedGuardVeto({...peak,image:{x:.40,y:-.33}},rest,other),'lateral drive remains available');
}
console.log('Close folded guard: 200 variants and 1000 independent-drive/missing-opposite negatives passed.');

// Phase 48: a new guard is not necessarily at the original wrist coordinate.
// Only an observed open peak and 100–160ms compact dual-stream rest earn a
// new arm slot. These are geometry fixtures, not real-camera accuracy data.
import {observedCompactReturn} from '../src/games/fat-fighter/ArmMotionEvidence';
for(let trial=0;trial<200;trial++){
  const sign=trial%2?1:-1, dt=20+trial%16, count=Math.ceil(100/dt)+1;
  const peak={elbow:136+trial%12,projectedElbow:140,reach:1.42,
    image:{x:sign*1.36,y:-.10},metric:{x:sign*.77,y:.10,z:-.92},screenSpan:.16};
  const frames=Array.from({length:count},(_,i)=>({at:1000+i*dt,
    arm:{elbow:79+trial%12,projectedElbow:28+trial%10,reach:.86+trial%7*.012,
      image:{x:sign*(.30+i*.012),y:.32-i*.008},metric:{x:sign*(.16+i*.008),y:.28,z:-.75},screenSpan:.158}}));
  const at=frames.at(-1)!.at;
  assert(observedCompactReturn(peak,frames,at),'visible compact rearm');
  const change=(patch:Partial<typeof peak>)=>frames.map(f=>({...f,arm:{...f.arm,...patch}}));
  assert(!observedCompactReturn({...peak,elbow:116},frames,at),'not an open metric peak');
  assert(!observedCompactReturn({...peak,projectedElbow:85},frames,at),'not an open image peak');
  assert(!observedCompactReturn(peak,change({elbow:119}),at),'still extended');
  assert(!observedCompactReturn(peak,change({projectedElbow:76}),at),'image not returning');
  assert(!observedCompactReturn(peak,change({reach:1.38}),at),'no contraction');
  assert(!observedCompactReturn(peak,change({image:peak.image}),at),'hand stays at strike radius');
  assert(!observedCompactReturn(peak,change({screenSpan:.28}),at),'camera scale change');
  const missing=frames.map((f,i)=>({...f,arm:i===1?undefined:f.arm}));
  assert(!observedCompactReturn(peak,missing,at),'missing observation cannot prove return');
  const drift=frames.map((f,i)=>({...f,arm:{...f.arm,metric:{...f.arm.metric,x:f.arm.metric.x+i*.13}}}));
  assert(!observedCompactReturn(peak,drift,at),'unstable glove');
  const gap=frames.map((f,i)=>({...f,at:i?f.at+50:f.at}));
  assert(!observedCompactReturn(peak,gap,gap.at(-1)!.at),'unseen interval');
  assert(!observedCompactReturn(peak,frames,at+1),'non-current rest');
}
console.log('Phase48 observed compact-return: 200 variants and 2,200 non-return/gap/scale counterexamples passed.');

import {mediumObservedCompactReturn} from '../src/games/fat-fighter/ArmMotionEvidence';
for(let trial=0;trial<200;trial++){
  const sign=trial%2?1:-1, dt=48+trial%22;
  const peak={elbow:134+trial%15,projectedElbow:145,reach:1.40,
    image:{x:sign*1.65,y:-.10},metric:{x:sign*.80,y:.08,z:-.98},screenSpan:.16};
  const count=dt<49?5:4;
  const frames=Array.from({length:count},(_,i)=>({at:2000+i*dt,
    arm:{elbow:80+trial%10,projectedElbow:32+trial%9,reach:.91+trial%7*.012,
      image:{x:sign*(.33+i*.014),y:.33-i*.008},metric:{x:sign*(.17+i*.008),y:.30,z:-.78},screenSpan:.158}}));
  const at=frames.at(-1)!.at;
  assert(mediumObservedCompactReturn(peak,frames,at),'medium-rate measured compact return');
  const change=(patch:Partial<typeof peak>)=>frames.map(f=>({...f,arm:{...f.arm,...patch}}));
  assert(!mediumObservedCompactReturn({...peak,elbow:125},frames,at),'peak not fully measured');
  assert(!mediumObservedCompactReturn({...peak,projectedElbow:110},frames,at),'peak image still folded');
  assert(!mediumObservedCompactReturn({...peak,reach:1.18},frames,at),'peak reach too small');
  assert(!mediumObservedCompactReturn(peak,change({elbow:104}),at),'not folded enough');
  assert(!mediumObservedCompactReturn(peak,change({projectedElbow:54}),at),'projected return absent');
  assert(!mediumObservedCompactReturn(peak,change({reach:1.24}),at),'no substantial shortening');
  assert(!mediumObservedCompactReturn(peak,change({image:peak.image}),at),'still extended');
  assert(!mediumObservedCompactReturn(peak,change({screenSpan:.28}),at),'scale discontinuity');
  assert(!mediumObservedCompactReturn(peak,frames.slice(-2),at),'two samples insufficient');
  const missing=frames.map((f,i)=>({...f,arm:i===1?undefined:f.arm}));
  assert(!mediumObservedCompactReturn(peak,missing,at),'missing intermediate sample');
  const gap=frames.map((f,i)=>({...f,at:i?f.at+48:f.at}));
  assert(!mediumObservedCompactReturn(peak,gap,gap.at(-1)!.at),'observation gap');
  const drift=frames.map((f,i)=>({...f,arm:{...f.arm,metric:{...f.arm.metric,x:f.arm.metric.x+i*.13}}}));
  assert(!mediumObservedCompactReturn(peak,drift,at),'moving guard');
}
console.log('Phase48 medium observed compact-return: 200 variants and 2,400 counterexamples passed.');

import {compactRestartDeparture} from '../src/games/fat-fighter/ArmMotionEvidence';
for(let trial=0;trial<200;trial++){
  const dt=[16,34,50,17,45,33,50];
  const peak={elbow:137,projectedElbow:145,reach:1.43,
    image:{x:1.62,y:-.09},metric:{x:.79,y:.10,z:-.95},screenSpan:.16};
  let at=3000;
  const frames=dt.slice(0,5+trial%2).map((gap,i)=>{
    at+=gap;return {at,arm:{elbow:82+trial%10,projectedElbow:30+trial%7,reach:.92,
      image:{x:.30+i*.014,y:.31-i*.006},metric:{x:.17+i*.008,y:.29,z:-.78},screenSpan:.16}};
  });
  assert(mediumObservedCompactReturn(peak,frames,at),'mixed 20–60FPS compact return');
  assert(!compactRestartDeparture({elbow:89+trial%13,projectedElbow:24+trial%13}),'folded guard bob is not new stroke');
  assert(compactRestartDeparture({elbow:105+trial%12,projectedElbow:24}),'actual world opening can be foreshortened');
  assert(compactRestartDeparture({elbow:99,projectedElbow:60+trial%12}),'actual projected opening supports hook');
}
console.log('Phase48 mixed delivery: 200 real-cadence-shaped fixture groups; compact restart cannot trigger a folded bob.');

// Phase49: measured false strikes in the actual browser delivery histories
// (guard return at source900 and hand wrap at420). Fixtures perturb only
// geometry; they are not independent video or recognition accuracy.
import {bilateralGuardReturnVeto,bilateralLowInwardRetractionVeto} from '../src/games/fat-fighter/ArmMotionEvidence';
for(let trial=0;trial<200;trial++){
  const sign=trial%2?1:-1,jitter=(trial%11-5)*.001;
  const guard={elbow:93+jitter,projectedElbow:29,reach:.853,image:{x:sign*.331,y:.744+jitter},metric:{x:sign*.023,y:.455,z:-.720},headScreen:1.87};
  const old={elbow:78,projectedElbow:56,reach:.845,image:{x:sign*.763,y:1.108},metric:{x:sign*.371,y:.471,z:-.596},headScreen:1.97};
  const recent={elbow:85,projectedElbow:57,reach:.886,image:{x:sign*.967,y:.963},metric:{x:sign*.441,y:.413,z:-.648},headScreen:1.9};
  const other={elbow:78,projectedElbow:29,reach:.841,image:{x:sign*.49,y:.304},metric:{x:sign*-.128,y:.174,z:-.813},headScreen:.9};
  const oldOther={elbow:78,projectedElbow:33,reach:.750,image:{x:sign*.393,y:.728},metric:{x:sign*-.14,y:.342,z:-.652},headScreen:1.3};
  assert(bilateralGuardReturnVeto(guard,old,recent,other,oldOther),'measured folded bilateral return');
  assert(!bilateralGuardReturnVeto({...guard,elbow:114},old,recent,other,oldOther),'actual open elbow');
  assert(!bilateralGuardReturnVeto({...guard,projectedElbow:105},old,recent,other,oldOther),'actual projected opening');
  assert(!bilateralGuardReturnVeto({...guard,reach:1.15},old,recent,other,oldOther),'actual reach');
  assert(!bilateralGuardReturnVeto({...guard,metric:{...guard.metric,z:-.96}},old,recent,other,oldOther),'actual forward drive');
  assert(!bilateralGuardReturnVeto({...guard,image:{x:sign*.82,y:1.08}},old,recent,other,oldOther),'not inward return');
  assert(!bilateralGuardReturnVeto(guard,old,recent,{...other,image:oldOther.image},oldOther),'opposite glove not returning');
  assert(!bilateralGuardReturnVeto(guard,old,recent,undefined,oldOther),'opposite not observed');
  assert(!bilateralGuardReturnVeto(guard,old,recent,other,undefined),'opposite baseline not observed');

  const wrap={elbow:136+jitter,projectedElbow:138,reach:1.198,image:{x:sign*.400,y:1.557+jitter},metric:{x:sign*.266,y:1.137,z:-.267},headScreen:2.40};
  const wb={elbow:93,projectedElbow:80,reach:1.107,image:{x:sign*.896,y:1.555},metric:{x:sign*.615,y:.789,z:-.475},headScreen:2.68};
  const wr={elbow:140,projectedElbow:116,reach:1.179,image:{x:sign*.219,y:1.913},metric:{x:sign*.134,y:1.164,z:-.131},headScreen:2.3};
  const wo={elbow:124,projectedElbow:107,reach:1.193,image:{x:sign*-.094,y:1.642},metric:{x:sign*-.067,y:1.191,z:-.033},headScreen:2.4};
  const wold={elbow:62,projectedElbow:20,reach:.737,image:{x:sign*.019,y:1.370},metric:{x:sign*.037,y:.711,z:-.193},headScreen:2.2};
  assert(bilateralLowInwardRetractionVeto(wrap,wb,wr,wo,wold),'measured low bilateral inward retraction');
  assert(!bilateralLowInwardRetractionVeto({...wrap,metric:{...wrap.metric,z:-.85}},wb,wr,wo,wold),'actual forward strike');
  assert(!bilateralLowInwardRetractionVeto({...wrap,reach:1.45},wb,wr,wo,wold),'major reach gain');
  assert(!bilateralLowInwardRetractionVeto({...wrap,image:{x:sign*.99,y:1.55}},wb,wr,wo,wold),'not inward');
  assert(!bilateralLowInwardRetractionVeto({...wrap,image:{...wrap.image,y:.8}},wb,wr,wo,wold),'not low');
  assert(!bilateralLowInwardRetractionVeto(wrap,wb,wr,{...wo,metric:{...wo.metric,z:-.45}},wold),'other glove independently drives forward');
  assert(!bilateralLowInwardRetractionVeto(wrap,wb,wr,undefined,wold),'opposite missing');
  assert(!bilateralLowInwardRetractionVeto(wrap,wb,{...wr,image:{...wr.image,y:.7}},wo,wold),'recent observed glove not low');
}
console.log('PHASE49: 400 perturbed guarded return and low wrap proofs; 3000 adversarial counterexamples.');

// Phase50: perturb seven observed non-strike mechanisms. These geometry
// checks are not independent people or real-world recognition accuracy.
import {profileGuardScaleVeto, loweringExtendedSweepVeto, narrowDanglingVeto,
  bilateralConditioningRise, compactParryStraightVeto, compactFaceCoverRiseVeto, bilateralLowRestSpreadVeto, foldedDiagonalReturnVeto,
  closeBilateralLoweringVeto} from '../src/games/fat-fighter/ArmMotionEvidence';
type Arm50=Parameters<typeof profileGuardScaleVeto>[0];
for(let trial=0;trial<200;trial++){
  const s=trial%2?1:-1,j=(trial%11-5)*.001;
  const arm=(e:number,p:number,r:number,x:number,y:number,mx:number,my:number,mz:number,span=.093,head=1.4):Arm50=>({
    elbow:e+j,projectedElbow:p,reach:r,image:{x:s*x,y:y+j},metric:{x:s*mx,y:my+j,z:mz},
    elbowImage:{x:s*.3,y:.6},headScreen:head,borderY:.5,screenSpan:span,rearmQuality:false});
  const guard=arm(75,51,.94,2.796,.133,.718,.046,-.61,.04786,1.868);
  const old=arm(65,52,.736,2.258,.047,.457,.0045,-.576,.05465,1.421);
  const recent=arm(69,53,.81,1.93,.17,.51,.08,-.62,.066,1.5);
  assert(profileGuardScaleVeto(guard,old,recent));
  assert(!profileGuardScaleVeto({...guard,elbow:130},old,recent));
  assert(!profileGuardScaleVeto({...guard,screenSpan:old.screenSpan},old,recent));
  assert(!profileGuardScaleVeto({...guard,metric:{...guard.metric,z:-.95}},old,recent));
  assert(!profileGuardScaleVeto({...guard,image:{...guard.image,x:s*3.5}},old,recent));

  const sweep=arm(140,159,.894,-.487,1.385,-.117,.774,.431,.085);
  const sweepOld=arm(129,139,.979,.978,.67,.905,.209,-.308,.087);
  const sweepRecent=arm(144,152,.8,.78,-.15,.76,-.08,-.22,.085);
  const lowOther=arm(104,106,1.32,-.26,2.5,-.18,1.3,.16);
  const lowOtherOld=arm(114,117,1.22,-.37,2.51,-.31,1.16,.22);
  assert(loweringExtendedSweepVeto(sweep,sweepOld,sweepRecent,lowOther,lowOtherOld));
  assert(!loweringExtendedSweepVeto({...sweep,metric:{...sweep.metric,z:-.7}},sweepOld,sweepRecent,lowOther,lowOtherOld));
  assert(!loweringExtendedSweepVeto({...sweep,image:{...sweep.image,y:.65}},sweepOld,sweepRecent,lowOther,lowOtherOld));
  assert(!loweringExtendedSweepVeto(sweep,sweepOld,sweepRecent,undefined,lowOtherOld));
  assert(!loweringExtendedSweepVeto({...sweep,reach:1.36},sweepOld,sweepRecent,lowOther,lowOtherOld));

  const d=arm(165,157,1.53,-.19,3.85,.19,1.51,.04,.066);
  const dOld=arm(147,154,1.3,-.3,3.98,.17,1.29,-.05,.064);
  const dRecent=arm(154,153,1.32,-.21,3.58,.11,1.30,-.12,.066);
  assert(narrowDanglingVeto(d,dOld,dRecent));
  assert(!narrowDanglingVeto({...d,metric:{...d.metric,z:-.6}},dOld,dRecent));
  assert(!narrowDanglingVeto({...d,elbow:110},dOld,dRecent));
  assert(!narrowDanglingVeto({...d,image:{...d.image,y:2.2}},dOld,dRecent));

  const active=arm(138,131,1.29,-1.46,.59,-.48,.32,-1.16,.082);
  const other=arm(108,88,1.12,-.79,.09,.02,.24,-1.09,.082);
  const riseFrames=[{at:1800,arms:{left:arm(138,154,1.64,-.13,2.73,-.22,1.54,-.50,.085),
    right:arm(128,169,1.35,-.16,1.34,.13,.9,-1,.085)}},
    {at:1834,arms:{left:arm(104,89,1.2,-.44,1.54,-.27,1,-.6,.089),
    right:arm(112,28,1.15,-.24,.15,.28,.51,-1,.089)}},
    {at:1867,arms:{left:arm(118,112,1.38,-.88,1.77,-.25,.88,-1.03,.080),
    right:arm(127,145,1.4,-.5,.74,.11,.65,-1.24,.08)}},
    {at:1900,arms:{left:arm(122,109,1.38,-1.24,1.22,-.33,.58,-1.21,.082),
    right:arm(132,155,1.36,-.85,.92,-.24,.72,-1.13,.082)}}];
  assert(bilateralConditioningRise(active,other,riseFrames,'left',1933));
  assert(!bilateralConditioningRise(active,undefined,riseFrames,'left',1933));
  assert(!bilateralConditioningRise(active,other,riseFrames.map(f=>({...f,arms:{...f.arms,right:other}})),'left',1933));
  assert(!bilateralConditioningRise(active,other,riseFrames.map((f,i)=>i===1?{...f,arms:{left:f.arms.left}}:f),'left',1933));
  assert(!bilateralConditioningRise(active,other,riseFrames.slice(0,2),'left',1933));
  assert(!bilateralConditioningRise(active,other,riseFrames.map((f,i)=>i===1?{...f,at:1800}:f),'left',1933));
  assert(!bilateralConditioningRise({...active,elbow:NaN},other,riseFrames,'left',1933));
  assert(!bilateralConditioningRise(active,other,riseFrames.map(f=>({...f,at:NaN})),'left',1933));
  assert(!bilateralConditioningRise({...active,metric:{...active.metric,y:1}},other,riseFrames,'left',1933));

  const parry=arm(98,48,.95,-.56,-.17,-.34,-.11,-.88,.193,.85);
  const parryOld=arm(83,2,.93,-.08,.25,.18,.25,-.88,.198,.86);
  const parryRecent=arm(89,26,.91,-.31,-.05,-.10,-.01,-.90,.192,.86);
  const parryOther=arm(88,34,.90,-.48,.06,-.14,.11,-.89,.193);
  const parryOtherOld=arm(87,40,.93,-.54,.14,-.25,.17,-.88,.198);
  assert(compactParryStraightVeto(parry,parryOld,parryRecent,parryOther,parryOtherOld,parryRecent,17));
  assert(!compactParryStraightVeto({...parry,elbow:135},parryOld,parryRecent,parryOther,parryOtherOld,parryRecent,17));
  assert(!compactParryStraightVeto({...parry,reach:1.28},parryOld,parryRecent,parryOther,parryOtherOld,parryRecent,17));
  assert(!compactParryStraightVeto({...parry,metric:{...parry.metric,z:-1.2}},parryOld,parryRecent,parryOther,parryOtherOld,parryRecent,17));
  assert(!compactParryStraightVeto(parry,parryOld,parryRecent,undefined,parryOtherOld,parryRecent,17));
  const jumpPeak=arm(108,66,1.1,-.49,.59,-.07,.52,-.97,.179,1.35);
  const jumpOld=arm(83,7,.93,-.12,.52,.12,.49,-.78,.194,1.13);
  const jumpLatest=arm(87,14,.95,-.23,.19,0,.30,-.90,.183,1.10);
  assert(compactParryStraightVeto(jumpPeak,jumpOld,jumpLatest,parryOther,parryOtherOld,jumpLatest,17));
  assert(!compactParryStraightVeto(jumpPeak,jumpOld,jumpLatest,parryOther,parryOtherOld,jumpLatest,70));

  const cover=arm(103,56,1.12,-.72,-.11,-.33,-.13,-1.06,.197,.222);
  const coverOld=arm(83,54,.97,-.76,.38,-.29,.35,-.86,.184,.772);
  const coverOther=arm(90,.9,1,-.14,.35,.22,.26,-.94,.197,.85);
  assert(compactFaceCoverRiseVeto(cover,coverOld,coverOther));
  assert(!compactFaceCoverRiseVeto({...cover,headScreen:.7},coverOld,coverOther));
  assert(!compactFaceCoverRiseVeto({...cover,metric:{...cover.metric,z:-1.25}},coverOld,coverOther));
  assert(!compactFaceCoverRiseVeto(cover,coverOld,undefined));

  const restSpread=arm(141,157,1.186,-.393,1.193,-.375,1.098,-.247,.0774);
  const restSpreadOld=arm(122,127,1.162,-.132,1.123,-.105,1.032,-.524,.0786);
  const restSpreadRecent=arm(128,139,1.120,-.268,1.168,-.221,1.065,-.266,.078);
  const restSpreadOther=arm(136,170,1.214,.501,1.276,.350,1.159,-.079,.0774);
  const restSpreadOtherOld=arm(134,154,1.179,.258,1.307,.175,1.130,-.285,.0786);
  const restSide=s===1?'right':'left';
  assert(bilateralLowRestSpreadVeto(restSpread,restSpreadOld,restSpreadRecent,restSpreadOther,restSpreadOtherOld,restSide,1));
  assert(!bilateralLowRestSpreadVeto({...restSpread,metric:{...restSpread.metric,z:-.65}},restSpreadOld,restSpreadRecent,restSpreadOther,restSpreadOtherOld,restSide,1));
  assert(!bilateralLowRestSpreadVeto(restSpread,restSpreadOld,restSpreadRecent,undefined,restSpreadOtherOld,restSide,1));
  assert(!bilateralLowRestSpreadVeto({...restSpread,reach:1.4},restSpreadOld,restSpreadRecent,restSpreadOther,restSpreadOtherOld,restSide,1));
  assert(!bilateralLowRestSpreadVeto({...restSpread,image:{...restSpread.image,y:.55}},restSpreadOld,restSpreadRecent,restSpreadOther,restSpreadOtherOld,restSide,1));
  assert(!bilateralLowRestSpreadVeto(restSpread,restSpreadOld,restSpreadRecent,{...restSpreadOther,metric:{...restSpreadOther.metric,z:-.6}},restSpreadOtherOld,restSide,1));
  assert(!bilateralLowRestSpreadVeto(restSpread,restSpreadOld,restSpreadOld,restSpreadOther,restSpreadOtherOld,restSide,1));

  const turnGuard=arm(66.9,47.3,.824,1.824,.147,.622,-.028,-.541,.06503,1.376);
  const turnOld=arm(58.1,48.6,.617,1.153,-.191,.246,-.069,-.562,.09282,.743);
  const turnRecent=arm(61.5,49,.73,1.4,.05,.322,-.067,-.589,.079,1.0);
  assert(profileGuardScaleVeto(turnGuard,turnOld,turnRecent));
  assert(!profileGuardScaleVeto({...turnGuard,elbow:95},turnOld,turnRecent));
  assert(!profileGuardScaleVeto({...turnGuard,screenSpan:.087},turnOld,turnRecent));
  assert(!profileGuardScaleVeto({...turnGuard,metric:{...turnGuard.metric,z:-.9}},turnOld,turnRecent));
  assert(!profileGuardScaleVeto({...turnGuard,image:{...turnGuard.image,x:s*2.7}},turnOld,turnRecent));

  const diagonal=arm(62,13,.506,-.213,-.021,-.083,-.133,-.481,.202,.482);
  const diagonalOld=arm(117,81,1.18,-.841,-.457,-.396,-.384,-1.043,.194,1.096);
  const diagonalRecent=arm(111,76,1.08,-.55,-.22,-.20,-.19,-.99,.195,.87);
  const diagonalOther=arm(73,38,.83,-.5,.03,-.278,.023,-.638,.2,.8);
  assert(foldedDiagonalReturnVeto(diagonal,diagonalOld,diagonalRecent,diagonalOther));
  assert(!foldedDiagonalReturnVeto({...diagonal,elbow:116},diagonalOld,diagonalRecent,diagonalOther));
  assert(!foldedDiagonalReturnVeto({...diagonal,reach:1.1},diagonalOld,diagonalRecent,diagonalOther));
  assert(!foldedDiagonalReturnVeto({...diagonal,metric:{...diagonal.metric,z:-1.2}},diagonalOld,diagonalRecent,diagonalOther));
  assert(!foldedDiagonalReturnVeto({...diagonal,headScreen:1.1},diagonalOld,diagonalRecent,diagonalOther));
  assert(!foldedDiagonalReturnVeto(diagonal,diagonalOld,diagonalRecent,undefined));

  const lower=arm(99,2.5,1,-.19,.45,.07,.43,-.90,.303,1.07);
  const lowerOld=arm(104,53,.98,-.48,-.48,-.25,-.48,-.81,.299,.87);
  const lowerOther=arm(96,29,.98,.14,.59,.33,.47,-.79,.303,1.4);
  const lowerOtherOld=arm(82,10,.85,.02,-.20,.13,-.32,-.77,.299,.72);
  assert(closeBilateralLoweringVeto(lower,lowerOld,lowerOther,lowerOtherOld));
  assert(!closeBilateralLoweringVeto({...lower,elbow:130},lowerOld,lowerOther,lowerOtherOld));
  assert(!closeBilateralLoweringVeto({...lower,metric:{...lower.metric,z:-1.15}},lowerOld,lowerOther,lowerOtherOld));
  assert(!closeBilateralLoweringVeto(lower,lowerOld,lowerOtherOld,lowerOtherOld));
  assert(!closeBilateralLoweringVeto(lower,lowerOld,undefined,lowerOtherOld));
}
console.log('PHASE50: 2,200 perturbed guard, sweep, conditioning, parry, rest and lowering proofs; 9,200 counterexamples.');

// Phase 51: an occluded distant arm can be fitted to the wrong person;
// a stationary or retreating glove can look like an uppercut at close
// range. Keep the vetoes conditional on measured evidence, not direction alone.
import {collapsedArmAssociation,lateralParryRiseVeto,closeOutwardParryVeto,pairedParryOtherVeto,closeSingleLoweringVeto,closeCompressedGuardPlateau,closeTurningRiseVeto} from '../src/games/fat-fighter/ArmMotionEvidence';
type Arm51=Parameters<typeof collapsedArmAssociation>[0];
for(let i=0;i<200;i++){
 const sign=i%2?1:-1,j=(i%9-4)*.001;
 const arm=(e:number,p:number,r:number,x:number,y:number,mx:number,my:number,mz:number,span=.092,head=.65):Arm51=>({
   elbow:e+j,projectedElbow:p,reach:r,image:{x:sign*x,y},metric:{x:sign*mx,y:my,z:mz},
   elbowImage:{x:sign*(x-.10),y:y+.10},headScreen:head,borderY:.5,screenSpan:span,rearmQuality:true});
 const prev={...arm(150,150,1.25,.2,1,.2,1,-.40),segments:{upper:.60,fore:.70,confidence:.93}};
 const current={...arm(120,150,.55,.2,1,.2,1,-.40),segments:{upper:.24+j,fore:.32,confidence:.65}};
 const other={...prev,segments:{upper:.66,fore:.72,confidence:.98}};
 assert(collapsedArmAssociation(current,prev,other,33));
 assert(!collapsedArmAssociation(current,prev,other,100));
 assert(!collapsedArmAssociation(current,undefined,other,33));
 assert(!collapsedArmAssociation(current,prev,undefined,33));
 assert(!collapsedArmAssociation({...current,segments:{...current.segments,confidence:.95}},prev,other,33));
 assert(!collapsedArmAssociation({...current,segments:{...current.segments,fore:.65}},prev,other,33));
 assert(!collapsedArmAssociation({...current,elbow:75},prev,other,33));
 assert(!collapsedArmAssociation({...current,screenSpan:.17},prev,other,33));
 assert(!collapsedArmAssociation(current,prev,{...other,segments:{...other.segments,confidence:.62}},33));

 const old=arm(85,30,.95,.0,.40,.15,.43,-.89,.19,.8);
 const a=arm(90,35,.93,.45,-.05,.48,-.05,-.93,.19,.8);
 const recent=arm(93,35,.94,.2,.13,.3,.2,-.92,.19,.8);
 const guard=arm(89,28,.91,.2,.12,.12,.17,-.9,.19,.6);
 assert(lateralParryRiseVeto(a,old,recent,guard,guard));
 assert(!lateralParryRiseVeto({...a,reach:1.3},old,recent,guard,guard));
 assert(!lateralParryRiseVeto({...a,metric:{...a.metric,z:-1.30}},old,recent,guard,guard));
 assert(!lateralParryRiseVeto(a,old,recent,undefined,guard));
 const coverOld=arm(90,43,.9,.05,.5,.12,.55,-.8,.19,.78);
 const cover=arm(110,70,1.1,.1,-.15,.18,-.12,-1,.19,.10);
 const guardBelow={...guard,image:{...guard.image,y:.45},metric:{...guard.metric,y:.5}};
 assert(lateralParryRiseVeto(cover,coverOld,recent,guardBelow,guard));
 assert(!lateralParryRiseVeto(cover,coverOld,recent,guard,guard));
 const outwardOld=arm(91,33,.95,0,.50,0,.50,-.82,.21,.8);
 const outward=arm(112,65,1.03,.60,-.25,.55,-.29,-.92,.21,.85);
 assert(closeOutwardParryVeto(outward,outwardOld,guard,sign===1?'left':'right',1));
 assert(!closeOutwardParryVeto(outward,outwardOld,guard,sign===1?'right':'left',1));
 assert(!closeOutwardParryVeto({...outward,reach:1.4},outwardOld,guard,sign===1?'left':'right',1));
 assert(!closeOutwardParryVeto({...outward,metric:{...outward.metric,z:-1.4}},outwardOld,guard,sign===1?'left':'right',1));
 assert(!closeOutwardParryVeto(outward,outwardOld,undefined,sign===1?'left':'right',1));

 const driftOld=arm(90,55,1,.10,.12,.10,.12,-.95,.2,.7);
 const drift=arm(93,35,.98,.19,.14,.19,.15,-1,.2,.5);
 assert(pairedParryOtherVeto(drift,driftOld,cover,'punch'));
 assert(!pairedParryOtherVeto({...drift,reach:1.35},driftOld,cover,'punch'));
 assert(!pairedParryOtherVeto(drift,driftOld,undefined,'punch'));
 assert(!pairedParryOtherVeto(drift,driftOld,cover,'uppercut'));
 const dropOld=arm(124,65,1,.1,.4,.1,.5,-.85,.2,.8);
 const drop=arm(125,70,1,.15,.85,.2,.9,-.6,.2,1.2);
 assert(pairedParryOtherVeto(drop,dropOld,cover,'hook'));
 assert(!pairedParryOtherVeto(drop,dropOld,guard,'hook'));
 assert(!pairedParryOtherVeto({...drop,metric:{...drop.metric,z:-1.3}},dropOld,cover,'hook'));

 const lowOld=arm(93,15,.95,.15,.05,.10,.05,-.92,.23,.7);
 const low=arm(91,24,.95,.20,.55,.10,.53,-.75,.23,1);
 assert(closeSingleLoweringVeto(low,lowOld,guard));
 assert(!closeSingleLoweringVeto({...low,metric:{...low.metric,z:-1.1}},lowOld,guard));
 assert(!closeSingleLoweringVeto({...low,reach:1.3},lowOld,guard));
 assert(!closeSingleLoweringVeto(low,lowOld,undefined));
 const plateRest={...lowOld,elbowImage:{x:sign*.70,y:.05}};
 const plate=arm(120,135,.97,.19,.62,.17,.60,-.99,.23,1);
 const plateau=Array.from({length:5},(_,k)=>({at:1000+k*30,arm:{...plate,image:{...plate.image,y:.64+k*.004}}}));
 assert(closeCompressedGuardPlateau(plate,plateRest,guard,plateau,1120,1000));
 assert(!closeCompressedGuardPlateau(plate,plateRest,guard,plateau.slice(1),1120,1000));
 assert(!closeCompressedGuardPlateau(plate,plateRest,guard,plateau.map((f,k)=>k===2?{at:f.at}:f),1120,1000));
 assert(!closeCompressedGuardPlateau(plate,plateRest,guard,plateau.map((f,k)=>k===1?{...f,at:1000}:f),1120,1000));
 assert(!closeCompressedGuardPlateau(plate,plateRest,guard,plateau.map((f,k)=>k===2?{...f,arm:{...plate,metric:{...plate.metric,z:-1.5}}}:f),1120,1000));
 assert(!closeCompressedGuardPlateau({...plate,metric:{...plate.metric,z:-1.4}},plateRest,guard,plateau,1120,1000));
 assert(!closeCompressedGuardPlateau(plate,{...plateRest,elbowImage:plateRest.image},guard,plateau,1120,1000));
 assert(!closeCompressedGuardPlateau(plate,plateRest,guard,plateau.map((f,k)=>k===2?{...f,at:NaN}:f),1120,1000));
 assert(!closeCompressedGuardPlateau(plate,plateRest,undefined,plateau,1120,1000));

 const turnRest=arm(100,70,1.2,.1,.75,.2,.6,-.8,.23,.8);
 const turn=arm(105,85,1.04,.1,-.25,.26,-.2,-.83,.14,.8);
 const cross=arm(135,155,1.3,2.1,.12,.6,.19,-.7,.14,.9);
 assert(closeTurningRiseVeto(turn,turnRest,cross));
 assert(!closeTurningRiseVeto({...turn,screenSpan:.21},turnRest,cross));
 assert(!closeTurningRiseVeto({...turn,metric:{...turn.metric,z:-1.2}},turnRest,cross));
 assert(!closeTurningRiseVeto({...turn,reach:1.3},turnRest,cross));
 assert(!closeTurningRiseVeto(turn,turnRest,undefined));
}
console.log('PHASE51: 1,800 perturbed measured non-strike proof cases and 7,200 boundary/counterexample cases (synthetic).');

// Actual fresh video: an adult steps with both palms at the hips, while
// the estimated shoulder-to-wrist reach lengthens during a body bob.
// Three actual observations with both hips are required; forward punches,
// missing hips, stale observations and a true hand departure are protected.
import {handsOnWaistVeto} from '../src/games/fat-fighter/ArmMotionEvidence';
for(let i=0;i<200;i++){
 const sign=i%2?1:-1,j=(i%11-5)*.001;
 const arm=(elbow:number,projectedElbow:number,reach:number,x:number,y:number,mx:number,my:number,mz:number,hx:number,hy:number):Arm51=>({
   elbow:elbow+j,projectedElbow,reach,image:{x:sign*x,y},metric:{x:sign*mx,y:my,z:mz},elbowImage:{x:sign*.58,y:.78},headScreen:2.8,borderY:.46,screenSpan:.096,rearmQuality:false,hipImage:{x:sign*hx,y:hy}});
 const old=arm(104,103,1.11,.114,1.778,.258,1.049,-.273,.25,-.35);
 const recent=arm(114,107,1.22,.23,1.75,.31,1.15,-.24,.35,-.54);
 const a=arm(123,108,1.32,.294,1.737,.400,1.214,-.335,.37,-.54);
 const oldOther=arm(120,114,1.16,-.07,1.50,-.03,1.14,-.26,-.48,-.50);
 const recentOther=arm(122,124,1.15,-.06,1.56,.04,1.11,-.31,-.48,-.57);
 const other=arm(129,130,1.18,0,1.559,.13,1.12,-.36,-.48,-.56);
 const mid=arm(108,104,1.18,.20,1.73,.28,1.12,-.21,.37,-.51);
 const midOther=arm(119,112,1.21,-.05,1.55,.02,1.17,-.31,-.45,-.46);
 const frames=[{at:3200,arms:{left:old,right:oldOther}},{at:3267,arms:{left:mid,right:midOther}},{at:3333,arms:{left:recent,right:recentOther}}];
 const check=(x=a,o:Arm51|undefined=other,h=frames,side:'left'|'right'='left')=>handsOnWaistVeto(x,old,recent,o,oldOther,recentOther,h,side,3400);
 assert(check());
 assert(!check({...a,metric:{...a.metric,z:-.85}}));
 assert(!check({...a,hipImage:undefined}));
 assert(!check({...a,hipImage:{x:sign*.75,y:-.69}}));
 assert(!check({...a,projectedElbow:140}));
 assert(!check({...a,metric:{...a.metric,y:.65}}));
 assert(!handsOnWaistVeto(a,old,recent,undefined,oldOther,recentOther,frames,'left',3400));
 assert(!check(a,other,frames.filter((_,k)=>k!==1)));
 assert(!check(a,other,frames.map((f,k)=>k===1?{...f,at:3200}:f)));
 assert(!check(a,other,frames.map((f,k)=>k===1?{...f,arms:{left:{...mid,hipImage:undefined},right:midOther}}:f)));
 assert(!check(a,other,frames.map((f,k)=>k===1?{...f,at:NaN}:f)));
}
console.log('PHASE51 WAIST: 200 measured-geometry perturbations and 2,000 counterexamples (synthetic).');

// Phase52: actual delivered 15fps sideways step, hands return to their own hips.
// Mirror and perturb measured geometry, and reject the veto when any
// independent hip/arm-driven evidence suggests a true low attacking arc.
import {waistReturnHookVeto} from '../src/games/fat-fighter/ArmMotionEvidence';
for(let i=0;i<200;i++){
 const sign=i%2?1:-1,j=(i%9-4)*.001;
 const side=sign===1?'left':'right',opposite=side==='left'?'right':'left';
 const arm=(e:number,p:number,r:number,x:number,y:number,mx:number,my:number,mz:number,hx:number,hy:number,span:number):Arm51=>({
   elbow:e+j,projectedElbow:p,reach:r,image:{x:sign*x,y:y+j},metric:{x:sign*mx,y:my+j,z:mz},
   elbowImage:{x:sign*.2,y:1},headScreen:2,borderY:.61,screenSpan:span,rearmQuality:false,hipImage:{x:sign*hx,y:hy+j}});
 const old=arm(122,123,1.226,.487,1.86,.602,1.054,-.167,.597,-.677,.0724);
 const recent=arm(129,129,1.308,.46,2.006,.575,1.17,-.10,.616,-.504,.0715);
 const a=arm(132,126,1.199,.147,2.108,.329,1.147,-.113,.156,-.355,.072);
 const o0=arm(139.5,177,1.17,-.156,1.83,-.022,1.16,-.152,-.709,-.595,.0724);
 const o1=arm(139,178,1.246,-.061,1.935,-.118,1.233,-.127,-.501,-.486,.0715);
 const o2=arm(139,146,1.168,.054,1.693,-.093,1.159,-.112,-.427,-.665,.072);
 const frames=[{at:1000,arms:{[side]:old,[opposite]:o0}},{at:1067,arms:{[side]:recent,[opposite]:o1}}];
 const proof=(x:Arm51=a,o:Arm51|undefined=o2,f=frames,t=1133)=>waistReturnHookVeto(x,old,recent,o,o0,o1,f,side,t);
 assert(proof());
 assert(!proof({...a,hipImage:undefined}));
 assert(!proof({...a,hipImage:{x:sign*.7,y:-.36}}));
 assert(!proof({...a,hipImage:{x:sign*.15,y:-.68}}));
 assert(!proof({...a,metric:{...a.metric,z:-.42}}));
 assert(!proof({...a,metric:{...a.metric,y:.98}}));
 assert(!proof({...a,reach:1.35}));
 assert(!proof({...a,projectedElbow:153}));
 assert(!proof({...a,image:{...a.image,y:1.6}}));
 assert(!proof({...a,screenSpan:.15}));
 assert(!proof(a,{...o2,hipImage:undefined}));
 assert(!proof(a,{...o2,metric:{...o2.metric,z:-.46}}));
 assert(!waistReturnHookVeto(a,old,recent,undefined,o0,o1,frames,side,1133));
 assert(!proof(a,o2,frames,1190));
 assert(!proof(a,o2,frames.slice(1)));
 assert(!proof(a,o2,[frames[0],{...frames[1],at:1000}]));
 assert(!proof(a,o2,[frames[0],{...frames[1],arms:{[side]:recent}}]));
 assert(!proof(a,o2,[frames[0],{...frames[1],at:NaN}]));
}
console.log('PHASE52: 200 mirrored low waist-return proof cases, 3,400 boundary/true-drive/invalid-evidence counterexamples.');

// Phase52: actual seated conversation, palm slides on the lap. A verified
// opposite seated thigh and visible bilateral hips are necessary; a crop
// with a missing thigh, a real low hand departure or upward/forward
// excursion cannot satisfy this veto.
import {seatedThighProof,lapSlideNonStrikeVeto,lapSlideCandidateCompatible} from '../src/games/fat-fighter/ArmMotionEvidence';
for(let i=0;i<200;i++){
 const sign=i%2?1:-1,j=(i%9-4)*.001,side=sign===1?'left':'right',opposite=side==='left'?'right':'left';
 const arm=(e:number,p:number,r:number,x:number,y:number,mx:number,my:number,mz:number,hx:number,hy:number,borderY:number,seat=false):Arm51=>({
   elbow:e+j,projectedElbow:p,reach:r,image:{x:sign*x,y},metric:{x:sign*mx,y:my+j,z:mz},
   elbowImage:{x:sign*.3,y:.5},headScreen:1.4,borderY,screenSpan:.34,rearmQuality:false,
   hipImage:{x:sign*hx,y:hy},seatedThigh:seat?true:undefined});
 const old=arm(91,87,1.172,-.070,.872,-.035,1.169,-.075,-.034,-.086,.827);
 const recent=arm(101,86,1.313,-.397,.879,-.241,1.257,-.293,-.202,-.115,.828);
 const a=arm(106,86,1.338,-.493,.873,-.336,1.25,-.338,-.270,-.114,.828);
 const o0=arm(129,137,1.19,-.169,.798,-.043,1.158,-.272,-.365,-.025,.836,true);
 const o1=arm(125,132,1.272,-.173,.776,-.01,1.232,-.317,-.322,-.058,.823,true);
 const o2=arm(123,130,1.264,-.159,.773,.024,1.216,-.345,-.314,-.059,.822,true);
 const frames=[{at:1000,arms:{[side]:old,[opposite]:o0}},
   ...[1,2,3,4,5].map(k=>({at:1000+k*33,arms:{[side]:{...old,metric:{...old.metric,y:1.19+k*.01},image:{x:sign*(-.07-k*.05),y:.873},hipImage:{x:sign*(-.034-k*.027),y:-.111}},[opposite]:o0}})),
   {at:1200,arms:{[side]:recent,[opposite]:o1}}];
 const proof=(x:Arm51=a,o:Arm51|undefined=o2,f=frames,t=1234)=>lapSlideNonStrikeVeto(x,old,recent,o,o0,o1,f,side,t,sign);
 assert(seatedThighProof({x:0,y:-.4,z:0},{x:0,y:0,z:0},{x:0,y:.04,z:.4}));
 assert(!seatedThighProof({x:0,y:-.4,z:0},{x:0,y:0,z:0},{x:0,y:.4,z:0}));
 assert(!seatedThighProof({x:0,y:-.4,z:0},{x:0,y:0,z:0},{x:0,y:0,z:.04}));
 assert(!seatedThighProof({x:0,y:-.4,z:0},{x:0,y:0,z:0},{x:0,y:NaN,z:.4}));
 assert(proof());
 assert(!proof({...a,hipImage:undefined}));
 assert(!proof({...a,hipImage:{x:sign*-.75,y:-.11}}));
 assert(!proof({...a,borderY:.75}));
 assert(!proof({...a,metric:{...a.metric,z:-.7}}));
 assert(!proof({...a,metric:{...a.metric,y:.84}}));
 assert(!proof({...a,projectedElbow:142}));
 assert(!proof({...a,reach:1.5}));
 assert(!proof({...a,image:{...a.image,y:.64}}));
 assert(!proof(a,{...o2,seatedThigh:undefined}));
 assert(!proof(a,{...o2,hipImage:undefined}));
 assert(!proof(a,{...o2,borderY:.75}));
 assert(!lapSlideNonStrikeVeto(a,old,recent,undefined,o0,o1,frames,side,1234,sign));
 assert(!lapSlideNonStrikeVeto(a,old,recent,o2,o0,o1,frames,side,1234,-sign));
 assert(!proof(a,o2,frames,1300));
 assert(!proof(a,o2,frames.slice(4)));
 assert(!proof(a,o2,frames.filter((_,k)=>k!==2)));
 assert(!proof(a,o2,frames.map((f,k)=>k===2?{...f,arms:{[side]:old}}:f)));
 assert(!proof(a,o2,frames.map((f,k)=>k===2?{...f,arms:{[side]:old,[opposite]:{...o0,seatedThigh:undefined}}}:f)));
 // Actual 30fps source-time continuity despite alternating rVFC intervals.
 const wallAt=[1000,1017,1067,1084,1134,1151,1201];
 const mixedCadence=frames.map((f,k)=>({...f,at:wallAt[k],sourceAt:2000+k*33}));
 const measured=(f=mixedCadence,t=1218,src:number|undefined=2233,invalid=false)=>
   lapSlideNonStrikeVeto(a,old,recent,o2,o0,o1,f,side,t,sign,src,invalid);
 assert(measured());
 assert(!measured(mixedCadence,1218,2233,true));
 assert(!measured(mixedCadence,1300));
 assert(!measured(mixedCadence.map((f,k)=>k===3?{...f,sourceAt:undefined}:f)));
 assert(!measured(mixedCadence.map((f,k)=>k===3?{...f,sourceAt:2100+80}:f)));
 assert(!measured(mixedCadence,1218,2260));
 // A shorter candidate is part of the same proven slide, not a new attack.
 const short={...old,metric:{...old.metric,z:-.18,y:1.20},reach:1.26,projectedElbow:85};
 assert(lapSlideCandidateCompatible(a,short,recent));
 assert(!lapSlideCandidateCompatible({...a,projectedElbow:125},short,recent));
 assert(!lapSlideCandidateCompatible({...a,metric:{...a.metric,z:-.80}},short,recent));
 assert(!lapSlideCandidateCompatible({...a,borderY:.75},short,recent));
 assert(!lapSlideCandidateCompatible({...a,reach:1.55},short,recent));

}
console.log('PHASE52 LAP: 800 measured-geometry/seated-thigh/clock perturbations, 6,000 boundary/counterexamples.');

// Two actual-close-pulse shape (synthetic numbers, not a measured sample).
// Short per-hand reentry is earned only by a complete, dual-clock,
 // bilateral, separately observed contraction and renewed opening.
{
 const mk=(elbow:number,projectedElbow:number,reach:number,x:number,y:number,z:number,screenSpan:number)=>({
  elbow,projectedElbow,reach,image:{x,y},metric:{x:-.35,y:.29,z},elbowImage:{x:.1,y:.8},
  headScreen:.8,borderY:.45,screenSpan,rearmQuality:false,segments:{upper:.65,fore:.75,confidence:.98}
 });
 const first=mk(123,114,1.28,-1.9,.08,-1.17,.233);
 const returned=[mk(77,49,.94,-1.10,.42,-.78,.315),mk(64,42,.76,-1.02,.42,-.64,.298),mk(68,45,.78,-1.10,.50,-.57,.282)];
 const departing=mk(92,78,.97,-1.86,.60,-.80,.25),peak=mk(146,149,1.46,-3.62,.79,-1.37,.168);
 const opposite=[mk(86,35,1,-.66,.27,-.90,.315),mk(84,33,.96,-.63,.29,-.82,.298),
  mk(84,37,.9,-.7,.44,-.74,.282),mk(79,51,.72,-.95,.55,-.63,.25),mk(121,111,.86,-1.61,.63,-.80,.168)];
 let state=5145221;
 const noise=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/0x100000000-.5);
 for(let i=0;i<1000;i++){
  const side=i%2===0?'left':'right',other=side==='left'?'right':'left';
  const used=1000;
  const source=i%3?500:undefined;
  const jitter=(x:ReturnType<typeof mk>)=>({...x,elbow:x.elbow+noise()*2,projectedElbow:x.projectedElbow+noise()*2,
    reach:x.reach+noise()*.012,metric:{...x.metric,z:x.metric.z+noise()*.012},image:{x:x.image.x+noise()*.012,y:x.image.y+noise()*.012}});
  // Keep wall intervals valid but different from source when both exist.
  const frames=[...returned,departing,peak].map((a,k)=>({at:used+33*(k+1)+Math.round(noise()*4),
    sourceAt:source===undefined?undefined:source+33*(k+1),
    arms:{[side]:jitter(a),[other]:jitter(opposite[k])}}));
  assert(fastCloseRepeatProof(first,used,source,frames,side),'real-shaped complete independent return');
  const prefix={at:used,sourceAt:source,arms:{[side]:mk(105,95,1.13,-1.45,.25,-.96,.28),[other]:opposite[0]}};
  const priorSource=source===undefined?undefined:source-33;
  assert(fastCloseRepeatProof(first,used-33,priorSource,[prefix,...frames],side),'early accepted peak with additionally observed contraction');
  assert(!fastCloseRepeatProof(first,used-33,priorSource,[{...prefix,arms:{[side]:first,[other]:opposite[0]}},...frames],side),'not an observed initial contraction');
  for(let j=0;j<12;j++){
    const q=structuredClone(frames);
    const a=q[2].arms[side]!,b=q[4].arms[side]!;
    switch(j){
      case 0:delete q[1].arms[side];break;
      case 1:delete q[1].arms[other];break;
      case 2:a.elbow=115;break;
      case 3:a.reach=1.19;break;
      case 4:q[1].at=q[0].at;break;
      case 5:q[2].sourceAt=source===undefined?450:undefined;break;
      case 6:b.projectedElbow=100;break;
      case 7:b.metric.z=-.7;break;
      case 8:b.screenSpan=.125;b.image.x=a.image.x*a.screenSpan/b.screenSpan;break;
      case 9:q[4].arms[other]!.reach=1.40;break;
      case 10:a.segments.confidence=.65;break;
      case 11:(a as typeof a&{seatedThigh:true}).seatedThigh=true;break;
    }
    assert(!fastCloseRepeatProof(first,used,source,q,side),'unsafe repeat '+j);
  }
 }
 console.log('Fast close repeat: 1000 perturbed double pulses / 12000 counterexamples; no missing/mixed/held/rotation-only samples.');
}

// Contact-only recovery must never infer an unseen subject. These are
// explicitly synthetic clock/geometry counterexamples, not video samples.
{
 const start={at:1000,sourceAt:500,center:{x:.49,y:.43},nose:{x:.37,y:.30},span:.32};
 let seed=53253;const n=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/0x100000000-.5);
 for(let i=0;i<1000;i++){
   const w=i%2===0;
   const a={...start,sourceAt:w?500:undefined};
   const p={...a,at:1066,sourceAt:w?566:undefined,center:{x:.51,y:.41},nose:{x:.40,y:.30},span:.32};
   const q={...p,at:1099+Math.round(n()*6),sourceAt:w?599:undefined,
     center:{x:.52+n()*.01,y:.41+n()*.01},nose:{x:.41+n()*.01,y:.30+n()*.01},span:.33+n()*.02};
   assert(repeatRecoveryContinuous(a,p,q),'measured short same-subject presentation');
   for(let kind=0;kind<8;kind++){
     const b=structuredClone(q);
     if(kind===0)b.at=p.at;
     if(kind===1)b.at=p.at+90;
     if(kind===2)b.sourceAt=w?undefined:599;
     if(kind===3)b.span=.12;
     if(kind===4)b.center.x=.8;
     if(kind===5)b.nose.x=.75;
     if(kind===6)b.nose.y=NaN;
     if(kind===7){b.at=a.at+180;if(w)b.sourceAt=680;}
     assert(!repeatRecoveryContinuous(a,p,b),'unsafe recovery '+kind);
   }
 }
 const actual=frame(1,1000);
 assert(!repeatRecoveryObservation({...actual,worldJoints:undefined},1000,.20),'no world geometry');
 assert(!repeatRecoveryObservation({...actual,observationTimeInvalid:true},1000,.20),'invalid clock');
 assert(!repeatRecoveryObservation({...actual,joints:{...actual.joints,left_wrist:{...actual.joints.left_wrist,confidence:.10}}},1000,.20),'unseen wrist');
 console.log('Committed repeat recovery: 1000 coherent and 8000 invalid clock, geometry and identity cases.');
}

// Two newly observed exercise/guard non-strikes. Numeric synthetic
// perturbations: no source frames or guessed joints are counted as video.
{
 const mk=(elbow:number,projectedElbow:number,reach:number,x:number,y:number,wx:number,wy:number,z:number,screenSpan:number)=>({
  elbow,projectedElbow,reach,image:{x,y},metric:{x:wx,y:wy,z},elbowImage:{x:.1,y:.8},
  headScreen:1.1,borderY:.52,screenSpan,rearmQuality:false,segments:{upper:.65,fore:.75,confidence:.92}
 });
 let seed=535353;const noise=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/0x100000000-.5);
 for(let i=0;i<1000;i++){
  const side=i%2?'left':'right',other=side==='left'?'right':'left';
  const rest=mk(131,131,1.46,-.51,1.46,-.24,1.37,-.45,.315);
  const peak=mk(131,143,1.22,-.715,2.405,-.01,1.16,-.377,.224);
  const pert=(x:ReturnType<typeof mk>)=>({...x,elbow:x.elbow+noise()*2,reach:x.reach+noise()*.012});
  const rope=[0,1,2,3].map(k=>({at:1000+k*33,sourceAt:i%3?500+k*33:undefined,sourceInvalid:false,
   arms:{[side]:pert(peak),[other]:pert(mk(130,133,1.35,.4,2.45,.31,1.25,.06,.224))}}));
  assert(lowRopeHookVeto(peak,rest,rope,side));
  const sweep=[mk(146,145,1.35,-.37,2.02,-.44,1.22,-.38,.12),mk(135,127,1.34,-.28,1.95,-.42,1.20,-.42,.12),
    mk(94,85,.96,.10,1.72,-.14,.80,-.51,.12),mk(61,54,.73,.24,1.32,-.11,.49,-.54,.12),
    mk(69,50,.77,.40,1.08,-.12,.40,-.65,.13),mk(67,45,.77,.49,.85,-.01,.31,-.70,.14),
    mk(71,46,.79,.57,.58,.03,.21,-.76,.156)];
  const guard=sweep.map((x,k)=>({at:1000+k*33,sourceAt:i%3?500+k*33:undefined,sourceInvalid:false,arms:{[side]:pert(x)}}));
  assert(lowGuardReentryVeto(guard,side));
  for(let kind=0;kind<6;kind++){
   const rs=structuredClone(rope),g=structuredClone(guard),pk=structuredClone(peak);
   if(kind===0){delete rs[2].arms[other];delete g[3].arms[side];}
   if(kind===1){rs[2].at=rs[1].at;g[2].at=g[1].at;}
   if(kind===2){rs[2].sourceInvalid=true;g[2].sourceInvalid=true;}
   if(kind===3){pk.reach=1.52;g[6].arms[side]!.reach=1.36;}
   if(kind===4){pk.image.x=-1.5;g[6].arms[side]!.image.y=-.25;}
   if(kind===5){pk.metric.z=-.90;g[0].arms[side]!.elbow=75;}
   assert(!lowRopeHookVeto(pk,rest,rs,side),'rope counterexample '+kind);
   assert(!lowGuardReentryVeto(g,side),'guard counterexample '+kind);
  }
 }
 console.log('Rope and low guard: 2000 positive proof perturbations and 12000 non-veto counterexamples.');
}

// Phase54: numeric synthetic exercise of actual-observation proofs only.
// A four-observation fast return must have one measured missing delivery
// immediately after the previous accepted event, never a fabricated frame.
{
 const arm=(elbow:number,projectedElbow:number,reach:number,rx:number,ry:number,
   x:number,y:number,z:number,span:number,head=.15,confidence=.97,fore=.69)=>({
  elbow,projectedElbow,reach,image:{x:rx/span,y:ry/span},metric:{x,y,z},elbowImage:{x:0,y:.8},
  headScreen:head/span,borderY:.5,screenSpan:span,rearmQuality:false,segments:{upper:.72,fore,confidence}
 });
 const hit=arm(130,122,1.39,-.46,.025,-.59,.15,-1.24,.242);
 const r1=arm(63,40,.75,-.273,.067,-.31,.25,-.64,.251),
  r2=arm(67,45,.79,-.275,.096,-.44,.29,-.586,.237),
  opening=arm(86,74,.95,-.378,.111,-.43,.28,-.81,.203),
  peak=arm(137,139,1.41,-.577,.12,-.40,.28,-1.32,.17);
 const oth=arm(85,45,.90,-.10,.04,.40,.27,-.74,.24),
  othOpening={...oth,reach:.72},othPeak={...oth,elbow:119,reach:.89,metric:{...oth.metric,z:-.838}};
 let seed=54454;const n=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/0x100000000-.5);
 for(let i=0;i<1000;i++){
  const s=i%2?'right':'left',o=s==='left'?'right':'left',used=1000,source=3000;
  const perturb=(a:ReturnType<typeof arm>)=>({...a,elbow:a.elbow+n()*.8,reach:a.reach+n()*.006});
  const frames=[r1,r2,opening,peak].map((a,k)=>({at:used+67+k*33+Math.round(n()*2),sourceAt:source+67+k*33,
    arms:{[s]:perturb(a),[o]:perturb([oth,oth,othOpening,othPeak][k])}}));
  assert(fastCloseRepeatProof(hit,used,source,frames,s),'two actually observed deep compact returns with one exact initial cadence hole');
  for(let kind=0;kind<10;kind++){
   const f=structuredClone(frames);
   if(kind===0)f[0].sourceAt=source+33;
   if(kind===1)delete f[0].arms[s];
   if(kind===2)f[1].sourceAt=f[0].sourceAt;
   if(kind===3)f[0].arms[s]!.reach=1.1;
   if(kind===4)f[1].arms[s]!.elbow=85;
   if(kind===5)f[3].arms[s]!.projectedElbow=105;
   if(kind===6)f[3].arms[s]!.metric.z=-.8;
   if(kind===7)f[2].arms[s]!.projectedElbow=45;
   if(kind===8)f[3].arms[o]!.reach=1.2;
   if(kind===9)f[0].at=used+100;
   assert(!fastCloseRepeatProof(hit,used,source,f,s),'unsafe sparse fast pulse '+kind);
  }
 }
 console.log('Fast repeat exact initial missed delivery: 1000 proof perturbations, 10000 counterexamples.');
}

// Phase54: independent raw projected movement and actual segment proof.
// Numeric synthetic perturbations, not additional people or frames.
{
 const m=(elbow:number,projectedElbow:number,reach:number,rx:number,ry:number,
   wy:number,z:number,screenSpan:number,head:number,confidence=.97,upper=.72,fore=.69)=>({
  elbow,projectedElbow,reach,image:{x:rx/screenSpan,y:ry/screenSpan},metric:{x:.12,y:wy,z},elbowImage:{x:0,y:.9},
  headScreen:head/screenSpan,borderY:.5,screenSpan,rearmQuality:false,segments:{upper,fore,confidence}
 });
 const rest=m(88,50,1.016,.200,.075,.38,-.929,.278,.185),
  peak=m(90,73,.983,.292,-.03,-.125,-.975,.075,.103);
 const close=[m(86,71,.97,.291,.013,.009,-.95,.136,.137),peak,
  m(87,70,.92,.29,.008,-.01,-.896,.09,.127),m(83,74,.81,.267,.042,.12,-.78,.089,.151)];
 const other=m(77,36,.75,.1,.05,.3,-.60,.2,.13);
 const low=[m(93,79,1.34,.03,.347,1.28,-.37,.166,.418),m(96,90,1.24,.028,.403,1.216,-.21,.165,.491),
 m(88,87,1.13,.033,.399,1.12,-.195,.165,.50),m(87,69,1.04,.037,.334,1.00,-.27,.158,.47),
 m(80,59,1.00,.079,.243,.76,-.60,.161,.367),m(77,52,.923,.117,.12,.402,-.775,.147,.235),
 m(83,57,.949,.126,.106,.388,-.823,.117,.214),m(88,73,.939,.15,.038,.113,-.926,.081,.152)];
 const before=m(64,15,.634,.079,.091,.306,-.549,.288,.195,.94,.625,.569),
  hallucinated=m(140,117,1.063,-.130,.257,.959,.190,.207,.437,.632,.808,.311),
  back=m(105,72,1.011,.04,.21,.885,-.481,.213,.3);
 let seed=543215;const n=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/0x100000000-.5);
 for(let i=0;i<1000;i++){
  const s=i%2?'left':'right',o=s==='left'?'right':'left',used=1000;
  const p=(a:ReturnType<typeof m>)=>({...a,elbow:a.elbow+n()*.8,reach:a.reach+n()*.006});
  const fr=(xs:ReturnType<typeof m>[])=>xs.map((a,k)=>({at:used+k*33,sourceAt:i%2?3000+k*33:undefined,arms:{[s]:p(a),[o]:p(other)}}));
  const c=fr(close),f=fr(low);
  assert(collapsedGuardHookVeto(peak,rest,c,s));
  // Earlier real-game preflight anchor: the guard remains folded with
  // measured raw wrist plateau while the shoulder projection collapses.
  const warmRest=m(75,40,.928,.177,.137,.348,-.791,.353,.284);
  assert(collapsedGuardHookVeto(peak,warmRest,c,s));
  assert(!collapsedGuardHookVeto({...peak,screenSpan:.091},warmRest,c,s),'warm branch without extreme projection collapse');
  assert(!collapsedGuardHookVeto({...peak,reach:1.02},warmRest,c,s),'warm branch with actual extension');
  assert(turningLowGuardReturnVeto(f,s));
  assert(closeRetreatingSegmentVeto(hallucinated,before,back,other));
  for(let k=0;k<6;k++){
   const a=structuredClone(c),b=structuredClone(f),pk=structuredClone(peak),h=structuredClone(hallucinated);
   if(k===0){delete a[2].arms[o];delete b[3].arms[o];h.segments.confidence=.92;}
   if(k===1){a[2].at=a[1].at;b[2].at=b[1].at;h.segments.fore=.55;}
   if(k===2){pk.reach=1.40;b[7].arms[s]!.reach=1.45;h.metric.z=-.80;}
   if(k===3){pk.screenSpan=.24;b[7].arms[s]!.screenSpan=.16;h.metric.y=.45;}
   if(k===4){pk.image.x=6;b[7].arms[s]!.headScreen=4;h.image.y=.4;}
   if(k===5){pk.metric.z=-1.40;b[0].arms[s]!.elbow=65;h.elbow=112;}
   assert(!collapsedGuardHookVeto(pk,rest,a,s),'uncorroborated close guard '+k);
   assert(!turningLowGuardReturnVeto(b,s),'uncorroborated full guard '+k);
   assert(!closeRetreatingSegmentVeto(h,before,back,other),'genuine or unproven segment '+k);
  }
 }
 console.log('Rotated guard/retracted mistrack: 4000 proof perturbations, 20000 non-veto counterexamples.');
}


// Sparse side-on heel taps with a previously absent far wrist must not
// produce a jab from a weak monocular elbow/depth estimate. These are
// numeric perturbations of one measured pattern, not new people.
{
 const arm=(elbow:number,reach:number,rx:number,ry:number,wy:number,z:number,span:number,confidence:number)=>({
  elbow,projectedElbow:elbow+7,reach,image:{x:rx/span,y:ry/span},metric:{x:0,y:wy,z},elbowImage:{x:0,y:1},
  headScreen:2.5,borderY:.3,screenSpan:span,rearmQuality:false,segments:{upper:.69,fore:.69,confidence}
 });
 const a=arm(98,1.051,.106,.0877,.617,-.808,.0766,.468),
  b=arm(102,1.136,.104,.077,.565,-.945,.080,.52),
  c=arm(110,1.12,.115,.070,.50,-.918,.085,.55),
  d=arm(118,1.153,.132,.080,.553,-.851,.0874,.568);
 const q=arm(114,1.165,.02,.15,.99,-.477,.0766,.94),
  qEnd=arm(110,1.179,.046,.124,.785,-.845,.0874,.94);
 let seed=545432;const n=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/0x100000000-.5);
 for(let i=0;i<1000;i++){
  const side=i%2?'left':'right',o=side==='left'?'right':'left';
  const perturb=(x:ReturnType<typeof arm>)=>({...x,elbow:x.elbow+n()*.8,reach:x.reach+n()*.008});
  const fs=[undefined,a,b,c,d].map((x,k)=>({at:1000+(i%2?[0,50,133,183,267][k]:k*67),sourceAt:i%2?3000+k*67:undefined,arms:{[side]:x&&perturb(x),[o]:perturb(k===4?qEnd:q)}}));
  assert(occludedSideStepStraightVeto(fs,side),'observed weak recovery without a real driving excursion');
  const jitter=structuredClone(fs);jitter[3].arms[side]!.metric.z=-.979;
  assert(occludedSideStepStraightVeto(jitter,side),'small preceding depth fluctuation followed by stronger actual retreat');
  jitter[4].arms[side]!.metric.z=-.948;
  assert(!occludedSideStepStraightVeto(jitter,side),'no independent strong retreat');
  for(let k=0;k<8;k++){
   const f=structuredClone(fs);
   if(k===0)f[0].arms[side]=a;
   if(k===1)f[2].at=f[1].at;
   if(k===2)f[4].arms[side]!.segments.confidence=.83;
   if(k===3)f[4].arms[side]!.metric.z=-1.16;
   if(k===4)f[4].arms[side]!.image.x=3;
   if(k===5)f[4].arms[side]!.reach=1.35;
   if(k===6)f[4].arms[o]!.metric.z=-.58;
   if(k===7)delete f[2].arms[side];
   assert(!occludedSideStepStraightVeto(f,side),'unsafe weak-side veto '+k);
  }
 }
 console.log('Occluded side-step guard: 2000 proof perturbations; 9000 non-veto counterexamples.');
}

// Phase55: real five-observation fast-repeat geometry. The first opening
// world elbow can lag, but a stronger independently corroborated image
// opening and final depth/raw excursion must agree. Test numeric fixtures,
// not additional video frames or people.
{
 const m=(elbow:number,projectedElbow:number,reach:number,rx:number,ry:number,
  x:number,y:number,z:number,screenSpan:number)=>({
  elbow,projectedElbow,reach,image:{x:rx/screenSpan,y:ry/screenSpan},metric:{x,y,z},elbowImage:{x:0,y:.8},
  headScreen:1,borderY:.5,screenSpan,rearmQuality:false,segments:{upper:.72,fore:.69,confidence:.97}
 });
 const hit=m(125.1,113.7,1.307,-.447,.018,-.511,.133,-1.196,.2284);
 const folded=[
  m(71.4,49.2,.903,-.294,.108,-.325,.376,-.754,.2687),
  m(64.8,43.7,.788,-.270,.115,-.288,.318,-.661,.2629),
  m(69.6,46.5,.847,-.271,.124,-.483,.343,-.606,.2445),
 ];
 const opening=m(85.6,72.3,.992,-.365,.127,-.435,.334,-.826,.2309);
 const peak=m(137.1,140.8,1.394,-.578,.137,-.347,.298,-1.316,.1636);
 const other=[
  m(86.5,36,1.011,-.178,.073,.305,.301,-.916,.2687),
  m(86.8,32.6,.979,-.160,.073,.380,.286,-.856,.2629),
  m(84.7,30.3,.949,-.143,.070,.467,.294,-.772,.2445),
  m(81.4,46.7,.795,-.190,.071,.188,.306,-.710,.2309),
  m(124.8,109.6,.946,-.379,.081,-.197,.307,-.873,.1636),
 ];
 let seed=55455;const n=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296-.5);
 for(let i=0;i<1000;i++){
  const s=i%2?'left':'right',o=s==='left'?'right':'left',used=1000,src=3000;
  const perturb=(a:ReturnType<typeof m>)=>({...a,elbow:a.elbow+n()*.35,reach:a.reach+n()*.001,projectedElbow:a.projectedElbow+n()*.15});
  const frames=[...folded,opening,peak].map((a,k)=>({at:used+([50,67,117,133,167][k])+Math.round(n()*2),sourceAt:src+Math.round((k+1)*33.36),arms:{[s]:perturb(a),[o]:perturb(other[k])}}));
  assert(fastCloseRepeatProof(hit,used,src,frames,s),'strong five-observation dual-stream repeat');
  for(let k=0;k<10;k++){
   const f=structuredClone(frames);
   if(k===0)f.splice(0,1);
   if(k===1)f[3].arms[s]!.elbow=81;
   if(k===2)f[3].arms[s]!.projectedElbow=65;
   if(k===3)f[3].arms[s]!.metric.z=-.72;
   if(k===4)f[4].arms[s]!.projectedElbow=133;
   if(k===5)f[4].arms[s]!.metric.z=-1.12;
   if(k===6)f[4].arms[s]!.image.x=-2.3;
   if(k===7)f[3].sourceAt=f[2].sourceAt;
   if(k===8)f[4].arms[o]!.reach=1.1;
   if(k===9)delete f[2].arms[o];
   assert(!fastCloseRepeatProof(hit,used,src,f,s),'unsafe dual-stream repeat '+k);
  }
 }
 console.log('Dual stream five-observation pulse: 1000 proof perturbations and 10000 rejected counterexamples.');
}

// Phase55: foot pivot is not a step if the visible supporting ankle
// remains at floor height, drifts smoothly a small amount, and both
// streams give two consecutive independently high lateral extensions.
import {plantedPivotKickProof} from '../src/games/fat-fighter/BodyLegs';
{
 const v=(bend:number,projected:number,knee:number,ankle:number,screenKnee:number,screenAnkle:number,lateral:number)=>({bend,projected,knee,ankle,screenKnee,screenAnkle,lateral,trusted:true});
 const own=[v(55.7,49,-.21,.40,-.43,.14,-.71),v(107,141,-.3,.03,-.44,-.1,-1.75),
  v(104,113,-.23,.16,-.37,.02,-1.16),v(145,166,-.53,-.87,-.77,-1.03,-1.87),
  v(141,148.5,-.67,-.76,-.87,-.97,-1.85)];
 const op=[v(136,175,1.13,2.09,1.19,2,.41),v(150,177,1.14,2.3,1.3,2.32,.46),
  v(152,175,1.18,2.24,1.37,2.42,.48),v(159,174,1.2,2.28,1.35,2.41,.53),
  v(164,170,1.19,2.27,1.31,2.42,.57)];
 let seed=55552;const n=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296-.5);
 for(let i=0;i<1000;i++){
  const s=i%2?'right':'left',other=s==='left'?'right':'left',dir=i%2?1:-1;
  const fs=own.map((a,k)=>({at:1000+k*40,wallAt:5000+[0,34,84,117,167][k],fromSource:i%2===0,
    torso:[.0757,.0691,.0671,.0671,.0671][k],profile:[.88,.97,1.02,1.07,1.06][k],
    feet:{[s]:{x:.5-a.lateral*.07*dir,y:.6+a.screenAnkle*.07},
      [other]:{x:.5+[0,-.0054,-.0125,-.0156,-.0184][k]*dir+n()*.0004,y:.65+[0,.0026,.0031,.0031,.0037][k]+n()*.0003}},
    legs:{[s]:{...a,bend:a.bend+n()*.3,lateral:a.lateral*dir},[other]:op[k]},
    supportVisible:{[s]:true,[other]:true}})) as Parameters<typeof plantedPivotKickProof>[0];
  if(i%2)for(const f of fs){f.fromSource=false;f.wallAt=undefined;}
  assert(plantedPivotKickProof(fs,s),'measured planted foot pivot with two high extensions');
  for(let k=0;k<10;k++){
   const f=structuredClone(fs);
   if(k===0)f[2].supportVisible[other]=false;
   if(k===1)f[4].legs[s].projected=95;
   if(k===2)f[3].legs[s].bend=95;
   if(k===3)f[2].feet[other].y+=.024;
   if(k===4)f[2].feet[other].x+=.04;
   if(k===5)f[2].legs[other].bend=110;
   if(k===6)f[0].legs[s].bend=105;
   if(k===7)f[3].at+=70;
   if(k===8)f[4].legs[s].lateral=.40*dir;
   if(k===9)f[3].legs[s].trusted=false;
   assert(!plantedPivotKickProof(f,s),'unsafe pivot support '+k);
  }
 }
 console.log('Planted pivot kick: 1000 corroborated perturbations, 10000 rejected counterexamples.');
}


// Phase55: a previously accepted bent arc can otherwise leave a mobile
// boxing guard locked for seconds. A measured fresh bilateral compact
// stance is sufficient only after the caller's long stale-hit timer.
import {longFoldedGuardRearmProof} from '../src/games/fat-fighter/ArmMotionEvidence';
{
 const m=(elbow:number,projectedElbow:number,reach:number,rx:number,ry:number,x:number,y:number,z:number,screenSpan:number)=>({
  elbow,projectedElbow,reach,image:{x:rx/screenSpan,y:ry/screenSpan},metric:{x,y,z},elbowImage:{x:0,y:.8},
  headScreen:.75,borderY:.5,screenSpan,rearmQuality:false,segments:{upper:.72,fore:.69,confidence:.97}
 });
 const hit=m(69,23,.83,-.106,.081,-.123,.2,-.797,.363);
 const a=[m(64,19,.77,-.058,.114,-.200,.169,-.720,.406),m(63,19,.74,-.072,.099,-.197,.151,-.699,.397),
  m(70,23,.78,-.086,.119,-.190,.245,-.712,.390),m(71,24,.818,-.093,.114,-.192,.229,-.761,.387),
  m(71,24,.81,-.096,.111,-.177,.242,-.752,.376)];
 const b=[m(75,17,.83,.043,.146,.133,.276,-.773,.406),m(74,15,.80,.037,.131,.143,.245,-.745,.397),
  m(75,14,.81,.040,.117,.166,.233,-.758,.390),m(73,12,.80,.031,.110,.153,.222,-.754,.387),
  m(74,9,.81,.013,.102,.203,.197,-.764,.376)];
 let seed=55655;const n=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296-.5);
 for(let i=0;i<1000;i++){
  const s=i%2?'left':'right',other=s==='left'?'right':'left';
  const perturb=(x:ReturnType<typeof m>)=>({...x,elbow:x.elbow+n()*.5,reach:x.reach+n()*.006});
  const f=a.map((x,k)=>({at:1000+[0,17,67,83,117][k]+Math.round(n()*2),sourceAt:i%2?3000+k*33:undefined,arms:{[s]:perturb(x),[other]:perturb(b[k])}}));
  if(i%2===0)f.forEach((x,k)=>x.at=1000+k*33);
  assert(longFoldedGuardRearmProof(hit,f,s),'compact changing guard after a stale bent arc');
  for(let k=0;k<8;k++){
   const frames=structuredClone(f),h=structuredClone(hit);
   if(k===0)h.elbow=128;
   if(k===1)frames[3].arms[s]!.reach=1.2;
   if(k===2)frames[2].arms[s]!.metric.z=-1.2;
   if(k===3)frames[2].arms[other]!.elbow=120;
   if(k===4)frames[4].arms[s]!.image.x=-1.4;
   if(k===5)delete frames[2].arms[other];
   if(k===6)frames[2].at=frames[1].at;
   if(k===7)frames[1].arms[s]!.segments.confidence=.65;
   assert(!longFoldedGuardRearmProof(h,frames,s),'unsafe stale guard rearm '+k);
  }
 }
 console.log('Stale bent guard rearm: 1000 observed-shape perturbations, 8000 rejected counterexamples.');
}

// Phase56: measured early opening before a second fast punch (five actual
// observations). Geometry fixtures are perturbed numerically; they are not
// extra captured frames or independent validation participants.
{
 const m=(elbow:number,projectedElbow:number,reach:number,rx:number,ry:number,
  x:number,y:number,z:number,screenSpan:number)=>({
  elbow,projectedElbow,reach,image:{x:rx/screenSpan,y:ry/screenSpan},metric:{x,y,z},elbowImage:{x:0,y:.8},
  headScreen:1,borderY:.5,screenSpan,rearmQuality:false,segments:{upper:.72,fore:.69,confidence:.97}
 });
 const hit=m(125.99008,114.23644,1.34231,-.44596,.02175,-.53711,.14675,-1.22138,.23014);
 const own=[
 m(73.41361,49.53445,.91048,-.28528,.10652,-.34354,.39921,-.74269,.25866),
 m(64.57074,41.95832,.80286,-.25081,.11925,-.29679,.31336,-.67699,.25998),
 m(68.40645,44.76001,.82421,-.25755,.12835,-.45103,.34401,-.59795,.24194),
 m(87.56696,82.58409,1.02130,-.38910,.13303,-.40750,.32253,-.87918,.21772),
 m(137.35351,141.70333,1.41400,-.58581,.13866,-.38477,.31676,-1.32326,.16839)
 ];
 const other=[
 m(85.24211,35.61255,.96988,-.17163,.07417,.30653,.32057,-.86253,.25866),
 m(85.99923,31.03473,.95715,-.15172,.07529,.34859,.30633,-.83713,.25998),
 m(84.76960,34.94460,.92941,-.15429,.10203,.43862,.33095,-.74958,.24194),
 m(76.89129,47.41975,.74238,-.16333,.12095,.19587,.34434,-.62784,.21772),
 m(123.67387,101.01107,.82708,-.23507,.13023,-.22786,.36577,-.70595,.16839)
 ];
 let seed=56312;const n=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296-.5);
 for(let i=0;i<1000;i++){
  const s=i%2?'left':'right',o=s==='left'?'right':'left',used=1000,src=3000;
  const perturb=(a:ReturnType<typeof m>)=>({...a,elbow:a.elbow+n()*.20,reach:a.reach+n()*.0008,projectedElbow:a.projectedElbow+n()*.15});
  const frames=own.map((a,k)=>({at:used+([33,67,100,150,167][k])+Math.round(n()*2),sourceAt:src+Math.round((k+1)*33.36),arms:{[s]:perturb(a),[o]:perturb(other[k])}}));
  assert(fastCloseRepeatProof(hit,used,src,frames,s),'measured early-deep opening repeat');
  for(let k=0;k<9;k++){
   const f=structuredClone(frames),p=f[4].arms[s]!,open=f[3].arms[s]!,r=f[2].arms[s]!;
   if(k===0)p.projectedElbow=139.9;
   if(k===1)p.reach=r.reach+.57;
   if(k===2)p.metric.z=r.metric.z-.69;
   if(k===3)p.image.x=(r.image.x*r.screenSpan-1.29*r.screenSpan)/p.screenSpan;
   if(k===4)open.metric.z=r.metric.z-.22;
   if(k===5)open.reach=p.reach-.37;
   if(k===6)f[3].sourceAt=f[2].sourceAt;
   if(k===7)delete f[1].arms[s];
   if(k===8)f.splice(0,1);
   assert(!fastCloseRepeatProof(hit,used,src,f,s),'unsafe early-opening repeat '+k);
  }
 }
 console.log('Early-deep opening repeat: 1000 measured-geometry perturbations and 9000 rejected counterexamples.');
}

import {runPhase56ArmGuards} from './phase56-arm-guards';
runPhase56ArmGuards(assert);
import {runPhase56PivotJump} from './phase56-arm-guards';
runPhase56PivotJump(assert);

import {runPhase57RepeatProof} from './phase57-repeat-proof';
runPhase57RepeatProof(assert);
import {runPhase57ToePivot} from './phase57-repeat-proof';
runPhase57ToePivot(assert);

import {runPhase58ArmProofs} from "./phase58-arm-proof";
import {runPhase59ArmProofs} from "./phase59-arm-proof";
runPhase58ArmProofs(assert);
runPhase59ArmProofs(assert);
import {runPhase60ArmProofs} from './phase60-arm-proof';
runPhase60ArmProofs(assert);
import {runPhase60Reciprocal} from './phase60-reciprocal-proof';
runPhase60Reciprocal(assert);
import {runPhase60Bounce} from './phase60-bounce-proof';
runPhase60Bounce(assert);
import {runPhase61Guard} from './phase61-guard-proof';
runPhase61Guard(assert);
import {runPhase61Front} from './phase61-front-proof';
runPhase61Front(assert);
import {runPhase61Interval} from './phase61-interval-proof';
runPhase61Interval(assert);

import {runPhase62Arm} from './phase62-arm-proof';
runPhase62Arm(assert);

import {runPhase62Front} from './phase62-front-proof';
runPhase62Front(assert);

import {runPhase63Proof} from './phase63-proof';
runPhase63Proof(assert);

import {runPhase64Proof} from './phase64-proof';
runPhase64Proof(assert);

import {runPhase65Proof} from './phase65-proof';
runPhase65Proof(assert);

import {runPhase66Proof} from './phase66-proof';
runPhase66Proof(assert);

import {runPhase67ImageReturn} from './phase67-image-return-proof';
runPhase67ImageReturn(assert);

import {runPhase67Proof} from './phase67-proof';
runPhase67Proof(assert);

import {runPhase68GapReserve} from './phase68-gap-reserve-proof';
runPhase68GapReserve(assert);
runPhase68ProjectedReciprocal(assert);

import {runPhase68V14} from './phase68-v14-proof';
runPhase68V14(assert);

import {runPhase68V15} from './phase68-v15-veto-proof';
runPhase68V15(assert);

import {runPhase68V16} from './phase68-v16-veto-proof';
runPhase68V16(assert);

import {runPhase69ArmAssociation} from './phase69-arm-association-proof';
import {runPhase69DistantFold} from './phase69-distant-fold-proof';
runPhase69ArmAssociation(assert);
runPhase69DistantFold(assert);

import {runPhase70Staged} from './phase70-staged-proof';
runPhase70Staged(assert);

import {runPhase70Plateau} from './phase70-plateau-proof';
runPhase70Plateau(assert);

import {runPhase70Association} from './phase70-association-proof';
runPhase70Association(assert);

import {runPhase70Protection} from './phase70-association-protection';
runPhase70Protection(assert);

import {runPhase70NextWeak} from './phase70-next-weak-proof';
runPhase70NextWeak(assert);

import {runPhase71AssociationFinish} from './phase71-association-finish-proof';
runPhase71AssociationFinish(assert);

import {runPhase71FreshAssociation} from './phase71-fresh-association-proof';
runPhase71FreshAssociation(assert);
import {runPhase71LowTransition} from './phase71-low-transition-proof';
runPhase71LowTransition(assert);
import {runPhase72Foreground} from './phase72-foreground-proof';
runPhase72Foreground(assert);
import {runPhase72Plateau} from './phase72-close-plateau-proof';
runPhase72Plateau(assert);
import {runPhase72Fresh} from './phase72-fresh-proof';
runPhase72Fresh(assert);

import {runPhase110FoldedSupport} from './phase110-folded-support-proof';
runPhase110FoldedSupport(assert);

import {runPhase111ArmAssociation} from './phase111-arm-association-proof';
runPhase111ArmAssociation(assert);
