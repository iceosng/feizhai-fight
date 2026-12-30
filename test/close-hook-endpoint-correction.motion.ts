import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedCloseLowHookEndpointCorrection as proof,observedCloseLowLongHookRetreat as long} from '../src/games/fat-fighter/ArmMotionEvidence';
type F=Parameters<typeof proof>[0][number];type S='left'|'right';
const rows=JSON.parse(readFileSync('test/fixtures/close-hook-endpoint-correction-measured.json','utf8')) as {report:string;side:S;anchor:number;frames:F[]}[];
const any=(f:F[],s:S)=>[7,8,9,10].some(n=>proof(f.slice(-n),s))||long(f.slice(-10),s);
let seed=80062;const rn=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);let yes=0,no=0;
for(const r of rows){
 assert(any(r.frames,r.side),r.report+' '+r.anchor);
 for(let i=0;i<700;i++){
  const f=structuredClone(r.frames),flip=i%2?-1:1,dx=(rn()-.5)*.04,dy=(rn()-.5)*.04;
  for(const x of f)for(const s of ['left','right'] as const){
   const a=x.arms[s]!;a.image.x*=flip;a.metric.x*=flip;
   a.rawShoulder!.x=a.rawShoulder!.x*flip+dx;a.rawShoulder!.y+=dy;
   a.rawWrist!.x=a.rawWrist!.x*flip+dx;a.rawWrist!.y+=dy;
  }
  assert(any(f,r.side));yes++;
  const other=r.side==='left'?'right':'left';assert(!any(f,other));no++;
  const counter:Array<(z:F[])=>void>=[
   z=>{delete z.at(-2)!.arms[other];},z=>{delete z.at(-2)!.sourceAt;},
   z=>{z.at(-2)!.sourceInvalid=true;},z=>{z.at(-2)!.sourceAt=z.at(-3)!.sourceAt;},z=>{z.at(-1)!.at+=130;},
   z=>{z.at(-1)!.arms[r.side]!.image.y=.2;},z=>{z.at(-1)!.arms[other]!.metric.y=.3;},
   z=>{z.at(-1)!.arms[r.side]!.metric.z-=.45;},z=>{z.at(-1)!.arms[r.side]!.rawWrist!.x+=.16;},
   z=>{z.at(-1)!.arms[r.side]!.rawShoulder!.x+=.22;},
   z=>{z.at(-1)!.arms[r.side]!.projectedElbow=75;},z=>{z.at(-1)!.arms[other]!.segments!.confidence=.55;},
   z=>{z.at(-1)!.arms[r.side]!.image.x=0;},
  ];
  for(const m of counter){const z=structuredClone(f);m(z);assert(!any(z,r.side),'counter '+counter.indexOf(m));no++;}
 }
}
console.log('CLOSE HOOK ENDPOINT CORRECTION PASS',rows.length,'actual windows',yes,'perturbations',no,'counterexamples; not independent accuracy');
