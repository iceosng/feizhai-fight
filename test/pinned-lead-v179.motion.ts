import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedDistantPinnedLeadDuringTurn as check} from '../src/games/fat-fighter/ArmMotionEvidence';
const rows=JSON.parse(readFileSync('test/fixtures/measured-pinned-lead-v179.json','utf8'));
const clone=<T>(x:T):T=>JSON.parse(JSON.stringify(x));let seed=179,yes=0,no=0;
const r=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32-.5;};
for(const q of rows){
 assert(check(q.frames,q.side),q.file);
 for(let i=0;i<120;i++){
  const fs=clone(q.frames),mirror=i%2===1,dx=r()*.001,dy=r()*.001;
  for(const f of fs){f.at+=r()*.12;f.sourceAt+=r()*.12;for(const a of Object.values(f.arms)as any[]){
   a.rawWrist.x+=dx;a.rawShoulder.x+=dx;a.rawWrist.y+=dy;a.rawShoulder.y+=dy;a.metric.z+=r()*.0003;
   if(mirror){a.image.x*=-1;a.metric.x*=-1;a.elbowImage.x*=-1;if(a.hipImage)a.hipImage.x*=-1;a.rawWrist.x=q.aspect-a.rawWrist.x;a.rawShoulder.x=q.aspect-a.rawShoulder.x;}
  }if(mirror)[f.arms.left,f.arms.right]=[f.arms.right,f.arms.left];}
  const side=mirror?(q.side==='left'?'right':'left'):q.side,opp=side==='left'?'right':'left';
  assert(check(fs,side),q.file+' matched');yes++;
  const reject=(g:(x:any[])=>void)=>{const a=clone(fs);g(a);assert(!check(a,side),q.file+' adverse');no++;};
  reject(x=>x.splice(1,1));reject(x=>x[2].sourceInvalid=true);reject(x=>x[2].sourceAt=x[1].sourceAt);reject(x=>x[2].at+=120);
  reject(x=>delete x[1].arms[side]);reject(x=>delete x[1].arms[opp]);reject(x=>x[2].arms[side].segments.confidence=.2);
  reject(x=>x[2].arms[side].segments.confidence=.92);reject(x=>x[2].arms[opp].segments.confidence=.50);
  reject(x=>x[3].arms[side].rawWrist.x+=.05);reject(x=>x[3].arms[side].rawWrist.y+=.05);
  reject(x=>x[3].arms[side].rawShoulder.x+=.06);reject(x=>x[3].arms[side].screenSpan=x[0].arms[side].screenSpan);
  reject(x=>x[3].arms[side].reach=1.45);reject(x=>x[3].arms[side].metric.z=-1.35);
  reject(x=>x[3].arms[opp].rawWrist.x=x[0].arms[opp].rawWrist.x);reject(x=>x[3].arms[opp].image.y=.25);
 }
}
console.log('PINNED LEAD V179 PASS',yes,'matching',no,'adverse variants');
