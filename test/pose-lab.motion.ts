import assert from 'node:assert/strict';
import { BodyPosePipeline } from '../src/games/fat-fighter/BodyPosePipeline';
import { type PoseReplay, decodeReplay, frameSample, syntheticReplay } from '../src/games/fat-fighter/PoseReplays';

const demo=syntheticReplay();
function run(clip:PoseReplay){
  const pipeline=new BodyPosePipeline();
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
