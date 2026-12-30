import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {UpperLateralTransport} from '../src/games/fat-fighter/UpperLateralTransport';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
type Row={now:number;sample:PoseSample};
const rows=JSON.parse(readFileSync('test/fixtures/upper-rising-transport-measured.json','utf8')) as {version:string;anchor:number;frames:Row[]}[];
const any=(f:Row[])=>{const q=new UpperLateralTransport();return f.map(x=>q.update(x.sample,x.now)).at(-1);};
let seed=80061;const rn=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);let yes=0,no=0;
for(const r of rows){
 assert(any(r.frames),r.version+' '+r.anchor);
 for(let i=0;i<1000;i++){
  const f=structuredClone(r.frames),flip=i%2!==0,dx=(rn()-.5)*.016,dy=(rn()-.5)*.016;
  for(const x of f){for(const j of Object.values(x.sample.joints)){j.raw.x=(flip?1-j.raw.x:j.raw.x)+dx;j.raw.y+=dy;}for(const j of Object.values(x.sample.worldJoints!))if(flip)j.raw.x*=-1;}
  assert(any(f));yes++;
  const counter:Array<(z:Row[])=>void>=[
   z=>{z.at(-1)!.sample.worldJoints=undefined;},
   z=>{z.at(-1)!.sample.observationTimeInvalid=true;},
   z=>{z.at(-1)!.sample.joints.left_hip.confidence=.2;},
   z=>{z.at(-1)!.sample.joints.right_wrist.confidence=.2;},
   z=>{for(const q of z)for(const s of ['left_hip','right_hip'] as const)q.sample.joints[s].raw.x=z[0].sample.joints[s].raw.x;},
   z=>{z.at(-1)!.sample.joints.nose.raw.y+=.08;},
   z=>{z.at(-1)!.sample.observationTime=z.at(-2)!.sample.observationTime;},
   z=>{z.at(-1)!.now+=130;},
   z=>{z.at(-1)!.sample.joints.left_wrist.raw.y=z.at(-1)!.sample.joints.left_shoulder.raw.y;},
   z=>{z.at(-1)!.sample.worldJoints!.right_wrist.raw.z-=.25;},
   z=>{z.at(-1)!.sample.worldJoints!.right_wrist.raw.y=z.at(-1)!.sample.worldJoints!.right_shoulder.raw.y;},
  ];
  for(const m of counter){const z=structuredClone(f);m(z);assert(!any(z),'counter '+counter.indexOf(m));no++;}
 }
}
console.log('UPPER RISING TRANSPORT PASS',rows.length,'actual windows',yes,'perturbations',no,'counterexamples; not independent accuracy');
