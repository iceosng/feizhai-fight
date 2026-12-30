import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedCloseShortVisiblePulse as proof} from '../src/games/fat-fighter/ArmMotionEvidence';
type Obs=Parameters<typeof proof>[0][number];
type Side='left'|'right';
const data=JSON.parse(readFileSync('test/fixtures/measured-close-short-visible-pulse.json','utf8')) as {targets:{source:string;event:number;side:Side;frames:Obs[]}[];controls:{source:string;event:number;frames:Obs[]}[]};
let n=0,bad=0;
for(const t of data.targets){
 assert(proof(t.frames,t.side),t.source);
 assert(!proof(t.frames.slice(-2),t.side));
 assert(!proof(t.frames,'left'));
 for(let i=0;i<100;i++){
  const z=structuredClone(t.frames),scale=.998+(i%9)*.0005,flip=i%2===1;
  for(const f of z)for(const s of ['left','right'] as const){
   const a=f.arms[s]!;
   a.screenSpan*=scale;
   for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=.9+(p.x-.9)*scale*(flip?-1:1);p.y=.5+(p.y-.5)*scale;}
   if(flip){a.image.x=-a.image.x;a.metric.x=-a.metric.x;}
  }
  if(flip)for(const f of z){const a=f.arms.left;f.arms.left=f.arms.right;f.arms.right=a;}
  const side=flip?'left':'right',other=flip?'right':'left';
  assert(proof(z,side),'measured close short pulse scale/hand mirror');
  n++;
  const cases:Array<(f:Obs[])=>void>=[
   f=>{f[0].sourceAt=undefined},f=>{f[1].sourceInvalid=true},
   f=>{f[2].sourceAt=f[1].sourceAt},f=>{f[2].at+=180},
   f=>{delete f[0].arms[side]},f=>{delete f[1].arms[other]},
   f=>{f[1].arms[side]!.segments!.confidence=.35},
   f=>{f[1].arms[side]!.elbow=f[0].arms[side]!.elbow},
   f=>{f[1].arms[side]!.reach=f[0].arms[side]!.reach},
   f=>{f[1].arms[side]!.metric.z=f[0].arms[side]!.metric.z},
   f=>{f[2].arms[side]!.projectedElbow=6},
   f=>{f[1].arms[other]!.projectedElbow=70},
   f=>{f[1].arms[other]!.rawWrist!.y+=.25},
   f=>{f[1].arms[side]!.rawShoulder!.x+=.26},
   f=>{f[1].arms[side]!.segments!.fore+=.4},
   f=>{f[1].arms[side]!.rawWrist!.x=NaN},
   f=>{f[1].arms[side]!.image.y=-.4},
   f=>{f[1].arms[side]!.headScreen=.3}
  ];
  for(const mutate of cases){const c=structuredClone(z);mutate(c);assert(!proof(c,side),'adverse short visible pulse');bad++;}
 }
}
for(const t of data.controls)for(const side of ['left','right'] as const)assert(!proof(t.frames,side),'guard/duck/return should not yield pulse');
console.log('CLOSE SHORT VISIBLE PULSE PASS',data.targets.length,'measured target deliveries;',data.controls.length,'actual other windows;',n,'perturbations;',bad,'adverse; not independent accuracy');
