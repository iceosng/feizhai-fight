import assert from 'node:assert/strict';
import {ProjectedArmTracker,type ProjectedCandidate} from '../src/games/fat-fighter/ProjectedArmTracker';
import {ProjectedPersonalModel} from '../src/games/fat-fighter/ProjectedPersonalModel';
import {frameSample,syntheticReplay} from '../src/games/fat-fighter/PoseReplays';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import type {JointName} from '../src/core/types';
type Side='left'|'right';
const base=syntheticReplay('upper').frames[0];
function sample(t:number,left:number,right:number,raise=0,hidden?:Side):PoseSample{
 const s=frameSample(base,0,4/3)!;s.timestamp=t;
 const p=(name:JointName,x:number,y:number,confidence=.99)=>{s.joints[name]={raw:{x,y,z:0},confidence};};
 p('nose',.5,.20);p('left_shoulder',.65,.40);p('right_shoulder',.35,.40);
 p('left_wrist',.57-left,.30-raise,hidden==='left'?0:.99);
 p('right_wrist',.43+right,.30-raise,hidden==='right'?0:.99);
 p('left_elbow',.69-left*.45,.51-raise*.5,hidden==='left'?0:.99);
 p('right_elbow',.31+right*.45,.51-raise*.5,hidden==='right'?0:.99);
 return s;
}
function sequence(side:Side,hideOther=false){
 const tracker=new ProjectedArmTracker();let t=0;const hits:ProjectedCandidate[]=[];
 const feed=(x=0,raise=0,hidden?:Side)=>{
   t+=33;const s=sample(t,side==='left'?x:0,side==='right'?x:0,raise,hidden);
   hits.push(...tracker.update(s,t));assert.deepEqual(tracker.update(s,t),[],'duplicated clock must not fire');
 };
 const other=hideOther?(side==='left'?'right':'left'):undefined;
 for(let i=0;i<15;i++)feed(0,0,other);
 for(let repeat=0;repeat<2;repeat++){
   for(const x of [.07,.15,.24,.32,.32,.24,.15,.07,0])feed(x,0,other);
   for(let i=0;i<9;i++)feed(0,0,other);
 }
 assert.equal(hits.length,2,`${side} distinct excursions`);
 assert(hits.every(h=>h.side===side&&h.at>=h.peakAt&&h.features.every(Number.isFinite)));
 return hits;
}
for(const side of ['left','right'] as const){sequence(side);sequence(side,true);}
{
 const tracker=new ProjectedArmTracker();let t=0;
 const feed=(x:number,y:number)=>tracker.update(sample(t+=33,x,x,y),t);
 for(let i=0;i<15;i++)assert.deepEqual(feed(0,0),[]);
 for(let cycle=0;cycle<15;cycle++){
   for(const y of [.03,.10,.18,.25,.25,.18,.10,.03,0])assert.deepEqual(feed(0,y),[],'bilateral guard lift cannot create an arm strike candidate');
   for(let i=0;i<10;i++)assert.deepEqual(feed(0,0),[]);
 }
}
{
 const tracker=new ProjectedArmTracker();let t=0;
 for(let i=0;i<15;i++)tracker.update(sample(t+=33,0,0),t);
 // Lose one arm during a motion. The old path is discarded and recovery
 // with an outstretched hand must not produce an attack candidate.
 for(const x of [.07,.15,.24])tracker.update(sample(t+=33,x,0),t);
 assert.deepEqual(tracker.update(sample(t+=33,.32,0,0,'left'),t),[]);
 for(let i=0;i<18;i++)assert.deepEqual(tracker.update(sample(t+=33,.32,0),t),[]);
 const stale=sample(t-100,0,0);
 for(let i=0;i<10;i++)assert.deepEqual(tracker.update(stale,t+=33),[]);
 for(let i=0;i<15;i++)assert.deepEqual(tracker.update(sample(t+=33,.32,0),t),[]);
 assert.deepEqual(tracker.update(null,t+=200),[]);
 for(let i=0;i<10;i++)assert.deepEqual(tracker.update(sample(t+=33,.32,0),t),[]);
}
{
 const m=new ProjectedPersonalModel();const f=(v:number)=>Array(17).fill(v);
 const c:ProjectedCandidate={side:'left',at:100,peakAt:50,startAt:0,features:f(.01),travel:.8,speed:5,sizeObserved:true};
 assert.equal(m.predict(c),undefined);
 for(const x of [0,.02])assert(m.add('left','punch',f(x)));
 assert.equal(m.predict(c),undefined);
 for(const x of [1,1.03])assert(m.add('left','hook',f(x)));
 for(const x of [2,2.03])assert(m.add('left','none',f(x)));
 assert.equal(m.predict(c),'punch');
 assert.equal(m.predict({...c,features:f(2)}),'none');
 assert.equal(m.predict({...c,side:'right'}),undefined);
 assert.equal(m.predict({...c,features:f(50)}),undefined);
 const missing=f(.01);missing[8]=999;
 assert.equal(m.predict({...c,features:missing,sizeObserved:false}),'punch','missing hand tip does not create a false distance');
 assert(!m.add('left','hook',f(NaN)));
 m.clear();assert.equal(m.predict(c),undefined);
}
console.log('PROJECTED TRACKER: two repeated motions per side, independent visible arm, bilateral raise veto, occlusion, stale frames, safe rewarm, optional tip missing, calibrated model rejection. Experimental candidate tests; not real accuracy.');
