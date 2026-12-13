import assert from 'node:assert/strict';
import { CAMPAIGN, type Stage } from '../src/games/fat-fighter/Campaign';
import { Combat, type HealthChange } from '../src/games/fat-fighter/Combat';
import type { GameEvent } from '../src/core/types';

Math.random = () => .9;
const move = (name:string, direction?: string):GameEvent=>({
  name, type:direction?'gesture':'attack', humanId:'player', timestamp:0, confidence:.99, payload:{direction,input:'body'}
});
function game(stage:Stage, start=0) {
  const ledger:HealthChange[]=[];
  const ko:string[]=[];
  const denied:string[]=[];
  const combat = new Combat({
    onHealthChange(change){ledger.push(change);assert.equal(change.after-change.before, change.delta);
      assert(change.after >= 0 && change.after <= change.max);},
    onNpcDamage(dmg,_crit,msg){if(!dmg)denied.push(msg);},
    onKO(side){ko.push(side);},
    onPlayerDamage(){},onPlayerDodge(){},onPlayerBlock(){},onNpcTelegraph(){},onNpcStrike(){},
    onNpcInterrupted(){},onNpcAttackLand(){},onNpcMiss(){},onCombo(){},onDialogue(){}
  });
  combat.setBodyMode(true);
  const index=CAMPAIGN.findIndex(s=>s.id===stage.id);
  combat.startRound(index,start,stage);
  const hit=(name:string,t:number)=>combat.onPlayerAttack(move(name), start+t);
  const tick=(t:number)=>combat.update(start+t);
  return {ledger,ko,denied,combat,hit,tick};
}

const deniedInitially=new Set(['patience','guard','spare','manual','warmup']);
for(const stage of CAMPAIGN){
  const firstDamage=stage.beats.find(b=>!b.fake)!.damage;
  const t=game(stage,20000);
  assert.equal(t.combat.playerHp,120);
  assert.equal(t.combat.npcHp,stage.hp);
  t.hit('punch_left',300);
  const initial = stage.hp-(deniedInitially.has(stage.rule)?0:8);
  assert.equal(t.combat.npcHp,initial,stage.name);
  for(let time=2000;time<=3500 && t.combat.playerHp===120;time+=10)t.tick(time);
  assert.equal(t.combat.playerHp,120-firstDamage,stage.name);
  assert.equal(t.combat.npcHp, stage.rule==='heal'?stage.hp:initial,stage.name);
  for(let time=3510;time<=62000 && t.combat.isActive();time+=10)t.tick(time);
  assert.deepEqual(t.ko,['player'],stage.name);
  assert.equal(t.combat.playerHp,0);
  t.combat.startRound(CAMPAIGN.indexOf(stage),83000,stage);
  assert.equal(t.combat.playerHp,120);
  assert.equal(t.combat.npcHp,stage.hp);
}
{
  const t=game(CAMPAIGN[13]);
  t.hit('kick_left',400); t.hit('punch_right',3000);
  assert.equal(t.ledger.at(-1)?.delta,-8,'no stale stamp after 2 seconds');
  t.hit('kick_right',3300);
  assert.equal(t.ledger.at(-1)?.delta,-22,'genuine continued alternating attack adds 35%');
  t.tick(3300);t.tick(4200); // NPC lands an uncontested hit.
  t.hit('punch_left',4250);
  assert.equal(t.ledger.at(-1)?.delta,-8,'taking a hit breaks chain bonus');
}
{
  const t=game(CAMPAIGN[1]);
  t.hit('kick_left',150);
  t.tick(2000);t.tick(3070);
  assert.deepEqual(t.ledger.slice(-2).map(h=>[h.side,h.delta]),[['npc',12],['player',-14]]);
}
{
  const t=game(CAMPAIGN[12]); t.hit('punch_left',250);
  t.tick(4249);
  assert.equal(t.combat.npcHp,86);
  t.tick(4250);assert.equal(t.combat.npcHp,92);
  t.tick(5950);assert.equal(t.combat.npcHp,94,'healing cannot exceed cap');
  assert.deepEqual(t.ledger.filter(h=>h.side==='npc').map(h=>h.delta),[-8,6,2]);
}
{
  const t=game(CAMPAIGN[9]);
  for(const at of [150,500,850])t.hit('punch_left',at);
  assert.deepEqual(t.ledger.map(h=>[h.side,h.delta]),[['npc',-8],['npc',-8],['player',-9]]);
}
{
  // Use a rapid two-hit beat schedule to reproduce an overlapping counter window.
  const origin=CAMPAIGN[17];
  const t=game({...origin,rule:'classic',interval:100,beats:[
    {...origin.beats[0],duration:600,recovery:1400},
    {...origin.beats[1],duration:650}
  ]});
  t.tick(2000); t.combat.onPlayerDodge(move('dodge','right'),2450);t.tick(2600);
  assert(t.combat.counterRemaining()>0);
  t.tick(2750);t.tick(3400);
  assert.equal(t.combat.counterRemaining(),0);
  t.hit('kick_right',3450);
  assert.equal(t.ledger.at(-1)?.delta,-16,'ordinary damage after counter interrupted');
}
{
  const t=game(CAMPAIGN[2]);
  t.hit('punch_left',300);
  assert.equal(t.combat.npcHp,48);
  t.tick(2000);t.combat.setPlayerGuard(true,2150);t.tick(2997);
  assert.equal(t.combat.opponentCue()?.title,'护盾暂开');
  t.hit('punch_right',3150);
  assert.equal(t.combat.npcHp,36);
  assert.equal(t.combat.opponentCue()?.detail,'只接受左直拳');
  t.hit('punch_right',3300);
  assert.equal(t.combat.npcHp,36,'wrong follow-up does not hit or consume the opening');
  assert.match(t.denied.at(-1)!,/追击要换手.*左直拳/);
  t.hit('punch_left',3500);
  assert(t.combat.npcHp<36);
  assert.equal(t.combat.opponentCue()?.tone,'shield');
}
{
  const t=game(CAMPAIGN[10]);
  t.tick(2000); t.combat.onPlayerDodge(move('dodge','right'),2700); t.tick(2940);
  assert.equal(t.combat.playerHp,120,'dodge still defends');
  assert.equal(t.combat.opponentCue()?.tone,'shield','dodge does not open the gate');
  t.hit('punch_left',3150);
  assert.equal(t.combat.npcHp,84);
  for(let time=3200;time<=8500&&t.combat.opponentCue()?.tone!=='open';time+=20){
    t.combat.setPlayerGuard(true,time);
    t.tick(time);
  }
  assert.equal(t.combat.opponentCue()?.title,'已破盾');
  t.hit('punch_right',8800);
  assert(t.combat.npcHp<84,'guard breaks the shield for the rest of the round');
}
console.log('HEALTH_CAMPAIGN PASS: 21/21 starting HP, first hit, first opponent hit, KO and retry; healing, trap, chained bonuses and interruption.');
