import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedObliqueCadenceKick as proof} from '../src/games/fat-fighter/BodyLegs';
type F=Parameters<typeof proof>[0][number];type Side='left'|'right';
const x=JSON.parse(readFileSync('test/fixtures/measured-oblique-kick-v113.json','utf8')) as {frames:F[]};
const positive=x.frames.slice(7,11);
const controls=JSON.parse(readFileSync('test/fixtures/measured-long-leg-cardio-v109.json','utf8')) as {negative:{frames:(F|null)[]}[]};
let passed=0,adverse=0,negative=0;
for(const r of controls.negative)for(let i=4;i<=r.frames.length;i++){
 const f=r.frames.slice(i-4,i);if(f.some(x=>!x))continue;
 for(const s of ['left','right'] as const){assert(!proof(f as F[],s));negative++;}
}
for(let i=0;i<500;i++){
 const r=structuredClone(positive),k=.99+(i%5)*.005,dx=(i%9-4)*.001,dy=(i%7-3)*.001;
 for(const f of r){f.torso*=k;for(const s of ['left','right'] as const){
  for(const p of [f.feet[s],f.supportPoints![s].heel,f.supportPoints![s].toe]){p.x=p.x*k+dx;p.y=p.y*k+dy;}
 }}
 const m=r.map(f=>{const v=structuredClone(f);v.legs={left:{...f.legs.right,lateral:-f.legs.right.lateral},right:{...f.legs.left,lateral:-f.legs.left.lateral}};
  v.feet={left:{...f.feet.right,x:1-f.feet.right.x},right:{...f.feet.left,x:1-f.feet.left.x}};
  v.supportVisible={left:f.supportVisible.right,right:f.supportVisible.left};
  const p=f.supportPoints!;v.supportPoints={left:{heel:{...p.right.heel,x:1-p.right.heel.x},toe:{...p.right.toe,x:1-p.right.toe.x}},right:{heel:{...p.left.heel,x:1-p.left.heel.x},toe:{...p.left.toe,x:1-p.left.toe.x}}};return v;});
 for(const [f,s] of [[r,'right'],[m,'left']] as [F[],Side][]){
  assert(proof(f,s));passed++;const o=s==='left'?'right':'left';
  const reject=(mut:(a:F[])=>void)=>{const a=structuredClone(f);mut(a);assert(!proof(a,s));adverse++;};
  reject(a=>a[1].fromSource=false);reject(a=>a[1].at=a[0].at);reject(a=>a[2].supportVisible[o]=false);
  reject(a=>a[2].supportPoints![o].toe.y+=.20);reject(a=>a[2].legs[s].bend=85);
  reject(a=>a[3].legs[s].projected=100);reject(a=>a[0].legs[s].bend=165);
  reject(a=>a[2].legs[s].lateral=.2);reject(a=>a[3].legs[s].trusted=false);
  reject(a=>a[1].legs[s].knee=.8);
 }
}
console.log('oblique prototype',passed,'matched/mirrored',adverse,'adverse',negative,'ordinary measured windows; not independent accuracy');
