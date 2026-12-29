import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import {createServer} from 'vite';
const fixture={name:'camera-session-async-fixture',enforce:'pre',transform(_code,id){
 if(id.endsWith('/HandCamera.ts'))return `
 export function startHandCamera(v,c,input,tracking,prepare,err,hands,active){
  return new Promise(resolve=>{window.oldHand={input,tracking,prepare,err,hands,active,finish:()=>resolve(()=>{tracking(false);input.guard(false);prepare(0);hands({});window.oldDisposed=true;})};});
 }`;
 if(id.endsWith('/BodyCamera.ts'))return `
 export async function startBodyCamera(v,c,g,t,guard,event,legs,profile,framing,active,reset){
  window.bodySession={g,t,guard,event,legs,framing,active,reset};
  return ()=>{t(false);g.clearBodyCamera();guard(false)};
 }`;
}};
const server=await createServer({plugins:[fixture],server:{host:'127.0.0.1',port:5235,strictPort:true}});await server.listen();
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,pipe:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
try{
 const p=await browser.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.setViewport({width:1160,height:850});
 await p.evaluateOnNewDocument(()=>{
  let ms=0,id=0;const pending=new Map();Object.defineProperty(performance,'now',{value:()=>ms});
  window.requestAnimationFrame=fn=>{pending.set(++id,fn);return id;};window.cancelAnimationFrame=id=>pending.delete(id);
  window.step=n=>{for(let i=0;i<n;i++){ms+=30;const frames=[...pending.values()];pending.clear();for(const frame of frames)frame(ms);}};
  for(const ctor of [WebGLRenderingContext,WebGL2RenderingContext])for(const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced'])if(ctor.prototype[k])ctor.prototype[k]=()=>{};
  const timer=setTimeout.bind(window);window.setTimeout=(fn,d,...args)=>timer(fn,d>=500?20:d,...args);
  Math.random=()=>.89;
 });
 const tick=n=>p.evaluate(n=>window.step(n),n);
 await p.goto('http://127.0.0.1:5235/src/games/fat-fighter/index.html');
 await p.click('#open-training');await p.click('[data-training-mode="hand"]');await tick(150);
 await p.click('#training-camera');await p.waitForFunction(()=>!!window.oldHand,{polling:30});
 await p.click('[data-training-mode="touch"]');await tick(150);
 // Late old model callbacks must not disable fresh keyboard practice or satisfy a lesson.
 await p.evaluate(()=>{window.oldHand.tracking(false);window.oldHand.input.punch('jab');window.oldHand.finish();});
 await p.waitForFunction(()=>window.oldDisposed,{polling:30});
 assert.equal(await p.$eval('#practice-result',e=>e.hidden),true);
 assert.equal(await p.$eval('#practice-prompt',e=>e.textContent),'轮到你了');
 await p.keyboard.press('Space');
 assert.match(await p.$eval('#practice-result',e=>e.textContent),/已识别/);
 await p.click('#training-exit');
 await p.click('button[data-mode="upper"]');await p.waitForFunction(()=>!!window.bodySession,{polling:30});
 await p.evaluate(()=>{window.bodySession.t(true);window.bodySession.framing({ready:true,reason:'ready',text:'fixture ready'});});
 await p.waitForFunction(()=>!document.querySelector('#camera-check-go').disabled,{polling:30});
 await p.click('#camera-check-go');await p.waitForFunction(()=>document.querySelector('#game').dataset.phase==='fight',{polling:30});
 // Accepted body attack, then pause before animation contact.
 const hp=()=>p.$eval('#npc-hp-value',e=>e.textContent);
 const original=await hp();
 const attack=()=>p.evaluate(()=>{window.bodySession.g.observeBody(null,1,false);window.bodySession.g.onPlayerAttack({type:'attack',name:'punch_left',payload:{input:'body',side:'left'},timestamp:performance.now(),humanId:'fixture',confidence:1});});
 await attack();await p.click('#audio-open');await p.waitForSelector('#audio-settings[open]');await tick(40);
 assert.equal(await hp(),original);
 await p.evaluate(()=>document.querySelector('#audio-settings').close());
 // Even if a real browser defers the queued close event, the next
 // render must reconcile dialog.open before accepting new input.
 await tick(5);assert.equal(await p.$eval('#audio-settings',e=>e.open),false);assert.equal(await hp(),original);
 // Follow-up attack must still work after successful preflight (modal closure is not lease expiry).
 await attack();await tick(20);assert.notEqual(await hp(),original,'new camera input after modal go must work');
 // A new visible subject after a hard capture break cannot reuse the old
 // fight release. Even a valid recognition event must wait for framing.
 const beforeReset=await hp();
 await p.evaluate(()=>{window.bodySession.reset();window.bodySession.t(true);window.bodySession.framing({ready:false,reason:'distance',text:'距离太远'});});
 await attack();await tick(20);assert.equal(await hp(),beforeReset);
 assert.equal(await p.$eval('#game',e=>e.dataset.tracking),'waiting');
 await p.evaluate(()=>window.bodySession.framing({ready:true,reason:'ready',text:'fixture ready'}));
 await tick(20);await attack();await tick(20);
 assert.notEqual(await hp(),beforeReset,'fresh framing after hard reset should restore combat');
 await p.click('#fight-back');await p.waitForFunction(()=>document.querySelector('#game').dataset.phase==='menu',{polling:30});
 await p.evaluate(()=>{window.bodySession.t(false);window.bodySession.g.setCameraWalk(1);window.bodySession.g.onPlayerJump(performance.now());});
 assert.notEqual(await p.$eval('#game',e=>e.dataset.bodyWalk),'1');
 assert.deepEqual(errors,[]);
 console.log('CAMERA SESSION BROWSER PASS: canceled late model, no stale UI/attack, preflight lease survives Go, audio pause cancels pending contact, correct next attack');
}finally{await browser.close();await server.close();}
