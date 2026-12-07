import assert from 'node:assert/strict';
import { BodyRecognition, type BodyFrame } from '../src/games/fat-fighter/BodyRecognition';
import { JOINT_NAMES, type JointName, type Vec3 } from '../src/core/types';
import type { PoseSample } from '../src/core/runtime/HumanRuntime';

const v = (x: number,y: number,z=0): Vec3 => ({x,y,z});
type Patch = Partial<Record<JointName,Vec3>>;
const neutral: Patch = {
  nose:v(.53,.14,-.025), left_eye:v(.55,.128,0), right_eye:v(.50,.13,0),
  left_shoulder:v(.42,.30), right_shoulder:v(.58,.30),
  left_elbow:v(.40,.415), right_elbow:v(.60,.415),
  left_wrist:v(.44,.40), right_wrist:v(.56,.40),
  left_hip:v(.45,.55), right_hip:v(.55,.55),
  left_knee:v(.45,.72), right_knee:v(.55,.72),
  left_ankle:v(.45,.90), right_ankle:v(.55,.90),
  left_heel:v(.45,.92), right_heel:v(.55,.92), left_foot:v(.45,.93), right_foot:v(.55,.93)
};

type Replay = ReturnType<typeof stream>;
type Case = { name:string; run:(sim:Replay)=>void };
function equalEvents(r:Replay, ...names:string[]) { assert.deepEqual(r.actions, names); }
function stream(i:number) {
  const detector = new BodyRecognition();
  let time = 510, frame = 0;
  const speed = [16, 24, 33, 48, 62][i%5];
  const scale = [.82,.92,1,1.06][Math.floor(i/5)];
  const dx = (i%4-1.5)*.024, dy = (i%3-1)*.012;
  const actions:string[] = [], outputs:BodyFrame[] = [];
  function feed(patch:Patch={}, hidden: JointName[]=[], delay=speed) {
    time += delay;
    const joints = Object.fromEntries(JOINT_NAMES.map((n, j) => {
      const pt = patch[n] ?? neutral[n] ?? v(.5,.5);
      const jitter = Math.sin(frame*1.77+j*.8)*.0008;
      return [n,{ raw:{x:.50+(pt.x-.50)*scale+dx+jitter, y:.50+(pt.y-.50)*scale+dy-jitter, z:pt.z*scale+jitter},
        confidence:hidden.includes(n)? .04 : .92 }];
    })) as PoseSample['joints'];
    const result = detector.update({source:'fixture', frame:frame++, timestamp:time, joints},time);
    outputs.push(result);
    for (const e of result.events) actions.push(e.name==='dodge' ? 'dodge:'+e.payload.direction : e.name);
    return result;
  }
  function hold(ms: number, p:Patch={}, hidden:JointName[]=[]){ for(let t=0;t<ms;t+=speed) feed(p, hidden); }
  function clear() { actions.length = outputs.length = 0; }
  hold(570);
  assert.equal(outputs.at(-1)?.legs,'ready');
  equalEvents({ actions } as Replay);
  clear();
  return {feed,hold,actions,outputs,clear, speed, lose(ms:number){ return detector.update(null,time+=ms); }};
}
const sides = ['left','right'] as const;
type Side = typeof sides[number];
const lift = (side:Side, extend:boolean):Patch => {
  const x=side==='left'?.45:.55;
  return { [side+'_knee']:v(x,.62,-.035), [side+'_ankle']:v(x,extend?.75:.78,extend?-.165:-.014),
    [side+'_heel']:v(x,.79,-.025), [side+'_foot']:v(x,.81,-.03) };
};
const whole = (dy:number, noseExtra=0):Patch => Object.fromEntries(Object.entries(neutral).map(
  ([key,pt])=>[key,v(pt.x,pt.y+dy+(key==='nose'?noseExtra:0),pt.z)]));
const guard:Patch = {left_wrist:v(.466,.19),right_wrist:v(.542,.19)};
const away:Patch = {left_eye:v(.47,.13,.12),right_eye:v(.49,.13,.10),nose:v(.48,.15,.16)};
const cases:Case[] = [];
function sideCases(name:string, run:(r:Replay,s:Side)=>void) {
  for(const s of sides) cases.push({name:name+' '+s, run:r=>run(r,s)});
}
sideCases('直拳', (r,s) => {
  const x=s==='left'?.41:.59;
  for (const z of [-.15,-.31,-.50]) r.feed({[s+'_wrist']:v(x,.33,z)});
  equalEvents(r,'punch_'+s);
});
sideCases('上勾拳', (r,s) => {
  const x=s==='left'?.44:.56;
  for(const y of [.26,.12,.052]) r.feed({[s+'_wrist']:v(x,y)});
  equalEvents(r,'uppercut_'+s);
});
sideCases('摆拳', (r,s) => {
  const x=s==='left'?.44:.56, d=s==='left'?1:-1;
  for(const i of [1,2,3]) r.feed({[s+'_wrist']:v(x+d*i*.052,.37)});
  equalEvents(r,'hook_'+s);
});
cases.push({name:'双手前推',run:r=>{
  for(const z of [-.15,-.30,-.45]) r.feed({left_wrist:v(.45,.39,z),right_wrist:v(.55,.39,z)});
  equalEvents(r,'stab');
}});
sideCases('前踢', (r,s) => {
  r.hold(65,lift(s,false)); r.hold(750,lift(s,true)); equalEvents(r,'kick_'+s);
});
sideCases('抬膝', (r,s) => { r.hold(630,lift(s,false)); equalEvents(r,'knee_'+s); });
sideCases('镜像侧闪', (r,s) => {
  const sign = s==='left'?1:-1;
  for(const i of [1,2,3]) r.feed({nose:v(.53+sign*i*.062,.14,-.025)});
  equalEvents(r,'dodge:'+s);
});
cases.push(
  {name:'跳跃闪避',run:r=>{for(const i of [1,2,3])r.feed(whole(-i*.034));equalEvents(r,'jump');}},
  {name:'下蹲闪避',run:r=>{for(const i of [1,2,3])r.feed(whole(i*.024,i*.031));equalEvents(r,'dodge:down');}},
  {name:'举手格挡后松开',run:r=>{r.hold(640,guard);assert(r.outputs.some(p=>p.guard));r.hold(500);assert(!r.outputs.at(-1)?.guard);equalEvents(r,'block');}},
  {name:'站着不动',run:r=>{r.hold(1700);equalEvents(r);}},
  {name:'脚出画不出腿',run:r=>{r.hold(650,lift('left',true),['left_heel','left_foot','left_ankle']);assert.equal(r.outputs.at(-1)?.legs,'feet');equalEvents(r);}},
  {name:'单手腕遮挡不出拳',run:r=>{r.hold(500,{left_wrist:v(.40,.22,-.41)},['left_wrist']);r.hold(400);equalEvents(r);}},
  {name:'背对摄像头不攻击',run:r=>{r.hold(650,{...away,left_wrist:v(.30,.20,-.41)});assert(r.outputs.every(f=>!f.visible));equalEvents(r);}},
  {name:'镜头恢复时腿还抬着，不补发',run:r=>{assert(!r.lose(420).ready);r.hold(550,lift('right',true));assert.equal(r.outputs.at(-1)?.legs,'stand');equalEvents(r);}},
  {name:'深度噪声不出腿',run:r=>{r.hold(650,{right_ankle:v(.55,.90,-.20)});equalEvents(r);}},
  {name:'原地小步不出腿',run:r=>{for(const s of sides){ const x=s==='left'?.45:.55;r.hold(190,{[s+'_knee']:v(x,.697,-.01),[s+'_ankle']:v(x,.852,-.015)});r.hold(150); }equalEvents(r);}},
  {name:'腿招期间手臂甩动不额外击中',run:r=>{r.hold(100,lift('left',true));r.hold(250,{...lift('left',true),right_wrist:v(.66,.27,-.39)});equalEvents(r,'kick_left');}}
);
let failures = 0;
const failed = new Map<string,string>();
for(let i=0;i<20;i++){
  let ok = 0;
  for(const test of cases){
    try{test.run(stream(i));ok++;}
    catch(error){failures++;if(!failed.has(test.name)) failed.set(test.name, '第 '+(i+1)+' 轮 / '+String(error));}
  }
  console.log(`MOTION_MATRIX ${i+1}/20: ${ok}/${cases.length}`);
}
for (const [name,error] of failed) console.error(name,error);
assert.equal(failures,0);
console.log('MOTION_CASES', JSON.stringify(cases.map(c=>c.name)));
console.log('MOTION_SUMMARY', 20*cases.length);

// A long hold after a fired dodge must not re-center the baseline and turn
// the return motion into a dodge in the opposite direction.
for(const side of sides) for(let i=0;i<20;i++){
  const r=stream(i), sign=side==='left'?1:-1;
  const pose=(n:number):Patch=>({nose:v(.53+sign*n*.062,.14,-.025)});
  for(const n of [1,2,3])r.feed(pose(n));
  r.hold(920,pose(3));
  for(const n of [2,1,0])r.feed(pose(n));
  r.hold(110);
  equalEvents(r,'dodge:'+side);
  for(const n of [1,2,3])r.feed(pose(-n));
  equalEvents(r,'dodge:'+side,'dodge:'+(side==='left'?'right':'left'));
}
console.log('SIDE_HOLD_RETURN: 40 held evades return to stance without generating an opposite evade; the next intentional evade still works.');
