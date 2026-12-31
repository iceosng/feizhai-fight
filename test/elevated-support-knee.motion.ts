import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {ElevatedSupportKnee} from '../src/games/fat-fighter/ElevatedSupportKnee';
const data=JSON.parse(readFileSync('test/fixtures/measured-elevated-support-knee.json','utf8')) as {targets:{source:string;event:number;frames:PoseSample[]}[]};
const evaluate=(fs:PoseSample[],side:'left'|'right'='right')=>{
 const gate=new ElevatedSupportKnee();
 for(const f of fs)gate.update(f,f.timestamp);
 return gate.rejects(side);
};
let pert=0,bad=0;
for(const c of data.targets){
 assert(evaluate(c.frames),c.source+' '+c.event);
 for(let i=0;i<300;i++){
  const fs=structuredClone(c.frames),mirror=i%2===1,scale=.95+(i%11)*.01,m=.90+(i%13)*.015;
  for(const f of fs){
   for(const p of Object.values(f.joints)){p.raw.x=.5+(p.raw.x-.5)*scale*(mirror?-1:1);p.raw.y=.5+(p.raw.y-.5)*scale;}
   for(const p of Object.values(f.worldJoints!)){p.raw.x*=m*(mirror?-1:1);p.raw.y*=m;p.raw.z*=m;}
   if(mirror){
     const map=f.joints,world=f.worldJoints!;
     for(const k of Object.keys(map).filter(n=>n.startsWith('left_')) as (keyof typeof map)[]){
       const o=k.replace('left_','right_') as keyof typeof map;
       [map[k],map[o]]=[map[o],map[k]];[world[k],world[o]]=[world[o],world[k]];
     }
   }
  }
  assert(evaluate(fs,mirror?'left':'right'),'scale, anatomical mirror preserve proof');pert++;
  const variants:Array<(z:PoseSample[])=>void>=[
   z=>{for(const f of z)f.observationTime=undefined;},
   z=>{for(const f of z)f.observationTimeInvalid=true;},
   z=>{for(let k=0;k<z.length;k++)z[k].timestamp+=k*160;},
   z=>{for(const f of z)f.joints.left_ankle.confidence=.3;},
   z=>{for(const f of z)f.joints.right_foot.confidence=.3;},
   z=>{for(const f of z)f.joints.left_heel.confidence=Infinity;},
   z=>{for(const f of z)f.worldJoints!.left_knee.confidence=.3;},
   z=>{for(const f of z)f.worldJoints=undefined;},
   z=>{for(const f of z)f.worldJoints!.right_shoulder.raw.x=NaN;},
   z=>{z[z.length-1].joints.right_knee.raw.y-=.15;z[z.length-1].joints.left_knee.raw.y-=.15;},
   z=>{for(const f of z){f.joints.left_hip.raw.y=z[0].joints.left_hip.raw.y;f.joints.right_hip.raw.y=z[0].joints.right_hip.raw.y;}},
   z=>{z[z.length-1].joints.right_ankle.raw.x+=.15;},
   z=>{z[z.length-1].joints.left_foot.confidence=0;},
   z=>{z[z.length-1].observationTime=z[z.length-2].observationTime;},
   z=>{z[z.length-1].joints.right_heel.raw.y-=.12;},
  ];
  for(const v of variants){const z=structuredClone(c.frames);v(z);assert(!evaluate(z),'adverse cannot veto a knee '+v.toString());bad++;}
 }
 const gate=new ElevatedSupportKnee();for(const f of c.frames)gate.update(f,f.timestamp);
 assert(gate.rejects('right'));gate.reset();assert(!gate.rejects('right'));
}
console.log('ELEVATED SUPPORT KNEE PASS',data.targets.length,'measured target windows;',pert,'scale/mirror;',bad,'adverse; not independent accuracy');
