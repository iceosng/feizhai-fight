import assert from 'node:assert/strict';
import { PlayerFighter } from '../src/games/fat-fighter/fighters/PlayerFighter';
import { cuffPoint, type BoxerModel } from '../src/games/fat-fighter/characters/BoxerModel';
import { frameSample, syntheticReplay } from '../src/games/fat-fighter/PoseReplays';
import { Vector3 } from 'three';

const clip=syntheticReplay();
const a=new PlayerFighter(), b=new PlayerFighter();
const rigOf=(p:PlayerFighter)=>(p as unknown as {rig:BoxerModel}).rig;
let timestamp=1000;
function feed(p:PlayerFighter, action=0, change?:(s:NonNullable<ReturnType<typeof frameSample>>)=>void,t=timestamp) {
 const sample=frameSample(clip.frames[action],0)!;
 sample.timestamp=t;
 change?.(sample);
 p.observeBody(sample,4/3,true);
 p.update(.033,true);
}
for(let i=0;i<26;i++){timestamp+=33;feed(a);feed(b);}
const hand=(p:PlayerFighter)=>cuffPoint(rigOf(p).gloves[0],new Vector3());
const rest=hand(a).clone();
// Non-finite confidence should be indistinguishable from an invalid landmark.
for(let i=0;i<12;i++){
 timestamp+=33;
 feed(a,26,s=>s.joints.left_wrist.confidence=NaN);
 feed(b,26,s=>s.joints.left_wrist.confidence=0);
}
assert(hand(a).distanceTo(hand(b))<1e-6,'NaN landmark confidence must never drive the rig');
// Identical stale timestamps must never advance the render-side pose filter.
for(let i=0;i<20;i++){timestamp+=33;feed(a);feed(b);}
feed(a,26,undefined,timestamp);
feed(b,0,undefined,timestamp);
assert(hand(a).distanceTo(hand(b))<1e-6,'repeat timestamps cannot introduce fresh pose data');
assert(hand(a).distanceTo(rest)<.10,'stationary arm stays near prior stance');
console.log('LIVE RETARGET: invalid confidence and duplicate timestamps do not alter the visual pose.');

// A single marginal-confidence sample must move the cuff less than an equally
// extreme high-confidence sample. This is render-only, not a classifier rule.
const reliable=new PlayerFighter(), uncertain=new PlayerFighter();
for(let i=0;i<24;i++){timestamp+=33;feed(reliable);feed(uncertain);}
const reliableRest=hand(reliable).clone(), uncertainRest=hand(uncertain).clone();
timestamp+=33;
const bump=(s:NonNullable<ReturnType<typeof frameSample>>,c:number)=>{s.joints.left_wrist.raw.z-=.16;s.joints.left_wrist.confidence=c;};
feed(reliable,0,s=>bump(s,.98));
feed(uncertain,0,s=>bump(s,.49));
const highMovement=hand(reliable).distanceTo(reliableRest), lowMovement=hand(uncertain).distanceTo(uncertainRest);
assert(highMovement>.10, 'the intentional high-confidence reach still follows promptly');
assert(lowMovement<highMovement*.8, `marginal confidence should damp an isolated kick in position: low=${lowMovement}, high=${highMovement}`);
for(let i=0;i<15;i++){timestamp+=33;feed(reliable,0,s=>bump(s,.98));feed(uncertain,0,s=>bump(s,.49));}
assert(hand(reliable).distanceTo(hand(uncertain))<.1,'persistent finite observations still converge');
console.log('LIVE RETARGET: marginal-confidence isolated wrist change',lowMovement.toFixed(3),'vs reliable',highMovement.toFixed(3),'and persistent samples converge.');
let seed=20261229,frames=0;
const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
const motion=new PlayerFighter(), v0=new Vector3(),v1=new Vector3();
const socket=(r:BoxerModel)=>{
 r.root.updateMatrixWorld(true);
 for(const [i,side] of [-1,1].entries()){
  const wrist=r.body.getObjectByName('wrist-'+side)!;
  const ankle=r.body.getObjectByName('ankle-'+side)!;
  assert(wrist.getWorldPosition(v0).distanceTo(r.gloves[i].localToWorld(v1.set(0,-.13,-.009)))<1e-6);
  assert(ankle.getWorldPosition(v0).distanceTo(r.feet[i].localToWorld(v1.set(0,.16,.022)))<1e-6);
  for(const node of [wrist,wrist.parent!,wrist.parent!.parent!,ankle,ankle.parent!,ankle.parent!.parent!]){
   assert(Number.isFinite(node.quaternion.lengthSq())&&node.position.length()<3);
  }
 }
};
for(let trial=0;trial<100;trial++){
 motion.reset();motion.setGrowth(trial%22,'original',true);
 for(let i=0;i<45;i++){
  timestamp+=33;
  feed(motion,i%clip.frames.length,s=>{
   for(const j of Object.values(s.joints)){
    if(rand()<.06)j.confidence=NaN;
    else if(rand()<.13)j.confidence=0;
    else if(rand()<.2)j.confidence=.49;
    j.raw.z+=(rand()-.5)*.08;
   }
  },rand()<.08?timestamp-33:timestamp);
  socket(rigOf(motion));frames++;
 }
}
console.log('LIVE RETARGET: 100 seeded occlusion/noise/duplicate clips,',frames,'finite limb poses with intact wrist and ankle sockets.');
