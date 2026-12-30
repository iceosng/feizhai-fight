import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {SplitLandingArmEvidence} from '../src/games/fat-fighter/SplitLandingArmEvidence';
const cases=JSON.parse(readFileSync('test/fixtures/measured-split-landing-arm.json','utf8')) as {source:string;pts:number;frames:PoseSample[]}[];
const run=(frames:PoseSample[])=>{const x=new SplitLandingArmEvidence();let b=false;for(const f of frames)b=x.update(f,f.timestamp);return b;};
let seed=8541,accepted=0,rejected=0;const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
for(const c of cases){
 assert(run(c.frames),c.source+':'+c.pts);
 for(let k=0;k<200;k++){
  const f=structuredClone(c.frames),flip=k%2?-1:1,dx=(rnd()-.5)*.004,dy=(rnd()-.5)*.001;
  for(const s of f){s.timestamp+=1000;s.observationTime!+=600;
    for(const p of Object.values(s.joints)){p.raw.x=.5+(p.raw.x-.5)*flip+dx;p.raw.y+=dy;}
    for(const p of Object.values(s.worldJoints!))p.raw.x*=flip;
  }
  assert(run(f),'mirror/translate '+c.pts);accepted++;
  const e=f.length-1;
  const bad:Array<(x:PoseSample[])=>void>=[
   x=>{x[e].observationTimeInvalid=true;},x=>{delete x[e].observationTime;},x=>{x[e].observationTime=x[e-1].observationTime;},
   x=>{x[e].timestamp+=160;},x=>{delete x[e].worldJoints;},x=>{x[e].joints.left_heel.confidence=.2;},x=>{x[e].joints.left_heel.confidence=Infinity;},x=>{x[e].worldJoints!.right_knee.raw.x=NaN;},
   x=>{for(const q of x)for(const n of ['left_hip','right_hip','left_shoulder','right_shoulder'] as const)q.joints[n].raw.y=x[0].joints[n].raw.y;},
   x=>{for(const q of x)for(const n of ['left_hip','left_knee','left_ankle','right_hip','right_knee','right_ankle'] as const)q.worldJoints![n]=structuredClone(x[0].worldJoints![n]);},
   x=>{for(const q of x)q.joints.left_foot.raw.y=q.joints.right_foot.raw.y;},
   x=>{for(const q of x)q.joints.right_wrist.raw.y=q.joints.right_shoulder.raw.y+(x[0].joints.right_wrist.raw.y-x[0].joints.right_shoulder.raw.y);},
   x=>{for(const [i,q] of x.entries())for(const n of ['left_foot','right_foot'] as const)q.joints[n].raw.x+=i*.04;},
  ];
  for(const [i,mutate] of bad.entries()){const q=structuredClone(f);mutate(q);assert(!run(q),'counterexample '+i+' '+c.pts);rejected++;}
 }
}
console.log('SPLIT LANDING ARM PASS',cases.length,'real numeric windows',accepted,'perturbations',rejected,'adverse variants; not independent accuracy');
