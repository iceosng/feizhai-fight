import assert from 'node:assert/strict';
import {ObservedRearTurnKick,observedRearTurnKick,rearKickFrame,type RearKickFrame} from '../src/games/fat-fighter/ObservedRearTurnKick';
import geometry from './fixtures/measured-rear-turn-v157.json';
import source from './fixtures/measured-rear-turn-samples-v157.json';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
const clone=<T>(a:T):T=>JSON.parse(JSON.stringify(a));
const rows=geometry.rows as RearKickFrame[];
assert(observedRearTurnKick(rows,'left'));assert(!observedRearTurnKick(rows,'right'));
let matching=0,adverse=0;
const mirror=(f:RearKickFrame):RearKickFrame=>({...f,legs:{left:{...f.legs.right,lateral:-f.legs.right.lateral,shoe:f.legs.right.shoe.map(p=>({x:1-p.x,y:p.y})) as RearKickFrame['legs']['left']['shoe']},right:{...f.legs.left,lateral:-f.legs.left.lateral,shoe:f.legs.left.shoe.map(p=>({x:1-p.x,y:p.y})) as RearKickFrame['legs']['right']['shoe']}}});
for(let i=0;i<240;i++){
 const f=rows.map((a,k)=>({...clone(a),at:a.at+10000*i+(k%2)*.5,wall:a.wall+20000*i+(k%2)*.5}));
 const flip=i%2===1,g=flip?f.map(mirror):f,side=flip?'right':'left',o=flip?'left':'right';
 for(const q of g){const dx=.001*Math.sin(i);for(const s of ['left','right'] as const)for(const p of q.legs[s].shoe)p.x+=dx;}
 assert(observedRearTurnKick(g,side),'matching '+i);assert(!observedRearTurnKick(g,o));matching++;
 const mutations:Array<(x:RearKickFrame[])=>void>=[
  x=>{x[0].priorReady=false;},x=>{x[0].away=true;},x=>{x[1].away=false;},x=>{x[3].away=false;},x=>{x[4].away=false;},
  x=>{x[2].at=x[1].at;},x=>{x[2].at+=100;},x=>{x[3].wall+=120;},x=>{x[4].torso=NaN;},
  x=>{x[0].legs[side].bend=120;},x=>{x[1].legs[side].projected=110;},x=>{x[2].legs[side].bend=95;},
  x=>{x[3].legs[side].projected=100;},x=>{x[4].legs[side].screenAnkle=.4;},x=>{x[4].legs[side].lateral*=-1;},
  x=>{x[1].legs[o].bend=100;},x=>{x[4].legs[o].screenAnkle=.5;},x=>{x[3].legs[o].shoe[2].y-=.12;},
  x=>{x[2].legs[o].shoe[2].x+=.22;},x=>{x[4].legs[o].shoe[0].x+=.12;},x=>{x[4].legs[side].shoe[0].y+=.15;},
  x=>{x[4].worldSpan*=2;},x=>{x[4].profile=x[0].profile;},x=>{x[4].legs[o].shoe[1].x=NaN;}
 ];
 for(const mutate of mutations){const x=clone(g);mutate(x);assert(!observedRearTurnKick(x,side),'adverse '+i);adverse++;}
}
const input=source.rows.map(r=>({wall:r.wall,priorReady:r.priorReady,sample:r.sample as unknown as PoseSample}));
function run(xs:typeof input,resetAt?:number){
 const t=new ObservedRearTurnKick();return xs.map((r,i)=>{if(i===resetAt)t.reset();const hit=t.update(r.sample,r.wall,r.priorReady);return{hit,hold:t.contactHold()};});
}
const got=run(input);assert.deepEqual(got.map(x=>x.hit),[undefined,undefined,undefined,undefined,'left',undefined,undefined,undefined,undefined,undefined]);
assert.deepEqual(got.map(x=>x.hold),[false,false,false,false,true,true,true,true,false,false]);
assert.equal(rearKickFrame(input[5].sample,input[5].wall,false),undefined,'weaker return toe is never strike proof');
const weaker=clone(input);weaker[1].sample.joints.left_foot.confidence=.84;weaker[1].sample.worldJoints!.left_foot.confidence=.84;assert(!run(weaker).some(x=>x.hit));
const supportLoss=clone(input);supportLoss[5].sample.joints.right_heel.confidence=.1;assert.equal(run(supportLoss)[5].hold,false);
const timeLoss=clone(input);timeLoss[5].sample.observationTimeInvalid=true;assert.equal(run(timeLoss)[5].hold,false);
assert(!run(input,3).some(x=>x.hit));assert.equal(run(input,5)[5].hold,false);
const noWarm=clone(input);noWarm[0].priorReady=false;assert(!run(noWarm).some(x=>x.hit));
console.log('V157 measured rear turn kick',matching,'matching',adverse,'adverse; exact observed follow-through expires, cannot rearm rear guard or bridge a missing frame. Not independent accuracy.');
