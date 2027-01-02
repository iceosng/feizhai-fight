import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedCloseReentryCrossExtension as proof} from '../src/games/fat-fighter/ArmMotionEvidence';
const rows=JSON.parse(readFileSync('test/fixtures/measured-seated-cross-reentry-v170.json','utf8'));
const cp=<T>(x:T):T=>JSON.parse(JSON.stringify(x));
let seed=170,yes=0,no=0;const j=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32-.5;};
for(const q of rows){
 assert(proof(q.frames,q.side));
 for(let i=0;i<100;i++){
  const r=cp(q.frames),mirror=i%2===1,dx=j()*.006,dy=j()*.006;
  for(const f of r){
   f.at+=j()*.4;f.sourceAt+=j()*.3;
   for(const a of Object.values(f.arms) as any[]){a.rawWrist.x+=dx;a.rawShoulder.x+=dx;a.rawWrist.y+=dy;a.rawShoulder.y+=dy;a.borderY+=dy;a.metric.z+=j()*.002;a.elbow+=j()*.15;a.projectedElbow+=j()*.15;
    if(mirror){a.image.x*=-1;a.metric.x*=-1;a.elbowImage.x*=-1;a.rawWrist.x=4/3-a.rawWrist.x;a.rawShoulder.x=4/3-a.rawShoulder.x;}
   }if(mirror)[f.arms.left,f.arms.right]=[f.arms.right,f.arms.left];
  }
  const side=mirror?(q.side==='left'?'right':'left'):q.side;
  assert(proof(r,side));yes++;
  const reject=(fn:(x:any[])=>void)=>{const f=cp(r);fn(f);assert(!proof(f,side));no++;};
  reject(x=>x.splice(1,1));reject(x=>x[2].sourceInvalid=true);reject(x=>x[2].sourceAt=x[1].sourceAt);reject(x=>x[2].at+=120);
  reject(x=>delete x[1].arms[side]);reject(x=>x[2].arms[side].segments.confidence=.60);
  reject(x=>x[3].arms[side].projectedElbow=70);reject(x=>x[3].arms[side].elbow=105);reject(x=>x[3].arms[side].reach=x[0].arms[side].reach);
  reject(x=>x[3].arms[side].metric.z=x[0].arms[side].metric.z+.2);reject(x=>x[3].arms[side].rawWrist.x=x[0].arms[side].rawWrist.x);
  reject(x=>x[3].arms[side].rawShoulder.x+=.20);reject(x=>x[3].arms[side].image.y=.6);
  reject(x=>x[3].arms[side].image.x=0);reject(x=>x[3].arms[side].screenSpan=x[0].arms[side].screenSpan);
 }
}
console.log('SEATED CROSS REENTRY V170 PASS',yes,'matching',no,'adverse, actual measured source proof, no general accuracy claim');
