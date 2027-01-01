import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedDistantLowHandleRelease} from '../src/games/fat-fighter/ArmMotionEvidence';
const measured=JSON.parse(readFileSync('test/fixtures/measured-brompton-low-handle-v164.json','utf8'));
const cp=<T>(x:T):T=>JSON.parse(JSON.stringify(x));let seed=164,yes=0,no=0;
const j=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32-.5;};
assert(observedDistantLowHandleRelease(measured,'left'),'real observed four frames');
for(let n=0;n<240;n++){
 const m=n%2===1,scale=1+j()*.025,tx=j()*.012,ty=j()*.012;const rows=cp(measured);
 for(const f of rows){f.at+=j()*.4;f.sourceAt+=j()*.3;
  for(const a of Object.values(f.arms) as any[]){
   a.screenSpan*=scale;a.rawWrist.x+=tx;a.rawShoulder.x+=tx;a.rawWrist.y+=ty;a.rawShoulder.y+=ty;a.borderY+=ty;a.metric.z+=j()*.004;a.elbow+=j()*.3;a.projectedElbow+=j()*.3;
   if(m){a.metric.x=-a.metric.x;a.image.x=-a.image.x;a.elbowImage.x=-a.elbowImage.x;a.hipImage.x=-a.hipImage.x;a.rawWrist.x=1-a.rawWrist.x;a.rawShoulder.x=1-a.rawShoulder.x;}
  }
  if(m)[f.arms.left,f.arms.right]=[f.arms.right,f.arms.left];
 }
 const side=m?'right':'left',other=m?'left':'right';assert(observedDistantLowHandleRelease(rows,side));yes++;
 const reject=(fn:(x:any[])=>void)=>{const x=cp(rows);fn(x);assert(!observedDistantLowHandleRelease(x,side));no++;};
 reject(x=>x.splice(1,1));reject(x=>{x[1].sourceAt=x[0].sourceAt;});reject(x=>{x[2].sourceInvalid=true;});reject(x=>{x[2].at+=95;});
 reject(x=>{delete x[2].arms[other];});reject(x=>{x[2].arms[side].segments.confidence=.6;});
 reject(x=>{x[3].arms[side].metric.z=-.8;});reject(x=>{x[1].arms[side].image.y=.6;});
 reject(x=>{x[3].arms[side].hipImage.y=-1;});reject(x=>{x[3].arms[side].rawWrist.y=x[0].arms[side].rawWrist.y-.03;});
 reject(x=>{x[3].arms[other].reach+=.3;});reject(x=>{x[3].arms[side].screenSpan=.25;});
 reject(x=>{x[0].arms[side].projectedElbow=60;});reject(x=>{x[3].arms[side].rawShoulder.x=x[0].arms[side].rawShoulder.x;});
}
console.log('BROMPTON LOW HANDLE RELEASE V164 PASS',yes,'matching',no,'adverse, actual measured fixture, no inferred keypoint or camera accuracy credit.');
