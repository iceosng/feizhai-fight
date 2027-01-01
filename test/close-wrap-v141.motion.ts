import assert from 'node:assert/strict';
import rows from './fixtures/measured-close-wrap-v141.json';
import {observedCloseWrapCrossContactTransport as reject} from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type F=Parameters<typeof reject>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
const flip=(f:F[])=>f.map(q=>{const z=structuredClone(q);z.arms={};for(const s of ['left','right']as const){const v=q.arms[s];if(!v)continue;const a=structuredClone(v);a.metric.x=-a.metric.x;a.image.x=-a.image.x;a.elbowImage.x=-a.elbowImage.x;a.rawWrist!.x=1-a.rawWrist!.x;a.rawShoulder!.x=1-a.rawShoulder!.x;z.arms[other(s)]=a;}return z;});
let tested=0,adverse=0;
for(const row of rows){const fs=row.frames as unknown as F[],side=row.side as S;assert(reject(fs,side),row.file);for(let n=0;n<100;n++){const v=structuredClone(fs),k=.9997+(n%7)*.0001,dx=(n%7-3)*.00003,dy=(n%9-4)*.00003;for(const x of v)for(const s of ['left','right']as const){const a=x.arms[s]!;a.screenSpan*=k;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*k+dx;p.y=p.y*k+dy;}}
 for(const [f,s] of [[v,side],[flip(v),other(side)]]as [F[],S][]){assert(reject(f,s),row.file);tested++;const no=(mut:(q:F[])=>void)=>{const x=structuredClone(f);mut(x);assert(!reject(x,s),row.file);adverse++};
 no(x=>x[0].sourceInvalid=true);no(x=>x[1].sourceAt=x[0].sourceAt);no(x=>x[6].at+=160);no(x=>delete x[0].arms[s]);no(x=>delete x[1].arms[other(s)]);no(x=>x[0].arms[s]!.segments!.confidence=.20);no(x=>x[1].arms[other(s)]!.segments!.confidence=.20);no(x=>x[6].arms[s]!.elbow=150);no(x=>x[6].arms[s]!.metric.z=-1.2);no(x=>x[6].arms[other(s)]!.rawWrist!.x=.5);no(x=>x[6].arms[s]!.rawWrist!.y=.1);no(x=>x[6].arms[s]!.rawShoulder!.x=.5);
 }
}}
console.log('Experimental V141 close hand wrap',tested,'matching',adverse,'adverse; not independent accuracy');
