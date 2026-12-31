import assert from 'node:assert/strict';
import pulses from './fixtures/measured-near-cadence-v121.json';
import returns from './fixtures/measured-near-cadence-returns-v121.json';
import arms from './fixtures/measured-sprinter-arm-v121.json';
import legs from './fixtures/measured-sprinter-leg-v121.json';
import {observedNearCadenceGuardPulse as pulse,observedNearCadenceCompactReturn as rearm,observedPairedSuspensionTransport as armVeto} from '../src/games/fat-fighter/ArmMotionEvidence';
import {observedSuspendedKneeFold as legVeto} from '../src/games/fat-fighter/BodyLegs';
type F=Parameters<typeof pulse>[0][number];type S='left'|'right';type A=Parameters<typeof rearm>[2];type L=Parameters<typeof legVeto>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
const mirrorArm=(a:A)=>{const z=structuredClone(a);z.rawWrist!.x=1-z.rawWrist!.x;z.rawShoulder!.x=1-z.rawShoulder!.x;z.metric.x*=-1;z.image.x*=-1;z.elbowImage.x*=-1;if(z.hipImage)z.hipImage.x*=-1;return z;};
const mirror=(fs:F[])=>fs.map(f=>{const g=structuredClone(f);g.arms={};for(const s of ['left','right']as const)if(f.arms[s])g.arms[other(s)]=mirrorArm(f.arms[s]!);return g;});
let matched=0,adverse=0;
for(const r of [...pulses.map(x=>({...x,kind:'pulse'})),...returns.map(x=>({...x,kind:'rearm'})),...arms.map(x=>({...x,kind:'arm'}))]){
 const f=r.frames as unknown as F[],s=r.side as S;
 const proof=(x:F[],side:S,hit?:A)=>r.kind==='pulse'?pulse(x,side):r.kind==='arm'?armVeto(x,side,'punch'):rearm(x,side,hit!,('hitSourceAt'in r?r.hitSourceAt:0) as number,('hitAt'in r?r.hitAt:0) as number);
 const hit='hit'in r?r.hit as unknown as A:undefined;
 assert(proof(f,s,hit),r.name);
 for(let i=0;i<100;i++){
  const k=.99+(i%5)*.005,dx=(i%7-3)*.001,dy=(i%9-4)*.001;
  const scaleArm=(a:A)=>{a.screenSpan*=k;for(const t of [a.rawWrist!,a.rawShoulder!]){t.x=t.x*k+dx;t.y=t.y*k+dy;}};
  const seq=structuredClone(f);for(const t of seq)for(const a of Object.values(t.arms))if(a)scaleArm(a);
  const h=hit?structuredClone(hit):undefined;if(h)scaleArm(h);
  for(const [x,side,y]of [[seq,s,h],[mirror(seq),other(s),h?mirrorArm(h):undefined]]as [F[],S,A|undefined][]){
   assert(proof(x,side,y),r.name);matched++;const n=x.length-1;
   const deny=(fn:(t:F[])=>void)=>{const t=structuredClone(x);fn(t);assert(!proof(t,side,y),r.name);adverse++;};
   deny(t=>t[0].sourceInvalid=true);deny(t=>t[1].sourceAt=t[0].sourceAt);deny(t=>t[n].at+=160);deny(t=>delete t[1].arms[side]);
   deny(t=>delete t[n].arms[other(side)]);deny(t=>t[n].arms[side]!.segments!.confidence=.35);
   deny(t=>t[n].arms[side]!.metric.z=NaN);deny(t=>t[n].arms[other(side)]!.rawShoulder!.x+=.15);deny(t=>t[n].arms[side]!.rearmQuality=true);
   if(r.kind==='pulse'){deny(t=>t[n].arms[side]!.projectedElbow=65);deny(t=>t[n].arms[side]!.rawWrist!.x=t[n-1].arms[side]!.rawWrist!.x);deny(t=>t[n].arms[side]!.metric.z=.15);}
   if(r.kind==='rearm'){deny(t=>t[n].arms[side]!.projectedElbow=140);deny(t=>t[n].arms[side]!.reach=1.24);deny(t=>t[n].arms[side]!.elbow=130);}
   if(r.kind==='arm'){deny(t=>t[n].arms[side]!.metric.z=-.8);deny(t=>t[n].arms[side]!.rawWrist!.x+=.10);deny(t=>t[1].arms[side]!.projectedElbow=100);}
  }
 }
}
for(const r of legs){
 const f=r.frames as unknown as L[],s=r.side as S;assert(legVeto(f,s),r.name);
 const mirrored=(x:L[])=>x.map(f=>{const z=structuredClone(f);for(const side of ['left','right']as const){const o=other(side);z.feet[o]={...f.feet[side],x:1-f.feet[side].x};z.legs[o]={...f.legs[side],lateral:-f.legs[side].lateral};z.supportVisible[o]=f.supportVisible[side];const q=f.supportPoints![side];z.supportPoints![o]={heel:{...q.heel,x:1-q.heel.x},toe:{...q.toe,x:1-q.toe.x}};const h=f.suspension!.hands[side];z.suspension!.hands[o]={...h,x:1-h.x,offsetX:-h.offsetX};}return z;});
 for(let i=0;i<100;i++){const t=structuredClone(f),k=.99+(i%5)*.005,dx=(i%7-3)*.001,dy=(i%9-4)*.001;
  for(const z of t){z.torso*=k;for(const side of ['left','right']as const){for(const v of [z.feet[side],z.supportPoints![side].heel,z.supportPoints![side].toe,z.suspension!.hands[side]]){v.x=v.x*k+dx;v.y=v.y*k+dy;}}}
  for(const [x,side] of [[t,s],[mirrored(t),other(s)]]as [L[],S][]){assert(legVeto(x,side),r.name);matched++;const n=x.length-1;const deny=(fn:(z:L[])=>void)=>{const y=structuredClone(x);fn(y);assert(!legVeto(y,side),r.name);adverse++;};
   deny(y=>y[0].fromSource=false);deny(y=>y[1].at=y[0].at);deny(y=>y[n].wallAt!+=160);deny(y=>delete y[1].suspension);deny(y=>y[n].legs[side].projected=155);deny(y=>y[n].suspension!.depth=NaN);deny(y=>y[n].suspension!.hands[other(side)].depth=.15);deny(y=>y[n].suspension!.hands[side].x+=.1);deny(y=>y[n].feet[other(side)].y+=.1);deny(y=>y[n].supportVisible[other(side)]=false);deny(y=>y[n].legs[side].screenAnkle=NaN);deny(y=>y[n].suspension!.hands[side].confidence=.3);
  }
 }
}
console.log('NEAR CADENCE V121 5 observed launch + 3 actual return + 2 actual arm + 1 actual leg',matched,'matched/mirrored',adverse,'adverse checks; not independent accuracy');
