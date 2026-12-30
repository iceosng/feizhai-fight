import assert from 'node:assert/strict';
import {PrimaryPoseSelector,type CandidatePoint} from '../src/adapters/pose/PrimaryPoseSelector';
function rig(x:number,y:number,span:number,hips=true,vis=.98){
 const a:Array<CandidatePoint>=Array.from({length:33},()=>({x,y,visibility:vis}));
 a[11]={x:x-span/2,y,visibility:vis};a[12]={x:x+span/2,y,visibility:vis};
 a[23]={x:x-span/4,y:y+span,visibility:hips?vis:0};a[24]={x:x+span/4,y:y+span,visibility:hips?vis:0};
 return a;
}
let seed=7444;const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296-.5);
for(let i=0;i<500;i++){
 const s=new PrimaryPoseSelector(),player=rig(.55+rng()*.03,.34,.18+rng()*.02),other=rig(.04+rng()*.02,.24,.08),far=rig(.25+rng()*.03,.25,.085);
 assert.equal(s.select([other,player],100,4/3),1);
 assert.equal(s.select([player,far],200,4/3),0);
 assert.equal(s.select([far,other],300,4/3),null);
 assert.equal(s.select([other],400,4/3),null);
 assert.equal(s.select([player],500,4/3),0);
 assert.equal(s.select([player],500,4/3),null);
 s.reset();assert.equal(s.select([far,player],600,4/3),1);
 s.reset();assert.equal(s.select([rig(.42,.34,.18),rig(.58,.34,.18)],700,4/3),null);
 s.reset();assert.equal(s.select([rig(.55,.34,.18,false),other],800,4/3),0);
 s.reset();assert.equal(s.select([rig(.55,.34,.18,true,.3)],900,4/3),null);
 assert.equal(s.select([other],1000,4/3),null);
}
console.log('Primary pose: 500 randomized sequences, 5500 association/ambiguity/absence/reset checks, no candidate merging.');

function side(x:number,span:number,confidence=.97){const p=rig(x,.34,span);p[0]={x,y:.29,visibility:confidence};p[23]={x:x-.008,y:.55,visibility:confidence};p[24]={x:x+.008,y:.55,visibility:confidence};return p;}
for(let i=0;i<500;i++){
 const x=.53+rng()*.05,selector=new PrimaryPoseSelector(),oblique=side(x,.04+rng()*.02),front=side(x,.18),edge=side(.045,.03),tiny=rig(.34,.30,.025);
 assert.equal(selector.select([edge,oblique],100,1.0),1);
 assert.equal(selector.select([side(x+.02,.009),tiny],133,1.0),0);
 assert.equal(selector.select([front],166,1.0),0);
 selector.reset();assert.equal(selector.select([side(x,.02,.50)],200,1.0),null);
 selector.reset();const cropped=rig(x,.34,.02,false);assert.equal(selector.select([cropped],233,1.0),null);
 selector.reset();assert.equal(selector.select([side(.04,.02)],266,1.0),null);
}
console.log('Primary pose side view: 500 randomized sequences, 3000 geometry proofs and counterexamples.');

for(let i=0;i<500;i++){
  const s=new PrimaryPoseSelector(),x=.50+rng()*.04;
  assert.equal(s.select([side(x,.18)],100,1),0);
  assert.equal(s.select([side(x-.025,.17),side(x+.025,.17)],140,1),null);
  assert.equal(s.select([side(x+.3,.10)],180,1),null);
  assert.equal(s.select([side(x,.18)],220,1),0);
  assert.equal(s.select([side(x,.18)],240,0),null);
  assert.equal(s.select([side(x,.18)],NaN,1),null);
}
console.log('Primary pose ambiguity after lock: 500 randomized sequences, 3000 absence and malformed observations.');
