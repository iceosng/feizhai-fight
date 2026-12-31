import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedDistantHangingOverheadRise} from '../src/games/fat-fighter/ArmMotionEvidence';
type F=Parameters<typeof observedDistantHangingOverheadRise>[0][number];
const data=JSON.parse(readFileSync('test/fixtures/measured-hanging-overhead-v106.json','utf8')) as {name:string;side:'left'|'right';frames:F[]}[];
const proof=(frames:F[],side:'left'|'right')=>[4,5,6,7,8].some(n=>observedDistantHangingOverheadRise(frames.slice(-n),side));
let good=0,bad=0;
for(const {name,side,frames} of data){
 const other=side==='left'?'right':'left';
 assert(proof(frames,side),name);
 assert(!proof(frames,other),name+' opposite');
 for(let i=0;i<250;i++){
  const k=.985+(i%7)*.005,dx=(i%9-4)*.001,dy=(i%11-5)*.001;
  const t=structuredClone(frames);
  for(const f of t)for(const a of Object.values(f.arms)){
   a.screenSpan*=k;
   for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*k+dx;p.y=p.y*k+dy;}
  }
  assert(proof(t,side),name+' matched transform');good++;
  for(const change of [
   (f:F[])=>{for(const a of f)a.sourceAt=undefined;},
   (f:F[])=>{f[f.length-1].sourceAt=f[f.length-2].sourceAt;},
   (f:F[])=>{f[f.length-1].sourceInvalid=true;},
   (f:F[])=>{f[f.length-1].arms[side]!.rawWrist!.y=NaN;},
   (f:F[])=>{f[f.length-1].arms[other]=undefined;},
   (f:F[])=>{f[f.length-1].arms[side]!.projectedElbow=150;},
   (f:F[])=>{f[f.length-1].arms[other]!.image.y=.35;},
   (f:F[])=>{f[f.length-1].arms[side]!.rawWrist!.x+=.08;},
   (f:F[])=>{f[f.length-1].arms[other]!.rawWrist!.y-=.08;},
   (f:F[])=>{for(const a of f)a.arms[side]!.rearmQuality=true;},
   (f:F[])=>{f[f.length-1].arms[side]!.rawWrist!.y=f[0].arms[side]!.rawWrist!.y;},
  ]){const z=structuredClone(t);change(z);assert(!proof(z,side),name+' adverse');bad++;}
 }
}
console.log('HANGING OVERHEAD V106 PASS',good,'actual matched transforms',bad,'adverse controls; not independent accuracy');
