import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SupportedHorizontalStance,horizontalForearmEvidence} from '../src/games/fat-fighter/SupportedHorizontalStance';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
type Row={now:number;sample:PoseSample};
const items=JSON.parse(readFileSync('test/fixtures/supported-forearm-measured.json','utf8')) as {file:string;anchor:number;frames:Row[]}[];
let seed=79059;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const detects=(a:Row[])=>{const t=new SupportedHorizontalStance();return a.map(x=>t.update(x.sample,x.now)).at(-1);};
let yes=0,no=0;
for(const item of items){
 assert(detects(item.frames),item.file+' '+item.anchor);
 const last=item.frames.at(-1)!.sample;assert(horizontalForearmEvidence(last,'right')||horizontalForearmEvidence(last,'left'));
 for(let i=0;i<700;i++){
  const f=structuredClone(item.frames),mirror=i%2===1,dx=(random()-.5)*.016,dy=(random()-.5)*.016;
  for(const row of f){
   for(const j of Object.values(row.sample.joints)){j.raw.x=(mirror?1-j.raw.x:j.raw.x)+dx;j.raw.y+=dy;}
   for(const j of Object.values(row.sample.worldJoints!))if(mirror)j.raw.x*=-1;
  }
  assert(detects(f));yes++;
  const counter:Array<(z:Row[])=>void>=[
   z=>{z.at(-1)!.sample.worldJoints=undefined;},
   z=>{z.at(-1)!.sample.observationTimeInvalid=true;},
   z=>{for(const side of ['left','right'] as const)z.at(-1)!.sample.joints[`${side}_wrist`].confidence=.1;},
   z=>{for(const side of ['left','right'] as const)z.at(-1)!.sample.joints[`${side}_ankle`].confidence=.1;},
   z=>{for(const q of z){q.sample.worldJoints!.left_shoulder.raw.y-=.5;q.sample.worldJoints!.right_shoulder.raw.y-=.5;}},
   z=>{for(const q of z){q.sample.joints.left_hip.raw.y+=.3;q.sample.joints.right_hip.raw.y+=.3;}},
   z=>{z.at(-1)!.sample.observationTime=z.at(-2)!.sample.observationTime;},z=>{z.at(-1)!.now+=130;},
   z=>{for(const side of ['left','right'] as const){const w=z.at(-1)!.sample.worldJoints!;w[`${side}_ankle`].raw={...w[`${side}_hip`].raw};}},
   z=>{for(const side of ['left','right'] as const){const w=z.at(-1)!.sample.joints;w[`${side}_elbow`].raw={...w[`${side}_shoulder`].raw};}},
   z=>{for(const side of ['left','right'] as const){const w=z.at(-1)!.sample.joints;w[`${side}_wrist`].raw.x+=.35;}},
  ];
  for(const m of counter){const z=structuredClone(f);m(z);assert(!detects(z),'counterexample '+counter.indexOf(m));no++;}
 }
}
console.log('SUPPORTED FOREARM STANCE PASS',items.length,'actual windows',yes,'perturbations',no,'counterexamples; not independent accuracy');
