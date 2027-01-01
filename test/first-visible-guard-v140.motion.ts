import assert from 'node:assert/strict';
import rows from './fixtures/measured-first-visible-guard-v140.json';
import {observedCloseInitialLowGuardLaunch as proof} from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type F=Parameters<typeof proof>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
const flip=(f:F[])=>f.map(q=>{const z=structuredClone(q);z.arms={};for(const s of ['left','right']as const){const v=q.arms[s];if(!v)continue;const a=structuredClone(v);a.metric.x=-a.metric.x;a.image.x=-a.image.x;a.elbowImage.x=-a.elbowImage.x;a.rawWrist!.x=1-a.rawWrist!.x;a.rawShoulder!.x=1-a.rawShoulder!.x;z.arms[other(s)]=a;}return z;});
let tested=0,adverse=0;
for(const row of rows){const fs=row.frames as unknown as F[];assert(proof(fs,'right'),row.file);for(let n=0;n<100;n++){const v=structuredClone(fs),k=.9997+(n%7)*.0001,dx=(n%7-3)*.00003,dy=(n%9-4)*.00003;for(const x of v)for(const s of ['left','right']as const){const a=x.arms[s]!;a.screenSpan*=k;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*k+dx;p.y=p.y*k+dy;}}
 for(const [f,s] of [[v,'right'],[flip(v),'left']]as [F[],S][]){assert(proof(f,s),row.file);tested++;const no=(mut:(q:F[])=>void)=>{const x=structuredClone(f);mut(x);assert(!proof(x,s),row.file);adverse++};
 no(x=>x[0].sourceInvalid=true);no(x=>x[1].sourceAt=x[0].sourceAt);no(x=>x[3].at+=160);no(x=>delete x[0].arms[s]);no(x=>delete x[1].arms[other(s)]);no(x=>x[0].arms[s]!.segments!.confidence=.20);no(x=>x[1].arms[other(s)]!.segments!.confidence=.20);no(x=>x[0].arms[s]!.image.y=.09);no(x=>x[3].arms[s]!.reach=x[1].arms[s]!.reach+.05);no(x=>x[3].arms[s]!.metric.z=x[1].arms[s]!.metric.z+.1);no(x=>x[3].arms[other(s)]!.rawWrist!.y+=.17);no(x=>x[3].arms[s]!.rawWrist!.x=1.1);no(x=>x[3].arms[s]!.rawWrist!.y=x[0].arms[s]!.rawWrist!.y);no(x=>x[0].arms[s]!.rearmQuality=false);
 }
}}
console.log('Experimental V140 first visible guard',tested,'matching',adverse,'adverse controls; not independent accuracy');
