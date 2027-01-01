import assert from 'node:assert/strict';
import data from './fixtures/measured-ordinary-v123.json';
import {observedCloseHighFoldedPair,observedWeakRearRowSlash} from '../src/games/fat-fighter/ArmMotionEvidence';
import {observedPlantedLungeKnee} from '../src/games/fat-fighter/BodyLegs';
type S='left'|'right';const opp=(s:S):S=>s==='left'?'right':'left';
type A=Parameters<typeof observedCloseHighFoldedPair>[0][number];
type L=Parameters<typeof observedPlantedLungeKnee>[0][number];
type B=Parameters<typeof observedPlantedLungeKnee>[2][number];
const armMirror=(fs:A[])=>fs.map(f=>{const z=structuredClone(f);for(const s of ['left','right']as const){const a=structuredClone(f.arms[s]!);a.metric.x=-a.metric.x;a.image.x=-a.image.x;a.elbowImage.x=-a.elbowImage.x;a.rawWrist!.x=1.777-a.rawWrist!.x;a.rawShoulder!.x=1.777-a.rawShoulder!.x;z.arms[opp(s)]=a;}return z;});
const legMirror=(fs:L[])=>fs.map(f=>{const z=structuredClone(f);for(const s of ['left','right']as const){const o=opp(s);z.feet[o]={...f.feet[s],x:1-f.feet[s].x};z.legs[o]={...f.legs[s],lateral:-f.legs[s].lateral};z.supportVisible[o]=f.supportVisible[s];z.supportPoints![o]={heel:{...f.supportPoints![s].heel,x:1-f.supportPoints![s].heel.x},toe:{...f.supportPoints![s].toe,x:1-f.supportPoints![s].toe.x}};}return z;});
let matched=0,adverse=0;
for(const row of data){
 const side=row.side as S;
 if(row.kind==='knee'){
   const f=row.frames as unknown as L[],before=row.before as unknown as B[];assert(observedPlantedLungeKnee(f,side,before),row.name);
   for(let i=0;i<150;i++){const k=.99+(i%5)*.005,dx=(i%7-3)*.001,dy=(i%9-4)*.001;const fs=structuredClone(f),bs=structuredClone(before);
    for(const v of fs){v.torso*=k;for(const s of ['left','right']as const)for(const q of [v.feet[s],v.supportPoints![s].heel,v.supportPoints![s].toe]){q.x=q.x*k+dx;q.y=q.y*k+dy;}}
    for(const z of bs)for(const s of ['left','right']as const){z.feet[s].x=z.feet[s].x*k+dx;z.feet[s].y=z.feet[s].y*k+dy;}
    const mb=bs.map(v=>({at:v.at,feet:{left:{...v.feet.right,x:1-v.feet.right.x},right:{...v.feet.left,x:1-v.feet.left.x}}}));
    for(const [v,s,b]of [[fs,side,bs],[legMirror(fs),opp(side),mb]] as [L[],S,B[]][]){assert(observedPlantedLungeKnee(v,s,b),row.name);matched++;
     const deny=(fn:(q:L[])=>void)=>{const q=structuredClone(v);fn(q);assert(!observedPlantedLungeKnee(q,s,b),row.name);adverse++;};const n=v.length-1;
     deny(q=>q[0].fromSource=false);deny(q=>q[1].at=q[0].at);deny(q=>q[n].wallAt!+=100);deny(q=>q[n].supportVisible[s]=false);deny(q=>q[n].legs[s].trusted=false);deny(q=>q[n].legs[s].bend=100);deny(q=>q[n].feet[s].y-=.1);deny(q=>q[n].supportPoints![s].toe.y-=.1);deny(q=>q[n].supportPoints![opp(s)].heel.y+=.1);deny(q=>q[n].legs[s].screenKnee=NaN);
     assert(!observedPlantedLungeKnee(v,s,[]));adverse++;const moved=structuredClone(b);moved[0].feet[s].y-=.12;assert(!observedPlantedLungeKnee(v,s,moved));adverse++;
    }
   }
 }else{
  const proof=row.kind==='punch'?observedCloseHighFoldedPair:observedWeakRearRowSlash,f=row.frames as unknown as A[];assert(proof(f,side),row.name);
  for(let i=0;i<150;i++){const fs=structuredClone(f),k=.998+(i%5)*.001,dx=(i%7-3)*.0003,dy=(i%9-4)*.0002;
   for(const z of fs)for(const s of ['left','right']as const){const a=z.arms[s]!;a.screenSpan*=k;for(const v of [a.rawWrist!,a.rawShoulder!]){v.x=v.x*k+dx;v.y=v.y*k+dy;}a.borderY=a.rawWrist!.y;}
   for(const [v,s]of [[fs,side],[armMirror(fs),opp(side)]] as [A[],S][]){assert(proof(v,s),row.name);matched++;const n=v.length-1;
    const deny=(fn:(q:A[])=>void)=>{const q=structuredClone(v);fn(q);assert(!proof(q,s),row.name);adverse++;};
    deny(q=>q[0].sourceInvalid=true);deny(q=>q[1].sourceAt=q[0].sourceAt);deny(q=>q[n].at+=100);deny(q=>delete q[1].arms[s]);deny(q=>delete q[n].arms[opp(s)]!.rawWrist);deny(q=>q[n].arms[s]!.metric.z=NaN);
    if(row.kind==='punch'){deny(q=>q[n].arms[s]!.elbow=165);deny(q=>q[n].arms[s]!.projectedElbow=165);deny(q=>q[n].arms[s]!.reach=1.65);deny(q=>q[n].arms[s]!.headScreen=1.5);deny(q=>q[n].arms[s]!.borderY=.5);deny(q=>q[n].arms[opp(s)]!.segments!.confidence=.30);}
    else{deny(q=>q[n].arms[s]!.segments!.confidence=.92);deny(q=>q[n].arms[s]!.metric.z=-1);deny(q=>q[n].arms[s]!.projectedElbow=160);deny(q=>q[n].arms[opp(s)]!.rawWrist!.x+=.1);deny(q=>q[n].arms[opp(s)]!.segments!.confidence=.4);deny(q=>q[n].arms[s]!.image.x=q[0].arms[s]!.image.x);}
   }
  }
 }
}
console.log('ORDINARY V123',matched,'matched/mirrored',adverse,'adverse, from six real measured windows; not independent accuracy');
