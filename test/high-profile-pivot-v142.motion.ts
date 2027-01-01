import assert from 'node:assert/strict';
import rows from './fixtures/measured-high-profile-pivot-v142.json';
import {observedHighProfilePivotRelease as accepts} from '../src/games/fat-fighter/BodyLegs';
type S='left'|'right';type F=Parameters<typeof accepts>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
const flip=(f:F[])=>f.map(q=>{const z=structuredClone(q);
for(const s of ['left','right']as const){const t=other(s);z.legs[t]={...q.legs[s],lateral:-q.legs[s].lateral};z.feet[t]={...q.feet[s],x:1-q.feet[s].x};z.supportVisible[t]=q.supportVisible[s];if(q.supportPoints&&z.supportPoints){z.supportPoints[t]={heel:{...q.supportPoints[s].heel,x:1-q.supportPoints[s].heel.x},toe:{...q.supportPoints[s].toe,x:1-q.supportPoints[s].toe.x}};}}return z;});
let tested=0,adverse=0;
for(const row of rows){const fs=row.frames as unknown as F[],side=row.side as S;assert(accepts(fs,side),row.file);
for(let n=0;n<100;n++){const v=structuredClone(fs),k=.9997+(n%7)*.0001,dx=(n%7-3)*.00003,dy=(n%9-4)*.00003;
for(const f of v){f.torso*=k;for(const s of ['left','right']as const)for(const p of [f.feet[s],f.supportPoints![s].heel,f.supportPoints![s].toe]){p.x=p.x*k+dx;p.y=p.y*k+dy;}}
for(const [f,s] of [[v,side],[flip(v),other(side)]]as [F[],S][]){assert(accepts(f,s),row.file);tested++;
const no=(mut:(x:F[])=>void)=>{const x=structuredClone(f);mut(x);assert(!accepts(x,s),row.file);adverse++};
no(x=>x[0].fromSource=false);no(x=>x[1].at=x[0].at);no(x=>x[4].wallAt!+=160);no(x=>x[2].legs[s].trusted=false);
no(x=>x[2].supportVisible[other(s)]=false);no(x=>x[2].supportPoints=undefined);no(x=>x[4].legs[s].bend=120);no(x=>x[4].legs[s].projected=110);
no(x=>x[1].legs[s].bend=145);no(x=>x[4].legs[s].screenAnkle=.5);no(x=>x[4].legs[other(s)].knee=.2);no(x=>x[4].supportPoints![other(s)].heel.x+=.2);
no(x=>x[4].feet[other(s)].y+=.2);no(x=>x[4].profile=1.1);
}}}
console.log('Experimental V142 high-profile pivot release',tested,'matching',adverse,'adverse; same actor independent accuracy unavailable');
