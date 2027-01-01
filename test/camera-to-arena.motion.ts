import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { PlayerFighter } from '../src/games/fat-fighter/fighters/PlayerFighter';
import { type BoxerModel, cuffPoint } from '../src/games/fat-fighter/characters/BoxerModel';
import { frameSample, syntheticReplay } from '../src/games/fat-fighter/PoseReplays';
import { UpperTorso } from '../src/games/fat-fighter/PoseProfile';
const forward = new Vector3(0,0,1);
const rigOf=(player:PlayerFighter)=>(player as unknown as {rig:BoxerModel}).rig;
for(const profile of ['upper','full'] as const){
 const neutral=syntheticReplay(profile).frames[0];
 for(const side of ['left','right'] as const){
  const player=new PlayerFighter(); player.reset();
  const upper=new UpperTorso(); let t=1000;
  const feed=(axis:'z'|'x'|null, amount=0)=>{
   const s=frameSample(neutral,0)!; s.timestamp=t+=33;
   if(axis)s.joints[`${side}_wrist`].raw[axis]+=amount;
   const sample=profile==='upper'?upper.avatar(s,upper.measure(s,s.timestamp)!):s;
   player.observeBody(sample,4/3,profile==='full');
   player.update(.033,true);
  };
  const rig=rigOf(player); const index=side==='left'?0:1;
  const point=(i:number)=>rig.body.localToWorld(cuffPoint(rig.gloves[i],new Vector3()));
  for(let i=0;i<30;i++)feed(null);
  assert(player.liveWeight>.99);
  assert(forward.clone().applyQuaternion(player.model.quaternion).x>.999);
  const rest=point(index),other=point(1-index);
  for(let i=0;i<12;i++)feed('z',-.15);
  const reach=point(index).sub(rest);
  assert(reach.x>.15,profile+' '+side+' camera-near wrist must go toward BOSS');
  assert(Math.abs(reach.z)<.12,profile+' '+side+' depth must not turn into lateral swing');
  assert(point(1-index).distanceTo(other)<.04,profile+' '+side+' opposite glove must not move');
  for(let i=0;i<24;i++)feed(null);
  const reset=point(index);
  for(let i=0;i<12;i++)feed('x',.08);
  const lateral=point(index).sub(reset);
  assert(lateral.z>.10,profile+' '+side+' image horizontal projects onto arena depth');
  assert(Math.abs(lateral.x)<.12,profile+' '+side+' image horizontal must not become a punch');
  console.log(profile,side,'world wrist forward',reach.x.toFixed(3),'lateral',lateral.z.toFixed(3));
 }
}
console.log('CAMERA TO ARENA PASS: two profiles, anatomical left/right, no double mirror or extra yaw.');
