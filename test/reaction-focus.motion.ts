import { ReactionDrill, DRILL_ACTIONS, drillSequence, focusedDrillSequence, CUE_MS, REST_MS, type DrillResult } from '../src/games/fat-fighter/ReactionDrill';
import type { TrainingMode } from '../src/games/fat-fighter/ActionLessons';
function verify(ok:boolean,why:string){if(!ok)throw Error(why);}
function advance(d:ReactionDrill,ms:number){while(ms>0){d.tick(Math.min(ms,33),true);ms-=33;}}
let seed=9012;
const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
let checked=0;
for(const mode of Object.keys(DRILL_ACTIONS) as TrainingMode[]){
 const pool=DRILL_ACTIONS[mode],weak=pool[0],confused=pool[1];
 for(let run=0;run<1000;run++){
  const seq=drillSequence(mode,rng),drill=new ReactionDrill(seq);
  advance(drill,REST_MS);
  for(const action of seq){
   if(action===weak){
    drill.submit(confused,true);
    drill.submit(confused,true);
    if(drill.results.some(r=>r.action===weak))advance(drill,CUE_MS);
    else {advance(drill,350);drill.submit(weak,true);}
   }else {advance(drill,180);drill.submit(action,true);}
   advance(drill,REST_MS);
  }
  const report=drill.summary(),w=report.moves.find(m=>m.action===weak)!;
  verify(report.clean===10 && report.correct===11 && report.timeout===1 && report.wrong===4,'summary clean + exact wrong');
  verify(w.prompted===2&&w.attempts===2&&w.correct===1&&w.clean===0&&w.timeout===1&&w.wrong===4&&w.average===350,'per-move exact');
  verify(w.confusedWith.length===1&&w.confusedWith[0].action===confused&&w.confusedWith[0].count===4,'confusion count exact');
  const follow=focusedDrillSequence(mode,drill.results,rng);
  verify(follow.length===12&&new Set(follow).size===pool.length,'coverage');
  verify(follow.every((a,i)=>!i||a!==follow[i-1]),'no immediate repetition');
  verify(follow.filter(a=>a===weak).length===4,'extra targeted practice capped');
  const clean:DrillResult[]=seq.map(action=>({action,hit:true,time:800,wrong:0}));
  const balanced=focusedDrillSequence(mode,clean,rng);
  verify(pool.every(x=>balanced.filter(a=>a===x).length===2),'clean uses balanced deck');
  const partial=focusedDrillSequence(mode,drill.results.slice(0,3),rng);
  verify(pool.every(x=>partial.filter(a=>a===x).length===2),'unfinished session uses balanced deck');
  checked++;
 }
}
console.log('REACTION FOCUS PASS:',checked,'drills /',checked*12,'completed prompts; exact confusion, clean first-try, bounded follow-up, no repeat, full coverage');
