import assert from 'node:assert/strict';
import fixture from './fixtures/measured-side-straights-v115.json';
import {ObservedSideStraight,observeProfileStraight,observedSidePulse,profileContinuous,type SideObs} from '../src/games/fat-fighter/ObservedSideStraight';
import {cameraFraming} from '../src/games/fat-fighter/CameraFraming';
import type {BodyFrame} from '../src/games/fat-fighter/BodyRecognition';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
function copy<T>(x:T):T{return structuredClone(x);}
const mirror=(raw:PoseSample)=>{const x=copy(raw);for(const [key,value]of Object.entries(raw.joints)){const name=key.replace(/^left_/,'$right_').replace(/^right_/,'left_').replace(/^\$right_/,'right_') as keyof PoseSample['joints'];x.joints[name]={...copy(value),raw:{...value.raw,x:1-value.raw.x}};}if(raw.worldJoints)for(const [key,value]of Object.entries(raw.worldJoints)){const name=key.replace(/^left_/,'$right_').replace(/^right_/,'left_').replace(/^\$right_/,'right_') as keyof PoseSample['joints'];x.worldJoints![name]={...copy(value),raw:{...value.raw,x:-value.raw.x}};}return x;};
let matched=0,rejected=0;
for(const z of fixture){
 const base=z.samples as unknown as PoseSample[];
 const h=base.map((v,i)=>observeProfileStraight(v,z.observations[i].at)!);assert(h.every(Boolean));assert(observedSidePulse(h),z.file);
 for(let flip=0;flip<2;flip++)for(let i=0;i<200;i++){
  const bias=i*.00001,frames=base.map(v=>flip?mirror(v):copy(v));
  for(const v of frames){for(const p of Object.values(v.joints))p.raw.x+=bias;for(const p of Object.values(v.worldJoints!))p.raw.x+=bias;}
  const obs=frames.map((v,k)=>observeProfileStraight(v,z.observations[k].at+1000+i*.2)!);assert(obs.every(Boolean));assert(observedSidePulse(obs),`${z.file} ${flip} ${i}`);matched++;
  const faults=[(v:PoseSample)=>{v.metricExpected=false;},(v:PoseSample)=>{v.observationTimeInvalid=true;},(v:PoseSample)=>{v.worldJoints=undefined;},(v:PoseSample)=>{v.joints.nose.confidence=.15;},(v:PoseSample)=>{v.joints.left_ear.confidence=.1;},(v:PoseSample)=>{v.joints.right_shoulder.confidence=.15;},(v:PoseSample)=>{v.joints[`${obs[0].side}_wrist`].confidence=.2;},(v:PoseSample)=>{v.joints[`${obs[0].side==='left'?'right':'left'}_wrist`].confidence=.99;v.joints[`${obs[0].side==='left'?'right':'left'}_elbow`].confidence=.99;},(v:PoseSample)=>{v.joints.nose.raw.x=.01;},(v:PoseSample)=>{v.observationTime=NaN;}];
  for(const f of faults){const last=copy(frames[frames.length-1]);f(last);assert(!observeProfileStraight(last,obs[obs.length-1].at));rejected++;}
  const late=copy(obs);late[late.length-1].source+=140;assert(!observedSidePulse(late));rejected++;
  const switched=copy(obs);switched[switched.length-1].cx+=.25;assert(!observedSidePulse(switched));rejected++;
  const unextended=copy(obs);unextended[unextended.length-1].projected=75;assert(!observedSidePulse(unextended));rejected++;
  const notCollapsed=copy(obs);notCollapsed[notCollapsed.length-1].span=.14;assert(!observedSidePulse(notCollapsed));rejected++;
  const badDirection=copy(obs);badDirection[badDirection.length-1].direction*=-1;assert(!observedSidePulse(badDirection));rejected++;
 }
 // Framing exception is specific to this measured profile pulse and cannot
 // override hard discontinuities, missing points or the full-body profile.
 const last=base[base.length-1],status:BodyFrame={visible:true,ready:true,guard:false,legs:'disabled',events:[]};
 assert.equal(cameraFraming('upper',last,status,last.imageAspect).ready,false);
 assert.equal(cameraFraming('upper',last,{...status,observedProfileStrike:true},last.imageAspect).ready,true);
 assert.equal(cameraFraming('upper',last,{...status,observedProfileStrike:true,discontinuity:'relocation'},last.imageAspect).ready,false);
 assert.equal(cameraFraming('upper',null,{...status,observedProfileStrike:true},last.imageAspect).ready,false);
 const lost=copy(last);lost.joints.nose.confidence=.1;
 assert.equal(cameraFraming('upper',lost,{...status,observedProfileStrike:true},last.imageAspect).ready,false);
 assert.deepEqual(cameraFraming('full',last,{...status,legs:'feet'},last.imageAspect),cameraFraming('full',last,{...status,legs:'feet',observedProfileStrike:true},last.imageAspect));
 // Only a current source-observed proof produces one strike, never a stale
 // previous wrist or a discontinuous gap. No extra action in the hold.
 const detector=new ObservedSideStraight();let count=0;
 for(let i=0;i<base.length;i++)if(detector.update(base[i],z.observations[i].at,true).attack)count++;
 assert.equal(count,1);assert.equal(detector.update(null,z.observations[z.observations.length-1].at+50,true).active,false);
 const blocked=new ObservedSideStraight();assert(base.every((v,i)=>!blocked.update(v,z.observations[i].at,false).attack));
}
console.log(`SIDE STRAIGHT V115 ${matched} measured mirrored transforms / ${rejected} adverse checks; not independent accuracy`);
