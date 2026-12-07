import assert from 'node:assert/strict';
import type { Object3D, Vector3 } from 'three';
import type { GameEvent } from '../src/core/types';
import { PlayerFighter } from '../src/games/fat-fighter/fighters/PlayerFighter';

const attack = (name: string): GameEvent =>
  ({ type: 'attack', name, humanId: 'player', confidence: 1, payload: {}, timestamp: 0 });

function contact(name: string, step: number) {
  const fighter = new PlayerFighter();
  fighter.reset();
  fighter.onAttack(attack(name));
  const hits = [];
  for (let t = 0; t < 0.84; t += step) {
    const hit = fighter.update(step);
    if (hit) hits.push(hit);
  }
  assert.equal(hits.length, 1, name + ' must hit exactly once');
  assert.equal(hits[0].event.name, name);
  return hits[0].point;
}

for (const side of ['left', 'right']) {
  const jab = contact('punch_' + side, 1 / 60);
  const uppercut = contact('uppercut_' + side, 1 / 60);
  assert.ok(uppercut.y > jab.y + 0.30, 'uppercut contact is visibly above a jab');
  assert.ok(Math.abs(uppercut.x - jab.x) < 0.25, 'uppercut should reach the rival, not fall behind the jab');
  assert.ok(jab.distanceTo(contact('punch_' + side, 0.40)) < 0.10,
    'a slow frame uses the contact pose, not the recovered pose');
}

const fighter = new PlayerFighter();
fighter.reset();
const spawn = fighter.model.position.clone();
const gloves = (fighter as unknown as { rig: { gloves: Object3D[]; gloveRest: Vector3[] } }).rig;
fighter.setGuard(true);
fighter.update(0.15);
assert.ok(gloves.gloves.every((glove, i) => glove.position.y - gloves.gloveRest[i].y > 0.22), 'guard raises both hands');
fighter.setGuard(false);
fighter.update(0.25);
assert.ok(gloves.gloves.every((glove, i) => Math.abs(glove.position.y - gloves.gloveRest[i].y) < 0.06), 'gloves return to rest');

fighter.onDodge('down');
fighter.update(0.06);
assert.ok(fighter.model.position.y < spawn.y - 0.10, 'duck lowers the fighter');
assert.equal(fighter.model.position.z, spawn.z, 'duck does not sidestep');
fighter.onDodge('up');
fighter.update(0.16);
assert.ok(fighter.model.position.y > spawn.y + 0.17, 'jump visually rises rather than ducking');
assert.equal(fighter.model.position.z, spawn.z, 'jump does not sidestep');
fighter.onDodge('right');
fighter.update(0.06);
assert.ok(fighter.model.position.z < spawn.z - 0.2, 'lateral dodge moves sideways');

fighter.onAttack(attack('punch_left'));
fighter.onAttack(attack('uppercut_right'));
fighter.onBlock();
fighter.update(0.01);
fighter.cancelInputActions();
assert.equal(fighter.update(0.33), null);
assert.equal(fighter.update(0.33), null, 'cancellation clears the queued attack too');
assert.ok(fighter.model.position.distanceTo(spawn) < 0.04, 'cancelled input returns to neutral');
assert.ok(gloves.gloves.every((glove, i) => Math.abs(glove.position.y - gloves.gloveRest[i].y) < 0.06),
  'cancelled input clears residual guard pose');

const order = [];
fighter.onAttack(attack('punch_left'));
fighter.onAttack(attack('uppercut_right'));
for (let i = 0; i < 60; i++) {
  const hit = fighter.update(1 / 60);
  if (hit) order.push(hit.event.name);
}
assert.deepEqual(order, ['punch_left', 'uppercut_right'], 'queued moves still hit once and in order');
console.log('OK: jab and uppercut contact, low FPS, guard release, side dodge, duck, hop, cancel and queue');
