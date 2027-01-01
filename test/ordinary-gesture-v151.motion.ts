import assert from 'node:assert/strict';
import rows from './fixtures/measured-ordinary-gesture-v151.json';
import {observedSparseOuterArcReturn as arc,observedSparseCompactCrossDown as cross,observedSparseLapReturn as lap} from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type F=Parameters<typeof arc>[0][number];type A=Parameters<typeof arc>[2];
const other=(s:S):S=>s==='left'?'right':'left';
const mirror=(a:A)=>{const v=structuredClone(a);v.metric.x=-v.metric.x;v.image.x=-v.image.x;v.elbowImage.x=-v.elbowImage.x;if(v.rawWrist)v.rawWrist.x=16/9-v.rawWrist.x;if(v.rawShoulder)v.rawShoulder.x=16/9-v.rawShoulder.x;if(v.hipImage)v.hipImage.x=-v.hipImage.x;return v;};
const flip=(fs:F[])=>fs.map(f=>{const z=structuredClone(f);z.arms={};for(const s of ['left','right']as const){if(f.arms[s])z.arms[other(s)]=mirror(f.arms[s]!);}return z;});
let match=0,bad=0;
for(const row of rows){const frames=row.frames as unknown as F[],side=row.side as S,peak=row.peak as A,rest=row.rest as A;
 const accept=(f:F[],s:S,p:A,r:A)=>row.kind==='arc'?arc(f,s,p,r):row.kind==='cross'?cross(f,s,p,r):lap(f,s);
 assert(accept(frames,side,peak,rest),row.kind);
 for(let i=0;i<120;i++){
 const fs=structuredClone(frames);for(const f of fs)for(const s of ['left','right']as const){const a=f.arms[s]!;if(a.rawWrist)a.rawWrist.x+=(i%9-4)*.00001;if(a.rawShoulder)a.rawShoulder.x+=(i%9-4)*.00001;}
 for(const [f,s,p,r]of [[fs,side,peak,rest],[flip(fs),other(side),mirror(peak),mirror(rest)]]as [F[],S,A,A][]){
 assert(accept(f,s,p,r),row.kind);match++;
 const no=(fn:(v:F[])=>void)=>{const z=structuredClone(f);fn(z);assert(!accept(z,s,p,r),row.kind);bad++;};
 no(z=>z[1].sourceInvalid=true);no(z=>z[1].sourceAt=z[0].sourceAt);no(z=>z[3].at+=200);no(z=>delete z[1].arms[s]);no(z=>delete z[2].arms[other(s)]);no(z=>z[1].arms[s]!.segments!.confidence=.1);
 }}
}
console.log('V151 ordinary gesture',match,'matching',bad,'adverse; one adult ordinary gestures, veto only');
