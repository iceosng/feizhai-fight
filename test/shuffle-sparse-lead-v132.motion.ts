import assert from 'node:assert/strict';
import data from './fixtures/measured-shuffle-sparse-lead-v132.json';
import {observedLowShufflePinnedArm as shuffle,observedSparseScaleGuardStraight as lead} from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type F=Parameters<typeof shuffle>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
const flip=(f:F[])=>f.map(q=>{const z=structuredClone(q);for(const s of ['left','right']as const){
 const a=structuredClone(q.arms[s]!);a.metric.x=-a.metric.x;a.image.x=-a.image.x;a.elbowImage.x=-a.elbowImage.x;
 a.rawWrist!.x=1-a.rawWrist!.x;a.rawShoulder!.x=1-a.rawShoulder!.x;if(a.hipImage)a.hipImage.x=-a.hipImage.x;z.arms[other(s)]=a;}return z;});


let matched=0,adverse=0;
for(const [rows,kind] of [[data.shuffle,'shuffle'],[data.lead,'lead']]as [typeof data.shuffle,string][]){
 const proof=(f:F[],s:S)=>kind==='shuffle'?shuffle(f,s):!!lead(f,s);
 for(const q of rows){
 const f=q.frames as unknown as F[],s=q.side as S;assert(proof(f,s),q.file);
 for(let i=0;i<150;i++){
 const v=structuredClone(f),k=.995+(i%5)*.0025,dx=(i%7-3)*.001,dy=(i%9-4)*.001;
 for(const x of v)for(const t of ['left','right']as const){const a=x.arms[t]!;a.screenSpan*=k;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*k+dx;p.y=p.y*k+dy;}}
 for(const [z,side]of [[v,s],[flip(v),other(s)]]as [F[],S][]){assert(proof(z,side),q.file);matched++;
 const no=(fn:(x:F[])=>void)=>{const x=structuredClone(z);fn(x);assert(!proof(x,side),q.file);adverse++;};
 no(x=>x[0].sourceInvalid=true);no(x=>x[1].sourceAt=x[0].sourceAt);no(x=>x[x.length-1].at+=130);
 no(x=>delete x[1].arms[side]);no(x=>delete x[2].arms[other(side)]);
 no(x=>x[1].arms[side]!.segments!.confidence=.25);no(x=>x[1].arms[other(side)]!.segments!.confidence=.25);
 no(x=>x[0].arms[side]!.rearmQuality=true);no(x=>x[x.length-1].arms[side]!.rawWrist!.x+=.2);
 no(x=>x[x.length-1].arms[other(side)]!.rawWrist!.y+=.2);
 if(kind==='shuffle'){
  no(x=>x[2].arms[side]!.metric.z=-.5);no(x=>x[x.length-1].arms[side]!.segments!.fore=.45);
  no(x=>x[x.length-1].arms[side]!.rawShoulder!.x=x[0].arms[side]!.rawShoulder!.x);
  no(x=>x[0].arms[side]!.image.y=.35);
 }else{
  no(x=>x[0].arms[side]!.metric.y=.5);no(x=>x[x.length-1].arms[side]!.projectedElbow=70);
  no(x=>x[1].arms[other(side)]!.projectedElbow=90);
  no(x=>x[x.length-1].arms[side]!.screenSpan=x[0].arms[side]!.screenSpan);
 }
 }
 }}
}
console.log('Measured shuffle/sparse lead V132',matched,'matched;',adverse,'adverse; not independent samples');
