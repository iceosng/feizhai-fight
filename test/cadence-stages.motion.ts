import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {PairedGuardEvidence} from '../src/games/fat-fighter/PairedGuardEvidence';
import {AirborneLaunchEvidence} from '../src/games/fat-fighter/AirborneLaunchEvidence';
import {CrescentSweepEvidence} from '../src/games/fat-fighter/CrescentSweepEvidence';
type Kind='guard'|'launch'|'crescent';
type Fixture={kind:Kind;source:string;run:number;end:number;frames:PoseSample[]};
const rows=JSON.parse(readFileSync('test/fixtures/measured-cadence-stages.json','utf8')) as Fixture[];
const run=(kind:Kind,frames:PoseSample[])=>{
 const recognizer=kind==='guard'?new PairedGuardEvidence():kind==='launch'?new AirborneLaunchEvidence():new CrescentSweepEvidence();
 let result:boolean|string|undefined;
 for(const f of frames)result=recognizer.update(f,f.timestamp);
 return result;
};
let seed=8268;const rn=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
let pos=0,neg=0;
for(const r of rows){
 const expected=r.kind==='crescent'?'right':true;
 assert.equal(run(r.kind,r.frames),expected,r.source+' '+r.end);
 for(let i=0;i<500;i++){
  const f=structuredClone(r.frames),flip=i%2?-1:1,dx=(rn()-.5)*.018,dy=(rn()-.5)*.018,s=.97+rn()*.06;
  for(const x of f){
   x.timestamp+=1000;x.observationTime!+=250;
   for(const v of Object.values(x.joints)){v.raw.x=.5+(v.raw.x-.5)*s*flip+dx;v.raw.y=.5+(v.raw.y-.5)*s+dy;v.raw.z*=s;}
   for(const v of Object.values(x.worldJoints!)){v.raw.x=v.raw.x*flip+.013;v.raw.y+=.017;}
  }
  assert.equal(run(r.kind,f),expected,'translated/scaled/mirrored measured input: '+r.kind);pos++;
  const end=f.length-1,high=r.kind==='crescent'&&f.length===4&&f[1].observationTime!-f[0].observationTime!>85?end-1:end;
  const common:Array<(z:PoseSample[])=>void>=[
   z=>{z[end].observationTimeInvalid=true;},z=>{delete z[end].observationTime;},
   z=>{z[end].observationTime=z[end-1].observationTime;},z=>{z[end].timestamp+=160;},
   z=>{delete z[end].worldJoints;},z=>{z[end].joints.left_shoulder.confidence=.3;},
   z=>{z[end].joints.right_hip.raw.y=NaN;},z=>{z[1].joints.left_shoulder.confidence=.3;},
  ];
  const extra=r.kind==='guard'?[
   (z:PoseSample[])=>{z[end].joints.left_wrist.raw.x+=.13;},
   (z:PoseSample[])=>{z[end].worldJoints!.left_wrist.raw.x+=.28;},
   (z:PoseSample[])=>{z[end].joints.right_wrist.raw.y-=.16;},
  ]:r.kind==='launch'?[
   (z:PoseSample[])=>{for(const n of ['left_ankle','left_heel','left_foot'] as const)z[end].joints[n].raw.y=z[0].joints[n].raw.y;},
   (z:PoseSample[])=>{z[2].joints.left_foot.raw.x+=.11;},
   (z:PoseSample[])=>{z[end].joints.left_shoulder.raw.y=z[0].joints.left_shoulder.raw.y;z[end].joints.right_shoulder.raw.y=z[0].joints.right_shoulder.raw.y;},
   (z:PoseSample[])=>{for(const n of ['left_hip','left_knee','left_ankle'] as const)z[end].worldJoints![n]=structuredClone(z[0].worldJoints![n]);},
  ]:[
   (z:PoseSample[])=>{z[2].joints.left_foot.raw.x+=.11;},
   (z:PoseSample[])=>{z[high].joints.right_ankle.raw.y=z[0].joints.right_ankle.raw.y;},
   (z:PoseSample[])=>{z[high].worldJoints!.right_ankle.raw.y=z[0].worldJoints!.right_ankle.raw.y;},
   (z:PoseSample[])=>{z[end].joints.right_heel.confidence=.2;},
  ];
  for(const mutate of [...common,...extra]){const x=structuredClone(f);mutate(x);assert(!run(r.kind,x),r.kind+' counter '+[...common,...extra].indexOf(mutate));neg++;}
 }
}
console.log('MEASURED CADENCE STAGES PASS',rows.length,'actual windows,',pos,'perturbations,',neg,'counterexamples; not independent accuracy');
