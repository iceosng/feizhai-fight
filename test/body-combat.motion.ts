import assert from 'node:assert/strict';
import { CAMPAIGN } from '../src/games/fat-fighter/Campaign';
import { Combat } from '../src/games/fat-fighter/Combat';
import { PlayerFighter } from '../src/games/fat-fighter/fighters/PlayerFighter';
import type { GameEvent } from '../src/core/types';

const hit = (name: string): GameEvent => ({
  type: 'attack', name, payload: {input:'body'}, humanId:'player', confidence:.87, timestamp:0
});
const received: number[] = [], dealt: { dmg: number; zone: string; counter: boolean }[] = [];
let ko = 0;
const combat = new Combat({
  onNpcDamage: (dmg, crit, _text, counter, zone) => { assert.equal(crit, false); dealt.push({dmg, zone, counter}); },
  onPlayerDamage: dmg => received.push(dmg), onNpcAttackLand: dmg => received.push(dmg), onNpcMiss() {},
  onPlayerDodge() {}, onPlayerBlock() {}, onNpcTelegraph() {}, onNpcStrike() {}, onNpcInterrupted() {},
  onCombo() {}, onKO() { ko++; }, onDialogue() {}
});
combat.setBodyMode(true);
Math.random = () => .001; // Would critically hit in the legacy modes.
const stage = CAMPAIGN[0];
const rig = new PlayerFighter();
for (const dt of [.016, .033, .064, .14]) {
  combat.startRound(0, 0, stage);
  dealt.length = 0;
  for (const [name, raw, zone] of [['punch_left', 8, 'face'], ['kick_left', 16, 'feet'], ['knee_right', 14, 'belly']] as const) {
    const hpBefore = combat.npcHp;
    rig.reset();
    assert.equal(rig.onAttack(hit(name)), true);
    assert.equal(rig.onAttack(hit('punch_right')), false, 'do not queue a pending body move');
    assert.equal(rig.update(.01), null, 'windup cannot deal damage');
    let contacts = 0;
    for (let t = 0; t < .85; t += dt) {
      const contact = rig.update(dt);
      if (!contact) continue;
      contacts++;
      assert.equal(contact.event.name, name);
      assert(Number.isFinite(contact.point.x));
      combat.onPlayerAttack(contact.event, 100 + t * 1000);
    }
    assert.equal(contacts, 1);
    assert.equal(combat.npcHp, hpBefore - raw);
    assert.deepEqual(dealt.at(-1), {dmg:raw, zone, counter:false});
  }
  combat.onPlayerAttack(hit('kick_right'), 1600);
  combat.onPlayerAttack(hit('kick_right'), 1800);
  assert.equal(combat.npcHp, 0);
  assert.deepEqual(dealt.at(-1), {dmg:1, zone:'feet', counter:false});
}
assert.equal(ko, 4);

combat.startRound(0, 0, stage);
combat.update(2000);
combat.onPlayerDodge({ ...hit('dodge'), type:'gesture', payload:{direction:'right'} }, 2950);
combat.update(3080);
assert.equal(combat.playerHp, 120);
combat.onPlayerAttack(hit('kick_right'), 3140);
assert.deepEqual(dealt.at(-1), {dmg:24, zone:'feet', counter:true});
combat.onPlayerAttack(hit('kick_left'), 3600);
assert.deepEqual(dealt.at(-1), {dmg:16, zone:'feet', counter:false});
combat.startRound(0, 0, stage);
combat.update(2000);
combat.setPlayerGuard(true, 2500);
combat.update(3080);
assert.equal(combat.playerHp, 117);
assert.equal(received.at(-1), 3);
combat.setPlayerGuard(false, 3081);
combat.startRound(0, 0, stage);
combat.update(2000);
combat.update(3080);
assert.equal(combat.playerHp, 110);
assert.equal(received.at(-1), 10);
combat.startRound(0, 0, CAMPAIGN[4]);
combat.onPlayerAttack(hit('kick_left'), 100);
assert.equal(dealt.at(-1)?.dmg, 0, 'the stage shield still denies a kick');
assert.equal(combat.npcHp, CAMPAIGN[4].hp);
console.log('Body combat passed: 4 frame cadences, one contact/attack, fixed normal damage, 1.5x counter, guard, shield, and actual finishing HP.');

// Two independently recognized camera punches at a 200ms interval used to
// drop the second due to the .274s first jab animation. A safe chain can
// start only after first contact; it must never turn an early/stale pose
// read or a kick into a later extra hit.
const comboFighter=new PlayerFighter();
const bodyAt=(name:string,timestamp:number)=>({...hit(name),timestamp});
assert(comboFighter.onAttack(bodyAt('punch_left',1000)));
assert(!comboFighter.onAttack(bodyAt('punch_right',1001)));
let comboContacts:string[]=[];
for(let i=0;i<6;i++){const c=comboFighter.update(.033,true);if(c)comboContacts.push(c.event.name);}
assert.deepEqual(comboContacts,['punch_left']);
assert(!comboFighter.onAttack(bodyAt('punch_left',1200)),'same arm recovery is not chainable');
assert(!comboFighter.onAttack(bodyAt('kick_right',1200)),'leg action cannot interrupt punch recovery');
assert(!comboFighter.onAttack(bodyAt('punch_right',1050)),'stale camera events must not chain');
assert(comboFighter.onAttack(bodyAt('punch_right',1200)),'fresh opposite arm chains after first contact');
for(let i=0;i<20;i++){const c=comboFighter.update(.033,true);if(c)comboContacts.push(c.event.name);}
assert.deepEqual(comboContacts,['punch_left','punch_right']);
assert(comboFighter.onAttack(bodyAt('punch_left',2000)));
for(let i=0;i<6;i++)comboFighter.update(.033,true);
assert(comboFighter.onAttack(bodyAt('punch_right',2200)));
comboFighter.cancelInputActions();
for(let i=0;i<20;i++)assert.equal(comboFighter.update(.033,true),null,'camera cut clears chained attack');
console.log('BODY COMBO: opposite-hand post-contact chain, exactly two contacts, stale/same/leg/early rejection, hard pause clears second strike.');
for(let trial=1;trial<=100;trial++){
 comboFighter.reset();
 let seed=trial;
 const delta=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return .012+(seed/4294967296)*.034;};
 const side=trial%2?'left':'right',other=side==='left'?'right':'left';
 const first=trial%3===0?'punch':trial%3===1?'hook':'uppercut';
 const second=trial%2?'uppercut':'punch';
 assert(comboFighter.onAttack(bodyAt(first+'_'+side,1000)));
 const contacts:string[]=[];let elapsed=0,target=first==='punch'?.20:.235;
 const rig=(comboFighter as any).rig;
 while(elapsed<target-1e-6){
  const dt=Math.min(delta(),target-elapsed);elapsed+=dt;
  const c=comboFighter.update(dt,true);if(c)contacts.push(c.event.name);
 }
 assert.equal(contacts.length,1);
 const old=rig.gloves[side==='left'?0:1].position.clone();
 assert(comboFighter.onAttack(bodyAt(second+'_'+other,1000+target*1000)));
 assert.equal(comboFighter.update(.01,true),null);
 assert(rig.gloves[side==='left'?0:1].position.distanceTo(old)<.20,'recovering glove blends without snapping');
 for(let i=0;i<32;i++){
  const c=comboFighter.update(delta(),true);
  if(c)contacts.push(c.event.name);
  assert(rig.gloves.every((g:any)=>g.position.toArray().every(Number.isFinite)));
 }
 assert.deepEqual(contacts,[first+'_'+side,second+'_'+other]);
}
console.log('BODY COMBO: 100 varied-FPS left/right jab/hook/uppercut chains with finite, blended glove positions and exactly two contacts.');

// The browser source-PTS replay caught a real 80ms opposite-hand combo:
// the left jab was accepted but the independently confirmed right hook
// vanished before the first animation contact. Short single-event buffer;
// no guessed pose, same-side shot, leg, stale event or extra queued hit.
for(let trial=1;trial<=200;trial++){
 comboFighter.reset();
 let seed=trial;
 const delta=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return .008+(seed/4294967296)*.025;};
 const side=trial%2?'left':'right',other=side==='left'?'right':'left';
 const first=bodyAt('punch_'+side,1000),second=bodyAt('hook_'+other,1080);
 assert(comboFighter.onAttack(first));
 const contacts:string[]=[];
 let t=0;
 while(t<.08-1e-8){
  const dt=Math.min(delta(),.08-t);t+=dt;
  const c=comboFighter.update(dt,true);if(c)contacts.push(c.event.name);
 }
 assert.equal(contacts.length,0,'first contact not yet delivered');
 assert(!comboFighter.onAttack(bodyAt('hook_'+other,1050)),'stale or nearly simultaneous camera event');
 assert(!comboFighter.onAttack(bodyAt('punch_'+side,1080)),'same-side repeat');
 assert(!comboFighter.onAttack(bodyAt('kick_'+other,1080)),'no leg buffering');
 assert(comboFighter.onAttack(second),'independent early opposite hand admitted');
 assert(!comboFighter.onAttack(second),'duplicate cannot queue a second copy');
 assert(!comboFighter.onAttack(bodyAt('uppercut_'+other,1120)),'capacity one');
 for(let i=0;i<45;i++){
  const contact=comboFighter.update(delta(),true);
  if(contact)contacts.push(contact.event.name);
 }
 assert.deepEqual(contacts,[first.name,second.name],'each confirmed strike contacts once and in order');
 // Capture interruption before contact or while waiting cancels both.
 comboFighter.reset();
 assert(comboFighter.onAttack(first));comboFighter.update(.08,true);
 assert(comboFighter.onAttack(second));
 if(trial%2===0)comboFighter.update(.04,true); // first has contacted, second still reserved
 comboFighter.cancelInputActions();
 for(let i=0;i<25;i++)assert.equal(comboFighter.update(delta(),true),null,'no delayed contact after a hard pause');
}
console.log('FAST BODY COMBO: 200 mirrored variable-FPS 80ms real-inspired input pairs; exact contacts, bounded queue, duplicate/leg/stale rejection and hard-pause cancellation.');

// No backlog when an input would wait too long, or the virtual rendering
// clock is starved. The first valid contact is retained; the stale buffer
// cannot surface on a later frame.
comboFighter.reset();
assert(comboFighter.onAttack(bodyAt('hook_left',1000)));
comboFighter.update(.08,true);
assert(!comboFighter.onAttack(bodyAt('punch_right',1080)),'hook recovery would require more than the maximum wait');
comboFighter.reset();
assert(comboFighter.onAttack(bodyAt('punch_left',1000)));comboFighter.update(.08,true);
assert(!comboFighter.onAttack(bodyAt('hook_right',NaN)));
assert(comboFighter.onAttack(bodyAt('hook_right',1080)));
assert.equal(comboFighter.update(.20,true)?.event.name,'punch_left');
for(let i=0;i<20;i++)assert.equal(comboFighter.update(.033,true),null,'expired early combo cannot surface');
console.log('FAST BODY COMBO: excessive wait, nonfinite timestamp and buffer expiration rejected.');

comboFighter.reset();
assert(comboFighter.onAttack(bodyAt('punch_left',1000)));comboFighter.update(.08,true,true,1080);
assert(comboFighter.onAttack(bodyAt('hook_right',1080)));
const stalled=comboFighter.update(.05,true,true,1251); // clamped render dt, real input already expired
assert.equal(stalled?.event.name,'punch_left');
for(let i=0;i<20;i++)assert.equal(comboFighter.update(.033,true,true,1251+33*(i+1)),null);
console.log('FAST BODY COMBO: real capture-compatible clock expires buffer during a clamped rendering stall.');

// Equal-hand rapid repeat is exceptional only when the recognizer
// cites the exact previous accepted timestamp. The first contact stays
// authoritative and the glove remains connected; interrupted reservation
// cannot damage after readiness is revoked.
for(let i=0;i<100;i++){
 const f=new PlayerFighter();const side=i%2?'left':'right';
 const first=bodyAt('hook_'+side,1000),second=bodyAt('punch_'+side,1167);
 second.payload.fastRepeatOf=1000;
 assert(f.onAttack(first));
 const contacts:string[]=[];
 for(let k=0;k<5;k++){const c=f.update(.0334,true,true,1000+(k+1)*33.4);if(c)contacts.push(c.event.name);}
 assert.deepEqual(contacts,[first.name]);
 assert(!f.onAttack({...second,payload:{...second.payload,fastRepeatOf:999}}),'stale evidence cannot authorize same hand');
 assert(f.onAttack(second),'independently measured second pulse can wait for contact recovery');
 assert(!f.onAttack(second),'no duplicate buffer');
 if(i%5===0){f.cancelInputActions();for(let k=0;k<15;k++)assert.equal(f.update(.02,true),null);}
 else{
  for(let k=0;k<20;k++){const c=f.update(.02,true,true,1167+(k+1)*20);if(c)contacts.push(c.event.name);}
  assert.deepEqual(contacts,[first.name,second.name]);
 }
}
console.log('Proven same-hand animation: 100 independent synthetic admission/expiration trials.');
