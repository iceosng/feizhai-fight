import assert from 'node:assert/strict';
import data from './fixtures/measured-close-subtype-v137.json';
import * as evidence from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type F=Parameters<typeof evidence.observedDownwardExtendedCross>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
const flip=(f:F[])=>f.map(q=>{const z=structuredClone(q);for(const s of ['left','right']as const){
 const a=structuredClone(q.arms[s]!);a.metric.x=-a.metric.x;a.image.x=-a.image.x;a.elbowImage.x=-a.elbowImage.x;
 a.rawWrist!.x=1-a.rawWrist!.x;a.rawShoulder!.x=1-a.rawShoulder!.x;if(a.hipImage)a.hipImage.x=-a.hipImage.x;z.arms[other(s)]=a;}return z;});
let matches=0,adverse=0;
for(const row of data){
 const fn=evidence[row.fn as keyof typeof evidence] as (a:readonly F[],side:S,source?:number)=>unknown;
 type A=NonNullable<F['arms'][S]>;
 let peak='peak' in row?structuredClone(row.peak) as unknown as A:undefined;
 const proof=(a:readonly F[],s:S)=>{
  if(row.fn!=='observedCloseShallowGuardReturn')return fn(a,s);
  const v=structuredClone(peak!);if(s!==row.side){v.metric.x=-v.metric.x;v.image.x=-v.image.x;v.elbowImage.x=-v.elbowImage.x;v.rawWrist!.x=1-v.rawWrist!.x;v.rawShoulder!.x=1-v.rawShoulder!.x;}
  return evidence.observedCloseShallowGuardReturn(v,a,s,row.sourceAt);
 };
 const frames=row.frames as unknown as F[],side=row.side as S;assert(proof(frames,side),row.file);
 for(let i=0;i<100;i++){
  const f=structuredClone(frames),k=.998+(i%5)*.001,dx=(i%7-3)*.001,dy=(i%9-4)*.001;
  if('peak' in row){peak=structuredClone(row.peak) as unknown as A;peak.screenSpan*=k;for(const p of [peak.rawWrist!,peak.rawShoulder!]){p.x=p.x*k+dx;p.y=p.y*k+dy;}}
  for(const x of f)for(const s of ['left','right']as const){const a=x.arms[s]!;a.screenSpan*=k;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*k+dx;p.y=p.y*k+dy;}}
  for(const [z,s]of [[f,side],[flip(f),other(side)]]as [F[],S][]){
   assert(proof(z,s),row.file);matches++;
   const no=(fn:(q:F[])=>void)=>{const x=structuredClone(z);fn(x);assert(!proof(x,s),row.file);adverse++};
   no(x=>x[0].sourceInvalid=true);no(x=>x[1].sourceAt=x[0].sourceAt);no(x=>x[x.length-1].at+=130);
   no(x=>delete x[1].arms[s]);no(x=>delete x[1].arms[other(s)]);
   no(x=>x[1].arms[s]!.segments!.confidence=.20);no(x=>x[1].arms[other(s)]!.segments!.confidence=.20);
   
   
   if(row.fn==='observedMovingCameraCompactStraight'){
    no(x=>x[3].arms[s]!.rawWrist!.x=1.05);
    no(x=>x[3].arms[s]!.metric.z=x[0].arms[s]!.metric.z+.2);
    no(x=>x[3].arms[s]!.rawWrist!.x=x[2].arms[s]!.rawWrist!.x);
    no(x=>x[3].arms[other(s)]!.rawWrist!.x+=.12);
    no(x=>x[3].arms[s]!.rawShoulder!.y=x[0].arms[s]!.rawShoulder!.y);
    no(x=>x[1].arms[s]!.rearmQuality=false);
   }else if(row.fn==='observedCloseShallowGuardReturn'){
    no(x=>x[3].arms[s]!.rawWrist!.x=1.05);
    no(x=>x[3].arms[s]!.metric.z=-1.4);
    no(x=>x[3].arms[s]!.elbow=100);
    no(x=>x[2].arms[s]!.rawWrist!.y=peak!.rawWrist!.y);
    no(x=>x[3].arms[s]!.reach=peak!.reach+.2);
    assert(!evidence.observedCloseShallowGuardReturn(peak!,z,s,undefined));adverse++;
   }else if(row.fn==='observedCloseLowGuardPulse'){
    no(x=>x[2].arms[s]!.rawWrist!.x=1.05);
    no(x=>x[2].arms[s]!.metric.z=x[0].arms[s]!.metric.z+.2);
    no(x=>x[2].arms[s]!.elbow=95);
    no(x=>x[2].arms[other(s)]!.rawWrist!.y+=.15);
    no(x=>x[2].arms[s]!.rawWrist!.y=x[0].arms[s]!.rawWrist!.y);
    no(x=>x[2].arms[s]!.reach=x[0].arms[s]!.reach+.12);
   }else{
   no(x=>x[2].arms[s]!.rawWrist!.x=1.05);
   no(x=>x[2].arms[s]!.metric.z=x[0].arms[s]!.metric.z+.2);
   no(x=>x[2].arms[s]!.elbow=80);
   no(x=>x[2].arms[other(s)]!.rawWrist!.y+=.16);
   no(x=>x[3].arms[s]!.elbow=x[2].arms[s]!.elbow+3);
   no(x=>x[2].arms[s]!.rawWrist!.y=x[0].arms[s]!.rawWrist!.y);

   }
  }
 }
}
console.log('Measured cross/crop V137',matches,'matched;',adverse,'adverse; repeated windows, not independent accuracy');
