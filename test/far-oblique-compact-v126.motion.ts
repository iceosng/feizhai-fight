import assert from 'node:assert/strict';
import measured from './fixtures/measured-far-oblique-compact-v126.json';
import {observedFarObliqueCompactPulse as proof} from '../src/games/fat-fighter/ArmMotionEvidence';
type F=Parameters<typeof proof>[0][number];type S='left'|'right';
const other=(s:S):S=>s==='left'?'right':'left';const source=measured.frames as unknown as F[],side=measured.side as S;
assert(proof(source,side));
const mirrored=(frames:F[])=>frames.map(f=>{
 const z=structuredClone(f);for(const s of ['left','right']as const){
 const a=structuredClone(f.arms[s]!);a.metric.x=-a.metric.x;a.image.x=-a.image.x;a.elbowImage.x=-a.elbowImage.x;
 a.rawWrist!.x=1-a.rawWrist!.x;a.rawShoulder!.x=1-a.rawShoulder!.x;
 if(a.hipImage)a.hipImage.x=-a.hipImage.x;
 z.arms[other(s)]=a;
 }return z;});
let matched=0,adverse=0;
for(let i=0;i<300;i++){
 const f=structuredClone(source),scale=.99+(i%5)*.005,dx=(i%7-3)*.001,dy=(i%9-4)*.001;
 for(const o of f)for(const s of ['left','right']as const){const a=o.arms[s]!;a.screenSpan*=scale;
 for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*scale+dx;p.y=p.y*scale+dy;}}
 for(const [v,s] of [[f,side],[mirrored(f),other(side)]]as [F[],S][]){
  assert(proof(v,s));matched++;
  const no=(fn:(z:F[])=>void)=>{const z=structuredClone(v);fn(z);assert(!proof(z,s));adverse++;};
  no(z=>z[0].sourceInvalid=true);no(z=>z[1].sourceAt=z[0].sourceAt);no(z=>z[3].at+=120);
  no(z=>delete z[2].arms[s]);no(z=>delete z[3].arms[other(s)]);
  no(z=>z[3].arms[s]!.segments!.confidence=.39);no(z=>z[2].arms[other(s)]!.segments!.confidence=.6);
  no(z=>z[0].arms[s]!.rearmQuality=true);no(z=>z[0].arms[s]!.image.y=1.1);
  no(z=>z[1].arms[s]!.projectedElbow=100);no(z=>z[3].arms[s]!.projectedElbow=68);
  no(z=>z[3].arms[s]!.reach=z[1].arms[s]!.reach);no(z=>z[3].arms[s]!.metric.z=z[1].arms[s]!.metric.z);
  no(z=>z[3].arms[s]!.rawWrist!.x=z[1].arms[s]!.rawWrist!.x);
  no(z=>z[3].arms[s]!.rawShoulder!.x=z[3].arms[s]!.rawWrist!.x);
  no(z=>z[1].arms[other(s)]!.image.y=1);
  no(z=>z[3].arms[other(s)]!.rawWrist!.y=z[3].arms[s]!.rawWrist!.y);
  no(z=>z[3].arms[s]!.segments!.upper=NaN);
 }
}
console.log('FAR OBLIQUE COMPACT V126',matched,'matched/mirrored',adverse,'adverse; four measured observations from one actor, not independent accuracy.');
