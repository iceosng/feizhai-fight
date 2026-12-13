import assert from 'node:assert/strict';
import { Bone, Vector3 } from 'three';
import type { GameEvent } from '../src/core/types';
import { type BoxerModel } from '../src/games/fat-fighter/characters/BoxerModel';
import { PlayerFighter } from '../src/games/fat-fighter/fighters/PlayerFighter';

const rigOf = (p: PlayerFighter) => (p as unknown as { rig: BoxerModel }).rig;
const expectClose = (a: Vector3, b: Vector3) => assert.ok(a.distanceTo(b) < 1e-6, `${a.toArray()} != ${b.toArray()}`);
let frames = 0;
const audit = (rig: BoxerModel) => {
  assert(rig.body instanceof Bone);
  assert(rig.head instanceof Bone);
  rig.root.updateMatrixWorld(true);
  for (const [i, side] of [-1, 1].entries()) {
    const get = (name: string) => rig.body.getObjectByName(`${name}-${side}`)!;
    const shoulder = get('shoulder'), elbow = get('elbow'), wrist = get('wrist');
    const hip = get('hip'), knee = get('knee'), ankle = get('ankle');
    assert(shoulder instanceof Bone && elbow instanceof Bone && wrist instanceof Bone);
    assert(hip instanceof Bone && knee instanceof Bone && ankle instanceof Bone);
    assert(elbow.parent === shoulder && wrist.parent === elbow);
    assert(knee.parent === hip && ankle.parent === knee);
    expectClose(wrist.getWorldPosition(new Vector3()), rig.gloves[i].localToWorld(new Vector3(0,-.130,-.009)));
    expectClose(ankle.getWorldPosition(new Vector3()), rig.feet[i].localToWorld(new Vector3(0,.16,.022)));
    // Visible glove and shoe transform must agree with the contact target, not just have a nearby parent.
    expectClose(wrist.children[0].localToWorld(new Vector3(.1,.15,.2)), rig.gloves[i].localToWorld(new Vector3(.1,.15,.2)));
    expectClose(ankle.children[0].localToWorld(new Vector3(.1,.15,.2)), rig.feet[i].localToWorld(new Vector3(.1,.15,.2)));
  }
  frames++;
};

const attack = (name: string): GameEvent => ({ name, type:'attack', confidence:1, humanId:'player', payload:{}, timestamp:0 });
for (const dt of [1/120,1/60,1/30,.09]) {
  for (const side of ['left','right']) {
    const contact = new Map<string,Vector3>();
    for (const move of ['punch','hook','uppercut','body','kick','knee','slash']) {
      const p = new PlayerFighter();
      p.onAttack(attack(`${move}_${side}`));
      const hits = [];
      for (let t=0;t<.8;t+=dt) {
        const hit = p.update(dt);
        if (hit) hits.push(hit);
        audit(rigOf(p));
      }
      assert.equal(hits.length,1);
      contact.set(move, hits[0].point);
    }
    assert(contact.get('hook')!.distanceTo(contact.get('punch')!)>.19);
    assert(contact.get('uppercut')!.y-contact.get('punch')!.y>.3);
  }
  const p = new PlayerFighter(), rig = rigOf(p);
  p.setGrowth(21,'cool',true);
  p.setGuard(true);
  for(let i=0;i<30;i++){p.update(dt);audit(rig);}
  p.setGuard(false);
  p.setWalk(-1);
  for(let i=0;i<30;i++){p.update(dt);audit(rig);}
  p.setWalk(0);
  p.onDodge('up');
  for(let i=0;i<30;i++){p.update(dt);audit(rig);}
  p.onKO();
  for(let i=0;i<30;i++){p.update(dt);audit(rig);}
}
console.log(`BONED FIGHTER: ${frames} frames; exact glove and shoe sockets across attacks, guard, walking, jumping and KO`);
