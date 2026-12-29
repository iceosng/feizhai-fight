import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {BodyPosePipeline} from '../../src/games/fat-fighter/BodyPosePipeline';
import type {PoseSample} from '../../src/core/runtime/HumanRuntime';
import {PersonalMotionModel,type MotionCandidate,type MotionLabel,type MotionTeacher} from '../../src/games/fat-fighter/PersonalMotionModel';

type Event={name:string;start_ms:number;end_ms:number};
type Case={trace:string;profile:string;events:Event[]};
const manifest=JSON.parse(readFileSync('scripts/real-video/keyboard-warrior-fixture-manifest.json','utf8'));
const cases:Case[]=manifest.cases.filter((c:Case)=>c.profile==='upper');
const folder=process.argv[2]??'fixture-replay-results';
const model=new PersonalMotionModel();
const shots=2;
const clips=cases.map(c=>({c,data:JSON.parse(readFileSync(join(folder,c.trace),'utf8')),cut:c.events.length?c.events[shots-1].end_ms+300:0}));
function run(clip:typeof clips[number],teacher?:MotionTeacher){
  const p=new BodyPosePipeline('upper',teacher);
  return clip.data.frames.flatMap((r:any,i:number)=>{
    const t=r.t+1000;
    const sample:PoseSample|null=r.joints?{source:'mediapipe',frame:i,timestamp:t,joints:r.joints,worldJoints:r.world,handIndex:r.handIndex,metricExpected:true,imageAspect:clip.data.width/clip.data.height}:null;
    return p.step(sample,t).events.filter(e=>e.type==='attack').map(e=>({t:r.t,name:e.name}));
  }) as {t:number;name:string}[];
}
// Training uses exactly the first two labelled reps per action clip. Negative
// samples come only from the first half of four no-attack defense clips.
// The remaining portions are never used to choose examples or tune thresholds.
let examples=0,missing=0,negative=0;
for(const clip of clips){
  const candidates:MotionCandidate[]=[];
  run(clip,c=>{candidates.push(c);return undefined;});
  const own=candidates.filter(c=>c.at-1000<=(clip.c.events.length?clip.cut:clip.data.frames[clip.data.frames.length-1].t/2));
  if(!clip.c.events.length){
    for(const c of own)if(model.addConfirmed(c.side,'none',c.features))negative++;
    continue;
  }
  const trainingEvents=clip.c.events.slice(0,shots);
  for(const event of trainingEvents){
    const [kind,side]=event.name.split('_') as [MotionLabel,'left'|'right'];
    const center=(event.start_ms+event.end_ms)/2;
    const matches=own.filter(c=>c.side===side&&c.at-1000>=event.start_ms&&c.at-1000<=event.end_ms)
      .sort((a,b)=>Math.abs(a.peakAt-1000-center)-Math.abs(b.peakAt-1000-center));
    if(matches.length&&model.addConfirmed(side,kind,matches[0].features))examples++;else missing++;
  }
  // Unlabelled excursions during the manually annotated training prefix
  // are negative examples, not pseudo-labels from the rule recognizer.
  // Exclude *both* sides during a labelled window to avoid teaching a
  // second near-peak sample of the same genuine movement as a negative.
  for(const c of own)if(!trainingEvents.some(e=>c.at-1000>=e.start_ms&&c.at-1000<=e.end_ms)){
    if(model.addConfirmed(c.side,'none',c.features))negative++;
  }
}
const metrics=(tp:number,fp:number,fn:number)=>({tp,fp,fn,precision:tp/(tp+fp)||0,recall:tp/(tp+fn)||0,f1:2*tp/(2*tp+fp+fn)||0});
function score(learned:boolean){
  let tp=0,fp=0,fn=0,n=0,negativePass=0,negativeClips=0,overrides=0;
  const details=[];
  for(const clip of clips){
    const cut=clip.c.events.length?clip.cut:clip.data.frames[clip.data.frames.length-1].t/2;
    // No model use in calibration prefix, including state and rearm.
    const result=run(clip,learned?(c)=>{if(c.at-1000<=cut)return;const pred=model.predict(c);if(pred!==undefined)overrides++;return pred;}:undefined).filter(e=>e.t>cut);
    const expected=clip.c.events.slice(shots);
    let matched=0;const used=new Set<number>();
    for(const e of expected){const idx=result.findIndex((a,i)=>!used.has(i)&&a.name===e.name&&a.t>=e.start_ms&&a.t<=e.end_ms);
      if(idx>=0){matched++;used.add(idx);}}
    tp+=matched;fp+=result.length-matched;fn+=expected.length-matched;n+=expected.length;
    if(!expected.length){negativeClips++;if(!result.length)negativePass++;}
    details.push({trace:clip.c.trace,...metrics(matched,result.length-matched,expected.length-matched)});
  }
  return {...metrics(tp,fp,fn),testReps:n,negativePass,negativeClips,overrides,details};
}
console.log(JSON.stringify({shots,examples,missing,negative,baseline:score(false),learned:score(true),note:'Same player chronological holdout; not independent validation. No learned profile shipped or enabled in game.'},null,2));
