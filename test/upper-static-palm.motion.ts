import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {UpperStaticPalmCorrection} from '../src/games/fat-fighter/UpperStaticPalmCorrection';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
const data=JSON.parse(readFileSync('test/fixtures/measured-upper-static-palm.json','utf8')) as {targets:{source:string;frames:PoseSample[]}[];controls:{source:string;frames:PoseSample[]}[]};
function blocks(fs:PoseSample[]){const v=new UpperStaticPalmCorrection();for(const f of fs)v.update(f,f.timestamp);return v.blocks('left');}
let perturb=0,counter=0;
for(const t of data.targets){
 assert(blocks(t.frames),t.source+' real static palm window');
 for(let i=0;i<1000;i++){
  const xs=structuredClone(t.frames),scale=.9975+(i%13)*.0004,dx=(i%17-8)*.0002,dy=(i%11-5)*.0002,flip=i%2===1,m=.75+(i%17)*.035;
  for(const f of xs){
   for(const p of Object.values(f.joints)){p.raw.x=.5+(p.raw.x-.5)*scale*(flip?-1:1)+dx;p.raw.y=.5+(p.raw.y-.5)*scale+dy;}
   for(const p of Object.values(f.worldJoints!)){p.raw.x*=m*(flip?-1:1);p.raw.y*=m;p.raw.z*=m;}
   for(const p of Object.values(f.handIndex!)){p.raw.x=.5+(p.raw.x-.5)*scale*(flip?-1:1)+dx;p.raw.y=.5+(p.raw.y-.5)*scale+dy;}
  }
  assert(blocks(xs),'measured scale/aspect-independent world and mirrored input');perturb++;
  const variants:Array<(z:PoseSample[])=>void>=[
   z=>{z[z.length-1].handIndex=undefined;},
   z=>{z[z.length-1].observationTimeInvalid=true;},
   z=>{z[z.length-1].observationTime=undefined;},
   z=>{z[z.length-1].observationTime!+=100;},
   z=>{z[z.length-1].joints.right_wrist.confidence=.9;},
   z=>{z[z.length-1].handIndex!.left.raw.y=z[z.length-1].joints.left_wrist.raw.y;},
   z=>{z[z.length-1].worldJoints!.left_shoulder.raw.z=NaN;},
   z=>{z[z.length-1].joints.left_wrist.raw.x+=.12;},
   z=>{z[z.length-1].handIndex!.left.raw.x-=.12;},
   z=>{z[z.length-1].joints.nose.raw.x+=.1;},
   z=>{z[z.length-1].joints.left_elbow.raw.x+=.1;},
   z=>{z[z.length-1].worldJoints=undefined;},
   z=>{for(const f of z)f.worldJoints!.left_wrist.raw={...z[0].worldJoints!.left_wrist.raw};},
   z=>{for(const f of z){f.handIndex!.left.raw.y=z[0].handIndex!.left.raw.y;f.joints.left_wrist.raw.y=z[0].joints.left_wrist.raw.y;}}
  ];
  for(const m of variants){const z=structuredClone(xs);m(z);assert(!blocks(z),'adverse variant cannot prove correction');counter++;}
 }
}
for(const t of data.controls){
 const v=new UpperStaticPalmCorrection();for(const f of t.frames){v.update(f,f.timestamp);assert(!v.blocks('left')&&!v.blocks('right'),'actual punch must not be blocked');}
}
const gate=new UpperStaticPalmCorrection();for(const f of data.targets[0].frames)gate.update(f,f.timestamp);assert(gate.blocks('left'));
gate.reset();assert(!gate.blocks('left'));
console.log('UPPER STATIC PALM CORRECTION PASS',data.targets.length,'actual window;',data.controls.length,'actual punch controls;',perturb,'scale/mirror;',counter,'adverse controls; not independent accuracy');
