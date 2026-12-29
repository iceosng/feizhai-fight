import { runPoseFramePump } from '../src/games/fat-fighter/PoseFramePump';
const check=(value:boolean,message:string)=>{if(!value)throw new Error(message);};
class FakeFrameClock {
  private next=1;
  readonly animations=new Map<number,FrameRequestCallback>();
  readonly videos=new Map<number,VideoFrameRequestCallback>();
  readonly clock={request:(fn:FrameRequestCallback)=>this.add(this.animations,fn),cancel:(id:number)=>this.animations.delete(id)};
  readonly video={readyState:2,currentTime:0,
    requestVideoFrameCallback:(fn:VideoFrameRequestCallback)=>this.add(this.videos,fn),
    cancelVideoFrameCallback:(id:number)=>this.videos.delete(id)};
  private add<T>(m:Map<number,T>,fn:T):number{const id=this.next++;m.set(id,fn);return id;}
  draw(now:number,playback:number){this.video.currentTime=playback;const pending=[...this.animations.values()];this.animations.clear();pending.forEach(fn=>fn(now));}
  frame(now:number,presentedFrames:number){
    const pending=[...this.videos.values()];this.videos.clear();
    pending.forEach(fn=>fn(now,{presentedFrames,mediaTime:this.video.currentTime} as VideoFrameCallbackMetadata));
  }
}
const c=new FakeFrameClock(), samples:{at:number;fresh:boolean}[]=[];
const stop=runPoseFramePump(c.video,(at,fresh)=>samples.push({at,fresh}),c.clock);
let oldFrames=0,lastTime=-1;
// A 30fps camera presenting on alternate paints while the media playback clock
// advances at every 60Hz repaint. The previous poll condition detects 60 samples.
for(let i=0;i<60;i++){
  const at=i*1000/60;
  if(i%2===0)c.frame(at,i/2+1);
  c.draw(at,i/60);
  if(c.video.currentTime!==lastTime){oldFrames++;lastTime=c.video.currentTime;}
}
check(oldFrames===60&&samples.filter(s=>s.fresh).length===30,'presented cadence avoids duplicate detector calls');
check(samples.filter(s=>!s.fresh).length===0,'healthy camera emits no false stale observation');
c.frame(1000,30); // duplicate presentation identity
check(samples.filter(s=>s.fresh).length===30,'duplicate presentation suppressed');
c.draw(1150,1.15); // video callback frozen, playback clock still advances
check(samples.at(-1)?.fresh===false,'watchdog emits null observation despite advancing playback clock');
c.draw(1334,1.334);
check(samples.filter(s=>!s.fresh).length===2,'watchdog repeats until recovery');
c.frame(1340,31);c.draw(1340,1.34);
check(samples.at(-1)?.fresh===true,'recovery uses next presentation');
stop();stop();c.draw(2000,2);c.frame(2000,32);
check(c.animations.size===0&&c.videos.size===0&&samples.at(-1)?.at===1340,'stop is idempotent and cancels both paths');
const f=new FakeFrameClock(),v=f.video as unknown as HTMLVideoElement;
Object.defineProperty(v,'requestVideoFrameCallback',{value:undefined});
Object.defineProperty(v,'cancelVideoFrameCallback',{value:undefined});
const fallbackSamples:{at:number;fresh:boolean}[]=[];
const release=runPoseFramePump(v,(at,fresh)=>fallbackSamples.push({at,fresh}),f.clock);
f.draw(0,0);f.draw(30,0);f.draw(60,.04);f.draw(245,.04);
check(fallbackSamples.map(x=>x.fresh).join(',')==='true,true,false','legacy browser changes only and stale watchdog');
release();
const h=new FakeFrameClock(),handFrames:boolean[]=[];
const stopHand=runPoseFramePump(h.video,(_at,fresh)=>handFrames.push(fresh),h.clock,145);
h.frame(0,1);h.draw(144,.144);h.draw(145,.145);
check(handFrames.join(',')==='true,false','145ms hand-camera watchdog triggers sooner than body');
stopHand();
console.log('POSE FRAME PUMP PASS: 60 legacy polls → 30 actual frame calls; duplicate/freeze/recovery/stop/fallback verified');

const fast=new FakeFrameClock(), staleTimes:number[]=[];
const halt=runPoseFramePump(fast.video,(at,fresh)=>{if(!fresh)staleTimes.push(at);},fast.clock,145,16);
fast.frame(0,1);
for(let at=0;at<=340;at+=10)fast.draw(at,at/1000);
check(staleTimes[0]===150&&staleTimes.includes(330),'hand null observations preserve fast guard and tracking release checks');
halt();

// Explicit visibility transitions must not wait for an animation watchdog.
// Use the real pump with deterministic callbacks in both browser paths.
class FakeVisibility {
  now=0;hidden=false;
  listeners=new Set<()=>void>();
  source={now:()=>this.now,hidden:()=>this.hidden,subscribe:(fn:()=>void)=>{
    this.listeners.add(fn);return ()=>this.listeners.delete(fn);
  }};
  set(hidden:boolean,at:number){this.now=at;this.hidden=hidden;this.listeners.forEach(fn=>fn());}
}
for(let i=0;i<1000;i++){
  const c=new FakeFrameClock(),v=new FakeVisibility();
  const legacy=i%2===0;
  if(legacy){
    Object.defineProperty(c.video,'requestVideoFrameCallback',{value:undefined});
    Object.defineProperty(c.video,'cancelVideoFrameCallback',{value:undefined});
  }
  const observations:{at:number;fresh:boolean;interrupted:boolean}[]=[];
  const pump=runPoseFramePump(c.video,(at,fresh,interrupted)=>observations.push({at,fresh,interrupted}),c.clock,180,180,v.source);
  let frame=1;
  const present=(at:number)=>{
    v.now=at;
    if(!legacy)c.frame(at,frame++);
    c.draw(at,at/1000);
  };
  present(10);present(43);
  const before=observations.length, hiddenAt=44+i%30;
  v.set(true,hiddenAt);
  check(observations.length===before+1&&observations.at(-1)?.interrupted===true
    &&observations.at(-1)?.at===hiddenAt,'immediate interrupt on hidden even without RAF');
  present(hiddenAt+20);present(hiddenAt+40);
  check(observations.length===before+1,'hidden video callbacks cannot restart recognition');
  const resume=hiddenAt+50+(i*101)%60000;
  v.set(false,resume);
  check(observations.length===before+1,'visibility alone is not fresh');
  c.draw(resume,c.video.currentTime);
  check(!observations.at(-1)?.fresh,'frozen frame cannot restart on resume');
  present(resume+33);
  check(observations.at(-1)?.fresh===true,'new presentation restarts recognition');
  const count=observations.length;
  // Game's own RAF may run before capture RAF after a main-thread stall.
  v.now=resume+213;pump.check();
  check(observations.length===count+1&&observations.at(-1)?.interrupted===true,'pre-render watchdog pauses before advancing combat');
  present(resume+230);
  check(observations.at(-1)?.fresh===true,'capture after pre-render interrupt can rewarm');
  v.now=resume+500;
  const index=observations.length;
  if(!legacy)c.frame(v.now,frame++);else c.draw(v.now,v.now/1000);
  check(observations[index]?.interrupted===true&&observations[index+1]?.fresh===true,
    'fresh arrival after silent gap emits hard reset first');
  pump();v.set(true,resume+600);present(resume+630);
  check(v.listeners.size===0&&c.animations.size===0&&c.videos.size===0,'dispose removes visibility listener and frame callbacks');
}
console.log('CAPTURE INTERRUPTION: 1,000 deterministic hidden/resume/stall scenarios, both presented and legacy video paths.');

// A hide after a stale watchdog must upgrade the interruption to hard.
// This clears even the bounded held-slip return reservation; no pose or
// previous attack survives either interruption.
for(const legacy of [false,true]){
  const c=new FakeFrameClock(),v=new FakeVisibility();
  if(legacy){
    Object.defineProperty(c.video,'requestVideoFrameCallback',{value:undefined});
    Object.defineProperty(c.video,'cancelVideoFrameCallback',{value:undefined});
  }
  const observed:{fresh:boolean;interrupted:boolean;reason?:string}[]=[];
  const release=runPoseFramePump(c.video,(_at,fresh,interrupted,reason)=>observed.push({fresh,interrupted,reason}),c.clock,180,180,v.source);
  v.now=0;if(!legacy)c.frame(0,1);c.draw(0,0);
  v.now=180;c.draw(180,0);
  check(observed.at(-1)?.reason==='stale'&&observed.at(-1)?.interrupted===true,'late presentation has stale cause');
  v.set(true,190);
  check(observed.at(-1)?.reason==='hidden'&&observed.at(-1)?.interrupted===true,'hide upgrades stale interruption');
  const before=observed.length;
  v.now=200;if(!legacy)c.frame(200,2);c.draw(200,.2);
  check(observed.length===before,'no recovery while hidden');
  v.set(false,210);
  v.now=250;if(!legacy)c.frame(250,3);c.draw(250,.25);
  check(observed.at(-1)?.fresh===true&&observed.at(-1)?.reason===undefined,'resume only actual presentation');
  release();
}
console.log('HARD UPGRADE: visibility after stale cancellation clears reservation in both pump paths.');

import {ObservationTimeline} from '../src/games/fat-fighter/ObservationTimeline';
const media=new ObservationTimeline();
const source=(wall:number,ms:number,n:number)=>media.observe(wall,{mediaTime:ms/1000,presentedFrames:n});
check(source(1000,0,1).at===0,'zero media time is valid');
check(source(1050,33,2).at===33,'display jitter preserves source observation time');
check(source(1100,100,4).at===100,'actual source interval includes skipped frame');
check(source(1133,100,5).invalid===true,'same source time is never new proof');
check(source(1166,133,6).at===133,'valid source returns after duplicate');
check(source(1199,10,7).discontinuity===true,'source seek cannot bridge old recognition');
media.reset();
check(source(1200,10,8).at===10,'hard reset establishes fresh epoch');
check(source(1233,220,9).discontinuity===true,'long source gap resets despite timely callback');
media.reset();
check(source(1240,220,10).at===220,'fresh epoch');
check(source(1440,253,11).discontinuity===true,'wall stall always invalid');
media.reset();
check(source(1500,NaN,12).invalid===true,'missing source timing not guessed');
check(media.observe(1550).at===undefined,'legacy fallback does not invent source timestamp');
check(source(1600,300,13).at===300,'new source starts fresh');
check(source(1610,410,14).invalid===true,'implausible timing mismatch cannot prove leg');
console.log('OBSERVATION TIMELINE: actual gaps, media seek, duplicate, wall stall, drift, and legacy verified.');

// Reserving the next presentation before a CPU inference must not create
// two outstanding callbacks or leave one alive if the observer disposes.
for(let trial=0;trial<200;trial++){
  const clock=new FakeFrameClock(),visibility=new FakeVisibility();
  const events:number[]=[];
  let staged=0;
  const stop=runPoseFramePump(clock.video,(at,fresh)=>{
    if(!fresh)return;
    check(clock.videos.size===1,'next presentation reserved before inference begins');
    events.push(at);staged++;
    if(staged===3)stop(); // dispose from within observer
  },clock.clock,180,180,visibility.source);
  for(let i=1;i<=5;i++){
    visibility.now=30*i;clock.frame(30*i,i);clock.draw(30*i,i/30);
    check(clock.videos.size<2,'at most one outstanding video callback');
  }
  check(events.join(',')==='30,60,90'&&clock.videos.size===0&&clock.animations.size===0&&visibility.listeners.size===0,'observer stop cancels preregistered future callback');
}
console.log('EARLY PRESENTATION RESERVATION: 200 stop-during-inference and one-pending-callback scenarios passed.');
