import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import puppeteer from 'puppeteer-core';
import {preview} from 'vite';

const port=Number(process.env.LAYOUT_TEST_PORT||5233);
const external=process.env.LAYOUT_TEST_URL;
const server=external?null:await preview({preview:{host:'127.0.0.1',port,strictPort:true}});
const url=external||`http://127.0.0.1:${port}/src/games/fat-fighter/index.html`;
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,pipe:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const output=process.env.LAYOUT_SHOTS;
const errors=[];
const pageView=async viewport=>{
  const page=await browser.newPage();
  await page.setViewport({deviceScaleFactor:1,...viewport});
  page.on('pageerror',e=>errors.push(String(e)));
  await page.evaluateOnNewDocument(()=>{
    let now=0,id=0;const frames=new Map();
    Object.defineProperty(performance,'now',{value:()=>now});
    window.requestAnimationFrame=cb=>{frames.set(++id,cb);return id;};
    window.cancelAnimationFrame=id=>frames.delete(id);
    window.step=(count=1,paint=false)=>{for(let n=0;n<count;n++){
      now+=30;window.paint=paint&&n===count-1;const next=[...frames.values()];frames.clear();next.forEach(cb=>cb(now));
    }};
    for(const proto of [WebGLRenderingContext.prototype,WebGL2RenderingContext.prototype]){
      for(const method of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
        if(proto[method]){
          const orig=proto[method];proto[method]=function(...args){if(window.paint)return orig.apply(this,args);};
        }
      }
    }
    const timeout=window.setTimeout.bind(window);
    window.setTimeout=(fn,t,...args)=>timeout(fn,[1510,520].includes(t)?12:t,...args);
    localStorage.setItem('fat-fighter.voice.v1','off');
  });
  await page.goto(url,{waitUntil:'networkidle0'});
  return page;
};
const bounds=async (page,sel)=>page.$eval(sel,el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,w:r.width,h:r.height};});
const viewport=page=>page.evaluate(()=>[innerWidth,innerHeight]);
const visible=async (p,sel)=>{
  const [w,h]=await viewport(p),r=await bounds(p,sel);
  assert(r.w>0&&r.h>0&&r.left>=-1&&r.right<=w+1&&r.top>=-1&&r.bottom<=h+1,sel+' must fit '+JSON.stringify({w,h,r}));
  return r;
};
const scrollFree=p=>p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&document.querySelector('#game').scrollWidth<=innerWidth+1);
const tick=(p,n=2,paint=false)=>p.evaluate(([n,v])=>window.step(n,v),[n,paint]);
const layout=async (p,expected,orientation)=>{
  let actual;
  for(let i=0;i<18;i++){
    actual=await p.$eval('#game',el=>[el.dataset.layout,el.dataset.orientation]);
    if(actual[0]===expected&&actual[1]===orientation)return;
    await new Promise(r=>setTimeout(r,20));
    await tick(p,1);
  }
  assert.deepEqual(actual,[expected,orientation],'browser viewport '+(await viewport(p)).join('x'));
};
const shot=async(p,name)=>{if(!output)return;await tick(p,2,true);await p.screenshot({path:join(output,name+'.jpg'),type:'jpeg',quality:93});};
const choose=async(p,selector)=>{
  await p.$eval(selector,el=>el.scrollIntoView({block:'nearest'}));
  await p.click(selector);
};
const start=async p=>{
  await choose(p,'#start-btn');
  await p.waitForSelector('#game[data-phase="fight"]');
  await tick(p);
};
const fightUi=async(p,mobile)=>{
  const dock=await visible(p,'#action-panel');
  const pad=await visible(p,'#touch-pad');
  const hp=await visible(p,'#hp-row');
  const nav=await visible(p,'.top-nav');
  await visible(p,'#fight-back');
  const stage=await visible(p,'#arena-canvas');
  const [,h]=await viewport(p);
  assert(hp.top>=nav.bottom-1,'health bars must not run under the navigation');
  assert(dock.top>hp.bottom+14,'controls must not cover health bars');
  assert(stage.h>=h*.51,'keep a playable arena');
  assert(await scrollFree(p));
  if(mobile){
    const move=await visible(p,'[data-fight-step="-1"]');
    assert(move.h>=40&&move.w>=40,'thumb controls need room');
    assert(move.right<=pad.left,'movement and attacks must be separated');
  }
};
const hp=p=>p.$eval('#npc-hp-value',e=>parseInt(e.textContent));
const snap=p=>p.evaluate(()=>({
  phase:document.querySelector('#game').dataset.phase,hp:document.querySelector('#npc-hp-value').textContent,
  player:document.querySelector('#player-hp-value').textContent,stage:document.querySelector('#round-badge').textContent,
  save:localStorage.getItem('fat-fighter.become-yourself.v1'),token:window.liveRoundToken,
  gameMode:document.querySelector('#game').dataset.mode,
}));
try{
  if(output)await mkdir(output,{recursive:true});
  const pc=await pageView({width:1280,height:800});
  await layout(pc,'desktop','landscape');
  assert.match(await pc.$eval('#start-btn',e=>e.innerText),/键盘开打/);
  assert((await bounds(pc,'.intro-heading')).left<130,'desktop menu belongs to the left rail');
  const pcStart = await visible(pc,'#start-btn');
  const pcTraining = await visible(pc,'#open-body-training');
  assert(pcStart.bottom < pcTraining.top, 'primary action must precede camera training');
  assert(pcTraining.bottom < (await bounds(pc,'#open-account')).top, 'first-play controls must precede sign-in');
  await shot(pc,'01-PC首页');
  await start(pc);
  await fightUi(pc,false);
  const before=await hp(pc);
  await pc.keyboard.press('Space');await tick(pc,12);
  assert(await hp(pc)<before,'desktop keyboard hits');
  await shot(pc,'02-PC战斗');
  await pc.evaluate(()=>window.liveRoundToken='pc-survives-resize');
  const saved=await snap(pc);
  await pc.setViewport({width:600,height:740,deviceScaleFactor:1});await tick(pc);
  await layout(pc,'mobile','portrait');
  assert.deepEqual(await snap(pc),saved,'crossing the breakpoint keeps the same round and save');
  await fightUi(pc,true);
  await pc.setViewport({width:1024,height:620,deviceScaleFactor:1});await tick(pc);
  await layout(pc,'desktop','landscape');
  assert.deepEqual(await snap(pc),saved);
  await pc.close();

  const phone={width:390,height:844,isMobile:true,hasTouch:true};
  const p=await pageView(phone);
  await layout(p,'mobile','portrait');
  assert.match(await p.$eval('#start-btn',e=>e.innerText),/触屏开打/);
  await visible(p,'#start-btn');
  await shot(p,'03-手机竖屏首页');
  await choose(p,'#open-walk');await tick(p);
  await p.waitForSelector('#walk-world',{visible:true});
  await visible(p,'[data-walk-key="KeyW"]');
  await visible(p,'#walk-enter');
  assert.equal(Math.round((await bounds(p,'#arena-canvas')).h),phone.height,'map fills the phone rather than inheriting fight framing');
  await shot(p,'04-手机地图');
  await choose(p,'#walk-back');
  await start(p);await fightUi(p,true);
  const old=await hp(p), r=await bounds(p,'#touch-pad');
  await p.touchscreen.tap((r.left+r.right)/2,(r.top+r.bottom)/2);
  await tick(p,12);
  assert(await hp(p)<old,'real browser touch on the gesture pad hits');
  await shot(p,'05-手机竖屏战斗');
  await p.evaluate(()=>window.liveRoundToken='phone-survives-rotation');
  const state=await snap(p);
  await p.setViewport({...phone,width:844,height:390});await tick(p);
  await layout(p,'mobile','landscape');
  await fightUi(p,true);
  assert.deepEqual(await snap(p),state,'rotation does not start a new round');
  await shot(p,'06-手机横屏战斗');
  await p.setViewport(phone);await tick(p);
  await layout(p,'mobile','portrait');
  assert.deepEqual(await snap(p),state);
  await p.close();

  for(const v of [
    {width:320,height:568,isMobile:true,hasTouch:true},
    {width:667,height:375,isMobile:true,hasTouch:true},
    {width:1024,height:768,isMobile:true,hasTouch:true},
    {width:1024,height:480},
    {width:2560,height:1060}
  ]){
    const q=await pageView(v);
    await layout(q,v.isMobile?'mobile':'desktop',v.width>v.height?'landscape':'portrait');
    assert(await scrollFree(q));
    await visible(q,'#start-btn');
    await choose(q,'#open-body-training');await tick(q);
    await visible(q,'#training-exit');
    assert(await q.$eval('#action-training',el=>el.scrollWidth<=el.clientWidth+1));
    assert.equal(await q.$eval('#arena-canvas',el=>el.parentElement.id),'body-training-stage');
    await choose(q,'#training-exit');
    await start(q);
    await fightUi(q,Boolean(v.isMobile));
    console.log('Viewport',v.width,v.height,v.isMobile?'touch':'desktop','menu, training and fight fit');
    await q.close();
  }
  assert.deepEqual(errors,[]);
  console.log('Responsive: 7 devices/sizes, mouse/keyboard/touch, live desktop breakpoint, and live phone rotation. Round and save unchanged.');
} finally {
  await browser.close();
  server?.httpServer.closeAllConnections?.();
  if(server)await new Promise(r=>server.httpServer.close(r));
}
