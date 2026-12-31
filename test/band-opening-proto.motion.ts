import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedPairedBandOpening as proof} from '../src/games/fat-fighter/ArmMotionEvidence';
type F=Parameters<typeof proof>[0][number];type Side='left'|'right';
const cases=JSON.parse(readFileSync('test/fixtures/measured-band-opening-v111.json','utf8')) as {name:string;side:Side;frames:F[]}[];
let matched=0,adverse=0;
for(const row of cases){
 if(!row.name.includes('154447')){for(let i=4;i<=row.frames.length;i++)for(const s of ['left','right'] as const)assert(!proof(row.frames.slice(i-4,i),s),row.name+' unrelated movement');continue;}
 const f=row.frames.slice(-4);
 assert(proof(f,row.side),row.name+' measured');
 for(let i=0;i<200;i++){
  const t=structuredClone(f),k=.99+(i%5)*.005,dx=(i%7-3)*.001,dy=(i%9-4)*.001;
  for(const g of t)for(const a of Object.values(g.arms)){if(!a)continue;a.screenSpan*=k;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*k+dx;p.y=p.y*k+dy;}}
  assert(proof(t,row.side),row.name+' transformed');matched++;
  const other=row.side==='left'?'right':'left';
  const m=t.map(g=>{const v=structuredClone(g);v.arms={};for(const s of ['left','right'] as const){const a=g.arms[s];if(!a)continue;const z=structuredClone(a);z.rawWrist!.x=1-z.rawWrist!.x;z.rawShoulder!.x=1-z.rawShoulder!.x;z.metric.x*=-1;z.image.x*=-1;z.elbowImage.x*=-1;if(z.hipImage)z.hipImage.x*=-1;v.arms[s==='left'?'right':'left']=z;}return v;});
  assert(proof(m,other),row.name+' mirrored');matched++;
  for(const [seq,side] of [[t,row.side],[m,other]] as [F[],Side][]){
    const opp=side==='left'?'right':'left';
    const reject=(mut:(a:F[])=>void,label:string)=>{const a=structuredClone(seq);mut(a);assert(!proof(a,side),row.name+' '+label);adverse++;};
    reject(a=>a[0].sourceInvalid=true,'invalid source');
    reject(a=>a[1].sourceAt=a[0].sourceAt,'duplicated video frame');
    reject(a=>delete a[1].arms[opp],'opposite unseen');
    reject(a=>a[3].arms[side]!.metric.z-=.8,'true forward travel');
    reject(a=>a[3].arms[side]!.reach+=.5,'real large extension');
    reject(a=>a[3].arms[opp]!.rawWrist!.x=a[0].arms[opp]!.rawWrist!.x,'opposite wrist fixed');
    reject(a=>a[3].arms[side]!.rawWrist!.x=a[0].arms[side]!.rawWrist!.x,'active wrist immobile');
    reject(a=>a[3].arms[opp]!.image.x*=-1,'opposite inward, not paired opening');
    reject(a=>a[3].arms[side]!.rawShoulder!.x+=.5,'wrong association');
    reject(a=>a[2].arms[side]!.segments!.confidence=.1,'untrusted limb');
  }
 }
}
console.log('PAIRED BAND EXPERIMENT',matched,'matched/mirrored',adverse,'adverse cases (not independent accuracy)');
