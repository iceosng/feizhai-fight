import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedCloseLowGuardLiftHook as proof} from '../src/games/fat-fighter/ArmMotionEvidence';
type Obs=Parameters<typeof proof>[0][number];type Side='left'|'right';
const data=JSON.parse(readFileSync('test/fixtures/measured-close-low-guard-lift-hook.json','utf8')) as {traces:{source:string;frames:(Obs|null)[];target:number|null}[]};
let measured=0,controls=0,perturb=0,adverse=0;
for(const t of data.traces)for(let i=7;i<t.frames.length;i++){
 const w=t.frames.slice(i-7,i+1);if(w.some(f=>f===null))continue;
 const frames=w as Obs[];const isTarget=t.target!==null&&frames[7].sourceAt===t.target;
 for(const side of ['left','right'] as const){
  if(!isTarget||side==='right'){assert(!proof(frames,side),t.source+' '+frames[7].sourceAt+' '+side);controls++;continue;}
  assert(proof(frames,side),t.source);measured++;
  for(let n=0;n<200;n++){
   const z=structuredClone(frames),scale=.99+(n%11)*.002,flip=n%2===1,active=flip?'right':'left',other=flip?'left':'right';
   for(const f of z){
    for(const s of ['left','right'] as const){const a=f.arms[s]!;a.screenSpan*=scale;
     for(const p of [a.rawShoulder!,a.rawWrist!]){p.x=.9+(p.x-.9)*scale*(flip?-1:1);p.y=.5+(p.y-.5)*scale;}
     if(flip){a.image.x=-a.image.x;a.metric.x=-a.metric.x;}
    }
    if(flip){const a=f.arms.left;f.arms.left=f.arms.right;f.arms.right=a;}
   }
   assert(proof(z,active),'mirror/scale');perturb++;
   const cases:Array<(f:Obs[])=>void>=[
    f=>{delete f[1].arms[active]},f=>{delete f[5].arms[other]},f=>{f[0].sourceAt=undefined},f=>{f[4].sourceInvalid=true},
    f=>{f[7].sourceAt=f[6].sourceAt},f=>{f[7].at+=180},
    f=>{f[7].arms[active]!.segments!.confidence=.4},f=>{f[7].arms[other]!.segments!.confidence=.3},
    f=>{f[7].arms[active]!.image.y=.7},f=>{f[7].arms[active]!.projectedElbow=90},
    f=>{f[7].arms[active]!.elbow=170},f=>{f[7].arms[active]!.rawWrist!.y+=.1},
    f=>{f[7].arms[other]!.rawWrist!.y=f[5].arms[other]!.rawWrist!.y},
    f=>{f[7].arms[other]!.metric.z=f[5].arms[other]!.metric.z},
    f=>{f[7].arms[active]!.rawWrist!.x=NaN},
    f=>{f[7].arms[active]!.image.x=f[5].arms[active]!.image.x}
   ];
   for(const mutate of cases){const c=structuredClone(z);mutate(c);assert(!proof(c,active),'adverse low guard lift');adverse++}
  }
 }
}
assert.equal(measured,1);
console.log('CLOSE LOW GUARD LIFT HOOK PASS',measured,'actual target;',controls,'other measured side windows;',perturb,'perturbations;',adverse,'adverse; not independent accuracy');
