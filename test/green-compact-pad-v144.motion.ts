import assert from 'node:assert/strict';
import rows from './fixtures/measured-green-compact-pad-v144.json';
import {observedCloseCompactObliquePulse as accepts} from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type F=Parameters<typeof accepts>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
const flip=(f:F[])=>f.map(q=>{const z=structuredClone(q);z.arms={};for(const s of ['left','right']as const){const v=q.arms[s];if(!v)continue;const a=structuredClone(v);a.metric.x=-a.metric.x;a.image.x=-a.image.x;a.elbowImage.x=-a.elbowImage.x;a.rawWrist!.x=4/3-a.rawWrist!.x;a.rawShoulder!.x=4/3-a.rawShoulder!.x;if(a.hipImage)a.hipImage.x=-a.hipImage.x;z.arms[other(s)]=a;}return z;});
let match=0,adverse=0;
for(const row of rows){
 const source=row.frames as unknown as F[],side=row.side as S;assert(accepts(source,side));
 for(let j=0;j<100;j++){
  const fs=structuredClone(source),k=.9997+(j%7)*.0001,dx=(j%7-3)*.00003,dy=(j%9-4)*.00003;
  for(const f of fs)for(const s of ['left','right']as const){const a=f.arms[s]!;a.screenSpan*=k;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*k+dx;p.y=p.y*k+dy;}}
  for(const [f,s] of [[fs,side],[flip(fs),other(side)]]as [F[],S][]){
   assert(accepts(f,s),row.file);match++;
   const no=(mut:(q:F[])=>void)=>{const v=structuredClone(f);mut(v);assert(!accepts(v,s),row.file);adverse++};
   no(x=>x[0].sourceInvalid=true);no(x=>x[1].sourceAt=x[0].sourceAt);no(x=>x[3].at+=160);
   no(x=>delete x[0].arms[s]);no(x=>delete x[1].arms[other(s)]);
   no(x=>x[0].arms[s]!.segments!.confidence=.3);no(x=>x[1].arms[other(s)]!.segments!.confidence=.4);
   no(x=>x[0].arms[s]!.screenSpan*=1.4);no(x=>x[3].arms[s]!.elbow=99);
   no(x=>x[3].arms[s]!.projectedElbow=68);no(x=>x[3].arms[s]!.reach=.95);
   no(x=>x[3].arms[s]!.metric.x=x[0].arms[s]!.metric.x);no(x=>x[3].arms[s]!.metric.z=x[0].arms[s]!.metric.z);
   no(x=>x[3].arms[s]!.rawWrist!.x=x[0].arms[s]!.rawWrist!.x);no(x=>x[3].arms[s]!.rawShoulder!.x+=.3);
   no(x=>x[3].arms[other(s)]!.projectedElbow=70);no(x=>x[3].arms[other(s)]!.rawWrist!.x=x[0].arms[other(s)]!.rawWrist!.x);
  }
 }
}
console.log('V144 compact oblique short-punch proof',match,'matching',adverse,'adverse; two real measured windows from one repeated actor, not independent accuracy');
