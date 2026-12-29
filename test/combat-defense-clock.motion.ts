import assert from 'node:assert/strict';
import { Combat } from '../src/games/fat-fighter/Combat';
import { CAMPAIGN } from '../src/games/fat-fighter/Campaign';
import type { GameEvent } from '../src/core/types';

const stage = CAMPAIGN[0];
const start = 2000;
const impact = start + stage.beats[0].duration;
function fight() {
  const outcomes: string[] = [];
  const combat = new Combat({
    onPlayerDamage(d){outcomes.push('chip:'+d);},
    onNpcDamage(){}, onPlayerDodge(){}, onPlayerBlock(){outcomes.push('guard');},
    onNpcTelegraph(){}, onNpcStrike(){}, onNpcInterrupted(){},
    onNpcAttackLand(d){outcomes.push('hit:'+d);}, onNpcMiss(){outcomes.push('dodge');},
    onPlayerParry(){outcomes.push('parry');}, onCombo(){}, onKO(){}, onDialogue(){}
  });
  combat.setBodyMode(true);
  combat.startRound(0,0,stage);
  combat.update(start);
  return {combat,outcomes};
}
function dodge(direction:string): GameEvent {
  return { name:'dodge',type:'gesture',confidence:1,humanId:'test',timestamp:0,payload:{direction} };
}
function guardAtContact(frameAt:number, lateInput=false) {
  const {combat,outcomes}=fight();
  combat.setPlayerGuard(true,impact-200);
  combat.setPlayerGuard(false,impact+50);
  if(lateInput)combat.setPlayerGuard(true,impact+2000);
  combat.update(frameAt);
  return {hp:combat.playerHp,outcomes};
}
const reference=guardAtContact(impact+50);
assert.deepEqual(reference.outcomes,['guard','chip:'+Math.round(stage.beats[0].damage*.3)]);
assert.deepEqual(guardAtContact(impact+2000),reference,'late update must not erase completed guard interval covering contact');
assert.deepEqual(guardAtContact(impact+2050,true),reference,'later guard transition must not prune history of pending contact');

{
  const {combat,outcomes}=fight();
  combat.onPlayerDodge(dodge(stage.beats[0].direction),impact-200);
  combat.onPlayerDodge(dodge(stage.beats[0].direction),impact+2000);
  combat.update(impact+2100);
  assert.equal(combat.playerHp,120);
  assert.deepEqual(outcomes,['dodge'],'later input must retain matching historical dodge but not defend the past by itself');
}
{
  const {combat,outcomes}=fight();
  combat.onPlayerDodge(dodge(stage.beats[0].direction),impact+1);
  combat.update(impact+25);
  assert.deepEqual(outcomes,['hit:'+stage.beats[0].damage],'future dodge does not protect old contact');
}
{
  const {combat,outcomes}=fight();
  // Events are delivered on/off/on, but the last timestamp estimate is
  // earlier than the preceding release: it must not retroactively cover contact.
  combat.setPlayerGuard(true,impact-400);
  combat.setPlayerGuard(false,impact-20);
  combat.setPlayerGuard(true,impact-80);
  // First example still legitimately covers impact (latest hold starts before impact).
  combat.update(impact);
  assert.deepEqual(outcomes,['parry']);
}
{
  const {combat,outcomes}=fight();
  combat.setPlayerGuard(true,impact-400);
  combat.setPlayerGuard(false,impact+20);
  combat.setPlayerGuard(true,impact-80);
  combat.update(impact+30);
  // Original hold legitimately blocks. The newly pressed hold happened
  // after contact and cannot turn that past block into a late parry.
  assert.deepEqual(outcomes,['guard','chip:'+Math.round(stage.beats[0].damage*.3)]);
}
{
  const {combat,outcomes}=fight();
  combat.setPlayerGuard(true,NaN);
  combat.setPlayerGuard(true,impact-90);
  combat.update(impact);
  assert.deepEqual(outcomes,['parry'],'malformed timestamp must not poison later valid state');
}
console.log('COMBAT DEFENSE CLOCK PASS: delayed frame/input history, exact contact, monotonic held transitions and malformed timestamp');

// Deterministic boundary matrix: vary defense start / release / late frame
// independently. Compare against direct closed-open interval semantics.
let seed=0x98ac731;
const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const pick=(a:number[])=>a[Math.floor(random()*a.length)];
for(let i=0;i<1000;i++){
  const {combat,outcomes}=fight();
  const press=impact+pick([-500,-351,-350,-116,-115,-1,0,1,50]);
  const release=press+pick([0,1,19,100,350,500,1000]);
  const dodgeAt=impact+pick([-500,-351,-350,-1,0,1,50]);
  const direction=random()<.5?stage.beats[0].direction:'left';
  combat.setPlayerGuard(true,press);
  combat.setPlayerGuard(false,release);
  combat.onPlayerDodge(dodge(direction),dodgeAt);
  const held=press<=impact && impact<release;
  const evade=dodgeAt<=impact && impact-dodgeAt<=350 && direction===stage.beats[0].direction;
  const parry=held && impact-press<=115;
  const expected=evade?['dodge']:parry?['parry']:held
    ? ['guard','chip:'+Math.round(stage.beats[0].damage*.3)] : ['hit:'+stage.beats[0].damage];
  const late=Math.max(impact,release,dodgeAt)+pick([0,10,50,1000,2600,5000]);
  combat.update(late);
  assert.deepEqual(outcomes,expected, `boundary matrix case ${i}`);
}
console.log('COMBAT DEFENSE CLOCK MATRIX PASS: 1000 seeded timing/boundary cases');
