import { PoseCalibration,CALIBRATION_STEPS } from '../src/games/fat-fighter/PoseCalibration';
import type { PoseSample } from '../src/core/runtime/HumanRuntime';
import type { JointName } from '../src/core/types';
function check(ok:boolean,message:string){if(!ok)throw Error(message);}
const frame=(timestamp:number,side?:'left'|'right',offset=0,confidence=1,scale=1,hips=true):PoseSample=>{
  const joints={} as PoseSample['joints'];
  function put(id:JointName,x:number,y:number,z=0,c=confidence){
    joints[id]={raw:{x:.5+(x-.5)*scale,y:.5+(y-.5)*scale,z:z*scale},confidence:c};
  }
  put('nose',.5,.20);put('left_shoulder',.40,.37);put('right_shoulder',.60,.37);
  put('left_elbow',.35,.48);put('right_elbow',.65,.48);
  put('left_wrist',.40,.40,side==='left'?offset:0);put('right_wrist',.60,.40,side==='right'?offset:0);
  if(hips){put('left_hip',.43,.66);put('right_hip',.57,.66);}
  return {source:'synthetic',timestamp,frame:timestamp,joints};
};
for(const profile of ['full','upper'] as const){
  const c=new PoseCalibration(profile);
  for(const phase of CALIBRATION_STEPS){
    c.begin(phase);
    for(let i=0;i<100;i++){
      const f=frame(i*33,phase==='guard'?undefined:phase,Math.sin(i*.35)*-.12,1,1,profile==='full');
      c.observe(f,true,4/3);c.observe(f,true,4/3);c.observe(f,false,4/3);
    }
    c.end();
  }
  const s=c.summary();
  check(s.phases.guard.valid===100,'duplicates and non-fresh not counted');
  check(s.arms.left.quality==='separated'&&s.arms.right.quality==='separated','valid motion separates');
  check(s.arms.left.noiseDepth===0&&s.arms.left.motionDepth!>1,'depth diagnostics');
  c.begin('left');for(let i=0;i<100;i++)c.observe(frame(i*33,undefined,0,.5),true,4/3);c.end();
  check(c.summary().arms.left.quality==='insufficient','bad confidence refused');
  c.begin('left');for(let i=0;i<100;i++)c.observe(frame(i*33,undefined,0,1,1,profile==='full'),true,4/3);c.end();
  check(c.summary().arms.left.quality==='overlap','stationary punch phase not mistaken for separation');
  c.begin('right');for(let i=0;i<100;i++)c.observe(frame(i*200,'right',-.2*Math.sin(i),1,1,profile==='full'),true,4/3);c.end();
  check(c.summary().arms.right.quality==='insufficient','gap invalidates velocity evidence');
}
const unstable=new PoseCalibration('upper');unstable.begin('guard');
for(let i=0;i<100;i++)unstable.observe(frame(i*33,undefined,0,1,i%2?.6:1,false),true,4/3);
unstable.end();check(!unstable.summary().phases.guard.stable,'changed distance flagged');
console.log('Pose calibration diagnostic PASS: independent profiles, motion separation, no motion, low confidence, duplicates and gaps, unstable framing');

import {cameraFraming} from '../src/games/fat-fighter/CameraFraming';
const ready={visible:true,ready:true,guard:false,legs:'ready' as const,events:[]};
for(const profile of ['full','upper'] as const){
 const near=frame(1,undefined,0,1,1,profile==='full');
 near.metricExpected=true;
 check(cameraFraming(profile,near,ready,4/3).ready,'near visible player can enter');
 const far=frame(2,undefined,0,1,.30,profile==='full');
 far.metricExpected=true;
 check(cameraFraming(profile,far,ready,4/3).reason==='distance',profile+' far body gives actionable distance guidance');
 // Previous trace formats and keyboard/synthetic modes are unchanged.
 far.metricExpected=false;
 check(cameraFraming(profile,far,ready,4/3).ready,'legacy input unchanged');
}
console.log('CAMERA DISTANCE: valid framing ready, far high-confidence pose prompts adjustment in both modes.');
const sideView=frame(3,undefined,0,1,1,false);
sideView.metricExpected=true;
sideView.joints.left_shoulder.raw.x=.48;
sideView.joints.right_shoulder.raw.x=.52;
sideView.joints.nose.raw.x=.56;
sideView.worldJoints={
  left_shoulder:{raw:{x:.04,y:0,z:-.18},confidence:.97},
  right_shoulder:{raw:{x:-.04,y:0,z:.18},confidence:.97},
} as PoseSample['joints'];
check(cameraFraming('upper',sideView,ready,16/9).reason==='side-view','near profile advises turning instead of approaching');
console.log('CAMERA SIDE VIEW: clear near side profile gives orientation hint.');

// An off-center, tiny torso AND tiny independently observed face should not
// permit entry after a subject cut, even with optimistic detector scores.
// Keep centered full-body and clearly sized edge players available.
for(const profile of ['full','upper'] as const){
 for(let i=0;i<100;i++){
  const x=i%2?.245:.755,aspect=16/9;
  const sample=frame(5,undefined,0,1,.60,profile==='full');
  const put=(key:JointName,dx:number,y:number)=>sample.joints[key]={raw:{x:x+dx,y,z:0},confidence:.99};
  sample.metricExpected=true;
  put('left_shoulder',.032,.43);put('right_shoulder',-.032,.43);
  put('nose',0,.365);put('left_ear',.011,.36);put('right_ear',-.011,.36);
  put('left_eye',.006,.352);put('right_eye',-.006,.352);
  put('left_elbow',.045,.49);put('right_elbow',-.045,.49);
  put('left_wrist',.025,.46);put('right_wrist',-.025,.46);
  if(profile==='full'){put('left_hip',.020,.62);put('right_hip',-.020,.62);}
  check(cameraFraming(profile,sample,ready,aspect).reason==='distance','tiny peripheral face/body fails framing');
  for(const j of Object.values(sample.joints))j.raw.x+=.5-x;
  const centered=cameraFraming(profile,sample,ready,aspect);
  // Full-body center is viable, and upper can retain its existing
  // shoulder/head distance requirement. No mirror-specific rejection.
  check(!centered.text.includes('镜中倒影'),'centered sample not treated as tiny peripheral');
  for(const j of Object.values(sample.joints))j.raw.x+=x-.5;
  put('left_ear',.023,.35);put('right_ear',-.023,.35);
  check(!cameraFraming(profile,sample,ready,aspect).text.includes('镜中倒影'),'single narrow shoulder projection not sufficient');
 }
}
console.log('RE-ENTRY FRAMING: 200 tiny peripheral face+torso cases, centered and close edge controls.');
const upperPose=frame(10,undefined,0,1,1,false);
const both={...ready,upperArms:{left:{tracking:true,returnRequired:true},right:{tracking:true,returnRequired:false}}};
const returning=cameraFraming('upper',upperPose,both,16/9);
check(returning.ready&&returning.reason==='arm-return'&&returning.text.includes('左手：先收回')&&returning.text.includes('右手：已跟踪'),'one returning arm advisory preserves entry and other arm');
const warming={...both,upperArms:{left:{tracking:false,returnRequired:false},right:{tracking:true,returnRequired:false}}};
check(cameraFraming('upper',upperPose,warming,16/9).reason==='arm-warm','not stable is not advertised as tracked');
const lost=structuredClone(upperPose);lost.joints.left_elbow.confidence=0;
const one=cameraFraming('upper',lost,both,16/9);
check(one.ready&&one.reason==='one-arm'&&one.text.includes('左手：手肘或手腕没拍清')&&one.text.includes('右手：已跟踪'),'anatomical side-specific partial capture');
lost.joints.right_wrist.confidence=0;
check(!cameraFraming('upper',lost,both,16/9).ready,'both arms missing remains an entry block');
check(!cameraFraming('upper',null,both,16/9).ready,'stale advisory cannot rescue absent pose');
check(!cameraFraming('upper',upperPose,{...both,discontinuity:'peripheral'},16/9).ready,'identity cut beats advisory');
check(cameraFraming('full',frame(11),both,16/9).reason==='ready','full mode untouched');
console.log('UPPER ARM ADVISORY PASS: actual arm visibility and independent return/warm status; no change in entry gate or full mode');

// Partial full-body framing must not tell players their legs are ready.
const partialLegs=frame(12);
for(const side of ['left','right'] as const){
  for(const k of [`${side}_knee`,`${side}_ankle`] as const)partialLegs.joints[k]={raw:{x:.5,y:.8,z:0},confidence:0};
}
const partialHint=cameraFraming('full',partialLegs,both,16/9);
check(partialHint.ready&&partialHint.text.includes('双膝或脚踝没拍清'),'full arm-ready partial shot gets actionable leg advisory');
check(!cameraFraming('upper',partialLegs,both,16/9).text.includes('双膝或脚踝'),'seated upper mode never requires legs');

const fullCropHint=cameraFraming('full',null,both,16/9,true);
check(!fullCropHint.ready&&fullCropHint.text.includes('实验裁剪还没拍清完整双腿'),'full crop admission has a specific correction, not no-person hint');
