import assert from 'node:assert/strict';
import rows from './fixtures/measured-close-reacquire-v148.json';
import {observedCloseReciprocalDepthReacquire as accepts} from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type F=Parameters<typeof accepts>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
const flip=(fs:F[])=>fs.map(q=>{const z=structuredClone(q);z.arms={};for(const s of ['left','right']as const){const v=q.arms[s];if(!v)continue;const a=structuredClone(v);a.metric.x=-a.metric.x;a.image.x=-a.image.x;a.elbowImage.x=-a.elbowImage.x;a.rawWrist!.x=16/9-a.rawWrist!.x;a.rawShoulder!.x=16/9-a.rawShoulder!.x;if(a.hipImage)a.hipImage.x=-a.hipImage.x;z.arms[other(s)]=a;}return z;});
let matches=0,adverse=0;
for(const row of rows){const src=row.frames as unknown as F[],side=row.side as S;assert(accepts(src,side),row.file);
 for(let i=0;i<120;i++){
  const raw=structuredClone(src);for(const f of raw)for(const s of ['left','right']as const){const a=f.arms[s]!;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x+=(i%11-5)*.00003;p.y+=(i%7-3)*.00003;}}
  for(const [f,s]of [[raw,side],[flip(raw),other(side)]]as [F[],S][]){assert(accepts(f,s),row.file);matches++;
   const no=(mut:(f:F[])=>void)=>{const v=structuredClone(f);mut(v);assert(!accepts(v,s),row.file);adverse++};const n=f.length-1;
   no(x=>x[0].sourceInvalid=true);no(x=>x[1].sourceAt=x[0].sourceAt);no(x=>x[2].at+=150);no(x=>delete x[1].arms[s]);no(x=>delete x[2].arms[other(s)]);
   no(x=>x[1].arms[s]!.segments!.confidence=.60);no(x=>x[2].arms[other(s)]!.projectedElbow=130);no(x=>x[n].arms[s]!.projectedElbow=20);
   no(x=>x[n].arms[s]!.metric.z=x[0].arms[s]!.metric.z+.05);no(x=>x[n].arms[s]!.reach=x[0].arms[s]!.reach);no(x=>x[n].arms[other(s)]!.image.y=x[0].arms[other(s)]!.image.y);no(x=>x[n].arms[other(s)]!.metric.z=x[0].arms[other(s)]!.metric.z-.60);
   no(x=>x[n].arms[s]!.image.y=.5);no(x=>x[0].arms[s]!.screenSpan=.24);
  }
 }
}
console.log('V148 reciprocal depth reacquisition experiment',matches,'matching',adverse,'adverse; same subject two crop views, not independent accuracy');
