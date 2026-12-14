import assert from 'node:assert/strict';
import { BodyPosePipeline } from '../src/games/fat-fighter/BodyPosePipeline';
import { type PoseReplay, decodeReplay, frameSample, syntheticReplay } from '../src/games/fat-fighter/PoseReplays';

const demo=syntheticReplay();
function run(clip:PoseReplay){
  const pipeline=new BodyPosePipeline(clip.profile);
  return clip.frames.flatMap((f,index)=>pipeline.step(frameSample(f,index),1000+f.t).events.map(e=>[e.name,f.t]));
}
const expected=['punch_left','punch_right','block','kick_left','kick_right'];
const first=run(demo);
assert.deepEqual(first.map(x=>x[0]),expected);
assert.deepEqual(run(decodeReplay(JSON.stringify(demo))),first,'export/import preserves exact detection timing');
for(const invalid of [null,{}, {...demo,version:4},{...demo,width:-10},{...demo,kind:'video'},
  {...demo,frames:[demo.frames[1],demo.frames[0]]},
  {...demo,frames:[{...demo.frames[0],points:[1,2,3]},...demo.frames.slice(1,3)]}]){
  assert.throws(()=>decodeReplay(JSON.stringify(invalid)));
}
console.log('POSE LAB: left/right jab, guard, both kicks exact-once; feet occluded do not emit an extra kick. JSON round trip preserves event timing.');

import { PlayerFighter } from '../src/games/fat-fighter/fighters/PlayerFighter';
import type { BoxerModel } from '../src/games/fat-fighter/characters/BoxerModel';

const gate=new BodyPosePipeline();
let tick=1000;
const track=(index:number,next=33)=>{
  tick+=next;
  const s=frameSample(demo.frames[index],index)!;
  s.timestamp=tick;
  return gate.step(s,tick).events;
};
for(let i=0;i<20;i++)track(0);
const stale=frameSample(demo.frames[26],26)!;
stale.timestamp=tick;
const repeated=gate.step(stale,tick+25);
assert.deepEqual(repeated.events,[],'a duplicate old camera frame must not fire');
tick+=420;
gate.step(null,tick);
for(let i=0;i<11;i++)assert(!track(26).some(x=>x.type==='attack'),'outstretched fist during reacquisition must not punch');
for(let i=0;i<16;i++)track(0);
const after=[24,25,26].flatMap(i=>track(i)).map(e=>e.name);
assert.deepEqual(after,['punch_left'],'a fresh intentional punch works after returning to neutral');

const fighter=new PlayerFighter();
const rig=(fighter as unknown as {rig:BoxerModel}).rig;
let time=1000;
function puppet(index:number,mask=false){
  const s=frameSample(demo.frames[index],index)!;
  s.timestamp=time+=33;
  if(mask){s.joints.left_hip.confidence=0;s.joints.right_hip.confidence=0;s.joints.left_wrist.confidence=0;}
  fighter.observeBody(s,4/3,true);
  fighter.update(.033,true);
  return rig.gloves[0].position.clone();
}
for(let i=0;i<18;i++)puppet(0);
const rest=rig.gloves[0].position.clone();
for(let i=0;i<8;i++)puppet(26);
const reach=rig.gloves[0].position.clone();
assert(reach.distanceTo(rest)>.35);
let prev=reach,maxJump=0;
for(let i=0;i<16;i++){
  const next=puppet(26,true);
  maxJump=Math.max(maxJump,next.distanceTo(prev));prev=next;
}
assert(maxJump<.37,`the wrist must fade back, not jump by ${maxJump}`);
assert(prev.distanceTo(rig.gloveRest[0])<.12);
console.log('POSE RESYNC: duplicate and held punch ignored on reacquisition; new punch detected after neutral; occluded rig fades to rest.');

const upper=syntheticReplay('upper');
const upperMoves=['punch_left','punch_right','block'];
assert.deepEqual(run(upper).map(x=>x[0]),upperMoves,'cropped hips and feet are not needed');
assert.deepEqual(run({...demo,profile:'upper'}).map(x=>x[0]),upperMoves,'visible kicks cannot trigger in upper mode');
assert.deepEqual(run({...upper,profile:'full'}),[],'the same cropped trace must not fake a full-body pose');
assert.deepEqual(run(decodeReplay(JSON.stringify(upper))),run(upper));
assert.equal(decodeReplay(JSON.stringify({...demo,profile:undefined})).profile,'full');
assert.throws(()=>decodeReplay(JSON.stringify({...demo,profile:'invalid'})));
const closePipeline=new BodyPosePipeline('upper');
let closeAt=10;
const puppeteer=new PlayerFighter();
let weights:number[]=[];
for(let i=0;i<48;i++){
  const f=frameSample(upper.frames[i],i)!;
  f.timestamp=closeAt+=33;
  for(const j of Object.values(f.joints)){
    if(j.confidence===0)continue;
    j.raw={x:.5+(j.raw.x-.5)*1.55,y:.55+(j.raw.y-.30)*1.55,z:j.raw.z*1.55};
  }
  const out=closePipeline.step(f,closeAt);
  assert.equal(out.legs,'disabled');assert.equal(out.walk,0);
  assert.equal(f.joints.left_hip.confidence,0,'estimated hip is never written into recorded data');
  puppeteer.observeBody(out.pose,4/3,false);puppeteer.update(.033,true);weights.push(puppeteer.liveWeight);
}
assert(weights.at(-1)!>.95,'estimated hips beyond frame do not stop the rig');
console.log('UPPER POSE: cropped close-up, shared recognition, no leg actions even if visible, deterministic export, legacy playback, rig tracking.');
