import assert from 'node:assert/strict';
import rows from './fixtures/measured-uwiom-shelf-v146.json';
import {observedDistantShelfLift as shelf,observedDistantPairedLowPlacement as placement} from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type F=Parameters<typeof shelf>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
const flip=(fs:F[])=>fs.map(q=>{const z=structuredClone(q);z.arms={};for(const s of ['left','right']as const){const v=q.arms[s];if(!v)continue;const a=structuredClone(v);a.metric.x=-a.metric.x;a.image.x=-a.image.x;a.elbowImage.x=-a.elbowImage.x;a.rawWrist!.x=4/3-a.rawWrist!.x;a.rawShoulder!.x=4/3-a.rawShoulder!.x;if(a.hipImage)a.hipImage.x=-a.hipImage.x;z.arms[other(s)]=a;}return z;});
let matching=0,adverse=0;
for(const row of rows){const src=row.frames as unknown as F[],s=row.side as S,accept=row.file.includes('overhead')?shelf:placement;assert(accept(src,s),row.file);
 for(let j=0;j<100;j++){
 const fs=structuredClone(src);for(const f of fs)for(const side of ['left','right']as const){const a=f.arms[side]!;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x+=(j%7-3)*.00003;p.y+=(j%9-4)*.00003;}}
 for(const [f,side]of [[fs,s],[flip(fs),other(s)]]as [F[],S][]){assert(accept(f,side),row.file);matching++;
 const no=(mut:(x:F[])=>void)=>{const v=structuredClone(f);mut(v);assert(!accept(v,side),row.file);adverse++};
 no(x=>x[0].sourceInvalid=true);no(x=>x[1].sourceAt=x[0].sourceAt);no(x=>x[1].at+=180);no(x=>delete x[1].arms[side]);no(x=>delete x[0].arms[other(side)]);no(x=>x[0].arms[side]!.segments!.confidence=.3);no(x=>x[0].arms[other(side)]!.segments!.confidence=.3);no(x=>x[0].arms[side]!.screenSpan=.2);
 if(row.file.includes('overhead')){no(x=>x[x.length-1].arms[side]!.rawWrist!.y=x[x.length-1].arms[side]!.rawShoulder!.y+.08);no(x=>x[1].arms[other(side)]!.image.y=.1);no(x=>x[x.length-1].arms[side]!.headScreen=2);no(x=>x[x.length-1].arms[side]!.projectedElbow=65);}
 else{no(x=>x[2].arms[other(side)]!.image.x*=-1);no(x=>x[3].arms[side]!.metric.z=x[0].arms[side]!.metric.z+.2);no(x=>x[3].arms[other(side)]!.reach=x[0].arms[other(side)]!.reach);no(x=>x[3].arms[other(side)]!.rawWrist!.x=x[3].arms[other(side)]!.rawShoulder!.x);}
 }
 }
}
console.log('V146 measured shelf/placement prototype',matching,'matching',adverse,'adverse; same six development clips, no independence or formal gate');
