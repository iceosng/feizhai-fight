import assert from 'node:assert/strict';
import {PlayerFighter} from '../src/games/fat-fighter/fighters/PlayerFighter';
import type {GameEvent} from '../src/core/types';
const body=(name:string,timestamp:number):GameEvent=>({name,timestamp,type:'attack',humanId:'player',confidence:.9,payload:{input:'body'}});
let matching=0,adverse=0;
for(let n=0;n<120;n++){
 const side=n%2?'left':'right',other=side==='left'?'right':'left',a='hook_'+side,b='kick_'+other;
 const time=.213+(n%11)*.003;const f=new PlayerFighter();assert(f.onAttack(body(a,1000)));
 let elapsed=0;const contacts:string[]=[];
 const advance=(until:number)=>{while(elapsed<until-1e-8){const dt=Math.min(.016+(n%5)*.003,until-elapsed);elapsed+=dt;const c=f.update(dt,true);if(c)contacts.push(c.event.name);}};
 advance(time);assert.deepEqual(contacts,[a]);assert(f.onAttack(body(b,1000+time*1000)));assert(!f.onAttack(body(b,1000+time*1000)));
 // Even if frame rate varies, exactly two distinct contact callbacks.
 advance(1);assert.deepEqual(contacts,[a,b]);matching++;
 for(const bad of ['same-side','early','stale','bad-clock','jab','pause','nonbody']){
  f.reset();contacts.length=0;elapsed=0;assert(f.onAttack(bad==='jab'?body('punch_'+side,1000):body(a,1000)));
  advance(bad==='early'?.12:time);let e=body(b,1000+time*1000);
  if(bad==='same-side')e=body('kick_'+side,e.timestamp);
  if(bad==='stale')e.timestamp=1010;
  if(bad==='bad-clock')e.timestamp=NaN;
  if(bad==='nonbody'){
   // keyboard compatibility remains intentionally independent; don't mix a
   // held body combo with a new body event after queued keyboard input.
   assert(f.onAttack({...body('punch_'+other,e.timestamp),payload:{input:'keyboard'}}));assert(!f.onAttack(e));adverse++;continue;
  }
  if(bad==='pause'){assert(f.onAttack(e));f.cancelInputActions();advance(1);assert.deepEqual(contacts,[a]);adverse++;continue;}
  assert(!f.onAttack(e),bad);advance(1);assert.equal(contacts.length,1);adverse++;
 }
}
console.log('HOOK TO KICK V176 PASS',matching,'timing variants',adverse,'negative/interrupt variants, no extra damage or guessed source.');
