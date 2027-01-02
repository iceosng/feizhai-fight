import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {observedCloseNativeFirstCrossOpening as proof} from '../src/games/fat-fighter/ArmMotionEvidence';
const rows=JSON.parse(readFileSync('test/fixtures/measured-short-bag-v174.json','utf8'));
const q=rows.find((x:any)=>x.file.includes('white')),m=q.frames.filter((f:any)=>f.sourceAt>=200&&f.sourceAt<=300);assert(proof(m,'left'));
const green=rows.find((x:any)=>x.file.includes('green'));for(let i=0;i<=green.frames.length-4;i++)for(const side of ['left','right'] as const)assert(!proof(green.frames.slice(i,i+4),side));
const cp=<T>(x:T):T=>JSON.parse(JSON.stringify(x));let seed=174,yes=0,no=0;const j=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32-.5;};
for(let i=0;i<200;i++){
 const r=cp(m),mirror=i%2===1,dx=j()*.002,dy=j()*.002;
 for(const f of r){f.at+=j()*.15;f.sourceAt+=j()*.15;for(const a of Object.values(f.arms) as any[]){a.rawWrist.x+=dx;a.rawShoulder.x+=dx;a.rawWrist.y+=dy;a.rawShoulder.y+=dy;a.borderY+=dy;a.metric.z+=j()*.0005;if(mirror){a.image.x*=-1;a.metric.x*=-1;a.elbowImage.x*=-1;if(a.hipImage)a.hipImage.x*=-1;a.rawWrist.x=4/3-a.rawWrist.x;a.rawShoulder.x=4/3-a.rawShoulder.x;}}
 if(mirror)[f.arms.left,f.arms.right]=[f.arms.right,f.arms.left];}
 const side=mirror?'right':'left',opp=mirror?'left':'right';assert(proof(r,side));yes++;
 const reject=(g:(x:any[])=>void)=>{const f=cp(r);g(f);assert(!proof(f,side));no++;};
 reject(x=>x.splice(1,1));reject(x=>x[2].sourceInvalid=true);reject(x=>x[2].sourceAt=x[1].sourceAt);reject(x=>x[2].at+=100);
 reject(x=>delete x[1].arms[side]);reject(x=>delete x[1].arms[opp]);reject(x=>x[2].arms[side].segments.confidence=.4);reject(x=>x[2].arms[opp].segments.confidence=.4);
 reject(x=>x[3].arms[side].elbow=100);reject(x=>x[3].arms[side].projectedElbow=40);reject(x=>x[3].arms[side].reach=1);reject(x=>x[3].arms[side].metric.z=-.8);
 reject(x=>x[3].arms[side].rawWrist.x=x[0].arms[side].rawWrist.x);reject(x=>x[3].arms[side].rawShoulder.x+=.10);reject(x=>x[3].arms[opp].rawWrist.y=x[0].arms[opp].rawWrist.y);reject(x=>x[3].arms[opp].image.y=.1);
}
console.log('SHORT BAG V174 PASS',yes,'matching',no,'adverse, green early clip remains unsupported');
