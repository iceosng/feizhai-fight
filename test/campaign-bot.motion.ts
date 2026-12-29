// Test-only, offline. The clear controller consumes telegraph text/timing and
// public combat cues, not private NPC state. The random driver starts at the
// logical combat input boundary; neither measures webcam recognition.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { CAMPAIGN, checkInTotal, readProgress, stampStage } from '../src/games/fat-fighter/Campaign';
import { Combat, type HealthChange } from '../src/games/fat-fighter/Combat';
import { PlayerFighter } from '../src/games/fat-fighter/fighters/PlayerFighter';
import type { SignatureCast } from '../src/games/fat-fighter/Signatures';
import { ADAPTIVE_KEY, parseHabits } from '../src/games/fat-fighter/AdaptiveBoss';
import type { GameEvent } from '../src/core/types';

type Input = { t:number; kind:'strike'|'guard'|'dodge'; value:string };
const bodyMoves = ['punch_left','punch_right','hook_left','hook_right','uppercut_left','uppercut_right','kick_left','kick_right','knee_left','knee_right','slash_left','slash_right','stab'];
const handMoves = ['punch_left','punch_right','body_left','body_right','clap_left','clap_right','spread_left','spread_right','circle_left','circle_right','hook_left','hook_right','uppercut_left','uppercut_right','slash_left','slash_right','stab'];
function rng(seed:number) { return () => { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed / 4294967296; }; }
function event(name:string, t:number, body:boolean, direction?:string):GameEvent {
  return { name, type:direction?'gesture':'attack', humanId:'bot', timestamp:t, confidence:1, payload:{input:body?'body':'hand',direction} };
}
function run(index:number, body:boolean, seed:number, random:boolean, tape?:Input[], adaptive?:'habit'|'assist') {
  const stage=CAMPAIGN[index], moves=body?bodyMoves:handMoves, rand=rng(seed), gameRng=rng(seed^0x31a526d9);
  const oldRandom=Math.random;
  const storage = new Map<string,string>();
  const oldStore=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  if(adaptive){
    storage.set(ADAPTIVE_KEY,JSON.stringify({version:1,attacks:Array(16).fill('punch_left'),dodges:Array(12).fill('right'),losses:adaptive==='assist'?{[stage.id]:3}:{}}));
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>storage.get(k)??null,setItem:(k:string,v:string)=>storage.set(k,v)}});
  }
  Math.random=gameRng;
  try {
    let t=0, clock=0, warning:{end:number;direction:string;fake:boolean;hold:boolean}|undefined;
    let player=120,npc=stage.hp, changes=0, contacts=0, accepted=0, guard=false, lastStrike=-10000, moveIndex=0, defenses=0;
    let adaptiveWarnings=0, firstWarning:number|undefined;
    let ko:string|undefined, trace:Input[]=[], ledger:HealthChange[]=[], denied=0;
    const rig = random?null:new PlayerFighter();
    const combat=new Combat({
      onHealthChange(c) {
        assert.equal(c.before,c.side==='player'?player:npc);
        assert.equal(c.after-c.before,c.delta);
        assert(Number.isFinite(c.after)&&c.after>=0&&c.after<=c.max);
        if(c.side==='player')player=c.after;else npc=c.after;
        changes++; ledger.push(c);
      },
      onNpcDamage(d){assert(Number.isFinite(d)&&d>=0);if(!d)denied++;},
      onPlayerDamage(d){assert(Number.isFinite(d)&&d>=0);},
      onNpcAttackLand(){warning=undefined;}, onNpcMiss(){warning=undefined;defenses++;},
      onPlayerBlock(){warning=undefined;defenses++;}, onPlayerParry(){warning=undefined;defenses++;},
      onNpcStrike(){warning=undefined;}, onNpcInterrupted(){warning=undefined;},
      onNpcTelegraph(text,duration,cast?:SignatureCast){
        if(!cast&&!text.includes('假动作'))firstWarning??=duration;
        if(text.includes('换向试探')||text.includes('换招或先防'))adaptiveWarnings++;
        warning={end:clock+duration, direction:text.includes('向左闪')?'left':'right',
          fake:text.includes('假动作')||text.includes('先别闪')||!!cast?.phase.fake,
          hold:cast?.phase.defense==='hold'||text.includes('格挡接包裹')||text.includes('按住格挡')};
      },
      onPlayerDodge(){}, onCombo(){}, onDialogue(){},
      onKO(side){assert.equal(ko,undefined);ko=side;assert.equal(side==='player'?player:npc,0);}
    });
    combat.setBodyMode(body);
    if(adaptive)combat.enableAdaptivePlay();
    combat.startRound(index,0,stage);
    if(adaptive==='assist')assert.match(combat.getAdaptiveSummary(),/练习辅助/);
    if(adaptive==='habit')assert.match(combat.getAdaptiveSummary(),/闪避/);
    function perform(input:Input){
      trace.push(input);
      if(input.kind==='guard'){guard=input.value==='on';combat.setPlayerGuard(guard,t);rig?.setGuard(guard);}
      else if(input.kind==='dodge'){combat.onPlayerDodge(event('dodge',t,body,input.value),t);rig?.onDodge(input.value);}
      else {
        lastStrike=t;
        const e=event(input.value,t,body);
        if(rig){if(rig.onAttack(e))accepted++;}
        else {accepted++;contacts++;combat.onPlayerAttack(e,t);}
      }
    }
    const send=(kind:Input['kind'],value:string)=>perform({t,kind,value});
    let tapeIndex=0;
    const tick=40;
    const style = seed % 4; // hurried, timid, erratic, and passive beginners
    for(t=0;t<=180000&&combat.isActive();t+=tick){
      if(tape){while(tape[tapeIndex]?.t===t)perform(tape[tapeIndex++]);}
      else if(random){
        if(rand()<[.025,.045,.07,.004][style])send('guard',guard?'off':'on');
        if(rand()<[.015,.12,.08,.005][style])send('dodge',['left','right','up','down'][Math.floor(rand()*4)]);
        if(rand()<[.18,.025,.08,.008][style]&&t-lastStrike>=[360,900,550,1600][style])send('strike',moves[Math.floor(rand()*moves.length)]);
      }else{
        const w=warning;
        const parry=!!w&&!w.fake&&w.hold&&w.end-t<=80;
        if(guard!==parry)send('guard',parry?'on':'off');
        if(w&&!w.fake&&!w.hold&&w.end-t<=140&&w.end>=t)send('dodge',w.direction);
        const requiresCounter=stage.rule==='clock'&&t>=1000||stage.rule==='patience';
        const cue=combat.opponentCue();
        const opening=combat.counterRemaining()>0||cue?.title==='换手追击';
        const ready=!requiresCounter||opening;
        const spacing=stage.rule==='trap'?1000:560;
        if(!w&&ready&&t-lastStrike>=spacing){
          const primary = ['punch_left','punch_right',body?'kick_left':'hook_left','punch_right',body?'kick_right':'uppercut_right'];
          let name=primary[moveIndex++%primary.length];
          if(stage.rule==='change')name=moveIndex%2?'punch_left':body?'kick_right':'hook_right';
          if(cue?.title==='换手追击')name=cue.detail.includes('左')?'punch_left':'punch_right';
          send('strike',name);
        }
      }
      const contact=rig?.update(tick/1000);
      if(contact){
        contacts++;
        assert(contacts<=accepted);
        assert(rig!.footworkOffset>=-.48, "stationary proof stays in normal attack range");
        assert(Number.isFinite(contact.point.x+contact.point.y+contact.point.z));
        const at=t+tick-contact.beforeFrameEnd*1000;
        clock=at; combat.update(at);
        if(combat.isActive())combat.onPlayerAttack(contact.event,at);
      }
      clock=t+tick; combat.update(clock);
      assert.equal(combat.playerHp,player);assert.equal(combat.npcHp,npc);
    }
    assert(ko||!combat.isActive()||t>180000);
    if(adaptive && ko){
      const saved=parseHabits(storage.get(ADAPTIVE_KEY)??null);
      assert.equal(saved.losses[stage.id]??0,ko==='npc'?0:adaptive==='assist'?3:1);
    }
    if(adaptive==='assist'&&stage.id==='delivery'&&firstWarning!==undefined)assert.equal(firstWarning,stage.beats.find(b=>!b.fake)!.duration+240);
    return {stage:stage.id, body, seed, adaptive:adaptive??'off', adaptiveWarnings, t, result:ko==='npc'?'win':ko==='player'?'loss':'timeout',player,npc, changes, contacts, accepted, denied, defenses, trace, ledger};
  }finally{Math.random=oldRandom;if(adaptive){if(oldStore)Object.defineProperty(globalThis,'localStorage',oldStore);else delete (globalThis as any).localStorage;}}
}
const proofs=[];
for(const adaptive of [undefined,'habit','assist'] as const)for(const body of [true,false]){
  let progress=readProgress(null);
  for(let index=0;index<CAMPAIGN.length;index++){
    const result=run(index,body,12345+index,false,undefined,adaptive);
    console.log('CLEAR',adaptive??'off',body?'body':'hand',index+1,result.stage,result.result,result.t+'ms',result.player+'HP',result.contacts+' contacts');
    assert.equal(result.result,'win',result.stage);
    progress=stampStage(progress,index);
    assert.equal(checkInTotal(progress),index+1);
    // Replay identical logical input tape, checking exact simulation ledger.
    const replay=run(index,body,result.seed,false,result.trace,adaptive);
    assert.deepEqual(replay,result,'deterministic clear replay');
    proofs.push(result);
  }
}
const rounds=Math.max(1,Math.min(1000,+process.env.BOT_ROUNDS||100));
const seeds=[104729,40511,20261229];
let tally={rounds:0,win:0,loss:0,timeout:0,contacts:0,changes:0,adaptiveWarnings:0};
for(const seed of seeds)for(const body of [false,true])for(let index=0;index<CAMPAIGN.length;index++)for(let i=0;i<rounds;i++){
  const adaptive=i%3===1?'habit':i%3===2?'assist':undefined;
  const result=run(index,body,seed+i*7919,true,undefined,adaptive);
  if(i===0)assert.deepEqual(run(index,body,result.seed,true),result);
  tally.rounds++;tally[result.result as 'win'|'loss'|'timeout']++;tally.contacts+=result.contacts;tally.changes+=result.changes;tally.adaptiveWarnings+=result.adaptiveWarnings;
}
if(rounds>=3)assert(tally.adaptiveWarnings>0,'adaptive warnings exercised');
assert(tally.win>0 && (rounds<4 || tally.loss>0),'stress exercises wins and losses');
console.log('CAMPAIGN BOT PASS',JSON.stringify({clears:proofs.length,deterministicClearReplays:proofs.length,seeds,random:tally}));
if(process.env.BOT_TRACE)writeFileSync(process.env.BOT_TRACE,JSON.stringify({version:1,proofs,seeds,random:tally},null,2));
