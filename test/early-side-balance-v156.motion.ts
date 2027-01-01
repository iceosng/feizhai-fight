import assert from 'node:assert/strict';
import rows from './fixtures/measured-early-side-balance-v156.json';
import {observedDistantEarlySideLeanBalance as accepts} from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type F=Parameters<typeof accepts>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
const flip=(fs:F[])=>fs.map(f=>{const z=structuredClone(f);z.arms={};for(const s of ['left','right']as const){const v=structuredClone(f.arms[s]!);v.metric.x=-v.metric.x;v.image.x=-v.image.x;v.elbowImage.x=-v.elbowImage.x;v.rawWrist!.x=4/3-v.rawWrist!.x;v.rawShoulder!.x=4/3-v.rawShoulder!.x;v.hipImage!.x=-v.hipImage!.x;z.arms[other(s)]=v;}return z;});
let match=0,bad=0;
for(const row of rows){const src=row.frames as unknown as F[],side=row.side as S;assert(accepts(src,side));
 for(let i=0;i<120;i++){
 const j=structuredClone(src);for(const f of j)for(const s of ['left','right']as const){f.arms[s]!.rawWrist!.x+=(i%9-4)*.00001;f.arms[s]!.rawShoulder!.x+=(i%9-4)*.00001;}
 for(const [f,s]of [[j,side],[flip(j),other(side)]]as [F[],S][]){
 assert(accepts(f,s));match++;
 const no=(fn:(v:F[])=>void)=>{const q=structuredClone(f);fn(q);assert(!accepts(q,s));bad++;};
 no(q=>q[1].sourceInvalid=true);no(q=>q[2].sourceAt=q[1].sourceAt);no(q=>q[3].at+=200);no(q=>delete q[1].arms[s]);no(q=>delete q[2].arms[other(s)]);no(q=>q[3].arms[s]!.segments!.confidence=.1);no(q=>delete q[1].arms[s]!.hipImage);no(q=>q[3].arms[s]!.metric.z-=.3);no(q=>q[3].arms[other(s)]!.rawShoulder!.y=q[0].arms[other(s)]!.rawShoulder!.y);no(q=>q[3].arms[s]!.projectedElbow=55);no(q=>q[3].arms[other(s)]!.image.y=.7);no(q=>q[2].arms[s]!.projectedElbow=88);
 }}
}
console.log('V156 measured earlier reciprocal side balance',match,'matching',bad,'adverse; same development actor, no anticipation');
