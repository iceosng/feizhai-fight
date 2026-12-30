import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {ReclinedStillArm} from '../src/games/fat-fighter/ReclinedStillArm';
const data=JSON.parse(readFileSync('test/fixtures/measured-reclined-still-arm.json','utf8')) as {targets:{source:string;run:number;event:number;frames:PoseSample[]}[]};
const evalFrames=(fs:PoseSample[])=>{
 const gate=new ReclinedStillArm();for(const f of fs)gate.update(f,f.timestamp);return gate.blocks('right');
};
let perturb=0,adverse=0;
for(const c of data.targets){
 assert(evalFrames(c.frames),c.source+' run '+c.run+' event '+c.event);
 for(let i=0;i<150;i++){
  const fs=structuredClone(c.frames),flip=i%2===0,scale=.998+(i%11)*.0004,m=.92+(i%11)*.016;
  for(const f of fs){
   for(const p of [...Object.values(f.joints),...Object.values(f.handIndex!)]){p.raw.x=.5+(p.raw.x-.5)*scale*(flip?-1:1);p.raw.y=.5+(p.raw.y-.5)*scale;}
   for(const p of Object.values(f.worldJoints!)){p.raw.x*=m*(flip?-1:1);p.raw.y*=m;p.raw.z*=m;}
  }
  assert(evalFrames(fs),'mirror/scale/metric unit proof');perturb++;
  const variants:Array<(z:PoseSample[])=>void>=[
   z=>{for(const f of z)f.observationTime=undefined;},
   z=>{for(const f of z)f.observationTimeInvalid=true;},
   z=>{for(let k=0;k<z.length;k++)z[k].timestamp+=k*120;},
   z=>{for(const f of z)f.worldJoints=undefined;},
   z=>{for(const f of z)f.joints.right_hip.confidence=.1;},
   z=>{for(const f of z)f.joints.right_knee.confidence=.3;},
   z=>{for(const f of z)f.joints.right_ankle.confidence=.3;},
   z=>{for(const f of z)f.joints.left_ankle.confidence=.3;},
   z=>{for(const f of z)f.joints.right_wrist.confidence=.25;},
   z=>{for(const f of z)f.joints.left_wrist.confidence=.95;},
   z=>{for(const f of z)f.handIndex=undefined;},
   z=>{for(const f of z)f.worldJoints!.nose.raw.z=NaN;},
   z=>{z[z.length-1].joints.right_wrist.raw.y+=.15;},
   z=>{z[z.length-1].joints.right_elbow.raw.y+=.15;},
   z=>{z[z.length-1].observationTime=z[z.length-2].observationTime;},
   z=>{z[z.length-1].joints.right_heel.confidence=.1;}
  ];
  for(const v of variants){const z=structuredClone(fs);v(z);assert(!evalFrames(z),'adverse cannot continue or seed');adverse++;}
 }
 const gate=new ReclinedStillArm();for(const f of c.frames)gate.update(f,f.timestamp);
 assert(gate.blocks('right'));gate.reset();assert(!gate.blocks('right'));
}
console.log('RECLINED STILL ARM PASS',data.targets.length,'real target/late windows;',perturb,'perturbations;',adverse,'adverse controls; not independent accuracy');
