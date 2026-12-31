import assert from 'node:assert/strict';
import fixture from './fixtures/measured-profile-contact-v116.json';
import {ObservedSideStraight,observeProfileStraight,observedProfileContactContinuous,profileContinuous,type SideObs} from '../src/games/fat-fighter/ObservedSideStraight';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
const cp=<T>(v:T):T=>structuredClone(v);
let tested=0,rejected=0;
for(const f of fixture){
 const frames=f.frames as unknown as {at:number;sample:PoseSample}[];
 const idx=frames.findIndex(z=>z.sample.observationTime===876);assert(idx>=0);const prev=frames[idx],next=frames[idx+1],end=frames[frames.length-1];
 const start=observeProfileStraight(prev.sample,prev.at)!;assert(start);const locked=observeProfileStraight(next.sample,next.at,true)!;assert(locked);
 if(!f.file.startsWith('p103'))assert(!observeProfileStraight(next.sample,next.at),'contact-only gap must not admit new strike');
 assert(observedProfileContactContinuous(start,start,locked));
 const detector=new ObservedSideStraight();let first=0,active:number[]=[];for(const z of frames){const a=detector.update(z.sample,z.at,true);if(a.attack){assert.equal(z.sample.observationTime,876);first++;}if(a.active)active.push(z.at);}
 assert.equal(first,1,f.file);assert(active.includes(end.at),f.file+' actual contact interval');assert(!detector.update(null,end.at+15,true).active);
 const isolated=new ObservedSideStraight();assert(!isolated.update(next.sample,next.at,true).attack,'no unissued contact-only attack');
 for(let i=0;i<200;i++){
  const bias=(i-100)*.000015;const a=cp(start),b=cp(locked);a.cx+=bias;a.nx+=bias;b.cx+=bias;b.nx+=bias;a.at+=i*2;b.at+=i*2;assert(observedProfileContactContinuous(a,a,b));tested++;
  const faults:[keyof SideObs,number|string][]=[['cx',b.cx+.20],['nx',b.nx-.13],['worldSpan',b.worldSpan*.5],['faceHeight',b.faceHeight*.5],['confidence',.4],['worldForward',a.worldForward*.2],['imageForward',a.imageForward*.2],['elbow',60],['nearDepth',.35],['span',.13],['source',a.source+4],['at',a.at+220],['direction',-b.direction],['side',b.side==='left'?'right':'left']];
  for(const [key,value]of faults){const bad={...b,[key]:value};if(key==='confidence')assert(!observedProfileContactContinuous(a,a,bad));else assert(!observedProfileContactContinuous(a,a,bad));rejected++;}
  const bad=cp(next.sample);bad.joints[`${start.side}_wrist`].confidence=.1;assert(!observeProfileStraight(bad,next.at,true));rejected++;
  const missing=cp(next.sample);missing.observationTimeInvalid=true;assert(!observeProfileStraight(missing,next.at,true));rejected++;
 }
}
console.log(`PROFILE CONTACT V116 ${tested} measured perturbations / ${rejected} adverse checks, including same source contact-only (not independent accuracy)`);
