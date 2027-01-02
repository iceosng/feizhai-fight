import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedConversationalFinish as close, observedDistantPairedHighLift as distant} from '../src/games/fat-fighter/ArmMotionEvidence';
const rows=JSON.parse(readFileSync('test/fixtures/measured-sign-false-v182.json','utf8'));
const clone=<T>(p:T):T=>JSON.parse(JSON.stringify(p));
const check=(q:any)=>q.profile==='upper'?close(q.frames,q.side,q.kind,q.peak,q.rest):distant(q.frames,q.side);
let seed=182,yes=0,no=0;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32-.5;};
for(const row of rows){
 assert(check(row),row.file+' '+row.kind);
 for(let i=0;i<240;i++){
  const q=clone(row),mirror=i%2===1,dx=rand()*.002,dy=rand()*.002;
  const change=(a:any)=>{a.rawWrist.x+=dx;a.rawShoulder.x+=dx;a.rawWrist.y+=dy;a.rawShoulder.y+=dy;a.metric.z+=rand()*.0002;
    if(mirror){a.image.x*=-1;a.metric.x*=-1;a.elbowImage.x*=-1;if(a.hipImage)a.hipImage.x*=-1;a.rawWrist.x=1.78-a.rawWrist.x;a.rawShoulder.x=1.78-a.rawShoulder.x;}};
  for(const f of q.frames){f.at+=rand()*.1;f.sourceAt+=rand()*.1;for(const a of Object.values(f.arms))change(a);
    if(mirror)[f.arms.left,f.arms.right]=[f.arms.right,f.arms.left];}
  change(q.peak);change(q.rest);if(mirror)q.side=q.side==='left'?'right':'left';
  assert(check(q),row.file+' matching');yes++;
  const reject=(g:(x:any)=>void)=>{const r=clone(q);g(r);assert(!check(r),row.file+' adverse');no++;};
  reject(x=>x.frames.splice(1,1));reject(x=>x.frames[1].sourceInvalid=true);reject(x=>x.frames[1].sourceAt=x.frames[0].sourceAt);
  reject(x=>x.frames[2].at+=150);reject(x=>delete x.frames[1].arms[x.side]);reject(x=>delete x.frames[1].arms[x.side==='left'?'right':'left']);
  reject(x=>x.frames[2].arms[x.side].segments.confidence=.50);reject(x=>x.frames[2].arms[x.side==='left'?'right':'left'].segments.confidence=.7);
  reject(x=>x.frames[2].arms[x.side].rawShoulder.x+=.2);reject(x=>x.frames[2].arms[x.side].screenSpan*=.5);
  reject(x=>x.frames[3].arms[x.side].elbow=165);reject(x=>x.frames[3].arms[x.side].projectedElbow=170);
  reject(x=>x.frames[3].arms[x.side].metric.z=-1.6);reject(x=>x.frames[3].arms[x.side].rawWrist.x+=.55);
  if(q.profile==='upper'){reject(x=>x.rest.segments.confidence=.4);reject(x=>x.peak.rawWrist.x=NaN);}
 }
}
console.log('SIGN TRANSPORT V182 PASS',yes,'matching',no,'adverse variants');
