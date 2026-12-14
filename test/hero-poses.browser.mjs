import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {preview} from 'vite';
import puppeteer from 'puppeteer-core';

const server=await preview({preview:{host:'127.0.0.1',port:5232,strictPort:true}});
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,pipe:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage(), errors=[];
  const dir=process.env.POSE_SHOTS;
  if(dir)await mkdir(dir,{recursive:true});
  await page.setViewport({width:1160,height:790});
  page.on('pageerror',e=>errors.push(String(e)));
  await page.evaluateOnNewDocument(()=>{
    let now=0,id=0; const frames=new Map();
    Object.defineProperty(performance,'now',{value:()=>now});
    window.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};
    window.cancelAnimationFrame=i=>frames.delete(i);
    window.step=(n,paint=true)=>{for(let i=0;i<n;i++){
      now+=16.67;window.paint=paint&&i===n-1;const items=[...frames.values()];frames.clear();items.forEach(fn=>fn(now));
    }};
    window.key=(code,down=true)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,cancelable:true}));
    for(const C of [window.WebGLRenderingContext,window.WebGL2RenderingContext]) {
      for(const method of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
        const native=C?.prototype[method];
        if(native)C.prototype[method]=function(...args){if(window.paint)return native.apply(this,args);};
      }
    }
  });
  await page.goto('http://127.0.0.1:5232/src/games/fat-fighter/index.html');
  await page.click('#open-walk');
  const shot=(file)=>dir&&page.screenshot({path:join(dir,file+'.jpg'),type:'jpeg',quality:94});
  for(const [state,action] of [['walk','KeyA'],['run','KeyD'],['jump','Space']]){
    await page.evaluate(([state,action])=>{
      if(state==='run')window.key('ShiftLeft');
      window.key(action);
      window.step(state==='jump'?22:13);
      window.key(action,false);window.key('ShiftLeft',false);
    },[state,action]);
    assert.equal(await page.$eval('#walk-world',el=>el.dataset.motion),state);
    await shot({'walk':'01-地图走路','run':'02-地图跑步','jump':'03-地图跳跃'}[state]);
  }
  await page.click('#walk-back');
  await page.click('#open-body-training');
  const lessons=await page.$$eval('#lesson-buttons button',buttons=>buttons.map(btn=>btn.dataset.lesson));
  assert.equal(lessons.length,18);
  const keyframes={
    'jab-left':[67,'04-左直拳'], 'uppercut-left':[72,'05-左上勾拳'],
    'hook-left':[70,'06-左摆拳'], 'kick-left':[77,'07-左前踢'],
    'knee-left':[73,'08-左抬膝'], 'slash-left':[65,'09-左斜挥起手'],
    'push':[70,'10-双手前推'], 'guard':[81,'11-双手格挡'],
    'left':[68,'12-向左侧闪'], 'down':[69,'13-压低闪避'],
  };
  for (const name of lessons){
    await page.$eval(`button[data-lesson="${name}"]`,el=>el.click());
    assert.equal(await page.$eval('#practice-prompt',el=>el.textContent),'正在示范');
    const [frames,file]=keyframes[name]??[72,''];
    await page.evaluate(n=>window.step(n),frames);
    assert.equal(await page.$eval('#arena-canvas',el=>el.parentElement.id),'body-training-stage');
    if(dir&&file) {
      await (await page.$('#body-training-stage')).screenshot({path:join(dir,file+'.jpg'),type:'jpeg',quality:94});
    }
    await page.evaluate(n=>window.step(n,false),157-frames);
    assert.equal(await page.$eval('#practice-prompt',el=>el.textContent),'仅看示范');
  }
  assert.deepEqual(errors,[]);
  console.log('Actual browser: walking, running, jumping and all 18 motion demonstrations with camera off.');
} finally {
  await browser.close();
  server.httpServer.closeAllConnections?.();
  await new Promise(r=>server.httpServer.close(r));
}
