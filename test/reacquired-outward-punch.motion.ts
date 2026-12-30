import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BodyPosePipeline} from '../src/games/fat-fighter/BodyPosePipeline';
import {ArmMotionEvidence} from '../src/games/fat-fighter/ArmMotionEvidence';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
type Side='left'|'right';
const data=JSON.parse(readFileSync('test/fixtures/measured-reacquired-outward-punch.json','utf8')) as {targets:{source:string;file:string;side:Side;event:number;frames:PoseSample[];existing:[number,string][]}[]};
const actual=(fs:PoseSample[])=>{const p=new BodyPosePipeline('upper'),events:Array<[number,string]>=[];for(const f of fs)for(const e of p.step(f,f.timestamp).events)if(e.type==='attack')events.push([f.observationTime!,e.name]);return events;};
const proof=(fs:PoseSample[],side:Side,allow=true)=>{const a=new ArmMotionEvidence(true);for(const f of fs){a.update(f,f.timestamp,{left:allow&&side==='left',right:allow&&side==='right'});if(f.observationTime===800)return a.recoveredStraight(side);}return false;};
let pert=0,bad=0;
for(const c of data.targets){
 const expected=[[c.event,'punch_'+c.side],...c.existing];
 assert.deepEqual(actual(c.frames),expected,c.source+' '+c.file);
 assert(proof(c.frames,c.side),'measured 3-frame recovery proof');
 assert(!proof(c.frames,c.side,false),'ordinary confirmed rest cannot use tracking-return path');
 assert(!proof(c.frames.filter(f=>f.observationTime!==undefined&&f.observationTime>=667&&f.observationTime<=800),c.side),'late poses cannot seed the proof');
 for(let i=0;i<80;i++){
  const fs=structuredClone(c.frames),scale=.999+(i%11)*.0002,m=.98+(i%9)*.005;
  // Coordinate scaling and translation only; no fabricated event or source.
  for(const f of fs){
   for(const p of [...Object.values(f.joints),...Object.values(f.handIndex!)]){p.raw.x=.5+(p.raw.x-.5)*scale; p.raw.y=.5+(p.raw.y-.5)*scale;}
   for(const p of Object.values(f.worldJoints!)){p.raw.x*=m;p.raw.y*=m;p.raw.z*=m;}
  }
  assert(proof(fs,c.side),'measured close geometry scale');pert++;
  const side=c.side,other=side==='left'?'right':'left';
  const variants:Array<(z:PoseSample[])=>void>=[
   z=>{for(const f of z)f.observationTimeInvalid=true;},
   z=>{for(const f of z)f.worldJoints=undefined;},
   z=>{for(let k=0;k<z.length;k++)z[k].timestamp+=k*100;},
   z=>{for(const f of z)f.joints[`${side}_wrist`].confidence=.2;},
   z=>{for(const f of z)f.joints[`${side}_elbow`].confidence=.2;},
   z=>{for(const f of z)f.joints[`${other}_wrist`].confidence=.2;},
   z=>{for(const f of z)f.worldJoints![`${side}_wrist`].raw.z=NaN;},
   z=>{for(const f of z)if(f.observationTime===800)f.joints[`${side}_wrist`].confidence=.1;},
   z=>{for(const f of z)if(f.observationTime===800)f.joints[`${other}_elbow`].confidence=.1;},
   z=>{const r=z.find(f=>f.observationTime===667)!;for(const f of z)if(f.observationTime===733||f.observationTime===800){f.joints[`${side}_wrist`].raw={...r.joints[`${side}_wrist`].raw};f.worldJoints![`${side}_wrist`].raw={...r.worldJoints![`${side}_wrist`].raw};}},
   z=>{for(const f of z)if(f.observationTime===733)f.observationTimeInvalid=true;},
   z=>{for(const f of z)if(f.observationTime===733){f.timestamp+=150;}},
   z=>{for(const f of z)if(f.observationTime===800){f.joints[`${other}_wrist`].raw.y-=.35;f.worldJoints![`${other}_wrist`].raw.y-=.2;}}
  ];
  for(const v of variants){const z=structuredClone(fs);v(z);assert(!proof(z,c.side),'adverse cannot award recovery proof');bad++;}
 }
}
console.log('REACQUIRED OUTWARD PUNCH PASS',data.targets.length,'measured recordings;',pert,'scale variants;',bad,'adverse; not independent accuracy');
