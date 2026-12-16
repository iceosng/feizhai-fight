import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const supplied=process.env.BETA_URL;
const app=supplied?null:await preview({preview:{host:'127.0.0.1',port:5194,strictPort:true}});
const url=supplied||'http://127.0.0.1:5194/src/games/fat-fighter/index.html';
const folder=await mkdtemp(resolve(tmpdir(),'fighter-beta-'));
await mkdir(resolve(folder,'exports'));
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN,headless:true,pipe:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage(), key='fat-fighter.become-yourself.v1', errors=[];
page.on('pageerror',e=>errors.push(e.message));
try {
  await page.setViewport({width:640,height:440});
  await page.evaluateOnNewDocument(()=>{
    let rejected=false;
    navigator.mediaDevices.getUserMedia=()=>new Promise((_,reject)=>{
      if(sessionStorage.getItem('beta.wait-permission')==='yes')return;
      rejected=true; reject(new DOMException('Fixture permission denied','NotAllowedError'));
    });
    Object.defineProperty(window,'betaDenied',{get:()=>rejected});
    const raw=window.setTimeout.bind(window);
    window.setTimeout=(fn,ms,...args)=>raw(fn,[1510,520].includes(ms)?25:ms,...args);
  });
  const response=await page.goto(url);
  assert.equal(response?.status(),200, await page.title()+": "+(await page.content()).slice(0,250));
  const phase=p=>page.waitForFunction(p=>document.querySelector('#game').dataset.phase===p,{},p);
  await page.click('button[data-mode="body"]');
  await page.waitForFunction(()=>window.betaDenied && document.querySelector('#camera-check').dataset.state==='error');
  assert.equal(await page.$eval('#camera-check-go',e=>e.disabled),true);
  assert.match(await page.$eval('#camera-check-status',e=>e.textContent),/权限未开启/);
  const usable=await page.$eval('#camera-check-touch',e=>{const b=e.getBoundingClientRect();return b.bottom<=innerHeight && e===document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);});
  assert(usable,'fallback visible in short viewport');
  await page.click('#camera-check-touch');await phase('fight');
  assert.equal(await page.$eval('#game',e=>e.dataset.mode),'touch');
  assert.equal(await page.$eval('#webcam', e=>e.srcObject),null);
  await page.click('#fight-back');await phase('menu');
  await page.evaluate(()=>sessionStorage.setItem('beta.wait-permission','yes'));
  await page.click('button[data-mode="hand"]');
  assert.equal(await page.$eval('#camera-check',e=>e.open),true);
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!document.querySelector('#camera-check').open);
  assert.equal(await page.$eval('#start-btn',e=>e.disabled),false);
  console.log('Beta preflight: denied body permission gives working keyboard fallback in 640×440; pending hand permission can be cancelled.');

  const initial={next:7,cleared:false,look:'original',version:2};
  const older={next:2,cleared:false,look:'original',version:2};
  await page.evaluate(([key,p])=>localStorage.setItem(key, JSON.stringify(p)),[key,initial]);
  await page.reload();
  const read=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  await page.click('#open-check-in');
  assert.equal(await page.$eval('#check-in-count',e=>e.textContent),'已通关 7 / 21');
  const client=await page.createCDPSession();
  await client.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:resolve(folder,'exports')});
  await page.click('#save-export');
  let downloaded;
  for(let i=0;i<35;i++){
    const entries=await readdir(resolve(folder,'exports'));
    downloaded=entries.find(f=>f.endsWith('.json'));
    if(downloaded)break;
    await new Promise(r=>setTimeout(r,60));
  }
  assert(downloaded,'save JSON really downloads');
  const exported=JSON.parse(await readFile(resolve(folder,'exports',downloaded),'utf8'));
  assert.deepEqual(exported.progress,initial);
  const input=await page.$('#save-file');
  await writeFile(resolve(folder,'invalid.json'),'{"progress":{"next":99}}','utf8');
  await input.uploadFile(resolve(folder,'invalid.json'));
  await page.waitForFunction(()=>document.querySelector('#save-status').textContent.includes('不是'));
  assert.deepEqual(await read(),initial);
  await writeFile(resolve(folder,'older.json'),JSON.stringify({...exported,progress:older}),'utf8');
  await input.uploadFile(resolve(folder,'older.json'));
  await page.waitForFunction(()=>!document.querySelector('#save-confirm').hidden);
  assert.match(await page.$eval('#save-summary',e=>e.textContent),/当前已通关 7 关.*备份已通关 2 关.*减少/);
  assert.deepEqual(await read(),initial);
  await page.click('#save-cancel');assert.deepEqual(await read(),initial);
  await input.uploadFile(resolve(folder,'exports',downloaded));
  await page.waitForFunction(()=>!document.querySelector('#save-confirm').hidden);
  // A different browser tab/game must not be overwritten by a stale confirmation.
  await page.evaluate(([key,p])=>localStorage.setItem(key,JSON.stringify({...p,next:8})),[key,initial]);
  await page.click('#save-apply');
  assert.match(await page.$eval('#save-status',e=>e.textContent),/另一标签页/);
  assert.equal((await read()).next,8);
  await page.reload();
  await page.click('#open-check-in');
  await (await page.$('#save-file')).uploadFile(resolve(folder,'older.json'));
  await page.waitForFunction(()=>!document.querySelector('#save-confirm').hidden);
  await Promise.all([page.waitForNavigation(),page.click('#save-apply')]);
  await page.waitForFunction(()=>document.querySelector('#check-in-count').textContent==='已通关 2 / 21');
  assert.deepEqual(await read(),older);
  assert.match(await page.$eval('#save-status',e=>e.textContent),/已恢复/);
  assert.equal(await page.$eval('#check-in-grid [data-day="3"]',e=>e.dataset.status),'ready');
  assert.equal(await page.$eval('#check-in-grid [data-day="4"]',e=>e.disabled),true);
  assert.deepEqual(errors,[]);
  console.log('Beta saves: actual download, invalid refusal, explicit downgrade, cancel, competing save protection, reload and next-stage lock.');
} finally {
  await browser.close();
  if(app){app.httpServer.closeAllConnections?.();await new Promise(r=>app.httpServer.close(r));}
}
