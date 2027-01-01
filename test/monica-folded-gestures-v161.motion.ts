import assert from 'node:assert/strict';
import rows from './fixtures/measured-monica-folded-gestures-v160.json';
import {observedCloseFoldedOutwardLowering,observedPairedCompactLateralGesture,observedPairedChestReleaseCross,observedFoldedCrossDownRelease} from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type F=Parameters<typeof observedCloseFoldedOutwardLowering>[0][number];type A=NonNullable<F['arms']['left']>;
const fns={outward:observedCloseFoldedOutwardLowering,paired:observedPairedCompactLateralGesture,chest:observedPairedChestReleaseCross,cross:observedFoldedCrossDownRelease};
const other=(s:S):S=>s==='left'?'right':'left';
function mirror(a:A,aspect:number){const v=structuredClone(a);v.metric.x=-v.metric.x;v.image.x=-v.image.x;v.elbowImage.x=-v.elbowImage.x;if(v.rawWrist)v.rawWrist.x=aspect-v.rawWrist.x;if(v.rawShoulder)v.rawShoulder.x=aspect-v.rawShoulder.x;if(v.hipImage)v.hipImage.x=-v.hipImage.x;return v;}
const flip=(fs:F[],aspect:number)=>fs.map(f=>{const z=structuredClone(f);z.arms={};for(const s of ['left','right']as const){if(f.arms[s])z.arms[other(s)]=mirror(f.arms[s]!,aspect);}return z;});
let matching=0,adverse=0;
for(const row of rows){
 const fn=fns[row.kind as keyof typeof fns],frames=row.frames as unknown as F[],side=row.side as S;
 assert(fn(frames,side),row.file);
 for(let i=0;i<120;i++){
  const base=structuredClone(frames);for(const f of base){f.at+=i*1000;f.sourceAt!+=i*1000;for(const s of ['left','right']as const){const a=f.arms[s]!;a.rawWrist!.x+=(i%9-4)*.00001;a.rawShoulder!.x+=(i%9-4)*.00001;}}
  for(const [f,s]of [[base,side],[flip(base,row.aspect),other(side)]]as [F[],S][]){
   assert(fn(f,s),row.file);matching++;
   const no=(mut:(z:F[])=>void)=>{const z=structuredClone(f);mut(z);assert(!fn(z,s),row.file+' '+row.sourceTime);adverse++;};
   no(z=>z[1].sourceInvalid=true);no(z=>z[2].sourceAt=z[1].sourceAt);no(z=>z[3].at+=180);no(z=>delete z[1].arms[s]);no(z=>delete z[2].arms[other(s)]);
   no(z=>z[2].arms[s]!.segments!.confidence=.6);no(z=>z[2].arms[s]!.elbow=170);no(z=>z[3].arms[s]!.projectedElbow=165);
   no(z=>z[3].arms[other(s)]!.elbow=175);no(z=>z[2].arms[s]!.screenSpan*=1.6);no(z=>z[3].arms[s]!.metric.z-=.40);no(z=>z[3].arms[s]!.image.x*=-1);
  }
 }
}
console.log('V159–V161 measured compact gesture',matching,'matching',adverse,'adverse; same actor development evidence, not independent accuracy.');
