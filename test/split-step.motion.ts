import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {SplitStepJumpEvidence} from '../src/games/fat-fighter/SplitStepJumpEvidence';
const rows=JSON.parse(readFileSync('test/fixtures/measured-split-step.json','utf8')) as {source:string;pts:number;frames:PoseSample[]}[];
const run=(f:PoseSample[])=>{const x=new SplitStepJumpEvidence();let e=false;for(const r of f)e=x.update(r,r.timestamp);return e;};
let seed=8417;const rn=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);let ok=0,no=0;
for(const r of rows){
 assert(run(r.frames),r.source+' '+r.pts);
 for(let i=0;i<500;i++){
  const f=structuredClone(r.frames),flip=i%2?-1:1,dx=(rn()-.5)*.01,dy=(rn()-.5)*.008,s=.99+rn()*.02;
  for(const x of f){
   x.timestamp+=1000;x.observationTime!+=250;
   for(const p of Object.values(x.joints)){p.raw.x=.5+(p.raw.x-.5)*s*flip+dx;p.raw.y=.5+(p.raw.y-.5)*s+dy;}
   for(const p of Object.values(x.worldJoints!)){p.raw.x*=flip;p.raw.y+=.017;}
  }
  assert(run(f),'mirrored/scaled');ok++;
  const e=f.length-1;
  const bad:Array<(x:PoseSample[])=>void>=[
   x=>{x[e].observationTimeInvalid=true;},x=>{delete x[e].observationTime;},x=>{x[e].observationTime=x[e-1].observationTime;},
   x=>{x[e].timestamp+=160;},x=>{delete x[e].worldJoints;},x=>{x[e].joints.right_heel.confidence=.3;},
   x=>{x[e-1].joints.left_foot.confidence=.3;},
   x=>{for(const q of x)for(const n of ['left_ankle','left_foot','left_heel','right_ankle','right_foot','right_heel'] as const)q.joints[n].raw=structuredClone(x[0].joints[n].raw);},
   x=>{for(const n of ['left_hip','right_hip','left_shoulder','right_shoulder'] as const)x[e].joints[n].raw.y=x[0].joints[n].raw.y;},
   x=>{for(const n of ['left_hip','left_knee','left_ankle','right_hip','right_knee','right_ankle'] as const)x[e].worldJoints![n]=structuredClone(x[0].worldJoints![n]);},
   x=>{for(const q of x)for(const n of ['left_hip','left_knee','left_ankle','right_hip','right_knee','right_ankle'] as const)q.worldJoints![n]=structuredClone(x[0].worldJoints![n]);},
   x=>{for(const q of x)q.joints.left_foot.raw.x=q.joints.right_foot.raw.x;},
  ];
  for(const m of bad){const z=structuredClone(f);m(z);assert(!run(z),'counter '+bad.indexOf(m));no++;}
 }
}
console.log('SPLIT STEP PASS',rows.length,'actual windows',ok,'perturbations',no,'counterexamples, not independent video accuracy');
