// Actual previously recorded landmark fixtures, never synthetic data.
// Split disjoint chronological excerpts before feeding the exact UI session.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PersonalCalibrationSession} from '../../src/games/fat-fighter/PersonalCalibrationSession';
import {encodePoints,encodeHandIndex,decodeReplay,syntheticReplay,type PoseReplay,type ActionAnnotation} from '../../src/games/fat-fighter/PoseReplays';
import type {PoseSample} from '../../src/core/runtime/HumanRuntime';
const folder=process.argv[2]??'video-replay-results';
const cases=JSON.parse(readFileSync('scripts/real-video/keyboard-warrior-fixture-manifest.json','utf8')).cases.filter((c:any)=>c.profile==='upper');
const session=new PersonalCalibrationSession(),train:PoseReplay[]=[],test:PoseReplay[]=[];
for(const c of cases){
 const data=JSON.parse(readFileSync(join(folder,c.trace),'utf8'));
 const end=data.frames.at(-1).t;
 const cut=c.events.length?c.events[1].end_ms+300:end/2;
 for(const training of [true,false]){
  const rows=data.frames.filter((r:any)=>training?r.t<=cut:r.t>cut);
  const first=rows[0].t;
  const marks=(training?c.events.slice(0,2):c.events.slice(2)).map((e:any)=>({action:e.name,at:(e.start_ms+350)-first})) as ActionAnnotation[];
  const replay:PoseReplay={format:'feizhai-body-compare',version:1,kind:'camera',profile:'upper',width:data.width,height:data.height,expected:'none',annotations:marks,reviewedAllAttacks:!!marks.length,reviewedNoAttack:!marks.length,
    frames:rows.map((r:any,i:number)=>{
       const sample:PoseSample|null=r.joints?{source:'recorded',frame:i,timestamp:r.t,joints:r.joints,handIndex:r.handIndex,worldJoints:r.world}:null;
       return {t:r.t-first,ms:0,fresh:true,failed:false,points:encodePoints(sample),worldPoints:encodePoints(sample,true),handIndexPoints:encodeHandIndex(sample)};
    })};
  (training?train:test).push(decodeReplay(JSON.stringify(replay)));
 }
}
assert.throws(()=>session.train(syntheticReplay('upper')),/真人/);
assert.throws(()=>session.train({...train[0],reviewedAllAttacks:false,reviewedNoAttack:false}),/确认/);
assert.throws(()=>session.train({...train[0],profile:'full'}),/上半身/);
assert.throws(()=>session.train({...train[0],annotations:[{action:'stab',at:100}],reviewedAllAttacks:true}),/其他攻击/);
assert.throws(()=>session.evaluate(test[0]),/先训练/);
for(const clip of train)session.train(clip);
assert(session.summary.ready);
const oldSummary=session.summary;
assert.throws(()=>session.train({...train[0],expected:'hook_right'}),/已经用于/);
const excerpt={...train[0],frames:train[0].frames.slice(10,80).map(f=>({...f,t:f.t-train[0].frames[10].t})),annotations:[],reviewedAllAttacks:false,reviewedNoAttack:true};
assert.throws(()=>session.evaluate(excerpt),/已经用于/);
assert.deepEqual(session.summary,oldSummary);
console.log(JSON.stringify(session.summary,null,2));
for(const clip of test)session.evaluate(clip);
assert(session.summary.locked);
assert.throws(()=>session.train(test[0]),/冻结/);
assert.throws(()=>session.evaluate({...test[0],expected:'hook_left'}),/已经用于/);
assert.deepEqual([session.report().model.tp,session.report().model.fp,session.report().model.fn],[16,1,7]);
assert.equal(session.report().negativePassed,4);
assert.equal(session.report().model.f1,.8);
console.log('Guardrails passed: no synthetic/full/unreviewed/unsupported clips, no evaluation before training, no duplicate or overlapping excerpt, frozen model, no repeated test.');
console.log(JSON.stringify(session.report(),null,2));
console.log('Replay validation: disjoint excerpts from the same previously studied person, not independent population accuracy.');
