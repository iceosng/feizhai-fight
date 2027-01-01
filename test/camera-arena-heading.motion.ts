import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { createBoxer,cuffPoint } from '../src/games/fat-fighter/characters/BoxerModel';
import { LiveBody } from '../src/games/fat-fighter/fighters/LiveBody';
import { PlayerFighter } from '../src/games/fat-fighter/fighters/PlayerFighter';
import { frameSample,syntheticReplay } from '../src/games/fat-fighter/PoseReplays';
import { UpperTorso } from '../src/games/fat-fighter/PoseProfile';
import type { GameEvent } from '../src/core/types';
const yawAxis=new Vector3(0,1,0);
const localForward=new Vector3(0,0,1),localRight=new Vector3(1,0,0);
let scenarios=0;
// The production arena is intentionally a fixed opposing X-axis lane.
// Separately exercise the live-retarget math for a future opposite heading
// or arbitrary arena facing, without claiming free 360-degree movement.
for(const profile of ['full','upper'] as const){
 const rig=createBoxer('player'), live=new LiveBody(), upper=new UpperTorso();
 const neutral=syntheticReplay(profile).frames[0];let t=1000;
 function step(heading:number,side:'left'|'right'|null,axis:'x'|'z'|null,amount=0,slide=0){
  const s=frameSample(neutral,0)!;s.timestamp=t+=33;
  for(const [,q]of Object.entries(s.joints))if(q.confidence>=.48)q.raw.x+=slide;
  if(side&&axis)s.joints[`${side}_wrist`].raw[axis]+=amount;
  const sample=profile==='upper'?upper.avatar(s,upper.measure(s,s.timestamp)!):s;
  live.observe(sample,4/3,profile==='full');
  rig.root.position.set(-1.65,0,0);rig.root.rotation.set(0,heading,0);
  const w=live.apply(rig,.033,-1.65,heading,0,0,[1,1,1]);
  rig.root.updateMatrixWorld(true);return w;
 }
 const hold=(heading:number,side:'left'|'right'|null,axis:'x'|'z'|null,amount=0,slide=0,n=24)=>{let w=0;for(let i=0;i<n;i++)w=step(heading,side,axis,amount,slide);return w;};
 const cuff=(i:number)=>rig.body.localToWorld(cuffPoint(rig.gloves[i],new Vector3()));
 for(const heading of [Math.PI/2,-Math.PI/2,0,Math.PI,.71]){
  const forward=localForward.clone().applyAxisAngle(yawAxis,heading);
  const lateral=localRight.clone().applyAxisAngle(yawAxis,heading);
  assert(hold(heading,null,null,0,0,34)>.99);
  assert(localForward.clone().applyQuaternion(rig.root.quaternion).dot(forward)>.98);
  for(const side of ['left','right'] as const){
   const i=side==='left'?0:1;
   hold(heading,null,null);const a=cuff(i),b=cuff(1-i);
   hold(heading,side,'z',-.15);const d=cuff(i).sub(a);
   assert(d.dot(forward)>.14,`${profile} ${heading} ${side} forward ${d.toArray()}`);
   assert(Math.abs(d.dot(lateral))<.12,'not lateral or double-yaw');
   assert(cuff(1-i).distanceTo(b)<.05,'anatomical side must not swap');
   hold(heading,null,null);const c=cuff(i);
   hold(heading,side,'x',.08);const e=cuff(i).sub(c);
   assert(e.dot(lateral)<-.09&&Math.abs(e.dot(forward))<.12,'screen horizontal remains local lateral');
   scenarios++;
  }
  hold(heading,null,null);
  const start=rig.root.position.clone();
  hold(heading,null,null,0,.065);
  const slide=rig.root.position.clone().sub(start);
  assert(slide.dot(lateral)<-.035&&Math.abs(slide.dot(forward))<.025,'camera slide must not teleport toward enemy');
  hold(heading,null,null);scenarios++;
 }
}
// Real authored fighter motion: two depths, both arm/leg sides, locked
// contact targets through sidestep, rail constraints under sustained movement.
const p=new PlayerFighter();const attack=(name:string):GameEvent=>({type:'attack',name,humanId:'player',timestamp:0,confidence:1,payload:{}});
for(const depth of [-.35,.35])for(const name of ['punch_left','punch_right','kick_left','kick_right']){
 p.reset();p.setStrikeTargetDepth(depth);assert(p.onAttack(attack(name)));
 const hits=[];for(let i=0;i<48;i++){if(i===2)p.setStrikeTargetDepth(-depth);const hit=p.update(1/60);if(hit)hits.push(hit);}
 assert.equal(hits.length,1);assert.equal(hits[0].event.name,name);
 assert(hits[0].point.x>.65);assert(Math.abs(hits[0].point.z-depth)<.49,`${name} socket follows intended side depth`);
 scenarios++;
}
p.reset();p.setBodyWalk(1);for(let i=0;i<180;i++)p.update(1/60);
assert(p.model.position.x<=-1.08+1e-6&&p.model.position.x>-1.2,'rail cannot cross the boss');
p.setBodyWalk(-1);for(let i=0;i<180;i++)p.update(1/60);
assert(p.model.position.x>=-2.38-1e-6&&p.model.position.x<-2.25);
assert(localForward.clone().applyQuaternion(p.model.quaternion).x>.98);scenarios++;
console.log('DYNAMIC CAMERA HEADING PASS',scenarios,'geometry cases, fixed solo rail; no new free-arena mode or real-camera accuracy claim.');
