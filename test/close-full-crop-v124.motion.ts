import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {unsupportedCloseFootCrop} from '../src/games/fat-fighter/FullGeometryAdmission';
import {BodyPosePipeline} from '../src/games/fat-fighter/BodyPosePipeline';
import {cameraFraming} from '../src/games/fat-fighter/CameraFraming';
const c=JSON.parse(readFileSync('test/fixtures/measured-close-full-crop-v124.json','utf8')) as {source:string;frames:PoseSample[];controls:PoseSample[]};
const full=new BodyPosePipeline('full'),upper=new BodyPosePipeline('upper');let matched=0,adverse=0;
for(const f of c.frames){
 assert(unsupportedCloseFootCrop(f),String(f.observationTime));
 const o=full.step(f,f.timestamp);assert(!o.ready&&!o.visible&&!o.guard&&!o.pose&&o.events.length===0);
 assert(o.invalidFullGeometry&&o.closeFullCrop);
 assert(cameraFraming('full',f,o,f.imageAspect).text.includes('没拍清双脚'));
 const u=upper.step(f,f.timestamp);assert(!u.closeFullCrop&&!u.invalidFullGeometry);
}
for(let i=0;i<300;i++){
 const f=structuredClone(c.frames[i%c.frames.length]),k=.998+(i%5)*.001,dx=(i%7-3)*.0003,dy=(i%9-4)*.0002,flip=i%2?1:-1;
 for(const p of Object.values(f.joints)){p.raw.x=.5+(p.raw.x-.5)*k*flip+dx;p.raw.y=.5+(p.raw.y-.5)*k+dy;}
 for(const p of Object.values(f.worldJoints!))p.raw.x*=flip;
 assert(unsupportedCloseFootCrop(f),String(f.observationTime));matched++;
 const deny=(mut:(v:PoseSample)=>void)=>{const v=structuredClone(f);mut(v);assert(!unsupportedCloseFootCrop(v));adverse++;};
 deny(v=>{delete v.worldJoints;});deny(v=>{v.metricExpected=false;});deny(v=>{v.joints.left_ankle.confidence=.8;});
 deny(v=>{v.worldJoints!.right_heel.confidence=.8;});deny(v=>{v.joints.right_foot.raw.y=.6;});deny(v=>{v.joints.nose.raw.y=.2;});
 deny(v=>{v.joints.right_hip.confidence=.2;});deny(v=>{v.worldJoints!.left_shoulder.raw.y=NaN;});deny(v=>{v.joints.right_ankle.confidence=Infinity;});
 deny(v=>{v.joints.left_hip.raw.y=.55;v.joints.right_hip.raw.y=.55;});deny(v=>{v.imageAspect=0;});
 deny(v=>{v.joints.left_knee.confidence=.2;});deny(v=>{v.joints.left_knee.confidence=.6;v.joints.right_knee.confidence=.6;});
 deny(v=>{v.worldJoints!.left_hip.raw.y=v.worldJoints!.left_shoulder.raw.y;v.worldJoints!.right_hip.raw.y=v.worldJoints!.right_shoulder.raw.y;});
}
for(const f of c.controls)assert(!unsupportedCloseFootCrop(f));
console.log('CLOSE FULL CROP V124',c.frames.length,'measured observations',matched,'matched/mirrored',adverse,'adverse',c.controls.length,'measured full controls; not independent accuracy');
