import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SupportedHorizontalStance} from '../src/games/fat-fighter/SupportedHorizontalStance';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {BodyPosePipeline} from '../src/games/fat-fighter/BodyPosePipeline';
import {cameraFraming} from '../src/games/fat-fighter/CameraFraming';
type Row={now:number;sample:PoseSample};
const items=JSON.parse(readFileSync('test/fixtures/supported-horizontal-measured.json','utf8')) as {report:string;anchor:number;frames:Row[]}[];
let seed=79056;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const detects=(a:Row[])=>{const tracker=new SupportedHorizontalStance();return a.map(x=>tracker.update(x.sample,x.now)).at(-1);};
let yes=0,no=0;
for(const item of items){
 assert(detects(item.frames),item.report+' '+item.anchor);
 for(let i=0;i<500;i++){
  const f=structuredClone(item.frames),flip=i%2?-1:1,dx=(random()-.5)*.02,dy=(random()-.5)*.02;
  for(const row of f){
   for(const j of Object.values(row.sample.joints)){j.raw.x=(flip===1?j.raw.x:1-j.raw.x)+dx;j.raw.y+=dy;}
   for(const j of Object.values(row.sample.worldJoints!)){j.raw.x*=flip;}
  }
  assert(detects(f),'mirror and slight image translation');yes++;
  const counter:Array<(z:Row[])=>void>=[
   z=>{z.at(-1)!.sample.worldJoints=undefined;},
   z=>{z.at(-1)!.sample.observationTimeInvalid=true;},
   z=>{z.at(-1)!.sample.joints.left_wrist.confidence=.20;z.at(-1)!.sample.joints.right_wrist.confidence=.20;},
   z=>{z.at(-1)!.sample.worldJoints!.left_wrist.raw.y=z.at(-1)!.sample.worldJoints!.left_shoulder.raw.y;z.at(-1)!.sample.worldJoints!.right_wrist.raw.y=z.at(-1)!.sample.worldJoints!.right_shoulder.raw.y;},
   z=>{for(const q of z){q.sample.worldJoints!.left_shoulder.raw.y-=.5;q.sample.worldJoints!.right_shoulder.raw.y-=.5;}},
   z=>{for(const q of z){q.sample.joints.left_hip.raw.y+=.30;q.sample.joints.right_hip.raw.y+=.30;}},
   z=>{z.at(-1)!.sample.observationTime=z.at(-2)!.sample.observationTime;},
   z=>{z.at(-1)!.now+=130;},
   z=>{z.at(-1)!.sample.joints.left_wrist.raw.x+=.12;z.at(-1)!.sample.joints.right_wrist.raw.x+=.12;},
   z=>{z.at(-1)!.sample.joints.left_knee.confidence=.20;z.at(-1)!.sample.joints.right_knee.confidence=.20;}
  ];
  for(const m of counter){const z=structuredClone(f);m(z);assert(!detects(z),'counterexample '+counter.indexOf(m));no++;}
 }
 const p=new BodyPosePipeline('full');const last=item.frames.at(-1)!;
 let result;for(const q of item.frames)result=p.step(q.sample,q.now);
 assert(result?.supportedHorizontal&&!result.ready&&!result.guard&&result.events.length===0&&result.walk===0);
 const framing=cameraFraming('full',last.sample,result,last.sample.imageAspect);
 assert.equal(framing.reason,'horizontal-stance');assert.equal(framing.ready,false);
 const upper=new BodyPosePipeline('upper');let u;
 for(const q of item.frames)u=upper.step(q.sample,q.now);
 assert(!u?.supportedHorizontal,'upper profile untouched');
}
console.log('SUPPORTED HORIZONTAL STANCE PASS',items.length,'actual windows',yes,'perturbations',no,'counterexamples; not independent accuracy');
