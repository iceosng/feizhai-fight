import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedSparseFoldedBalance as balance,observedReciprocalRowCollapse as collapse,observedReciprocalRowFinish as finish,observedLowRowHandleTransport as handle} from '../src/games/fat-fighter/ArmMotionEvidence';
type Obs=Parameters<typeof balance>[0][number];type Side='left'|'right'; type Arm=NonNullable<Obs['arms']['left']>;
type Target={source:string;side:Side;kind:'balance'|'collapse'|'finish'|'handle';target:number;frames:Obs[];peak?:Arm;rest?:Arm};
const data=JSON.parse(readFileSync('test/fixtures/measured-row-balance-v96.json','utf8')) as {targets:Target[]};
const proof=(t:Target,f=t.frames,s=t.side,p=t.peak,r=t.rest)=>t.kind==='balance'?balance(f,s):!!p&&!!r&&(t.kind==='collapse'?collapse(f,s,p,r):t.kind==='finish'?finish(f,s,p,r):handle(f,s,p,r));
function transform(v:Arm,u:number,flip:boolean){v.screenSpan*=u;for(const x of [v.rawWrist!,v.rawShoulder!]){x.x=.7+(x.x-.7)*u*(flip?-1:1);x.y=.5+(x.y-.5)*u;}if(flip){v.image.x=-v.image.x;v.metric.x=-v.metric.x;}}
let variants=0,adverse=0;
for(const t of data.targets){
 assert(proof(t),t.source+' '+t.kind+' '+t.target);
 for(let n=0;n<200;n++){
  const f=structuredClone(t.frames),u=.99+(n%11)*.002,flip=n%2===1,s=flip?(t.side==='left'?'right':'left'):t.side,other=s==='left'?'right':'left';
  for(const h of f){for(const side of ['left','right']as const)if(h.arms[side])transform(h.arms[side]!,u,flip);if(flip){const v=h.arms.left;h.arms.left=h.arms.right;h.arms.right=v;}}
  const p=t.peak&&structuredClone(t.peak),r=t.rest&&structuredClone(t.rest);if(p)transform(p,u,flip);if(r)transform(r,u,flip);
  assert(proof(t,f,s,p,r),t.kind+' reflected scaled');variants++;
  for(const mutate of [
   (v:Obs[])=>{delete v[1].arms[s]},(v:Obs[])=>{delete v[1].arms[other]},(v:Obs[])=>{v[1].sourceAt=undefined},(v:Obs[])=>{v[1].sourceInvalid=true},(v:Obs[])=>{v[3].sourceAt=v[2].sourceAt},(v:Obs[])=>{v[3].at+=180},
   (v:Obs[])=>{v[3].arms[s]!.rawWrist!.x=NaN},(v:Obs[])=>{v[3].arms[s]!.segments!.confidence=.1},
   ...(t.kind==='finish'?[(v:Obs[])=>{v[3].arms[other]=structuredClone(v[2].arms[other])}]:[(v:Obs[])=>{delete v[3].arms[other]}])
  ]){const q=structuredClone(f);mutate(q);assert(!proof(t,q,s,p,r),t.kind+' adverse');adverse++;}
 }
}
console.log('ROW BALANCE V96 PASS',data.targets.length,'measured targets;',variants,'perturbations;',adverse,'adverse; not independent accuracy');
const controls=JSON.parse(readFileSync('test/fixtures/measured-ordinary-sparse.json','utf8')) as {traces:{source:string;frames:(Obs|null)[]}[]};
let checked=0;
for(const t of controls.traces)for(let i=3;i<t.frames.length;i++){
 const f=t.frames.slice(i-3,i+1);if(f.some(x=>!x))continue;
 for(const side of ['left','right']as const){
  const observed=balance(f as Obs[],side);
  assert(!observed,t.source+' '+f[3]?.sourceAt+' '+side+' unrelated balance');
  checked++;
 }
}
console.log('ROW BALANCE OBSERVED CONTROLS PASS',checked,'other observed windows; not independent accuracy');
