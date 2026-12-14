import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import type { GameEvent } from '../src/core/types';
import { createBoxer, type BoxerModel } from '../src/games/fat-fighter/characters/BoxerModel';
import { gaitStep, poseExplorationHero } from '../src/games/fat-fighter/characters/HeroPose';
import { PlayerFighter } from '../src/games/fat-fighter/fighters/PlayerFighter';

const fighter=new PlayerFighter(), rig=(fighter as unknown as {rig:BoxerModel}).rig;
const avatar=createBoxer('player');
const v0=new Vector3(),v1=new Vector3();
const links=(r:BoxerModel)=>[-1,1].map(side=>({wrist:r.body.getObjectByName('wrist-'+side)!,
  ankle:r.body.getObjectByName('ankle-'+side)!}));
const fightLinks=links(rig),mapLinks=links(avatar);
const cuff=new Vector3(0,-.13,-.009),ankle=new Vector3(0,.16,.022);
let frames=0;
function audit(r:BoxerModel, skeleton: ReturnType<typeof links>) {
  r.root.updateMatrixWorld(true);
  for(let i=0;i<2;i++){
    const {wrist,ankle:joint}=skeleton[i];
    assert(wrist.getWorldPosition(v0).distanceTo(r.gloves[i].localToWorld(v1.copy(cuff)))<1e-6);
    assert(joint.getWorldPosition(v0).distanceTo(r.feet[i].localToWorld(v1.copy(ankle)))<1e-6);
    for(const node of [wrist,wrist.parent!,wrist.parent!.parent!,joint,joint.parent!,joint.parent!.parent!]){
      assert(Number.isFinite(node.quaternion.lengthSq()));
      assert(node.position.length()<3,'joint must remain near the silhouette');
    }
  }
  frames++;
}

let seed=0x42ee2349;
const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
const dt=()=>random()<.018?.102:.008+random()*.044;
const attack=(name:string):GameEvent=>({name,type:'attack',confidence:1,humanId:'player',payload:{},timestamp:0});
const attacks=['punch','hook','uppercut','body','kick','knee','slash'].flatMap(move=>['left','right'].map(side=>move+'_'+side))
  .concat(['clap_left','spread_right','circle_left','stab']);
for(const name of attacks){
  for(let i=0;i<100;i++){
    fighter.reset();
    fighter.setGrowth(i%22,['original','cool','bright'][i%3] as 'original'|'cool'|'bright',true);
    assert(fighter.onAttack(attack(name)));
    let hits=0;
    for(let time=0;time<.82;){
      const step=dt(), hit=fighter.update(step);
      time+=step;
      if (hit){hits++;assert.equal(hit.event.name,name);assert(Number.isFinite(hit.point.lengthSq()));}
      audit(rig,fightLinks);
    }
    assert.equal(hits,1,name);
  }
}
for(const action of ['guard','left','right','down','up','walk','hurt','ko','win'] as const){
  for(let i=0;i<100;i++){
    fighter.reset();
    if(action==='guard')fighter.setGuard(true);
    else if(action==='walk')fighter.setWalk(i%2?-1:1);
    else if(action==='hurt')fighter.onHurt();
    else if(action==='ko')fighter.onKO();
    else if(action==='win')fighter.onVictory();
    else fighter.onDodge(action);
    for(let time=0;time<.8;){
      const step=dt();time+=step;
      fighter.update(step);audit(rig,fightLinks);
    }
  }
}
for(const mode of ['walk','run','jump','stairs'] as const)for(let i=0;i<100;i++){
  for(let time=0;time<.84;){
    time+=dt();
    const p=poseExplorationHero(avatar,{time,stride:time*20,move:mode==='jump'?0:1,run: mode==='run'?1:0,
      jump:mode==='jump'?time:Infinity,turn:i/50-1,grade:mode==='stairs'?(i%2?-1:1):0,slouch:0});
    assert(p.height>=0&&p.height<=.77);
    audit(avatar,mapLinks);
  }
}
const walkPitch = gaitStep(.79,0,0),runPitch=gaitStep(.79,0,1);
assert(runPitch.lift>walkPitch.lift+.13,'sprint has a distinct swing silhouette');
assert.equal(gaitStep(.2,0,0).lift,0,'stance foot remains grounded');
assert(gaitStep(.2,1,0).lift>0,'the left and right feet alternate');
fighter.reset();
fighter.onAttack(attack('stab'));fighter.update(.15);
assert(Math.abs(rig.gloves[0].position.z-rig.gloves[1].position.z)<.001,'push extends both arms equally');
assert(rig.gloves.every((g,i)=>g.position.z>rig.gloveRest[i].z+.65));
fighter.reset();fighter.onVictory();fighter.update(.51);
assert(Math.abs(rig.gloves[0].position.y-rig.gloves[1].position.y)>.27,'victory pose is asymmetric');
console.log('HERO POSE STRESS: 31 categories × 100 seeded clips; '+frames+' frames, exact wrist and ankle sockets, alternate gait, asymmetric celebration.');
