import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hingedLegExtensionProof,hingedLegFrame,ObservedHingedLegExtension,type HingedLegFrame} from '../src/games/fat-fighter/ObservedHingedLegExtension';
const rows=JSON.parse(readFileSync('test/fixtures/measured-alex-hinged-leg-v165.json','utf8'));
const prior0=rows.find((x:any)=>x.sample.observationTime===1267);
const actual:HingedLegFrame[]=rows.filter((x:any)=>x.sample.observationTime>=1733&&x.sample.observationTime<=2133).map((x:any)=>hingedLegFrame(x.sample,x.at));
assert.equal(actual.length,7);assert(actual.every(Boolean));const prior={source:1267,wall:prior0.at,side:'right' as const};
assert(hingedLegExtensionProof(actual,'left',prior));
const cp=<T>(x:T):T=>JSON.parse(JSON.stringify(x));let state=165,yes=0,no=0;
const jitter=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/2**32-.5;};
for(let n=0;n<240;n++){
 const f=cp(actual),m=n%2===1,tx=jitter()*.012,ty=jitter()*.012,p={...prior,side:(m?'left':'right')as 'left'|'right'},s=m?'right':'left',o=m?'left':'right';
 for(const q of f){q.source+=jitter()*.4;q.wall+=jitter()*.5;q.hip.x+=tx;q.hip.y+=ty;q.shoulder.x+=tx;q.shoulder.y+=ty;
  for(const k of ['left','right']as const){const a=q.legs[k];a.bend+=jitter()*.25;a.projected+=jitter()*.25;a.horiz+=jitter()*.002;a.vertical+=jitter()*.002;
   for(const z of [a.hip,a.knee,a.ankle,a.heel,a.toe]){z.x+=tx;z.y+=ty;if(m)z.x=4/3-z.x;}
  }
  if(m){q.hip.x=4/3-q.hip.x;q.shoulder.x=4/3-q.shoulder.x;[q.legs.left,q.legs.right]=[q.legs.right,q.legs.left];}
 }
 assert(hingedLegExtensionProof(f,s,p));yes++;
 const reject=(mut:(x:HingedLegFrame[])=>void,p2=p)=>{const x=cp(f);mut(x);assert(!hingedLegExtensionProof(x,s,p2));no++;};
 reject(x=>{x.splice(2,1);});reject(x=>{x[2].source=x[1].source;});reject(x=>{x[3].wall+=100;});reject(x=>{x[6].legs[s].horiz=.4;});
 reject(x=>{x[5].legs[s].vertical=.7;});reject(x=>{x[0].legs[s].ankle.y-=.15;});
 reject(x=>{x[6].legs[s].ankle.y=x[0].legs[s].ankle.y;});reject(x=>{x[5].legs[o].ankle.x+=.10;});reject(x=>{x[5].legs[o].toe.y-=.08;});reject(x=>{x[4].legs[s].confidence=.6;});
 reject(x=>{x[6].shoulder.x=x[6].hip.x;});reject(x=>{x[6].legs[s].bend=90;});reject(()=>{}, {...p,side:s});reject(()=>{}, {...p,source:p.source-900,wall:p.wall-900});assert(!hingedLegExtensionProof(f,s,undefined));no++;
}
const h=new ObservedHingedLegExtension();let hit='';
for(const q of rows){const result=h.update(q.sample,q.at,true);if(q.sample.observationTime===1267)h.normalLeg(q.sample,q.at,'right');if(result)hit+=result+':'+q.sample.observationTime;}
assert.equal(hit,'left:2133');
const noPrior=new ObservedHingedLegExtension();for(const q of rows)assert(!noPrior.update(q.sample,q.at,true));
const cut=new ObservedHingedLegExtension();for(const q of rows){if(q.sample.observationTime===1267){cut.normalLeg(q.sample,q.at,'right');continue;}const s=cp(q.sample);if(s.observationTime===1933)s.observationTimeInvalid=true;assert(!cut.update(s,q.at,true));}
console.log('ALEX HINGED LEG V165 PASS',yes,'matching',no,'adverse; true source window, no guessed samples or independent accuracy credit.');
