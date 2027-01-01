import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { Euler, Quaternion, Vector3 } from 'three';
import { BodyPosePipeline } from '../src/games/fat-fighter/BodyPosePipeline';
import { BodyFootwork } from '../src/games/fat-fighter/BodyFootwork';
import type { PoseProfile } from '../src/games/fat-fighter/PoseProfile';
import { LiveBody } from '../src/games/fat-fighter/fighters/LiveBody';
import { createBoxer } from '../src/games/fat-fighter/characters/BoxerModel';
import { PlayerFighter } from '../src/games/fat-fighter/fighters/PlayerFighter';
import { Combat, type HealthChange } from '../src/games/fat-fighter/Combat';
import { CAMPAIGN } from '../src/games/fat-fighter/Campaign';
import { hitZone } from '../src/games/fat-fighter/attackMoves';
import { JOINT_NAMES, type JointName, type GameEvent } from '../src/core/types';
import type { PoseSample } from '../src/core/runtime/HumanRuntime';

type P = [number,number,number?];
type Patch = Partial<Record<JointName,P>>;
type Side = 'left'|'right';
type Kind = 'punch'|'hook'|'uppercut'|'kick'|'knee'|'slash'|'push'|'slip'|'duck'|'jump'|'guard'|
  'idle'|'wrist-hidden'|'foot-hidden'|'turn'|'drop-held'|'walk'|'depth-only'|'alternating'|'lost-glove'|'stale-frame'|'opposite-return'|'walk-shift'|'arms-while-cropped'|'hidden-elbow'|'lost-guard'|'resume-glove'|'midair-no-legs'|'wide-cover'|'stale-after-hit';
type Case = {name:string; kind:Kind; side?:Side; expected?:string; damage?:number; supplemental?:boolean; alternate?:boolean; only?:PoseProfile};
const todos:Case[]=[];
const sides=['left','right'] as const;
for(const [kind,label,damage] of [['punch','直拳',8],['hook','摆拳',14],['uppercut','上勾拳',16],
  ['kick','前踢',16],['knee','抬膝',14],['slash','斜挥',18],['slip','侧闪',0]] as const){
  for(const side of sides)todos.push({kind,side,damage,name:(side==='left'?'左':'右')+label,
    expected:kind==='slip'?'dodge:'+side:kind+'_'+side,supplemental:kind==='slash'});
}
todos.push({kind:'push',name:'双手前推',expected:'stab',damage:15},
  {kind:'duck',name:'下蹲闪避',expected:'dodge:down'}, {kind:'jump',name:'跳跃闪避',expected:'jump'},
  {kind:'guard',name:'举手格挡',expected:'block'},
  {kind:'idle',name:'静止与轻微抖动'}, {kind:'wrist-hidden',name:'出拳手腕被挡'},
  {kind:'foot-hidden',name:'踢脚出画'}, {kind:'turn',name:'背对镜头'},
  {kind:'drop-held',name:'跟踪丢失后仍抬腿'}, {kind:'walk',name:'轻微原地踏步'}, {kind:'depth-only',name:'脚深度突变'},
  {kind:'alternating',name:'左右动作连续切换',alternate:true});
for(const side of sides){
  todos.push({name:(side==='left'?'左':'右')+'体感走位',kind:'walk-shift',side,only:'full'});
  todos.push({name:(side==='left'?'左':'右')+'甩开后回中不反向闪',kind:'opposite-return',side,expected:'dodge:'+side,damage:0});
  todos.push({name:(side==='left'?'左':'右')+'肩腕在画面、腿脚被裁',kind:'arms-while-cropped',side,expected:'punch_'+side,damage:8});
}
todos.push({name:'镜头掉线恢复时拳还伸着',kind:'lost-glove'},
  {name:'重复与倒序帧重复发送',kind:'stale-frame'},
  {name:'半身手肘遮挡不该出拳',kind:'hidden-elbow',only:'upper'},
  {name:'格挡时一只手腕出画',kind:'lost-guard',expected:'block'},
  {name:'恢复后先收拳再出拳',kind:'resume-glove',expected:'punch_left',side:'left',damage:8},
  {name:'出拳后重复帧不补刀',kind:'stale-after-hit',expected:'punch_right',side:'right',damage:8},
  {name:'只抬头和双肩不算跳',kind:'midair-no-legs'},
  {name:'两手举宽再收拢不串拳',kind:'wide-cover',expected:'block'});
const profile:PoseProfile=process.env.BODY_RANDOM_MODE==='upper'?'upper':'full';
const relevant=todos.filter(c=>!c.only||c.only===profile).map(c=>{
  if(profile==='full')return c;
  if(c.kind==='arms-while-cropped')return {...c,name:c.name+'（腰也在画面外）'};
  if(c.kind==='kick'||c.kind==='knee'||c.kind==='jump')return {...c,name:c.name+'（禁止腿招/跳跃）',expected:undefined,damage:undefined};
  return c;
});
const neutral:Record<string,P>={
  nose:[.51,.14,-.026],left_eye:[.54,.128,0],right_eye:[.49,.13,0],
  left_shoulder:[.58,.30],right_shoulder:[.42,.30],left_hip:[.55,.55],right_hip:[.45,.55],
  left_elbow:[.60,.415],right_elbow:[.40,.415],left_wrist:[.56,.40],right_wrist:[.44,.40],
  left_knee:[.55,.72],right_knee:[.45,.72],left_ankle:[.55,.90],right_ankle:[.45,.90],
  left_heel:[.55,.92],right_heel:[.45,.92],left_foot:[.55,.93],right_foot:[.45,.93]
};
const master = Number(process.env.BODY_SEED ?? 0x51a930);
function randSeed(seed:number) {
  return ()=>{ seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);
    t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296; };
}

const rig=createBoxer('player'), fighter=new PlayerFighter();
const changes:HealthChange[]=[];
let guarded=0, missed=0, parried=0;
const noop=()=>{};
const engine=new Combat({
  onHealthChange:e=>changes.push(e),onPlayerDamage:noop,onNpcDamage:noop,onPlayerDodge:noop,onPlayerBlock:()=>guarded++,
  onNpcTelegraph:noop,onNpcStrike:noop,onNpcInterrupted:noop,onNpcAttackLand:noop,onNpcMiss:()=>missed++,
  onPlayerParry:()=>parried++,onCombo:noop,onKO:noop,onDialogue:noop
});
engine.setBodyMode(true);
const params = (rand:()=>number, harsh:boolean) => {
  const between = (a:number,b:number)=>a+(b-a)*rand();
  const scale = between(harsh?.74:.83,harsh?1.10:1.06);
  return {scale,dx:between(-.036,.036),dy:between(-.020,.015),noise:between(.00035,harsh?.007:.0025),
    dt:between(harsh?41:20,harsh?72:38),drop:harsh?between(.07,.24):between(0,.035),jitter:harsh?.28:.17,
    action:between(harsh?.62:.89,harsh?1.14:1.09),aspect:between(1.22,1.84),confidence:harsh?.78:.91,
    yaw:between(harsh?-.115:-.058,harsh?.115:.058),limbs:between(harsh?.86:.94,harsh?1.11:1.06)};
};
function replay(c:Case, seed:number, harsh:boolean) {
  const rand=randSeed(seed), p=params(rand,harsh), body=new BodyPosePipeline(profile), live=new LiveBody();
  const events:GameEvent[]=[];
  const guardTrace:{at:number;held:boolean}[]=[];
  const frameSamples:{sample:PoseSample|null;dt:number;legs:boolean}[]=[];
  let frame=0, time=500, priorGuard=false, finite=true, posed=0, motion=false, maxRedirect=0;
  let origin: number[]=[];
  let move: number[]=[];
  let previousSample:PoseSample|null=null;
  // The fixture is deliberately yawed .78 rad. For lateral dodge follow,
  // measure position and roll in the same local frame as the tracked body,
  // not world X/roll (those depend on the arena camera angle).
  const fixtureYaw=.78, inverseHeading=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),-fixtureYaw);
  const relativeRotation=new Quaternion(), relativeEuler=new Euler(0,0,0,'YXZ'), localPosition=new Vector3();
  const pointArray=()=>[
    ...rig.root.position.toArray(), ...rig.head.rotation.toArray().slice(0,3) as number[],
    ...rig.gloves.flatMap(g=>g.position.toArray()),...rig.feet.flatMap(f=>f.position.toArray()), rig.root.rotation.z,
    localPosition.copy(rig.root.position).applyQuaternion(inverseHeading).x,
    relativeEuler.setFromQuaternion(relativeRotation.copy(rig.root.quaternion).premultiply(inverseHeading),'YXZ').z
  ];
  const tracking = (sample:PoseSample|null, dt:number) => {
    const out=body.step(sample,time);
    move.push(out.walk);
    if(process.env.BODY_TRACE&&seed===Number(process.env.BODY_TRACE)&&sample)
      console.dir({t:Math.round(time),ready:out.ready,v:out.visible,g:out.guard,e:out.events.map(e=>e.name),
        hands:[sample.joints.left_wrist.raw.y,sample.joints.right_wrist.raw.y],
        shoulders:[sample.joints.left_shoulder.raw.y,sample.joints.right_shoulder.raw.y]}, {breakLength:200});
    if(sample)previousSample=sample;
    for(const event of out.events)events.push(event);
    if(out.guard!==priorGuard)guardTrace.push({at:time,held:out.guard});
    priorGuard=out.guard;
    const state={sample:out.pose,dt:dt/1000,legs:out.legs==='ready'};
    frameSamples.push(state);
    live.observe(state.sample,p.aspect,state.legs);
    // Restore the neutral rig each render, as PlayerFighter does before applying the visual layer.
    rig.root.position.set(-1.65,0,0);rig.root.rotation.set(0,.78,0);
    rig.head.rotation.set(0,0,0);
    for(let i=0;i<2;i++){
      rig.gloves[i].position.copy(rig.gloveRest[i]);rig.gloves[i].rotation.set(0,0,0);
      rig.legs[i].rotation.set(0,0,0);rig.legs[i].scale.setScalar(1);
      rig.feet[i].position.copy(rig.footRest[i]);rig.feet[i].rotation.set(0,0,0);
      rig.attackShins[i].visible=false;
    }
    const w=live.apply(rig,state.dt,-1.65,.78,0,0,[1,1,1]);
    if(w>.9)posed++;
    const pts=pointArray();
    finite &&= pts.every(Number.isFinite) && rig.legs.every(l=>Number.isFinite(l.scale.y));
    if(origin.length && w>.75){
      const indices=c.kind==='kick'||c.kind==='knee'?[12,13,14,15,16,17]:c.kind==='duck'||c.kind==='jump'?[1]:
        // A held dodge shifts/leans the torso, not necessarily the gloves.
        c.kind==='opposite-return'?[19,20]:c.kind==='slip'?[0,3,4,5]:[6,7,8,9,10,11];
      maxRedirect=Math.max(maxRedirect,...indices.map(i=>Math.abs(pts[i]-origin[i])));
      motion ||= maxRedirect>(c.kind==='slip'?.085:.065);
    }
    return out;
  };
  const feed=(patch:Patch={},hidden:JointName[]=[],dt=p.dt,none=false)=>{
    time+=dt;
    if(none)return tracking(null,dt);
    const joints=Object.fromEntries(JOINT_NAMES.map(n=>{
      const [x,y,z=0]=neutral[n]??[.5,.5];
      const [u,w,d=0]=patch[n]??[x,y,z];
      const noise=()=>p.noise*(rand()*2-1);
      const flex=/_wrist|_ankle|_elbow|_knee/.test(n)?p.limbs:1;
      return [n,{raw:{x:.5+(x-.5+(u-x)*p.action*flex)*p.scale+p.dx+noise(),
        y:.5+(y-.5+(w-y)*p.action*flex)*p.scale+p.dy+noise(),
        z:(z+(d-z)*p.action)*p.scale+p.yaw*(x-.5)+noise()},
        confidence:hidden.includes(n)||profile==='upper'&&seed%3!==0&&/_(hip|knee|ankle|foot|heel)$/.test(n)? .06 : Math.min(.99,p.confidence+rand()*.10)}];
    })) as PoseSample['joints'];
    return tracking({source:'seeded-motion',frame:frame++,timestamp:time,joints},dt);
  };
  function hold(ms:number,patch:Patch={},hidden:JointName[]=[]){
    const end=time+ms;
    while(time<end)feed(patch,hidden,p.dt*(1+(rand()*2-1)*p.jitter)*(rand()<p.drop?2:1));
  }
  function path(poses:Patch[],hidden:JointName[]=[]){
    for(const sample of poses){
      feed(sample,hidden,p.dt*(1+(rand()*2-1)*p.jitter)*(rand()<p.drop?1.85:1));
    }
  }
  function pose(side:Side, kind:'punch'|'hook'|'uppercut'|'slash'){
    const [x]=neutral[side+'_wrist'], sign=side==='left'?-1:1;
    if(kind==='punch')return [1,2,3].map(i=>({[side+'_wrist']:[x-sign*.015,.35,-.155*i],
      [side+'_elbow']:[x-sign*.028,.413,-.047*i]} as Patch));
    if(kind==='uppercut')return [.25,.116,.055].map((y,i)=>({[side+'_wrist']:[x,y,0],
      [side+'_elbow']:[x-sign*.052,.397-i*.043,-.012]} as Patch));
    if(kind==='hook')return [1,2,3].map(i=>({[side+'_wrist']:[x+sign*i*.052,.368,0],
      [side+'_elbow']:[x+sign*i*.017,.404,-.024]} as Patch));
    return [0,1,2,3,4,5].map(i=>({[side+'_wrist']:[x-sign*(.14-i*.079),.20+i*.078,.03],
      [side+'_elbow']:[x-sign*(.1-i*.038),.28+i*.035,0]} as Patch));
  }
  const shift=(dy:number,nose=0,slide=0):Patch=>Object.fromEntries(Object.entries(neutral)
    .map(([k,[x,y,z]])=>[k,[x+slide,y+dy+(k==='nose'?nose:0),z]]));
  const lift=(side:Side,extend:boolean):Patch=>{
    const [x]=neutral[side+'_knee'];
    return {[side+'_knee']:[x,.62,-.035],[side+'_ankle']:[x,extend?.749:.776,extend?-.164:-.014],
      [side+'_heel']:[x,.79,-.03],[side+'_foot']:[x,.81,-.03]};
  };
  hold(620+rand()*180);
  origin=pointArray();
  events.length=0;guardTrace.length=0;motion=false;move=[];
  const startAt=frameSamples.length;
  const side=c.side??(rand()<.5?'left':'right');
  switch(c.kind){
    case 'punch':case 'hook':case 'uppercut':path(pose(side,c.kind));break;
    case 'slash': {
      const [x]=neutral[side+'_wrist'], sign=side==='left'?-1:1;
      // Ready the arm gradually first. Test the diagonal, not the transition
      // from resting hands to an abruptly raised arm.
      const prep:Patch={[side+'_wrist']:[x-sign*.145,.159,0],[side+'_elbow']:[x-sign*.09,.254,0]};
      for(let i=1;i<=18;i++){
        const t=i/18;
        const patch:Patch=Object.fromEntries(Object.entries(prep).map(([k,[u,w,d=0]])=>{
          const [nx,ny,nz=0]=neutral[k];return [k,[nx+(u-nx)*t,ny+(w-ny)*t,nz+(d-nz)*t]];
        }));
        feed(patch,[],p.dt);
      }
      hold(240,prep);
      events.length=0;
      path([1,2,3,4,5].map(i=>({[side+'_wrist']:[x-sign*(.145-i*.064),.159+i*.085,0],
        [side+'_elbow']:[x-sign*(.09-i*.033),.254+i*.034,0]})));
      break;
    }
    case 'push':path([1,2,3].map(i=>({left_wrist:[.55,.39,-.15*i],right_wrist:[.45,.39,-.15*i],
      left_elbow:[.592,.421,-.045*i],right_elbow:[.408,.421,-.045*i]})));break;
    case 'kick':hold(56+rand()*45,lift(side,false));hold(390+rand()*170,lift(side,true));break;
    case 'knee':hold(455+rand()*215,lift(side,false));break;
    case 'slip':{const sign=side==='left'?1:-1;
      path([1,2,3].map(i=>({...shift(0,0,sign*i*.025),nose:[.51+sign*i*.062,.14,-.026]})));break;}
    case 'duck':path([1,2,3].map(i=>Object.fromEntries(Object.entries(neutral)
      .map(([k,[x,y,z=0]])=>{
        if(/ankle|heel|foot/.test(k))return [k,[x,y,z]]; // feet stay planted
        if(/knee/.test(k))return [k,[x,y+i*.012,z-i*.016]];
        return [k,[x,y+i*(k==='nose'?.055:.029),z]];
      }))));break;
    case 'jump':path([1,2,3].map(i=>shift(-i*.034)));break;
    case 'guard':hold(480+rand()*250,{left_wrist:[.543,.19],right_wrist:[.462,.19],
      left_elbow:[.60,.368],right_elbow:[.40,.368]});break;
    case 'idle':hold(950+rand()*300);break;
    case 'wrist-hidden':path(pose(side,'punch'),[`${side}_wrist`]);break;
    case 'foot-hidden':hold(520,lift(side,true),[`${side}_ankle`,`${side}_heel`,`${side}_foot`]);break;
    case 'turn':hold(520,{left_eye:[.47,.13,.12],right_eye:[.50,.13,.10],nose:[.48,.15,.17],
      [side+'_wrist']:[side==='left'?.63:.37,.31,-.45]});break;
    case 'drop-held':feed({},[],420+rand()*180,true);hold(580,lift(side,true));break;
    case 'depth-only':hold(560,{[side+'_ankle']:[neutral[side+'_ankle'][0],.90,-.21]});break;
    case 'walk':for(const s of sides){
      const [x]=neutral[s+'_ankle'];
      hold(182,{[s+'_knee']:[x,.700,-.01],[s+'_ankle']:[x,.852,-.013]});hold(190);
    }break;
    case 'opposite-return':{
      const sign=side==='left'?1:-1;
      const slip=(i:number):Patch=>({...shift(0,0,sign*i*.025),nose:[.51+sign*i*.068,.14,-.026]});
      path([slip(1),slip(2),slip(3)]);hold(980,slip(3));path([slip(2),slip(1),slip(0)]);hold(340);
      break;
    }
    case 'walk-shift':{
      const sign=side==='left'?1:-1;
      for(let i=1;i<=32;i++)feed(shift(0,0,sign*i*.0037),[],40);
      hold(640,shift(0,0,sign*.1184));hold(460);
      break;
    }
    case 'arms-while-cropped':{
      const hidden=JOINT_NAMES.filter(k=>/_(knee|ankle|foot|heel)$/.test(k)||profile==='upper'&&k.endsWith('_hip'));
      hold(250,{},hidden);path(pose(side,'punch'),hidden);break;
    }
    case 'wide-cover':{
      const wide:Patch={left_wrist:[.71,.17],right_wrist:[.29,.17],left_elbow:[.64,.30],right_elbow:[.36,.30]};
      hold(500,wide);
      hold(720,{left_wrist:[.526,.172],right_wrist:[.478,.172],left_elbow:[.59,.32],right_elbow:[.41,.32]});break;
    }
    case 'midair-no-legs':{
      path([1,2,3].map(i=>Object.fromEntries(Object.entries(neutral).map(([k,[x,y,z=0]])=>
        [k,[x,y-(/_(hip|knee|ankle|heel|foot)$/.test(k)?0:i*.036),z]]))));
      break;
    }
    case 'stale-after-hit':{
      path(pose(side,'punch'));
      if(!previousSample)throw new Error('fixture missing frame after punch');
      const stale=previousSample;
      for(let t=0;t<10;t++){time+=36;tracking(stale,36);}
      hold(400);break;
    }
    case 'resume-glove':
    case 'lost-glove':{
      const [x]=neutral[side+'_wrist'];
      feed({},[],480+rand()*210,true);hold(650,{[side+'_wrist']:[x,.34,-.42]});
      hold(500);if(c.kind==='resume-glove')path(pose(side,'punch'));break;
    }
    case 'stale-frame':{
      if(!previousSample)throw new Error('fixture missing a neutral pose');
      const stale=previousSample,name=`${side}_wrist` as JointName;
      const sample={...stale,joints:{...stale.joints,[name]:{confidence:.99,raw:{x:.50,y:.24,z:-.80}}}};
      for(let i=0;i<10;i++){
        time+=36;tracking(i%2?sample:{...sample,timestamp:stale.timestamp-1},36);
      }
      hold(570);break;
    }
    case 'hidden-elbow':path(pose(side,'punch'),[`${side}_elbow`]);break;
    case 'lost-guard':{
      const guard:Patch={left_wrist:[.543,.19],right_wrist:[.462,.19],left_elbow:[.60,.368],right_elbow:[.40,.368]};
      hold(720,guard);hold(340,guard,[`${side}_wrist`]);hold(200);break;
    }
    case 'alternating':
      path(pose(side,'punch'));hold(500);path(pose(side==='left'?'right':'left','hook'));break;
  }
  const during=events.length;
  if(c.kind==='guard')hold(405);
  else if(!['turn','drop-held'].includes(c.kind))hold(280);
  const labels=events.map(e=>e.name==='dodge'?'dodge:'+e.payload.direction:e.name);
  const expected=c.alternate?['punch_'+side,'hook_'+(side==='left'?'right':'left')]:c.expected?[c.expected]:[];
  const recognition=labels.join(',')===expected.join(',') && (!['guard','lost-guard','wide-cover'].includes(c.kind)||guardTrace.some(g=>g.held)&&!priorGuard)
    &&(profile!=='upper'||move.every(x=>x===0))
    &&(c.kind!=='walk-shift'||move.includes(side==='left'?-1:1)&&!move.includes(side==='left'?1:-1)&&move.at(-1)===0);
  // Check retargeting separately from action names. For missing-input trials,
  // check only finite transforms, never expect hidden limbs to move.
  const follow = finite && (c.expected ? posed>1 && motion : true);
  let mappedDefense: boolean|null=null;
  let combat: boolean|null = null, independentCombat: boolean|null=null, actualDelta:number|null=null;
  if(c.expected&&(c.damage!==undefined||c.kind==='duck'||c.kind==='jump'||c.kind==='guard')){
    const direction=c.kind==='slip'||c.kind==='opposite-return'?side:'right';
    const stage={...CAMPAIGN[0],id:'fixture',beats:[{text:'测试',duration:1000,direction,recovery:1200,damage:10}]};
    const reset=()=>{engine.clearDefenseInput();engine.startRound(0,0,stage);changes.length=0;guarded=missed=parried=0;};
    reset();
    if(c.damage){
      const play=(event:GameEvent)=>{
        reset();fighter.reset();
        let clock=0, contacts=0, bad=false;
        const warm=frameSamples.slice(0,startAt);
        for(const f of warm){fighter.observeBody(f.sample,p.aspect,f.legs);fighter.update(f.dt,true);}
        if(!fighter.onAttack({...event,payload:{...event.payload,input:'body'}}))return {ok:false,delta:0};
        bad ||= fighter.update(.009,true)!==null || engine.npcHp!==stage.hp;
        const tail=frameSamples.slice(startAt);
        for(let i=0;clock<.94;i++){
          const f=tail[Math.min(i,tail.length-1)];
          fighter.observeBody(f.sample,p.aspect,f.legs);
          clock+=f.dt;
          const hit=fighter.update(f.dt,true);
          if(hit){
            contacts++;
            bad ||= !hit.point.toArray().every(Number.isFinite) || hit.event.name!==event.name;
            engine.onPlayerAttack(hit.event, Math.max(0,clock-hit.beforeFrameEnd)*1000);
          }
        }
        const delta=stage.hp-engine.npcHp;
        return {delta,ok:!bad&&contacts===1&&delta===c.damage&&changes.length===1&&changes[0].delta===-c.damage!&&
          hitZone(event.name)===hitZone(c.expected!)};
      };
      const actual=events.find(e=>e.name===c.expected);
      const fallback:GameEvent={name:c.expected!,type:'attack',timestamp:0,confidence:1,humanId:'controlled',payload:{}};
      const result=play(actual??fallback);
      independentCombat=result.ok;
      if(recognition&&actual){combat=result.ok;actualDelta=result.delta;}
    } else {
      const defend=(evt:GameEvent|undefined, held:boolean)=>{
        reset();engine.update(2000);
        const at=3000-(80+Math.floor(rand()*155));
        if(c.kind==='guard'){
          if(held)engine.setPlayerGuard(true,2450);
        } else if(evt){
          const d=evt.name==='jump'?'up':evt.payload.direction;
          engine.onPlayerDodge({...evt,name:'dodge',type:'gesture',payload:{direction:d}},at);
        }
        engine.update(3000);
        return c.kind==='guard'?guarded===1&&engine.playerHp===117&&parried===0:missed===1&&engine.playerHp===120;
      };
      const e=events[0];
      const fallback:GameEvent={type:c.kind==='jump'?'jump':'gesture',name:c.kind==='jump'?'jump':'dodge',payload:{direction:c.kind==='duck'?'down':side},
        timestamp:0,humanId:'controlled',confidence:1};
      independentCombat=defend(fallback,true);
      if(recognition){
        combat=defend(e,guardTrace.some(g=>g.held));
        fighter.reset();for(let i=0;i<12;i++)fighter.update(.025);
        const idle=fighter.model.position.clone();
        if(c.kind==='guard')fighter.setGuard(true);
        else fighter.onDodge(e.name==='jump'?'up':e.payload.direction);
        let progress=0;
        for(let i=0;i<10;i++){
          fighter.update(.025,true);
          const p=fighter.model.position;
          progress=Math.max(progress,c.kind==='jump'?p.y-idle.y:
            c.kind==='duck'?idle.y-p.y:c.kind==='guard'?idle.y-p.y:Math.abs(p.x-idle.x));
        }
        mappedDefense=progress>(c.kind==='guard'?.023:.09);
      }
    }
  }
  return {recognition,follow,combat,mappedDefense,independentCombat,actualDelta,labels,expected,seed,harsh,params:p,
    maxRedirect:Number(maxRedirect.toFixed(4)), during, walk:[...new Set(move)]};
}

if(process.env.BODY_TRACE){
  const c=relevant.find(x=>x.expected===process.env.BODY_TRACE_MOVE)!;
  console.log(replay(c,Number(process.env.BODY_TRACE),true));process.exit(0);
}
// Pin the two known left-hand misses even when BODY_SEED changes.
const leftDiagonal = todos.find(test => test.expected === 'slash_left')!;
for (const seed of profile==='full'?[1127520967, 2796994491]:[]) {
  const result = replay(leftDiagonal, seed, true);
  assert(result.recognition && result.combat && result.follow,
    `left diagonal jitter replay ${seed}: ${result.labels.join(',') || 'no action'}`);
}
const guard = todos.find(test => test.kind === 'guard')!;
for (const seed of profile==='full'?[1682678277, 3777049689, 2311568619, 3981042143, 3556144255]:[]) {
  const result = replay(guard, seed, true);
  assert(result.recognition && result.combat, `slow/noisy guard replay ${seed}`);
}
if(profile==='full'){
  // Full-stack replay: a 179 ms gap whilst deflected must not turn the return
  // to the original neutral stance into a sustained walk to the right.
  const leftWalk = relevant.find(c=>c.kind==='walk-shift'&&c.side==='left')!;
  const gapReplay = replay(leftWalk,1908305307,true);
  assert(gapReplay.recognition, 'return after 179 ms gap: '+gapReplay.walk.join(','));

  // Both legs remain in frame. First move left, then discriminate neutral,
  // intentionally moving right, and a real reframe after a tracking reset.
  const footwork = new BodyFootwork();
  let clock=0;
  const feed=(shift:number,dt=40,ready=true)=>{
    clock+=dt;
    const joints = Object.fromEntries(Object.entries(neutral).map(([key,[x,y,z=0]])=>
      [key,{raw:{x:x+shift,y,z},confidence:.95}])) as PoseSample['joints'];
    return footwork.update({source:'footwork-fixture',frame:clock,timestamp:clock,joints},clock,ready,false,[]);
  };
  const hold=(x:number)=>Array.from({length:10},()=>feed(x));
  const shiftTo=(from:number,to:number)=>Array.from({length:12},(_,i)=>feed(from+(to-from)*(i+1)/12));
  hold(0); shiftTo(0,.10);
  assert.equal(hold(.10).at(-1),-1);
  assert.equal(feed(.10,179),0);
  assert.equal(shiftTo(.10,0).includes(1),false);
  assert(hold(0).every(w=>w===0));
  shiftTo(0,-.10);
  assert.equal(hold(-.10).at(-1),1,'intentional opposite shift still works');
  assert.equal(feed(.12,650),0);
  assert(hold(.12).every(w=>w===0),'long frame gap adopts the new framing');
  feed(0,40,false);
  assert(hold(-.12).every(w=>w===0),'reacquisition recalibrates at the new stance');
  console.log('FOOTWORK GAP: original gap seed, deliberate opposite shift, reframe and tracking loss passed.');
}
// Seven reproducible harsh rear-pose failures from Phase36 seed 5361728.
const rearCase=relevant.find(c=>c.kind==='turn')!;
for(const seed of [261553266,155328794,2249700206,49104322,1718577846,3812949258,1506128902]){
 const trial=replay(rearCase,seed,true);
 assert(trial.recognition,profile+' rear-facing phantom '+seed+': '+trial.labels.join(','));
}
console.log('REAR PROFILE: seven fixed harsh seeds produce no phantom attacks.');
if(profile==='upper'){
 const returnCase=relevant.find(c=>c.kind==='opposite-return'&&c.side==='right')!;
 const trial=replay(returnCase,1768958881,true);
 assert(trial.recognition&&trial.combat&&trial.mappedDefense,'180ms held-slip return regression: '+trial.labels.join(','));
 console.log('UPPER SLIP GAP: fixed seed 1768958881, no phantom opposite dodge.');
}
const rounds=Number(process.env.BODY_RANDOM_ROUNDS??100);
assert(Number.isInteger(rounds)&&rounds>0);
const report:{name:string;kind:Kind;supplemental?:boolean;expected?:string;cases:ReturnType<typeof replay>[]}[]=relevant.map(
  ({name,kind,supplemental,expected},i)=>({name,kind,supplemental,expected,cases:Array.from({length:rounds},(_,n)=>
    replay(relevant[i],(master+Math.imul(i+1,2654435761)+Math.imul(n+1,1597334677))>>>0,n%4===3))}));
for(const row of report){
  const a=row.cases;
  const rec=a.filter(x=>x.recognition).length, nom=a.filter(x=>!x.harsh&&x.recognition).length;
  const normal=a.filter(x=>!x.harsh).length, combat=a.filter(x=>x.combat===true).length;
  const used=a.filter(x=>x.combat!==null).length, independent=a.filter(x=>x.independentCombat===true).length;
  console.log(row.name, 'recognition',rec+'/'+rounds,'normal',nom+'/'+normal,'follow',
    a.filter(x=>x.follow).length+'/'+rounds,'combat',used?combat+'/'+used:'n/a','isolated',independent||'n/a');
}
if(process.env.BODY_RANDOM_REPORT)writeFileSync(process.env.BODY_RANDOM_REPORT,JSON.stringify({master,rounds,profile,report},null,2));
assert.equal(report.some(r=>r.cases.some(x=>x.independentCombat===false)),false,'combat regression after validated or controlled event');
if(process.env.BODY_RANDOM_STRICT==='1'){
  for(const r of report){
    assert.equal(r.cases.filter(x=>!x.recognition||x.combat===false||x.mappedDefense===false).length,0,
      `${profile} ${r.name} failed recognition, hit or defense`);
  }
}
console.log('MATRIX DONE',rounds*report.length,'scenarios; profile',profile,'seed',master);
