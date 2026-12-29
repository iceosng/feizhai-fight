import { ReactionDrill, drillSequence, DRILL_ACTIONS, CUE_MS, REST_MS } from '../src/games/fat-fighter/ReactionDrill';
import type { TrainingMode } from '../src/games/fat-fighter/ActionLessons';
function check(ok:boolean,desc:string):void { if(!ok)throw Error(desc); }
let seed=314159;
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
function advance(d:ReactionDrill,duration:number,active=true){for(let i=0;i<duration;i+=50)d.tick(Math.min(50,duration-i),active);}
let runs=0;
for(const mode of Object.keys(DRILL_ACTIONS) as TrainingMode[]){
  for(let n=0;n<1000;n++){
    const seq=drillSequence(mode,random);
    check(seq.length===12&&DRILL_ACTIONS[mode].every(a=>seq.filter(x=>x===a).length===2),'balanced deck');
    check(seq.every((a,i)=>i===0||a!==seq[i-1]),'no immediate repeat');
    const d=new ReactionDrill(seq);
    check(d.submit(seq[0],true)==='ignored','pre-cue ignored');
    advance(d,REST_MS);
    for(let i=0;i<seq.length;i++){
      check(d.phase==='cue'&&d.action===seq[i],'cue sequence');
      const before=d.remaining;advance(d,6000,false);check(d.remaining===before&&d.submit(seq[i],false)==='ignored','paused timing/input');
      const hit=random()>.15;
      if(random()<.3)check(d.submit('invalid',true)==='wrong','wrong move count');
      if(hit){advance(d,120+Math.floor(random()*1000));check(d.submit(seq[i],true)==='correct','hit');check(d.submit(seq[i],true)==='ignored','no double score');}
      else advance(d,CUE_MS);
      check(d.results.length===i+1&&d.results[i].hit===hit,'exact one result');
      advance(d,REST_MS);
    }
    const sum=d.summary();check(d.phase==='complete'&&sum.correct+sum.timeout===12,'complete total');
    check(d.submit(seq[11],true)==='ignored','finish immutable');
    runs++;
  }
}
console.log('REACTION DRILL PASS:',runs,'seeded sequences /',runs*12,'cues, pause, early/late/duplicate guards');
