// Replay previously inferred, licensed local source observations through the
// actual camera frame pump and round UI. Never ship or commit source traces.
// Virtual browser time preserves each decoded PTS; repeated RAFs are not
// additional camera frames. Not a physical camera or pose-model test.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import puppeteer from 'puppeteer-core';
import {createServer} from 'vite';

const input=process.env.PTS_TRACE;
const browserReport=process.env.PTS_BROWSER_REPORT;
const browserPresented=!!browserReport;
const synthetic=process.env.PTS_SYNTHETIC_SLIP==='1';
if(!input&&!synthetic&&!browserPresented)throw new Error('Set PTS_TRACE to a local source-PTS observation JSON file');
assert(Number(!!input)+Number(synthetic)+Number(browserPresented)===1,'synthetic test is deliberately separate from a real source');
function syntheticSlipTrace(){
  const frames=[];
  const row=(t,nose)=>({t,joints:Object.fromEntries(Object.entries({
    nose:[nose,.14],left_eye:[.52,.13],right_eye:[.48,.13],left_ear:[.55,.15],right_ear:[.45,.15],
    left_shoulder:[.58,.30],right_shoulder:[.42,.30],left_elbow:[.60,.415],right_elbow:[.40,.415],
    left_wrist:[.56,.40],right_wrist:[.44,.40],left_hip:[.55,.55],right_hip:[.45,.55],
    left_knee:[.55,.72],right_knee:[.45,.72],left_ankle:[.55,.90],right_ankle:[.45,.90],
    left_heel:[.55,.92],right_heel:[.45,.92],left_foot:[.55,.93],right_foot:[.45,.93]
  }).map(([k,[x,y,z=0]])=>[k,{raw:{x,y,z},confidence:.98}]))});
  for(let t=0;t<=320;t+=40)frames.push(row(t,.50));
  frames.push(row(360,.40),row(400,.35),row(440,.35),row(480,.35));
  // Real capture pump must issue watchdog reset in this 190ms virtual gap.
  for(let t=670;t<=990;t+=40)frames.push(row(t,.35));
  frames.push(row(1040,.40),row(1090,.45),row(1140,.50));
  for(let t=1190;t<=1590;t+=50)frames.push(row(t,.50));
  frames.push(row(1640,.60),row(1690,.65),row(1740,.65));
  return {format:'feizhai-synthetic-pose-v1',name:'synthetic-held-slip-gap',frame_timing:'synthetic-test',width:960,height:540,frames};
}
function presentedTrace(reportPath=browserReport,run=process.env.PTS_BROWSER_RUN){
  // Explicit delivery ablation, never native PTS/release evidence. Use the
  // original numeric report, not arbitrary substituted or generated frames.
  const raw=readFileSync(reportPath),report=JSON.parse(raw);
  const index=Number(run);
  assert(Number.isSafeInteger(index)&&index>=0&&index<report.results.length);
  const r=report.results[index],modelHash=process.env.PTS_BROWSER_MODEL_SHA;
  assert.equal(r.format,'feizhai-browser-actual-pixels-v1');
  assert.equal(r.sourceFrameTiming,'presented-pts-subset');
  assert(!r.error&&!r.interruptions.length&&r.records.length===r.deliveredFrames);
  assert(['lite','full'].includes(r.actualQuality));
  assert.equal(createHash('sha256').update(readFileSync('public/models/pose_landmarker_'+r.actualQuality+'.task')).digest('hex'),modelHash);
  if(report.modelHashes)assert.equal(report.modelHashes[r.actualQuality],modelHash);
  assert(report.files.some(f=>f.name===r.file&&f.sha256===r.sourceSha256));
  assert(r.records.every((f,i)=>Number.isFinite(f.wall)&&Number.isFinite(f.pts)&&Number.isSafeInteger(f.presented)&&
    (!i||f.wall>r.records[i-1].wall&&f.pts>r.records[i-1].pts&&f.presented>r.records[i-1].presented)));
  return {format:'feizhai-video-pose-v1',name:r.file+'-browser-run'+index,frame_timing:'browser-presented-subset',
    source_sha256:r.sourceSha256,model_sha256:modelHash,width:r.width,height:r.height,profile:r.profile,
    browser_observations:{report_sha256:createHash('sha256').update(raw).digest('hex'),index,quality:r.actualQuality},
    frames:r.records.map(f=>({t:f.wall-r.records[0].wall,sourceTime:f.pts,presented:f.presented,joints:f.joints,world:f.world,handIndex:f.handIndex}))};
}
const trace=synthetic?syntheticSlipTrace():browserPresented?presentedTrace():JSON.parse(readFileSync(input,'utf8'));
const thinned=trace.frame_timing==='thinned-source-pts';
const pixelSampled=trace.sampled_observations?.kind==='actual-pixel-selection-before-fresh-model-inference';
const profile=process.env.PTS_PROFILE||'upper';
// Controlled tracking-loss ablation: replace exactly one actual delivered
// pose with null, without changing source timing. Never call it native QA.
const controlledDropAt=process.env.PTS_CONTROLLED_DROP_AT===undefined?null:Number(process.env.PTS_CONTROLLED_DROP_AT);
if(controlledDropAt!==null){
  assert(!synthetic&&!browserPresented&&!process.env.PTS_CLASSIFIED&&Number.isFinite(controlledDropAt));
  assert.equal(trace.frames.filter(r=>r.t===controlledDropAt&&r.joints).length,1,'drop must identify one real observed source time');
}

assert(['upper','full'].includes(profile));
if(browserPresented)assert.equal(profile,trace.profile);
if(synthetic){
  assert.equal(trace.frame_timing,'synthetic-test');assert.equal(profile,'upper');
  assert(!process.env.PTS_PREFLIGHT_TRACE&&!process.env.PTS_PREFLIGHT_BROWSER_REPORT&&!process.env.PTS_CLASSIFIED,'synthetic fixture cannot use real-source oracle or preflight');
}else{
  if(browserPresented){
    assert(!process.env.PTS_THIN_SOURCE&&!process.env.PTS_PIXEL_STRESS&&!process.env.PTS_CLASSIFIED,'browser-delivered replay cannot use native oracle');
  }else if(thinned){
    assert(process.env.PTS_THIN_SOURCE,'controlled delivery ablation needs its exact original observation file');
    const data=readFileSync(process.env.PTS_THIN_SOURCE),native=JSON.parse(data),m=trace.sampled_observations;
    assert.equal(native.frame_timing,'source-pts');
    assert(!native.sampled_observations);
    assert.equal(createHash('sha256').update(data).digest('hex'),m.original_trace_sha256);
    assert(Number.isInteger(m.step)&&m.step>=2&&m.offset===0,'browser ablation starts at actual source zero');
    assert.deepEqual(trace.frames,native.frames.filter((_,i)=>i%m.step===0),'not an exact native frame subset');
    for(const k of ['source_sha256','model_sha256','width','height'])assert.equal(trace[k],native[k]);
  }else{
    assert.equal(trace.frame_timing,'source-pts');
    assert(!process.env.PTS_THIN_SOURCE,'native or pixel-selected trace cannot be labeled landmark-thinned');
    if(pixelSampled){
      const m=trace.sampled_observations;
      assert(process.env.PTS_PIXEL_STRESS==='1','pixel substream is a delivery stress test, not native capture');
      assert(/^[a-f0-9]{64}$/.test(m.parent_video_sha256)&&Number.isInteger(m.parent_frame_count)&&
        Number.isInteger(m.step)&&m.step>=2&&Number.isInteger(m.offset)&&m.offset>=0&&m.offset<m.step&&
        trace.frames.length===Math.ceil((m.parent_frame_count-m.offset)/m.step),'invalid pixel delivery metadata');
    }else{
      assert(!trace.sampled_observations&&!process.env.PTS_PIXEL_STRESS,'unexpected sampling metadata');
    }
  }
  assert(trace.frames.length>=10&&trace.model_sha256);
  assert(trace.source_sha256||process.env.PTS_ALLOW_LEGACY==='1','source SHA missing: explicitly opt into historical observations for development only');
}
assert.equal(trace.frames[0].t,0);
assert(trace.frames.every((f,i)=>Number.isFinite(f.t)&&(!i||f.t>trace.frames[i-1].t)));
// Not every stress trace starts from a camera-check-ready stance. Permit
// a separately identified observed preflight pose at the exact same capture
// dimensions/model, held synthetically only before the hard watchdog reset.
// The counted timeline still begins at the target trace's actual frame zero.
assert(!(process.env.PTS_PREFLIGHT_TRACE&&process.env.PTS_PREFLIGHT_BROWSER_REPORT),'one observed preflight input only');
const calibration=process.env.PTS_PREFLIGHT_BROWSER_REPORT?
  presentedTrace(process.env.PTS_PREFLIGHT_BROWSER_REPORT,process.env.PTS_PREFLIGHT_BROWSER_RUN):
  process.env.PTS_PREFLIGHT_TRACE?JSON.parse(readFileSync(process.env.PTS_PREFLIGHT_TRACE,'utf8')):trace;
const calibrationIndex=Number(process.env.PTS_PREFLIGHT_FRAME||0);
assert(Number.isInteger(calibrationIndex)&&calibrationIndex>=0&&calibrationIndex<calibration.frames.length);
assert(calibration.frames[calibrationIndex].joints,'preflight pose must actually be observed');
assert.equal(calibration.width,trace.width);assert.equal(calibration.height,trace.height);
assert.equal(calibration.model_sha256,trace.model_sha256);
if(calibration!==trace)assert(calibration.source_sha256&&
  (calibration.frame_timing==='source-pts'||calibration.frame_timing==='browser-presented-subset'&&calibration.browser_observations),
  'preflight source provenance required');
const port=Number(process.env.PTS_PORT||5274);
const app=await createServer({server:{host:'127.0.0.1',port,strictPort:true,hmr:false},plugins:[{
  name:'real-pts-camera-fixture',enforce:'pre',transform(src,id){
    if(id.endsWith('/MediaPipePoseAdapter.ts'))return `
      const frames=${JSON.stringify(trace.frames)}, preflight=${JSON.stringify(calibration.frames[calibrationIndex])};
      export class MediaPipePoseAdapter {
        async init(){} dispose(){}
        detect(_video,timestamp){
          const i=window.sourceIndex??0,r=window.ptsPlaying?frames[i]:preflight;
          if(window.ptsPlaying)window.ptsAudit.decoded.push({i,at:timestamp,t:r?.t});
          return r?.joints&&(!window.ptsPlaying||${JSON.stringify(controlledDropAt)}===null||r.t!==${JSON.stringify(controlledDropAt)})?{source:'mediapipe',frame:i,timestamp,joints:r.joints,worldJoints:r.world,
            handIndex:r.handIndex,metricExpected:${!synthetic},imageAspect:${trace.width/trace.height}}:null;
        }
      }`;
    if(process.env.PTS_DIAGNOSTICS==='1'&&id.endsWith('/fat-fighter/BodyPosePipeline.ts'))return src+`
      const step=BodyPosePipeline.prototype.step;
      BodyPosePipeline.prototype.step=function(sample,now){
        const output=step.call(this,sample,now);
        if(window.ptsPlaying&&sample){
          window.ptsAudit.diagnostics??=[];
          window.ptsAudit.diagnostics.push({i:window.sourceIndex,at:now,observationTime:sample.observationTime,
            observationTimeInvalid:sample.observationTimeInvalid,events:output.events.map(e=>e.name),
            ...(this.fullDiagnosticSnapshot?{full:this.fullDiagnosticSnapshot(now)}:{}),
            ...(this.upperDiagnosticSnapshot?{upper:this.upperDiagnosticSnapshot(now)}:{})});
        }
        return output;
      };`;
    if(id.endsWith('/fat-fighter/Game.ts'))return src+`
      const attack=Game.prototype.onPlayerAttack;
      Game.prototype.onPlayerAttack=function(e){
        if(window.ptsPlaying)window.ptsAudit.recognized.push({name:e.name,at:e.timestamp,ready:this.inputReady,phase:this.state});
        return attack.call(this,e);
      };
      const dodge=Game.prototype.onPlayerDodge;
      Game.prototype.onPlayerDodge=function(e){
        if(window.ptsPlaying)window.ptsAudit.dodges.push({direction:e.payload.direction,at:e.timestamp,ready:this.inputReady});
        return dodge.call(this,e);
      };
      const jump=Game.prototype.onPlayerJump;
      Game.prototype.onPlayerJump=function(at=performance.now()){
        if(window.ptsPlaying)window.ptsAudit.jumps.push({at,ready:this.inputReady,phase:this.state});
        return jump.call(this,at);
      };
      const guard=Game.prototype.setPlayerGuard;
      Game.prototype.setPlayerGuard=function(active,...args){
        if(window.ptsPlaying&&active)window.ptsAudit.guards.push({at:performance.now(),ready:this.inputReady});
        return guard.call(this,active,...args);
      };
      const observe=Game.prototype.observeBody;
      Game.prototype.observeBody=function(sample,...args){
        if(window.ptsPlaying&&sample)window.ptsAudit.avatar.push({at:performance.now(),ready:this.inputReady});
        return observe.call(this,sample,...args);
      };
      const advance=Game.prototype.update;
      Game.prototype.update=function(dt){
        const result=advance.call(this,dt);
        window.latestFightClock=this.fightClock;
        if(window.ptsPlaying)window.ptsAudit.state={clock:this.fightClock,ready:this.inputReady,
          npcHp:this.combat.npcHp,playerHp:this.combat.playerHp,phase:this.state};
        return result;
      };
    `;
    if(id.endsWith('/fighters/PlayerFighter.ts'))return src+`
      const start=PlayerFighter.prototype.onAttack;
      PlayerFighter.prototype.onAttack=function(e){
        const accepted=start.call(this,e);
        if(window.ptsPlaying)window.ptsAudit.admission.push({name:e.name,at:e.timestamp,accepted});
        return accepted;
      };
      const advance=PlayerFighter.prototype.update;
      PlayerFighter.prototype.update=function(...args){
        const contact=advance.apply(this,args);
        if(window.ptsPlaying&&contact)window.ptsAudit.contacts.push({name:contact.event.name,at:contact.event.timestamp,renderAt:performance.now()});
        return contact;
      };
    `;
    if(id.endsWith('/fat-fighter/Combat.ts'))return src+`
      const impact=Combat.prototype.onPlayerAttack;
      Combat.prototype.onPlayerAttack=function(e,at){
        const before=this.npcHp;
        const result=impact.call(this,e,at);
        if(window.ptsPlaying)window.ptsAudit.damage.push({name:e.name,at:e.timestamp,hitClock:at,before,after:this.npcHp});
        return result;
      };
    `;
  }
}]});
await app.listen();
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,pipe:true,args:[
  '--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader',
  '--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'
]});
try{
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewport({width:1160,height:780});
  await page.evaluateOnNewDocument(({width,height})=>{
    const raf=new Map(),vfc=new Map();let now=0,id=0,presented=0;
    window.sourceIndex=0;window.ptsPlaying=false;window.ptsPending=()=>vfc.size;
    let hidden=false;Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});
    window.hideNow=()=>{hidden=true;document.dispatchEvent(new Event('visibilitychange'))};
    window.ptsAudit={decoded:[],recognized:[],admission:[],contacts:[],damage:[],dodges:[],jumps:[],readiness:[],framing:[],guards:[],avatar:[],state:null};
    Object.defineProperty(performance,'now',{value:()=>now});
    window.requestAnimationFrame=fn=>{raf.set(++id,fn);return id};
    window.cancelAnimationFrame=key=>raf.delete(key);
    HTMLVideoElement.prototype.requestVideoFrameCallback=function(fn){vfc.set(++id,fn);return id};
    HTMLVideoElement.prototype.cancelVideoFrameCallback=function(key){vfc.delete(key)};
    Object.defineProperty(HTMLVideoElement.prototype,'videoWidth',{get:()=>width});
    Object.defineProperty(HTMLVideoElement.prototype,'videoHeight',{get:()=>height});
    const render=()=>{const q=[...raf.values()];raf.clear();for(const fn of q)fn(now);
      if(window.ptsPlaying){const state=document.querySelector('#game')?.dataset.tracking;
        const previous=window.ptsAudit.readiness.at(-1);
        if(previous?.state!==state)window.ptsAudit.readiness.push({at:now,state});
        const hint=document.querySelector('#tracking-wait')?.textContent||'';
        if(window.ptsAudit.framing.at(-1)?.hint!==hint)window.ptsAudit.framing.push({at:now,hint});
      }};
    const emit=(i,t,repeat=false,sourcePresented)=>{
      window.sourceIndex=i;
      if(!repeat)presented=sourcePresented===undefined?presented+1:1000+sourcePresented;
      const q=[...vfc.values()];vfc.clear();
      for(const fn of q)fn(now,{presentedFrames:presented,mediaTime:t/1000,expectedDisplayTime:now,presentationTime:now,width,height});
    };
    // A 120 Hz render loop is faster than real capture. Landmarks are still
    // delivered once per source PTS. Explicit duplicates exercise the pump.
    window.advance=(delta,index,t,duplicate=false,sourcePresented)=>{
      const target=now+delta;
      while(now+8<target){now+=8;render()}
      now=target;
      if(index!==null)emit(index,t,duplicate,sourcePresented);
      render();
    };
    const raw=window.setTimeout.bind(window);
    window.setTimeout=(fn,delay,...args)=>raw(fn,[1510,520].includes(delay)?20:delay,...args);
    for(const p of [WebGLRenderingContext.prototype,WebGL2RenderingContext.prototype])
      for(const method of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced'])
        if(p[method])p[method]=()=>{};
    Math.random=()=>.01;
    localStorage.removeItem('fat-fighter.become-yourself.v1');
  },{width:trace.width,height:trace.height});
  await page.goto(`http://127.0.0.1:${port}/src/games/fat-fighter/index.html${profile==='upper'?'?upper':''}`);
  await page.click(`button[data-mode="${profile==='upper'?'upper':'body'}"]`);
  await page.waitForFunction(()=>document.querySelector('#camera-check')?.open&&document.querySelector('#webcam')?.readyState>=2,{timeout:15000,polling:50});
  await page.waitForFunction(()=>window.ptsPending()>0,{timeout:15000,polling:50});
  const setupOnly=process.env.PTS_SETUP_ONLY;
  if(setupOnly){
    assert(browserPresented&&!synthetic&&['blocked','ready','blocked-framing','partial-ready','full-ready','upper-ready'].includes(setupOnly),'setup-only needs genuine delivered browser observations');
    const baseline=await page.evaluate(()=>{window.ptsPlaying=true;return performance.now()});
    const rows=trace.frames.map((f,i)=>({i,t:f.t,sourceTime:f.sourceTime??f.t,presented:f.presented,delta:i?f.t-trace.frames[i-1].t:0}));
    const result=await page.evaluate(rows=>{
      const setup=[];
      for(const row of rows){
        window.advance(row.delta,row.i,row.sourceTime,false,row.presented);
        setup.push({sourceTime:row.sourceTime,state:document.querySelector('#camera-check')?.dataset.state,
          enabled:!document.querySelector('#camera-check-go')?.disabled,
          status:document.querySelector('#camera-check-status')?.textContent,
          button:document.querySelector('#camera-check-go')?.textContent,legs:document.querySelector('#camera-check-legs')?.textContent,capability:document.querySelector('#camera-check')?.dataset.capability});
      }
      return {setup,audit:window.ptsAudit};
    },rows);
    const ready=result.setup.filter(q=>q.state==='ready'&&q.enabled).length;
    const expectedStatus=setupOnly==='blocked-framing'?process.env.PTS_EXPECT_SETUP_STATUS:undefined;
    if(setupOnly==='blocked-framing')assert(expectedStatus,'specific framing correction expression required');
    const correction=expectedStatus?new RegExp(expectedStatus):null;
    const corrected=result.setup.filter(q=>correction?correction.test(q.status??''):q.status?.includes('横向支撑姿势')).length;
    const setupReport={mode:setupOnly,trace:trace.name,frames:rows.length,ready,corrected,...result,errors};
    // A framing failure must retain actual observations and UI text, even
    // when the expected condition is not met. Do not alter other assertions.
    if(setupOnly==='blocked-framing')console.log(JSON.stringify(setupReport,null,2));
    assert.equal(result.audit.decoded.length,rows.length);
    assert(result.audit.decoded.every((q,i)=>q.i===i&&Math.abs(q.at-baseline-rows[i].t)<1e-6));
    assert.deepEqual(errors,[]);
    if(setupOnly==='blocked'||setupOnly==='blocked-framing'){
      assert.equal(ready,0,'non-viable pose incorrectly enabled ready start');
      assert(corrected>0,'missing specific correction in the real setup UI');
      if(setupOnly==='blocked-framing'){
        // Camera preview may emit classifier candidates even while it is
        // unready. They must not enter combat, apply damage or advance time.
        // Keep the stronger no-candidate invariant for horizontal support.
        assert(result.audit.recognized.every(x=>!x.ready&&x.phase==='idle'));
        assert(result.audit.dodges.every(x=>!x.ready));
        assert.equal(result.audit.contacts.length,0);
        assert.equal(result.audit.damage.length,0);
        assert.equal(result.audit.state.clock,0);
        assert.equal(result.audit.state.ready,false);
        assert.equal(result.audit.state.phase,'idle');
      }else{
        assert.equal(result.audit.recognized.length,0);
        assert.equal(result.audit.dodges.length,0);
      }
    }else if(setupOnly==='partial-ready'){
      const partial=result.setup.filter(q=>q.state==='ready'&&q.enabled);
      assert(partial.length>0,'cropped arm channel must remain a deliberate option');
      assert(partial.every(q=>q.capability==='arm-only'&&q.button?.includes('仅用拳击')&&q.status?.includes('腿招和体感走动暂不可用')),'cropped full profile mislabeled as full-body ready');
      assert.equal(result.audit.contacts.length,0);assert.equal(result.audit.damage.length,0);assert.equal(result.audit.state.clock,0);
    }else if(setupOnly==='full-ready'||setupOnly==='upper-ready'){
      const intended=setupOnly==='full-ready'?'full':'upper';
      assert(result.setup.some(q=>q.state==='ready'&&q.enabled&&q.capability===intended&&q.button==='准备好了，开打'),'valid setup failed to expose the intended mode');
      assert.equal(result.audit.contacts.length,0);assert.equal(result.audit.damage.length,0);assert.equal(result.audit.state.clock,0);
    }else assert(ready>0,'baseline did not reproduce wrong setup admission');
    if(setupOnly!=='blocked-framing')console.log(JSON.stringify(setupReport,null,2));
    console.log('ACTUAL PRESENTED SETUP PASS',setupOnly,ready,'ready',corrected,'specific correction frames');
  }else{
  // Hold a single actual initial pose for synthetic preflight only. Then
  // force the watchdog to clear all state before replaying real observations.
  await page.evaluate(()=>{for(let i=0;i<24;i++)window.advance(33,0,i*33)});
  console.log('PREFLIGHT SOURCE',{name:calibration.name,sha256:calibration.source_sha256,frame:calibrationIndex});
  console.log('PRECHECK',await page.evaluate(()=>({pending:window.ptsPending(),state:document.querySelector('#camera-check')?.dataset.state,track:document.querySelector('#game')?.dataset.tracking})),errors);
  await page.waitForFunction(()=>document.querySelector('#camera-check')?.dataset.state==='ready',{timeout:7000,polling:50});
  await page.click('#camera-check-go');
  await page.waitForFunction(()=>document.querySelector('#game')?.dataset.phase==='fight',{timeout:15000,polling:50});
  await page.evaluate(()=>window.advance(210,null,0));
  assert.equal(await page.$eval('#game',e=>e.dataset.tracking),'waiting');
  const baseline=await page.evaluate(()=>{window.ptsPlaying=true;return {at:performance.now(),hp:document.querySelector('#npc-hp-value').textContent,clock:window.latestFightClock}});
  const horizon=process.env.PTS_STOP_AT?Number(process.env.PTS_STOP_AT):Infinity;
  const timeline=trace.frames.map((f,i)=>({i,t:f.t,sourceTime:f.sourceTime??f.t,presented:f.presented,delta:i?f.t-trace.frames[i-1].t:0})).filter(r=>r.t<=horizon);
  await page.evaluate(({rows,interrupt})=>{
    for(const row of rows){
      window.advance(row.delta,row.i,row.sourceTime,false,row.presented);
      // Duplicate callback identity at the still-visible same source frame.
      if(row.i%7===0)window.advance(0,row.i,row.sourceTime,true,row.presented);
    }
    // No fresh source observations: watchdog must clear residual attacks
    // rather than treating the final frame as continued incoming motion.
    if(interrupt==='hidden')window.hideNow();
    window.advance(300,null,0);
  },{rows:timeline,interrupt:process.env.PTS_INTERRUPT||'freeze'});
  const result=await page.evaluate(()=>window.ptsAudit);
  // Map dispatch timestamps back to exact recorded source observations,
  // never to the estimated time the animation eventually makes contact.
  let sourceContacts;
  if(browserPresented){
    sourceContacts=result.damage.map(d=>{
      const row=trace.frames.find(f=>Math.abs(f.t-(d.at-baseline.at))<1e-6);
      assert(row,'damage does not refer to a delivered physical observation');
      return {name:d.name,sourceTime:row.sourceTime,wallTime:row.t,damage:d.before-d.after};
    });
    if(process.env.PTS_EXPECT_SOURCE_DAMAGE){
      const expected=JSON.parse(process.env.PTS_EXPECT_SOURCE_DAMAGE);
      assert.deepEqual(sourceContacts.map(({wallTime,...rest})=>rest),expected,'source-time contact windows differ');
    }
  }
  const sourceJumps=!synthetic?result.jumps.map(d=>{
    const row=trace.frames.find(f=>Math.abs(f.t-(d.at-baseline.at))<1e-6);
    assert(row,'jump does not refer to a delivered real observation');
    return {sourceTime:row.sourceTime??row.t,ready:d.ready};
  }):undefined;
  if(process.env.PTS_EXPECT_SOURCE_JUMPS)assert.deepEqual(sourceJumps,JSON.parse(process.env.PTS_EXPECT_SOURCE_JUMPS),'source-time jump callbacks differ');
  const report={sourceJumps,sourceContacts,controlledDropAt,trace:trace.name,synthetic,thinned,pixelSampled,browserPresented,browserObservations:trace.browser_observations,sampling:trace.sampled_observations,profile,sourceHash:trace.source_sha256,preflight:{name:calibration.name,sha256:calibration.source_sha256,frame:calibrationIndex,separate:true,browserObservations:calibration.browser_observations},frames:timeline.length,baseline,...result,errors};
  console.log(JSON.stringify(report,null,2));
  assert.deepEqual(errors,[]);
  assert.equal(result.decoded.length,timeline.length,'capture missed a controlled source observation');
  assert.equal(new Set(result.decoded.map(x=>x.i)).size,result.decoded.length,'duplicate source frame inferred twice');
  for(const d of result.decoded)assert(Math.abs(d.at-baseline.at-trace.frames[d.i].t)<1e-6,'observation delivery clock drift');
  if(process.env.PTS_CLASSIFIED){
    const oracle=JSON.parse(readFileSync(process.env.PTS_CLASSIFIED,'utf8'));
    assert.equal(oracle.source_sha256,trace.source_sha256,'oracle is not the same source');
    assert.equal(oracle.model_sha256,trace.model_sha256,'oracle is not the same model');
    assert.equal(oracle.frame_timing,trace.frame_timing,'oracle cadence differs');
    assert.deepEqual(oracle.sampled_observations,trace.sampled_observations,'oracle subset differs');
    if(oracle.replaySetup){
      assert.equal(oracle.replaySetup.kind,'held-observed-preflight-watchdog');
      assert.equal(oracle.replaySetup.source_sha256,calibration.source_sha256);
      assert.equal(oracle.replaySetup.model_sha256,calibration.model_sha256);
      assert.equal(oracle.replaySetup.frame,calibrationIndex);
      assert.equal(oracle.replaySetup.traceStart,baseline.at);
    }
    const expected=oracle.records.filter(r=>r.t<=horizon).flatMap(r=>r[profile].events.filter(e=>e.type==='attack').map(e=>[r.t,e.name]));
    assert.deepEqual(result.recognized.map(e=>[e.at-baseline.at,e.name]),expected,'game capture classification differs from offline PTS replay');
  }
  if(process.env.PTS_OBSERVE_ONLY==='1'){
    // Exploratory input: preserve actual evidence and all integrity checks.
    // The independent frozen label is scored separately, never by this pass.
    assert(browserPresented&&!synthetic&&!process.env.PTS_CLASSIFIED&&!process.env.PTS_EXPECT_SOURCE_DAMAGE,'observation-only requires actual browser delivery without an attack oracle');
    console.log('OBSERVATION ONLY: no positive/negative label assertion; score separately');
  }else if(synthetic||process.env.PTS_NO_ATTACK==='1'){assert.equal(result.recognized.length,0,'negative source produced attack');assert.equal(result.contacts.length,0);assert.equal(result.damage.length,0)}
  else assert(result.recognized.length,'no real-source attacks reach the game');
  if(process.env.PTS_EXPECT_ATTACKS)assert.deepEqual(result.recognized.map(e=>e.name),process.env.PTS_EXPECT_ATTACKS.split(','),'recognized attack sequence differs');
  if(process.env.PTS_EXPECT_STAY_WAITING==='1'){
    assert(result.readiness.every(r=>r.state==='waiting'),'a non-viable subject resumed combat');
    assert(result.recognized.every(e=>!e.ready),'game accepted recognition while non-viable subject was tracked');
    assert.equal(result.admission.filter(x=>x.accepted).length,0);
    assert.equal(result.guards.length,0,'unaccepted subject drove guard');
    assert.equal(result.avatar.length,0,'unaccepted subject drove the player rig');
    assert.equal(result.state.clock,baseline.clock,'combat time advanced while waiting');
    assert.equal(result.contacts.length,0);assert.equal(result.damage.length,0);
    assert(result.framing.some(x=>x.hint.includes(process.env.PTS_WAITING_HINT||'镜中倒影')),'missing actionable live framing hint');
  }
  if(process.env.PTS_NO_DODGE==='1')assert.equal(result.dodges.length,0,'non-viable subject emitted dodge');
  assert(result.contacts.length<=result.admission.filter(x=>x.accepted).length,'phantom contact');
  assert.equal(new Set(result.contacts.map(x=>x.name+':'+x.at)).size,result.contacts.length,'duplicate contact');
  const admitted=new Set(result.admission.filter(x=>x.accepted).map(x=>x.name+':'+x.at));
  assert(result.contacts.every(c=>admitted.has(c.name+':'+c.at)),'contact without accepted event');
  for(const c of result.contacts)if(/^(punch|hook|uppercut)_(left|right)$/.test(c.name)&&process.env.PTS_MAX_ARM_LATENCY)
    assert(c.renderAt-c.at<=Number(process.env.PTS_MAX_ARM_LATENCY),'unbounded buffered-strike delay');
  assert.equal(new Set(result.damage.map(x=>x.name+':'+x.at)).size,result.damage.length,'duplicate damage resolution');
  const contacts=new Set(result.contacts.map(x=>x.name+':'+x.at));
  assert(result.damage.every(d=>contacts.has(d.name+':'+d.at)&&d.before>=d.after),'damage without contact or health increased');
  assert.equal(result.state.ready,false,'watchdog failed to revoke readiness');
  // Optional reviewed expectations are checked against actual animation
  // contacts, not merely recognition callbacks.
  if(process.env.PTS_EXPECT){const wanted=JSON.parse(process.env.PTS_EXPECT);
    for(const e of wanted)assert(result.contacts.some(c=>c.name===e.name&&c.at-baseline.at>=e.start&&c.at-baseline.at<=e.end),`missing contact ${JSON.stringify(e)}`);
  }
  if(process.env.PTS_EXPECT_DAMAGE){for(const e of JSON.parse(process.env.PTS_EXPECT_DAMAGE)){
    const hits=result.damage.filter(c=>c.name===e.name&&c.at-baseline.at===e.t);
    assert.equal(hits.length,1,'missing or duplicate damage at '+JSON.stringify(e));
    assert.equal(hits[0].before-hits[0].after,e.damage);
  }}
  if(process.env.PTS_FORBID){for(const e of JSON.parse(process.env.PTS_FORBID)){
    assert(!result.contacts.some(c=>c.name===e.name&&c.at-baseline.at===e.t),'interrupted source produced stale contact '+JSON.stringify(e));
    assert(!result.damage.some(c=>c.name===e.name&&c.at-baseline.at===e.t),'interrupted source produced stale damage');
  }}
  if(synthetic){
    const events=result.dodges.map(e=>({direction:e.direction,t:e.at-baseline.at}));
    assert.deepEqual(events.map(e=>e.direction),['right','left'],'return generated a phantom dodge or real opposite dodge was lost');
    assert(events[0].t<500&&events[1].t>=1640,'opposite action must come from new deliberate motion, not the return');
    assert(result.readiness.some(r=>r.state==='waiting'&&r.at-baseline.at>=650&&r.at-baseline.at<=670),'180ms watchdog must revoke readiness');
    console.log('SYNTHETIC HELD SLIP GAP PASS',events);
  }
  console.log(controlledDropAt!==null?'CONTROLLED POSE-LOSS GAME PASS':synthetic?'SYNTHETIC GAME PASS':browserPresented?'BROWSER PRESENTED GAME PASS':thinned?'THINNED PTS GAME PASS':pixelSampled?'PIXEL SUBSTREAM GAME PASS':'PTS GAME PASS',result.decoded.length,controlledDropAt!==null?'one deliberately removed observed pose; not native accuracy;':synthetic?'controlled synthetic frames;':browserPresented?'actual presented observations, recorded wall and source clocks; not native inference;':thinned?'controlled delivered source subset; not native inference;':pixelSampled?'fresh inference from selected actual pixels; not native camera rate;':'source frames;',result.recognized.length,'recognitions;',result.contacts.length,'contacts;',result.damage.length,'damage resolutions');
  }
}finally{await browser.close();await app.close()}
