import assert from 'node:assert/strict';
import native from './fixtures/measured-round-sweep-v122.json';
import sparse from './fixtures/measured-sparse-round-sweep-v122.json';
import {observedRoundSweepApproach as dense,observedSparseRoundSweepApproach as low} from '../src/games/fat-fighter/BodyLegs';
type F=Parameters<typeof dense>[0][number];type S='left'|'right';
const opposite=(s:S):S=>s==='left'?'right':'left';
const mirror=(fs:F[])=>fs.map(f=>{const z=structuredClone(f);for(const s of ['left','right'] as const){
 const o=opposite(s);z.feet[o]={...f.feet[s],x:1-f.feet[s].x};z.legs[o]={...f.legs[s],lateral:-f.legs[s].lateral};z.supportVisible[o]=f.supportVisible[s];
 const q=f.supportPoints![s];z.supportPoints![o]={heel:{...q.heel,x:1-q.heel.x},toe:{...q.toe,x:1-q.toe.x}};
}return z;});
let matched=0,adverse=0;
for(const r of [...native.map(x=>({...x,sparse:false})),...sparse.map(x=>({...x,sparse:true}))]){
 const f=r.frames as unknown as F[],s=r.side as S,proof=r.sparse?low:dense;assert(proof(f,s),r.name);
 for(let i=0;i<200;i++){const fs=structuredClone(f),k=.99+(i%5)*.005,dx=(i%7-3)*.001,dy=(i%9-4)*.001;
  for(const z of fs){z.torso*=k;for(const t of ['left','right']as const)for(const v of [z.feet[t],z.supportPoints![t].heel,z.supportPoints![t].toe]){v.x=v.x*k+dx;v.y=v.y*k+dy;}}
  for(const [x,side] of [[fs,s],[mirror(fs),opposite(s)]]as [F[],S][]){assert(proof(x,side),r.name);matched++;const n=x.length-1;const deny=(fn:(z:F[])=>void)=>{const y=structuredClone(x);fn(y);assert(!proof(y,side),r.name);adverse++;};
   deny(y=>y[0].fromSource=false);deny(y=>y[1].at=y[0].at);deny(y=>y[n].wallAt!+=160);deny(y=>delete y[1].supportPoints);deny(y=>y[n].supportVisible[opposite(side)]=false);
   deny(y=>y[n].legs[side].screenAnkle=1.2);deny(y=>y[n].legs[side].projected=75);deny(y=>y[n].legs[side].lateral=y[0].legs[side].lateral);deny(y=>y[n].feet[opposite(side)].y+=.1);
   deny(y=>y[n].supportPoints![side].toe.x=y[0].supportPoints![side].toe.x);deny(y=>y[n].legs[side].screenKnee=NaN);deny(y=>y[n].profile=y[0].profile);
  }
 }
}
console.log('ROUND SWEEP V122 4 measured real delivery windows (same actor)',matched,'matched/mirrored',adverse,'adverse checks; not independent accuracy');
