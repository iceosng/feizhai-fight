import assert from 'node:assert/strict';
import {BodyPosePipeline} from '../src/games/fat-fighter/BodyPosePipeline';
import {syntheticReplay,frameSample} from '../src/games/fat-fighter/PoseReplays';
import {cameraFraming} from '../src/games/fat-fighter/CameraFraming';
import type {PoseProfile} from '../src/games/fat-fighter/PoseProfile';

const demos={full:syntheticReplay('full'),upper:syntheticReplay('upper')};
function rig(profile:PoseProfile,at:number,index:number,offset=0,scale=1,raise=false,metric=false){
 const sample=frameSample(demos[profile].frames[index],index,4/3)!;
 sample.timestamp=at;sample.metricExpected=metric;
 for(const j of Object.values(sample.joints)){
  if(j.confidence===0)continue;
  j.raw.x=.5+(j.raw.x-.5)*scale+offset;
  j.raw.y=.35+(j.raw.y-.35)*scale+(raise?.06:0);
  j.raw.z*=scale;
 }
 return sample;
}
let cuts=0,ghosts=0,firstReady=0,recovered=0;
for(const profile of ['full','upper'] as const){
 for(let seed=1;seed<=100;seed++){
  const pipeline=new BodyPosePipeline(profile);
  let at=1000;
  const feed=(index:number,offset=0,scale=1,raise=false)=>pipeline.step(rig(profile,at+=24+seed%19,index,offset,scale,raise),at);
  for(let i=0;i<15;i++)assert.equal(feed(0).discontinuity,undefined);
  const side=seed%2===0?1:-1,shift=side*(.24+seed%10*.008),zoom=.63+seed%7*.045;
  const index=seed%2===0?26:52; // switch to a different visible body, with an already extended fist
  for(let i=0;i<12;i++){
   const out=feed(index,shift,zoom,true);
   ghosts+=out.events.length;firstReady+=Number(i===0&&out.ready);cuts+=Number(i===0&&!out.ready);
   if(i===0)assert.equal(out.discontinuity,'relocation');
  }
  for(let i=0;i<18;i++)feed(0,shift,zoom,true);
  const after=[24,25,26].flatMap(i=>feed(i,shift,zoom,true).events).filter(e=>e.name==='punch_left');
  recovered+=Number(after.length===1);
 }
}
assert.deepEqual({cuts,ghosts,firstReady},{cuts:200,ghosts:0,firstReady:0});
assert.equal(recovered,200,'fresh intentional punch works after new stance');
console.log('SUBJECT CUT: 200 abrupt body switches, 0 phantom events, new intentional punches recover in all 200.');

for(const profile of ['full','upper'] as const){
 let at=1000;
 const pipe=new BodyPosePipeline(profile);
 for(let i=0;i<20;i++)pipe.step(rig(profile,at+=33,0),at);
 for(let i=0;i<20;i++){
  const out=pipe.step(rig(profile,at+=33,0,i%2?.35:-.35),at);
  assert(out.discontinuity==='relocation'&&!out.ready&&!out.guard&&!out.events.length&&out.walk===0&&out.pose===null,'alternating subjects never rearm');
 }
 // Reset provenance on a true camera interruption. New close framing and slow
 // weight shifts should remain available; no hip landmarks in upper mode.
 pipe.interrupt(at+=250);
 for(let i=0;i<25;i++){
  const out=pipe.step(rig(profile,at+=33,0,.005*i),at);
  assert.equal(out.discontinuity,undefined,'normal movement is not a subject cut');
  if(i>8)assert(out.ready);
 }
 // Edge rejection requires BOTH unreliable head-and-shoulder scale and extreme
 // center position. A centered small player or a close player near an edge
 // must not be rejected by this rule (ordinary framing still applies).
 for(const [offset,scale,rejected] of [[.37,.45,true],[-.37,.45,true],[0,.45,false],[.37,1,false]] as const){
  const p=new BodyPosePipeline(profile);
  for(let i=0;i<12;i++){
   const s=rig(profile,at+=33,0,offset,scale,false,true);
   const out=p.step(s,at);
   assert.equal(out.discontinuity,rejected?'peripheral':undefined);
   if(rejected){
    assert(!out.ready&&!out.events.length&&!out.pose);
    assert.equal(cameraFraming(profile,s,out,4/3).reason,'unstable-subject');
   }
  }
 }
}
console.log('SUBJECT QUALITY: alternating tracks, slow center motion, distant edge rejection, close edge/centered distant acceptance, both profiles.');
for(const profile of ['full','upper'] as const){
 let at=1000;
 const p=new BodyPosePipeline(profile);
 for(let i=0;i<15;i++)p.step(rig(profile,at+=33,0),at);
 const zoom=p.step(rig(profile,at+=33,0,0,.43),at);
 assert.equal(zoom.discontinuity,'relocation','simultaneous torso scale jump');
 p.interrupt(at+=250);
 for(let i=0;i<15;i++)p.step(rig(profile,at+=33,0),at);
 let q=rig(profile,at+=33,0);
 q.joints.left_shoulder.raw.x=.47;q.joints.right_shoulder.raw.x=.53;
 assert.equal(p.step(q,at).discontinuity,undefined,'shoulder-only turn is not a resize');
 q=rig(profile,at+=33,0);q.joints.nose.raw.x+=.15;
 assert.equal(p.step(q,at).discontinuity,undefined,'isolated fast head slip is not a subject switch');
 q=rig(profile,at+=33,0);q.imageAspect=9/16;
 assert.equal(p.step(q,at).discontinuity,'relocation','camera rotation must rewarm');
}
console.log('SUBJECT GEOMETRY: scale change, shoulder-only turn, isolated head motion, camera rotation.');

// A camera cut from a narrow side-view to a near frontal face can expand
// shoulders and head together while the torso estimator still uses old scale.
// Reproduce that geometry without using participants' raw landmarks.
for(const profile of ['full','upper'] as const){
 for(let seed=0;seed<100;seed++){
  let at=1000;const dt=25+seed%21;
  const p=new BodyPosePipeline(profile);
  const faceRig=(time:number,near:boolean,vertical=true)=>{
   const q=rig(profile,time,0,0,1,false,true),cx=near?.49:.57,cy=near?.31:.28;
   const set=(n:keyof typeof q.joints,x:number,y:number)=>{q.joints[n].raw.x=x;q.joints[n].raw.y=y;q.joints[n].confidence=.97;};
   const shoulderHalf=near?.089:.033, earHalf=near?.038:.012, eyeHalf=near?.020:.008;
   set('left_shoulder',cx+shoulderHalf,cy);set('right_shoulder',cx-shoulderHalf,cy);
   const noseY=cy-.074;set('nose',cx,noseY);
   set('left_eye',cx+eyeHalf,noseY-(near&&vertical?.031:.016));
   set('right_eye',cx-eyeHalf,noseY-(near&&vertical?.031:.016));
   set('left_ear',cx+earHalf,noseY-.012);set('right_ear',cx-earHalf,noseY-.012);
   if(profile==='full'){
    set('left_hip',cx+.04,cy+.25);set('right_hip',cx-.04,cy+.25);
   }
   return q;
  };
  for(let i=0;i<12;i++)p.step(faceRig(at+=dt,false),at);
  const cut=p.step(faceRig(at+=dt,true),at);
  assert.equal(cut.discontinuity,'relocation');assert(!cut.ready&&!cut.events.length&&!cut.pose);
  const turn=new BodyPosePipeline(profile);
  for(let i=0;i<12;i++)turn.step(faceRig(at+=dt,false),at);
  // Shoulder and horizontal face width alone can grow with a turn; lack of
  // vertical head expansion must not trigger the extra close-up cut rule.
  assert.equal(turn.step(faceRig(at+=dt,true,false),at).discontinuity,undefined);
 }
}
console.log('CLOSE-UP CUT: 200 perspective discontinuities stopped; horizontal-only face/shoulder turns retained.');

// Phase55: when a real camera cut to a low shot is partially smoothed by
// the pose model, center displacement alone may be below the ordinary
// cut threshold. All measured torso/face/world-scale factors must agree.
for(const profile of ['full','upper'] as const){
 for(let seed=0;seed<200;seed++){
  let at=1000;const dt=25+seed%31, j=(seed%15-7)*.0005;
  const fixture=(time:number,compressed:boolean,variant=-1)=>{
   const q=rig(profile,time,0,0,1,false,true);
   q.imageAspect=16/9;
   const cx=.40+j, cy=compressed?.60+j:.35+j;
   const set=(n:keyof typeof q.joints,x:number,y:number)=>{q.joints[n].raw.x=x;q.joints[n].raw.y=y;q.joints[n].confidence=.96;};
   const half=compressed?.057:.093, ear=compressed?.019:.030, gap=compressed?.047:.136;
   set('left_shoulder',cx+half,cy-(compressed?.025:0));
   set('right_shoulder',cx-half,cy+(compressed?.025:0));
   set('nose',cx+.01,cy-gap);
   set('left_ear',cx+ear,cy-gap-.02);set('right_ear',cx-ear,cy-gap-.02);
   set('left_eye',cx+.013,cy-gap-.025);set('right_eye',cx-.013,cy-gap-.025);
   set('left_hip',cx+.05,cy+(compressed?.23:.50));set('right_hip',cx-.05,cy+(compressed?.23:.50));
   q.worldJoints=structuredClone(q.joints);
   q.worldJoints.left_shoulder.raw={x:compressed?.095:.15,y:-.38,z:0};
   q.worldJoints.right_shoulder.raw={x:compressed?-.095:-.15,y:-.38,z:0};
   if(compressed&&variant===0){q.worldJoints.left_shoulder.raw.x=.15;q.worldJoints.right_shoulder.raw.x=-.15;}
   if(compressed&&variant===1){q.joints.left_ear.raw.x=cx+.030;q.joints.right_ear.raw.x=cx-.030;}
   if(compressed&&variant===2){q.joints.nose.raw.y=cy-.136;}
   if(compressed&&variant===3){q.worldJoints.left_shoulder.confidence=.55;}
   if(compressed&&variant===4)q.metricExpected=false;
   return q;
  };
  const run=(variant:number)=>{
   const pipe=new BodyPosePipeline(profile);
   for(let i=0;i<12;i++)pipe.step(fixture(at+=dt,false),at);
   return pipe.step(fixture(at+=dt,true,variant),at);
  };
  const result=run(-1);assert.equal(result.discontinuity,'relocation');assert(!result.ready&&!result.events.length&&!result.pose);
  for(let variant=0;variant<5;variant++)assert.equal(run(variant).discontinuity,undefined,'compression alone without independent corroboration is not a cut');
 }
}
console.log('DOWNWARD COMPRESSED CUT: 400 multi-stream cuts stopped, 2000 non-cut counterexamples retained, both profiles.');
