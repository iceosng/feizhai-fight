import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedDistantLowRetractingArm as retract,observedOppositeReacquisitionGuardDrop as reacquire} from '../src/games/fat-fighter/ArmMotionEvidence';
type Obs=Parameters<typeof retract>[0][number];type Side='left'|'right';type Kind='retract'|'reacquire';
const data=JSON.parse(readFileSync('test/fixtures/measured-retracting-reacquisition.json','utf8')) as {traces:{source:string;frames:(Obs|null)[];targetKind:Kind|null;target?:number;side?:Side}[]};
let targets=0,controls=0,perturb=0,adverse=0;
for(const trace of data.traces)for(let i=3;i<trace.frames.length;i++){
 const a=trace.frames.slice(i-3,i+1);if(a.some(f=>f===null))continue;
 const frames=a as Obs[];
 for(const side of ['left','right'] as const)for(const kind of ['retract','reacquire'] as const){
  const proof=kind==='retract'?retract:reacquire;
  const target=trace.targetKind===kind&&trace.side===side&&trace.target===frames[3].sourceAt;
  assert.equal(proof(frames,side),target,trace.source+' '+frames[3].sourceAt+' '+side+' '+kind);
  if(!target){controls++;continue;}
  targets++;
  for(let j=0;j<200;j++){
   const w=structuredClone(frames),scale=.99+(j%11)*.002,flip=j%2===1,active=flip?(side==='left'?'right':'left'):side,other=active==='left'?'right':'left';
   for(const f of w){
    for(const s of ['left','right'] as const){const v=f.arms[s]!;v.screenSpan*=scale;
     for(const p of [v.rawShoulder!,v.rawWrist!]){p.x=.7+(p.x-.7)*scale*(flip?-1:1);p.y=.5+(p.y-.5)*scale;}
     if(flip){v.image.x=-v.image.x;v.metric.x=-v.metric.x;}
    }
    if(flip){const a=f.arms.left;f.arms.left=f.arms.right;f.arms.right=a;}
   }
   assert(proof(w,active),'measured mirror and tiny scale');perturb++;
   const cases:Array<(f:Obs[])=>void>=[
    f=>{delete f[1].arms[active]},f=>{delete f[2].arms[other]},f=>{f[1].sourceAt=undefined},f=>{f[2].sourceInvalid=true},
    f=>{f[3].sourceAt=f[2].sourceAt},f=>{f[3].at+=180},
    f=>{f[3].arms[active]!.segments!.confidence=.3},f=>{f[3].arms[other]!.segments!.confidence=.3},
    f=>{f[3].arms[active]!.rawWrist!.x=NaN},
    ...(kind==='retract'?[
     (f:Obs[])=>{f[3].arms[active]!.metric.z=-.5},
     (f:Obs[])=>{f[3].arms[active]!.reach=f[0].arms[active]!.reach+.25},
     (f:Obs[])=>{f[3].arms[active]!.rawWrist={...f[0].arms[active]!.rawWrist!}},
     (f:Obs[])=>{f[3].arms[other]!.rawShoulder={...f[0].arms[other]!.rawShoulder!}},
     (f:Obs[])=>{f[3].arms[active]!.image.y=.5}
    ]:[
     (f:Obs[])=>{f[3].arms[active]!.screenSpan=f[0].arms[active]!.screenSpan},
     (f:Obs[])=>{f[3].arms[active]!.elbow=120},
     (f:Obs[])=>{f[3].arms[active]!.rawWrist!.y=f[1].arms[active]!.rawWrist!.y},
     (f:Obs[])=>{f[1].arms[other]!.rawWrist={...f[0].arms[other]!.rawWrist!}},
     (f:Obs[])=>{f[0].arms[other]!.image.y=.3}
    ])
   ];
   for(const mutate of cases){const z=structuredClone(w);mutate(z);assert(!proof(z,active),'adverse '+kind);adverse++;}
  }
 }
}
assert.equal(targets,2);
console.log('RETRACTING / REACQUISITION PASS',targets,'actual targets;',controls,'other measured side-kind windows;',perturb,'perturbations;',adverse,'adverse; not independent accuracy');
