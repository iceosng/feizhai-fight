import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedFoldedHandExchange} from '../src/games/fat-fighter/ArmMotionEvidence';
const measured=JSON.parse(readFileSync('test/fixtures/measured-eetu-folded-hand-exchange-v167.json','utf8'));
const cp=<T>(x:T):T=>JSON.parse(JSON.stringify(x));
let seed=167,yes=0,no=0;const j=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32-.5;};
assert(observedFoldedHandExchange(measured,'right'));
for(let n=0;n<240;n++){
 const mirror=n%2===1,rows=cp(measured),tx=j()*.015,ty=j()*.015,scale=1+j()*.04;
 for(const f of rows){f.at+=j()*.6;f.sourceAt+=j()*.4;
  for(const a of Object.values(f.arms) as any[]){a.rawWrist.x+=tx;a.rawShoulder.x+=tx;a.rawWrist.y+=ty;a.rawShoulder.y+=ty;a.borderY+=ty;a.screenSpan*=scale;a.metric.z+=j()*.004;a.projectedElbow+=j()*.3;
   if(mirror){a.image.x*=-1;a.metric.x*=-1;a.elbowImage.x*=-1;a.hipImage.x*=-1;a.rawWrist.x=1-a.rawWrist.x;a.rawShoulder.x=1-a.rawShoulder.x;}
  }if(mirror)[f.arms.left,f.arms.right]=[f.arms.right,f.arms.left];
 }
 const side=mirror?'left':'right',opp=mirror?'right':'left';assert(observedFoldedHandExchange(rows,side));yes++;
 const reject=(fn:(x:any[])=>void)=>{const q=cp(rows);fn(q);assert(!observedFoldedHandExchange(q,side));no++;};
 reject(x=>x.splice(1,1));reject(x=>x[2].sourceAt=x[1].sourceAt);reject(x=>x[2].sourceInvalid=true);reject(x=>x[2].at+=90);
 reject(x=>delete x[1].arms[opp]);reject(x=>x[1].arms[side].segments.confidence=.50);
 reject(x=>x[3].arms[side].metric.z-=.30);reject(x=>x[3].arms[side].reach+=.24);reject(x=>x[3].arms[side].projectedElbow=85);
 reject(x=>x[3].arms[opp].rawWrist.y=x[0].arms[opp].rawWrist.y);reject(x=>x[3].arms[opp].metric.z=x[0].arms[opp].metric.z-.4);
 reject(x=>x[3].arms[side].headScreen=1.8);reject(x=>x[3].arms[side].rawShoulder.x+=.06);reject(x=>x[3].arms[side].elbowImage.x+=.6);
}
console.log('EETU FOLDED HAND EXCHANGE V167 PASS',yes,'matching',no,'adverse; real numeric fixture; no inferred frames or general accuracy credit.');
