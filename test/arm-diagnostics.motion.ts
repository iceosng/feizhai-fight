import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ArmMotionEvidence } from '../src/games/fat-fighter/ArmMotionEvidence';
import { BodyPosePipeline } from '../src/games/fat-fighter/BodyPosePipeline';
import { upperArmDiagnosticHint,upperArmDiagnosticText } from '../src/games/fat-fighter/PoseArmDiagnostics';
import {frameSample,syntheticReplay} from '../src/games/fat-fighter/PoseReplays';
const f=JSON.parse(readFileSync('test/fixtures/measured-pinna-arm-diagnostics.json','utf8'));
assert.equal(f.records.length,35);
let measured=0,missing=0,highConfidenceMissing=0;
const evidence=new ArmMotionEvidence(true);
const pipeline=new BodyPosePipeline('upper');
for(const [i,r] of f.records.entries()){
 const now=1000+r.wall-f.records[0].wall;
 const sample={source:'mediapipe',timestamp:now,observationTime:r.pts,frame:i,joints:r.joints,worldJoints:r.world,handIndex:r.handIndex,metricExpected:true,imageAspect:f.width/f.height};
 evidence.update(sample,now);
 for(const side of ['left','right'] as const){
  const result=evidence.hasCurrentMeasuredArm(side,now);
  const previous=evidence.diagnosticSnapshot(now).arms[side];
  if(result)measured++;else{
   missing++;
   if(sample.joints[side+'_wrist'].confidence>=.8)highConfidenceMissing++;
  }
  if(result)assert(previous.observed);
  assert(!evidence.hasCurrentMeasuredArm(side,now+1),'old evidence must not be advertised as current');
 }
 const out=pipeline.step(sample,now);
 if(out.upperArms){
  const diag=pipeline.upperDiagnosticSnapshot(now)!;
  for(const side of ['left','right'] as const){
   assert.notEqual(out.upperArms[side].geometry,'legacy');
   if(out.upperArms[side].geometry==='measured')assert(diag.evidence.arms[side].observed);
  }
 }
}
assert(measured>0&&missing>0&&highConfidenceMissing>0);
evidence.reset();assert(!evidence.hasCurrentMeasuredArm('left',1000));
const legacy=new BodyPosePipeline('upper');
let out;for(const [i,r] of syntheticReplay('upper').frames.slice(0,12).entries())out=legacy.step(frameSample(r,i),1000+r.t);
assert.equal(out?.upperArms?.left.geometry,'legacy');
const mixed={left:{tracking:true,returnRequired:true,geometry:'measured'},right:{tracking:true,returnRequired:false,geometry:'missing'}} as const;
assert.match(upperArmDiagnosticText(mixed),/左臂：有3D证据，需回位；右臂：本帧3D证据不足/);
assert.match(upperArmDiagnosticText(mixed,false),/本帧未更新/);
assert.match(upperArmDiagnosticHint(mixed)!,/右臂.*手腕置信度高也可能漏招/);
assert.match(upperArmDiagnosticHint({...mixed,right:{tracking:true,returnRequired:false,geometry:'measured'}})!,/左手还需要回位/);
assert.equal(upperArmDiagnosticHint({left:{tracking:true,returnRequired:false,geometry:'legacy'},right:{tracking:true,returnRequired:false,geometry:'legacy'}}),undefined);
console.log('ARM DIAGNOSTIC ACTUAL TRACE PASS',measured,'measured',missing,'missing',highConfidenceMissing,'high confidence missing; advisory only');
