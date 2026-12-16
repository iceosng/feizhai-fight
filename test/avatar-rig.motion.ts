import assert from 'node:assert/strict';
import { Bone, Mesh, Vector3 } from 'three';
import { Combat, moveBaseDamage } from '../src/games/fat-fighter/Combat';
import { heroAppearance, growthLevel } from '../src/games/fat-fighter/HeroGrowth';
import { CAMPAIGN, readProgress, stampStage } from '../src/games/fat-fighter/Campaign';
import { type BoxerModel } from '../src/games/fat-fighter/characters/BoxerModel';
import { PlayerFighter } from '../src/games/fat-fighter/fighters/PlayerFighter';
import type { GameEvent } from '../src/core/types';

const rigOf = (fighter: PlayerFighter) => (fighter as unknown as { rig: BoxerModel }).rig;
const same = (a: Vector3, b: Vector3, message: string) => assert.ok(a.distanceTo(b) < 1e-6, message);
const socket = { wrist: new Vector3(0, -.13, -.009), ankle: new Vector3(0, .16, .022) };
const names = ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle'] as const;
const chain = (rig: BoxerModel, side: -1 | 1) => names.map(name => {
  const joint = rig.body.getObjectByName(`${name}-${side}`);
  assert(joint instanceof Bone, `${name} bone exists`);
  return joint;
});

let frames = 0;
function audit(a: BoxerModel, b: BoxerModel, baseline: Bone[][]) {
  a.root.updateMatrixWorld(true);
  b.root.updateMatrixWorld(true);
  for (const [i, side] of ([-1, 1] as const).entries()) {
    const joints = chain(b, side);
    const matching = chain(a, side);
    assert(joints.every((joint, j) => joint === baseline[i][j]), 'variant must not replace a bone instance');
    const [shoulder, elbow, wrist, hip, knee, ankle] = joints;
    assert(elbow.parent === shoulder && wrist.parent === elbow && knee.parent === hip && ankle.parent === knee);
    const glove = b.gloves[i], foot = b.feet[i];
    const wristWorld = wrist.getWorldPosition(new Vector3()), ankleWorld = ankle.getWorldPosition(new Vector3());
    same(wristWorld, glove.localToWorld(socket.wrist.clone()), 'glove cuff follows wrist');
    same(ankleWorld, foot.localToWorld(socket.ankle.clone()), 'shoe follows ankle');
    assert(wrist.children[0]?.children.length > 0 && ankle.children[0]?.children.length > 0,
      'wrist and ankle have attached visual meshes');
    same(wrist.children[0].localToWorld(new Vector3(.1,.15,.2)), glove.localToWorld(new Vector3(.1,.15,.2)),
      'visual glove uses the actual contact transform');
    same(ankle.children[0].localToWorld(new Vector3(.1,.15,.2)), foot.localToWorld(new Vector3(.1,.15,.2)),
      'visual shoe uses the actual contact transform');
    const padding = wrist.getObjectByName('hero-glove-silhouette');
    const sole = ankle.getObjectByName('hero-shoe-silhouette');
    assert(padding && sole && padding.scale.x < 1 && sole.scale.z < 1,'only visible glove and shoe volume is reduced');
    same(padding.localToWorld(socket.wrist.clone()),wristWorld,'visible glove cuff remains fixed around wrist');
    same(sole.localToWorld(socket.ankle.clone()),ankleWorld,'visible shoe opening stays at ankle');
    for (const [kind,end] of [['arm',wristWorld],['leg',ankleWorld]] as const) {
      const sleeve=b.body.getObjectByName(`smooth-${kind}-${side}`);
      assert(sleeve instanceof Mesh);
      const p=sleeve.geometry.getAttribute('position'), ring=16;
      const center=new Vector3();
      for(let j=p.count-ring;j<p.count;j++)center.add(new Vector3().fromBufferAttribute(p,j));
      sleeve.localToWorld(center.multiplyScalar(1/ring));
      assert(center.distanceTo(end)<1e-6,`continuous ${kind} ends on its mechanical joint`);
      for(const index of [0,ring*9,p.count-ring]){
        const across=new Vector3().fromBufferAttribute(p,index).distanceTo(new Vector3().fromBufferAttribute(p,index+ring/2));
        assert(across>.14&&across<.37,'continuous mesh has no collapsed joint ring');
      }
    }
    for (const [j,joint] of joints.entries()) same(joint.getWorldPosition(new Vector3()),
      matching[j].getWorldPosition(new Vector3()), `${joint.name}: unchanged animation trajectory`);
  }
  frames++;
}

const ignore = () => {};
const combat = () => {
  const impacts: { damage:number; zone:string; counter:boolean }[] = [];
  const rules = new Combat({
    onNpcDamage: (damage, _isCrit, _text, counter, zone) => impacts.push({ damage, zone, counter }),
    onPlayerDamage: ignore, onPlayerDodge: ignore, onPlayerBlock: ignore, onNpcTelegraph: ignore,
    onNpcStrike: ignore, onNpcInterrupted: ignore, onNpcAttackLand: ignore, onNpcMiss: ignore,
    onCombo: ignore, onKO: ignore, onDialogue: ignore,
  });
  rules.startRound(0, 0, CAMPAIGN[0]);
  return {rules, impacts};
};
const pair = (growth: number) => {
  const a = new PlayerFighter(), b = new PlayerFighter();
  const old = rigOf(a), changed = rigOf(b);
  a.setGrowth(growth, growth ? 'cool' : 'original', true);
  b.setGrowth(growth, growth ? 'cool' : 'original', true);
  const bones = ([-1,1] as const).map(side=>chain(changed,side));
  b.setAvatar('xiaoman');
  const hair = changed.head.getObjectByName('xiaoman-hair');
  assert(hair?.visible && hair.children.length > 0, 'female hair geometry is visible and not just a palette');
  assert(!old.head.getObjectByName('xiaoman-hair')?.visible, 'default original does not display female geometry');
  for (const rig of [old,changed]) {
    const smile=rig.head.getObjectByName('hero-reference-smile');
    assert(smile && !rig.head.getObjectByName('animated-open-grin'),'each hero has a sculpted reference smile and no legacy mouth block');
    rig.expression(0, 1);
    assert(!smile.visible && rig.head.getObjectByName('hero-closed-grimace')?.visible,'hit reaction closes the smile');
    rig.expression(0, 0);
    assert(smile.visible && rig.head.scale.x < 1.13,'soft head proportions remain at rest');
  }
  return {a,b,old,changed,bones,hair};
};


// A first clear produces exactly one small visual step, not a time- or replay-based change.
let progress=readProgress(null);
for(let i=0;i<CAMPAIGN.length;i++){
  const before=heroAppearance(growthLevel(progress),'original');
  assert.equal(before.phase,i);
  assert.equal(stampStage(progress, i+1),progress,'locked levels do not change appearance');
  const won=stampStage(progress,i);
  const after=heroAppearance(growthLevel(won),'original');
  assert.equal(after.phase,i+1);
  assert(after.silhouette < before.silhouette && before.silhouette-after.silhouette < .025);
  assert(after.posture > before.posture && after.posture-before.posture < .02);
  assert(after.depth < before.depth && after.slouch < before.slouch);
  assert.equal(stampStage(won,i),won,'replay cannot grow again');
  progress=won;
}
assert(progress.cleared && growthLevel(progress)===21);
console.log('APPEARANCE PROGRESSION: 21 small first-clear steps; no change for replay or locked stage.');
let strikes = 0;
for (const growth of [0,21]) for (const dt of [1/120,1/30,.09]) {
  for (const side of ['left','right']) for (const move of ['punch','hook','uppercut','body','kick','knee','slash']) {
    const {a,b,old,changed,bones,hair} = pair(growth);
    const aCombat = combat(), bCombat = combat();
    const event: GameEvent = {
      name: `${move}_${side}`, type:'attack', confidence:1, humanId:'player', payload:{side,input:'body'}, timestamp:0,
    };
    a.onAttack(event);
    b.onAttack(event);
    for (let t=0,i=0; t<.8; t+=dt,i++) {
      // A true mid-animation toggle checks internal references, not simply two independent meshes.
      if (i === 1) { b.setAvatar('original'); assert.equal(hair.visible,false); }
      if (i === 2) {
        b.setAvatar('xiaoman');
        assert.equal(hair.visible,true);
        assert.equal(changed.head.getObjectByName('xiaoman-hair'),hair,'switching reuses variant geometry');
      }
      const hitA = a.update(dt), hitB = b.update(dt);
      audit(old, changed, bones);
      assert.equal(Boolean(hitA),Boolean(hitB), 'contact occurs on the same frame');
      if (hitA && hitB) {
        same(hitA.point, hitB.point, 'matched world-space contact point');
        assert.equal(hitA.beforeFrameEnd,hitB.beforeFrameEnd,'same within-frame contact time');
        aCombat.rules.onPlayerAttack(hitA.event,(t+dt-hitA.beforeFrameEnd)*1000);
        bCombat.rules.onPlayerAttack(hitB.event,(t+dt-hitB.beforeFrameEnd)*1000);
      }
    }
    assert.equal(aCombat.impacts.length,1, 'exactly one physical HP hit');
    assert.deepEqual(bCombat.impacts,aCombat.impacts,'same damage, hit zone, and counter eligibility');
    assert.equal(bCombat.rules.npcMaxHp - bCombat.rules.npcHp, moveBaseDamage(event.name,true));
    strikes++;
  }
  const {a,b,old,changed,bones} = pair(growth);
  const tick = (count: number) => {
    for (let i=0;i<count;i++) {
      a.update(dt); b.update(dt);
      same(a.model.position,b.model.position,'same ring position');
      assert.equal(a.footworkOffset,b.footworkOffset);
      audit(old,changed,bones);
    }
  };
  a.setGuard(true); b.setGuard(true); tick(15);
  a.setGuard(false); b.setGuard(false);
  a.setWalk(-1); b.setWalk(-1); tick(24);
  assert(a.footworkOffset < 0, 'explicit lateral input moves');
  a.setWalk(0); b.setWalk(0);
  a.setBodyWalk(1); b.setBodyWalk(1); tick(16);
  a.setBodyWalk(0); b.setBodyWalk(0);
  a.onDodge('up'); b.onDodge('up'); tick(12);
}
console.log(`AVATAR PARITY: ${strikes} actual combat contacts; ${frames} paired frames (120/30/11fps), same bones, sockets, guard, footwork and jump.`);
