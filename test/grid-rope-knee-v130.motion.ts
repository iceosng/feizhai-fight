import assert from 'node:assert/strict';
import data from './fixtures/measured-grid-rope-knee-v130.json';
import {observedGridPlantedLunge as lunge,observedSparseCompactKnee as knee} from '../src/games/fat-fighter/BodyLegs';
import {observedMixedReciprocalWave as wave} from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type K=Parameters<typeof lunge>[0][number];type B=Parameters<typeof lunge>[2][number];type F=Parameters<typeof wave>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
const flip=(f:F[])=>f.map(q=>{const z=structuredClone(q);for(const s of ['left','right']as const){
 const a=structuredClone(q.arms[s]!);a.metric.x=-a.metric.x;a.image.x=-a.image.x;a.elbowImage.x=-a.elbowImage.x;
 a.rawWrist!.x=1-a.rawWrist!.x;a.rawShoulder!.x=1-a.rawShoulder!.x;if(a.hipImage)a.hipImage.x=-a.hipImage.x;z.arms[other(s)]=a;}return z;});
function flipK(f:K[],b:B[]):[K[],B[]]{return [f.map(q=>{const z=structuredClone(q);for(const s of ['left','right']as const){
  const o=other(s);z.feet[o]={...q.feet[s],x:1-q.feet[s].x};z.legs[o]={...q.legs[s],lateral:-q.legs[s].lateral};
  z.supportVisible[o]=q.supportVisible[s];const p=q.supportPoints![s];z.supportPoints![o]={heel:{...p.heel,x:1-p.heel.x},toe:{...p.toe,x:1-p.toe.x}};}return z;}),
 b.map(q=>({at:q.at,feet:{left:{...q.feet.right,x:1-q.feet.right.x},right:{...q.feet.left,x:1-q.feet.left.x}}}))];}

let matched=0,adverse=0;
for(const kind of ['lunge','knee'] as const){
 const q=data[kind],frames=q.frames as unknown as K[],before=kind==='lunge'?data.lunge.before as unknown as B[]:[],s=q.side as S;
 const proof=(f:K[],side:S,b:B[])=>kind==='lunge'?lunge(f,side,b):knee(f,side);
 assert(proof(frames,s,before),kind);
 for(let i=0;i<150;i++){
 const v=structuredClone(frames),b=structuredClone(before),k=.995+(i%5)*.0025,dx=(i%7-3)*.001,dy=(i%9-4)*.001;
 for(const x of v){x.torso*=k;for(const t of ['left','right']as const)for(const y of [x.feet[t],x.supportPoints![t].heel,x.supportPoints![t].toe]){y.x=y.x*k+dx;y.y=y.y*k+dy;}}
 for(const x of b)for(const y of Object.values(x.feet)){y.x=y.x*k+dx;y.y=y.y*k+dy;}
 const [m,mb]=flipK(v,b);
 for(const [f,side,base]of [[v,s,b],[m,other(s),mb]]as [K[],S,B[]][]){assert(proof(f,side,base),kind);matched++;
   const no=(fn:(z:K[],p:B[])=>void)=>{const z=structuredClone(f),p=structuredClone(base);fn(z,p);assert(!proof(z,side,p),kind);adverse++;};
   no(z=>z[0].fromSource=false);no(z=>z[2].at=z[1].at);no(z=>z[3].wallAt!+=120);
   no(z=>delete z[2].supportPoints);no(z=>z[3].legs[side].trusted=false);
   no(z=>z[3].supportPoints![other(side)].toe.x+=.07);no(z=>z[3].legs[other(side)].projected=100);
   if(kind==='lunge'){no(z=>z[4].feet[side].y-=.1);no(z=>z[4].supportPoints![side].heel.y-=.07);no((_,p)=>p.splice(0,p.length));}
   else{no(z=>z[3].feet[side].y=z[0].feet[side].y);no(z=>z[3].supportPoints![side].heel.y=z[0].supportPoints![side].heel.y);no(z=>z[5].legs[side].screenKnee=z[3].legs[side].screenKnee);}
 }}
}
const q=data.wave,f=q.frames as unknown as F[],s=q.side as S;assert(wave(f,s));
for(let i=0;i<150;i++){const v=structuredClone(f),k=.995+(i%5)*.0025,dx=(i%7-3)*.001,dy=(i%9-4)*.001;
 for(const x of v)for(const t of ['left','right']as const){const a=x.arms[t]!;a.screenSpan*=k;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*k+dx;p.y=p.y*k+dy;}}
 for(const [z,side]of [[v,s],[flip(v),other(s)]]as [F[],S][]){assert(wave(z,side));matched++;
  const no=(fn:(x:F[])=>void)=>{const x=structuredClone(z);fn(x);assert(!wave(x,side));adverse++;};
  no(x=>x[0].sourceInvalid=true);no(x=>x[1].sourceAt=x[0].sourceAt);no(x=>x[4].at+=130);
  no(x=>delete x[1].arms[side]);no(x=>delete x[2].arms[other(side)]);
  no(x=>x[1].arms[side]!.segments!.confidence=.25);no(x=>x[1].arms[other(side)]!.segments!.confidence=.25);
  no(x=>x[0].arms[side]!.rearmQuality=true);no(x=>x[1].arms[side]!.image.y=.3);
  no(x=>x[4].arms[other(side)]!.image.y=.4);no(x=>x[4].arms[side]!.rawWrist!.x+=.2);
  no(x=>x[4].arms[other(side)]!.rawWrist!.y=x[0].arms[other(side)]!.rawWrist!.y);
 }}
console.log('measured grid/rope/knee V130',matched,'matched;',adverse,'adverse; not independent samples');
