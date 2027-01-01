import assert from 'node:assert/strict';
import rows from './fixtures/measured-upper-pair-v154.json';
import {observedDistantSideLeanBalance as lean,observedPairedLowPalmRelease as palms} from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type F=Parameters<typeof palms>[0][number];type A=Parameters<typeof palms>[2];
const other=(s:S):S=>s==='left'?'right':'left';
function mirror(a:A,aspect:number){const v=structuredClone(a);v.metric.x=-v.metric.x;v.image.x=-v.image.x;v.elbowImage.x=-v.elbowImage.x;if(v.rawWrist)v.rawWrist.x=aspect-v.rawWrist.x;if(v.rawShoulder)v.rawShoulder.x=aspect-v.rawShoulder.x;if(v.hipImage)v.hipImage.x=-v.hipImage.x;return v;}
const flip=(fs:F[],aspect:number)=>fs.map(f=>{const z=structuredClone(f);z.arms={};for(const s of ['left','right']as const){if(f.arms[s])z.arms[other(s)]=mirror(f.arms[s]!,aspect);}return z;});
let match=0,bad=0;
for(const row of rows){const frames=row.frames as unknown as F[],side=row.side as S,peak=row.peak as A,rest=row.rest as A;
 const accept=(f:F[],s:S,p:A,r:A)=>row.kind==='side'?lean(f,s):palms(f,s,p,r);
 assert(accept(frames,side,peak,rest),row.file);
 for(let i=0;i<120;i++){
 const fs=structuredClone(frames);for(const f of fs)for(const s of ['left','right']as const){const a=f.arms[s]!;a.rawWrist!.x+=(i%9-4)*.00001;a.rawShoulder!.x+=(i%9-4)*.00001;}
 for(const [f,s,p,r]of [[fs,side,peak,rest],[flip(fs,row.aspect),other(side),mirror(peak,row.aspect),mirror(rest,row.aspect)]]as [F[],S,A,A][]){
 assert(accept(f,s,p,r),row.file);match++;
 const no=(fn:(v:F[])=>void)=>{const z=structuredClone(f);fn(z);assert(!accept(z,s,p,r),row.file);bad++;};
 no(z=>z[1].sourceInvalid=true);no(z=>z[1].sourceAt=z[0].sourceAt);no(z=>z[z.length-1].at+=200);no(z=>delete z[1].arms[s]);no(z=>delete z[2].arms[other(s)]);no(z=>z[1].arms[s]!.segments!.confidence=.1);
 if(row.kind==='side'){
  no(z=>delete z[1].arms[s]!.hipImage);no(z=>z[3].arms[s]!.metric.z=z[0].arms[s]!.metric.z-.2);no(z=>z[3].arms[other(s)]!.rawShoulder!.y=z[0].arms[other(s)]!.rawShoulder!.y);no(z=>z[3].arms[s]!.projectedElbow=55);
 }else{
  no(z=>z[2].arms[other(s)]!.projectedElbow=10);no(z=>z[2].arms[s]!.image.y=-.2);no(z=>z[3].arms[s]!.metric.z-=.3);no(z=>z[2].arms[other(s)]!.image.x*=-1);
 }
 }}
}
console.log('V154 measured paired balance / low palm return',match,'matching',bad,'adverse; two distinct development actors, veto only');
