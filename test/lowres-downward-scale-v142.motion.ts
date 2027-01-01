import assert from 'node:assert/strict';
import rows from './fixtures/measured-lowres-downward-scale-v142.json';
import {observedUnpairedDownwardScaleHook as accepts} from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type F=Parameters<typeof accepts>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
const flip=(f:F[])=>f.map(q=>{const z=structuredClone(q);z.arms={};for(const s of ['left','right']as const){const v=q.arms[s];if(!v)continue;const a=structuredClone(v);a.metric.x=-a.metric.x;a.image.x=-a.image.x;a.elbowImage.x=-a.elbowImage.x;a.rawWrist!.x=1-a.rawWrist!.x;a.rawShoulder!.x=1-a.rawShoulder!.x;z.arms[other(s)]=a;}return z;});
let tested=0,adverse=0;
for(const row of rows){const fs=row.frames as unknown as F[],side=row.side as S;assert(accepts(fs,side),row.file);
for(let n=0;n<100;n++){const v=structuredClone(fs),k=.9997+(n%7)*.0001,dx=(n%7-3)*.00003,dy=(n%9-4)*.00003;
for(const x of v)for(const s of ['left','right']as const){const a=x.arms[s];if(!a)continue;a.screenSpan*=k;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*k+dx;p.y=p.y*k+dy;}}
for(const [f,s] of [[v,side],[flip(v),other(side)]]as [F[],S][]){assert(accepts(f,s),row.file);tested++;
const no=(mut:(q:F[])=>void)=>{const x=structuredClone(f);mut(x);assert(!accepts(x,s),row.file);adverse++};
no(x=>x[0].sourceInvalid=true);no(x=>x[1].sourceAt=x[0].sourceAt);no(x=>x[3].at+=160);
no(x=>delete x[0].arms[s]);no(x=>x[3].arms[other(s)]=structuredClone(x[3].arms[s]!));no(x=>x[0].arms[s]!.segments!.confidence=.20);
no(x=>x[3].arms[s]!.screenSpan=x[0].arms[s]!.screenSpan);no(x=>x[3].arms[s]!.projectedElbow=90);no(x=>x[3].arms[s]!.metric.z=-1.6);no(x=>x[3].arms[s]!.rawWrist!.y=.5);
no(x=>x[3].arms[s]!.rawShoulder!.y=x[0].arms[s]!.rawShoulder!.y+.15);no(x=>x[3].arms[s]!.rawWrist!.x=x[0].arms[s]!.rawWrist!.x+.1);
no(x=>x[3].arms[s]!.reach=1.00);no(x=>x[2].arms[s]!.metric.y=.5);
}}}
console.log('Experimental V142 lowres downward scale hook',tested,'matching',adverse,'adverse; same actor independent accuracy unavailable');
