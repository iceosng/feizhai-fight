import assert from 'node:assert/strict';
import {BodyPosePipeline} from '../src/games/fat-fighter/BodyPosePipeline';
import {syntheticReplay,frameSample} from '../src/games/fat-fighter/PoseReplays';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {JOINT_NAMES,type JointName,type Vec3} from '../src/core/types';
const raw=frameSample(syntheticReplay('full').frames[0],0)!.joints;
const v=(x:number,y:number,z=0):Vec3=>({x,y,z});
const metric:Partial<Record<JointName,Vec3>>={nose:v(0,-.72,-.08)};
for(const side of ['left','right'] as const){
 const a=side==='left'?-1:1;
 metric[`${side}_shoulder`]=v(a*.18,-.43);
 metric[`${side}_hip`]=v(a*.11,0);
 metric[`${side}_knee`]=v(a*.11,.39,.02);
 metric[`${side}_ankle`]=v(a*.11,.79);
 metric[`${side}_elbow`]=v(a*.22,-.23);
 metric[`${side}_wrist`]=v(a*.14,-.43,-.17);
}
const make=(i:number,t:number,hipRise=0,footRise=0,spread=0,arm=0):PoseSample=>{
 const joint=(n:JointName)=>{
  const p=raw[n].raw, s=n.startsWith('left')?-1:1;
  const isFoot=/ankle|heel|foot/.test(n),isKnee=n.endsWith('knee');
  if(n.endsWith('wrist')&&arm)return {raw:v(p.x+s*arm*.19,p.y-arm*.13,p.z),confidence:.96};
  return {raw:v(p.x+s*(isFoot?spread:isKnee?spread*.5:0),p.y-(isFoot?footRise:isKnee?footRise*.5+hipRise*.5:hipRise),p.z),confidence:.96};
 };
 const world=(n:JointName)=>{
  const p=metric[n]??v(0,0),s=n.startsWith('left')?-1:1;
  return {raw:v(p.x+s*(n.endsWith('ankle')?spread*2:n.endsWith('knee')?spread:0),p.y,p.z),confidence:.96};
 };
 return {source:'metric-fixture',metricExpected:true,timestamp:t,frame:i,joints:Object.fromEntries(JOINT_NAMES.map(n=>[n,joint(n)])) as PoseSample['joints'],
 worldJoints:Object.fromEntries(JOINT_NAMES.map(n=>[n,world(n)])) as PoseSample['joints']};
};
for(const profile of ['full','upper'] as const){
 const pipe=new BodyPosePipeline(profile);let t=1000,i=0;
 const actions:string[]=[];
 const feed=(h=0,f=0,s=0,a=0)=>{t+=33;actions.push(...pipe.step(make(i++,t,h,f,s,a),t).events.map(e=>e.name));};
 for(let j=0;j<25;j++)feed();
 // Small actual jump: foot lift .035 is below the old .205 torso threshold.
 for(let c=0;c<2;c++){
  for(let k=1;k<=4;k++)feed(.045*k/4,.035*k/4,.04*k/4,1);
  for(let k=3;k>=0;k--)feed(.045*k/4,.035*k/4,.04*k/4,1);
  for(let k=0;k<23;k++)feed();
 }
 assert.equal(actions.filter(x=>x==='jump').length,profile==='full'?2:0,profile+' metric jump');
 assert.equal(actions.filter(x=>x==='dodge').length,0,profile+' landing is not duck');
 assert.equal(actions.some(x=>/punch|hook|uppercut|slash|stab|kick|knee/.test(x)),false,profile+' no phantom attacks');
 const prior=actions.filter(x=>x==='jump').length;
 // A squat moves the head/hips, not the feet. It cannot count as a jump.
 for(let k=1;k<=5;k++)feed(-k*.014,0,0);
 for(let k=5;k>=0;k--)feed(-k*.014,0,0);
 assert.equal(actions.filter(x=>x==='jump').length,prior,profile+' planted squat is not jump');
}
console.log('METRIC LEGS: small bilateral jumps, landing veto, upper mode no jump, planted squats passed.');

// Real kick evidence: a high chamber followed by knee extension. The
// camera can see both ankles and the other planted foot, with no dependence
// on a single screen-Z value. Losing the support foot cannot fire a kick.
for(const profile of ['full','upper'] as const){
 for(const side of ['left','right'] as const){
  for(const scenario of ['normal','hidden','swap','swap-first-chamber','swap-entire-chamber','knee','slow-chamber','moving-support','double-kick','held-kick','return-hold'] as const){
   for(let trial=0;trial<(profile==='full'&&(scenario==='swap-first-chamber'||scenario==='swap-entire-chamber'||scenario==='double-kick'||scenario==='held-kick'||scenario==='return-hold')?50:1);trial++){
   const hiddenSupport=scenario==='hidden';
   const pipe=new BodyPosePipeline(profile);let i=0,t=1000,chamberFrames=0;const events:string[]=[];
   const opposite=side==='left'?'right':'left';
   let seed=trial+1;
   const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
   function feed(chamber=false,extension=false,low=false){
    t+=trial?25+Math.round(rnd()*16):33;const sample=make(i++,t);
    if(chamber||extension){
     const signed=side==='left'?-1:1;
     const hip=metric[`${side}_hip`]!;
     sample.joints[`${side}_knee`].raw=v(raw[`${side}_hip`].raw.x,.49,-.08);
     sample.joints[`${side}_ankle`].raw=v(raw[`${side}_hip`].raw.x,.64,-.13);
     sample.joints[`${side}_heel`].raw=v(raw[`${side}_hip`].raw.x,.65,-.13);
     sample.joints[`${side}_foot`].raw=v(raw[`${side}_hip`].raw.x,.65,-.15);
     const knee=v(hip.x,low?.13:.045,-.35);
     sample.worldJoints![`${side}_knee`].raw=knee;
     sample.worldJoints![`${side}_ankle`].raw=v(hip.x,.36,-.27);
     if(extension){
      sample.joints[`${side}_ankle`].raw=v(raw[`${side}_hip`].raw.x+signed*.07,.41,-.34);
      sample.joints[`${side}_heel`].raw=v(raw[`${side}_hip`].raw.x+signed*.07,.42,-.34);
      sample.joints[`${side}_foot`].raw=v(raw[`${side}_hip`].raw.x+signed*.07,.42,-.36);
      sample.worldJoints![`${side}_ankle`].raw=v(hip.x,-.04,-.73);
     }
     if(hiddenSupport)for(const part of ['ankle','heel','foot'] as const)sample.joints[`${opposite}_${part}`].confidence=.05;
     if(scenario==='moving-support'){
      // The plant position changed just as the lift began. Confirm the new
      // plant over subsequent frames before allowing shin extension to fire.
      for(const part of ['ankle','heel','foot'] as const)sample.joints[`${opposite}_${part}`].raw.x+=.10;
     }
     if(chamber)chamberFrames++;
     if(scenario==='swap'&&extension||
       scenario==='swap-first-chamber'&&chamber&&chamberFrames===1||
       scenario==='swap-entire-chamber'&&chamber){
      for(const part of ['hip','knee','ankle','heel','foot'] as const){
       const a=`left_${part}` as JointName,b=`right_${part}` as JointName;
       [sample.joints[a],sample.joints[b]]=[sample.joints[b],sample.joints[a]];
       [sample.worldJoints![a],sample.worldJoints![b]]=[sample.worldJoints![b],sample.worldJoints![a]];
      }
     }
    }
    if(trial)for(const j of Object.values(sample.joints)){
      j.raw.x+=(rnd()-.5)*.003;j.raw.y+=(rnd()-.5)*.003;
    }
    events.push(...pipe.step(sample,t).events.filter(x=>x.type==='attack').map(x=>x.name));
   }
   for(let j=0;j<25;j++)feed();
   if(scenario==='slow-chamber')for(let j=0;j<10;j++)feed(true,false,true);
   for(let j=0;j<(scenario==='knee'?16:4);j++)feed(true,false);
   if(scenario!=='knee')for(let j=0;j<5;j++)feed(false,true);
   if(scenario==='double-kick'){
    for(let j=0;j<6;j++)feed(true,false);
    for(let j=0;j<8;j++)feed(false,true);
   }
   if(scenario==='held-kick')for(let j=0;j<30;j++)feed(false,true);
   if(scenario==='return-hold')for(let j=0;j<65;j++)feed(true,false);
   for(let j=0;j<24;j++)feed();
   const expected=profile==='full'&&!hiddenSupport?[ (scenario==='knee'?'knee_':'kick_')+side]:[];
   if(profile==='full'&&scenario==='double-kick')expected.push('kick_'+side);
   assert.deepEqual(events,expected,profile+' '+side+' scenario='+scenario+' trial='+trial);
   }
  }
 }
}
console.log('METRIC KICKS: both sides, sustained knees, slow chambers, moving support, 200 seeded initial chamber swaps plus extension swaps, occlusion; 100 same-leg double kicks, 100 held extensions, 100 prolonged recovery chambers; upper mode no leg event.');

// A high projected leg pose can be reliable enough to suppress balancing
// arm motions, without being reliable enough to award an attack.
import {BodyLegs,foreshortenedKickProof,sideLegReservation} from '../src/games/fat-fighter/BodyLegs';
for(const side of ['left','right'] as const){
 const detector=new BodyLegs();let t=1000,n=0;
 const push=(high=false)=>{
  const s=make(n++,t+=33);
  if(high){
   const x=s.joints[`${side}_ankle`].raw.x;
   // Raw image looks like a high leg, but the metric knee geometry is
   // intentionally unchanged: no classified kick may be fabricated.
   s.joints[`${side}_knee`].raw=v(x,.46,0);
   s.joints[`${side}_ankle`].raw=v(x,.49,0);
   s.joints[`${side}_heel`].raw=v(x,.50,0);
   s.joints[`${side}_foot`].raw=v(x,.50,0);
  }
  return detector.update(s,t);
 };
 for(let i=0;i<20;i++)push();
 for(let i=0;i<6;i++){const out=push(true);assert(out.active&&!out.event,'high unsupported pose reserves only');}
 for(let i=0;i<4;i++){const out=push();assert(out.active&&!out.event,'short recovery keeps balancing-arm suppression');}
 for(let i=0;i<6;i++)assert(!push().event);
 assert(!push().active,'reserve releases quickly at stable stance');
}
console.log('LEG RESERVATION: both sides suppress balancing-arm window without fabricating a kick; releases after landing.');


// High foreshortened real front kick: a deep chamber, two-stream opening,
// high foot, and substantial ankle travel must all hold. Geometry alone
// is not enough in the detector: it also requires consecutive observations
// and a visible stable support foot.
for(let i=0;i<200;i++){
 const n=.008*Math.sin(i*2.13);
 const a={bend:105+2*n,projected:102+3*n,knee:-.65+n,ankle:-.24+n};
 assert(foreshortenedKickProof(a,55,28,.80,-.05,.0-.14,.23));
 assert(!foreshortenedKickProof({...a,bend:89},55,28,.80,-.05,-.14,.23),'still bent world knee');
 assert(!foreshortenedKickProof({...a,projected:70},55,28,.80,-.05,-.14,.23),'no image opening');
 assert(!foreshortenedKickProof(a,100,95,.80,-.05,-.14,.23),'no observed chamber');
 assert(!foreshortenedKickProof(a,55,28,-.13,-.05,-.14,.23),'no actual foot rise');
 assert(!foreshortenedKickProof(a,55,28,.80,.05,-.14,.23),'foot below hip');
 assert(!foreshortenedKickProof(a,55,28,.80,-.05,.02,.23),'knee below hip');
 assert(!foreshortenedKickProof(a,55,28,.80,-.05,-.14,NaN),'invalid scale');
}
console.log('FORESHORTENED KICK: 200 dual-geometry perturbations; chamber, high foot and actual extension required.');

// A bottom-cropped support shoe is not an inferred hit. It is enough
// to reserve balancing arms when the other knee and ankle visibly remain
// raised laterally during a real recovery. Fully visible feet keep old logic.
for(let i=0;i<200;i++){
 const side=i%2?'left':'right',other=side==='left'?'right':'left',sign=side==='left'?-1:1,n=.004*Math.sin(i*2.31);
 const s=make(i,1000+i*33),j=s.joints;
 const set=(name:JointName,x:number,y:number,confidence=.96)=>j[name]={raw:v(x,y,0),confidence};
 const cx=.5;
 set(`${side}_hip`,cx+sign*.05,.50);
 set(`${side}_knee`,cx+sign*.11,.52+n);
 set(`${side}_ankle`,cx+sign*.28,.66+n);
 set(`${other}_knee`,cx-sign*.05,.80+n);
 set(`${other}_ankle`,cx-sign*.05,.96);
 set(`${other}_heel`,cx-sign*.05,.98);
 set(`${other}_foot`,cx-sign*.05,1.02);
 assert(sideLegReservation(j,.50,.25,4/3));
 j[`${other}_ankle`].raw.y=.86;j[`${other}_heel`].raw.y=.89;j[`${other}_foot`].raw.y=.92;
 assert(!sideLegReservation(j,.50,.25,4/3),'normal fully visible feet do not use new exception');
 j[`${other}_foot`].raw.y=1.02;j[`${side}_knee`].raw.y=.75;
 assert(!sideLegReservation(j,.50,.25,4/3),'walking/standing knee is not raised');
 j[`${side}_knee`].raw.y=.52;j[`${side}_ankle`].confidence=.3;
 assert(!sideLegReservation(j,.50,.25,4/3),'missing active foot never assumed');
}
console.log('CROPPED SIDE RECOVERY: 200 mirrored observed geometry groups; no new leg damage, walking or missing active foot.');

// Moderately uncertain cropped support, visible active leg: forbid arm
// candidates only after two consecutive real observations. Never a leg hit.
import {croppedHighLegReservation} from '../src/games/fat-fighter/BodyLegs';
for(const side of ['left','right'] as const)for(let seed=0;seed<100;seed++){
 const other=side==='left'?'right':'left', detector=new BodyLegs();
 const dt=25+seed%70;let t=1000,n=0;
 function high(){
  const s=make(n++,t);const j=s.joints;
  for(const k of ['left','right'] as const){
   j[`${k}_hip`].raw.y=.60;j[`${k}_shoulder`].raw.y=.35;
  }
  j[`${side}_knee`].raw.y=.46;j[`${side}_ankle`].raw.y=.38;
  j[`${side}_ankle`].confidence=.44+seed%10*.01;
  j[`${other}_knee`].raw.y=.82;
  j[`${other}_ankle`].raw.y=1.02;j[`${other}_ankle`].confidence=.45+seed%10*.01;
  return s;
 }
 const a=high();
 assert(croppedHighLegReservation(a.joints,.60,.25));
 let x=detector.update(a,t);
 assert(!x.croppedHigh&&!x.event,'one observation does not reserve');
 t+=dt;x=detector.update(high(),t);
 assert(x.croppedHigh&&x.active&&!x.event,'two actual observations reserve without a kick');
 const confirmed=t;
 // Missing foot data cannot refresh the proof, including repeated foot reset.
 for(let k=1;k<=3;k++){
  t=confirmed+k*50;const s=high();s.joints[`${side}_ankle`].confidence=.08;
  x=detector.update(s,t);assert(x.croppedHigh&&x.active&&!x.event,'bounded reserve survives missing-foot reset');
 }
 t=confirmed+181;const missing=high();missing.joints[`${side}_ankle`].confidence=.08;
 x=detector.update(missing,t);assert(!x.croppedHigh&&!x.event,'no inferred extension from missing observations');
 detector.reset();t+=33;assert(!detector.update(high(),t).croppedHigh,'hard reset clears proof');
 t+=116;assert(!detector.update(high(),t).croppedHigh,'stale first observation cannot corroborate');
 const clear=high();clear.joints[`${other}_ankle`].confidence=.95;
 assert(!croppedHighLegReservation(clear.joints,.60,.25),'ordinary reliable support uses established rule');
 const absent=high();absent.joints[`${other}_ankle`].confidence=.05;
 assert(!croppedHighLegReservation(absent.joints,.60,.25),'missing support is not evidence');
 const invalid=high();invalid.joints[`${other}_ankle`].confidence=NaN;
 assert(!croppedHighLegReservation(invalid.joints,.60,.25),'nonfinite support is not evidence');
 const low=high();low.joints[`${side}_knee`].raw.y=.69;
 assert(!croppedHighLegReservation(low.joints,.60,.25),'ordinary step does not reserve');
}
console.log('CROPPED HIGH LEG: 200 varied cadence/mirror cases, two observations, bounded foot loss, no inferred kicks, hard reset, ordinary steps passed.');
import {runPhase59KneeProofs} from './phase59-knee-proof';
runPhase59KneeProofs(assert);
import {runPhase60KneeProofs} from './phase60-knee-proof';
runPhase60KneeProofs(assert);
import {runPhase72Sweep} from './phase72-lateral-sweep-proof';
runPhase72Sweep(assert);
import {runPhase72SweepActual} from './phase72-lateral-sweep-actual-proof';
runPhase72SweepActual(assert);
import {runPhase72SweepRepeat} from './phase72-lateral-sweep-repeat-proof';
runPhase72SweepRepeat(assert);
import {runPhase72SweepSparse as runSparse1} from './phase72-lateral-sweep-sparse-1-proof';
import {runPhase72SweepSparse as runSparse2} from './phase72-lateral-sweep-sparse-2-proof';
runSparse1(assert);runSparse2(assert);

import {runPhase73Cadence} from './phase73-cadence-proof';
runPhase73Cadence(assert);

import {runPhase73ExtraCadence} from './phase73-extra-cadence-proof';
runPhase73ExtraCadence(assert);

import {runPhase73ReturnV43} from './phase73-v43-return-proof';
runPhase73ReturnV43(assert);
