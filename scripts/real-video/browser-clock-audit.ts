// Re-run exactly the delivered browser observations with two clocks.
// No extra frames, no model re-inference, not a release accuracy test.
// If wall replay differs from original browser events, flag and exclude
// that run rather than crediting a hypothetical timestamp improvement.
import {readFileSync,writeFileSync} from 'node:fs';
import {BodyPosePipeline} from '../../src/games/fat-fighter/BodyPosePipeline';
import type {PoseSample} from '../../src/core/runtime/HumanRuntime';
type Event={name:string;type:string;side:string|null};
const source=JSON.parse(readFileSync(process.env.POSE_CLOCK_INPUT!,'utf8'));
const result=[];
for(const row of source.results){
 if(row.error||row.interruptions?.length||!row.records?.length)continue;
 const original=row.records.flatMap((r:any)=>r.events.map((e:Event)=>[r.pts,e.name,e.type,e.side??null]));
 const replay=(clock:'wall'|'pts')=>{
  const pipeline=new BodyPosePipeline(row.profile);
  let last=-Infinity,ready=0;
  const events=[];
  for(const [i,r] of row.records.entries()){
   const now=1000+r[clock]-row.records[0][clock];
   if(!Number.isFinite(now)||now<=last)throw Error('Nonmonotonic observation clock '+clock);
   last=now;
   const sample:PoseSample|null=r.joints?{source:'mediapipe',timestamp:now,frame:i,joints:r.joints,worldJoints:r.world??undefined,handIndex:r.handIndex??undefined,metricExpected:true,imageAspect:row.width/row.height}:null;
   const output=pipeline.step(sample,now);
   ready+=Number(output.ready);
   for(const e of output.events)events.push([r.pts,e.name,e.type,e.payload.side??null]);
  }
  return {events,ready};
 };
 const wall=replay('wall'),pts=replay('pts');
 const exact=JSON.stringify(original)===JSON.stringify(wall.events)&&wall.ready===row.ready;
 result.push({file:row.file,rep:row.rep,profile:row.profile,quality:row.actualQuality,delegate:row.actualDelegate,frames:row.records.length,
    original:{events:original,ready:row.ready},wall,pts,wallVerified:exact,
    changed:exact&&JSON.stringify(wall.events)!==JSON.stringify(pts.events)});
}
writeFileSync(process.env.POSE_CLOCK_OUTPUT!,JSON.stringify({note:'Same actual presented landmark histories; only time basis changed. Not a production change, no synthetic frames, no formal accuracy.',runs:result},null,2));
console.log('CLOCK AUDIT',result.length,'runs, verified',result.filter(x=>x.wallVerified).length,'changed',result.filter(x=>x.changed).length);
