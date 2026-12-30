import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ProneArmTransport} from '../src/games/fat-fighter/ProneArmTransport';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
const data=JSON.parse(readFileSync('test/fixtures/measured-prone-arm-transport.json','utf8')) as {targets:{source:string;profile:string;run:number;event:number;late:number;frames:PoseSample[]}[];controls:{source:string;frames:PoseSample[]}[]};
function check(fs:PoseSample[],targets:number[]){const gate=new ProneArmTransport();const out:boolean[]=[];for(const f of fs){gate.update(f,f.timestamp);if(targets.includes(f.observationTime!))out.push(gate.blocks('left'));}return out.length===targets.length&&out.every(Boolean);}
let pert=0,bad=0;
for(const c of data.targets){
 assert(check(c.frames,[c.event,c.late]),`${c.source} run${c.run} first and delayed actual strike`);
 for(let i=0;i<250;i++){
  const xs=structuredClone(c.frames),scale=.997+(i%13)*.0004,dx=(i%17-8)*.0002,dy=(i%11-5)*.0002,flip=i%2===1,m=.75+(i%17)*.035;
  for(const f of xs){
   for(const p of Object.values(f.joints)){p.raw.x=.5+(p.raw.x-.5)*scale*(flip?-1:1)+dx;p.raw.y=.5+(p.raw.y-.5)*scale+dy;}
   for(const p of Object.values(f.worldJoints!)){p.raw.x*=m*(flip?-1:1);p.raw.y*=m;p.raw.z*=m;}
   for(const p of Object.values(f.handIndex!)){p.raw.x=.5+(p.raw.x-.5)*scale*(flip?-1:1)+dx;p.raw.y=.5+(p.raw.y-.5)*scale+dy;}
  }
  assert(check(xs,[c.event,c.late]),'measured geometry scale/mirror/world scale');pert++;
  const variants:Array<(z:PoseSample[])=>void>=[
   z=>{for(const f of z)f.handIndex=undefined;},
   z=>{for(const f of z)f.observationTimeInvalid=true;},
   z=>{for(const f of z)f.observationTime=undefined;},
   z=>{for(let i=0;i<z.length;i++)z[i].timestamp+=i*100;},
   z=>{for(const f of z)f.joints.right_wrist.confidence=.95;},
   z=>{for(const f of z)f.joints.left_hip.confidence=.3;},
   z=>{for(const f of z)f.worldJoints!.left_knee.confidence=.3;},
   z=>{for(const f of z)f.joints.left_ankle.confidence=.3;},
   z=>{for(const f of z)f.joints.left_heel.confidence=.3;},
   z=>{for(const f of z)f.joints.nose.raw.y-=.25;},
   z=>{for(const f of z)f.worldJoints!.right_shoulder.raw.z=NaN;},
   z=>{for(const f of z)f.joints.left_ankle.raw.x=f.joints.left_hip.raw.x;},
   z=>{for(const f of z)f.worldJoints=undefined;},
   z=>{for(const f of z)f.metricExpected=false;}
  ];
  for(const m of variants){const z=structuredClone(xs);m(z);const gate=new ProneArmTransport();for(const f of z){gate.update(f,f.timestamp);assert(!gate.blocks('left'),'adverse cannot prove transport');}bad++;}
 }
 const gate=new ProneArmTransport();for(const f of c.frames){gate.update(f,f.timestamp);}
 assert(gate.blocks('left'),'fresh continuation holds');
 const drop=structuredClone(c.frames.at(-1)!);drop.timestamp+=33;drop.observationTime!+=33;drop.joints.left_ankle.confidence=0;
 gate.update(drop,drop.timestamp);assert(!gate.blocks('left'),'leg loss immediately defeats continuation');
 gate.reset();assert(!gate.blocks('left'));
}
for(const c of data.controls){const gate=new ProneArmTransport();for(const f of c.frames){gate.update(f,f.timestamp);assert(!gate.blocks('left')&&!gate.blocks('right'),'measured true action must not be blocked');}}
console.log('PRONE ARM TRANSPORT PASS',data.targets.length,'actual windows including measured delayed events;',data.controls.length,'actual action controls;',pert,'scale/mirror;',bad,'adverse counterexamples; not independent accuracy');
