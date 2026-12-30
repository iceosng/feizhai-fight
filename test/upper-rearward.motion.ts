import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {UpperRearwardArmEvidence} from '../src/games/fat-fighter/UpperRearwardArmEvidence';
const rows=JSON.parse(readFileSync('test/fixtures/measured-upper-rearward.json','utf8')) as {source:string;run:number;frames:PoseSample[]}[];
const run=(frames:PoseSample[])=>{const p=new UpperRearwardArmEvidence();let result=false;for(const f of frames)result=p.update(f,f.timestamp);return result;};
let seed=8371;const rn=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);let positives=0,negative=0;
for(const row of rows){
 assert(run(row.frames),row.source+' '+row.run);
 for(let i=0;i<500;i++){
  const f=structuredClone(row.frames),flip=i%2===1?-1:1,s=.98+rn()*.04,dx=(rn()-.5)*.01,dy=(rn()-.5)*.01;
  for(const x of f){
   x.timestamp+=1000;x.observationTime!+=250;
   for(const p of Object.values(x.joints)){p.raw.x=.5+(p.raw.x-.5)*s*flip+dx;p.raw.y=.5+(p.raw.y-.5)*s+dy;p.raw.z*=s;}
   for(const p of Object.values(x.worldJoints!)){p.raw.x=p.raw.x*flip+.012;p.raw.y+=.017;}
   if(flip<0)for(const k of ['shoulder','elbow','wrist']as const){
    const l=`left_${k}` as const,r=`right_${k}` as const;[x.joints[l],x.joints[r]]=[x.joints[r],x.joints[l]];[x.worldJoints![l],x.worldJoints![r]]=[x.worldJoints![r],x.worldJoints![l]];
   }
  }
  assert(run(f),'mirrored/scaled actual window');positives++;
  const e=f.length-1;
  const bad:Array<(x:PoseSample[])=>void>=[
   x=>{delete x[e].observationTime;},x=>{x[e].observationTimeInvalid=true;},x=>{x[e].observationTime=x[e-1].observationTime;},
   x=>{x[e].timestamp+=160;},x=>{delete x[e].worldJoints;},x=>{x[e].joints.nose.confidence=.2;},
   x=>{x[1].joints.left_elbow.confidence=.2;},x=>{x[e].worldJoints!.left_wrist.raw={...x[e].worldJoints!.left_shoulder.raw};},
   x=>{x[e].joints.nose.raw.y=x[0].joints.nose.raw.y;},
   x=>{for(const side of ['left','right'] as const)x[e].joints[`${side}_shoulder`].raw.y=x[0].joints[`${side}_shoulder`].raw.y;},
   x=>{x[e].joints.right_wrist.raw.x=2*x[e].joints.right_shoulder.raw.x-x[e].joints.right_wrist.raw.x;},
   x=>{x[e].worldJoints!.right_wrist.raw.y=x[e].worldJoints!.right_shoulder.raw.y+1.5;},
  ];
  for(const mutate of bad){const z=structuredClone(f);mutate(z);assert(!run(z),'counter '+bad.indexOf(mutate));negative++;}
 }
}
console.log('UPPER REARWARD PASS',rows.length,'actual windows',positives,'perturbations',negative,'negative counterexamples; not independent accuracy');
