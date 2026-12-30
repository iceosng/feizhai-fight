import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedOppositePinnedScalePunch as punch,observedClosePinnedShoulderHook as hook} from '../src/games/fat-fighter/ArmMotionEvidence';
type Obs=Parameters<typeof punch>[0][number];type Side='left'|'right';type Kind='punch'|'hook';
const data=JSON.parse(readFileSync('test/fixtures/measured-pinned-scale-association.json','utf8')) as {traces:{source:string;frames:(Obs|null)[];targetKind:Kind|null;target?:number;side?:Side}[]};
let targets=0,controls=0,perturb=0,adverse=0;
for(const trace of data.traces)for(let i=3;i<trace.frames.length;i++){
 const a=trace.frames.slice(i-3,i+1);if(a.some(f=>f===null))continue;
 const frames=a as Obs[];
 for(const side of ['left','right'] as const)for(const kind of ['punch','hook'] as const){
  const proof=(w:Obs[],s:Side)=>kind==='punch'?punch(w,s,w[0].sourceAt):hook(w,s);
  const target=trace.targetKind===kind&&trace.side===side&&trace.target===frames[3].sourceAt;
  assert.equal(proof(frames,side),target,trace.source+' '+frames[3].sourceAt+' '+side+' '+kind);
  if(!target){controls++;continue;}
  targets++;
  if(kind==='punch'){assert(!punch(frames,side,undefined));assert(!punch(frames,side,frames[0].sourceAt!+42));adverse+=2;}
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
    f=>{f[3].arms[active]!.rawWrist!.x+=.1},f=>{f[3].arms[active]!.rawWrist!.y+=.1},
    f=>{f[3].arms[active]!.rawWrist!.x=NaN},
    ...(kind==='punch'?[
     (f:Obs[])=>{f[3].arms[active]!.screenSpan=f[0].arms[active]!.screenSpan},
     (f:Obs[])=>{f[3].arms[active]!.metric.z=f[1].arms[active]!.metric.z},
     (f:Obs[])=>{f[3].arms[other]!.rawWrist={...f[0].arms[other]!.rawWrist!}},
    ]:[
     (f:Obs[])=>{f[3].arms[active]!.rawShoulder={...f[0].arms[active]!.rawShoulder!}},
     (f:Obs[])=>{f[3].arms[active]!.image.y=.7},
     (f:Obs[])=>{f[3].arms[active]!.projectedElbow=105},
    ])
   ];
   for(const mutate of cases){const z=structuredClone(w);mutate(z);assert(!proof(z,active),'adverse '+kind);adverse++;}
  }
 }
}
assert.equal(targets,2);
console.log('PINNED SCALE ASSOCIATION PASS',targets,'actual targets;',controls,'other measured side windows;',perturb,'perturbations;',adverse,'adverse; not independent accuracy');
