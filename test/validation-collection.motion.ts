import assert from 'node:assert/strict';
import {ValidationCollection,decodeStudy,guidedCue,GUIDED_CUES,GUIDED_END} from '../src/games/fat-fighter/ValidationCollection';
import {PersonalCalibrationSession} from '../src/games/fat-fighter/PersonalCalibrationSession';
import {syntheticReplay,decodeReplay,type PoseReplay} from '../src/games/fat-fighter/PoseReplays';
const study=new ValidationCollection();
assert.equal(guidedCue(0).active,false);
for(const [i,t] of GUIDED_CUES.entries()){
 assert.equal(guidedCue(t-1).active,false);assert.equal(guidedCue(t).active,true);assert.equal(guidedCue(t).number,i+1);
 assert.equal(guidedCue(t+1500).active,false);
}
assert.equal(guidedCue(GUIDED_END).active,false);
assert.throws(()=>study.add(syntheticReplay('upper')),/真人|摄像头/);
const camera=(profile:'full'|'upper',left=true):PoseReplay=>({...syntheticReplay(profile),kind:'camera',reviewedAllEvents:true,reviewedAllAttacks:true,
 annotations:[{action:left?'punch_left':'punch_right',at:850}]});
const upper=camera('upper');const full=camera('full');
assert.throws(()=>study.add({...upper,reviewedAllEvents:false}),/手工标注/);
assert.throws(()=>study.add({...upper,annotations:[{action:'kick_left',at:850}]}),/腿部/);
assert.throws(()=>study.add({...upper,annotations:[...upper.annotations!,...upper.annotations!]}),/重复/);
study.add(upper);study.add(full);
assert.equal(study.summary('upper').counts.punch_left,1);assert.equal(study.summary('full').counts.punch_left,1);
assert.equal(study.summary('upper').counts.kick_left,undefined);
assert.throws(()=>study.add({...upper,expected:'hook_left'}),/重复/);
const negative={...camera('upper'),annotations:[],reviewedAllAttacks:false,reviewedNoAttack:true,
 frames:upper.frames.map(f=>({...f,points:f.points?.map((x,i)=>i%4===2?x+.003:x)??null}))};
study.add(negative);assert.equal(study.summary('upper').counts.none,1);
upper.annotations!.push({action:'block',at:1234});
assert.equal(study.summary('upper').counts.block,0,'collection snapshot is immutable');
const exported=study.export();
assert.equal(decodeStudy(JSON.stringify(exported)).clips.length,3);
assert.throws(()=>decodeStudy(JSON.stringify({...exported,clips:[upper,upper]})));
assert.throws(()=>decodeReplay(JSON.stringify({...full,cueMs:[-1]})));
assert.throws(()=>decodeReplay(JSON.stringify({...full,cueMs:[1000,1000]})));
assert.equal(decodeReplay(JSON.stringify({...full,cueMs:[100,500,800]})).cueMs!.length,3);
assert.throws(()=>decodeReplay(JSON.stringify({...full,reviewedAllAttacks:false})));
console.log('VALIDATION COLLECTION: guided timing never creates labels; reviewed-only both modes, no duplicate or synthetic clips, immutable snapshot, valid cue times, negative and positive counts, round-trip.');
const knownFull={...full,poseQuality:'full' as const,poseDelegate:'CPU' as const};
assert.equal(decodeReplay(JSON.stringify(knownFull)).poseQuality,'full');
assert.equal(decodeReplay(JSON.stringify(knownFull)).poseDelegate,'CPU');
assert.equal(decodeReplay(JSON.stringify(full)).poseQuality,undefined);
assert.throws(()=>decodeReplay(JSON.stringify({...full,poseDelegate:'CPU'})));
assert.throws(()=>decodeReplay(JSON.stringify({...full,poseQuality:'turbo'})));
assert.throws(()=>decodeReplay(JSON.stringify({...syntheticReplay(),poseQuality:'lite'})));
assert.throws(()=>study.add(knownFull),/同一姿态模型/);
const modelStudy=new ValidationCollection();modelStudy.add(knownFull);
assert.throws(()=>modelStudy.add({...negative,poseQuality:'lite',poseDelegate:'GPU'}),/同一姿态模型/);
modelStudy.add({...negative,poseQuality:'full',poseDelegate:'GPU'});
assert.deepEqual(decodeStudy(JSON.stringify(modelStudy.export())).clips.map(c=>c.poseDelegate),['CPU','GPU']);

assert.throws(()=>new PersonalCalibrationSession().train({...negative,poseQuality:'full'}),/Full 实验模型/);

import {poseDelegateForRenderer} from '../src/games/fat-fighter/PoseDelegate';
for(const name of ['ANGLE (Google SwiftShader)', 'Mesa llvmpipe','Microsoft Basic Render Driver','Software Rasterizer'])assert.equal(poseDelegateForRenderer(name),'CPU');
for(const name of ['NVIDIA GeForce RTX','AMD Radeon','ANGLE Intel UHD','WebKit WebGL',undefined,null])assert.equal(poseDelegateForRenderer(name),'GPU');
