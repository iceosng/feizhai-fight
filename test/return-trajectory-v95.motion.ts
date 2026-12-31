import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
 observedCrossedExtensionInsteadOfReturn as crossed, observedSparseTurningGuardFinish as turning,
 observedSparsePairedLoweringFinish as lowering, observedSparseOverheadPairedMotion as overhead,
 observedLowBalanceArmDrop as balance, observedWeakPairedLowTransport as transport,
 observedSettledLowLoweringFinish as settled, observedWeakPairedHookFinish as weakHook
} from '../src/games/fat-fighter/ArmMotionEvidence';
type Obs=Parameters<typeof crossed>[0][number];type Side='left'|'right'; type Arm=NonNullable<Obs['arms']['left']>;
type Kind='crossed'|'turning'|'lowering'|'overhead'|'balance'|'transport'|'settled'|'weakHook';
const data=JSON.parse(readFileSync('test/fixtures/measured-return-trajectory-v95.json','utf8')) as {targets:{source:string;side:Side;kind:Kind;target:number;frames:Obs[];peak?:Arm;rest?:Arm}[]};
const controls=JSON.parse(readFileSync('test/fixtures/measured-ordinary-sparse.json','utf8')) as {traces:{source:string;frames:(Obs|null)[]}[]};
const direct={crossed,overhead,balance,transport};
const pending={turning,lowering,settled,weakHook};
const proof=(k:Kind,f:Obs[],s:Side,p?:Arm,r?:Arm)=>k in direct?direct[k as keyof typeof direct](f,s):!!p&&!!r&&pending[k as keyof typeof pending](f,s,p,r);
let variants=0,adverse=0,otherWindows=0,repeated=0;
// These are known neighboring frames or the other capture profile of
// the same reviewed ordinary/leg-motion actors, not independent controls.
const related=new Set(['689914-upper-trace.json:689914-woman-high-pad-kick_upper.mp4|767|balance|left','p104-control-689914-full-1.json:689914-woman-repeat-pad-kick_full.mp4|1735|crossed|left','p104-control-689914-full-1.json:689914-woman-repeat-pad-kick_full.mp4|1768|crossed|left','p104-control-689914-upper-1.json:689914-woman-repeat-pad-kick_upper.mp4|1735|crossed|left','470895-full-run3:470895-laundry-blue-bag-crop_full.mp4|1969|transport|right','470895-full-run3:470895-laundry-blue-bag-crop_full.mp4|2002|transport|right']);
function transform(v:Arm,u:number,flip:boolean){
 v.screenSpan*=u;for(const x of [v.rawWrist!,v.rawShoulder!]){x.x=.7+(x.x-.7)*u*(flip?-1:1);x.y=.5+(x.y-.5)*u;}
 if(flip){v.image.x=-v.image.x;v.metric.x=-v.metric.x;}
}
for(const t of data.targets){
 assert(proof(t.kind,t.frames,t.side,t.peak,t.rest),t.source+' '+t.target+' original proof');
 for(let n=0;n<200;n++){
  const f=structuredClone(t.frames),u=.99+(n%11)*.002,flip=n%2===1,s=flip?(t.side==='left'?'right':'left'):t.side;
  for(const h of f){for(const side of ['left','right']as const)if(h.arms[side])transform(h.arms[side]!,u,flip);if(flip){const v=h.arms.left;h.arms.left=h.arms.right;h.arms.right=v;}}
  const p=t.peak&&structuredClone(t.peak),r=t.rest&&structuredClone(t.rest);if(p)transform(p,u,flip);if(r)transform(r,u,flip);
  assert(proof(t.kind,f,s,p,r),t.kind+' reflected scaled');variants++;
  const end=f.length-1;
  for(const mutate of [
   (v:Obs[])=>{delete v[1].arms[s]},(v:Obs[])=>{v[1].sourceAt=undefined},(v:Obs[])=>{v[1].sourceInvalid=true},
   (v:Obs[])=>{v[end].sourceAt=v[end-1].sourceAt},(v:Obs[])=>{v[end].at+=180},
   (v:Obs[])=>{v[end].arms[s]!.rawWrist!.x=NaN},(v:Obs[])=>{v[end].arms[s]!.segments!.confidence=.1},
   ...(t.kind==='crossed'?[(v:Obs[])=>{v[end].arms[s]!.image.x=0},(v:Obs[])=>{v[end].arms[s]!.reach=.7}]:
      t.kind==='overhead'?[(v:Obs[])=>{v[end].arms[s]!.projectedElbow=100},(v:Obs[])=>{v[end].arms[s]!.screenSpan=v[0].arms[s]!.screenSpan}]:
      t.kind==='balance'?[(v:Obs[])=>{v[end].arms[s]!.metric.z=-1.0},(v:Obs[])=>{v[end].arms[s]!.rawWrist!.y=v[0].arms[s]!.rawWrist!.y}]:
      t.kind==='transport'?[(v:Obs[])=>{v[end].arms[s]!.image.y=.1},(v:Obs[])=>{v[end].arms[s]!.segments!.confidence=.99}]:
      [(v:Obs[])=>{delete v[0].arms[s==='left'?'right':'left']},(v:Obs[])=>{v[end].arms[s==='left'?'right':'left']!.segments!.confidence=.1}])]){
   const q=structuredClone(f);mutate(q);assert(!proof(t.kind,q,s,p,r),t.kind+' adverse');adverse++;
  }
 }
}
for(const t of controls.traces)for(const [k,len]of [['crossed',3],['overhead',4],['balance',5],['transport',7]]as const)for(let i=len-1;i<t.frames.length;i++){
 const f=t.frames.slice(i-len+1,i+1);if(f.some(x=>!x))continue;
 for(const side of ['left','right']as const){const ok=proof(k,f as Obs[],side);const expected=data.targets.some(x=>x.kind===k&&x.side===side&&x.frames.length===f.length&&f.every((v,j)=>v?.sourceAt===x.frames[j].sourceAt&&v?.at===x.frames[j].at&&JSON.stringify(v.arms)===JSON.stringify(x.frames[j].arms)));const repeat=related.has([t.source,f[len-1]?.sourceAt,k,side].join('|'));assert.equal(ok,expected||repeat,t.source+' '+f[len-1]?.sourceAt+' '+k+' '+side);if(repeat)repeated++;else if(!expected)otherWindows++;}
}
console.log('RETURN TRAJECTORY V95 PASS',data.targets.length,'actual numeric targets;',otherWindows,'other observed windows;',repeated,'related ordinary-motion windows;',variants,'perturbations;',adverse,'adverse; not independent accuracy');
