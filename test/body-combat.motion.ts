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
