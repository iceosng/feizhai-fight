import assert from 'node:assert/strict';
import {observedCloseObliquePadOpening as opening, observedCloseObliquePadReturn as returning} from '../src/games/fat-fighter/ArmMotionEvidence';
import openings from './fixtures/measured-grey-oblique-pad-v143.json';
import returns from './fixtures/measured-grey-oblique-return-v143.json';
type S='left'|'right'; type F=Parameters<typeof opening>[0][number];type A=Parameters<typeof returning>[0];
const other=(s:S):S=>s==='left'?'right':'left';
function flipArm(v:A){const a=structuredClone(v);a.metric.x=-a.metric.x;a.image.x=-a.image.x;a.elbowImage.x=-a.elbowImage.x;a.rawWrist!.x=4/3-a.rawWrist!.x;a.rawShoulder!.x=4/3-a.rawShoulder!.x;if(a.hipImage)a.hipImage.x=-a.hipImage.x;return a;}
function flip(f:F[]){return f.map(q=>{const z=structuredClone(q);z.arms={};for(const side of ['left','right']as const)if(q.arms[side])z.arms[other(side)]=flipArm(q.arms[side]!);return z;});}
function jitter(a:A,k:number,x:number,y:number){a.screenSpan*=k;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*k+x;p.y=p.y*k+y;}return a;}
let tests=0,adverse=0;
for(const [kind,rows] of [['opening',openings],['return',returns]]as const)for(const row of rows){
 const fs=row.frames as unknown as F[],side=row.side as S;
 const hit=('hit'in row?row.hit:null) as A|null;
 for(let ix=0;ix<100;ix++){
  const k=.9997+(ix%7)*.0001,dx=(ix%7-3)*.00003,dy=(ix%9-4)*.00003;
  const v=structuredClone(fs),h=hit?jitter(structuredClone(hit),k,dx,dy):null;
  for(const f of v)for(const s of ['left','right']as const)jitter(f.arms[s]!,k,dx,dy);
  for(const [frames,s,a] of [[v,side,h],[flip(v),other(side),h?flipArm(h):null]]as [F[],S,A|null][]){
   const check=(f:F[],arm:A|null=a)=>kind==='opening'?!!opening(f,s):!!returning(arm!,f,s);
   assert(check(frames),kind+' '+row.file);tests++;
   const no=(mut:(f:F[])=>void)=>{const q=structuredClone(frames);mut(q);assert(!check(q),kind+' adverse '+row.file);adverse++;};
   no(f=>f[0].sourceInvalid=true);no(f=>f[1].sourceAt=f[0].sourceAt);no(f=>f[f.length-1].at+=200);
   no(f=>delete f[0].arms[s]);no(f=>delete f[1].arms[other(s)]);no(f=>f[0].arms[s]!.segments!.confidence=.1);no(f=>f[1].arms[other(s)]!.segments!.confidence=.30);
   no(f=>f[0].arms[s]!.screenSpan*=1.6);no(f=>f[1].arms[s]!.image.y=-.7);no(f=>f[1].arms[other(s)]!.projectedElbow=150);
   no(f=>f[0].arms[s]!.reach=1.6);no(f=>f[f.length-1].arms[s]!.rawShoulder!.x+=.25);
   if(kind==='opening'){
    no(f=>f[f.length-1].arms[s]!.reach=.9);no(f=>f[f.length-1].arms[s]!.metric.z=-.2);
    no(f=>f[f.length-1].arms[s]!.rawWrist!.x=f[0].arms[s]!.rawWrist!.x);
    no(f=>f[f.length-1].arms[other(s)]!.rawWrist!.x+=.25);
   }else{
    no(f=>f[f.length-1].arms[s]!.reach=1.35);no(f=>f[f.length-1].arms[s]!.projectedElbow=147);
    assert(!check(frames,{...a!,reach:.95}));adverse++;
    assert(!check(frames,{...a!,projectedElbow:90}));adverse++;
   }
  }
 }
}
console.log('V143 oblique pad measured opening and accepted-hit return:',tests,'matching,',adverse,'adverse; same actor, not independent accuracy');
