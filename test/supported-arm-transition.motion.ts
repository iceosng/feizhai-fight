import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SupportedArmTransition} from '../src/games/fat-fighter/SupportedArmTransition';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
type Kind='punch'|'uppercut';
const fixtures=JSON.parse(readFileSync('test/fixtures/measured-supported-arm-transition.json','utf8')) as {end:number;kind:Kind;frames:PoseSample[]}[];
function check(fs:PoseSample[],kind:Kind,side:'left'|'right'='right'){
 const gate=new SupportedArmTransition();for(const s of fs)gate.update(s,s.timestamp);return gate.blocks(side,kind);
}
let matched=0,negative=0;
for(const {end,kind,frames} of fixtures){
 assert(check(frames,kind),'measured '+end);
 for(let i=0;i<300;i++){
  const fs=structuredClone(frames),k=.997+(i%7)*.001,dx=(i%9-4)*.0003,dy=(i%11-5)*.0003,w=.9+(i%9)*.025;
  for(const f of fs){
   for(const j of [...Object.values(f.joints),...Object.values(f.handIndex!)]){j.raw.x=.5+(j.raw.x-.5)*k+dx;j.raw.y=.5+(j.raw.y-.5)*k+dy;}
   for(const j of Object.values(f.worldJoints!)){j.raw.x*=w;j.raw.y*=w;j.raw.z*=w;}
  }
  assert(check(fs,kind),'matched '+end);matched++;
  const mirror=structuredClone(fs);
  for(const f of mirror){
   for(const group of [f.joints,f.worldJoints!] as const){
    const names=Object.keys(group) as (keyof typeof group)[];
    for(const name of names)if(name.startsWith('left_')){
     const other=name.replace('left_','right_') as keyof typeof group;
     [group[name],group[other]]=[group[other],group[name]];
    }
    for(const j of Object.values(group))j.raw.x=group===f.joints?1-j.raw.x:-j.raw.x;
   }
   [f.handIndex!.left,f.handIndex!.right]=[f.handIndex!.right,f.handIndex!.left];
   for(const j of Object.values(f.handIndex!))if(j)j.raw.x=1-j.raw.x;
  }
  assert(check(mirror,kind,'left'),'mirror '+end);matched++;
  const mutators:((a:PoseSample[])=>void)[]=[
   a=>{a.at(-1)!.observationTimeInvalid=true;},
   a=>{a.at(-1)!.observationTime=a.at(-2)!.observationTime;},
   a=>{a.at(-1)!.timestamp+=500;},
   a=>{a.at(-1)!.joints.right_wrist.confidence=Infinity;},
   a=>{a.at(-1)!.worldJoints!.right_elbow.confidence=NaN;},
   a=>{a.at(-1)!.handIndex!.right!.confidence=.3;},
   a=>{a.at(-1)!.worldJoints=undefined;},
   a=>{a.at(-1)!.joints.right_wrist.raw.x=NaN;},
   a=>{a.at(-1)!.handIndex!.right!.raw.y=a.at(-1)!.joints.right_wrist.raw.y-.05;},
   a=>{a.at(-1)!.joints.left_wrist.confidence=.99;},
  ];
  for(const mutate of mutators){const a=structuredClone(fs);mutate(a);assert(!check(a,kind),'adversarial '+end);negative++;}
 }
 const gate=new SupportedArmTransition();for(const f of frames)gate.update(f,f.timestamp);
 gate.update(null,frames.at(-1)!.timestamp+33);assert(!gate.blocks('right',kind));for(const f of frames)gate.update(f,f.timestamp);gate.reset();assert(!gate.blocks('right',kind));
}
console.log('SUPPORTED ARM TRANSITION PASS',fixtures.length,'measured windows',matched,'matched transforms',negative,'adversarial');
