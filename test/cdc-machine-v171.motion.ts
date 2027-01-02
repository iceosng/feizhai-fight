import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedClosePairedDescendingExtension as descend,observedCloseWeakFixedWristArc as weak,observedFarFoldedPairedHandleLift as lift} from '../src/games/fat-fighter/ArmMotionEvidence';
const rows=JSON.parse(readFileSync('test/fixtures/measured-cdc-machine-v171.json','utf8'));
const functions=[descend,weak,lift];
const cp=<T>(x:T):T=>JSON.parse(JSON.stringify(x));
let seed=171,yes=0,no=0;const j=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32-.5;};
for(const [idx,q] of rows.entries()){
 const fn=functions[idx],measured=q.frames.slice(-4);assert(fn(measured,q.side),'actual trace '+idx);
 for(let i=0;i<100;i++){
  const r=cp(measured),mirror=i%2===1,dx=j()*.003,dy=j()*.003,aspect=idx===2?1:4/3;
  for(const f of r){
   f.at+=j()*.2;f.sourceAt+=j()*.2;
   for(const a of Object.values(f.arms) as any[]){a.rawWrist.x+=dx;a.rawShoulder.x+=dx;a.rawWrist.y+=dy;a.rawShoulder.y+=dy;a.borderY+=dy;a.metric.z+=j()*.001;a.elbow+=j()*.1;a.projectedElbow+=j()*.1;
    if(mirror){a.image.x*=-1;a.metric.x*=-1;a.elbowImage.x*=-1;a.rawWrist.x=aspect-a.rawWrist.x;a.rawShoulder.x=aspect-a.rawShoulder.x;}
   }if(mirror)[f.arms.left,f.arms.right]=[f.arms.right,f.arms.left];
  }
  const side=mirror?(q.side==='left'?'right':'left'):q.side,opp=side==='left'?'right':'left';
  assert(fn(r,side),idx+' matched');yes++;
  const reject=(g:(x:any[])=>void)=>{const f=cp(r);g(f);assert(!fn(f,side),idx+' adverse');no++;};
  reject(x=>x.splice(1,1));reject(x=>x[2].sourceInvalid=true);reject(x=>x[2].sourceAt=x[1].sourceAt);reject(x=>x[2].at+=100);
  reject(x=>delete x[1].arms[side]);reject(x=>delete x[1].arms[opp]);reject(x=>x[2].arms[side].segments.confidence=.20);reject(x=>x[2].arms[opp].segments.confidence=.20);
  reject(x=>x[3].arms[side].reach+=.40);reject(x=>x[3].arms[side].elbow=165);
  reject(x=>x[3].arms[side].rawWrist.y+=.12*(idx===0?-1:1));reject(x=>x[3].arms[side].rawShoulder.x+=.10);
  if(idx===0){reject(x=>x[3].arms[opp].rawWrist.y=x[0].arms[opp].rawWrist.y);reject(x=>x[3].arms[side].image.x=0);}
  if(idx===1){reject(x=>x[3].arms[side].segments.confidence=.95);reject(x=>x[3].arms[side].rawShoulder.y=x[0].arms[side].rawShoulder.y);}
  if(idx===2){reject(x=>x[3].arms[opp].elbow=110);reject(x=>x[3].arms[side].metric.z-=.30);}
 }
}
console.log('CDC MACHINE V171 PASS',yes,'matching',no,'adverse, measured geometric evidence only');
