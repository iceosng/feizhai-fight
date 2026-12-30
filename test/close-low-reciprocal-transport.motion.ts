import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedCloseLowReciprocalTransport} from '../src/games/fat-fighter/ArmMotionEvidence';
type F=Parameters<typeof observedCloseLowReciprocalTransport>[0][number];
type S='left'|'right';
const rows=JSON.parse(readFileSync('test/fixtures/close-low-reciprocal-transport-measured.json','utf8')) as {side:S;frames:F[]}[];
let seed=78054;const rn=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
let yes=0,no=0;
for(const item of rows){
 assert(observedCloseLowReciprocalTransport(item.frames,item.side),item.side+' actual observation');
 for(let i=0;i<700;i++){
  const f=structuredClone(item.frames),flip=i%2?-1:1,dx=(rn()-.5)*.04,dy=(rn()-.5)*.04;
  for(const x of f)for(const s of ['left','right'] as const){
   const a=x.arms[s]!;
   a.image.x*=flip;a.metric.x*=flip;
   a.rawShoulder!.x=a.rawShoulder!.x*flip+dx;a.rawShoulder!.y+=dy;
   a.rawWrist!.x=a.rawWrist!.x*flip+dx;a.rawWrist!.y+=dy;
  }
  assert(observedCloseLowReciprocalTransport(f,item.side));yes++;
  const other=item.side==='left'?'right':'left';
  assert(!observedCloseLowReciprocalTransport(f,other),'wrong arm cannot inherit evidence');no++;
  const counter:Array<(z:F[])=>void>=[
   z=>{delete z[2].arms[other];},
   z=>{delete z[2].sourceAt;},
   z=>{z[2].sourceInvalid=true;},
   z=>{z[2].sourceAt=z[1].sourceAt;},
   z=>{z[3].at+=120;},
   z=>{z.at(-1)!.arms[item.side]!.metric.z-=.45;},
   z=>{z.at(-1)!.arms[other]!.image.y=-.3;},
   z=>{z.at(-1)!.arms[other]!.metric.y=.1;},
   z=>{z.at(-1)!.arms[item.side]!.image.x+=.30*flip;},
   z=>{for(const x of z)x.arms[other]!.image.x=z[0].arms[other]!.image.x;},
   z=>{z.at(-1)!.arms[item.side]!.rawShoulder!.x+=.3;},
   z=>{z[1].arms[other]!.segments!.confidence=.30;},
  ];
  for(const m of counter){const z=structuredClone(f);m(z);assert(!observedCloseLowReciprocalTransport(z,item.side));no++;}
 }
}
console.log('CLOSE LOW RECIPROCAL TRANSPORT PASS: '+rows.length+' actual measured windows, '+yes+' perturbations and '+no+' counterexamples. Not independent camera accuracy.');
