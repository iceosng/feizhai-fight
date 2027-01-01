import assert from 'node:assert/strict';
import rows from './fixtures/measured-seated-vertical-fold-v152.json';
import {observedSeatedVerticalFoldLift as accepts} from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type F=Parameters<typeof accepts>[0][number];type A=Parameters<typeof accepts>[2];
const other=(s:S):S=>s==='left'?'right':'left';
const mirror=(a:A)=>{const v=structuredClone(a);v.metric.x=-v.metric.x;v.image.x=-v.image.x;v.elbowImage.x=-v.elbowImage.x;if(v.rawWrist)v.rawWrist.x=16/9-v.rawWrist.x;if(v.rawShoulder)v.rawShoulder.x=16/9-v.rawShoulder.x;if(v.hipImage)v.hipImage.x=-v.hipImage.x;return v;};
const flip=(fs:F[])=>fs.map(f=>{const z=structuredClone(f);z.arms={};for(const s of ['left','right']as const){if(f.arms[s])z.arms[other(s)]=mirror(f.arms[s]!);}return z;});
let match=0,bad=0;
for(const row of rows){const frames=row.frames as unknown as F[],side=row.side as S,peak=row.peak as A,rest=row.rest as A;
 assert(accepts(frames,side,peak,rest));
 for(let i=0;i<120;i++){
 const fs=structuredClone(frames);for(const f of fs)for(const s of ['left','right']as const){const a=f.arms[s]!;a.rawWrist!.x+=(i%9-4)*.00001;a.rawShoulder!.x+=(i%9-4)*.00001;}
 for(const [f,s,p,r]of [[fs,side,peak,rest],[flip(fs),other(side),mirror(peak),mirror(rest)]]as [F[],S,A,A][]){
 assert(accepts(f,s,p,r));match++;
 const no=(fn:(v:F[])=>void)=>{const z=structuredClone(f);fn(z);assert(!accepts(z,s,p,r));bad++;};
 no(z=>z[1].sourceInvalid=true);no(z=>z[1].sourceAt=z[0].sourceAt);no(z=>z[3].at+=200);no(z=>delete z[1].arms[s]);no(z=>delete z[2].arms[other(s)]);no(z=>z[1].arms[s]!.segments!.confidence=.1);no(z=>delete z[1].arms[s]!.seatedThigh);no(z=>z[3].arms[s]!.projectedElbow=85);no(z=>z[3].arms[s]!.metric.z-=.4);no(z=>z[4].arms[other(s)]!.metric.z=z[0].arms[other(s)]!.metric.z);no(z=>z[3].arms[other(s)]!.projectedElbow=55);no(z=>z[4].arms[s]!.image.y=.4);
 }}
}
console.log('V152 measured seated vertical folded lift',match,'matching',bad,'adverse; one adult, veto only');
