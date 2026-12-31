import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedMidCadenceSideStraight as straight,observedMidCadenceSidePreparation as prep,observedMidCadenceSideReturn as rearm} from '../src/games/fat-fighter/ArmMotionEvidence';
type Obs=Parameters<typeof straight>[0][number];type Side='left'|'right';type Arm=NonNullable<Obs['arms']['left']>;
type Kind='prep'|'straight'|'return';
const data=JSON.parse(readFileSync('test/fixtures/measured-mid-cadence-side-v95.json','utf8')) as {targets:{mode:string;kind:Kind;side:Side;pts:number;frames:Obs[];hit?:Arm}[]};
const controls=JSON.parse(readFileSync('test/fixtures/measured-ordinary-sparse.json','utf8')) as {traces:{source:string;frames:(Obs|null)[]}[]};
const proof=(k:Kind,f:Obs[],s:Side,h?:Arm)=>k==='straight'?!!straight(f,s):k==='prep'?prep(f,s):!!h&&rearm(f,s,h);
function transform(a:Arm,u:number,flip:boolean){
 a.screenSpan*=u;for(const v of [a.rawWrist!,a.rawShoulder!]){v.x=.7+(v.x-.7)*u*(flip?-1:1);v.y=.5+(v.y-.5)*u;}
 if(flip){a.image.x=-a.image.x;a.metric.x=-a.metric.x;}
}
let n=0,adverse=0,control=0;
for(const t of data.targets){
 assert(proof(t.kind,t.frames,t.side,t.hit),t.mode+' '+t.kind+' '+t.pts);
 for(let i=0;i<200;i++){
  const f=structuredClone(t.frames),u=.99+(i%11)*.002,flip=i%2===1,s=flip?'right':'left',other=flip?'left':'right';const hit=t.hit&&structuredClone(t.hit);
  for(const h of f){for(const hand of ['left','right']as const)if(h.arms[hand])transform(h.arms[hand]!,u,flip);if(flip){const a=h.arms.left;h.arms.left=h.arms.right;h.arms.right=a;}}
  if(hit)transform(hit,u,flip);assert(proof(t.kind,f,s,hit),'scale+mirror '+t.kind);n++;
  for(const mutate of [
   (v:Obs[])=>{delete v[1].arms[s]},(v:Obs[])=>{delete v[0].arms[other]},(v:Obs[])=>{v[0].sourceAt=undefined},
   (v:Obs[])=>{v[2].sourceAt=v[1].sourceAt},(v:Obs[])=>{v[1].sourceInvalid=true},(v:Obs[])=>{v[2].at+=180},
   (v:Obs[])=>{v[2].arms[s]!.segments!.confidence=.2},(v:Obs[])=>{v[2].arms[s]!.rawWrist!.x=NaN},
   (v:Obs[])=>{v[2].arms[s]!.projectedElbow=t.kind==='straight'?35:150},
   (v:Obs[])=>{v[2].arms[other]!.elbow=153},
   ...(t.kind==='straight'?[(v:Obs[])=>{v[2].arms[s]!.metric.x=v[1].arms[s]!.metric.x}]:
       t.kind==='prep'?[(v:Obs[])=>{v[2].arms[s]!.image.x=v[1].arms[s]!.image.x}]:
       [(v:Obs[])=>{v[2].arms[s]!.reach=hit!.reach}])]){
    const q=structuredClone(f);mutate(q);assert(!proof(t.kind,q,s,hit),'negative '+t.kind);adverse++;
   }
 }
}
for(const t of controls.traces)for(let i=2;i<t.frames.length;i++){
 const f=t.frames.slice(i-2,i+1);if(f.some(x=>!x))continue;
 for(const side of ['left','right']as const)for(const k of ['prep','straight']as const){assert(!proof(k,f as Obs[],side),t.source+' '+f[2]?.sourceAt+' '+k+' '+side);control++;}
}
console.log('MID CADENCE SIDE V95 PASS',data.targets.length,'same actor actual windows;',control,'other measured side-kind windows;',n,'perturbations;',adverse,'adverse; not independent accuracy');
