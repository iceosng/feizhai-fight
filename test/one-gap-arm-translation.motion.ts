import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedOneGapHangingArmTransport,type TranslationFrame} from '../src/games/fat-fighter/LowArmTranslationEvidence';
const measured=JSON.parse(readFileSync('test/fixtures/one-gap-arm-translation-measured.json','utf8')) as {frames:TranslationFrame[]};
assert(observedOneGapHangingArmTransport(measured.frames,'left'),'actual measured one-gap lower arm transport');
let seed=78055;const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
let yes=0,no=0;
for(let i=0;i<900;i++){
 const f=structuredClone(measured.frames),flip=i%2?-1:1,sc=.90+rnd()*.2,dx=(rnd()-.5)*.04,dy=(rnd()-.5)*.04;
 for(const x of f){x.torso*=sc;x.sx=x.sx*sc*flip+dx;x.hx=x.hx*sc*flip+dx;x.sy=x.sy*sc+dy;x.hy=x.hy*sc+dy;x.arms.left!.x*=flip}
 assert(observedOneGapHangingArmTransport(f,'left'));yes++;
 assert(!observedOneGapHangingArmTransport(f,'right'));no++;
 const counter:Array<(z:TranslationFrame[])=>void>=[
  z=>{delete z[2].arms.left;},z=>{z[4].sourceAt-=40;},z=>{z[4].sourceAt+=45;},
  z=>{z[4].at+=160;},z=>{z[4].arms.left!.worldAngle=100;},z=>{z[4].arms.left!.projected=120;},
  z=>{z[4].arms.left!.worldDepth=-.75;},z=>{z[4].arms.left!.worldReach=1.2;},
  z=>{z[4].arms.left!.y=.42;},z=>{z[4].arms.left!.x+=.25*flip;},
  z=>{z[3].arms.left!.x=z[0].arms.left!.x;},
  z=>{z[4].hx=z[0].hx;},z=>{z[4].sx=z[0].sx;},
 ];
 for(const mutate of counter){const z=structuredClone(f);mutate(z);assert(!observedOneGapHangingArmTransport(z,'left'));no++;}
}
console.log('ONE GAP ARM TRANSPORT PASS: one actual sparse source window, '+yes+' perturbations and '+no+' counterexamples (not camera accuracy).');
