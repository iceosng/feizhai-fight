// Comparative diagnostic of the MIT reference project, not shipped in the game.
// Run against a separately checked out b5295a4 snapshot using Node 24.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const source=resolve(process.argv[2]??'../keyboard-warrior-ref');
const imp=path=>import(pathToFileURL(resolve(source,path)).href);
const {loadFixtures,labelledSegments,fixtureReps}=await imp('scripts/eval-core.ts');
const {Classifier}=await imp('client/src/tracking/classifier.ts');
const {KnnModel,vector}=await imp('client/src/tracking/model.ts');
const clips=loadFixtures(resolve(source,'tests/fixtures'));
if(clips.length!==12)throw new Error('Expected the 12 original b5295a4 fixtures');
const cutOf=(rec,peaks)=>peaks.length?rec.frames[0].t+peaks[1]*1000+550:(rec.frames[0].t+rec.frames[rec.frames.length-1].t)/2;
const train=clips.flatMap(({file,rec})=>{
 const cut=cutOf(rec,fixtureReps(file));
 return labelledSegments(file,rec).filter(x=>x.seg.endT<=cut).map(x=>({hand:x.seg.hand,label:x.label,v:vector(x.seg)}));
});
const model=new KnnModel(train);
function score(learned){
 let tp=0,fp=0,fn=0,negativePass=0;
 const details=[];
 for(const {file,rec} of clips){
  const c=new Classifier(rec.calibration);c.stance=rec.stance??'orthodox';
  const peaks=fixtureReps(file),t0=rec.frames[0].t,cut=cutOf(rec,peaks);
  if(learned)c.model=s=>s.endT>cut?model.decide(s,c.stance):undefined;
  // Use when the event was emitted, not retrospective segment.peakT.
  const hits=rec.frames.flatMap(f=>c.update(f).punches.map(p=>({...p,at:f.t})).filter(p=>p.at>cut));
  const expected=peaks.slice(2);let n=0;const used=new Set();
  for(const p of expected){
   const i=hits.findIndex((x,j)=>!used.has(j)&&x.type===rec.expected?.[0]&&x.at-t0>=p*1000-350&&x.at-t0<=p*1000+250);
   if(i>=0){used.add(i);n++;}
  }
  tp+=n;fp+=hits.length-n;fn+=expected.length-n;
  if(!expected.length&&!hits.length)negativePass++;
  details.push({file,tp:n,fp:hits.length-n,fn:expected.length-n});
 }
 return {tp,fp,fn,precision:tp/(tp+fp),recall:tp/(tp+fn),f1:2*tp/(2*tp+fp+fn),negativePass,details};
}
console.log(JSON.stringify({source:'teddycitrus/shadow-box b5295a4 (MIT)',train:train.length,baseline:score(false),learned:score(true),note:'Same-person chronological holdout of raw webcam landmarks; no video reinference and not an independent release test.'},null,2));
