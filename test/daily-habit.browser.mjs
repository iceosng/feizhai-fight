import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const port = 5196;
const app = await preview({
  ...(process.env.HABIT_DIST ? {build:{outDir:process.env.HABIT_DIST}} : {}),
  preview: {host:'127.0.0.1',port,strictPort:true}
});
const url = `http://127.0.0.1:${port}/src/games/fat-fighter/index.html`;
const browser = await puppeteer.launch({executablePath:process.env.CHROME_BIN,headless:true,pipe:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const key = 'fat-fighter.become-yourself.v1';
const page = await browser.newPage(), errors=[];
page.on('pageerror', e=>errors.push(e.message));
const phase = (p) => page.waitForFunction(p=>document.querySelector('#game').dataset.phase===p,{polling:30},p);
const openMap = async () => {
  await page.click('#open-check-in');
  await page.waitForSelector('#check-in-map[open]', {visible:true});
};
const verifyEnabled = async value => assert.equal(await page.$eval('#habit-claim',e=>!e.disabled),value);
const finishFight = (trial) => page.evaluate(trial => {
  const game = document.querySelector('#game');
  // Keyboard events are mapped by the same listener as real keyboard input.
  const hit = () => window.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',key:' ',bubbles:true}));
  if (trial !== 'idle') hit();
  let t = 0;
  for (; t < 2500 && game.dataset.phase === 'fight'; t++) {
    if (trial === 'win' && t % 14 === 0) hit();
    window.__habitTick();
  }
  return t;
},trial);
const stored = () => page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
const validDay = day=>`2026-12-${String(day).padStart(2,'0')}`;
async function chooseDay(i) {
  await page.evaluate(s=>sessionStorage.setItem('test.habit.clock',s),validDay(i));
  await page.reload();
}
try {
  await page.setViewport({width:800,height:560});
  await page.evaluateOnNewDocument(() => {
    const NativeDate = window.Date;
    window.Date = class extends NativeDate {
      constructor(...args) { if(args.length) super(...args); else super((sessionStorage.getItem('test.habit.clock') ?? '2026-12-01') + 'T12:00:00'); }
      static now() { return +new this(); }
    };
    let tick=0, callback, id=0;
    Object.defineProperty(performance,'now',{value:()=>tick});
    window.requestAnimationFrame = fn=>{callback=fn;return ++id;};
    window.__habitTick=()=>{tick+=40;const pending=callback;callback=null;pending?.(tick);};
    for(const Ctor of [window.WebGLRenderingContext,window.WebGL2RenderingContext])
      for(const m of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced'])
        if(Ctor?.prototype[m])Ctor.prototype[m]=()=>{};
    const timer=window.setTimeout.bind(window);
    window.setTimeout=(fn,ms,...args)=>timer(fn,ms>=500?20:ms,...args);
    Math.random=()=>0.89;
  });
  await page.goto(url);
  await openMap(); await verifyEnabled(false);
  assert.match(await page.$eval('#habit-next-stop',e=>e.textContent), /第 1 关.*自家门外/);
  await page.click('#close-check-in');
  await page.click('#start-btn'); await phase('fight');
  await page.keyboard.press('Space');
  await page.click('#fight-back'); await phase('menu');
  await openMap(); await verifyEnabled(false); await page.click('#close-check-in');
  await page.click('#start-btn'); await phase('fight');
  assert(await finishFight('idle')<2500);
  await page.waitForSelector('#defeat-menu',{visible:true});
  assert.equal(await page.$$eval('[data-habit-claim]:not([hidden]):not(#habit-claim)',nodes=>nodes.length),0);
  await page.click('#defeat-menu'); await phase('menu');
  await openMap(); await verifyEnabled(false);
  await page.click('#close-check-in');
  await page.click('#start-btn'); await phase('fight');
  assert(await finishFight('loss')<2500);
  await page.waitForSelector('#defeat-menu',{visible:true});
  assert.deepEqual((await stored()).habit,{days:[],finished:validDay(1)});
  assert.equal((await stored()).next,0,'loss never advances the campaign');
  await page.click('#defeat-menu'); await phase('menu'); await openMap(); await verifyEnabled(true);
  await page.click('#habit-claim'); await verifyEnabled(false);
  assert.deepEqual((await stored()).habit,{days:[validDay(1)]});
  await page.reload(); await openMap(); await verifyEnabled(false);
  assert.match(await page.$eval('#habit-daily-task',e=>e.textContent),/今日已经盖章/);
  await chooseDay(4); await openMap(); await verifyEnabled(false);
  assert.match(await page.$eval('#habit-tally',e=>e.textContent),/1 \/ 21/);
  await page.click('#close-check-in');
  await page.click('#start-btn'); await phase('fight');
  assert(await finishFight('win')<2500);
  await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key))?.next===1,{polling:30},key);
  await phase('fight');
  await page.click('#fight-back'); await phase('menu'); await openMap(); await verifyEnabled(true);
  assert.match(await page.$eval('#habit-next-stop',e=>e.textContent), /第 2 关.*家里卧室/);
  assert.equal(await page.$eval('#check-in-grid [data-day="1"]',e=>e.dataset.status),'stamped');
  assert.equal(await page.$eval('#check-in-grid [data-day="2"]',e=>e.disabled),false);
  assert.equal(await page.$eval('#check-in-grid [data-day="3"]',e=>e.disabled),true);
  await page.click('#habit-claim'); await verifyEnabled(false);
  assert.deepEqual((await stored()).habit,{days:[validDay(1),validDay(4)]});
  await page.evaluate(([key,days,finished])=>{
    const p=JSON.parse(localStorage.getItem(key));localStorage.setItem(key,JSON.stringify({...p,habit:{days,finished}}));
  },[key,Array.from({length:20},(_,i)=>validDay(i+1)),validDay(23)]);
  await chooseDay(23); await openMap(); await verifyEnabled(true);
  await page.click('#habit-claim'); await verifyEnabled(false);
  assert.equal(await page.$$eval('[data-habit-milestone][data-unlocked="true"]',nodes=>nodes.length),3);
  assert.match(await page.$eval('#habit-feedback',e=>e.textContent),/解锁「成为自己」/);
  const cdp=await page.createCDPSession();
  const folder=await mkdtemp(join(tmpdir(),'habit-card-'));
  await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:folder});
  await page.click('#habit-card');
  let file;
  for(let i=0;i<100&&!file;i++){
    file=(await readdir(folder)).find(n=>n.endsWith('.png'));
    if(!file)await new Promise(r=>setTimeout(r,30));
  }
  assert(file);
  assert.equal((await readFile(join(folder,file))).subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.deepEqual(errors,[]);
  console.log('Browser habits: one real round per local date, forced quit/idle never stamps, explicit claim, reload, skipped days, sequential unlock and PNG milestone download.');
} finally {
  await browser.close();
  app.httpServer.closeAllConnections?.();
  await new Promise(resolve=>app.httpServer.close(resolve));
}
