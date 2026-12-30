// Standalone geometry proof on exact delivered observations, NOT a new
// detector run or the full capture/game ready-state pipeline.
import {readFileSync,writeFileSync} from 'node:fs';
import {LowArmRhythmEvidence} from '../../src/games/fat-fighter/LowArmRhythmEvidence';
import type {PoseSample} from '../../src/core/runtime/HumanRuntime';
const inputs=JSON.parse(process.env.LOW_RHYTHM_INPUTS!) as string[];
const rows=[];
for(const file of inputs){
 const d=JSON.parse(readFileSync(file,'utf8'));
 for(const r of d.results){
  if(r.error||r.interruptions?.length||!r.records?.length||r.profile!=='full')continue;
  const detector=new LowArmRhythmEvidence();const proven:number[]=[];const attacks:{pts:number;name:string;proof:boolean}[]=[];
  for(const [i,f] of r.records.entries()){
   let proof=false;if(f.joints){
    const sample:PoseSample={source:'mediapipe',timestamp:f.wall,frame:i,joints:f.joints,worldJoints:f.world??undefined,observationTime:f.observationTime??undefined,observationTimeInvalid:f.observationTimeInvalid,imageAspect:r.width/r.height};
    proof=detector.update(sample,1000+f.wall-r.records[0].wall);if(proof)proven.push(f.pts);
   }else detector.reset();
   for(const e of f.events)if(e.type==='attack')attacks.push({pts:f.pts,name:e.name,proof});
  }
  rows.push({report:file.split('/').pop(),file:r.file,rep:r.rep,profile:r.profile,frames:r.records.length,proofFrames:proven.length,proofSourcePts:proven,attacks});
 }
}
writeFileSync(process.env.LOW_RHYTHM_OUTPUT!,JSON.stringify({note:'Standalone low-arm rhythm geometry proof on actual recorded frames, not integrated readiness or camera accuracy; excludes interrupted direct runs.',rows},null,2));
