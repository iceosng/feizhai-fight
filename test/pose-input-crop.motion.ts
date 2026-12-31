import assert from 'node:assert/strict';
import {parsePoseInputCrop,poseInputCrop,remapPoseCrop,FullCropAcquisition} from '../src/adapters/pose/PoseInputCrop';
assert.equal(parsePoseInputCrop('auto'),undefined);
assert.equal(parsePoseInputCrop('right'),'right');
assert.deepEqual(poseInputCrop('right',854,480),{x:250,width:604,sourceWidth:854});
assert.equal(poseInputCrop('center',480,640),undefined);
assert.equal(poseInputCrop('left',0,480),undefined);
assert.equal(poseInputCrop('right',NaN,480),undefined);
let seed=112;
const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
let count=0;
for(let i=0;i<1000;i++){
  const width=640+Math.floor(rand()*1400),height=Math.floor(width/(1.5+rand()));
  for(const mode of ['left','center','right'] as const){
    const crop=poseInputCrop(mode,width,height)!;
    assert(crop.x>=0&&crop.x+crop.width<=width);
    const x=rand(),y=rand(),z=rand()-.5;
    const p=remapPoseCrop({x,y,z},.8,crop);
    assert(Math.abs((p.raw.x*width-crop.x)/crop.width-x)<1e-12);
    assert(Math.abs(p.raw.z*width/crop.width-z)<1e-12);
    assert.equal(p.raw.y,y);assert.equal(p.confidence,.8);
    for(const bad of [{x:-.001,y,z},{x:1.001,y,z},{x,y:-.001,z},{x,y:1.001,z},{x,y,z:NaN}]){
      assert.equal(remapPoseCrop(bad,.99,crop).confidence,0);
    }
    count++;
  }
}
console.log('Pose crop: '+count+' randomized source coordinate transforms, 15000 clipped/nonfinite confidence cases, no world-coordinate scaling.');

import type {PoseSample} from '../src/core/runtime/HumanRuntime';
const full=(at:number,legs=true)=>({timestamp:at,joints:Object.fromEntries(['left','right'].flatMap(side=>['shoulder','hip','knee','ankle'].map(k=>[`${side}_${k}`,{raw:{x:side==='left'?.4:.6,y:({shoulder:.25,hip:.48,knee:.67,ankle:.90} as Record<string,number>)[k],z:0},confidence:legs||k==='shoulder'||k==='hip'?.9:0}])))} as unknown as PoseSample);
const gate=new FullCropAcquisition();
for(let i=0;i<10;i++)assert(!gate.accept(full(i*33,false),i*33),'upper only cannot acquire full crop');
assert(!gate.accept(full(400),400));assert(!gate.accept(full(433),433));assert(gate.accept(full(466),466));
assert(gate.accept(full(500,false),500),'transient lower-body loss after acquisition retains arm channel');
assert(!gate.accept(null,550));assert(!gate.accept(full(850,false),850),'sustained loss forces full reacquisition');
assert(!gate.accept(full(900),900));assert(!gate.accept(full(933),933));assert(gate.accept(full(966),966));
gate.reset();assert(!gate.accept(full(1000,false),1000));
assert(!gate.accept(full(1100),1100));assert(!gate.accept(full(1100),1101),'duplicate source time cannot warm');
assert(!gate.accept(full(1133),1133));assert(!gate.accept({...full(1166),observationTimeInvalid:true},1166));
console.log('Full crop acquisition: cropped upper-body rejection, three observed leg frames, transient retention, missing-source reacquisition and duplicate/invalid source controls.');

const seatedGate=new FullCropAcquisition();for(let i=0;i<10;i++){const p=full(i*33);p.joints.left_knee.raw.y=.4;p.joints.right_knee.raw.y=.4;assert(!seatedGate.accept(p,i*33),'confident seated leg chain cannot acquire full crop');}
