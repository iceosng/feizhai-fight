import assert from 'node:assert/strict';
import rows from './fixtures/measured-uwiom03-low-placement-v145.json';
import {observedSparseLowPlacementCross as accepts} from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type F=Parameters<typeof accepts>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
const flip=(fs:F[])=>fs.map(q=>{const z=structuredClone(q);z.arms={};for(const s of ['left','right']as const){const v=q.arms[s];if(!v)continue;const a=structuredClone(v);a.metric.x=-a.metric.x;a.image.x=-a.image.x;a.elbowImage.x=-a.elbowImage.x;a.rawWrist!.x=4/3-a.rawWrist!.x;a.rawShoulder!.x=4/3-a.rawShoulder!.x;if(a.hipImage)a.hipImage.x=-a.hipImage.x;z.arms[other(s)]=a;}return z;});
let matching=0,adverse=0;
for(const row of rows){const source=row.frames as unknown as F[],side=row.side as S;assert(accepts(source,side));for(let j=0;j<100;j++){
 const fs=structuredClone(source);for(const f of fs)for(const s of ['left','right']as const){const a=f.arms[s]!;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x+=(j%7-3)*.00003;p.y+=(j%9-4)*.00003;}}
 for(const [f,s] of [[fs,side],[flip(fs),other(side)]]as [F[],S][]){assert(accepts(f,s));matching++;
  const no=(mut:(x:F[])=>void)=>{const v=structuredClone(f);mut(v);assert(!accepts(v,s));adverse++};
  no(x=>x[0].sourceInvalid=true);no(x=>x[1].sourceAt=x[0].sourceAt);no(x=>x[2].at+=100);no(x=>delete x[1].arms[s]);no(x=>delete x[0].arms[other(s)]);
  no(x=>x[1].arms[s]!.segments!.confidence=.4);no(x=>x[1].arms[other(s)]!.segments!.confidence=.9);no(x=>x[2].arms[s]!.screenSpan=x[0].arms[s]!.screenSpan);no(x=>x[0].arms[s]!.image.y=.5);
  no(x=>x[2].arms[s]!.metric.z=x[0].arms[s]!.metric.z-.4);no(x=>x[2].arms[s]!.reach=x[0].arms[s]!.reach+.2);no(x=>x[2].arms[s]!.elbow=x[0].arms[s]!.elbow);no(x=>x[2].arms[s]!.rawWrist!.x=x[0].arms[s]!.rawWrist!.x);no(x=>x[2].arms[other(s)]!.metric.z=x[0].arms[other(s)]!.metric.z);
 }
}}
console.log('V145 sparse low placement cross veto',matching,'matching',adverse,'adverse; measured ordinary source, not independent accuracy');
