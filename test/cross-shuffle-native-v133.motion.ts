import assert from 'node:assert/strict';
import data from './fixtures/measured-cross-shuffle-native-v133.json';
import * as evidence from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type F=Parameters<typeof evidence.observedNativeShuffleTransport>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
const flip=(f:F[])=>f.map(q=>{const z=structuredClone(q);for(const s of ['left','right']as const){
 const a=structuredClone(q.arms[s]!);a.metric.x=-a.metric.x;a.image.x=-a.image.x;a.elbowImage.x=-a.elbowImage.x;
 a.rawWrist!.x=1-a.rawWrist!.x;a.rawShoulder!.x=1-a.rawShoulder!.x;if(a.hipImage)a.hipImage.x=-a.hipImage.x;z.arms[other(s)]=a;}return z;});
let matches=0,adverse=0;
for(const row of data){
 const proof=evidence[row.fn as keyof typeof evidence] as (a:readonly F[],side:S,lastSource?:number)=>unknown;
 const frames=row.frames as unknown as F[],side=row.side as S;
 assert(proof(frames,side,row.lastSource??undefined),row.file);
 for(let i=0;i<100;i++){
  const f=structuredClone(frames),k=.998+(i%5)*.001,dx=(i%7-3)*.001,dy=(i%9-4)*.001;
  for(const x of f)for(const s of ['left','right']as const){const a=x.arms[s]!;a.screenSpan*=k;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*k+dx;p.y=p.y*k+dy;}}
  for(const [z,s]of [[f,side],[flip(f),other(side)]]as [F[],S][]){
   assert(proof(z,s,row.lastSource??undefined),row.file);matches++;
   const no=(fn:(q:F[])=>void)=>{const x=structuredClone(z);fn(x);assert(!proof(x,s,row.lastSource??undefined),row.file);adverse++};
   no(x=>x[0].sourceInvalid=true);no(x=>x[1].sourceAt=x[0].sourceAt);no(x=>x[x.length-1].at+=130);
   no(x=>delete x[1].arms[s]);no(x=>delete x[1].arms[other(s)]);
   no(x=>x[1].arms[s]!.segments!.confidence=.20);no(x=>x[1].arms[other(s)]!.segments!.confidence=.20);
   no(x=>x[0].arms[s]!.rearmQuality=true);
   if(row.fn.includes('OppositeGuardRebound')){
    no(x=>x[1].arms[s]!.rawWrist!.x+=.1);no(x=>x[1].arms[other(s)]!.projectedElbow=15);
    no(x=>x[x.length-1].arms[s]!.screenSpan=x[0].arms[s]!.screenSpan);no(x=>x[x.length-1].arms[s]!.elbow=90);
   }else if(row.fn.includes('GuardOpening')){
    no(x=>x[x.length-1].arms[s]!.projectedElbow=15);no(x=>x[1].arms[other(s)]!.projectedElbow=145);
    no(x=>x[x.length-1].arms[s]!.rawWrist!.y=x[0].arms[s]!.rawWrist!.y);
    no(x=>x[1].arms[other(s)]!.rawWrist!.y+=.1);
   }else{
    no(x=>x[0].arms[s]!.image.y=-.3);no(x=>x[1].arms[other(s)]!.image.y=-.3);
    no(x=>x[x.length-1].arms[s]!.rawWrist!.y=x[0].arms[s]!.rawWrist!.y+.1);
    no(x=>x[x.length-1].arms[s]!.rawShoulder!.x=x[0].arms[s]!.rawShoulder!.x+(row.fn.includes('LowFoldReturn')?.3:0));
   }
  }
 }
}
console.log('Measured V133 cross/shuffle/guard',matches,'matched;',adverse,'adverse; repeated frames not independent');
