import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedLowArmRhythm,observedSparseLowArmRhythm,type LowRhythmFrame,LowArmRhythmEvidence} from '../src/games/fat-fighter/LowArmRhythmEvidence';
const data=JSON.parse(readFileSync('test/fixtures/low-arm-rhythm-measured.json','utf8')) as {frames:LowRhythmFrame[]}[];
let seed=745782;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
let positive=0,negative=0;
for(const item of data){
 assert(observedLowArmRhythm(item.frames),'actual low rhythm must be proven');
 for(let i=0;i<200;i++){
  const scale=.86+rand()*.28,dx=(rand()-.5)*.08,dy=(rand()-.5)*.08,flip=rand()<.5?-1:1;
  const frame=item.frames.map(p=>({...p,torso:p.torso*scale,shoulderY:p.shoulderY*scale+dy,hipY:p.hipY*scale+dy,
    shoulderX:p.shoulderX*scale*flip+dx,hipX:p.hipX*scale*flip+dx,left:{...p.left,x:p.left.x*flip},right:{...p.right,x:p.right.x*flip}}));
  assert(observedLowArmRhythm(frame));positive++;
  const checks:LowRhythmFrame[][]=[
    frame.map((p,j)=>j===frame.length-1?{...p,right:{...p.right,y:.1}}:p), // raised actual glove
    frame.map((p,j)=>j===frame.length-1?{...p,left:{...p.left,x:1.1}}:p), // independent arm excursion
    frame.map(p=>({...p,left:{...p.left,y:.85},right:{...p.right,y:.85}})), // camera/body translation with arms held still
    frame.map(p=>({...p,hipY:1-p.hipY})), // contradictory hips
    frame.map((p,j)=>({...p,at:p.at+j*200,sourceAt:p.sourceAt+j*200})), // capture gaps
    frame.map(p=>({...p,left:{...p.left,confidence:.2}})), // missing corroborating arm
    frame.map((p,j)=>j===frame.length-1?{...p,sourceAt:NaN}:p),
    frame.slice(-5), // not enough consecutive actual history
  ];
  for(const bad of checks){assert(!observedLowArmRhythm(bad));negative++;}
 }
}
const detector=new LowArmRhythmEvidence();detector.reset();
console.log(`LOW ARM RHYTHM PASS ${data.length} actual source windows; ${positive} mirrored/translated/scaled perturbations and ${negative} no-proof counterexamples; not camera accuracy`);

const sparse=JSON.parse(readFileSync('test/fixtures/low-arm-rhythm-sparse-measured.json','utf8')) as {frames:LowRhythmFrame[]}[];
let sparsePositive=0,sparseNegative=0;
for(const item of sparse){
 assert(observedSparseLowArmRhythm(item.frames),'actual 10 FPS low rhythm must be proven');
 assert(!observedLowArmRhythm(item.frames),'long source window must not change normal cadence');
 assert(!observedSparseLowArmRhythm(item.frames.slice(-9)),'nine real frames are insufficient');
 for(let i=0;i<800;i++){
  const scale=.86+rand()*.28,dx=(rand()-.5)*.08,dy=(rand()-.5)*.08,flip=rand()<.5?-1:1;
  const f=item.frames.map(p=>({...p,torso:p.torso*scale,shoulderY:p.shoulderY*scale+dy,hipY:p.hipY*scale+dy,
    shoulderX:p.shoulderX*scale*flip+dx,hipX:p.hipX*scale*flip+dx,left:{...p.left,x:p.left.x*flip},right:{...p.right,x:p.right.x*flip}}));
  assert(observedSparseLowArmRhythm(f));sparsePositive++;
  const checks:LowRhythmFrame[][]=[
   f.map((p,j)=>j===f.length-1?{...p,right:{...p.right,y:.1}}:p),
   f.map((p,j)=>j===f.length-1?{...p,left:{...p.left,x:1.1}}:p),
   f.map(p=>({...p,left:{...p.left,y:.85},right:{...p.right,y:.85}})),
   f.map(p=>({...p,hipY:1-p.hipY})),
   f.filter((_,j)=>j!==5),
   f.map(p=>({...p,left:{...p.left,confidence:.2}})),
   f.map((p,j)=>j===f.length-1?{...p,sourceAt:NaN}:p),
   f.map((p,j)=>({...p,sourceAt:f[0].sourceAt+j*66.67,at:f[0].at+j*66.67})),
  ];
  for(const bad of checks){assert(!observedSparseLowArmRhythm(bad));sparseNegative++;}
 }
}
console.log(`SPARSE LOW ARM RHYTHM PASS ${sparse.length} actual observed source window; ${sparsePositive} perturbations and ${sparseNegative} no-proof counterexamples; not camera accuracy`);
