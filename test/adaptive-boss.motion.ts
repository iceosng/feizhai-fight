import { Combat, type CombatCallback } from '../src/games/fat-fighter/Combat';
import { ADAPTIVE_KEY, emptyHabits, parseHabits, planHabits, updateHabits } from '../src/games/fat-fighter/AdaptiveBoss';
import { CAMPAIGN } from '../src/games/fat-fighter/Campaign';
import { setPlayerProfile } from '../src/games/fat-fighter/PlayerStorage';
import type { GameEvent } from '../src/core/types';

function check(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
const local = new Map<string,string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k: string) => local.get(k)??null, setItem: (k: string,v: string) => local.set(k,v)
} });
const event = (name: string): GameEvent => ({type:'attack',name,humanId:'test',timestamp:0,confidence:1,payload:{input:'body'}});
const oldRandom = Math.random;
Math.random=()=>0.9;
try {
  const learnt = updateHabits(emptyHabits(),Array(10).fill('punch_left'),Array(6).fill('left'),'delivery',true);
  check(planHabits(learnt,'delivery').guardMove === 'punch_left','learn dominant attack');
  check(planHabits(learnt,'delivery').preferredDodge === 'left','learn dominant evasion');
  const balanced = updateHabits(emptyHabits(),Array(5).fill('punch_left').concat(Array(5).fill('punch_right')),['left','right'],'delivery',true);
  check(!planHabits(balanced,'delivery').guardMove,'no overconfident policy');
  check(!planHabits(updateHabits(emptyHabits(),['punch_left'],[],'delivery',true),'delivery').guardMove,'small sample ignored');
  const losses = updateHabits(updateHabits(learnt,[],[],'delivery',false),[],[],'delivery',false);
  check(planHabits(losses,'delivery').retryAssist === 1 && !planHabits(losses,'delivery').guardMove,'assist takes precedence after two losses');
  check(planHabits(losses,'duvet').retryAssist === 0,'loss streak stage scoped');
  check(planHabits(updateHabits(losses,[],[],'delivery',true),'delivery').retryAssist === 0,'win clears assist');
  check(parseHabits('{invalid').attacks.length === 0,'invalid save safe');
  const malicious = parseHabits(JSON.stringify({version:1,attacks:Array(120).fill('punch_left').concat(['bad']),dodges:['up','left'],losses:{delivery:999}}));
  check(malicious.attacks.length === 64 && malicious.dodges.join()==='left' && malicious.losses.delivery===3,'bounded sanitized storage');
  const run = (profile?: typeof learnt, enabled=true) => {
    if(profile) local.set(ADAPTIVE_KEY,JSON.stringify({...profile,version:1})); else local.delete(ADAPTIVE_KEY);
    const warnings: {text:string,duration:number,signature:boolean}[] = [], notes:string[]=[];
    const cb: CombatCallback = {
      onNpcTelegraph:(text,duration,cast)=>warnings.push({text,duration,signature:!!cast}),
      onNpcDamage:(_d,_crit,text)=>notes.push(text), onNpcMiss(){},onPlayerDamage(){},onPlayerDodge(){},
      onPlayerBlock(){},onNpcStrike(){},onNpcInterrupted(){},onNpcAttackLand(){},onCombo(){},onKO(){},onDialogue(){}
    };
    const c=new Combat(cb); if(enabled)c.enableAdaptivePlay();
    c.setBodyMode(true); c.startRound(0,0,CAMPAIGN[0]); return {c,warnings,notes};
  };
  const disabled=run(learnt,false);disabled.c.update(2000);
  check(disabled.warnings[0].text===CAMPAIGN[0].beats[0].text,'default legacy behavior');
  const assist=run(losses);assist.c.update(2000);
  check(assist.warnings[0].duration===CAMPAIGN[0].beats[0].duration+120,'assist increases ordinary warning');
  check(assist.c.getRoundConfig().npcMaxHp===CAMPAIGN[0].hp && assist.c.getRoundConfig().playerMaxHp===120,'no HP changes');
  const adaptive=run({...learnt,dodges:Array(6).fill('right')});adaptive.c.setPlayerGuard(true,0);
  let now=0; while(now<30000&&!adaptive.warnings.some(w=>w.text.includes('防左直拳'))) adaptive.c.update(now+=20);
  const warning=adaptive.warnings[adaptive.warnings.length-1];
  check(warning.text.includes('防左直拳')&&!warning.signature,'visible regular preannouncement');
  check(warning.text.includes('换向试探')&&warning.text.includes('向左闪')&&warning.duration>=CAMPAIGN[0].beats[0].duration,'direction alternative clearly warned without speeding up');
  const hp=adaptive.c.npcHp;
  adaptive.c.onPlayerAttack(event('punch_left'),now);
  check(adaptive.c.npcHp===hp&&adaptive.notes[adaptive.notes.length-1].includes('预警防守'),'only telegraphed exact move blocked');
  adaptive.c.onPlayerAttack(event('punch_right'),now+20);
  check(adaptive.c.npcHp===hp-8,'other hand still damages normally');
  check(adaptive.warnings.some(w=>w.signature),'signature remained reachable');
  const abort=run();abort.c.onPlayerAttack(event('punch_left'),200);abort.c.stop();
  check(!local.has(ADAPTIVE_KEY),'abandon does not save habits');
  const win=run();for(let i=0;i<7;i++)win.c.onPlayerAttack(event('punch_left'),i*300);
  check(win.c.npcHp===0&&parseHabits(local.get(ADAPTIVE_KEY)??null).attacks.length===7,'completed combat records genuine attacks');
  setPlayerProfile('qa-account'); const isolated=run(learnt);
  check(!isolated.c.getAdaptiveSummary(),'different profile isolated');setPlayerProfile(null);
  console.log('adaptive-boss: profile, safety bounds, preannounced defense, retry assistance, signature, persistence tests PASS');
} finally { Math.random=oldRandom; setPlayerProfile(null); }
