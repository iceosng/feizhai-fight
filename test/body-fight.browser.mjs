// Real game entry, camera orchestration, renderer and health UI. Only the
// landmark source and webcam are replaced. No real-camera accuracy claim.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const port = Number(process.env.BODY_TEST_PORT || 5198);
const app = await createServer({
  plugins: [{
    name:'body-landmark-replay', enforce:'pre',
    transform(_source, id) {
      if((process.env.BODY_REAL_KICK||process.env.BODY_REAL_COMBO||process.env.BODY_REAL_SINGLE) && id.endsWith('/fat-fighter/Game.ts'))return _source+`
        const onAttack=Game.prototype.onPlayerAttack;
        Game.prototype.onPlayerAttack=function(e){
          if(this.inputReady&&this.state==='fighting')(window.realActions??=[]).push(e.name);
          return onAttack.call(this,e);
        };
      `;
      if(process.env.BODY_PREVIEW_MIRROR && id.endsWith('/fighters/PlayerFighter.ts'))return _source+`
        const oldUpdate=PlayerFighter.prototype.update;
        PlayerFighter.prototype.update=function(...args){
          const contact=oldUpdate.apply(this,args);
          if(contact)(window.previewContacts??=[]).push({name:contact.event.name,point:contact.point.toArray()});
          return contact;
        };
      `;
      if((process.env.BODY_REAL_COMBO||process.env.BODY_REAL_SINGLE) && id.endsWith('/fighters/PlayerFighter.ts'))return _source+`
        const oldUpdate=PlayerFighter.prototype.update;
        PlayerFighter.prototype.update=function(...args){
          const contact=oldUpdate.apply(this,args);
          if(contact)(window.realContacts??=[]).push(contact.event.name);
          return contact;
        };
      `;
      if((process.env.BODY_INTERRUPTION||process.env.BODY_SUBJECT) && id.endsWith('/fat-fighter/Game.ts'))return _source+`
        const originalUpdate=Game.prototype.update;
        Game.prototype.update=function(...args){
          const r=originalUpdate.apply(this,args);
          window.captureAudit={clock:this.fightClock,ready:this.inputReady,guard:this.guardHeld};
          return r;
        };
      `;
      if ((process.env.BODY_MIRROR || process.env.BODY_RIG || process.env.BODY_TRAINING) && id.endsWith('/PlayerFighter.ts')) {
        return _source + `
Object.defineProperty(PlayerFighter.prototype,'mirrorTest',{value:function(){
          const rig=this.rig;
          return {root:rig.root.position.toArray(), offset:this.footworkOffset, roll:rig.root.rotation.z, weight:this.liveWeight,
            arms:rig.gloves.map(g=>g.position.toArray()), shoes:rig.feet.map(f=>f.position.toArray()),
            shins:rig.attackShins.map(s=>s.visible), thigh:rig.legs.map(l=>l.rotation.x)};
        }});
        const frame=PlayerFighter.prototype.update;
        PlayerFighter.prototype.update=function(...args){
          const contact=frame.apply(this,args);
          window.liveFighter=this;
          window.armAudit??={frames:0,max:0};
          const r=this.rig;
          r.root.updateMatrixWorld(true);
          for(const [i,g] of r.gloves.entries()){
            const socket=g.position.clone().set(0,-.130,-.009);
            g.localToWorld(socket);
            const arm=r.body.getObjectByName('forearm-'+(i===0?-1:1));
            const measure=arm.worldToLocal(socket).length();
            window.armAudit.max=Math.max(measure,window.armAudit.max);
          }
          window.armAudit.frames++;
          return contact;
        };`;
      }
      if (!id.endsWith('/MediaPipePoseAdapter.ts')) return;
      if(process.env.BODY_REAL_KICK||process.env.BODY_REAL_COMBO||process.env.BODY_REAL_SINGLE){
        const trace=JSON.parse(readFileSync(process.env.BODY_REAL_KICK||process.env.BODY_REAL_COMBO||process.env.BODY_REAL_SINGLE,'utf8'));
        // Authorized local actual MediaPipe trace, never bundled in production.
        const frames=trace.frames.slice(0,120);
        return `const frames=${JSON.stringify(frames)};
          export class MediaPipePoseAdapter {
            i=0; async init(){} dispose(){}
            detect(video,timestamp){
              const r=frames[Math.min(${process.env.BODY_REAL_SINGLE?'window.realStart?this.i++:0':'this.i++'},frames.length-1)];window.realTraceFrame=this.i;
              return r.joints?{source:'mediapipe',timestamp,frame:this.i,joints:r.joints,worldJoints:r.world,handIndex:r.handIndex,metricExpected:true,imageAspect:${trace.width/trace.height}}:null;
            }
          }`;
      }
      return `
        import { JOINT_NAMES } from '/src/core/types';
        export class MediaPipePoseAdapter {
          async init() {}
          dispose() {}
          detect(_vid, timestamp) {
            const base = {
              nose:[.5,.14], left_eye:[.52,.13], right_eye:[.48,.13],
              left_shoulder:[.42,.3], right_shoulder:[.58,.3],
              left_hip:[.45,.55], right_hip:[.55,.55],
              left_elbow:[.40,.43], right_elbow:[.60,.43],
              left_wrist:[.44,.38], right_wrist:[.56,.38],
              left_knee:[.45,.72], right_knee:[.55,.72],
              left_ankle:[.45,.90], right_ankle:[.55,.90],
              left_heel:[.45,.92], right_heel:[.55,.92],
              left_foot:[.45,.93], right_foot:[.55,.93]
            };
            const { name, side, frame = 0 } = window.pose || {};
            const d = Math.min(3,frame+1), sign = side === 'left' ? 1 : -1;
            const x = side === 'left' ? .45 : .55;
            if (name === 'kick' || name === 'knee' || name === 'crop') {
              base[side+'_knee'] = [x,.62,-.035];
              base[side+'_ankle'] = [x,name === 'knee' ? .77 : .75, name === 'knee' ? -.01 : -.16];
              base[side+'_heel'] = [x,.79,-.03];
              base[side+'_foot'] = [x,.81,-.03];
            }
            if(name==='other-person'){
              base.left_wrist=[.41,.33,-.51];
              for(const [key,[x,y,z=0]] of Object.entries(base))base[key]=[.5+(x-.5)*.70+.28,.35+(y-.35)*.70,z*.70];
            }
            if(name==='punch-extended')base[side+'_wrist']=[side==='left'?.41:.59,.33,-.51];
            if (name === 'punch' || name === 'hook' || name === 'uppercut' || name === 'wrist') {
              base[side+'_wrist'] = name === 'uppercut' ? [side==='left'?.44:.56,[.26,.12,.052][d-1],0]
                : name === 'hook' ? [(side==='left'?.44:.56)+sign*d*.052,.37,0]
                : [side==='left'?.41:.59,.33,-d*.17];
            }
            if (name === 'slash-prep' || name === 'slash') {
              const sign=side==='left'?1:-1, x=side==='left'?.44:.56;
              const i=name==='slash-prep'?0:Math.min(5,frame+1);
              base[side+'_wrist']=[x-sign*(.145-i*.064),.159+i*.085,0];
              base[side+'_elbow']=[x-sign*(.09-i*.033),.254+i*.034,0];
            }
            if (name === 'wide-guard') {
              base.left_wrist=[.33,.20,0]; base.right_wrist=[.67,.20,0];
            }
            if (name === 'bad-torso') base.left_hip=[NaN,.55,0];
            if (name === 'bad-wrist') base.right_wrist=[.58,.31,NaN];
            if (name === 'wrists-hidden') base.right_wrist=base.left_wrist=[.5,.5,NaN];
            if (name === 'push' || name === 'guard') {
              base.left_wrist = [.466,name==='guard'?.19:.39,name==='guard'?0:-d*.15];
              base.right_wrist = [.542,name==='guard'?.19:.39,name==='guard'?0:-d*.15];
            }
            if (name === 'slip') base.nose=[.5+sign*d*.065,.14,0];
            if (name === 'jump' || name === 'duck') {
              for (const [key,[x,y,z=0]] of Object.entries(base))
                base[key]=[x,y+d*(name==='jump'?-.034:key==='nose'?.055:.024),z];
            }
            if (name === 'away') {
              base.left_eye=[.47,.13,.12]; base.right_eye=[.49,.13,.10]; base.nose=[.48,.15,.16];
              base.right_wrist=[.57,.32,-.17*d];
            }
            if (name === 'walk') {
              const displacement=side==='left'?1:-1;
              const shift=window.walkShift??Math.min(20,frame+1)*.0043*displacement;
              for(const [key,[x,y,z=0]] of Object.entries(base))base[key]=[x+shift,y,z];
            }
            if (name === 'mirror') {
              const { offsets = {}, occluded = [] } = window.mirrorPose || {};
              const mirror = Object.fromEntries(Object.entries(base).map(([key,[x,y,z=0]]) => {
                const [dx,dy,dz] = offsets[key] || [0,0,0];
                return [key,[1-x+dx,y+dy,z+dz]];
              }));
              // Keep eye ordering frontal after remapping the left/right body fixture.
              mirror.left_eye[0] = .52; mirror.right_eye[0] = .48;
              return {source:'mirror',timestamp,frame:timestamp,joints:Object.fromEntries(JOINT_NAMES.map(k=>{
                const [x,y,z=0] = mirror[k] || [.5,.5];
                return [k,{raw:{x,y,z},confidence:occluded.includes(k)?0:.96}];
              }))};
            }
            if (name === 'missing') return null;
            return { source:'fixture', timestamp, frame:timestamp, joints:Object.fromEntries(JOINT_NAMES.map(k => {
              const [x,y,z=0]=base[k]??[.5,.5];
              return [k, {raw:{x,y,z}, confidence:(window.cropUpper && /_(hip|knee|ankle|heel|foot)$/.test(k)) || (name==='crop' && /ankle|heel|foot/.test(k)) || (name==='wrist' && k===side+'_wrist') ? 0 : .95}];
            })) };
          }
        }`;
    }
  }],
  server:{host:'127.0.0.1',port,strictPort:true,hmr:false}
});
await app.listen();
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_BIN || '/usr/bin/chromium', headless:true, pipe:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader',
    '--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({width:1160, height:780});
  await page.evaluateOnNewDocument(() => {
    // This fixture's explicitly virtual RAF clock cannot be mixed with the
    // browser-native video callback clock. Test the legacy fallback here;
    // native presented-frame cadence is covered by pose-frame-pump.browser.
    Object.defineProperty(HTMLVideoElement.prototype,'requestVideoFrameCallback',{configurable:true,value:undefined});
    Object.defineProperty(HTMLVideoElement.prototype,'cancelVideoFrameCallback',{configurable:true,value:undefined});
    let now = 0, id = 0;
    const seed = Number(new URLSearchParams(location.search).get('campaign-test'));
    if (seed > 0) localStorage.setItem("fat-fighter.become-yourself.v1", JSON.stringify({next:seed, version:2, cleared:false,look:'original'}));
    else localStorage.removeItem("fat-fighter.become-yourself.v1");
    window.cropUpper=new URLSearchParams(location.search).has("upper");
    const pending = new Map();
    Object.defineProperty(performance, 'now', {value:() => now});
    window.requestAnimationFrame = fn => { pending.set(++id, fn); return id; };
    window.cancelAnimationFrame = id => pending.delete(id);
    window.framesOf = (name, side, frames, dt) => {
      for (let i = 0; i < frames; i++) {
        window.pose = {name,side,frame:i};
        now += dt;
        const callbacks = [...pending.values()];
        pending.clear();
        for (const cb of callbacks) cb(now);
      }
    };
    const raw = window.setTimeout.bind(window);
    window.setTimeout = (fn, delay, ...args) => raw(fn, [1510, 520].includes(delay) ? 20 : delay, ...args);
    // Time is explicitly advanced below. Avoid drawing thousands of software GPU frames.
    const drawCalls = [];
    window.resumeDraw = () => { for (const [p, method, original] of drawCalls) p[method] = original; };
    window.pauseDraw = () => { for (const [p,method] of drawCalls) p[method] = () => {}; };
    {
      for (const p of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
        for (const method of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']) {
          if (p[method]) drawCalls.push([p,method,p[method]]);
        }
      }
    }
    window.pauseDraw();
    Math.random = () => .01;
  });
  const url = `http://127.0.0.1:${port}/src/games/fat-fighter/index.html`;
  const dtFor = i => [16,24,33,45,62][i % 5];
  const countFor = (ms, dt) => Math.ceil(ms/dt);
  const tick = (ms, dt, name='stand', side='left') => page.evaluate(
    (args) => window.framesOf(...args), [name,side,countFor(ms,dt),dt]);
  const text = id => page.$eval(id, el => el.textContent);
  const confirmBodyCamera=async()=>{
    await page.waitForFunction(()=>document.querySelector('#camera-check').open &&
      document.querySelector('#webcam').readyState>=2 && !document.querySelector('#cam-mini').hidden,
      {timeout:10000,polling:50});
    await page.$eval('#webcam', v => Object.defineProperty(v,'currentTime',{configurable:true,get:()=>performance.now()/1000}));
    await tick(330,33);
    await page.waitForFunction(()=>document.querySelector('#camera-check').dataset.state==='ready',{timeout:6000,polling:50});
    await page.click('#camera-check-go');
  };
  const start = async (stage = 0) => {
    await page.goto(stage ? url + '?campaign-test=' + stage : url);
    await page.click('button[data-mode="body"]');
    await confirmBodyCamera();
    await page.waitForFunction(() => document.querySelector('#game')?.dataset.phase === 'fight', {timeout:10000,polling:50});
  };
  if(process.env.BODY_REAL_SINGLE){
    await page.goto(url+'?upper');
    await page.click('button[data-mode="upper"]');
    await confirmBodyCamera();
    await page.waitForFunction(()=>document.querySelector('#game').dataset.phase==='fight',{timeout:10000,polling:50});
    // Synthetic preflight hold of the first actual frame only; then the
    // unmodified short real trace is played at its source cadence.
    await page.evaluate(()=>{window.realStart=true;window.realActions=[];window.realContacts=[];});
    const before=await text('#npc-hp-value');
    await tick(1600,33);
    const result=await page.evaluate(()=>({attacks:window.realActions,contacts:window.realContacts}));
    const after=await text('#npc-hp-value'),expected=(process.env.BODY_REAL_EXPECT||'punch_right').split(',');
    console.log('REAL SOURCE BROWSER',result,'HP',before,'→',after);
    assert.deepEqual(result.attacks,expected);
    assert.deepEqual(result.contacts,expected);
    assert.equal(Number.parseInt(before)-Number.parseInt(after),8*expected.length,'one contact per reviewed real source straight, no phantom attack');
  } else if(process.env.BODY_REAL_COMBO){
    await page.goto(url+'?upper');
    await page.click('button[data-mode="upper"]');
    await confirmBodyCamera();
    await page.waitForFunction(()=>document.querySelector('#game').dataset.phase==='fight',{timeout:10000,polling:50});
    // The source has an earlier isolated punch, then the independently
    // reviewed left/right sequence at approximately 2.4s / 2.65s.
    for(let i=0;i<100&&await page.evaluate(()=>window.realTraceFrame)<66;i++)await tick(33,33);
    assert(await page.evaluate(()=>window.realTraceFrame)>=66);
    await page.evaluate(()=>{window.realActions=[];window.realContacts=[];});
    const before=await text('#npc-hp-value');
    await tick(720,33);
    const result=await page.evaluate(()=>({attacks:window.realActions,contacts:window.realContacts}));
    const after=await text('#npc-hp-value');
    console.log('REAL COMBO BROWSER',result,'HP',before,'→',after);
    assert.deepEqual(result.attacks,['punch_left','punch_right']);
    assert.deepEqual(result.contacts,['punch_left','punch_right']);
    assert.equal(Number.parseInt(before)-Number.parseInt(after),16,'two real source actions damage exactly once each');
  } else if(process.env.BODY_REAL_KICK){
    await page.goto(url);
    await page.click('button[data-mode="body"]');
    await confirmBodyCamera();
    await page.waitForFunction(()=>document.querySelector('#game').dataset.phase==='fight',{timeout:10000,polling:50});
    const before=await text('#npc-hp-value');
    await tick(1400,33);
    const attack=await page.evaluate(()=>window.realActions??[]);
    const after=await text('#npc-hp-value');
    console.log('REAL KICK BROWSER',attack,'HP',before,'→',after);
    assert.deepEqual(attack,['kick_right']);
    assert.equal(Number.parseInt(before)-Number.parseInt(after),16,'actual trace reaches the game and damages the opponent exactly once');
  } else if (process.env.BODY_UPPER) {
    const dt=33;
    await page.goto(url+'?upper');
    await page.click('#open-training');
    await page.click('button[data-training-mode="upper"]');
    assert.equal(await page.$('[data-lesson="kick-left"]'),null);
    assert.equal(await page.$('[data-lesson="up"]'),null);
    assert.equal(await text('#practice-enter-fight'),'用上半身模式试打第一关');
    await tick(2750,dt);
    await page.click('#training-camera');
    await page.waitForFunction(()=>!document.querySelector('#cam-mini').hidden&&document.querySelector('#webcam').readyState>=2,{timeout:10000,polling:50});
    await page.$eval('#webcam',v=>Object.defineProperty(v,'currentTime',{configurable:true,get:()=>performance.now()/1000}));
    await tick(650,dt);
    assert.equal(await text('#practice-prompt'),'轮到你了');
    const attacks=[['jab-left','punch','left',8],['jab-right','punch','right',8],['hook-left','hook','left',14],
      ['hook-right','hook','right',14],['uppercut-left','uppercut','left',16],['uppercut-right','uppercut','right',16],['push','push','left',15],
      ['slash-left','slash','left',18],['slash-right','slash','right',18]];
    let hp=60;
    for(const [lesson,pose,side,damage] of attacks){
      if(lesson!=='jab-left'){await page.click(`[data-lesson="${lesson}"]`);await tick(2800,dt);}
      await tick(680,dt);
      if(pose==='slash')await tick(420,dt,'slash-prep',side);
      await tick(740,dt,pose,side);
      hp=(hp||60)-Math.min(hp||60,damage);
      assert.equal(await text('#practice-target-hp'),`训练靶 ${hp} / 60`,lesson);
      console.log('UPPER_TRAINING_HIT',lesson);
    }
    for(const [lesson,gesture,side] of [['left','slip','left'],['right','slip','right'],['down','duck','left'],['guard','guard','left']]){
      await page.click(`[data-lesson="${lesson}"]`);await tick(2800,dt);await tick(680,dt);
      await tick(680,dt,gesture,side);
      assert.equal(await text('#practice-prompt'),'识别成功',lesson);
      console.log('UPPER_TRAINING_DEFENSE',lesson);
    }
    await page.click('#body-fight-guide summary');
    await page.click('#practice-enter-fight');
    await confirmBodyCamera();
    await page.waitForFunction(()=>document.querySelector('#game').dataset.phase==='fight',{timeout:10000,polling:50});
    assert.equal(await page.$eval('#game',e=>e.dataset.mode),'upper');
    await tick(530,dt);
    assert.match(await text('#camera-hands'),/腿招关闭/);
    const before=await text('#npc-hp-value');
    await tick(500,dt,'kick','left');
    assert.equal(await text('#npc-hp-value'),before);
    await tick(480,dt);await tick(520,dt,'punch','left');
    assert.notEqual(await text('#npc-hp-value'),before);
    const saved=await page.evaluate(()=>localStorage.getItem('fat-fighter.become-yourself.v1'));
    assert.equal(saved,null);
    console.log('UPPER GAME: all 9 attacks and 4 defenses in training; first real fight uses the same cropped landmarks, kicks do not damage and jab does.');
  } else if (process.env.BODY_PREVIEW_MIRROR) {
    // Change only the visible CSS preview, never the incoming landmark data.
    // Both modes must recognize the same anatomical side and produce a
    // forward world-space contact with the same damage.
    for(const profile of ['body','upper']){
      const results=[];
      for(const flip of [true,false]){
        await page.goto(url+(profile==='upper'?'?upper':''));
        await page.click('button[data-mode="'+profile+'"]');
        await confirmBodyCamera();
        await page.waitForFunction(()=>document.querySelector('#game').dataset.phase==='fight',{timeout:10000,polling:50});
        const transforms=await page.evaluate(m=>{
          const elements=[...document.querySelectorAll('#cam-mini video,#cam-mini canvas')];
          for(const el of elements)el.style.transform=m?'scaleX(-1)':'none';
          window.previewContacts=[];
          return elements.map(el=>getComputedStyle(el).transform);
        },flip);
        assert(transforms.length>=2&&transforms.every(v=>flip?v==='matrix(-1, 0, 0, 1, 0, 0)':v==='none'));
        await tick(550,33);
        const before=Number.parseInt(await text('#npc-hp-value'));
        await tick(430,33,'punch','left');await tick(550,33);
        await tick(430,33,'punch','right');await tick(250,33);
        const contacts=await page.evaluate(()=>window.previewContacts);
        const damage=before-Number.parseInt(await text('#npc-hp-value'));
        assert.deepEqual(contacts.map(c=>c.name),['punch_left','punch_right']);
        assert(contacts.every(c=>c.point[0]>.65),'contact toward BOSS, not the preview plane');
        assert.equal(damage,16);
        results.push({names:contacts.map(c=>c.name),damage});
      }
      assert.deepEqual(results[0],results[1]);
      console.log('CSS PREVIEW MIRROR PASS',profile,results[0]);
    }
  } else if (process.env.BODY_SUBJECT) {
    const dt=33;
    for(const profile of ['upper','body']){
      await page.goto(url+(profile==='upper'?'?upper':''));
      await page.click('button[data-mode="'+profile+'"]');
      await confirmBodyCamera();
      await page.waitForFunction(()=>document.querySelector('#game').dataset.phase==='fight',{timeout:10000,polling:50});
      await tick(450,dt);
      const hp=await text('#npc-hp-value');
      await tick(33,dt,'other-person');
      assert.equal(await page.$eval('#tracking-wait',e=>e.hidden),false);
      assert.match(await text('#tracking-wait'),/追踪位置突然变化/);
      assert.equal(await text('#npc-hp-value'),hp,'switching body cannot attack');
      for(let i=0;i<12;i++){
        await tick(33,dt,i%2?'other-person':'stand');
        assert.equal(await page.$eval('#tracking-wait',e=>e.hidden),false);
        assert.equal(await text('#npc-hp-value'),hp);
      }
      await tick(700,dt);
      assert.equal(await page.$eval('#tracking-wait',e=>e.hidden),true,'stable single subject resumes');
      await tick(520,dt,'punch','left');
      assert.notEqual(await text('#npc-hp-value'),hp,'fresh punch hits after recovery');
      console.log('SUBJECT CONTINUITY BROWSER PASS',profile,'single-frame cut, alternating views, protected health, guidance, stable recovery, new punch');
    }
  } else if (process.env.BODY_INTERRUPTION) {
    const dt=33;
    for(const profile of ['upper','body']){
      await page.goto(url+(profile==='upper'?'?upper':''));
      await page.click('button[data-mode="'+profile+'"]');
      await confirmBodyCamera();
      await page.waitForFunction(()=>document.querySelector('#game').dataset.phase==='fight',{timeout:10000,polling:50});
      await tick(450,dt);
      const health=async()=>[await text('#player-hp-value'),await text('#npc-hp-value')];
      const audit=()=>page.evaluate(()=>window.captureAudit);
      const initial=await health();
      const before=(await audit()).clock;
      const visibility=hidden=>page.evaluate(hidden=>{
        Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
        document.dispatchEvent(new Event('visibilitychange'));
      },hidden);
      // Dispatch visibility with no RAF callbacks: the pause must be immediate.
      await visibility(true);
      assert.equal(await page.$eval('#tracking-wait',e=>e.hidden),false);
      await tick(7000,dt,'punch','left');
      assert.deepEqual(await health(),initial,profile+' hidden health');
      assert.equal((await audit()).clock,before,profile+' hidden clock');
      await visibility(false);
      assert.equal(await page.$eval('#tracking-wait',e=>e.hidden),false,'visibility is not tracking');
      await tick(66,dt,'punch-extended','left');
      assert.deepEqual(await health(),initial,'held wrist cannot deal damage on return');
      assert.equal((await audit()).clock,before,'rewarm remains paused');
      await tick(420,dt);
      assert.equal(await page.$eval('#tracking-wait',e=>e.hidden),true,'fresh stance resumes');
      const oldNpc=await text('#npc-hp-value');
      await tick(520,dt,'punch','left');
      assert.notEqual(await text('#npc-hp-value'),oldNpc,'new punch damages normally');
      // This single giant render step runs the game before the capture loop.
      const clockBeforeStall=(await audit()).clock, healthBeforeStall=await health();
      await tick(2000,2000);
      assert.equal((await audit()).clock,clockBeforeStall,'first render after camera stall is paused');
      assert.deepEqual(await health(),healthBeforeStall);
      await tick(450,dt);
      assert.equal(await page.$eval('#tracking-wait',e=>e.hidden),true,'stall rewarm resumes');
      // Simulated unplug through the actual MediaStreamTrack listener.
      await page.$eval('#webcam',v=>v.srcObject.getVideoTracks()[0].dispatchEvent(new Event('ended')));
      const disconnected=await health();
      assert.match(await text('#tracking-wait'),/摄像头连接已断开/);
      assert.equal(await page.$eval('#game',e=>e.dataset.mode),profile);
      await tick(6000,dt);
      assert.deepEqual(await health(),disconnected,'disconnect must not silently start keyboard combat');
      const disconnectedClock=(await audit()).clock;
      await page.click('#reconnect-camera');
      await page.waitForFunction(()=>document.querySelector('#webcam').readyState>=2&&document.querySelector('#reconnect-camera').hidden,{timeout:10000,polling:50});
      await tick(66,dt);
      assert.equal((await audit()).clock,disconnectedClock,'reconnect does not advance clock before warmup');
      await tick(450,dt);
      assert.equal(await page.$eval('#tracking-wait',e=>e.hidden),true,'reconnection continues same battle');
      assert.equal(await page.$eval('#game',e=>e.dataset.mode),profile);
      await page.$eval('#webcam',v=>v.srcObject.getVideoTracks()[0].dispatchEvent(new Event('ended')));
      await page.click('#switch-touch');
      assert.equal(await page.$eval('#game',e=>e.dataset.mode),'touch');
      assert.equal(await page.$eval('#tracking-wait',e=>e.hidden),true);
      console.log('CAPTURE INTERRUPTION BROWSER PASS',profile,'hidden health/clock, warmup, new punch, stall, disconnect, reconnect, explicit keyboard');
    }
  } else if (process.env.UPPER_PREFLIGHT) {
    const dt=33;
    await page.goto(url+'?upper');
    await page.click('button[data-mode="upper"]');
    await page.waitForFunction(()=>document.querySelector('#camera-check').open &&
      document.querySelector('#webcam').readyState>=2 && !document.querySelector('#cam-mini').hidden,{timeout:10000,polling:50});
    await page.$eval('#webcam', v => Object.defineProperty(v,'currentTime',{configurable:true,get:()=>performance.now()/1000}));
    await tick(360,dt,'missing');
    assert.match(await text('#camera-check-status'),/没看到人/);
    await tick(370,dt,'wrists-hidden');
    assert.match(await text('#camera-check-status'),/手肘或手腕没拍到/);
    assert.equal(await page.$eval('#camera-check-go',e=>e.disabled),false);
    assert.match(await text('#camera-check-go'),/识别后开打/);
    await tick(370,dt,'bad-wrist');
    assert.match(await text('#camera-check-status'),/已看清一侧/);
    assert.match(await text('#camera-check-status'),/右手：手肘或手腕没拍清/);
    assert.match(await text('#camera-check-status'),/左手：/);
    assert.equal(await page.$eval('#camera-check-go',e=>e.disabled),false);
    await tick(370,dt);
    assert.match(await text('#camera-check-status'),/上半身已入镜/);
    assert.match(await text('#camera-check-status'),/左手：/);
    assert.match(await text('#camera-check-status'),/右手：/);
    assert.match(await text('#camera-check-legs'),/不需要髋部或腿脚/);
    await tick(370,dt,'wrists-hidden');
    await page.click('#camera-check-go');
    await page.waitForFunction(()=>document.querySelector('#game').dataset.phase==='fight',{timeout:10000,polling:50});
    assert.equal(await page.$eval('#game',e=>e.dataset.mode),'upper');
    assert.equal(await page.$eval('#camera-check',e=>e.open),false);
    assert.equal(await page.$eval('#tracking-wait',e=>e.hidden),false);
    const hp=await text('#player-hp-value'),npc=await text('#npc-hp-value');
    await tick(6000,dt,'wrists-hidden');
    assert.equal(await text('#player-hp-value'),hp,'waiting cannot lose health');
    assert.equal(await text('#npc-hp-value'),npc,'waiting cannot cause an attack');
    await tick(480,dt);
    assert.equal(await page.$eval('#tracking-wait',e=>e.hidden),true,'camera readiness resumes fight');
    await tick(520,dt,'punch','left');
    assert.notEqual(await text('#npc-hp-value'),npc,'fresh punch after recovery can damage');
    console.log('UPPER PREFLIGHT: missing person, hidden wrists, one-arm readiness, early entry paused with unchanged health, then fight resumes.');
  } else if (process.env.BODY_PREFLIGHT) {
    const dt=33;
    await page.goto(url);
    await page.click('#open-walk');
    await tick(160,dt);
    await page.select('#walk-mode','body');
    await page.click('#walk-enter');
    await page.waitForFunction(()=>document.querySelector('#camera-check').open &&
      document.querySelector('#webcam').readyState>=2 && !document.querySelector('#cam-mini').hidden,
      {timeout:10000,polling:50});
    assert.equal(await page.$eval('#camera-check-go',e=>e.disabled),false,'initialized camera permits protected entry');
    assert.match(await text('#camera-check-go'),/识别后开打/);
    assert.equal(await page.$eval('#game',e=>e.dataset.phase),'menu');
    await page.$eval('#webcam', v=>Object.defineProperty(v,'currentTime',{configurable:true,get:()=>performance.now()/1000}));
    await tick(380,dt,'bad-torso','left');
    assert.match(await text('#camera-check-status'),/还需要髋部/);
    assert.equal(await page.$eval('#camera-check-go',e=>e.disabled),false);
    assert.equal(await text('#camera-check-legs'),'');
    await tick(380,dt,'wrists-hidden','left');
    assert.match(await text('#camera-check-status'),/没看清手腕/);
    assert.equal(await page.$eval('#camera-check-go',e=>e.disabled),false);
    await tick(380,dt,'crop','left');
    assert.equal(await page.$eval('#camera-check-go',e=>e.disabled),false,'no leg camera does not block upper-body play');
    assert.match(await text('#camera-check-legs'),/脚没入镜/);
    await tick(370,dt);
    assert.match(await text('#camera-check-legs'),/就绪/);
    const stream=await page.$eval('#webcam', v=>{window.gateTrack=v.srcObject.getVideoTracks()[0];return window.gateTrack.readyState;});
    assert.equal(stream,'live');
    await page.click('#camera-check-go');
    await page.waitForFunction(()=>document.querySelector('#game').dataset.phase==='fight',{timeout:10000,polling:50});
    assert.equal(await page.$eval('#webcam', v=>v.srcObject.getVideoTracks()[0]===window.gateTrack),true,'keeps calibrated camera, no second request');
    await page.click('#fight-back');
    assert.equal(await page.$eval('#walk-world',e=>e.hidden),false);
    assert.equal(await page.evaluate(()=>window.gateTrack.readyState),'ended');
    const saved=await page.evaluate(()=>localStorage.getItem('fat-fighter.become-yourself.v1'));
    assert.equal(saved,null,'no stamp on preflight or exit');
    console.log('BETA PRECHECK: map to camera gate, feet cropping, standing recovery, same track into fight, exit to map.');
  } else if (process.env.BODY_TRAINING) {
    const dt=33;
    await page.goto(url);
    await page.click('#open-body-training');
    const canvas = await page.$eval('#arena-canvas', el => [el.parentElement.id,getComputedStyle(el).display,el.clientHeight]);
    assert.deepEqual(canvas.slice(0,2), ['body-training-stage','block']);
    assert(canvas[2]>200);
    assert.equal(await text('#lesson-title'),'左直拳');
    assert.equal(await text('#practice-prompt'),'正在示范');
    await tick(2750,dt);
    assert.equal(await text('#practice-prompt'),'仅看示范');
    assert.equal(await text('#practice-target-hp'),'训练靶 60 / 60','watching a demo cannot count as a practice hit');
    await page.click('#training-camera');
    await page.waitForFunction(()=>!document.querySelector('#cam-mini').hidden&&document.querySelector('#webcam').readyState>=2,
      {timeout:10000,polling:50});
    await page.$eval('#webcam', v => Object.defineProperty(v,'currentTime',{ configurable:true, get:() => performance.now()/1000 }));
    await tick(450,dt);
    assert.equal(await text('#practice-prompt'),'轮到你了');
    await tick(300,dt,'punch','right');
    assert.match(await text('#practice-result'),/识别成「右直拳」/);
    assert.equal(await text('#practice-target-hp'),'训练靶 60 / 60');
    await tick(460,dt);
    await tick(100,dt,'punch','left');
    assert.equal(await text('#practice-prompt'),'正在出招');
    assert.equal(await text('#practice-target-hp'),'训练靶 60 / 60','recognition is not the same as contact');
    await tick(370,dt);
    assert.equal(await text('#practice-target-hp'),'训练靶 52 / 60');
    assert.match(await text('#practice-result'),/左直拳.*扣 8/);
    await page.click('#practice-again');
    await tick(530,dt);
    await tick(450,dt,'punch','left');
    assert.equal(await text('#practice-target-hp'),'训练靶 44 / 60');
    const attacks = [
      ['jab-right','punch','right',8], ['hook-left','hook','left',14],['hook-right','hook','right',14],
      ['uppercut-left','uppercut','left',16],['uppercut-right','uppercut','right',16],['push','push','left',15],
      ['kick-left','kick','left',16],['kick-right','kick','right',16],['knee-left','knee','left',14],['knee-right','knee','right',14],
      ['slash-left','slash','left',18],['slash-right','slash','right',18]
    ];
    let hp=44;
    for(const [lesson,pose,side,damage] of attacks){
      await page.click(`[data-lesson="${lesson}"]`);
      await tick(2800,dt);
      await tick(580,dt);
      const previous=hp || 60;
      const real=Math.min(previous,damage);
      if (lesson==='kick-left' && process.env.BODY_TRAINING_SHOT) {
        await tick(231,dt,pose,side);
        await page.evaluate(()=>window.resumeDraw());
        await tick(66,dt,pose,side);
        await page.screenshot({path:process.env.BODY_TRAINING_SHOT,type:'jpeg',quality:94});
        await page.evaluate(()=>window.pauseDraw());
      }
      if(pose==='slash') await tick(420,dt,'slash-prep',side);
      await tick(740,dt,pose,side);
      hp=previous-real;
      assert.equal(await text('#practice-target-hp'),`训练靶 ${hp} / 60`,lesson);
      assert.match(await text('#practice-stage-result'),new RegExp('命中.*-'+real));
      console.log(`TRAINING_HIT ${lesson}: ${previous} → ${hp}`);
    }
    const defenses=[['left','slip','left'],['right','slip','right'],['down','duck','left'],['up','jump','left'],['guard','guard','left']];
    for(const [lesson,gesture,side] of defenses){
      await page.click(`[data-lesson="${lesson}"]`);
      await tick(2820,dt); await tick(660,dt); await tick(700,dt,gesture,side);
      assert.equal(await text('#practice-prompt'),'识别成功',lesson);
      assert.equal(await text('#practice-target-hp'),`训练靶 ${hp} / 60`);
      console.log('TRAINING_DEFENSE',lesson);
    }
    assert.equal(await page.evaluate(()=>localStorage.getItem('fat-fighter.become-yourself.v1')),null);
    await page.click('#body-fight-guide summary');
    await page.click('#practice-enter-fight');
    await confirmBodyCamera();
    await page.waitForFunction(()=>document.querySelector('#game').dataset.phase==='fight',{timeout:10000,polling:50});
    assert.equal(await page.$eval('#game',el=>el.dataset.mode),'body');
    assert.equal(await text('#npc-name'),'外卖巨人');
    assert.equal(await page.$eval('#arena-canvas',el=>el.parentElement.id),'game');
    assert.equal(await text('#npc-hp-value'),'55 / 55');
    const audit=await page.evaluate(()=>window.armAudit);
    assert(audit.frames>900 && audit.max<.89,`cuff must remain inside forearm: ${JSON.stringify(audit)}`);
    console.log('TRAINING E2E: animation, 13 attacks, 5 defenses, no save, and real stage entry verified.',audit);
  } else if (process.env.BODY_RIG) {
    const dt=33;
    const read = () => page.evaluate(()=>window.liveFighter.mirrorTest());
    await start();
    await tick(580,dt);
    const initial=await read();
    const screenshot = async name=>{
      if(!process.env.BODY_RIG_SHOT)return;
      await page.evaluate(()=>window.resumeDraw());
      await tick(33,dt);
      await page.screenshot({path:process.env.BODY_RIG_SHOT+'/'+name+'.jpg',type:'jpeg',quality:93});
      await page.evaluate(()=>window.pauseDraw());
    };
    const leftRest=initial.arms[0];
    await tick(233,dt,'punch','left');
    assert.equal(await text('#npc-hp-value'),'47 / 55');
    const punch=await read();
    assert(punch.arms[0][2]>leftRest[2]+.20,'screen glove follows real extension');
    if(process.env.BODY_RIG_SHOT){
      await page.evaluate(()=>window.resumeDraw());
      await tick(33,dt,'punch-extended','left');
      await page.screenshot({path:process.env.BODY_RIG_SHOT+'/出拳.jpg',type:'jpeg',quality:93});
      await page.evaluate(()=>window.pauseDraw());
    }
    await tick(350,dt);
    const back=await read();
    assert(back.arms[0].every((c,i)=>Math.abs(c-leftRest[i])<.075),'glove returns with the hand to neutral');
    assert.equal(await text('#npc-hp-value'),'47 / 55','no second hit during retraction');
    await screenshot('收拳');
    const firstAudit=await page.evaluate(()=>window.armAudit);
    assert(firstAudit.max<.89);
    await start();
    await tick(495,dt);
    const rest=await read();
    await page.keyboard.down('KeyD');
    await tick(305,dt);
    await page.keyboard.up('KeyD');
    const moved=await read();
    assert(moved.offset>rest.offset+.23,'keyboard walks with camera still active');
    await tick(235,dt);
    assert(Math.abs((await read()).offset-moved.offset)<.025,'key release stops');
    await page.evaluate(()=>window.walkShift=undefined);
    await tick(1020,dt,'walk','left');
    assert.equal(await page.$eval('#game',el=>el.dataset.bodyWalk),'-1');
    const walked=await read();
    assert(walked.offset<moved.offset-.35,'sustained body shift moves the ring root');
    await tick(235,dt);
    const stopped=await read();
    assert.equal(await page.$eval('#game',el=>el.dataset.bodyWalk),'0');
    assert(Math.abs(stopped.offset-walked.offset)<.15,'body returns to center and stops');
    const btn=await page.$('[data-fight-step="1"]');
    const b=await btn.boundingBox();
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2);
    await page.mouse.down();
    await tick(305,dt);
    await page.mouse.up();
    const pressed=await read();
    assert(pressed.offset>stopped.offset+.22,'pointer can walk with the camera still on');
    assert.equal(await text('#npc-hp-value'),'55 / 55','walking does not attack');
    const audit=await page.evaluate(()=>window.armAudit);
    assert(audit.frames>70 && audit.max<.89,`all frames cuff inside forearm ${JSON.stringify(audit)}`);
    await page.click('#fight-back');
    assert.equal(await page.$eval('#game',el=>el.dataset.phase),'menu');
    assert.equal(await page.$eval('#webcam',el=>el.srcObject),null);
    assert.equal(await page.evaluate(()=>localStorage.getItem('fat-fighter.become-yourself.v1')),null);
    await page.click('#open-walk');
    await tick(180,dt);
    const mapStart=await page.$eval('#walk-world',el=>[el.dataset.avatarX,el.dataset.avatarZ]);
    await page.keyboard.down('KeyD');
    await tick(260,dt);
    await page.keyboard.up('KeyD');
    const mapEnd=await page.$eval('#walk-world',el=>[el.dataset.avatarX,el.dataset.avatarZ]);
    assert.notDeepEqual(mapStart,mapEnd,'still moves in campaign map after exiting camera fight');
    console.log('RIG: cuff never disconnects, punch/retraction and one hit; camera/keyboard/pointer movement, exit and map walking.',audit);
  } else if (process.env.BODY_MIRROR) {
    const dt = 33;
    const read = () => page.evaluate(()=>window.liveFighter.mirrorTest());
    const animate = async (offsets={}, occluded=[], ms=440) => {
      await page.evaluate((p)=>{window.mirrorPose=p;},{offsets,occluded});
      await tick(ms,dt,'mirror');
      return read();
    };
    await start();
    const rest = await animate({},[],1200);
    assert(rest.weight > .95 && rest.shins.every(Boolean),'calibrated pose at rest');
    assert(rest.arms[0][0] < rest.arms[1][0],'same side as mirrored preview');
    const arms = await animate({left_elbow:[.10,-.12,-.02],left_wrist:[.15,-.13,-.19],
      right_elbow:[-.03,.02,.01],right_wrist:[-.08,.08,.02]});
    assert(arms.arms[0][0] < rest.arms[0][0]-.20 && arms.arms[0][1] > rest.arms[0][1]+.18);
    assert(arms.arms[0][2] > rest.arms[0][2]+.28 && arms.arms[1][1] < rest.arms[1][1]-.12);
    const cropped = await animate({},['left_wrist'],520);
    assert(Math.abs(cropped.arms[0][0]+.59)<.065,'lost hand returns smoothly instead of leaving a stuck limb');
    assert(Math.abs(cropped.arms[1][0]-rest.arms[1][0])<.10,'other hand remains independent');
    // An executed kick briefly owns the rig; inspect camera following after its recovery.
    const raised = await animate({right_knee:[0,-.16,-.07],right_ankle:[0,-.16,-.19],
      right_foot:[0,-.18,-.23],right_heel:[0,-.16,-.17]},[],900);
    assert(raised.shoes[1][1] > rest.shoes[1][1]+.15 && raised.shoes[1][2] > rest.shoes[1][2]+.18);
    assert(Math.abs(raised.shoes[0][1]-rest.shoes[0][1]) < .07);
    const crouch = await animate(Object.fromEntries(['nose','left_shoulder','right_shoulder','left_hip','right_hip',
      'left_elbow','right_elbow','left_wrist','right_wrist'].map(k=>[k,[.04,.10,0]])));
    assert(crouch.root[1] < rest.root[1]-.11,'hips lower while feet stay grounded');
    for (const [a,b] of crouch.shoes.map((p,i)=>[p,rest.shoes[i]])) {
      assert(Math.abs((a[1]+crouch.root[1])-(b[1]+rest.root[1])) < .09,'no floating shoe in a squat');
    }
    const jump = await animate(Object.fromEntries(['nose','left_shoulder','right_shoulder','left_hip','right_hip',
      'left_elbow','right_elbow','left_wrist','right_wrist','left_knee','right_knee','left_ankle','right_ankle',
      'left_heel','right_heel','left_foot','right_foot'].map(k=>[k,[0,-.11,0]])));
    assert(jump.root[1]>rest.root[1]+.12,'both raised feet move the root');
    await tick(760,dt,'missing');
    assert((await read()).weight < .03,'tracking loss disengages pose');
    await animate({},[],750);
    assert((await read()).weight > .95,'tracking recovery');
    await page.reload();
    await page.click('#open-body-training');
    await tick(2880,dt);
    await page.click('#training-camera');
    await page.waitForFunction(()=>!document.querySelector('#cam-mini').hidden&&document.querySelector('#webcam').readyState>=2,
      {timeout:10000,polling:50});
    await page.$eval('#webcam', v => Object.defineProperty(v,'currentTime',{configurable:true,get:()=>performance.now()/1000}));
    await animate({},[],730);
    assert((await read()).weight > .95,'training follows camera as well');
    await page.click('#practice-replay');
    await tick(350,dt,'mirror');
    assert.equal((await read()).weight,0,'scripted replay overrides live tracking');
    await page.click('#training-exit');
    assert.equal(await page.$eval('#webcam',el=>el.srcObject),null);
    assert.equal((await read()).weight,0);
    assert.equal(await page.evaluate(()=>localStorage.getItem('fat-fighter.become-yourself.v1')),null);
    console.log('LIVE BODY: independent arms & leg; crop; grounded crouch; jump; loss/recovery; training, demo override and exit.');
  } else if (process.env.BODY_CLOCK_SHIELD) {
    const dt = 33;
    await start(2);
    assert.equal(await text('#npc-name'), '明日先生');
    await tick(465,dt);
    await tick(385,dt,'punch','left');
    assert.equal(await text('#npc-hp-value'), '48 / 56', 'opening vulnerability');
    await tick(735,dt);
    await tick(385,dt,'punch','right');
    assert.equal(await text('#npc-hp-value'), '48 / 56', 'shield returns');
    assert.match(await text('#dialogue'), /护盾重启/);
    assert.equal(await page.$eval('#opponent-cue',el=>el.dataset.tone),'shield');
    assert.equal(await page.$eval('#opponent-blocked-hit',el=>el.hidden),false);
    assert.match(await text('#opponent-blocked-hit'),/0 伤害/);
    const warning = () => page.$eval('#telegraph', el=>el.classList.contains('show'));
    for(let f=0;f<95 && !(await warning());f++) await tick(dt,dt);
    assert(await warning(), 'opponent telegraphs next strike');
    for(let f=0;f<60 && (await warning());f++) await tick(dt,dt,'guard');
    assert.equal(await warning(),false,'strike resolves');
    assert.equal(await text('#opponent-cue-title'),'护盾暂开');
    assert.match(await text('#floats'),/格挡/);
    assert.equal(await page.$eval('#counter-prompt',el=>el.hidden),false);
    await tick(132,dt);
    await tick(385,dt,'punch','right');
    assert.equal(await text('#npc-hp-value'), '36 / 56', 'counter after guard');
    await tick(740,dt);
    await tick(385,dt,'punch','left');
    assert.equal(await text('#npc-hp-value'), '36 / 56', 'shield blocks again after counter');
    console.log('CLOCK SHIELD: 56 → 48 opening jab; ordinary hit blocked; guard and counter → 36, shield returns.');
  } else if (process.env.BODY_POST_SHIELD) {
    const dt = 33;
    await start(10);
    assert.equal(await text('#npc-name'), '甩锅邮差');
    await tick(465,dt);
    await tick(385,dt,'punch','left');
    assert.equal(await text('#npc-hp-value'), '84 / 84');
    assert.match(await text('#dialogue'), /用格挡接住一次包裹/);
    assert.equal(await page.$eval('#opponent-blocked-hit',el=>el.hidden),false);
    assert.match(await text('#opponent-cue-detail'),/闪避不破盾/);
    const warning = () => page.$eval('#telegraph', el=>el.classList.contains('show'));
    for (let f=0;f<95 && !(await warning());f++) await tick(dt,dt);
    assert(await warning(), 'first package telegraphed');
    assert.match(await text('#telegraph'),/格挡接包裹才能破盾/);
    for (let f=0;f<45 && (await warning());f++) await tick(dt,dt,'guard');
    assert.equal(await warning(),false,'first package resolved');
    assert.equal(await text('#opponent-cue-title'),'已破盾');
    assert.match(await text('#floats'),/格挡/,'camera input yielded a successful guard');
    await tick(132,dt);
    await tick(385,dt,'punch','right');
    const after = await text('#npc-hp-value');
    assert.match(after,/^(72|76) \/ 84$/);
    assert.equal(await page.$eval('#opponent-blocked-hit',el=>el.hidden),true);
    console.log('POST SHIELD: body jab 84 / 84 → hold guard through first package → body jab '+after);
  } else if (process.env.BODY_HEALTH_CAMPAIGN) {
    const cases = [[55,10],[55,14],[56,14],[67,14],[70,14],[74,14],[74,14],[58,13],[76,14],[89,14],[84,14],
      [103,17],[94,15],[96,16],[100,17],[98,15],[87,16],[120,18],[97,17],[126,18],[119,18]];
    const shields = new Set([8,11,16,17,19]); // 1-indexed, first jab does not damage.
    for (const [i,[foe,damage]] of cases.entries()) {
      const dt = 33;
      await start(i);
      assert.equal(await text('#round-badge'), `${i+1} / 21`);
      assert.equal(await text('#player-hp-value'), '120 / 120');
      assert.equal(await text('#npc-hp-value'), `${foe} / ${foe}`);
      await tick(465,dt);
      await tick(385,dt,'punch','left');
      const afterJab = foe - (shields.has(i+1)?0:8);
      assert.equal(await text('#npc-hp-value'), `${afterJab} / ${foe}`, 'first punch stage '+(i+1));
      const float = await text('#floats');
      assert.match(float,shields.has(i+1)?/未扣血/:/-8/);
      await tick(1300,dt);
      const real = () => page.$eval('#telegraph', el=>el.classList.contains('dodge-now'));
      for (let n=0;n<75 && !(await real());n++) await tick(dt,dt);
      assert(await real(), 'real opponent strike announced');
      await tick(475,dt);
      assert.equal(await text('#player-hp-value'), `${120-damage} / 120`, 'first opponent strike stage '+(i+1));
      assert.equal(await text('#npc-hp-value'), `${i===1?foe:afterJab} / ${foe}`);
      if (i===1) assert.match(await text('#floats'),/打中你回血 \+8/);
      if (i===12) {
        await tick(1680,dt);
        assert.equal(await text('#npc-hp-value'), '92 / 94');
        assert.match(await text('#floats'), /插电回血 \+6/);
      }
      console.log(`HEALTH_BROWSER ${i+1}/21: ${foe} max, ${afterJab} after jab; player loses ${damage} on first real hit.`);
    }
  } else if (process.env.BODY_EXTREME) {
    const held=()=>page.$eval('#camera-panel',el=>el.classList.contains('guarding'));
    const paused=()=>page.$eval('#tracking-wait',el=>!el.hidden);
    const frames=(name,number,dt,side='left')=>page.evaluate(args=>window.framesOf(...args),[name,side,number,dt]);
    await start();
    await frames('stand',9,45);
    await frames('wide-guard',12,41);
    assert.equal(await held(),false,'raised hands wide apart are not a guard');
    assert.equal(await text('#npc-hp-value'),'55 / 55','raising both arms wide is not a pair of uppercuts');
    await frames('guard',21,43);
    assert.equal(await held(),true,'steady guard confirmed before occlusion');
    assert.equal(await text('#npc-hp-value'),'55 / 55','closing a wide guard is not a pair of hooks');
    await frames('bad-torso',1,45);
    assert.equal(await held(),false,'invalid torso clears guard without waiting');
    await frames('missing',1,950);
    assert.equal(await paused(),true,'camera stall pauses the fight');
    const before=await text('#player-hp-value');
    await frames('missing',4,800);
    assert.equal(await text('#player-hp-value'),before,'stall cannot apply a queued enemy hit');
    await frames('punch-extended',1,100);
    assert.equal(await paused(),true);
    await frames('punch-extended',9,75);
    assert.equal(await text('#npc-hp-value'),'55 / 55','restored extended wrist is not a fresh punch');
    await frames('wrist',8,63);
    assert.equal(await text('#npc-hp-value'),'55 / 55','occluded wrist cannot score hit');
    await frames('bad-wrist',4,43);
    assert.equal(await text('#npc-hp-value'),'55 / 55','nonfinite wrist cannot land an attack');
    await frames('stand',10,43);
    await frames('punch',8,48,'right');
    assert.equal(await text('#npc-hp-value'),'47 / 55','fresh punch works after reacquisition');
    await frames('stand',6,49);
    assert.equal(await text('#npc-hp-value'),'47 / 55','return motion does not score a second hit');
    console.log('EXTREME BODY: wide guard veto, nonfinite torso, 4.15s stall, frozen HP, reacquisition, wrist occlusion, resumed punch/retraction.');
  } else if (process.env.BODY_DIVERSE) {
    const trials = [
      ['左直拳','punch','left',8], ['右直拳','punch','right',8],
      ['左上勾','uppercut','left',16], ['右上勾','uppercut','right',16],
      ['左摆拳','hook','left',14], ['右摆拳','hook','right',14],
      ['双手前推','push','left',15],
      ['左前踢','kick','left',16], ['右前踢','kick','right',16],
      ['左抬膝','knee','left',14], ['右抬膝','knee','right',14],
      ['右闪避','slip','right','miss'], ['左闪遇到右闪提示','slip','left','wrong'],
      ['跳跃闪避','jump','left','miss'], ['下蹲闪避','duck','left','miss'],
      ['举手格挡','guard','left','block'],
      ['脚出画','crop','left',0], ['手腕遮挡','wrist','left',0],
      ['转身','away','left',0], ['镜头中断再抬腿','missing','right',0]
    ];
    for (const [i,[label,gesture,side,expected]] of trials.entries()) {
      if (process.env.BODY_TRIAL && i+1 !== Number(process.env.BODY_TRIAL)) continue;
      const dt = typeof expected === 'string' ? 33 : dtFor(i);
      await start();
      await tick(470,dt);
      if (typeof expected === 'number') {
        await tick(740,dt,gesture,side);
        if (gesture === 'missing') await tick(620,dt,'kick',side);
        const value = await text('#npc-hp-value');
        assert.equal(value,`${55-expected} / 55`,label);
        console.log(`BROWSER_CASE ${i+1}/20 ${label}: ${value}`);
      } else {
        const readyClass = expected === 'block' ? 'show' : 'dodge-now';
        const cue = () => page.$eval('#telegraph',(el,cl)=>el.classList.contains(cl),readyClass);
        await tick(1700,dt);
        for(let f=0;f<48 && !(await cue());f++) await tick(dt,dt);
        assert(await cue(), 'opponent telegraph should give a defense cue');
        if (expected === 'block') {
          await tick(1300,dt,gesture,side);
        } else {
          await tick(130,dt,gesture,side);
          await tick(390,dt);
        }
        const value = await text('#player-hp-value');
        assert.equal(value,expected==='miss'?'120 / 120':expected==='block'?'117 / 120':'110 / 120',label);
        if (expected==='miss') assert(await page.$eval('#counter-prompt',el=>!el.hidden));
        console.log(`BROWSER_CASE ${i+1}/20 ${label}: ${value}`);
      }
    }
  } else for (let i = 0; i < 10; i++) {
    const dt = dtFor(i);
    await start();
    // Logs capture what the HUD actually emits even if real-time display timers
    // expire while a slow software-rendered browser finishes advancing frames.
    await page.evaluate(()=>{
      window.checkHud={notices:[],floats:[]};
      const tap=(el,fn)=>new MutationObserver(records=>{for(const rec of records)for(const node of rec.addedNodes)fn(node);})
        .observe(el,{childList:true});
      tap(document.querySelector('#input-notice'),node=>window.checkHud.notices.push(node.textContent));
      tap(document.querySelector('#floats'),node=>window.checkHud.floats.push(node.textContent));
    });
    await tick(460, dt);
    assert.match(await text('#camera-hands'), /腿脚就绪/);
    assert.equal(await text('#npc-hp-value'), '55 / 55');
    await tick(350, dt, 'crop');
    assert.match(await text('#camera-hands'), /双膝和鞋/);
    assert.equal(await text('#npc-hp-value'), '55 / 55');
    await tick(440, dt);
    const order = i % 2 === 0 ? ['left','right'] : ['right','left'];
    if (!i && process.env.BODY_SHOT) {
      await tick(230, dt, 'kick', order[0]);
      await page.evaluate(() => window.resumeDraw());
      await tick(32, dt, 'kick', order[0]);
      assert.equal(await text('#npc-hp-value'), '39 / 55');
      await page.screenshot({path:process.env.BODY_SHOT,type:'jpeg',quality:93});
      await page.evaluate(() => window.pauseDraw());
      await tick(438, dt, 'kick', order[0]);
    } else await tick(700, dt, 'kick', order[0]);
    assert.equal(await text('#npc-hp-value'), '39 / 55');
    if (i || !process.env.BODY_SHOT) assert((await page.evaluate(()=>window.checkHud.notices)).includes(order[0] === 'left' ? '左前踢' : '右前踢'));
    await tick(350, dt);
    await tick(780, dt, 'knee', order[1]);
    assert.equal(await text('#npc-hp-value'), '25 / 55');
    await tick(420, dt);
    await tick(640, dt, 'kick', order[1]);
    assert.equal(await text('#npc-hp-value'), '9 / 55');
    await tick(350, dt);
    await tick(780, dt, 'knee', order[0]);
    assert.equal(await text('#npc-hp-value'), '0 / 55');
    const hits = await page.evaluate(()=>window.checkHud.floats);
    assert(hits.some(text => /-9$/.test(text)), 'finishing strike displays actual health removed');
    assert.notEqual(await page.$eval('#game', el => el.dataset.phase), 'fight');
    console.log(`Body-mode run ${i+1}/10 at ${dt}ms: no hit with cropped feet, then 55→39→25→9→0.`);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await app.close();
}
