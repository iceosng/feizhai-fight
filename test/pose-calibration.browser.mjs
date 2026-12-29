import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import {createServer} from 'vite';
const app=await createServer({server:{host:'127.0.0.1',port:5258,strictPort:true},plugins:[{
 name:'calibration-raw-fixture',enforce:'pre',transform(_src,id){
  if(!id.endsWith('/PoseCapture.ts'))return;
  return `import { frameSample,syntheticReplay } from './PoseReplays';
   export async function openPoseCapture(video,observe){
     let alive=true,id=0;const replay=syntheticReplay('full');let n=0;
     const run=(now)=>{if(!alive)return;const s=frameSample(replay.frames[0],n++);
       observe({now,sample:s?{...s,timestamp:now}:null,width:640,height:480,ms:2,fresh:true,failed:false});
       id=requestAnimationFrame(run);};id=requestAnimationFrame(run);
     return ()=>{alive=false;cancelAnimationFrame(id);};
   }`;
 }
}]});await app.listen();
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,pipe:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
try{
 const p=await browser.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.setViewport({width:1200,height:900});
 await p.evaluateOnNewDocument(()=>{
  const frames=new Map();let t=0,id=0;
  Object.defineProperty(performance,'now',{value:()=>t});window.requestAnimationFrame=fn=>{frames.set(++id,fn);return id};window.cancelAnimationFrame=key=>frames.delete(key);
  window.step=n=>{while(n--){t+=33;const current=[...frames.values()];frames.clear();current.forEach(fn=>fn(t));}};
  for(const ctor of [WebGLRenderingContext,WebGL2RenderingContext])for(const f of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced'])if(ctor.prototype[f])ctor.prototype[f]=()=>{};
  const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download==='肥宅格斗-摄像头信号诊断.json'){window.calExported=fetch(this.href).then(r=>r.json());return;}click.call(this)};
 });
 await p.goto('http://127.0.0.1:5258/src/games/fat-fighter/pose-lab.html');
 assert.equal(await p.$eval('#cal-start',e=>e.disabled),true);
 await p.click('#example');assert.equal(await p.$eval('#cal-start',e=>e.disabled),true,'synthetic playback cannot start calibration');
 await p.click('#camera');await p.waitForFunction(()=>!document.querySelector('#cal-start').disabled,{polling:50});
 const step=n=>p.evaluate(n=>window.step(n),n);
 await p.click('#cal-start');await step(100);
 assert.match(await p.$eval('#cal-start',e=>e.textContent),/左直拳/);
 await p.click('#cal-start');await step(160);assert.match(await p.$eval('#cal-start',e=>e.textContent),/右直拳/);
 await p.click('#cal-start');await step(160);assert.equal(await p.$eval('#cal-export',e=>e.disabled),false);assert.equal(await p.$eval('#cal-result div',e=>e.parentElement.children.length),5);
 await p.click('#cal-export');const saved=await p.evaluate(()=>window.calExported);assert(saved?.phases?.guard?.fresh>20);assert.equal(saved.profile,'full');assert(!('frames' in saved));assert(!('video' in saved));
 await p.select('#profile','upper');assert.equal(await p.$eval('#cal-export',e=>e.disabled),true,'profile change invalidates diagnostic');
 await p.click('#cal-start');await step(12);await p.click('#camera');assert.equal(await p.$eval('#cal-start',e=>e.disabled),true);assert.equal(await p.$eval('#cal-export',e=>e.disabled),true);
 assert.deepEqual(errs,[]);console.log('POSE CALIBRATION BROWSER PASS: actual lab controls, live fixture stages, local aggregate download, profile reset and camera cancel. Not a physical camera test.');
}finally{await browser.close();await app.close();}
