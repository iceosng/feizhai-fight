import assert from 'node:assert/strict';
import {CameraEntryGate} from '../src/games/fat-fighter/CameraEntryGate';
import {BodyPosePipeline} from '../src/games/fat-fighter/BodyPosePipeline';
import {cameraFraming} from '../src/games/fat-fighter/CameraFraming';
import {frameSample,syntheticReplay} from '../src/games/fat-fighter/PoseReplays';
import {Game} from '../src/games/fat-fighter/Game';
import type {GameEvent} from '../src/core/types';
const gate=new CameraEntryGate(true),pipeline=new BodyPosePipeline('upper');
const base=syntheticReplay('upper').frames[0];let t=1000,faceOnlyReady=false,entryReady=false;
function feed(arms:0|1|2,frames=15){
 for(let i=0;i<frames;i++){
  const p=frameSample(base,0,4/3)!;p.timestamp=t+=33;
  if(arms<2){p.joints.right_wrist.confidence=0;p.joints.right_elbow.confidence=0;}
  if(arms===0){p.joints.left_wrist.confidence=0;p.joints.left_elbow.confidence=0;}
  const out=pipeline.step(p,t),framing=cameraFraming('upper',p,out,4/3);
  gate.setTracking(out.ready);entryReady=gate.setFraming(framing.ready);
  if(arms===0&&out.ready)faceOnlyReady=true;
 }
}
feed(0);
assert(faceOnlyReady,'face-only recognizer is intentionally ready for dodges');
assert(!entryReady,'face alone must not start camera combat');
assert(!gate.enter(),'player can open arena but still needs actual arms');
assert(gate.waitingForFirstFraming);
// Exercise real Game pause branch and real attack entry point with minimal
// non-rendering dependencies. No NPC/time/contact/damage is allowed to run.
let rigFrames=0;
const stub={state:'fighting',inputReady:gate.ready,bodyCameraOn:true,audioPaused:false,demonstration:undefined,trainingImpact:undefined,
 player:{setAutoFootworkTarget:()=>{},update:()=>{rigFrames++;},onAttack:()=>{throw Error('attack during wait');}},
 npc:{update:()=>{throw Error('NPC advanced while waiting');}},
 combat:{update:()=>{throw Error('combat clock advanced while waiting');}},fightClock:0};
const game=stub as unknown as Game;
for(let i=0;i<300;i++)Game.prototype.update.call(game,.033);
Game.prototype.onPlayerAttack.call(game,{name:'punch_left',type:'attack',timestamp:t,humanId:'human-0',confidence:1,payload:{input:'body'}} as GameEvent);
assert.equal(stub.fightClock,0);assert.equal(rigFrames,300);
feed(1);
assert(entryReady,'one visible arm is sufficient, no hips or legs required');
assert(!gate.waitingForFirstFraming);
feed(0);
assert(entryReady,'ordinary face-only evasions remain available AFTER initial calibration');
assert.equal(gate.setTracking(false),false,'tracking loss pauses combat normally');
assert.equal(gate.setTracking(true),true,'tracking resumes normally after initial gate');
const before=new CameraEntryGate(true);
assert(!before.setTracking(true));assert(before.setFraming(true));
assert(!before.setFraming(false),'moving out of frame before pressing go revokes readiness');
assert(!before.enter());assert(before.setFraming(true));
const hand=new CameraEntryGate(false);assert(!hand.enter());assert(hand.setTracking(true));assert(!hand.setTracking(false));
for(let i=0;i<1000;i++){
 const g=new CameraEntryGate(true);let raw=false,framing=false,entered=false,released=false;
 let seed=i+1;
 for(let j=0;j<20;j++){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;const event=seed%5;
  if(event===0){raw=false;g.setTracking(raw);}
  else if(event===1){raw=true;g.setTracking(raw);}
  else if(event===2){framing=false;g.setFraming(framing);}
  else if(event===3){framing=true;g.setFraming(framing);}
  else{entered=true;g.enter();}
  if(entered&&raw&&framing)released=true;
  assert.equal(g.ready,raw&&(framing||released));
 }
}

// Genuine capture interruption or subject relocation revokes previous release.
// A visible face without usable arm/framing evidence must not restart the
// timer. Ordinary arm occlusion while an established subject is tracked
// remains supported, as before.
for(let i=0;i<1000;i++){
  const g=new CameraEntryGate(true);
  g.setFraming(true);g.setTracking(true);assert(g.enter());
  assert(g.setFraming(false));assert(g.setTracking(false)===false);
  assert(g.setTracking(true),'ordinary tracking loss retains established framing');
  assert(!g.invalidate());assert(g.waitingForFirstFraming);
  assert(!g.setTracking(true));assert(!g.setFraming(false));
  assert(g.setFraming(true),'fresh viable framing releases already entered arena');
  assert(g.setFraming(false),'subsequent normal one-arm loss does not block');
  assert(!g.invalidate());assert(!g.setFraming(true),'old tracking cannot release');
  assert(g.setTracking(true));
}
console.log('CAMERA RE-ENTRY: 1000 hard subject/watchdog resets revoke previous framing release without affecting ordinary in-frame evasion.');

console.log('CAMERA ENTRY: face-only pending, protected 300-frame Game pause, no attack, one-arm recovery, normal later tracking and 20,000 randomized transitions.');

import {PlayerFighter} from '../src/games/fat-fighter/fighters/PlayerFighter';
import {seatedFootworkTarget} from '../src/games/fat-fighter/SeatedFootwork';
const player=new PlayerFighter();
const neutral=player.footworkOffset;
assert.equal(neutral,0);
let min=Infinity,max=-Infinity,contacts=0;
for(let i=0;i<600;i++){
 player.setAutoFootworkTarget(seatedFootworkTarget(i*33,-Infinity,false));
 contacts+=Number(!!player.update(.033,true));
 min=Math.min(min,player.footworkOffset);max=Math.max(max,player.footworkOffset);
}
assert(min<-.09&&max>.21,'visible natural forward/back steps');
assert(min>=-.18&&max<=.30&&contacts===0,'auto steps remain in punching range and never strike');
player.setAutoFootworkTarget(.2);player.setWalk(-1);
for(let i=0;i<45;i++)player.update(.033);
assert(player.footworkOffset<-.48,'manual control can deliberately retreat and still cause normal range misses');
player.setWalk(0);player.setAutoFootworkTarget(null);
const away=player.footworkOffset;
for(let i=0;i<30;i++)player.update(.033);
assert.equal(player.footworkOffset,away,'paused/no-auto positioning does not move');
player.setAutoFootworkTarget(.12);
for(let i=0;i<45;i++)player.update(.033);
assert(Math.abs(player.footworkOffset-.12)<.02,'returns to punching distance without teleporting');
player.setGuard(true);player.setAutoFootworkTarget(-.12);
const guarded=player.footworkOffset;
for(let i=0;i<50;i++)player.update(.033);
assert.equal(player.footworkOffset,guarded,'never walks during held guard');
player.setGuard(false);
const jab={name:'punch_left',type:'attack',timestamp:1000,humanId:'human-0',confidence:1,payload:{input:'body'}} as GameEvent;
assert(player.onAttack(jab));
let impacts=0;
const jabAt=player.footworkOffset;
for(let i=0;i<8;i++)impacts+=Number(!!player.update(.025));
assert.equal(player.footworkOffset,jabAt,'does not walk during punch contact');
assert.equal(impacts,1,'auto movement does not duplicate attacks');
player.reset();assert.equal(player.footworkOffset,0);
for(let i=0;i<20;i++)player.update(.033);
assert.equal(player.footworkOffset,0,'reset clears automatic movement');
const manualStub={autoFootwork:true,state:'fighting',fightClock:500,manualFootworkHeld:false,manualFootworkUntil:-Infinity,player};
Game.prototype.setPlayerWalk.call(manualStub as unknown as Game,1);
assert.equal(seatedFootworkTarget(510,manualStub.manualFootworkUntil,manualStub.manualFootworkHeld),null);
manualStub.fightClock=2000;
Game.prototype.setPlayerWalk.call(manualStub as unknown as Game,0);
assert.equal(seatedFootworkTarget(3199,manualStub.manualFootworkUntil,manualStub.manualFootworkHeld),null);
assert.notEqual(seatedFootworkTarget(3200,manualStub.manualFootworkUntil,manualStub.manualFootworkHeld),null);
let seed=914;
const p=new PlayerFighter();
for(let k=0;k<1000;k++){
 p.reset(); // actual rig
 let clock=0;
 for(let i=0;i<30;i++){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   const dt=.012+(seed%60)/1000;clock+=dt*1000;
   p.setAutoFootworkTarget(seatedFootworkTarget(clock,-Infinity,false));p.update(dt);
   assert(p.footworkOffset>=-.18&&p.footworkOffset<=.30);
 }
}
console.log('SEATED FOOTWORK: real rig bounded forward/back steps, zero auto strikes, manual override/cooldown, pause, guard, punch contact, reset and 30,000 variable-frame checks.');

// Hard capture interruption bypasses ordinary short occlusion grace.
// Both camera profiles must discard their previous pose and rewarm.
for(const profile of ['full','upper'] as const){
  for(let i=0;i<100;i++){
    const pipeline=new BodyPosePipeline(profile);
    const reference=syntheticReplay(profile).frames[0];
    let now=1000;
    function step(){
      const sample=frameSample(reference,0,4/3)!;sample.timestamp=now+=33;
      return pipeline.step(sample,now);
    }
    let out=step();for(let j=0;j<12;j++)out=step();
    assert(out.ready,profile+' warm starting stance');
    const stamp=now;now+=1+i%20;
    out=pipeline.interrupt(now);
    assert(!out.ready&&!out.guard&&!out.events.length&&out.walk===0&&out.pose===null);
    const stale=frameSample(reference,0,4/3)!;stale.timestamp=stamp;
    out=pipeline.step(stale,now);
    assert(!out.ready&&!out.events.length,'stale sample cannot resume after hard interruption');
    for(let j=0;j<3;j++){out=step();assert(!out.ready&&!out.events.length,'new samples need warmup');}
    for(let j=0;j<6;j++)out=step();
    assert(out.ready&&!out.events.length,'quiet fresh stance resumes without phantom attack');
  }
}
// Actual fighter animation queued before a camera cut must never contact
// after resuming. The game pause path calls the same cancellation method.
const interruptedPlayer=new PlayerFighter();
assert(interruptedPlayer.onAttack(jab));
const interruptionStub={
  state:'fighting',inputReady:true,bodyCameraOn:true,audioPaused:false,demonstration:undefined,
  player:interruptedPlayer,log:()=>{},setPlayerGuard:(held:boolean)=>interruptedPlayer.setGuard(held),
  setPlayerPreparation:(progress:number)=>interruptedPlayer.setPreparation(progress),setCameraWalk:()=>{},
  clearTrainingStrike(){Game.prototype.clearTrainingStrike.call(this as unknown as Game);},
  combat:{clearDefenseInput:()=>{}}
};
Game.prototype.setInputReady.call(interruptionStub as unknown as Game,false);
let ghostContacts=0;
for(let i=0;i<50;i++)ghostContacts+=Number(!!interruptedPlayer.update(.033,true));
assert.equal(ghostContacts,0,'queued camera strike canceled when capture interrupted');
assert(interruptedPlayer.onAttack(jab));
let newContacts=0;
for(let i=0;i<50;i++)newContacts+=Number(!!interruptedPlayer.update(.033,true));
assert.equal(newContacts,1,'new strike still produces one contact');
console.log('CAPTURE REWARM: 200 full/upper interruptions, stale sample rejected and pending real fighter attack canceled.');

// Advisory cadence uses capture timestamps only, not render FPS or cloned
// watchdog frames. It must not block a viable player or override arm/face tips.
import {CaptureCadence} from '../src/games/fat-fighter/CaptureCadence';
import {withCaptureCadence} from '../src/games/fat-fighter/CameraFraming';
const rate=new CaptureCadence();
let rateTime=1000,slow=false;
for(let i=0;i<50;i++){
 rateTime+=100;
 slow=rate.update(rateTime,true);
 for(let j=0;j<5;j++)assert.equal(rate.update(rateTime,false),slow);
}
assert(slow,'10Hz actual capture warrants a warning');
const validFraming={ready:true,reason:'ready' as const,text:'ready'};
assert.deepEqual(withCaptureCadence(validFraming,true).reason,'low-fps');
assert(withCaptureCadence(validFraming,true).ready);
const wristHint={ready:false,reason:'wrists' as const,text:'wrists'};
assert.equal(withCaptureCadence(wristHint,true),wristHint);
for(let i=0;i<50;i++){rateTime+=33;slow=rate.update(rateTime,true);}
assert(!slow,'sustained normal capture clears warning');
assert(!rate.update(rateTime+180,false,true),'hard interruption resets cadence');
for(let i=0;i<5;i++)assert(!rate.update(rateTime+180+i*100,true),'warm-up insufficient to warn');
console.log('CAPTURE CADENCE: actual low delivered rate warning, recovery, duplicate-watchdog exclusion, no gate change.');
