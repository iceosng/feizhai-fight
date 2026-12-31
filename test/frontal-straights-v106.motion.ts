import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedDistantProjectedGuardStraight,observedDistantDepthFinishStraight} from '../src/games/fat-fighter/ArmMotionEvidence';
type F=Parameters<typeof observedDistantProjectedGuardStraight>[0][number];
const rows=JSON.parse(readFileSync('test/fixtures/measured-frontal-straights-v106.json','utf8')) as {name:string;side:'left'|'right';frames:F[]}[];
let good=0,bad=0;
for(const {name,side,frames}of rows){
 const proof=name==='756778'?observedDistantProjectedGuardStraight:observedDistantDepthFinishStraight;
 if(name!=='756778'&&name!=='756805'){assert(!observedDistantProjectedGuardStraight(frames,side));assert(!observedDistantDepthFinishStraight(frames,side));continue;}
 const other=side==='left'?'right':'left';
 assert(proof(frames,side),name);
 assert(!proof(frames,other));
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
   (f:F[])=>{f[f.length-1].arms[side]!.elbow=85;},
   (f:F[])=>{f[f.length-1].arms[other]!.image.y=.35;},
   (f:F[])=>{f[f.length-1].arms[side]!.rawWrist!.x+=.10;},
   (f:F[])=>{f[f.length-1].arms[other]!.rawWrist!.y-=.08;},
   (f:F[])=>{f[f.length-1].arms[side]!.segments!.confidence=.6;},
   (f:F[])=>{f[f.length-1].arms[side]!.rawWrist!.y=f[0].arms[side]!.rawWrist!.y;},
  ]){const z=structuredClone(t);change(z);assert(!proof(z,side),name+' adverse');bad++;}
 }
}
console.log('FRONTAL STRAIGHTS V106 PASS',good,'actual matched transforms',bad,'adverse controls; not independent accuracy');
