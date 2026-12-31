import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedDistantPairedHandleTransport as pair,observedSparseSeatedHandleSlide as slide,observedBilateralSeatedHandleDrop as seated} from '../src/games/fat-fighter/ArmMotionEvidence';
type Obs=Parameters<typeof pair>[0][number];type Side='left'|'right';type Arm=NonNullable<Obs['arms']['left']>;
type Target={source:string;side:Side;kind:'pair'|'slide'|'seated';target:number;frames:Obs[]};
const data=JSON.parse(readFileSync('test/fixtures/measured-row-handle-v97.json','utf8')) as {targets:Target[]};
function proof(t:Target,f=t.frames,s=t.side){return t.kind==='pair'?pair(f,s):t.kind==='slide'?slide(f,s):seated(f,s);}
function transform(v:Arm,u:number,flip:boolean){v.screenSpan*=u;for(const x of [v.rawWrist!,v.rawShoulder!]){x.x=.7+(x.x-.7)*u*(flip?-1:1);x.y=.5+(x.y-.5)*u;}if(flip){v.image.x=-v.image.x;v.metric.x=-v.metric.x;if(v.hipImage)v.hipImage.x=-v.hipImage.x;}}
let variants=0,adverse=0;
for(const t of data.targets){
 assert(proof(t),t.source+' '+t.kind+' '+t.target);
 for(let n=0;n<200;n++){
  const f=structuredClone(t.frames),u=.99+(n%11)*.002,flip=n%2===1,s=flip?(t.side==='left'?'right':'left'):t.side,other=s==='left'?'right':'left';
  for(const h of f){for(const side of ['left','right']as const)if(h.arms[side])transform(h.arms[side]!,u,flip);if(flip){const v=h.arms.left;h.arms.left=h.arms.right;h.arms.right=v;}}
  assert(proof(t,f,s),t.kind+' reflected scaled');variants++;
  for(const mutate of [
   (v:Obs[])=>{delete v[1].arms[s]},(v:Obs[])=>{v[1].sourceAt=undefined},(v:Obs[])=>{v[1].sourceInvalid=true},(v:Obs[])=>{v[3].sourceAt=v[2].sourceAt},(v:Obs[])=>{v[3].at+=180},
   (v:Obs[])=>{v[3].arms[s]!.rawWrist!.x=NaN},(v:Obs[])=>{v[3].arms[s]!.segments!.confidence=.1},(v:Obs[])=>{v[3].arms[s]!.image.y=.3},
   ...(t.kind==='slide'?[(v:Obs[])=>{delete v[0].arms[s]!.seatedThigh},(v:Obs[])=>{v[3].arms[other]=structuredClone(v[3].arms[s])}]:[(v:Obs[])=>{delete v[3].arms[other]},(v:Obs[])=>{v[3].arms[other]!.image.y=.3}])
  ]){const q=structuredClone(f);mutate(q);assert(!proof(t,q,s),t.kind+' adverse');adverse++;}
 }
}
const controls=JSON.parse(readFileSync('test/fixtures/measured-ordinary-sparse.json','utf8')) as {traces:{source:string;frames:(Obs|null)[]}[]};
let checked=0;
for(const t of controls.traces)for(let i=3;i<t.frames.length;i++){
 const f=t.frames.slice(i-3,i+1);if(f.some(x=>!x))continue;
 for(const side of ['left','right']as const){
  assert(!pair(f as Obs[],side)&&!slide(f as Obs[],side)&&!seated(f as Obs[],side),t.source+' '+f[3]?.sourceAt+' '+side+' unrelated');
  checked++;
 }
}
console.log('ROW HANDLE V97 PASS',data.targets.length,'measured targets;',variants,'perturbations;',adverse,'adverse;',checked,'observed control windows; not independent accuracy');
