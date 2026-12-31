import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedReciprocalMarchArm,observedFoldedBalanceLift,observedPairedFoldedBalanceHook} from '../src/games/fat-fighter/ArmMotionEvidence';
type F=Parameters<typeof observedReciprocalMarchArm>[0][number];type Side='left'|'right';
const cases=JSON.parse(readFileSync('test/fixtures/measured-reciprocal-balance-v112.json','utf8')) as {name:string;side:Side;frames:F[]}[];
const proofs=[observedReciprocalMarchArm,observedFoldedBalanceLift,observedPairedFoldedBalanceHook];
let checked=0,unsafe=0;
for(const r of cases.slice(0,3))for(let i=4;i<=r.frames.length;i++)for(const p of proofs)for(const s of ['left','right'] as const)assert(!p(r.frames.slice(i-4,i),s),r.name+' unrelated bilateral opening');
for(const [idx,r] of cases.slice(3).entries()){
 const proof=proofs[idx],n=4,f=r.frames.slice(-n);
 assert(proof(f,r.side),r.name+' original');
 for(let i=0;i<200;i++){
  const t=structuredClone(f),k=.99+(i%5)*.005,dx=(i%7-3)*.001,dy=(i%9-4)*.001;
  for(const g of t)for(const a of Object.values(g.arms)){if(!a)continue;a.screenSpan*=k;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*k+dx;p.y=p.y*k+dy;}}
  const m=t.map(g=>{const v=structuredClone(g);v.arms={};for(const s of ['left','right'] as const){const a=g.arms[s];if(!a)continue;const z=structuredClone(a);z.rawWrist!.x=1-z.rawWrist!.x;z.rawShoulder!.x=1-z.rawShoulder!.x;z.metric.x*=-1;z.image.x*=-1;z.elbowImage.x*=-1;if(z.hipImage)z.hipImage.x*=-1;v.arms[s==='left'?'right':'left']=z;}return v;});
  for(const [seq,side] of [[t,r.side],[m,r.side==='left'?'right':'left']] as [F[],Side][]){
    assert(proof(seq,side),r.name+' transformed');checked++;
    const opp=side==='left'?'right':'left';
    const deny=(mut:(a:F[])=>void,label:string)=>{const a=structuredClone(seq);mut(a);assert(!proof(a,side),r.name+' '+label);unsafe++;};
    deny(a=>a[0].sourceInvalid=true,'invalid timestamp');
    deny(a=>a[1].sourceAt=a[0].sourceAt,'duplicate source');
    deny(a=>delete a[1].arms[opp],'opposite absent');
    deny(a=>a[n-1].arms[side]!.metric.z-=1,'strong depth');
    deny(a=>a[n-1].arms[side]!.reach+=.6,'real extension');
    deny(a=>a[n-1].arms[side]!.projectedElbow=165,'extended elbow');
    deny(a=>a[n-1].arms[side]!.rawWrist!.x+=.4,'independent swing');
    deny(a=>a[1].arms[side]!.segments!.confidence=.1,'weak measurement');
  }
 }
}
console.log('RECIPROCAL BALANCE',checked,'matched/mirrored',unsafe,'adverse checks (not independent accuracy)');
