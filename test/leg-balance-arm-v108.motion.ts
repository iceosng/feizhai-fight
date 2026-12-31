import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedSparseBalanceArm} from '../src/games/fat-fighter/ArmMotionEvidence';
type F=Parameters<typeof observedSparseBalanceArm>[0][number];
const rows=JSON.parse(readFileSync('test/fixtures/measured-leg-balance-arm-v108.json','utf8')) as {name:string;side:'left'|'right';mode:string;frames:F[]}[];
const controls=JSON.parse(readFileSync('test/fixtures/measured-frontal-straights-v106.json','utf8')) as {name:string;side:'left'|'right';frames:F[]}[];
const proof=(f:F[],s:'left'|'right',k:'punch'|'slash'|'uppercut')=>observedSparseBalanceArm(f.slice(-4),s,k)||observedSparseBalanceArm(f.slice(-5),s,k);
let good=0,bad=0;
for(const {name,side,mode,frames} of rows){
 const kind=mode==='full'?(name==='2333'?'slash':'uppercut'):'punch';
 const other=side==='left'?'right':'left';
 assert(proof(frames,side,kind),mode+' '+name);
 for(const c of controls)for(let i=4;i<=c.frames.length;i++)for(const s of ['left','right'] as const)assert(!proof(c.frames.slice(0,i),s,kind),c.name+' genuine/other-motion control');
 for(let i=0;i<200;i++){
  const k=.985+(i%7)*.005,dx=(i%9-4)*.001,dy=(i%11-5)*.001,t=structuredClone(frames);
  for(const f of t)for(const a of Object.values(f.arms)){
   a.screenSpan*=k;
   for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*k+dx;p.y=p.y*k+dy;}
  }
  assert(proof(t,side,kind),mode+' '+name+' transform');good++;
  const mirror=structuredClone(t);for(const f of mirror){const l=f.arms.left!,r=f.arms.right!;f.arms.left=r;f.arms.right=l;for(const a of [l,r]){a.metric.x*=-1;a.image.x*=-1;a.elbowImage.x*=-1;a.rawWrist!.x=1-a.rawWrist!.x;a.rawShoulder!.x=1-a.rawShoulder!.x;}}
  assert(proof(mirror,other,kind),mode+' '+name+' mirror');good++;
  for(const change of [
   (f:F[])=>{for(const a of f)a.sourceAt=undefined;},
   (f:F[])=>{f[f.length-1].sourceAt=f[f.length-2].sourceAt;},
   (f:F[])=>{f[f.length-1].sourceInvalid=true;},
   (f:F[])=>{f[f.length-1].arms[side]!.rawWrist!.y=NaN;},
   (f:F[])=>{f[f.length-1].arms[other]=undefined;},
   (f:F[])=>{f[f.length-1].arms[side]!.segments!.confidence=.3;},
   (f:F[])=>{f[f.length-1].arms[side]!.elbow=65;},
   (f:F[])=>{f[f.length-1].arms[side]!.projectedElbow=70;},
   (f:F[])=>{f[f.length-1].arms[side]!.metric.z=-2.2;},
   (f:F[])=>{f[f.length-1].arms[side]!.screenSpan=.23;},
  ]){const z=structuredClone(t);change(z);assert(!proof(z,side,kind),mode+' '+name+' adverse');bad++;}
 }
}
console.log('LEG BALANCE ARM V108 PASS',good,'actual matched transforms',bad,'adverse controls; not independent accuracy');
