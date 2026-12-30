import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {ProneReleaseArm} from '../src/games/fat-fighter/ProneReleaseArm';
type Side='left'|'right';
const data=JSON.parse(readFileSync('test/fixtures/measured-prone-release-arm.json','utf8')) as {targets:{source:string;event:number;side:Side;family:string;frames:PoseSample[]}[];controls:{source:string;frames:PoseSample[]}[]};
const evaluate=(fs:PoseSample[],side:Side)=>{const gate=new ProneReleaseArm();for(const f of fs)gate.update(f,f.timestamp);return gate.blocks(side);};
let pert=0,bad=0;
for(const c of data.targets){
 const side=c.side,other=side==='left'?'right':'left';
 assert(evaluate(c.frames,side),c.source+' '+c.event);
 assert(!evaluate(c.frames.slice(-3),side),'three frames cannot seed a proof');
 for(let i=0;i<60;i++){
  const fs=structuredClone(c.frames),flip=i%2===1,scale=.9995+(i%11)*.0001,m=.999+(i%9)*.00025;
  for(const f of fs){
   for(const p of [...Object.values(f.joints),...Object.values(f.handIndex??{})]){p.raw.x=.5+(p.raw.x-.5)*scale*(flip?-1:1);p.raw.y=.5+(p.raw.y-.5)*scale;}
   for(const p of Object.values(f.worldJoints!)){p.raw.x*=m*(flip?-1:1);p.raw.y*=m;p.raw.z*=m;}
  }
  assert(evaluate(fs,side),'measured transport scale/reflection');pert++;
  const variants:Array<(z:PoseSample[])=>void>=[
   z=>{for(const f of z)f.observationTime=undefined;},
   z=>{for(const f of z)f.observationTimeInvalid=true;},
   z=>{for(let k=0;k<z.length;k++)z[k].timestamp+=k*150;},
   z=>{for(const f of z)f.worldJoints=undefined;},
   z=>{for(const f of z)f.joints.left_hip.confidence=.2;},
   z=>{for(const f of z)f.joints[`${side}_wrist`].confidence=.5;},
   z=>{for(const f of z)f.joints[`${other}_wrist`].confidence=.99;},
   z=>{for(const f of z)f.handIndex=undefined;},
   z=>{for(const f of z)f.worldJoints!.nose.raw.z=NaN;},
   z=>{z[z.length-1].joints.nose.raw.y-=.18;},
   z=>{z[z.length-1].observationTime=z[z.length-2].observationTime;},
   z=>{z[z.length-1].timestamp+=350;},
  ];
  if(c.family==='rear-fold'||c.family==='diagonal-release'){
   variants.push(z=>{for(const f of z)f.joints[`${side}_knee`].confidence=.22;},z=>{for(const f of z)f.joints[`${side}_ankle`].raw.x=-1;},z=>{z[z.length-1].joints[`${side}_heel`].confidence=.1;});
  }else{
   // Near-camera branch has no visible legs: blindly high confidence on
   // an extrapolated off-screen limb must not become the body proof.
   const off=structuredClone(fs);for(const f of off)for(const s of ['left','right']as const)for(const n of ['knee','ankle','heel']as const){f.joints[`${s}_${n}`].raw.x=-2;f.joints[`${s}_${n}`].confidence=.99;f.worldJoints![`${s}_${n}`].raw.y+=10;}
   assert(evaluate(off,side),'offscreen extrapolated feet do not supply proof');
   variants.push(z=>{for(const f of z){f.joints[`${side}_knee`].raw.x=.50;f.joints[`${side}_knee`].raw.y=.65;f.joints[`${side}_knee`].confidence=.99;}});
  }
  for(const v of variants){const z=structuredClone(fs);v(z);assert(!evaluate(z,side),'adverse cannot establish or continue proof: '+c.family+' '+c.event);bad++;}
 }
 const gate=new ProneReleaseArm();for(const f of c.frames)gate.update(f,f.timestamp);assert(gate.blocks(side));gate.update(null,c.frames.at(-1)!.timestamp+33);assert(!gate.blocks(side));gate.reset();assert(!gate.blocks(side));
}
for(const c of data.controls){const gate=new ProneReleaseArm();for(const f of c.frames){gate.update(f,f.timestamp);assert(!gate.blocks('left')&&!gate.blocks('right'),'real sporting positive control '+c.source);}}
console.log('PRONE RELEASE ARM PASS',data.targets.length,'measured target windows;',data.controls.length,'real positive controls;',pert,'perturbations;',bad,'adverse; not independent accuracy');
