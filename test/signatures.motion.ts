import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { CAMPAIGN, type Stage } from '../src/games/fat-fighter/Campaign';
import { Combat } from '../src/games/fat-fighter/Combat';
import { SignatureEffects } from '../src/games/fat-fighter/SignatureEffects';
import { SIGNATURES, canEvade, signatureBeat, signatureFor, type SignatureCast } from '../src/games/fat-fighter/Signatures';

assert.equal(Object.keys(SIGNATURES).length,21);
assert.equal(new Set(Object.values(SIGNATURES).map(skill=>skill.name)).size,21);
assert.equal(new Set(Object.values(SIGNATURES).map(skill=>skill.pattern)).size,21);
Math.random=()=>.5;

function round(stage:Stage, style:'none'|'intended'|'wrong'|'block') {
  const c=signatureFor(stage.id)!;
  const seen:SignatureCast[] = [], struck:SignatureCast[] = [];
  const received:number[] = [];
  const guards:number[] = [];
  let marker: {at:number; cast:SignatureCast} | undefined;
  let time=0;
  const combat=new Combat({
    onNpcTelegraph(_text,duration,cast){if(cast){seen.push(cast);marker={at:time+duration,cast};}},
    onNpcStrike(cast){if(cast)struck.push(cast);},
    onNpcAttackLand(dmg){if(marker)received.push(dmg);},
    onPlayerDamage(dmg){if(marker)guards.push(dmg);},
    onNpcMiss(){},onPlayerDodge(){},onPlayerBlock(){},onNpcInterrupted(){},onNpcDamage(){},onCombo(){},onKO(){},onDialogue(){}
  });
  combat.setBodyMode(true);
  combat.startRound(CAMPAIGN.indexOf(stage),0,stage);
  for (time=0;time<23000;time+=10){
    if(marker && Math.abs(time-marker.at+210)<7 && !marker.cast.phase.fake){
      const {phase}=marker.cast;
      if(style==='block'||(style==='intended'&&phase.defense==='hold'))combat.setPlayerGuard(true,time);
      else if(style==='intended'||style==='wrong'){
        const direction=style==='wrong'?(phase.direction==='left'?'right':'left'):phase.direction;
        combat.onPlayerDodge({type:'gesture',name:'dodge',payload:{direction},timestamp:time,humanId:'player',confidence:1},time);
      }
    }
    combat.update(time);
    if(marker && time>=marker.at){
      const last=marker.cast.final;
      combat.setPlayerGuard(false,time);
      marker=undefined;
      if(last)break;
    }
  }
  assert.deepEqual(seen.map(x=>x.index), c.phases.map((_,i)=>i),stage.id);
  assert.deepEqual(struck.map(x=>x.index),c.phases.flatMap((p,i)=>p.fake?[]:[i]),stage.id);
  return {received,guards,seen,combat};
}

const scene=new Scene();
const fx=new SignatureEffects(scene);
const layouts=new Set<string>();
for(const stage of CAMPAIGN){
  const skill=signatureFor(stage.id)!;
  const real=skill.phases.filter(p=>!p.fake);
  const none=round(stage,'none'), good=round(stage,'intended'), bad=round(stage,'wrong'), guard=round(stage,'block');
  assert.deepEqual(none.received,real.map(p=>p.damage),stage.id);
  assert.deepEqual(good.received,[],stage.id);
  assert.deepEqual(good.guards,real.filter(p=>p.defense==='hold').map(p=>Math.round(p.damage*skill.chip)));
  assert.deepEqual(bad.received,none.received,stage.id);
  assert.deepEqual(guard.received,real.filter(p=>p.defense==='side').map(p=>p.damage),stage.id);
  assert.deepEqual(guard.guards,real.filter(p=>p.defense!=='side').map(p=>Math.round(p.damage*skill.chip)),stage.id);

  for(const cast of none.seen){
    const beat=signatureBeat(skill,cast.index);
    if(cast.phase.defense==='low') assert(canEvade(beat,'up')&&!canEvade(beat,'down'));
    if(cast.phase.defense==='high') assert(canEvade(beat,'down')&&!canEvade(beat,'up'));
    fx.show(cast,new Vector3(1.4,0,0),new Vector3(-1.4,0,0));
    assert.equal(scene.children.length,2);
    const model=scene.children[0];
    assert(model.children.length>=3);
    if(!cast.index)layouts.add(model.children.map(mesh=>[mesh.type,mesh.position.toArray().join(',')].join(':')).join('|'));
    fx.update(cast.phase.duration/1000);
    assert(cast.phase.fake ? Math.abs(model.position.x+1.4)>.13 : Math.abs(model.position.x+1.4)<.001,'only a real visual strike reaches the player');
    if(cast.phase.fake)fx.clear();
    else{fx.strike();fx.update(.49);}
    assert.equal(scene.children.length,0,'effects are cleaned between rounds');
  }
  console.log('SIGNATURE',stage.name,skill.name,real.length,'hit(s)');
}
assert.equal(layouts.size,21);
console.log('21/21 distinct 3D props; 84 fight simulations with correct defense, chip, wrong direction and unguarded damage.');
