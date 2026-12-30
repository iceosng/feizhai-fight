import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {LowAngleProneArm} from '../src/games/fat-fighter/LowAngleProneArm';
const data=JSON.parse(readFileSync('test/fixtures/measured-low-angle-prone-arm.json','utf8')) as {targets:{source:string;run:number;event:number;frames:PoseSample[]}[];controls:{source:string;frames:PoseSample[]}[]};
const evaluate=(fs:PoseSample[])=>{const gate=new LowAngleProneArm();for(const f of fs)gate.update(f,f.timestamp);return gate.blocks('left');};
let pert=0,bad=0;
for(const c of data.targets){
 assert(evaluate(c.frames),c.source+' '+c.event);
 for(let i=0;i<100;i++){
  const fs=structuredClone(c.frames),flip=i%2===1,scale=.998+(i%11)*.0004,m=.96+(i%9)*.01;
  for(const f of fs){
   for(const p of [...Object.values(f.joints),...Object.values(f.handIndex!)]){p.raw.x=.5+(p.raw.x-.5)*scale*(flip?-1:1);p.raw.y=.5+(p.raw.y-.5)*scale;}
   for(const p of Object.values(f.worldJoints!)){p.raw.x*=m*(flip?-1:1);p.raw.y*=m;p.raw.z*=m;}
  }
  assert(evaluate(fs),'actual geometry mirror/scale/metric units');pert++;
  const variants:Array<(z:PoseSample[])=>void>=[
   z=>{for(const f of z)f.observationTime=undefined;},
   z=>{for(const f of z)f.observationTimeInvalid=true;},
   z=>{for(let k=0;k<z.length;k++)z[k].timestamp+=k*150;},
   z=>{for(const f of z)f.worldJoints=undefined;},
   z=>{for(const f of z)f.joints.left_hip.confidence=.2;},
   z=>{for(const f of z)f.joints.left_knee.confidence=.3;},
   z=>{for(const f of z)f.joints.left_ankle.confidence=.3;},
   z=>{for(const f of z)f.joints.left_heel.confidence=.3;},
   z=>{for(const f of z)f.joints.left_wrist.confidence=.6;},
   z=>{for(const f of z)f.joints.right_wrist.confidence=.95;},
   z=>{for(const f of z)f.joints.right_ankle.confidence=.9;},
   z=>{for(const f of z)f.handIndex=undefined;},
   z=>{for(const f of z)f.worldJoints!.nose.raw.z=NaN;},
   z=>{z[z.length-1].joints.nose.raw.y-=.18;},
   z=>{z[z.length-1].joints.left_heel.confidence=.1;},
   z=>{z[z.length-1].observationTime=z[z.length-2].observationTime;}
  ];
  for(const v of variants){const z=structuredClone(fs);v(z);assert(!evaluate(z),'adverse cannot continue or seed low-angle proof');bad++;}
 }
 const gate=new LowAngleProneArm();for(const f of c.frames)gate.update(f,f.timestamp);
 assert(gate.blocks('left'));gate.reset();assert(!gate.blocks('left'));
}
for(const c of data.controls){const gate=new LowAngleProneArm();for(const f of c.frames){gate.update(f,f.timestamp);assert(!gate.blocks('left')&&!gate.blocks('right'),'measured true-action control');}}
console.log('LOW ANGLE PRONE PASS',data.targets.length,'actual target/late windows;',data.controls.length,'real positive controls;',pert,'perturbations;',bad,'adverse; not independent accuracy');
