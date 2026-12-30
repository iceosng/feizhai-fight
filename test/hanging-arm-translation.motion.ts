import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedHangingArmTranslation,type TranslationFrame} from '../src/games/fat-fighter/LowArmTranslationEvidence';
const fixtures=JSON.parse(readFileSync('test/fixtures/hanging-arm-translation-measured.json','utf8')) as {side:'left';frames:TranslationFrame[]}[];
let seed=77053;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
let good=0,bad=0;
for(const item of fixtures){
 assert(observedHangingArmTranslation(item.frames,item.side),'actual measured low-arm transport');
 for(let i=0;i<800;i++){
  const scale=.9+rand()*.2,dx=(rand()-.5)*.05,dy=(rand()-.5)*.05,flip=i%2?-1:1;
  const f=item.frames.map(x=>({...x,torso:x.torso*scale,sx:x.sx*scale*flip+dx,hx:x.hx*scale*flip+dx,sy:x.sy*scale+dy,hy:x.hy*scale+dy,arms:{left:{...x.arms.left!,x:x.arms.left!.x*flip}}}));
  assert(observedHangingArmTranslation(f,'left'));good++;
  // Isolated wrong arm cannot inherit proof.
  assert(!observedHangingArmTranslation(f,'right'));bad++;
  const counter:Array<(a:TranslationFrame[])=>void>=[
   a=>{delete a[2].arms.left;},a=>{a[2].sourceAt=a[1].sourceAt;},a=>{a[4].at+=200;},
   a=>{a[4].arms.left!.projected=95;},a=>{a[4].arms.left!.worldAngle=100;},
   a=>{a[4].arms.left!.y=.42;},a=>{a[4].arms.left!.worldDepth=-.75;},
   a=>{a[4].arms.left!.x+=.35;},a=>{a.forEach(x=>{x.sx=a[0].sx;x.hx=a[0].hx;});},
   a=>{a[4].hx=a[0].hx;},a=>{a[4].torso*=1.3;},
   a=>{a[4].arms.left!.worldY=.35;},
  ];
  for(const mutate of counter){const z=structuredClone(f);mutate(z);assert(!observedHangingArmTranslation(z,'left'));bad++;}
 }
}
console.log('HANGING ARM TRANSLATION PASS: 2 measured windows; '+good+' perturbations and '+bad+' counterexamples, not real-video accuracy.');
