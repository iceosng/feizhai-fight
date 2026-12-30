import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {UpperPinnedHandTransport} from '../src/games/fat-fighter/UpperPinnedHandTransport';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {BodyPosePipeline} from '../src/games/fat-fighter/BodyPosePipeline';
const data=JSON.parse(readFileSync('test/fixtures/measured-upper-pinned-hand-transport.json','utf8')) as {targets:{source:string;frames:PoseSample[]}[];controls:{source:string;frames:PoseSample[]}[]};
function check(fs:PoseSample[]){const v=new UpperPinnedHandTransport();for(const f of fs)v.update(f,f.timestamp);return v.blocks('left');}
let good=0,bad=0;
for(const c of data.targets){
 assert(check(c.frames),c.source+' actual pinned hand window');
 for(let i=0;i<500;i++){
  const xs=structuredClone(c.frames),scale=.997+(i%13)*.00045,dx=(i%17-8)*.00025,dy=(i%11-5)*.00025;
  const flip=i%2===1;
  for(const f of xs){
   for(const p of Object.values(f.joints)){p.raw.x=.5+(p.raw.x-.5)*scale*(flip?-1:1)+dx;p.raw.y=.5+(p.raw.y-.5)*scale+dy;}
   for(const p of Object.values(f.worldJoints!))p.raw.x*=flip?-1:1;
   for(const p of Object.values(f.handIndex!)){p.raw.x=.5+(p.raw.x-.5)*scale*(flip?-1:1)+dx;p.raw.y=.5+(p.raw.y-.5)*scale+dy;}
  }
  assert(check(xs),'measured geometry scale/mirror');good++;
  const variants:Array<(z:PoseSample[])=>void>=[
   z=>{z[z.length-1].handIndex=undefined;},
   z=>{z[z.length-1].observationTimeInvalid=true;},
   z=>{z[z.length-1].observationTime=undefined;},
   z=>{z[z.length-1].observationTime!+=100;},
   z=>{z[z.length-1].joints.right_wrist.confidence=.9;},
   z=>{z[z.length-1].handIndex!.left.raw.y=z[z.length-1].joints.left_wrist.raw.y;},
   z=>{z[z.length-1].worldJoints!.left_shoulder.raw.z=NaN;},
   z=>{z[z.length-1].joints.left_wrist.raw.x+=.1;},
   z=>{z[z.length-1].handIndex!.left.raw.x-=.1;},
   z=>{const p=z[z.length-1];p.joints.nose.raw.x=z[0].joints.nose.raw.x;},
   z=>{z[z.length-1].joints.left_elbow.raw.x=z[0].joints.left_elbow.raw.x;},
   z=>{z[z.length-1].worldJoints=undefined;}
  ];
  for(const m of variants){const z=structuredClone(xs);m(z);assert(!check(z));bad++;}
 }
}
for(const c of data.controls){
 const v=new UpperPinnedHandTransport();
 for(const f of c.frames){v.update(f,f.timestamp);assert(!v.blocks('left')&&!v.blocks('right'),'actual real punch negative control');}
}
// Hard interruption must clear a previously established sequence.
const gate=new UpperPinnedHandTransport();for(const f of data.targets[0].frames)gate.update(f,f.timestamp);
assert(gate.blocks('left'));gate.reset();assert(!gate.blocks('left'));
console.log('UPPER PINNED HAND TRANSPORT PASS',data.targets.length,'actual geometry windows;',data.controls.length,'observed punch controls;',good,'scale/mirror;',bad,'adverse controls, not independent accuracy');
