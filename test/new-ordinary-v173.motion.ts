import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedFarSinglePinnedAcrossTorso,observedCloseWeakInwardWristSettle} from '../src/games/fat-fighter/ArmMotionEvidence';
const rows=JSON.parse(readFileSync('test/fixtures/measured-new-ordinary-v173.json','utf8'));
const functions=[observedFarSinglePinnedAcrossTorso,observedCloseWeakInwardWristSettle];
const cp=<T>(x:T):T=>JSON.parse(JSON.stringify(x));
let seed=173,yes=0,no=0;const j=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32-.5;};
for(const [idx,q] of rows.entries()){
 const fn=functions[idx],n=idx===0?4:5,measured=q.frames.slice(-n);assert(fn(measured,q.side),'actual trace '+idx);
 for(let i=0;i<100;i++){
  const r=cp(measured),mirror=i%2===1,dx=j()*.002,dy=j()*.002,aspect=idx===0?1:4/3;
  for(const f of r){
   f.at+=j()*.15;f.sourceAt+=j()*.15;
   for(const a of Object.values(f.arms) as any[]){a.rawWrist.x+=dx;a.rawShoulder.x+=dx;a.rawWrist.y+=dy;a.rawShoulder.y+=dy;a.borderY+=dy;a.metric.z+=j()*.0005;
    if(mirror){a.image.x*=-1;a.metric.x*=-1;a.elbowImage.x*=-1;if(a.hipImage)a.hipImage.x*=-1;a.rawWrist.x=aspect-a.rawWrist.x;a.rawShoulder.x=aspect-a.rawShoulder.x;}
   }if(mirror)[f.arms.left,f.arms.right]=[f.arms.right,f.arms.left];
  }
  const side=mirror?(q.side==='left'?'right':'left'):q.side,opp=side==='left'?'right':'left';
  assert(fn(r,side),idx+' matched');yes++;
  const reject=(g:(x:any[])=>void)=>{const f=cp(r);g(f);assert(!fn(f,side),idx+' adverse');no++;};
  reject(x=>x.splice(1,1));reject(x=>x[2].sourceInvalid=true);reject(x=>x[2].sourceAt=x[1].sourceAt);reject(x=>x[2].at+=100);
  reject(x=>delete x[1].arms[side]);reject(x=>x[2].arms[side].segments.confidence=.20);reject(x=>x[n-1].arms[side].rawShoulder.x+=.08);
  reject(x=>x[n-1].arms[side].rawWrist.y+=.22);reject(x=>x[n-1].arms[side].image.y=-.1);
  if(idx===0){reject(x=>x[2].arms[opp]=cp(x[2].arms[side]));reject(x=>delete x[1].arms[side].hipImage);reject(x=>x[2].arms[side].reach=1.0);reject(x=>x[n-1].arms[side].rawWrist.x+=.07);reject(x=>x[2].arms[side].screenSpan=x[0].arms[side].screenSpan);reject(x=>x[2].arms[side].headScreen=1.0);reject(x=>x[n-1].arms[side].metric.y=.4);}
  else{reject(x=>delete x[1].arms[opp]);reject(x=>x[1].arms[opp].rawWrist.x+=.04);reject(x=>x[n-1].arms[side].segments.confidence=.96);reject(x=>x[n-1].arms[side].reach+=.25);reject(x=>x[n-1].arms[side].metric.z-=.35);reject(x=>x[2].arms[side].projectedElbow=98);reject(x=>x[n-1].arms[side].rawWrist.x=x[0].arms[side].rawWrist.x);}
 }
}
console.log('NEW ORDINARY V173 PASS',yes,'matching',no,'adverse, source-observed geometry only');
