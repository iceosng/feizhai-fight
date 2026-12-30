import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedFullTrackingReturnPulse as proof} from '../src/games/fat-fighter/ArmMotionEvidence';
type Obs=Parameters<typeof proof>[0][number];type Side='left'|'right';
const data=JSON.parse(readFileSync('test/fixtures/measured-full-tracking-return-pulse.json','utf8')) as {targets:{source:string;event:number;side:Side;frames:Obs[]}[];controls:{source:string;event:number;frames:Obs[]}[]};
let changes=0,adverse=0;
for(const t of data.targets){
 assert(proof(t.frames,'left'),t.source);assert(!proof(t.frames,'right'));
 for(let i=0;i<100;i++){
  const z=structuredClone(t.frames),scale=.99+(i%11)*.002,flip=i%2===1,side=flip?'right':'left',other=flip?'left':'right';
  for(const f of z){
   for(const s of ['left','right'] as const){
    const a=f.arms[s]!;a.screenSpan*=scale;
    for(const p of [a.rawShoulder!,a.rawWrist!]){p.x=.5+(p.x-.5)*scale*(flip?-1:1);p.y=.5+(p.y-.5)*scale;}
    if(flip){a.image.x=-a.image.x;a.metric.x=-a.metric.x;}
   }
   if(flip){const a=f.arms.left;f.arms.left=f.arms.right;f.arms.right=a;}
  }
  assert(proof(z,side),'scale/mirror recovery');changes++;
  const cases:Array<(f:Obs[])=>void>=[
   f=>{f[0].sourceAt=undefined},f=>{f[1].sourceInvalid=true},f=>{f[2].sourceAt=f[1].sourceAt},f=>{f[2].at+=180},
   f=>{delete f[0].arms[side]},f=>{delete f[1].arms[other]},f=>{f[1].arms[side]!.segments!.confidence=.3},
   f=>{f[0].arms[side]!.elbow=140},f=>{f[1].arms[side]!.elbow=f[0].arms[side]!.elbow},
   f=>{f[2].arms[side]!.projectedElbow=40},f=>{f[2].arms[side]!.metric.x=f[0].arms[side]!.metric.x},
   f=>{f[2].arms[side]!.rawWrist!.x=f[0].arms[side]!.rawWrist!.x},
   f=>{f[2].arms[other]!.elbow=145},f=>{f[2].arms[other]!.projectedElbow=135},
   f=>{f[2].arms[side]!.rawWrist!.x=NaN},f=>{f[2].arms[side]!.screenSpan=.03},
  ];
  for(const mutate of cases){const c=structuredClone(z);mutate(c);assert(!proof(c,side),'adverse return pulse');adverse++}
 }
}
for(const t of data.controls)for(const side of ['left','right'] as const)assert(!proof(t.frames,side),'unverified other source window '+t.event);
console.log('FULL TRACKING RETURN PULSE PASS',data.targets.length,'same-actor real deliveries',data.controls.length,'other actual windows',changes,'perturbations',adverse,'adverse; not independent accuracy');
