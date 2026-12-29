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
