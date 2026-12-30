import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {unsupportedCloseHorizontalTorso} from '../src/games/fat-fighter/FullGeometryAdmission';
import {BodyRecognition} from '../src/games/fat-fighter/BodyRecognition';
import {BodyPosePipeline} from '../src/games/fat-fighter/BodyPosePipeline';
import {cameraFraming} from '../src/games/fat-fighter/CameraFraming';
const cases=JSON.parse(readFileSync('test/fixtures/measured-close-horizontal-admission.json','utf8')) as {targets:{source:string;frames:PoseSample[]}[]};
const controls=JSON.parse(readFileSync('test/fixtures/measured-full-geometry-admission.json','utf8')).controls as {source:string;frame:PoseSample}[];
let positive=0,negative=0;
for(const c of cases.targets){
 for(const f of c.frames)assert(unsupportedCloseHorizontalTorso(f),c.source+' measured close phantom');
 for(let k=0;k<250;k++){
  const f=structuredClone(c.frames[k%c.frames.length]),flip=k%2?-1:1;
  // No inferred frames: scale/mirror the measured coordinates only.
  const sc=.997+(k%13)*.00045;
  for(const p of Object.values(f.joints)){p.raw.x=.5+(p.raw.x-.5)*sc*flip;p.raw.y=.5+(p.raw.y-.5)*sc;}
  for(const p of Object.values(f.worldJoints!))p.raw.x*=flip;
  assert(unsupportedCloseHorizontalTorso(f),'measured geometry scale/mirror');positive++;
  const mutations:Array<(x:PoseSample)=>void>=[
   x=>{delete x.worldJoints;},x=>{x.metricExpected=false;},x=>{x.imageAspect=NaN;},
   x=>{x.joints.left_shoulder.confidence=.2;},x=>{x.worldJoints!.right_hip.raw.x=NaN;},
   x=>{for(const side of ['left','right'] as const){x.joints[`${side}_wrist`].confidence=.9;x.worldJoints![`${side}_wrist`].confidence=.9;}},
   x=>{for(const side of ['left','right'] as const){x.joints[`${side}_foot`].confidence=.9;x.worldJoints![`${side}_foot`].confidence=.9;}},
   x=>{x.joints.left_eye.raw.x=.1;x.joints.right_eye.raw.x=.8;},
   x=>{x.joints.left_shoulder.raw.x=.1;x.joints.right_shoulder.raw.x=.8;},
   x=>{for(const side of ['left','right'] as const)x.worldJoints![`${side}_hip`].raw.y=x.worldJoints![`${side}_shoulder`].raw.y+.5;},
  ];
  for(const m of mutations){const z=structuredClone(f);m(z);assert(!unsupportedCloseHorizontalTorso(z));negative++;}
 }
}
for(const c of controls)assert(!unsupportedCloseHorizontalTorso(c.frame),'real control '+c.source);
const recognizer=new BodyRecognition();let now=1000;
for(let i=0;i<10;i++){const f=structuredClone(controls[0].frame);f.timestamp=now;f.observationTime=now;f.frame=i;recognizer.update(f,now);now+=33;}
const warm=structuredClone(controls[0].frame);warm.timestamp=now;warm.observationTime=now;
assert(recognizer.update(warm,now).ready);now+=33;
const invalid=structuredClone(cases.targets[0].frames[0]);invalid.timestamp=now;invalid.observationTime=now;
const out=recognizer.update(invalid,now);
assert(out.invalidFullGeometry&&!out.visible&&!out.ready&&!out.guard&&out.events.length===0);
assert(cameraFraming('full',invalid,out,invalid.imageAspect).reason==='invalid-full-geometry');
const pipeline=new BodyPosePipeline('full');
const first=pipeline.step(invalid,now);assert(!first.pose&&!first.ready&&!first.guard&&first.events.length===0);
console.log('CLOSE HORIZONTAL ADMISSION PASS',cases.targets.length,'real windows',controls.length,'real controls',positive,'scaled/mirrored',negative,'adverse; not independent accuracy');
