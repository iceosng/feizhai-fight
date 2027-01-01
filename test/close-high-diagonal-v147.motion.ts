import assert from 'node:assert/strict';
import rows from './fixtures/measured-close-high-diagonal-v147.json';
import {observedCloseHighDiagonalOpening as accepts} from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type F=Parameters<typeof accepts>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
const flip=(fs:F[])=>fs.map(q=>{const z=structuredClone(q);z.arms={};for(const s of ['left','right']as const){const v=q.arms[s];if(!v)continue;const a=structuredClone(v);a.metric.x=-a.metric.x;a.image.x=-a.image.x;a.elbowImage.x=-a.elbowImage.x;a.rawWrist!.x=16/9-a.rawWrist!.x;a.rawShoulder!.x=16/9-a.rawShoulder!.x;if(a.hipImage)a.hipImage.x=-a.hipImage.x;z.arms[other(s)]=a;}return z;});
let matches=0,adverse=0;
for(const row of rows){const src=row.frames as unknown as F[],side=row.side as S;assert(accepts(src,side),row.file);
 for(let i=0;i<120;i++){
  const raw=structuredClone(src);
  for(const f of raw)for(const s of ['left','right']as const){const a=f.arms[s]!;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x+=(i%11-5)*.00003;p.y+=(i%7-3)*.00003;}}
  for(const [f,s]of [[raw,side],[flip(raw),other(side)]]as [F[],S][]){
   assert(accepts(f,s));matches++;
   const no=(mut:(f:F[])=>void)=>{const v=structuredClone(f);mut(v);assert(!accepts(v,s));adverse++};
   no(x=>x[0].sourceInvalid=true);no(x=>x[1].sourceAt=x[0].sourceAt);no(x=>x[2].at+=150);no(x=>delete x[1].arms[s]);no(x=>delete x[2].arms[other(s)]);
   no(x=>x[1].arms[s]!.segments!.confidence=.60);no(x=>x[2].arms[other(s)]!.projectedElbow=130);no(x=>x[3].arms[s]!.projectedElbow=45);
   no(x=>x[2].arms[s]!.metric.z=x[0].arms[s]!.metric.z+.05);no(x=>x[2].arms[s]!.reach=x[0].arms[s]!.reach);no(x=>x[3].arms[s]!.rawWrist!.y=x[3].arms[s]!.rawShoulder!.y+.08);no(x=>x[3].arms[other(s)]!.rawWrist!.y=x[3].arms[other(s)]!.rawShoulder!.y-.35);
   no(x=>x[3].arms[s]!.image.y=.20);no(x=>x[0].arms[s]!.screenSpan=.10);
  }
 }
}
console.log('V147 high diagonal actual pulse proof',matches,'matching',adverse,'adverse; same measured event, not independent accuracy');
