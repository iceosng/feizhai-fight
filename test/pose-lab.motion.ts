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
console.log('UPPER POSE: cropped close-up, independent upper recognition, no leg actions even if visible, deterministic export, legacy playback, rig tracking.');

// Independent camera interpretation: random lower-body data cannot influence
// upper readiness, either glove, guard, dodge, or the generated move list.
let seed=83171;
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
for(let trial=0;trial<100;trial++){
  const a=new BodyPosePipeline('upper'),b=new BodyPosePipeline('upper');
  const offset=(random()-.5)*.06;
  const zoom=.79+random()*.48;
  const cadence=.83+random()*.34;
  const eventList:string[]=[];
  for(const [i,f] of upper.frames.entries()){
    const raw=frameSample(f,i);
    const at=1000+f.t*cadence;
    if(raw){
      raw.timestamp=at;
      for(const j of Object.values(raw.joints))if(j.confidence>0){
        j.raw={x:.5+(j.raw.x-.5)*zoom+offset+(random()-.5)*.004,
          y:.30+(j.raw.y-.30)*zoom+(random()-.5)*.004,z:j.raw.z*zoom+(random()-.5)*.008};
      }
    }
    const altered=raw?{...raw,joints:{...raw.joints}}:null;
    if(altered)for(const key of Object.keys(altered.joints) as Array<keyof typeof altered.joints>){
      if(/_(hip|knee|ankle|heel|foot)$/.test(key)){
        altered.joints[key]={raw:{x:random(),y:random(),z:random()-.5},confidence:random()>.5?.97:0};
      }
    }
    const observed=a.step(raw,at),noise=b.step(altered,at);
    assert.deepEqual([noise.visible,noise.ready,noise.guard,noise.walk,noise.events],
      [observed.visible,observed.ready,observed.guard,observed.walk,observed.events]);
    for(const e of observed.events)eventList.push(e.name);
  }
  assert.deepEqual(eventList,upperMoves,`upper jitter and scale trial ${trial}`);
}
const partial=new BodyPosePipeline('upper');
const rightOnly:string[]=[];
for(const [i,f] of upper.frames.entries()){
  const raw=frameSample(f,i);
  if(raw)raw.joints.left_elbow.confidence=0;
  for(const e of partial.step(raw,1000+f.t).events)rightOnly.push(e.name);
}
assert.deepEqual(rightOnly,['punch_right'],'a missing elbow suppresses only its own arm and two-arm guard');

const mappedFighters=[new PlayerFighter(),new PlayerFighter()];
for(let i=0;i<26;i++){
  for(const [k,hero] of mappedFighters.entries()){
    const raw=frameSample((k?upper:demo).frames[0],i)!;
    raw.timestamp=1000+i*33;
    if(k)raw.joints.left_wrist.raw.x=.57;
    const pose=k?new BodyPosePipeline('upper').step(raw,raw.timestamp).pose:raw;
    hero.observeBody(pose,4/3,!k);
    hero.update(.033,true);
  }
}
function glove(hero:PlayerFighter){return (hero as unknown as {rig:BoxerModel}).rig.gloves[0].position.toArray();}
assert.notDeepEqual(glove(mappedFighters[0]),glove(mappedFighters[1]),'idle follows different camera inputs');
for(const hero of mappedFighters)hero.onAttack({type:'attack',name:'punch_left',timestamp:2000,humanId:'human-0',confidence:1,payload:{input:'body'}});
let didHit=false;
for(let i=0;i<6;i++){
  const [a,b]=mappedFighters.map(hero=>hero.update(.025,true));
  assert.deepEqual(glove(mappedFighters[0]),glove(mappedFighters[1]),'same recognised move uses exactly the same authored glove coordinates');
  assert.deepEqual(a?.point.toArray(),b?.point.toArray(),'same impact point');
  didHit ||= !!a;
}
assert(didHit);
console.log('UPPER SPLIT: 100 randomized recordings ignore all lower noise; one cropped elbow leaves the other arm usable; shared animation and impact are identical.');

// Two observations can settle guard while the fourth camera frame is still
// pending. Report it only when play becomes ready; do not lose the edge.
const slowGuard=new BodyPosePipeline('upper');
let slowAt=1000;
const slowLabels:string[]=[];
for(const [i,delta] of [0,150,149,50,30,30,30].entries()){
  const sample=frameSample(upper.frames[0],i)!;
  sample.timestamp=slowAt+=delta;
  sample.joints.left_wrist.raw.y=.18;sample.joints.right_wrist.raw.y=.18;
  const out=slowGuard.step(sample,slowAt);
  if(i<3)assert(out.events.length===0,'no guard event before upper camera preflight');
  for(const e of out.events)slowLabels.push(e.name);
}
assert.deepEqual(slowLabels,['block'],'held guard survives slow start without repeats');

// A recording from a non-metric provider must not become metric-only on
// replay just because the optional world-point field was explicitly null.
const legacyRecorded=decodeReplay(JSON.stringify({...demo,kind:'camera',frames:demo.frames.map(f=>({...f,worldPoints:null,metricExpected:false}))}));
assert.deepEqual(run(legacyRecorded),first);
const metricSource=decodeReplay(JSON.stringify({...demo,frames:demo.frames.map(f=>({...f,worldPoints:null,metricExpected:true}))}));
assert.equal(frameSample(metricSource.frames[0],0)?.metricExpected,true,'missing metric frame retains metric provider semantics');
const interruptedCapture=decodeReplay(JSON.stringify({...demo,frames:demo.frames.map((f,i)=>i===25?{...f,points:null,fresh:false,interrupted:true}:f)}));
assert.equal(interruptedCapture.frames[25].interrupted,true);
assert.throws(()=>decodeReplay(JSON.stringify({...demo,frames:demo.frames.map((f,i)=>i===25?{...f,interrupted:true}:f)})));
console.log('REPLAY PARITY: explicit metric provider and hard capture interruption preserved; invalid interruption rejected.');

const observedClip={...demo,kind:'camera' as const,frames:demo.frames.map((f,i)=>({...f,...(f.fresh&&f.points?{observationTime:500+i*33}: {})}))};
const decoded=decodeReplay(JSON.stringify(observedClip));
assert.equal(frameSample(decoded.frames[0],0)?.observationTime,500);
assert.throws(()=>decodeReplay(JSON.stringify({...observedClip,frames:observedClip.frames.map((f,i)=>i===0?{...f,observationTimeInvalid:true}:f)})));
assert.throws(()=>decodeReplay(JSON.stringify({...observedClip,frames:observedClip.frames.map((f,i)=>i===0?{...f,observationTime:-1}:f)})));
console.log('POSE LAB: observation time provenance round-trip and invalid timing metadata rejection.');
