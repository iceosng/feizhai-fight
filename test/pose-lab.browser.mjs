import assert from 'node:assert/strict';
import {mkdir,writeFile,rm,mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import puppeteer from 'puppeteer-core';
import {preview,createServer} from 'vite';

const shots=process.env.LAB_SHOTS;
const ext=process.env.LAB_TEST_URL, port=5241, mockPort=5242;
const server=ext ? null:await preview({preview:{host:'127.0.0.1',port,strictPort:true}});
const mock=process.env.LAB_MOCK?await createServer({server:{host:'127.0.0.1',port:mockPort,strictPort:true},plugins:[{
  name:'pose-lab-simulate-landmarks',enforce:'pre',transform(src,id){
    if(!id.endsWith('/MediaPipePoseAdapter.ts'))return src;
    return `import { frameSample,syntheticReplay } from '/src/games/fat-fighter/PoseReplays';
    export class MediaPipePoseAdapter {
      constructor(options){window.poseAdapterOptions=options;}
      index=0; clip=syntheticReplay(new URLSearchParams(location.search).has('upper')?'upper':'full');
      init(){} dispose(){}
      detect(video,now) {
        const n=this.index++;const f=frameSample(this.clip.frames[Math.min(n,this.clip.frames.length-1)],n);
        return f&&{...f,timestamp:now};
      }
    }`;
  }
}]}):null;
if(mock)await mock.listen();
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,pipe:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader',
    '--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const dir=await mkdtemp(join(tmpdir(),'lab-ui-'));
try {
  if(shots)await mkdir(shots,{recursive:true});
  const errors=[], p=await browser.newPage();
  p.on('pageerror',e=>errors.push(String(e)));
  await p.setViewport({width:1240,height:840});
  await p.evaluateOnNewDocument(()=>{
    // This fixture's explicitly virtual RAF clock cannot be mixed with the
    // browser-native video callback clock. Test the legacy fallback here;
    // native presented-frame cadence is covered by pose-frame-pump.browser.
    Object.defineProperty(HTMLVideoElement.prototype,'requestVideoFrameCallback',{configurable:true,value:undefined});
    Object.defineProperty(HTMLVideoElement.prototype,'cancelVideoFrameCallback',{configurable:true,value:undefined});
    const raf=new Map();let id=0,t=0;
    Object.defineProperty(performance,'now',{value:()=>t});
    window.requestAnimationFrame=cb=>{raf.set(++id,cb);return id;};
    window.cancelAnimationFrame=key=>raf.delete(key);
    window.step=(n=1,paint=false)=>{
      for(let i=0;i<n;i++){window.paint=paint&&i===n-1;t+=33;const work=[...raf.values()];raf.clear();work.forEach(cb=>cb(t));}
    };
    for(const proto of [WebGLRenderingContext.prototype,WebGL2RenderingContext.prototype])
      for(const method of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
        if(proto[method]){
          const original=proto[method];
          proto[method]=function(...args){if(window.paint)return original.apply(this,args);};
        }
      }
    const click=HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click=function(){
      if(this.download.endsWith('.json')&&this.href.startsWith('blob:')){
        window.labExport=fetch(this.href).then(r=>r.text());
        return;
      }
      click.call(this);
    };
    localStorage.setItem('fat-fighter.become-yourself.v1',JSON.stringify({next:3,version:2,cleared:false,look:'original'}));
  });
  const urls=ext??`http://127.0.0.1:${port}`;
  await p.goto(urls+'/src/games/fat-fighter/index.html');
  const entry=await p.$eval('a[href$="pose-lab.html"]',e=>e.href);
  assert(entry.startsWith(urls));
  await p.goto(entry);
  await p.waitForSelector('#example');
  await p.click('#example');
  assert(await p.$eval('#personal-calibration',e=>e.hidden));
  assert.match(await p.$eval('#status',e=>e.textContent),/模拟样例/);
  await p.click('#play');
  await p.evaluate(()=>window.step(300,true));
  const readEvents=()=>p.$$eval('#events > li',ls=>ls.map(x=>x.textContent));
  const first=await readEvents();
  assert.deepEqual(first.map(s=>s.split(' · ').at(-1)),['左直拳','右直拳','双手格挡','左前踢','右前踢']);
  assert.match(await p.$eval('#video-empty',e=>e.textContent),/没有真人/);
  assert.equal(await p.$eval('#play',e=>e.textContent),'播放');
  await p.click('#events li:nth-child(4) button');
  await p.evaluate(()=>window.step(1,true));
  const at=await p.$eval('#seek',e=>Number(e.value));
  assert(at>20);
  assert.equal((await readEvents()).length,4);
  if(shots)await p.screenshot({path:join(shots,'01-动作对照台-模拟左前踢.jpg'),type:'jpeg',quality:94});
  await p.click('#previous');
  assert.equal(await p.$eval('#seek',e=>Number(e.value)),at-1);
  await p.click('#next');
  assert.equal(await p.$eval('#seek',e=>Number(e.value)),at);
  await p.click('#export');
  const json=await p.evaluate(()=>window.labExport);
  const obj=JSON.parse(json);
  assert.equal(obj.kind,'synthetic');assert(obj.frames.length>120);
  assert(!('video' in obj)&&!('image' in obj));
  await writeFile(join(dir,'fixture.json'),json);
  await (await p.$('#file')).uploadFile(join(dir,'fixture.json'));
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('模拟样例'),{polling:25});
  await p.click('#play');await p.evaluate(()=>window.step(300,true));
  assert.deepEqual(await readEvents(),first);
  await writeFile(join(dir,'bad.json'),'{"format":"wrong"}');
  await (await p.$('#file')).uploadFile(join(dir,'bad.json'));
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('打不开'),{polling:25});
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('fat-fighter.become-yourself.v1')).next),3);
  await p.select('#profile','upper');
  await p.click('#example');
  assert.equal(await p.$('#expected option[value="kick_left"]'),null);
  assert.equal(await p.$eval('#personal-calibration',e=>e.hidden),false);
  assert(await p.$eval('#personal-train',e=>e.disabled));
  assert(await p.$eval('#personal-test',e=>e.disabled));
  await p.click('#play');await p.evaluate(()=>window.step(300,true));
  assert.deepEqual((await readEvents()).map(s=>s.split(' · ').at(-1)),['左直拳','右直拳','双手格挡']);
  assert.match(await p.$eval('#joint-meta',e=>e.textContent),/腿脚不参与/);
  assert.match(await p.$eval('#joint-meta',e=>e.textContent),/无3D证据记录/);
  if(shots)await p.screenshot({path:join(shots,'03-上半身对照台-模拟回放.jpg'),type:'jpeg',quality:94});
  await p.click('#export');
  const upperJSON=await p.evaluate(()=>window.labExport);
  assert.equal(JSON.parse(upperJSON).profile,'upper');
  await p.select('#profile','full');
  await p.click('#play');await p.evaluate(()=>window.step(310));
  assert.deepEqual(await readEvents(),[]);
  await writeFile(join(dir,'upper.json'),upperJSON);
  await (await p.$('#file')).uploadFile(join(dir,'upper.json'));
  await p.waitForFunction(()=>document.querySelector('#profile').value==='upper',{polling:25});
  await p.click('#play');await p.evaluate(()=>window.step(310));
  assert.equal((await readEvents()).length,3);
  // The numeric PTS-bound real adult sample has frames where wrist confidence
  // is high but metric geometry is unavailable. Verify actual replay UI,
  // not merely the static message or an invented successful attack.
  const measured=JSON.parse(await readFile('test/fixtures/measured-pinna-arm-diagnostics.json','utf8'));
  const names=['nose','left_eye','right_eye','left_ear','right_ear','left_shoulder','right_shoulder','left_elbow','right_elbow','left_wrist','right_wrist','left_hip','right_hip','left_knee','right_knee','left_ankle','right_ankle','left_heel','right_heel','left_foot','right_foot'];
  const points=(a,ns=names)=>a?ns.flatMap(n=>{
    const q=a[n];return q?[q.raw.x,q.raw.y,q.raw.z,q.confidence]:[0,0,0,0];
  }):null;
  const observedClip={format:'feizhai-body-compare',version:1,kind:'camera',profile:'upper',width:measured.width,height:measured.height,expected:'none',poseQuality:'lite',poseDelegate:'CPU',frames:measured.records.map(r=>({t:r.wall-measured.records[0].wall,ms:r.ms,fresh:true,failed:false,metricExpected:true,observationTime:r.pts,points:points(r.joints),worldPoints:points(r.world),handIndexPoints:points(r.handIndex,['left','right'])}))};
  await writeFile(join(dir,'measured-arm.json'),JSON.stringify(observedClip));
  await (await p.$('#file')).uploadFile(join(dir,'measured-arm.json'));
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('已载入关键点录像'),{polling:25});
  const diagnostics=[];
  for(let i=0;i<observedClip.frames.length;i++){
    const label=await p.$eval('#seek',(el,i)=>{el.value=String(i);el.dispatchEvent(new Event('input'));return document.querySelector('#joint-meta').textContent},i);
    diagnostics.push(label);
  }
  assert(diagnostics.some(v=>v.includes('有3D证据')),'measured arm status not presented');
  assert(diagnostics.some(v=>v.includes('本帧3D证据不足')),'missing current geometry status not presented');
  console.log('POSE LAB ACTUAL ARM DIAGNOSTIC UI PASS');
  await p.setViewport({width:390,height:790,isMobile:true,hasTouch:true});
  await p.goto(entry);
  await p.click('#example');
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(mock){
    await p.setViewport({width:1200,height:820});
    await p.goto(`http://127.0.0.1:${mockPort}/src/games/fat-fighter/pose-lab.html`);
    await p.waitForSelector('#camera');
    assert.equal(await p.$eval('#pose-quality',e=>e.value),'lite');
    await p.select('#pose-quality','full');
    await p.click('#camera');
    await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('摄像头已开启'),{polling:30});
    assert(await p.$eval('#pose-quality',e=>e.disabled));
    assert.match(await p.evaluate(()=>window.poseAdapterOptions.modelPath),/pose_landmarker_full.task$/);
    if(shots){await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:join(shots,'04-Full-实验档位-摄像头夹具.jpg'),type:'jpeg',quality:92});}
    await p.$eval('#video',v=>Object.defineProperty(v,'currentTime',{get:()=>performance.now()/1000}));
    await p.click('#record');
    await p.evaluate(()=>window.step(196,true));
    await p.click('#record');
    await p.click('#export');
    const captured=JSON.parse(await p.evaluate(()=>window.labExport));
    assert.equal(captured.kind,'camera');assert.equal(captured.poseQuality,'full');assert.equal(captured.poseDelegate,'CPU');assert(captured.frames.length>170);
    assert(captured.frames.some(f=>f.points?.length>0));
    await p.click('#view-record');
    assert.equal(await p.$eval('#video',v=>v.srcObject),null);
    assert.equal(await p.$eval('#pose-quality',e=>e.disabled),false);
    assert.match(await p.$eval('#status',e=>e.textContent),/FULL/);
    await p.click('#play');
    await p.evaluate(()=>window.step(270,true));
    assert.deepEqual((await readEvents()).map(s=>s.split(' · ').at(-1)),['左直拳','右直拳','双手格挡','左前踢','右前踢']);
    if(shots)await p.screenshot({path:join(shots,'02-关键点录像回放-摄像头夹具.jpg'),type:'jpeg',quality:92});
    await p.goto(`http://127.0.0.1:${mockPort}/src/games/fat-fighter/pose-lab.html?upper`);
    await p.select('#profile','upper');
    await p.click('#camera');
    await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('摄像头已开启'),{polling:30});
    await p.$eval('#video',v=>Object.defineProperty(v,'currentTime',{get:()=>performance.now()/1000}));
    await p.click('#record');await p.evaluate(()=>window.step(155,true));await p.click('#record');
    await p.click('#export');
    assert.equal(JSON.parse(await p.evaluate(()=>window.labExport)).profile,'upper');
    assert.equal(JSON.parse(await p.evaluate(()=>window.labExport)).poseQuality,'lite');
    await p.click('#view-record');await p.click('#play');await p.evaluate(()=>window.step(170,true));
    assert.deepEqual((await readEvents()).map(s=>s.split(' · ').at(-1)),['左直拳','右直拳','双手格挡']);
    assert.equal(await p.$eval('#video',v=>v.srcObject),null);
    assert.equal(await p.$eval('#review-actions',e=>e.hidden),false);
    await p.click('#events li:first-child button');
    await p.select('#mark-action','punch_left');await p.click('#mark-action-peak');
    assert(await p.$eval('#personal-train',e=>e.disabled));
    await p.click('#mark-complete');
    assert.equal(await p.$eval('#personal-train',e=>e.disabled),false);
    await p.click('#export');assert.equal(JSON.parse(await p.evaluate(()=>window.labExport)).reviewedAllAttacks,true);
    await p.click('#mark-undo');
    assert.equal(await p.$eval('#mark-complete',e=>e.checked),false);
    assert(await p.$eval('#personal-train',e=>e.disabled));
    assert(await p.$eval('#personal-test',e=>e.disabled));
  }
  assert.deepEqual(errors,[]);
  console.log('POSE LAB BROWSER: entry, five synthetic actions, exact seek, export, import, invalid JSON, mobile, and unchanged save.'+
    (mock?' Both camera profile recordings → replay verified; camera released.':''));
}finally{
  await browser.close();if(mock)await mock.close();
  server?.httpServer.closeAllConnections?.();
  if(server)await new Promise(r=>server.httpServer.close(r));
  await rm(dir,{recursive:true,force:true});
}
