// Re-run exactly the delivered browser observations with two clocks.
// No extra frames, no model re-inference, not a release accuracy test.
// If wall replay differs from original browser events, flag and exclude
// that run rather than crediting a hypothetical timestamp improvement.
import {readFileSync,writeFileSync} from 'node:fs';
import {ObservationTimeline} from '../../src/games/fat-fighter/ObservationTimeline';
import {BodyPosePipeline} from '../../src/games/fat-fighter/BodyPosePipeline';
import type {PoseSample} from '../../src/core/runtime/HumanRuntime';
type Event={name:string;type:string;side:string|null};
const source=JSON.parse(readFileSync(process.env.POSE_CLOCK_INPUT!,'utf8'));
const result=[];
for(const row of source.results){
 if(row.error||row.interruptions?.length||!row.records?.length)continue;
 const original=row.records.flatMap((r:any)=>r.events.map((e:Event)=>[r.pts,e.name,e.type,e.side??null]));
 const replay=(clock:'wall'|'pts'|'fastSide'|'recorded')=>{
  const pipeline=new BodyPosePipeline(row.profile);
  let last=-Infinity,ready=0;
  const timeline=new ObservationTimeline();
  const events=[];
  for(const [i,r] of row.records.entries()){
   const baseClock=clock==='pts'?'pts':'wall';
   const now=1000+r[baseClock]-row.records[0][baseClock];
   if(!Number.isFinite(now)||now<=last)throw Error('Nonmonotonic observation clock '+clock);
   last=now;
   const observed=clock==='fastSide'?timeline.observe(now,{mediaTime:r.pts/1000,presentedFrames:r.presented}):clock==='recorded'?{at:r.observationTime??undefined,invalid:r.observationTimeInvalid,discontinuity:false}:{};
   const sample:PoseSample|null=r.joints?{observationTime:observed.at,observationTimeInvalid:observed.invalid,source:'mediapipe',timestamp:now,frame:i,joints:r.joints,worldJoints:r.world??undefined,handIndex:r.handIndex??undefined,metricExpected:true,imageAspect:row.width/row.height}:null;
   const output=observed.discontinuity?pipeline.interrupt(now):pipeline.step(sample,now);
   ready+=Number(output.ready);
   for(const e of output.events)events.push([r.pts,e.name,e.type,e.payload.side??null]);
  }
  return {events,ready};
 };
 const wall=replay('wall'),pts=replay('pts'),fastSide=replay('fastSide');
 const recorded=row.records.some((r:any)=>Object.hasOwn(r,'observationTime')||r.observationTimeInvalid)?replay('recorded'):undefined;
 const exact=JSON.stringify(original)===JSON.stringify(wall.events)&&wall.ready===row.ready;
 result.push({file:row.file,rep:row.rep,profile:row.profile,quality:row.actualQuality,delegate:row.actualDelegate,frames:row.records.length,
    original:{events:original,ready:row.ready},wall,pts,fastSide,recorded,recordedVerified:recorded?JSON.stringify(original)===JSON.stringify(recorded.events)&&recorded.ready===row.ready:undefined,wallVerified:exact,
    changed:exact&&JSON.stringify(wall.events)!==JSON.stringify(pts.events)});
}
writeFileSync(process.env.POSE_CLOCK_OUTPUT!,JSON.stringify({note:'Controlled replay of identical actual presented landmarks: legacy wall, naive all-PTS, narrow validated fast-side observation clock, and recorded provenance when present. No extra frames, not formal accuracy.',runs:result},null,2));
console.log('CLOCK AUDIT',result.length,'runs, verified',result.filter(x=>x.wallVerified).length,'changed',result.filter(x=>x.changed).length);
