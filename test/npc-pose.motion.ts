import assert from 'node:assert/strict';
import {Scene, Vector3} from 'three';
import {CAMPAIGN} from '../src/games/fat-fighter/Campaign';
import {campaignOpponent} from '../src/games/fat-fighter/characters/Obstacle';
import {SignatureEffects} from '../src/games/fat-fighter/SignatureEffects';
import {signatureBeat, signatureFor} from '../src/games/fat-fighter/Signatures';
import {NPC_CHOREOGRAPHY} from '../src/games/fat-fighter/fighters/NpcChoreography';

const scene=new Scene(), aim=new Vector3(-1.3,0,0), origin=new Vector3(1.65,0,0);
let seed=0x8ecbd4ab, frames=0, phases=0, effects=0;
const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
const dt=()=>rand()<.08?.095:.012+.042*rand();
const poses=new Set<string>();
for(const [index,stage] of CAMPAIGN.entries()){
  const skill=signatureFor(stage.id)!;
  const n=campaignOpponent(stage,index);
  n.init(scene);
  n.update(0);
  assert(NPC_CHOREOGRAPHY[skill.pattern]);
  assert.equal(scene.children.length,1);
  const observe=()=>{
    // Articulated anchors, including the actual active glove, never leave the arena.
    const p=n.strikePoint();
    assert(Number.isFinite(p.lengthSq())&&p.length()<8);
    assert([n.model.position,n.model.scale,n.hitPoint('feet')].every(v=>Number.isFinite(v.lengthSq())));
    assert(n.model.scale.y>.40);
    frames++;
  };
  for(let rep=0;rep<100;rep++){
    const phaseIndex=rep%skill.phases.length;
    const beat=signatureBeat(skill,phaseIndex,rep%5===0);
    const cast=beat.cast!;
    n.onTelegraph(beat.duration,cast);
    for(let t=0;t<beat.duration/1000;){const step=dt();n.update(step);t+=step;observe();}
    if(cast.phase.fake || rep%7===0){
      n.cancelAttack();
      for(let t=0;t<.5;){const step=dt();n.update(step);t+=step;observe();}
      assert(n.model.position.x>1.52,'a cancelled attack recoils to its corner');
    } else {
      n.onAttack();observe();
      if(rep<skill.phases.length*2)poses.add([...n.model.position.toArray(),...n.model.rotation.toArray().slice(0,3)]
        .map(v=>typeof v==='number'?v.toFixed(2):v).join('/'));
      if(rep%4===0)n.onShield();
      if(rep%4===1)n.onHurt('belly');
      if(rep%4===2)n.onHurt('feet');
      for(let t=0;t<.53;){const step=dt();n.update(step);t+=step;observe();}
    }
    phases++;
  }
  n.onTelegraph(760);n.update(.61);n.onAttack();observe();
  n.onVictory();n.update(.65);observe();
  n.onKO();n.update(.9);observe();
  n.dispose(scene);
  assert.equal(scene.children.length,0);
  for(const [i,phase] of skill.phases.entries()){
    for(const reduced of [false,true]){
      const fx=new SignatureEffects(scene,()=>reduced);
      const cast=signatureBeat(skill,i).cast!;
      fx.show(cast,origin,aim);
      fx.update(phase.duration/1000);
      const prop=scene.children[0];
      assert(phase.fake ? Math.abs(prop.position.x-aim.x)>.13 : Math.abs(prop.position.x-aim.x)<.001);
      const flare=scene.children[1].children[0];
      assert.equal(flare.visible,!reduced);
      assert.equal(flare.children.length,8);
      if(phase.fake){
        fx.strike();fx.update(.35);
        assert(scene.children.includes(prop),'fake casts do not transition to an impact');
        fx.clear();
      } else {
        fx.strike();fx.resolve(i%2?'evade':'guard');fx.update(.24);
        assert(i%2?prop.position.x<aim.x:prop.position.x>aim.x,'evaded and blocked special effects diverge');
        fx.update(.28);
      }
      assert.equal(scene.children.length,0);
      effects++;
    }
  }
}
assert(poses.size>=21,'contact silhouettes differ in space and orientation');
console.log(`NPC CHOREOGRAPHY: 21 × 100 seeded clips; ${phases} clips with ${frames} transform/anchor checks; ${effects} lifecycle cases at full and reduced motion.`);
