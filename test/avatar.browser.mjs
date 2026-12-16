import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const external=process.env.AVATAR_TEST_URL;
const port=Number(process.env.AVATAR_TEST_PORT||5261);
const server=external?null:await preview({preview:{host:'127.0.0.1',port,strictPort:true}});
const entry=external||`http://127.0.0.1:${port}/src/games/fat-fighter/index.html`;
const shots=process.env.AVATAR_SHOTS;
const progressKey='fat-fighter.become-yourself.v1';
const browser=await puppeteer.launch({
  executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,pipe:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
const page=await browser.newPage(), errors=[];
page.on('pageerror',e=>errors.push(e.message));
const visible=sel=>page.waitForSelector(sel,{visible:true,timeout:15000});
const hero=()=>page.$eval('#game',el=>el.dataset.hero);
const phase=p=>page.waitForFunction(p=>document.querySelector('#game').dataset.phase===p,{polling:25},p);
const click=async sel=>await (await visible(sel)).click();
const tick=async (frames=1,paint=false)=>page.evaluate(([count,draw])=>{
  for(let i=0;i<count;i++)window.__avatarTick(draw&&i===count-1);
},[frames,paint]);
const shot=async name=>{
  if(!shots)return;
  await tick(2,true);
  await page.screenshot({path:join(shots,name+'.png')});
};
try{
  await page.setViewport({width:1200,height:824,deviceScaleFactor:1});
  await page.evaluateOnNewDocument(()=>{
    let now=0,id=0;
    const frames=new Map();
    Object.defineProperty(performance,'now',{value:()=>now});
    window.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};
    window.cancelAnimationFrame=i=>frames.delete(i);
    window.__avatarTick=(paint=false)=>{
      now+=32;
      window.__avatarPaint=paint;
      const batch=[...frames.values()];
      frames.clear();
      batch.forEach(fn=>fn(now));
      window.__avatarPaint=false;
    };
    for(const proto of [WebGLRenderingContext.prototype,WebGL2RenderingContext.prototype])
      for(const name of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced'])if(proto[name]){
        const original=proto[name];
        proto[name]=function(...args){if(window.__avatarPaint)return original.apply(this,args);};
      }
    const openTimeout=window.setTimeout.bind(window);
    window.setTimeout=(fn,delay,...args)=>openTimeout(fn,[1510,520].includes(delay)?24:delay,...args);
    localStorage.setItem('fat-fighter.voice.v1','off');
  });
  if(shots)await mkdir(shots,{recursive:true});
  await page.goto(entry,{waitUntil:'domcontentloaded'});
  await visible('[data-hero-choice="original"]');
  if(process.env.REQUIRE_BLENDER_HEROES==='1'){
    await page.waitForFunction(()=>document.querySelector('#game').dataset.blenderHeroes==='2',{timeout:15000});
  }
  assert.equal(await hero(),'original','fresh guest still defaults to the original hero');
  await click('#start-btn');
  await phase('fight');
  await tick(8);
  if(process.env.REQUIRE_BLENDER_HEROES==='1')assert.equal(await page.$eval('#game',el=>el.dataset.heroArt),'original');
  await shot('00-阿宅-门口第一战');
  await click('#fight-back');
  await phase('menu');
  await click('[data-hero-choice="xiaoman"]');
  assert.equal(await hero(),'xiaoman');
  assert.equal(await page.$eval('[data-hero-choice="xiaoman"]',el=>el.getAttribute('aria-pressed')),'true');
  await click('[data-hero-choice="original"]');
  assert.equal(await hero(),'original');
  await click('[data-hero-choice="xiaoman"]');
  await page.reload({waitUntil:'domcontentloaded'});
  await visible('[data-hero-choice="xiaoman"][aria-pressed="true"]');
  assert.equal(await hero(),'xiaoman','selection survives a reload');
  await click('#open-body-training');
  await visible('#action-training');
  assert.equal(await page.$eval('#arena-canvas',el=>el.parentElement.id),'body-training-stage');
  assert.equal(await hero(),'xiaoman');
  await tick(6);
  await shot('01-小满-全身动作教学');
  await click('#training-exit');
  await click('#start-btn');
  await phase('fight');
  assert.equal(await hero(),'xiaoman');
  assert.match(await page.$eval('#npc-name',el=>el.textContent),/外卖巨人/);
  assert.match(await page.$eval('#dialogue',el=>el.textContent),/小满：\S+/,'female hero has her own localized line in the real opening');
  await tick(8);
  if(process.env.REQUIRE_BLENDER_HEROES==='1')assert.equal(await page.$eval('#game',el=>el.dataset.heroArt),'xiaoman');
  await shot('02-小满-门口第一战');
  const hp=()=>page.$eval('#npc-hp-value',el=>Number.parseInt(el.textContent));
  const before=await hp();
  await page.keyboard.press('Space');
  await tick(12);
  assert(await hp()<before,'female hero uses the same real fight input and causes damage');
  await click('#fight-back');
  await phase('menu');
  await click('#open-walk');
  await visible('#walk-world');
  assert.equal(await hero(),'xiaoman');
  await tick(18);
  await page.evaluate(()=>{
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyD',cancelable:true}));
    for(let i=0;i<4;i++)window.__avatarTick();
    window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyD',cancelable:true}));
  });
  await shot('03-小满-立体街区');
  await click('#walk-back');
  await phase('menu');

  // This clean browser-only fixture opens the already-cleared game's real rooftop
  // wardrobe. It is not a simulated achievement and is never a real user's save.
  await page.evaluate(key=>localStorage.setItem(key,JSON.stringify({
    version:2,next:20,cleared:true,look:'original'
  })),progressKey);
  await page.reload({waitUntil:'domcontentloaded'});
  await click('#view-look');
  await visible('#outfit-options');
  assert.equal(await hero(),'xiaoman');
  await click('[data-look="original"]');
  assert.equal(await page.$eval('[data-look="original"]',el=>el.getAttribute('aria-pressed')),'true');
  assert.equal(await page.$eval('#game',el=>el.dataset.growth),'21');
  await tick(12);
  await shot('04-小满-最终天台-测试存档');
  await click('[data-look="bright"]');
  assert.equal(await page.$eval('[data-look="bright"]',el=>el.getAttribute('aria-pressed')),'true');
  await click('#back-chapters');
  await phase('menu');
  await click('[data-hero-choice="original"]');
  await click('#view-look');
  await visible('#outfit-options');
  await click('[data-look="original"]');
  assert.equal(await page.$eval('#game',el=>el.dataset.growth),'21');
  await shot('05-阿宅-最终天台-测试存档');
  assert.deepEqual(errors,[]);
  console.log('Avatar browser: original ↔ xiaoman, reload, training, first fight damage, 3D walk, and rooftop wardrobe via disposable cleared-game fixture.');
}finally{
  await browser.close();
  server?.httpServer.closeAllConnections?.();
  if(server)await new Promise(r=>server.httpServer.close(r));
}
