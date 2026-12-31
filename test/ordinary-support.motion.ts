import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {OrdinarySupportEvidence} from '../src/games/fat-fighter/OrdinarySupportEvidence';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
const fixture=JSON.parse(readFileSync('test/fixtures/measured-burpee-support.json','utf8')) as Record<'full'|'upper',{frames:PoseSample[]}>;
function endpoint(fs:PoseSample[],mode:'full'|'upper'){
 const gate=new OrdinarySupportEvidence();for(const f of fs)gate.update(f,f.timestamp);
 return mode==='full'?gate.floorSupported():gate.croppedDescent('left');
}
let pass=0,negative=0;
for(const mode of ['full','upper'] as const){
 const original=fixture[mode].frames;assert(endpoint(original,mode),mode+' actual ordinary support');
 for(let i=0;i<500;i++){
  const fs=structuredClone(original),k=.995+(i%11)*.001,dx=(i%13-6)*.0004,dy=(i%7-3)*.0004,mirror=i%2===0?-1:1,w=.8+(i%17)*.025;
  for(const f of fs){
   for(const j of Object.values(f.joints)){j.raw.x=.5+mirror*(j.raw.x-.5)*k+dx;j.raw.y=.5+(j.raw.y-.5)*k+dy;}
   for(const j of Object.values(f.worldJoints!)){j.raw.x*=mirror*w;j.raw.y*=w;j.raw.z*=w;}
  }
  assert(endpoint(fs,mode),'small matched transformations');pass++;
  const variants:Array<(f:PoseSample[])=>void>=[
   a=>{a.at(-1)!.observationTimeInvalid=true;},
   a=>{a.at(-1)!.observationTime=a.at(-2)!.observationTime;},
   a=>{a.at(-1)!.timestamp+=500;},
   a=>{a.at(-1)!.joints.left_wrist.confidence=.2;},
   a=>{a.at(-1)!.joints.left_wrist.confidence=Infinity;},
   a=>{a.at(-1)!.worldJoints!.left_elbow.confidence=NaN;},
   a=>{a.at(-1)!.worldJoints=undefined;},
   a=>{a.at(-1)!.worldJoints!.left_wrist.raw.z=NaN;},
   a=>{a.at(-1)!.joints.left_wrist.raw.x+=.15;},
   a=>{if(mode==='full')for(const q of a)q.joints.nose.raw.y-=.35;else for(const q of a)q.joints.nose.raw.y=Math.max(.02,q.joints.nose.raw.y);},
   a=>{if(mode==='full')a.at(-1)!.joints.right_wrist.raw.y-=.15;else a.at(-1)!.joints.right_wrist.raw.y=a.at(-2)!.joints.right_wrist.raw.y;}
  ];
  for(const change of variants){const z=structuredClone(fs);change(z);assert(!endpoint(z,mode),'counterexample');negative++;}
 }
 const gate=new OrdinarySupportEvidence();for(const f of original)gate.update(f,f.timestamp);
 gate.update(null,original.at(-1)!.timestamp+33);assert(!gate.floorSupported()&&!gate.croppedDescent('left'));
 for(const f of original)gate.update(f,f.timestamp);gate.reset();assert(!gate.floorSupported()&&!gate.croppedDescent('left'));
}
console.log('ORDINARY SUPPORT PASS 2 measured source windows;',pass,'matched transform cases;',negative,'adverse cases; no independent accuracy claim');
