import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedSparseHangingPairSlide as slide,observedDistantRisingLowHand as rise,observedDistantDownwardPlacementHook as placement,observedSparseLateGuardSettle as late} from '../src/games/fat-fighter/ArmMotionEvidence';
type Obs=Parameters<typeof slide>[0][number];type Side='left'|'right';type Kind='slide'|'rise'|'placement'|'late';
const types=[['slide',4,slide],['rise',4,rise],['placement',7,placement],['late',6,late]] as const;
const data=JSON.parse(readFileSync('test/fixtures/measured-ordinary-sparse.json','utf8')) as {traces:{source:string;frames:(Obs|null)[];targetKind:Kind|null;target?:number;side?:Side}[]};
let targets=0,controls=0,perturb=0,adverse=0;
for(const t of data.traces)for(const [kind,len,proof] of types)for(let i=len-1;i<t.frames.length;i++){
 const w=t.frames.slice(i-len+1,i+1);if(w.some(f=>!f))continue;
 const frames=w as Obs[];
 for(const side of ['left','right'] as const){
  const target=t.targetKind===kind&&t.side===side&&t.target===frames[len-1].sourceAt;
  assert.equal(proof(frames,side),target,t.source+' '+frames[len-1].sourceAt+' '+kind+' '+side);
  if(!target){controls++;continue;}targets++;
  for(let j=0;j<200;j++){
   const f=structuredClone(frames),scale=.99+(j%11)*.002,flip=j%2===1,active=flip?(side==='left'?'right':'left'):side,other=active==='left'?'right':'left';
   for(const x of f){
    for(const s of ['left','right']as const){const v=x.arms[s]!;v.screenSpan*=scale;
     for(const p of [v.rawShoulder!,v.rawWrist!]){p.x=.7+(p.x-.7)*scale*(flip?-1:1);p.y=.5+(p.y-.5)*scale;}
     if(flip){v.image.x=-v.image.x;v.metric.x=-v.metric.x;}
    }
    if(flip){const a=x.arms.left;x.arms.left=x.arms.right;x.arms.right=a;}
   }
   assert(proof(f,active),'measured mirror/tiny scale '+kind);perturb++;
   const cases:Array<(x:Obs[])=>void>=[
    x=>{delete x[1].arms[active]},x=>{delete x[2].arms[other]},x=>{x[1].sourceAt=undefined},x=>{x[2].sourceInvalid=true},
    x=>{x[len-1].sourceAt=x[len-2].sourceAt},x=>{x[len-1].at+=180},
    x=>{x[len-1].arms[active]!.segments!.confidence=.3},x=>{x[len-1].arms[other]!.segments!.confidence=.3},
    x=>{x[len-1].arms[active]!.rawWrist!.x=NaN},
    ...(kind==='slide'?[
     (x:Obs[])=>{x[len-1].arms[active]!.image.y=.6},
     (x:Obs[])=>{x[len-1].arms[other]!.projectedElbow=150},
     (x:Obs[])=>{x[len-1].arms[active]!.metric.z=x[len-2].arms[active]!.metric.z},
    ]:kind==='rise'?[
     (x:Obs[])=>{x[len-1].arms[active]!.rawWrist!.y=x[1].arms[active]!.rawWrist!.y},
     (x:Obs[])=>{x[len-1].arms[other]!.image.y=.4},
     (x:Obs[])=>{x[len-1].arms[active]!.screenSpan=x[0].arms[active]!.screenSpan},
    ]:kind==='placement'?[
     (x:Obs[])=>{x[len-1].arms[active]!.rawWrist!.y=x[0].arms[active]!.rawWrist!.y},
     (x:Obs[])=>{x[len-1].arms[active]!.image.y=.5},
     (x:Obs[])=>{x[len-1].arms[other]!.projectedElbow=55},
    ]:[
     (x:Obs[])=>{x[len-1].arms[active]!.projectedElbow=65},
     (x:Obs[])=>{x[len-1].arms[other]!.rawWrist!.y=x[1].arms[other]!.rawWrist!.y},
     (x:Obs[])=>{x[len-1].arms[active]!.reach=2.5},
    ])
   ];
   for(const [adverseIndex,mutate] of cases.entries()){const z=structuredClone(f);mutate(z);assert(!proof(z,active),'adverse '+kind+' '+adverseIndex);adverse++;}
  }
 }
}
assert.equal(targets,4);
console.log('SPARSE ORDINARY MOVEMENT PASS',targets,'actual targets;',controls,'other measured side-kind windows;',perturb,'perturbations;',adverse,'adverse; not independent accuracy');
