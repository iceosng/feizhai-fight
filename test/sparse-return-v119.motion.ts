import assert from 'node:assert/strict';
import fixture from './fixtures/measured-sparse-return-v119.json';
import {observedSparseTrackingReturnPulse as proof} from '../src/games/fat-fighter/ArmMotionEvidence';
type F=Parameters<typeof proof>[0][number];type S='left'|'right';
let positive=0,adverse=0;
for(const r of fixture){const f=r.frames as unknown as F[],s=r.side as S,o=s==='left'?'right':'left';console.log(r.name,proof(f,s,r.far));assert(proof(f,s,r.far),r.name);
 for(let j=0;j<200;j++){const t=structuredClone(f),k=.99+(j%5)*.005,dx=(j%7-3)*.001,dy=(j%9-4)*.001;
  for(const g of t)for(const a of Object.values(g.arms)){if(!a)continue;a.screenSpan*=k;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*k+dx;p.y=p.y*k+dy;}}
  const m=t.map(g=>{const v=structuredClone(g);v.arms={};for(const side of ['left','right']as const){const a=g.arms[side];if(!a)continue;const z=structuredClone(a);z.rawWrist!.x=1-z.rawWrist!.x;z.rawShoulder!.x=1-z.rawShoulder!.x;z.metric.x*=-1;z.image.x*=-1;z.elbowImage.x*=-1;if(z.hipImage)z.hipImage.x*=-1;v.arms[side==='left'?'right':'left']=z;}return v;});
  for(const [seq,side] of [[t,s],[m,o]] as [F[],S][]){assert(proof(seq,side,r.far),r.name);positive++;const other=side==='left'?'right':'left',last=seq.length-1;
   const deny=(fn:(x:F[])=>void)=>{const z=structuredClone(seq);fn(z);assert(!proof(z,side,r.far),r.name);adverse++;};
   deny(z=>z[0].sourceInvalid=true);deny(z=>z[1].sourceAt=z[0].sourceAt);deny(z=>z[last].at+=160);deny(z=>delete z[1].arms[side]);deny(z=>delete z[last].arms[other]);deny(z=>z[last].arms[side]!.segments!.confidence=.35);deny(z=>z[last].arms[side]!.metric.z=.1);deny(z=>z[last].arms[side]!.metric.z=NaN);deny(z=>z[last].arms[other]!.segments!.confidence=.6);deny(z=>z[last].arms[side]!.rawWrist!.x=z[last-1].arms[side]!.rawWrist!.x);deny(z=>z[last].arms[side]!.rearmQuality=true);deny(z=>z[last].arms[side]!.projectedElbow=70);deny(z=>z[0].arms[side]!.projectedElbow=130);deny(z=>z[last].arms[side]!.image.y+=1.1);
  }
 }
}
console.log('SPARSE RETURN V119',positive,'matched/mirrored',adverse,'adverse; not independent accuracy');
