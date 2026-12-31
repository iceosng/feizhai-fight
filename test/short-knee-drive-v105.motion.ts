import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {shortKneeDriveProof} from '../src/games/fat-fighter/BodyLegs';
type F=Parameters<typeof shortKneeDriveProof>[0][number];
const data=JSON.parse(readFileSync('test/fixtures/measured-short-knees-v105.json','utf8')) as {id:string;frames:F[]}[];
const proof=(f:F[],side:'left'|'right'='right')=>f.some((_,i)=>shortKneeDriveProof(f.slice(i),side));
let good=0,bad=0;
for(const {id,frames} of data){
  if(id.startsWith("756770")){assert(!proof(frames,"left"),id+" front kick is not a short knee");continue;}
  assert(proof(frames),id+' positive');
  assert(!proof(frames,'left'),id+' wrong side');
  for(let n=0;n<300;n++){
    const scale=.98+(n%9)*.005,dx=(n%7-3)*.001,dy=(n%11-5)*.001;
    const fs=structuredClone(frames);
    for(const f of fs){
      f.torso*=scale;
      for(const side of ['left','right'] as const)for(const p of [f.feet[side],f.supportPoints![side].heel,f.supportPoints![side].toe]){
        p.x=p.x*scale+dx;p.y=p.y*scale+dy;
      }
    }
    assert(proof(fs),id+' resized/translated');good++;
    for(const mutate of [
      (f:F[])=>{for(const r of f)r.fromSource=false;},
      (f:F[])=>{f[f.length-2].at=f[f.length-3].at;},
      (f:F[])=>{f[f.length-1].supportVisible.left=false;},
      (f:F[])=>{f[f.length-1].supportPoints!.left.toe.y+=.04;},
      (f:F[])=>{f[f.length-1].feet.left.y-=.04;},
      (f:F[])=>{f[f.length-1].legs.right.bend=150;},
      (f:F[])=>{for(const r of f)r.legs.right.screenKnee=.01;},
      (f:F[])=>{f[f.length-1].legs.left.bend=115;},
      (f:F[])=>{f[f.length-1].legs.right.projected=NaN;},
      (f:F[])=>{f[f.length-1].feet.right.y=NaN;},
      (f:F[])=>{f[f.length-1].wallAt=f[f.length-2].wallAt!+180;},
      (f:F[])=>{for(const r of f)r.feet.right.y=f[0].feet.right.y;},
      (f:F[])=>{f[f.length-1].legs.right.lateral=1.2;},
    ]){const z=structuredClone(fs);mutate(z);assert(!proof(z),id+' rejected adverse geometry');bad++;}
  }
}
console.log('SHORT KNEE DRIVE V105 PASS',good,'measured variants',bad,'adverse controls (not independent accuracy)');
