import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedCloseCrossedHandHold} from '../src/games/fat-fighter/ArmMotionEvidence';
const m=JSON.parse(readFileSync('test/fixtures/measured-armenia-crossed-hold-v169.json','utf8'));
const cp=<T>(x:T):T=>JSON.parse(JSON.stringify(x));
const check=(q:any,side:'left'|'right')=>observedCloseCrossedHandHold(q.frames,side,q.peak,q.rest);
let seed=169,yes=0,no=0;const j=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32-.5;};
assert(check(m,'right'));
for(let k=0;k<180;k++){
 const q=cp(m),mirror=k%2===1,dx=j()*.01,dy=j()*.01,scale=1+j()*.018;
 const transform=(a:any)=>{a.rawWrist.x+=dx;a.rawShoulder.x+=dx;a.rawWrist.y+=dy;a.rawShoulder.y+=dy;a.borderY+=dy;a.screenSpan*=scale;a.metric.z+=j()*.003;
  if(mirror){a.rawWrist.x=1-a.rawWrist.x;a.rawShoulder.x=1-a.rawShoulder.x;a.image.x*=-1;a.metric.x*=-1;a.elbowImage.x*=-1;}
 };
 for(const f of q.frames){f.at+=j()*.5;f.sourceAt+=j()*.4;Object.values(f.arms).forEach(transform);if(mirror)[f.arms.left,f.arms.right]=[f.arms.right,f.arms.left];}
 transform(q.rest);transform(q.peak);
 const side=mirror?'left':'right',other=mirror?'right':'left';assert(check(q,side));yes++;
 const reject=(fn:(z:any)=>void)=>{const z=cp(q);fn(z);assert(!check(z,side));no++;};
 reject(z=>z.frames.splice(1,1));reject(z=>z.frames[1].sourceAt=z.frames[0].sourceAt);reject(z=>z.frames[2].at+=90);
 reject(z=>delete z.frames[1].arms[other]);reject(z=>z.frames[1].arms[side].segments.confidence=.6);
 reject(z=>z.peak.metric.z=z.rest.metric.z-.3);reject(z=>z.peak.reach=z.rest.reach+.4);reject(z=>z.rest.projectedElbow=80);
 reject(z=>z.frames[3].arms[side].rawWrist.x+=.4);reject(z=>z.frames[3].arms[other].rawWrist.y=z.frames[3].arms[side].rawWrist.y);
 reject(z=>z.frames[3].arms[other].image.y=.3);reject(z=>z.frames[3].arms[side].projectedElbow=145);
}
console.log('ARMENIA CROSSED HOLD V169 PASS',yes,'matching',no,'adverse; real numeric fixture, no overall accuracy credit.');
