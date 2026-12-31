import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedRearwardSquatRelease,observedLongReciprocalSwing,observedLateralRearwardReturn,observedLateralCompactReassociation,observedLateralRetreatHook} from '../src/games/fat-fighter/ArmMotionEvidence';
type F=Parameters<typeof observedRearwardSquatRelease>[0][number];type S='left'|'right';
const data=JSON.parse(readFileSync('test/fixtures/measured-ordinary-v114.json','utf8')) as {name:string;side:S;frames:F[]}[];
const proofs=[observedRearwardSquatRelease,observedLongReciprocalSwing,observedLongReciprocalSwing,observedLateralRearwardReturn,observedLateralCompactReassociation,observedLateralRetreatHook,observedLateralCompactReassociation,observedLateralRetreatHook];
let positive=0,adverse=0;
for(const [i,r] of data.entries()){
  const f=structuredClone(r.frames.slice(-4)),other=r.side==='left'?'right':'left',proof=proofs[i];
  // Only the last two actual opposite arm observations were admissible in
  // the first strider clip. Do not fabricate the low confidence frames.
  if(i===1){delete f[0].arms[other];delete f[1].arms[other];}
  assert(proof(f,r.side),r.name+' measured');
  for(let j=0;j<200;j++){
    const t=structuredClone(f),k=.99+(j%5)*.005,dx=(j%7-3)*.001,dy=(j%9-4)*.001;
    for(const g of t)for(const a of Object.values(g.arms)){if(!a)continue;a.screenSpan*=k;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*k+dx;p.y=p.y*k+dy;}}
    const m=t.map(g=>{const v=structuredClone(g);v.arms={};for(const s of ['left','right'] as const){const a=g.arms[s];if(!a)continue;const z=structuredClone(a);z.rawWrist!.x=1-z.rawWrist!.x;z.rawShoulder!.x=1-z.rawShoulder!.x;z.metric.x*=-1;z.image.x*=-1;z.elbowImage.x*=-1;if(z.hipImage)z.hipImage.x*=-1;v.arms[s==='left'?'right':'left']=z;}return v;});
    for(const [seq,s] of [[t,r.side],[m,other]] as [F[],S][]){
      const o=s==='left'?'right':'left';assert(proof(seq,s),r.name+' mirror/scale');positive++;
      const deny=(mut:(z:F[])=>void,why:string)=>{const z=structuredClone(seq);mut(z);assert(!proof(z,s),r.name+' '+why);adverse++;};
      deny(z=>z[0].sourceInvalid=true,'invalid source');deny(z=>z[1].sourceAt=z[0].sourceAt,'duplicate frame');
      deny(z=>z[3].at+=160,'wall gap');deny(z=>delete z[1].arms[s],'active missing');deny(z=>delete z[3].arms[o],'opposite missing at final');
      deny(z=>z[2].arms[s]!.segments!.confidence=.1,'active uncertain');
      deny(z=>z[3].arms[s]!.reach+=1,'true extension');
      deny(z=>z[3].arms[s]!.metric.z=NaN,'non-finite depth');
      if(i!==2&&i!==4&&i!==6)deny(z=>z[3].arms[s]!.metric.z-=1.2,'strong forward advance');
      if(i===4||i===6)deny(z=>z[2].arms[s]!.reach=.8,'no collapse');
      if(i===2)deny(z=>z[3].arms[s]!.screenSpan=z[0].arms[s]!.screenSpan,'no scale contraction');
    }
  }
}
console.log('ORDINARY V114',positive,'matched/mirrored',adverse,'adverse; not independent release accuracy');
