import assert from 'node:assert/strict';
import fixture from './fixtures/measured-provenance-jitter-v122.json';
import {nearCadenceProvenanceContinuation as proof} from '../src/games/fat-fighter/ArmMotionEvidence';
type F=Parameters<typeof proof>[1];type S='left'|'right';
const p=fixture.previous as unknown as F,q=fixture.current as unknown as F,side=fixture.side as S;assert(proof(p,q,side));
const opposite=(s:S):S=>s==='left'?'right':'left';
const mirror=(f:F)=>{const g=structuredClone(f);g.arms={};for(const s of ['left','right'] as const){const a=f.arms[s];if(!a)continue;const z=structuredClone(a);z.rawWrist!.x=1-z.rawWrist!.x;z.rawShoulder!.x=1-z.rawShoulder!.x;z.metric.x*=-1;z.image.x*=-1;z.elbowImage.x*=-1;g.arms[opposite(s)]=z;}return g;};
let matched=0,adverse=0;
for(let i=0;i<200;i++){
 const a=structuredClone(p),b=structuredClone(q),k=.99+(i%5)*.005,dx=(i%7-3)*.003,dy=(i%9-4)*.002;
 for(const x of [a,b])for(const t of Object.values(x.arms))if(t){t.screenSpan*=k;for(const v of [t.rawShoulder!,t.rawWrist!]){v.x=v.x*k+dx;v.y=v.y*k+dy;}}
 for(const [u,v,s]of [[a,b,side],[mirror(a),mirror(b),opposite(side)]]as [F,F,S][]){
  assert(proof(u,v,s));matched++;const deny=(fn:(x:F,y:F)=>void)=>{let x=structuredClone(u),y=structuredClone(v);fn(x,y);assert(!proof(x,y,s));adverse++;};
  deny((x,y)=>x.sourceInvalid=true);deny((x,y)=>y.sourceInvalid=true);deny((x,y)=>y.sourceAt=x.sourceAt);deny((x,y)=>y.sourceAt=x.sourceAt!+120);deny((x,y)=>y.at+=65);
  deny((x,y)=>delete x.arms[s]);deny((x,y)=>delete y.arms[opposite(s)]);deny((x,y)=>y.arms[s]!.segments!.confidence=.5);deny((x,y)=>y.arms[opposite(s)]!.rawShoulder!.x+=.15);
  deny((x,y)=>y.arms[s]!.rawWrist!.y+=.10);deny((x,y)=>y.arms[s]!.rearmQuality=true);deny((x,y)=>y.at=NaN);
 }
}
console.log('NEAR CADENCE PROVENANCE V122',matched,'matched/mirrored',adverse,'adverse checks; marker only, not independent accuracy');
