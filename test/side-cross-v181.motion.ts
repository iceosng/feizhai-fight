import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedSideCrossReopen as check} from '../src/games/fat-fighter/ArmMotionEvidence';
const rows=JSON.parse(readFileSync('test/fixtures/measured-side-cross-v181.json','utf8'));
const clone=<T>(x:T):T=>JSON.parse(JSON.stringify(x));let seed=181,yes=0,no=0;
const r=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32-.5;};
for(const q of rows){
 assert(check(q.frames,q.side));
 for(let i=0;i<240;i++){
  const fs=clone(q.frames),mirror=i%2===1,dx=r()*.002,dy=r()*.002;
  for(const f of fs){f.at+=r()*.10;f.sourceAt+=r()*.10;for(const a of Object.values(f.arms)as any[]){
   a.rawWrist.x+=dx;a.rawShoulder.x+=dx;a.rawWrist.y+=dy;a.rawShoulder.y+=dy;a.metric.z+=r()*.0003;
   if(mirror){a.image.x*=-1;a.metric.x*=-1;a.elbowImage.x*=-1;if(a.hipImage)a.hipImage.x*=-1;a.rawWrist.x=q.aspect-a.rawWrist.x;a.rawShoulder.x=q.aspect-a.rawShoulder.x;}
  }if(mirror)[f.arms.left,f.arms.right]=[f.arms.right,f.arms.left];}
  const side=mirror?'left':'right',opp=side==='left'?'right':'left';assert(check(fs,side),'matching');yes++;
  const reject=(g:(x:any[])=>void)=>{const a=clone(fs);g(a);assert(!check(a,side),'adverse');no++;};
  reject(x=>x.splice(1,1));reject(x=>x[2].sourceInvalid=true);reject(x=>x[2].sourceAt=x[1].sourceAt);reject(x=>x[2].at+=120);
  reject(x=>delete x[1].arms[side]);reject(x=>delete x[1].arms[opp]);reject(x=>x[2].arms[side].segments.confidence=.2);
  reject(x=>x[2].arms[opp].segments.confidence=.55);reject(x=>x[1].arms[side].projectedElbow=100);
  reject(x=>x[4].arms[side].rawWrist.x=x[0].arms[side].rawWrist.x);reject(x=>x[4].arms[side].rawShoulder.x=x[0].arms[side].rawShoulder.x+(mirror?-.08:.08));
  reject(x=>x[4].arms[side].rawWrist.y=x[0].arms[side].rawWrist.y);reject(x=>x[4].arms[side].projectedElbow=96);
  reject(x=>x[4].arms[side].reach=1.2);reject(x=>x[4].arms[side].metric.z=-.81);
  reject(x=>x[2].arms[opp].metric.z=x[0].arms[opp].metric.z);reject(x=>x[4].arms[opp].rawWrist.x=x[0].arms[opp].rawWrist.x);
  reject(x=>x[4].arms[side].screenSpan=x[0].arms[side].screenSpan);
 }
}
console.log('SIDE CROSS REOPEN V181 PASS',yes,'matching',no,'adverse variants');
