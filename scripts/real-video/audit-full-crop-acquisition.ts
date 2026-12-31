// Offline countercheck on pre-gate actual browser deliveries. This tests
// only the full-crop acquisition gate, not a fresh model inference or game.
import {readFileSync} from 'node:fs';
import {FullCropAcquisition} from '../../src/adapters/pose/PoseInputCrop';
import type {PoseSample} from '../../src/core/runtime/HumanRuntime';

const inputs=process.argv.slice(2);
if(!inputs.length)throw new Error('Provide local pre-gate browser reports');
const results=[];
for(const file of inputs){
  const report=JSON.parse(readFileSync(file,'utf8'));
  for(const run of report.results){
    if(run.profile!=='full'||!run.inputCropRect||run.error||run.unmatchedDelivered||run.interruptions?.length)continue;
    const gate=new FullCropAcquisition();
    let passed=0,rejected=0,missing=0;
    const rejectedAttacks:unknown[]=[];
    for(const r of run.records){
      const sample=r.joints?{timestamp:r.wall,observationTime:r.observationTime??undefined,
        observationTimeInvalid:r.observationTimeInvalid,joints:r.joints} as PoseSample:null;
      const accept=gate.accept(sample,r.wall);
      if(accept)passed++;
      else if(sample)rejected++;
      else missing++;
      if(!accept)for(const e of r.events)if(e.type==='attack')rejectedAttacks.push({pts:r.pts,name:e.name});
    }
    results.push({report:file.split('/').at(-1),file:run.file,rep:run.rep,delivered:run.records.length,passed,rejected,missing,rejectedAttacks});
  }
}
console.log(JSON.stringify({note:'Same-delivery gate decision only: rejected pre-gate raw attack records are not recomputed game damage or independent accuracy.',results},null,2));
