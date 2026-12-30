import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {FastProneArm} from '../src/games/fat-fighter/FastProneArm';
const data=JSON.parse(readFileSync('test/fixtures/measured-fast-prone-arm.json','utf8')) as {targets:{source:string;event:number;frames:PoseSample[]}[];controls:{source:string;frames:PoseSample[]}[]};
const evaluate=(fs:PoseSample[])=>{const gate=new FastProneArm();for(const f of fs)gate.update(f,f.timestamp);return gate.blocks('right');};
let pert=0,bad=0;
for(const c of data.targets){
 assert(evaluate(c.frames),c.source+' '+c.event);
 assert(!evaluate(c.frames.slice(-3)),'last three measured observations cannot seed a dense proof');
 for(let i=0;i<70;i++){
  const fs=structuredClone(c.frames),flip=i%2===1,scale=.999+(i%11)*.0002,m=.98+(i%9)*.005;
  for(const f of fs){
   for(const p of [...Object.values(f.joints),...Object.values(f.handIndex!)]){p.raw.x=.5+(p.raw.x-.5)*scale*(flip?-1:1);p.raw.y=.5+(p.raw.y-.5)*scale;}
   for(const p of Object.values(f.worldJoints!)){p.raw.x*=m*(flip?-1:1);p.raw.y*=m;p.raw.z*=m;}
  }
  assert(evaluate(fs),'actual fast-source geometry mirror/scale');pert++;
  const variants:Array<(z:PoseSample[])=>void>=[
   z=>{for(const f of z)f.observationTime=undefined;},
   z=>{for(const f of z)f.observationTimeInvalid=true;},
   z=>{for(let k=0;k<z.length;k++)z[k].timestamp+=k*100;},
   z=>{for(const f of z)f.worldJoints=undefined;},
   z=>{for(const f of z)f.joints.left_hip.confidence=.2;},
   z=>{for(const f of z)f.joints.right_knee.confidence=.2;},
   z=>{for(const f of z)f.joints.right_ankle.confidence=.3;},
   z=>{for(const f of z)f.joints.right_heel.confidence=.3;},
   z=>{for(const f of z)f.joints.right_wrist.confidence=.6;},
   z=>{for(const f of z)f.joints.left_wrist.confidence=.95;},
   z=>{for(const f of z)f.joints.left_knee.confidence=.95;},
   z=>{for(const f of z)f.handIndex=undefined;},
   z=>{for(const f of z)f.worldJoints!.nose.raw.z=NaN;},
   z=>{for(const f of z)f.joints.nose.raw.y-=.18;},
   z=>{z[z.length-1].joints.right_heel.confidence=.1;},
   z=>{z[z.length-1].observationTime=z[z.length-2].observationTime;},
   z=>{for(let k=0;k<z.length;k++){z[k].timestamp=1000+k*33;z[k].observationTime=1000+k*33;}}
  ];
  for(const v of variants){const z=structuredClone(fs);v(z);assert(!evaluate(z),'adverse cannot prove fast prone transport');bad++;}
 }
 const gate=new FastProneArm();for(const f of c.frames)gate.update(f,f.timestamp);assert(gate.blocks('right'));
 gate.reset();assert(!gate.blocks('right'));
}
for(const c of data.controls){const gate=new FastProneArm();for(const f of c.frames){gate.update(f,f.timestamp);assert(!gate.blocks('left')&&!gate.blocks('right'),'real positive control');}}
console.log('FAST PRONE ARM PASS',data.targets.length,'measured target windows;',data.controls.length,'real positive controls;',pert,'perturbations;',bad,'adverse counterexamples; not independent accuracy');
