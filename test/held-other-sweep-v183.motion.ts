import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedDistantHeldOtherSweep as check} from '../src/games/fat-fighter/ArmMotionEvidence';
const [row]=JSON.parse(readFileSync('test/fixtures/measured-held-other-sweep-v183.json','utf8'));
let seed=183,n=0,no=0;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32-.5};
const copy=<T>(x:T):T=>JSON.parse(JSON.stringify(x));
for(let i=0;i<240;i++){
 const q=copy(row),mirror=i%2,dx=rnd()*.002,dy=rnd()*.002;
 for(const f of q.frames){f.sourceAt+=rnd()*.1;f.at+=rnd()*.1;for(const a of Object.values(f.arms)as any[]){a.rawWrist.x+=dx;a.rawShoulder.x+=dx;a.rawWrist.y+=dy;a.rawShoulder.y+=dy;a.metric.z+=rnd()*.0002;if(mirror){a.image.x*=-1;a.metric.x*=-1;a.elbowImage.x*=-1;if(a.hipImage)a.hipImage.x*=-1;a.rawWrist.x=1.78-a.rawWrist.x;a.rawShoulder.x=1.78-a.rawShoulder.x;}}if(mirror)[f.arms.left,f.arms.right]=[f.arms.right,f.arms.left];}
 if(mirror)q.side=q.side==='left'?'right':'left';
 assert.strictEqual(check(q.frames,q.side),q.frames[1].arms[q.side],'return measured central rest not first crossing');n++;
 const reject=(g:(x:any)=>void)=>{const x=copy(q);g(x);assert(!check(x.frames,x.side));no++;};
 reject(x=>x.frames.splice(1,1));reject(x=>x.frames[1].sourceInvalid=true);reject(x=>x.frames[1].sourceAt=x.frames[0].sourceAt);reject(x=>x.frames[2].at+=150);
 reject(x=>delete x.frames[1].arms[x.side]);reject(x=>delete x.frames[1].arms[x.side==='left'?'right':'left']);reject(x=>x.frames[2].arms[x.side].segments.confidence=.5);
 reject(x=>x.frames[2].arms[x.side==='left'?'right':'left'].segments.confidence=.55);reject(x=>x.frames[2].arms[x.side].rawShoulder.x+=.2);reject(x=>x.frames[2].arms[x.side].screenSpan*=.5);
 reject(x=>x.frames[3].arms[x.side].elbow=155);reject(x=>x.frames[3].arms[x.side].projectedElbow=155);reject(x=>x.frames[3].arms[x.side].metric.z=-1.4);
 reject(x=>x.frames[1].arms[x.side].projectedElbow=50);reject(x=>x.frames[2].arms[x.side].projectedElbow=50);reject(x=>x.frames[3].arms[x.side].rawWrist.x+=.5);
 reject(x=>x.frames[2].arms[x.side==='left'?'right':'left'].image.y=.2);
}
console.log('HELD OTHER SWEEP V183 PASS',n,'matching',no,'adverse variants');
