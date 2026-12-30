import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedOpeningStepJumpVeto} from '../src/games/fat-fighter/BodyLegs';
type J=Parameters<typeof observedOpeningStepJumpVeto>[0];
const fixture=JSON.parse(readFileSync('test/fixtures/opening-step-jump-measured.json','utf8')) as {scale:number,frames:J[]};
const [p,m,e,continuation]=fixture.frames;
assert(observedOpeningStepJumpVeto(e,[p,m],fixture.scale),'same-side measured shoe support at 2080');
assert(observedOpeningStepJumpVeto(continuation,[p,m,e],fixture.scale),'same observed shoe support at 2120');
let seed=77101;const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
let ok=0,no=0;
for(let i=0;i<1000;i++){
 const scale=.90+rnd()*.2,dx=(rnd()-.5)*.06,dy=(rnd()-.5)*.06,flip=i%2===0;
 const f=fixture.frames.map(x=>({...structuredClone(x),hip:x.hip*scale+dy,feet:x.feet.map(y=>y*scale+dy) as J['feet'],
 contacts:x.contacts!.map(c=>Object.fromEntries(['toe','heel'].map(k=>{const a=c[k as keyof typeof c];return [k,{x:(flip?1-a.x:a.x)*scale+dx+(rnd()-.5)*.00015,y:a.y*scale+dy+(rnd()-.5)*.00015}]}))) as J['contacts']}));
 const s=fixture.scale*scale;assert(observedOpeningStepJumpVeto(f[2],f.slice(0,2),s));assert(observedOpeningStepJumpVeto(f[3],f.slice(0,3),s));ok+=2;
 const variants:Array<(z:J[])=>void>=[
  z=>{delete z[1].contacts;},z=>{delete z[2].contacts;},z=>{delete z[0].sourceAt;},
  z=>{z[1].sourceInvalid=true;},z=>{z[1].sourceAt=z[0].sourceAt;},z=>{z[2].at+=130;},
  z=>{z[2].contacts!.forEach(c=>{c.toe.y-=.1*s;c.heel.y-=.1*s;});},
  z=>{z[2].feet[1]-=.2*s;},
  z=>{z[2].spread=z[0].spread;},z=>{z[2].knees=[90,90];},
  z=>{z[2].hip=z[0].hip;},
  z=>{z[2].contacts![0].toe.x=z[0].contacts![0].toe.x;},
 ];
 for(const mutate of variants){const z=structuredClone(f);mutate(z);assert(!observedOpeningStepJumpVeto(z[2],z.slice(0,2),s));no++;}
 const z=structuredClone(f);z[3].contacts![1].toe.y-=.20*s;z[3].feet[1]-=.20*s;
 assert(!observedOpeningStepJumpVeto(z[3],z.slice(0,3),s),'new lift terminates proof');no++;
}
console.log('OPENING STEP JUMP VETO PASS 1 actual four-frame source; '+ok+' perturbations and '+no+' counterexamples (not independent video accuracy)');
