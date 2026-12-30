import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {SupineKneeEvidence} from '../src/games/fat-fighter/SupineKneeEvidence';
const data=JSON.parse(readFileSync('test/fixtures/measured-supine-knee.json','utf8')) as {targets:{source:string;event:number;frames:PoseSample[]}[]};
const evaluate=(fs:PoseSample[],side:'left'|'right'='left')=>{
 const gate=new SupineKneeEvidence();
 for(const f of fs)gate.update(f,f.timestamp);
 return gate.rejects(side);
};
let pert=0,bad=0;
for(const c of data.targets){
 assert(evaluate(c.frames),c.source+' '+c.event);
 for(let i=0;i<250;i++){
  const fs=structuredClone(c.frames),flip=i%2===1,scale=.998+(i%11)*.0004,m=.90+(i%13)*.015;
  for(const f of fs){
   for(const p of Object.values(f.joints)){p.raw.x=.5+(p.raw.x-.5)*scale*(flip?-1:1);p.raw.y=.5+(p.raw.y-.5)*scale;}
   for(const p of Object.values(f.worldJoints!)){p.raw.x*=m*(flip?-1:1);p.raw.y*=m;p.raw.z*=m;}
  }
  assert(evaluate(fs),'scale, mirror and metric scale preserve evidence');pert++;
  const variants:Array<(z:PoseSample[])=>void>=[
   z=>{for(const f of z)f.observationTime=undefined;},
   z=>{for(const f of z)f.observationTimeInvalid=true;},
   z=>{for(let k=0;k<z.length;k++)z[k].timestamp+=k*120;},
   z=>{for(const f of z)f.joints.left_ankle.confidence=.3;},
   z=>{for(const f of z)f.joints.right_ankle.confidence=.3;},
   z=>{for(const f of z)f.joints.left_heel.confidence=.3;},
   z=>{for(const f of z)f.worldJoints!.left_knee.confidence=.3;},
   z=>{for(const f of z)f.worldJoints=undefined;},
   z=>{for(const f of z)f.worldJoints!.right_shoulder.raw.x=NaN;},
   z=>{for(const f of z)f.joints.left_knee.raw.y-=.20;},
   z=>{for(const f of z)f.joints.nose.raw.y+=.25;},
   z=>{z[z.length-1].joints.right_ankle.raw.x+=.15;},
   z=>{z[z.length-1].joints.left_foot.confidence=0;},
   z=>{z[z.length-1].observationTime=z[z.length-2].observationTime;}
  ];
  for(const v of variants){const z=structuredClone(fs);v(z);assert(!evaluate(z),'adverse cannot veto an actual knee');bad++;}
 }
 const gate=new SupineKneeEvidence();for(const f of c.frames)gate.update(f,f.timestamp);
 assert(gate.rejects('left'));gate.reset();assert(!gate.rejects('left'));
}
console.log('SUPINE KNEE PASS',data.targets.length,'real target windows;',pert,'scale/mirror;',bad,'adverse; not independent accuracy');
