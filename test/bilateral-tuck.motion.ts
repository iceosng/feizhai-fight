import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {BilateralTuckEvidence} from '../src/games/fat-fighter/BilateralTuckEvidence';
const rows=JSON.parse(readFileSync('test/fixtures/measured-bilateral-tuck.json','utf8')) as {source:string;run:number;frames:PoseSample[]}[];
const run=(f:PoseSample[])=>{const x=new BilateralTuckEvidence();let e=false;for(const r of f)e=x.update(r,r.timestamp);return e;};
let seed=8269;const rn=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);let ok=0,no=0;
for(const r of rows){
 assert(run(r.frames),r.source+' '+r.run);
 for(let i=0;i<500;i++){
  const f=structuredClone(r.frames),flip=i%2?-1:1,dx=(rn()-.5)*.012,dy=(rn()-.5)*.012,s=.98+rn()*.04;
  for(const x of f){
   x.timestamp+=1000;x.observationTime!+=250;
   for(const p of Object.values(x.joints)){p.raw.x=.5+(p.raw.x-.5)*s*flip+dx;p.raw.y=.5+(p.raw.y-.5)*s+dy;p.raw.z*=s;}
   for(const p of Object.values(x.worldJoints!)){p.raw.x=p.raw.x*flip+.012;p.raw.y+=.017;}
  }
  assert(run(f),'mirrored/scaled');ok++;
  const e=f.length-1;
  const bad:Array<(x:PoseSample[])=>void>=[
   x=>{x[e].observationTimeInvalid=true;},x=>{delete x[e].observationTime;},x=>{x[e].observationTime=x[e-1].observationTime;},
   x=>{x[e].timestamp+=160;},x=>{delete x[e].worldJoints;},x=>{x[e].joints.right_heel.confidence=.3;},
   x=>{x[1].joints.left_foot.raw.x+=.12;},x=>{x[1].joints.right_heel.raw.y-=.10;},
   x=>{for(const n of ['left_ankle','left_foot','left_heel'] as const)x[e].joints[n].raw.y=x[0].joints[n].raw.y;},
   x=>{for(const n of ['left_hip','right_hip','left_shoulder','right_shoulder'] as const)x[e].joints[n].raw.y=x[0].joints[n].raw.y;},
   x=>{for(const n of ['left_hip','left_knee','left_ankle','right_hip','right_knee','right_ankle'] as const)x[e].worldJoints![n]=structuredClone(x[0].worldJoints![n]);},
   x=>{for(const n of ['left_ankle','left_foot','left_heel','right_ankle','right_foot','right_heel'] as const)x[e].joints[n].raw.y=x[e-1].joints[n].raw.y;}
  ];
  for(const m of bad){const z=structuredClone(f);m(z);assert(!run(z),'counter '+bad.indexOf(m));no++;}
 }
}
console.log('BILATERAL TUCK PASS',rows.length,'actual windows',ok,'perturbations',no,'counterexamples, not independent video accuracy');
