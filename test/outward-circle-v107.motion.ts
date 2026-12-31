import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedDistantOutwardCircle} from '../src/games/fat-fighter/ArmMotionEvidence';
type F=Parameters<typeof observedDistantOutwardCircle>[0][number];
const rows=JSON.parse(readFileSync('test/fixtures/measured-outward-circles-v107.json','utf8')) as {name:string;side:'left'|'right';frames:F[]}[];
const controls=JSON.parse(readFileSync('test/fixtures/measured-frontal-straights-v106.json','utf8')) as {name:string;side:'left'|'right';frames:F[]}[];
let good=0,bad=0;
for(const {name,side,frames} of rows){
 const other=side==='left'?'right':'left',f=frames.slice(-4);
 assert(observedDistantOutwardCircle(f,side),name);
 assert(!observedDistantOutwardCircle(f,other),name+' opposite');
 for(const control of controls)for(let i=4;i<=control.frames.length;i++)for(const s of ['left','right'] as const)
  assert(!observedDistantOutwardCircle(control.frames.slice(i-4,i),s),control.name+' true/other action');
 for(let i=0;i<500;i++){
  const k=.98+(i%9)*.005,dx=(i%9-4)*.001,dy=(i%11-5)*.001,t=structuredClone(f);
  for(const frame of t)for(const a of Object.values(frame.arms)){
   a.screenSpan*=k;
   for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*k+dx;p.y=p.y*k+dy;}
  }
  assert(observedDistantOutwardCircle(t,side),name+' matched transform');good++;
  const mirror=structuredClone(t);
  for(const frame of mirror){
   const l=frame.arms.left!,r=frame.arms.right!;
   frame.arms.left=r;frame.arms.right=l;
   for(const a of [l,r]){a.metric.x*=-1;a.image.x*=-1;a.elbowImage.x*=-1;a.rawWrist!.x=1-a.rawWrist!.x;a.rawShoulder!.x=1-a.rawShoulder!.x;}
  }
  assert(observedDistantOutwardCircle(mirror,other),name+' mirrored');good++;
  for(const change of [
   (f:F[])=>{for(const a of f)a.sourceAt=undefined;},
   (f:F[])=>{f[3].sourceAt=f[2].sourceAt;},
   (f:F[])=>{f[3].sourceInvalid=true;},
   (f:F[])=>{f[3].arms[side]!.rawWrist!.y=NaN;},
   (f:F[])=>{f[3].arms[other]=undefined;},
   (f:F[])=>{f[2].arms[side]!.projectedElbow=95;},
   (f:F[])=>{f[0].arms[side]!.image.x=.4;},
   (f:F[])=>{f[3].arms[other]!.image.x=-.3;},
   (f:F[])=>{f[3].arms[side]!.metric.z=f[0].arms[side]!.metric.z-.3;},
   (f:F[])=>{f[3].arms[side]!.rawWrist!.x+=.06;},
   (f:F[])=>{f[3].arms[other]!.rawWrist!.y=f[0].arms[other]!.rawWrist!.y;},
   (f:F[])=>{f[3].arms[other]!.segments!.confidence=.55;},
   (f:F[])=>{f[3].arms[side]!.rawWrist!.y=f[0].arms[side]!.rawWrist!.y;},
   (f:F[])=>{f[0].arms[other]!.projectedElbow=85;},
  ]){const z=structuredClone(t);change(z);assert(!observedDistantOutwardCircle(z,side),name+' adverse');bad++;}
 }
}
console.log('OUTWARD CIRCLE V107 PASS',good,'actual matched transforms',bad,'adverse controls; not independent accuracy');
