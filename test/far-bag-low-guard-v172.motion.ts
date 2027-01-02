import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedFarNativeLowGuardReentry as proof} from '../src/games/fat-fighter/ArmMotionEvidence';
const q=JSON.parse(readFileSync('test/fixtures/measured-far-bag-low-guard-v172.json','utf8'))[0];
const cp=<T>(v:T):T=>JSON.parse(JSON.stringify(v));
assert(proof(q.frames,q.side));
let seed=172,yes=0,no=0;const j=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32-.5;};
for(let i=0;i<200;i++){
 const r=cp(q.frames),mirror=i%2===1,dx=j()*.003,dy=j()*.003;
 for(const f of r){f.at+=j()*.2;f.sourceAt+=j()*.2;for(const a of Object.values(f.arms) as any[]){a.rawWrist.x+=dx;a.rawShoulder.x+=dx;a.rawWrist.y+=dy;a.rawShoulder.y+=dy;a.borderY+=dy;a.metric.z+=j()*.002;a.elbow+=j()*.1;a.projectedElbow+=j()*.1;if(mirror){a.image.x*=-1;a.metric.x*=-1;a.elbowImage.x*=-1;a.rawWrist.x=1-a.rawWrist.x;a.rawShoulder.x=1-a.rawShoulder.x;}}if(mirror)[f.arms.left,f.arms.right]=[f.arms.right,f.arms.left];}
 const side=mirror?'right':'left',opp=mirror?'left':'right';assert(proof(r,side));yes++;
 const reject=(g:(x:any[])=>void)=>{const f=cp(r);g(f);assert(!proof(f,side));no++;};
 reject(x=>x.splice(1,1));reject(x=>x[2].sourceInvalid=true);reject(x=>x[2].sourceAt=x[1].sourceAt);reject(x=>x[2].at+=100);
 reject(x=>delete x[1].arms[side]);reject(x=>delete x[1].arms[opp]);reject(x=>x[2].arms[side].segments.confidence=.6);reject(x=>x[2].arms[opp].segments.confidence=.6);
 reject(x=>x[4].arms[side].elbow=105);reject(x=>x[4].arms[side].projectedElbow=75);reject(x=>x[4].arms[side].reach=x[0].arms[side].reach);
 reject(x=>x[4].arms[side].metric.z=x[0].arms[side].metric.z);reject(x=>x[4].arms[side].rawWrist.x=x[0].arms[side].rawWrist.x);
 reject(x=>x[4].arms[opp].rawWrist.y=x[0].arms[opp].rawWrist.y);reject(x=>x[4].arms[opp].projectedElbow=90);
 reject(x=>x[4].arms[side].rawShoulder.x=x[0].arms[side].rawShoulder.x);
}
console.log('FAR BAG LOW GUARD V172 PASS',yes,'matching',no,'adverse; actual measured source proof');
