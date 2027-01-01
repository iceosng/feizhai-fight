import assert from 'node:assert/strict';
import source from './fixtures/measured-very-sparse-round-v125.json';
import {observedVerySparseRoundSweep as proof} from '../src/games/fat-fighter/BodyLegs';
type F=Parameters<typeof proof>[0][number];type S='left'|'right';
const other=(s:S):S=>s==='left'?'right':'left';
const mirror=(fs:F[])=>fs.map(f=>{const z=structuredClone(f);for(const s of ['left','right']as const){
 const o=other(s);z.feet[o]={...f.feet[s],x:1-f.feet[s].x};z.legs[o]={...f.legs[s],lateral:-f.legs[s].lateral};
 z.supportVisible[o]=f.supportVisible[s];const q=f.supportPoints![s];z.supportPoints![o]={heel:{...q.heel,x:1-q.heel.x},toe:{...q.toe,x:1-q.toe.x}};
}return z;});
const f=source.frames as unknown as F[],s=source.side as S;assert(proof(f,s));
let matched=0,adverse=0;
for(let i=0;i<300;i++){
 const fs=structuredClone(f),k=.99+(i%5)*.005,dx=(i%7-3)*.001,dy=(i%9-4)*.001;
 for(const z of fs){z.torso*=k;for(const t of ['left','right']as const)for(const v of [z.feet[t],z.supportPoints![t].heel,z.supportPoints![t].toe]){v.x=v.x*k+dx;v.y=v.y*k+dy;}}
 for(const [v,side]of [[fs,s],[mirror(fs),other(s)]]as [F[],S][]){assert(proof(v,side));matched++;
  const deny=(fn:(z:F[])=>void)=>{const q=structuredClone(v);fn(q);assert(!proof(q,side));adverse++;};
  deny(z=>z[0].fromSource=false);deny(z=>z[1].at=z[0].at);deny(z=>z[3].wallAt!+=130);
  deny(z=>z[0].compactGuard=false);deny(z=>delete z[2].supportPoints);deny(z=>z[3].supportVisible[side]=false);deny(z=>z[3].legs[side].trusted=false);
  deny(z=>z[3].legs[side].projected=110);deny(z=>z[2].legs[side].projected=145);deny(z=>z[3].legs[side].ankle=1.3);
  deny(z=>z[3].legs[side].lateral=z[2].legs[side].lateral);deny(z=>z[3].profile=z[2].profile);
  deny(z=>z[3].feet[side].y=z[2].feet[side].y);deny(z=>z[3].supportPoints![side].toe.y=z[2].supportPoints![side].toe.y);
  deny(z=>z[3].feet[other(side)].x+=.10);deny(z=>z[3].supportPoints![other(side)].heel.y+=.1);
  deny(z=>z[3].legs[side].screenKnee=NaN);deny(z=>z[0].legs[side].lateral=.85);
 }
}
console.log('VERY SPARSE ROUND V125',matched,'matched/mirrored',adverse,'adverse; one real actor/sequence, not independent accuracy');
