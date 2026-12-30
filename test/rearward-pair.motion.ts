import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {RearwardPairedArmEvidence} from '../src/games/fat-fighter/RearwardPairedArmEvidence';
const rows=JSON.parse(readFileSync('test/fixtures/measured-rearward-pair.json','utf8')) as {source:string;run:number;end:number;frames:PoseSample[]}[];
const run=(f:PoseSample[],side:'left'|'right')=>{const x=new RearwardPairedArmEvidence();let e=false;for(const r of f)e=x.update(r,r.timestamp)[side];return e;};
let seed=8270;const rn=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);let ok=0,no=0;
for(const r of rows){
 assert(run(r.frames,'right'),r.source+' '+r.end);
 for(let i=0;i<500;i++){
  const f=structuredClone(r.frames),mirror=i%2===1,flip=mirror?-1:1,dx=(rn()-.5)*.010,dy=(rn()-.5)*.010,s=.98+rn()*.04,side=mirror?'left':'right';
  for(const x of f){
   x.timestamp+=1000;x.observationTime!+=250;
   for(const p of Object.values(x.joints)){p.raw.x=.5+(p.raw.x-.5)*s*flip+dx;p.raw.y=.5+(p.raw.y-.5)*s+dy;p.raw.z*=s;}
   for(const p of Object.values(x.worldJoints!)){p.raw.x=p.raw.x*flip+.012;p.raw.y+=.017;}
   if(mirror)for(const k of ['hip','shoulder','elbow','wrist'] as const){
    const l=`left_${k}` as const,r=`right_${k}` as const;
    [x.joints[l],x.joints[r]]=[x.joints[r],x.joints[l]];
    [x.worldJoints![l],x.worldJoints![r]]=[x.worldJoints![r],x.worldJoints![l]];
   }
  }
  assert(run(f,side),'mirrored/scaled real input');ok++;
  const e=f.length-1,other=side==='left'?'right':'left';
  const bad:Array<(x:PoseSample[])=>void>=[
   x=>{x[e].observationTimeInvalid=true;},x=>{delete x[e].observationTime;},x=>{x[e].observationTime=x[e-1].observationTime;},
   x=>{x[e].timestamp+=160;},x=>{delete x[e].worldJoints;},x=>{x[e].joints[`${side}_wrist`].confidence=.2;},
   x=>{x[1].joints[`${other}_elbow`].confidence=.2;},
   x=>{x[e].worldJoints![`${side}_wrist`].raw={...x[e].worldJoints![`${side}_shoulder`].raw};},
   x=>{for(const n of ['left_hip','right_hip','left_shoulder','right_shoulder'] as const)x[e].joints[n].raw.y=x[0].joints[n].raw.y;},
   x=>{x[e].joints[`${other}_wrist`].raw.x=2*x[e].joints[`${other}_shoulder`].raw.x-x[e].joints[`${other}_wrist`].raw.x;},
   x=>{x[e].worldJoints![`${other}_wrist`].raw.y=x[e].worldJoints![`${other}_shoulder`].raw.y+1.5;},
  ];
  for(const m of bad){const z=structuredClone(f);m(z);assert(!run(z,side),'counter '+bad.indexOf(m));no++;}
 }
}
console.log('REARWARD PAIRED ARM PASS',rows.length,'actual windows',ok,'perturbations',no,'counterexamples, not independent accuracy');
