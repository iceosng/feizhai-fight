import assert from 'node:assert/strict';
import rows from './fixtures/measured-skip-guard-v138.json';
import * as E from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type F=Parameters<typeof E.observedNativeReciprocalSkipLift>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
const flip=(f:F[])=>f.map(q=>{const z=structuredClone(q);for(const s of ['left','right']as const){const a=structuredClone(q.arms[s]!);a.metric.x=-a.metric.x;a.image.x=-a.image.x;a.elbowImage.x=-a.elbowImage.x;a.rawWrist!.x=1-a.rawWrist!.x;a.rawShoulder!.x=1-a.rawShoulder!.x;if(a.hipImage)a.hipImage.x=-a.hipImage.x;z.arms[other(s)]=a;}return z;});
let matched=0,adverse=0;
for(const row of rows){
 const proof=(f:F[],s:S)=>row.fn==='observedCloseBorderGuardRetreat'?E.observedCloseBorderGuardRetreat(f,s,row.sourceAt):row.fn==='observedNativeReciprocalSkipLift'?E.observedNativeReciprocalSkipLift(f,s):E.observedNativeSkipHangingTransport(f,s);
 const frames=row.frames as unknown as F[],side=row.side as S;assert(proof(frames,side),row.file);
 for(let i=0;i<100;i++){const f=structuredClone(frames),k=row.fn==='observedCloseBorderGuardRetreat'?1+(i%5)*.0001:.999+(i%5)*.0005,dx=row.fn==='observedCloseBorderGuardRetreat'?(i%7)*.00002:(i%7-3)*.0001,dy=(i%9-4)*.0001;for(const x of f)for(const s of ['left','right']as const){const a=x.arms[s]!;a.screenSpan*=k;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*k+dx;p.y=p.y*k+dy;}}
  for(const [z,s]of [[f,side],[flip(f),other(side)]]as [F[],S][]){assert(proof(z,s),row.file);matched++;const no=(fn:(q:F[])=>void)=>{const x=structuredClone(z);fn(x);assert(!proof(x,s),row.file);adverse++};
   no(x=>x[0].sourceInvalid=true);no(x=>x[1].sourceAt=x[0].sourceAt);no(x=>x[x.length-1].at+=180);no(x=>delete x[1].arms[s]);no(x=>delete x[1].arms[other(s)]);no(x=>x[1].arms[s]!.segments!.confidence=.20);no(x=>x[1].arms[other(s)]!.segments!.confidence=.20);
   no(x=>x[x.length-1].arms[s]!.metric.z=x[0].arms[s]!.metric.z);no(x=>x[x.length-1].arms[other(s)]!.rawWrist!.y=x[0].arms[other(s)]!.rawWrist!.y);
   if(row.fn==='observedNativeReciprocalSkipLift'){no(x=>x[x.length-1].arms[s]!.elbow=160);no(x=>x[x.length-1].arms[other(s)]!.projectedElbow=80);}
   else if(row.fn==='observedNativeSkipHangingTransport'){no(x=>x[x.length-1].arms[s]!.rawWrist!.x+=.08);no(x=>x[x.length-1].arms[s]!.rawWrist!.y=x[0].arms[s]!.rawWrist!.y);}
   else {no(x=>x[x.length-1].arms[s]!.reach=x[0].arms[s]!.reach+.1);no(x=>x[x.length-1].arms[s]!.rawWrist!.x=.5);}
  }
 }
}
console.log('Measured skip and guard V138',matched,'matched;',adverse,'adverse; repeated windows, not independent accuracy');
