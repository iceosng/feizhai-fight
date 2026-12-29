import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {ProjectedArmTracker,type ProjectedCandidate} from '../../src/games/fat-fighter/ProjectedArmTracker';
import {ProjectedPersonalModel} from '../../src/games/fat-fighter/ProjectedPersonalModel';
import type {MotionLabel} from '../../src/games/fat-fighter/PersonalMotionModel';
import type {PoseSample} from '../../src/core/runtime/HumanRuntime';
type Label={name:string;start_ms:number;end_ms:number};
type Case={trace:string;profile:string;events:Label[]};
const folder=process.argv[2]??'video-replay-results';
const manifest=JSON.parse(readFileSync('scripts/real-video/keyboard-warrior-fixture-manifest.json','utf8'));
const maskIndex=process.argv.includes('--no-index');
const skipAlternate=process.argv.includes('--skip-alternate');
const model=new ProjectedPersonalModel();
const clips=(manifest.cases as Case[]).filter(c=>c.profile==='upper').map(c=>{
 const data=JSON.parse(readFileSync(join(folder,c.trace),'utf8'));
 const tracker=new ProjectedArmTracker();
 const cut=c.events.length?c.events[1].end_ms+300:data.frames[data.frames.length-1].t/2;
 const candidates:ProjectedCandidate[]=data.frames.flatMap((r:any,i:number)=>{
   if(skipAlternate&&i%2)return [];
   const sample:PoseSample|null=r.joints?{source:'recorded',frame:i,timestamp:r.t,joints:r.joints,handIndex:maskIndex?undefined:r.handIndex,worldJoints:r.world,imageAspect:data.width/data.height}:null;
   return tracker.update(sample,r.t);
 });
 return {c,cut,candidates};
});
let positive=0,negative=0,missed=0;
function labelMatches(c:ProjectedCandidate,e:Label){
 return c.side===e.name.split('_')[1]&&c.at>=e.start_ms&&c.at<=e.end_ms;
}
for(const clip of clips){
 const train=clip.candidates.filter(c=>c.at<=clip.cut), used=new Set<ProjectedCandidate>();
 for(const e of clip.c.events.slice(0,2)){
   const center=(e.start_ms+e.end_ms)/2;
   const best=train.filter(c=>!used.has(c)&&labelMatches(c,e)).sort((a,b)=>Math.abs(a.peakAt-center)-Math.abs(b.peakAt-center))[0];
   if(best){used.add(best);model.add(best.side,e.name.split('_')[0] as MotionLabel,best.features,best.sizeObserved);positive++;}
   else missed++;
 }
 for(const c of train)if(!used.has(c)){model.add(c.side,'none',c.features,c.sizeObserved);negative++;}
}
const metrics=(tp:number,fp:number,fn:number)=>({tp,fp,fn,precision:tp/(tp+fp)||0,recall:tp/(tp+fn)||0,f1:2*tp/(2*tp+fp+fn)||0});
let tp=0,fp=0,fn=0,coverage=0,negativePass=0;
const details=[];
for(const clip of clips){
 const expected=clip.c.events.slice(2),test=clip.candidates.filter(c=>c.at>clip.cut);
 const hits=test.flatMap(c=>{const label=model.predict(c);return label&&label!=='none'?[{name:label+'_'+c.side,t:c.at}]:[];});
 const used=new Set<number>();let match=0;
 for(const e of expected){
   if(test.some(c=>labelMatches(c,e)))coverage++;
   const i=hits.findIndex((h,i)=>!used.has(i)&&h.name===e.name&&h.t>=e.start_ms&&h.t<=e.end_ms);
   if(i>=0){used.add(i);match++;}
 }
 tp+=match;fp+=hits.length-match;fn+=expected.length-match;
 if(!expected.length&&!hits.length)negativePass++;
 details.push({trace:clip.c.trace,...metrics(match,hits.length-match,expected.length-match),candidates:test.map(c=>({side:c.side,at:c.at,peakAt:c.peakAt,pred:model.predict(c)}))});
}
console.log(JSON.stringify({variant:{maskIndex,skipAlternate},training:{positive,negative,missed},heldOut:{...metrics(tp,fp,fn),coverage,reps:23,negativePass},details,note:'Same-person chronological holdout, actual emission times; not independent benchmark. Experiment only.'},null,2));
