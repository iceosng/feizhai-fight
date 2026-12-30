import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {unsupportedInvertedTorso} from '../src/games/fat-fighter/FullGeometryAdmission';
import {BodyPosePipeline} from '../src/games/fat-fighter/BodyPosePipeline';
import {BodyRecognition} from '../src/games/fat-fighter/BodyRecognition';
import {cameraFraming} from '../src/games/fat-fighter/CameraFraming';
const cases=JSON.parse(readFileSync('test/fixtures/measured-full-geometry-admission.json','utf8')) as {targets:{source:string;frames:PoseSample[]}[];controls:{source:string;frame:PoseSample}[]};
let seed=8641,positive=0,negative=0;const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
for(const c of cases.targets){
 const pipe=new BodyPosePipeline('full');
 for(const f of c.frames){
  assert(unsupportedInvertedTorso(f),c.source+' measured geometry');
  const out=pipe.step(f,f.timestamp);
  assert(!out.ready&&!out.visible&&!out.guard&&!out.pose&&out.events.length===0,c.source+' still admitted');
  if(out.invalidFullGeometry)assert(cameraFraming('full',f,out,f.imageAspect).text.includes('没有可靠的直立全身姿势'));
 }
 for(let k=0;k<250;k++){
  const f=structuredClone(c.frames[k%c.frames.length]),flip=k%2?-1:1,dx=(rnd()-.5)*.004,dy=(rnd()-.5)*.004,sc=.99+rnd()*.02;
  for(const p of Object.values(f.joints)){p.raw.x=.5+(p.raw.x-.5)*sc*flip+dx;p.raw.y=.5+(p.raw.y-.5)*sc+dy;}
  for(const p of Object.values(f.worldJoints!)){p.raw.x*=flip;p.raw.y+=.02;}
  assert(unsupportedInvertedTorso(f),'actual data perturbation');positive++;
  const mutations:Array<(x:PoseSample)=>void>=[
    x=>{delete x.worldJoints;},x=>{x.metricExpected=false;},
    x=>{x.joints.left_wrist.confidence=.80;x.worldJoints!.left_wrist.confidence=.80;},
    x=>{x.joints.right_heel.confidence=.80;x.worldJoints!.right_heel.confidence=.80;},
    x=>{x.joints.left_shoulder.confidence=.3;},x=>{x.worldJoints!.right_hip.raw.x=NaN;},
    x=>{x.joints.right_ankle.confidence=Infinity;},
    x=>{for(const s of ['left','right'] as const){x.joints[`${s}_hip`].raw.y=x.joints[`${s}_shoulder`].raw.y+.08;}},
    x=>{for(const s of ['left','right'] as const){x.worldJoints![`${s}_hip`].raw.y=x.worldJoints![`${s}_shoulder`].raw.y+.08;}},
    x=>{x.joints.left_shoulder.raw.x=.2;x.joints.right_shoulder.raw.x=.8;}
  ];
  for(const [i,m] of mutations.entries()){const x=structuredClone(f);m(x);assert(!unsupportedInvertedTorso(x),'insufficient proof '+i);negative++;}
 }
}
for(const c of cases.controls)assert(!unsupportedInvertedTorso(c.frame),'real control '+c.source);
// Exercise the hard gate after a previously warm real-pose setup.
const full=new BodyRecognition();
const setup=cases.controls[0].frame;
let now=1000;
for(let i=0;i<8;i++){const f=structuredClone(setup);f.timestamp=now;f.observationTime=now;f.frame=i;full.update(f,now);now+=33;}
const warm=structuredClone(setup);warm.timestamp=now;warm.observationTime=now;
assert(full.update(warm,now).ready,'measured valid control did not warm');
now+=33;
const invalid=structuredClone(cases.targets[0].frames[0]);invalid.timestamp=now;invalid.observationTime=now;
const reset=full.update(invalid,now);
assert(reset.invalidFullGeometry&&!reset.ready&&!reset.visible&&reset.events.length===0,'warm admission was not revoked');
console.log('FULL GEOMETRY ADMISSION PASS',cases.targets.length,'real sequence windows',cases.controls.length,'real controls',positive,'perturbations',negative,'adverse variants; not independent accuracy');
