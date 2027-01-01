import assert from 'node:assert/strict';
import rows from './fixtures/measured-reciprocal-cadence-v139.json';
import * as E from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type F=Parameters<typeof E.observedReciprocalLocomotionLift>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
const flip=(f:F[])=>f.map(q=>{const z=structuredClone(q);z.arms={};for(const s of ['left','right']as const){const v=q.arms[s];if(!v)continue;const a=structuredClone(v);a.metric.x=-a.metric.x;a.image.x=-a.image.x;a.elbowImage.x=-a.elbowImage.x;a.rawWrist!.x=1-a.rawWrist!.x;a.rawShoulder!.x=1-a.rawShoulder!.x;if(a.hipImage)a.hipImage.x=-a.hipImage.x;z.arms[other(s)]=a;}return z;});
let matched=0,adverse=0;
for(const row of rows){
 const proof=(f:F[],s:S)=>row.fn==='observedReciprocalLocomotionLift'?E.observedReciprocalLocomotionLift(f,s):row.fn==='observedPriorReciprocalBorderLift'?E.observedPriorReciprocalBorderLift(f,s):E.observedSparseReciprocalLongRetreat(f,s);
 const frames=row.frames as unknown as F[],side=row.side as S;assert(proof(frames,side),row.file+row.time);
 for(let i=0;i<100;i++){const f=structuredClone(frames),k=.9997+(i%7)*.0001,dx=(i%7-3)*.00003,dy=(i%9-4)*.00003;for(const x of f)for(const s of ['left','right']as const){const a=x.arms[s];if(!a)continue;a.screenSpan*=k;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*k+dx;p.y=p.y*k+dy;}}
  for(const [z,s]of [[f,side],[flip(f),other(side)]]as [F[],S][]){assert(proof(z,s),row.file+row.time);matched++;const no=(fn:(q:F[])=>void)=>{const x=structuredClone(z);fn(x);assert(!proof(x,s),row.file+row.time);adverse++};
   no(x=>x[0].sourceInvalid=true);no(x=>x[1].sourceAt=x[0].sourceAt);no(x=>x[x.length-1].at+=180);no(x=>delete x[1].arms[s]);no(x=>delete x[1].arms[other(s)]);no(x=>x[1].arms[s]!.segments!.confidence=.20);no(x=>x[1].arms[other(s)]!.segments!.confidence=.20);
   if(row.fn==='observedReciprocalLocomotionLift'){no(x=>x[x.length-1].arms[s]!.elbow=160);no(x=>x[x.length-1].arms[other(s)]!.projectedElbow=80);no(x=>x[x.length-1].arms[s]!.metric.z=x[0].arms[s]!.metric.z);no(x=>x[x.length-1].arms[s]!.reach=x[0].arms[s]!.reach+.1);no(x=>x[x.length-1].arms[s]!.rawWrist!.y=x[0].arms[s]!.rawWrist!.y);}
   else if(row.fn==='observedPriorReciprocalBorderLift'){no(x=>x[x.length-1].arms[s]!.reach=x[0].arms[s]!.reach+.1);no(x=>x[4].arms[other(s)]!.rawWrist!.x=.5);no(x=>x[5].arms[other(s)]=structuredClone(x[4].arms[other(s)]!));no(x=>x[x.length-1].arms[s]!.elbow=160);no(x=>x[x.length-1].arms[s]!.rawWrist!.y=x[0].arms[s]!.rawWrist!.y);}
   else{no(x=>x[x.length-1].arms[s]!.reach=x[0].arms[s]!.reach+.1);no(x=>x[x.length-1].arms[other(s)]!.projectedElbow=80);no(x=>x[x.length-1].arms[s]!.metric.z=x[0].arms[s]!.metric.z);no(x=>x[x.length-1].arms[s]!.elbow=110);no(x=>x[x.length-1].arms[other(s)]!.rawWrist!.y=x[0].arms[other(s)]!.rawWrist!.y);}
  }
 }
}
console.log('Measured reciprocal cadence V139',matched,'matched;',adverse,'adverse; repeated windows, not independent accuracy');
