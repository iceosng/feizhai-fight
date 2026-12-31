import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedLongLegCardioKick as proof} from '../src/games/fat-fighter/BodyLegs';
type F=Parameters<typeof proof>[0][number];type S='left'|'right';
const opposite=(s:S):S=>s==='left'?'right':'left';
const rows=JSON.parse(readFileSync('test/fixtures/measured-long-leg-cardio-v109.json','utf8')) as {positive:{name:string;side:S;frames:F[]}[];negative:{name:string;frames:(F|null)[]}[]};
const clone=<T>(x:T):T=>structuredClone(x);
const mirror=(frames:F[])=>frames.map(f=>{
 const g=clone(f);
 for(const s of ['left','right'] as const){const o=opposite(s);g.legs[s]={...f.legs[o],lateral:-f.legs[o].lateral};g.feet[s]={x:1-f.feet[o].x,y:f.feet[o].y};g.supportVisible[s]=f.supportVisible[o];
 if(g.supportPoints&&f.supportPoints)g.supportPoints[s]={heel:{x:1-f.supportPoints[o].heel.x,y:f.supportPoints[o].heel.y},toe:{x:1-f.supportPoints[o].toe.x,y:f.supportPoints[o].toe.y}};}
 return g;
});
let positive=0,adverse=0,realControls=0;
for(const {name,side,frames} of rows.positive){
 assert(proof(frames,side),name);
 assert(!proof(frames,opposite(side)),name+' wrong physical side');
 for(let i=0;i<250;i++){
  const f=clone(frames),scale=.98+(i%9)*.005,dx=(i%7-3)*.002,dy=(i%11-5)*.002;
  for(const g of f){g.torso*=scale;const pts=[...Object.values(g.feet),...Object.values(g.supportPoints??{}).flatMap(v=>[v.heel,v.toe])];for(const p of pts){p.x=p.x*scale+dx;p.y=p.y*scale+dy;}}
  assert(proof(f,side),name+' measured transform '+i);positive++;
  const m=mirror(f);assert(proof(m,opposite(side)),name+' mirror '+i);positive++;
  for(const [s,g] of [[side,f],[opposite(side),m]] as [S,F[]][]){
   const o=opposite(s);
   const reject=(mut:(t:F[])=>void,label:string)=>{const t=clone(g);mut(t);assert(!proof(t,s),name+' '+label);adverse++;};
   reject(t=>t[0].compactGuard=false,'missing early guard');
   reject(t=>t[1].compactGuard=false,'arm support rather than guard');
   reject(t=>t[1].fromSource=false,'synthetic time');
   reject(t=>t[1].at=t[0].at,'duplicate source frame');
   reject(t=>t[2].wallAt=t[1].wallAt,'duplicate delivery');
   reject(t=>t[2].legs[s].trusted=false,'active foot occluded');
   reject(t=>t[2].supportVisible[o]=false,'support hidden');
   reject(t=>{t[2].supportPoints=undefined;},'heel/toe absent');
   reject(t=>t[3].feet[o].x+=t[3].torso,'moving support');
   reject(t=>t[3].supportPoints![o].heel.y-=t[3].torso,'support lifted');
   reject(t=>t[2].legs[s].screenAnkle=-.4,'single high sample');
   reject(t=>t[2].legs[s].projected=100,'not observed long');
   reject(t=>t[2].legs[s].lateral*=-1,'physical side change');
   reject(t=>t[3].feet[s].y=t[0].feet[s].y,'no genuine lift');
  }
 }
}
for(const row of rows.negative)for(let i=4;i<=row.frames.length;i++){
 const f=row.frames.slice(i-4,i);if(f.some(x=>!x))continue;
 for(const s of ['left','right'] as const){assert(!proof(f as F[],s),row.name+' ordinary measured window '+i);realControls++;}
}
console.log('LONG LEG CARDIO PASS',positive,'measured transforms/mirror',adverse,'adverse perturbations',realControls,'real ordinary windows (not independent actors)');
