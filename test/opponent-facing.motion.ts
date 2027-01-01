import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import type { GameEvent } from '../src/core/types';
import { PlayerFighter } from '../src/games/fat-fighter/fighters/PlayerFighter';
import { FatGuy } from '../src/games/fat-fighter/characters/FatGuy';

const arena = new Scene();
const forward = new Vector3(0, 0, 1);
const player = new PlayerFighter(); player.init(arena);
const boss = new FatGuy(); boss.init(arena);
assert(forward.clone().applyQuaternion(player.model.quaternion).x > .999);
assert(forward.clone().applyQuaternion(boss.model.quaternion).x < -.999);

const action = (name:string):GameEvent => ({type:'attack',name,humanId:'player',timestamp:0,confidence:1,payload:{}});
const targetDepth = .20;
for (const name of ['punch_left','punch_right','uppercut_left','uppercut_right','kick_left','kick_right']) {
  player.reset(); player.setStrikeTargetDepth(targetDepth);
  assert(player.onAttack(action(name)));
  const contacts=[];
  for(let i=0;i<40;i++) {
    const hit=player.update(1/60);
    if(hit)contacts.push(hit);
  }
  assert.equal(contacts.length,1,name);
  assert.equal(contacts[0].event.name,name);
  assert(contacts[0].point.x > .7,name+' projects toward the opponent');
  assert(Math.abs(contacts[0].point.z-targetDepth)<.48, name+' reaches the opponent depth');
}
// An opponent's sidestep after wind-up cannot drag a punch across the lane.
player.reset(); player.setStrikeTargetDepth(.30);
assert(player.onAttack(action('punch_left')));
player.update(.075);
player.setStrikeTargetDepth(-.40);
const locked=player.update(.044);
assert(locked && Math.abs(locked.point.z-.30)<.12);
player.update(.4);
assert(player.onAttack(action('punch_left')));
const aimedAgain=player.update(.13);
assert(aimedAgain && Math.abs(aimedAgain.point.z+.40)<.12);

boss.setStrikeTargetDepth(.22);
boss.onTelegraph(600); boss.onAttack();
assert(boss.strikePoint().x < .05);
assert(Math.abs(boss.strikePoint().z-.22)<.25);

player.reset();
player.setGuard(true); player.update(.2);
assert(forward.clone().applyQuaternion(player.model.quaternion).x > .99);
assert(player.model.position.z===0);
player.setGuard(false);
player.onDodge('right'); player.update(.06);
assert(player.model.position.z<-.2);
assert(forward.clone().applyQuaternion(player.model.quaternion).dot(new Vector3(1,0,0))>.98);
player.update(.4);
assert(Math.abs(player.model.position.z)<.01);

player.onAttack(action('knee_left')); for(let i=0;i<20;i++)player.update(1/60);
player.onKO(); player.update(.8); player.reset();
assert(forward.clone().applyQuaternion(player.model.quaternion).x>.999);
player.setPortrait(true); player.update(.1);
assert(forward.clone().applyQuaternion(player.model.quaternion).z>.98, 'portrait still faces the viewer');
console.log('Arena-facing geometry: opposing lane, both punch/kick sides, target depth, NPC strike, guard/dodge, KO reset and viewer-facing portrait.');
